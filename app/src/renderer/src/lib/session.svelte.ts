import { flushSync } from "svelte";
import { monaco } from "./monaco";
import type { OpenedExercise, OpenedFile, OpenedImage } from "../../../shared-types/api";
import type { PanelReference } from "../../../shared-types/panel-messages";
import type { MarkerData } from "./diagnostics";
import { placeComments } from "../../../shared-types/grade";
import { BreakpointGutter } from "./breakpoint-gutter";
import { CommentZones } from "./line-comment-zones";
import { CLASSES_TAB } from "./class-state";
import { referenceKey, tabAfterClose } from "./reference-ui";
import { t } from "./translate";

export const AUTOSAVE_DELAY_MS = 800;
export const READONLY_MESSAGE = (): string => t("ui.editor.readonly");
export const GRADED_READONLY_MESSAGE = (): string => t("ui.editor.readonlyGraded");

export const REFERENCE_READONLY_MESSAGE = (): string => t("ui.editor.readonlyReference");

type Editor = monaco.editor.IStandaloneCodeEditor;

/**
 * State of one opened exercise: tabs, one Monaco model per file and autosave.
 * Models are kept for the whole session so undo history survives tab switches.
 */
export class EditorSession {
  /** Replaced (never mutated) when a Scratch class is added or deleted. */
  files = $state.raw<OpenedFile[]>([]);
  /** Read-only SVG images; their paths can be open tabs (and `active`) next to the Java files. */
  readonly images: OpenedImage[];
  openTabs = $state<string[]>([]);
  active = $state<string>("");
  saveState = $state<"saved" | "saving" | "error">("saved");
  saveError = $state("");

  /** Files of other exercises opened to look at: read-only tabs with their own models (never saved, compiled or sent anywhere). */
  references = $state.raw<PanelReference[]>([]);
  private refModels = new Map<string, monaco.editor.ITextModel>();
  private models = new Map<string, monaco.editor.ITextModel>();
  private viewStates = new Map<string, monaco.editor.ICodeEditorViewState | null>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private dirty = new Set<string>();
  private inFlight = 0;
  private chain: Promise<void> = Promise.resolve();
  private editor: Editor | undefined;
  private zones: CommentZones | undefined;
  /** Breakpoints and the paused line (M23) as decorations of the models. */
  readonly gutter = new BreakpointGutter();
  private disposed = false;

  /**
   * True while the Code panel is in its own window: this session then has no editor, the window has the
   * only live one. Tabs still follow clicks in the file list; edits arrive through `applyRemoteEdit`.
   */
  remote = false;
  /** `remote`: a position to show (the Code window reveals it). */
  onReveal: ((path: string, line: number, column: number) => void) | undefined;
  /** Mirror (the editor of the Code window): every edit goes to the owner, which saves and compiles. */
  onMirrorEdit: ((path: string, content: string) => void) | undefined;

  /**
   * `mirror`: this is the editor in the Code window. It holds the live text of the files, but the
   * session of the main window saves them (autosave, compile and run happen there).
   */
  constructor(
    private readonly exercise: OpenedExercise,
    private readonly mirror = false
  ) {
    this.files = exercise.files;
    this.images = exercise.images;
    for (const f of this.files) this.createModel(f);
  }

  private createModel(f: OpenedFile): void {
    const uri = monaco.Uri.from({ scheme: "jide", path: `/${this.exercise.id}/${f.path}` });
    const model = monaco.editor.createModel(f.content, "java", uri);
    this.models.set(f.path, model);
    this.gutter.addModel(f.path, model);
    if (f.editable && !this.exercise.graded) {
      model.onDidChangeContent(() => (this.mirror ? this.onMirrorEdit?.(f.path, model.getValue()) : this.onEdit(f.path)));
    }
  }

  /** The graded hand-in is only read: no breakpoints there. */
  get graded(): boolean {
    return this.exercise.graded !== undefined;
  }

  /** Breakpoints can be set in the files of this exercise (not in reference files, not in the graded view). */
  canBreak(path: string): boolean {
    return !this.exercise.graded && this.models.has(path);
  }

  isReference(key: string): boolean {
    return this.refModels.has(key);
  }

  referenceOf(key: string): PanelReference | undefined {
    return this.references.find((r) => r.key === key);
  }

  private createReferenceModel(r: PanelReference): void {
    const uri = monaco.Uri.from({ scheme: "jide-ref", path: `/${r.exerciseId}/${r.path}` });
    this.refModels.set(r.key, monaco.editor.createModel(r.content, "java", uri));
  }

  /** Opens a file of another exercise as an extra read-only tab; one that is open already is only switched to. */
  openReference(r: Omit<PanelReference, "key">): void {
    const key = referenceKey(r.exerciseId, r.path);
    if (!this.refModels.has(key)) {
      const ref = { ...r, key };
      this.createReferenceModel(ref);
      this.references = [...this.references, ref];
    }
    this.openFile(key);
  }

  /** Closes a reference tab and drops its model; the tab to its left (or the first) takes over. */
  closeReference(key: string): void {
    const model = this.refModels.get(key);
    if (!model) return;
    const next = tabAfterClose(this.openTabs, key);
    const wasActive = this.active === key;
    this.viewStates.delete(key);
    this.references = this.references.filter((r) => r.key !== key);
    this.openTabs = this.openTabs.filter((p) => p !== key);
    if (wasActive) {
      this.active = "";
      if (next !== undefined) this.openFile(next);
      else this.openFirst();
    }
    model.dispose();
    this.refModels.delete(key);
  }

  /** Mirror (Code window): takes over the owner's reference files; the tabs follow with `applyTabs`. */
  syncReferences(list: PanelReference[]): void {
    for (const r of list) if (!this.refModels.has(r.key)) this.createReferenceModel(r);
    for (const [key, model] of [...this.refModels]) {
      if (list.some((r) => r.key === key)) continue;
      if (this.active === key) this.active = "";
      this.viewStates.delete(key);
      model.dispose();
      this.refModels.delete(key);
    }
    this.references = list.map((r) => ({ ...r }));
  }

  /** Scratch: a class was added; it appears in the file list (the caller opens it). */
  addFile(f: OpenedFile): void {
    if (this.models.has(f.path)) return;
    this.createModel(f);
    this.files = [...this.files, f];
  }

  /** Scratch: a class was deleted on disk. Closes its tab and drops its model and pending saves. */
  removeFile(path: string): void {
    const model = this.models.get(path);
    if (!model) return;
    clearTimeout(this.timers.get(path));
    this.timers.delete(path);
    this.dirty.delete(path);
    this.viewStates.delete(path);
    this.gutter.removeModel(path);
    this.files = this.files.filter((f) => f.path !== path);
    const wasActive = this.active === path;
    this.openTabs = this.openTabs.filter((p) => p !== path);
    if (wasActive) {
      this.active = "";
      this.openFirst();
    }
    model.dispose();
    this.models.delete(path);
    this.finish();
  }

  /** The "▦ Klassen" tab exists: objectBench exercises, never the graded read-only view. */
  get hasClasses(): boolean {
    return !!this.exercise.objectBench && !this.exercise.graded;
  }

  /** The class diagram is shown in place of the editor. The editor, its models and view states stay as they are. */
  private openClasses(): void {
    if (!this.hasClasses) return;
    this.leaveJava();
    if (!this.openTabs.includes(CLASSES_TAB)) this.openTabs.unshift(CLASSES_TAB);
    this.active = CLASSES_TAB;
  }

  /** The class diagram for objectBench exercises, otherwise the main file, or without one the first file. */
  private openFirst(): void {
    if (this.hasClasses) return this.openClasses();
    const first = this.exercise.mainFile ?? this.files[0]?.path;
    if (first !== undefined) this.openFile(first);
  }

  attach(editor: Editor): void {
    this.editor = editor;
    if (this.exercise.graded) this.zones = new CommentZones(editor);
    if (this.active) this.openFile(this.active);
    else this.openFirst();
  }

  /** The editor component goes away (Code panel detached): the models and the tabs stay. */
  detachEditor(editor: Editor): void {
    if (this.editor !== editor) return;
    if (this.active && this.editorVisible) this.viewStates.set(this.active, editor.saveViewState());
    this.zones = undefined;
    this.editor = undefined;
  }

  /** An edit made in the Code window: the model takes the new text and the normal autosave / compile follows. */
  applyRemoteEdit(path: string, content: string): void {
    const model = this.models.get(path);
    if (!model || !this.isEditable(path) || model.getValue() === content) return;
    model.setValue(content);
  }

  /** Mirror: the owner's tabs and active file. */
  applyTabs(tabs: string[], active: string): void {
    this.openTabs = [...tabs];
    if (!active || active === this.active) return;
    if (this.editor || this.isImage(active) || active === CLASSES_TAB) this.openFile(active);
    else this.active = active;
  }

  isEditable(path: string): boolean {
    if (this.exercise.graded) return false; // the graded hand-in is read-only
    return this.files.find((f) => f.path === path)?.editable ?? false;
  }

  isImage(path: string): boolean {
    return this.images.some((i) => i.path === path);
  }

  /** Active tab is a Java file (the editor is shown), not an image. */
  get editorVisible(): boolean {
    return !this.isImage(this.active) && this.active !== CLASSES_TAB;
  }

  /** Tab / list label of a file or image. */
  label(path: string): string {
    if (path === CLASSES_TAB) return CLASSES_TAB;
    const ref = this.referenceOf(path);
    if (ref) return `${ref.path} · ${ref.exerciseTitle}`;
    return this.images.find((i) => i.path === path)?.title || path;
  }

  /** Shows an image in place of the editor. The editor and its models stay as they are. */
  private openImage(path: string): void {
    this.leaveJava();
    if (!this.openTabs.includes(path)) this.openTabs.push(path);
    this.active = path;
  }

  /** Remembers view state and saves the current Java file before another tab takes over. */
  private leaveJava(): void {
    if (this.active && this.editorVisible && this.editor) {
      this.viewStates.set(this.active, this.editor.saveViewState());
      void this.flush(this.active); // save immediately when switching tabs
    }
  }

  openFile(path: string): void {
    if (path === CLASSES_TAB) return this.openClasses();
    if (this.isImage(path)) return this.openImage(path);
    const model = this.models.get(path) ?? this.refModels.get(path);
    if (this.remote && model) {
      if (!this.openTabs.includes(path)) this.openTabs.push(path);
      this.active = path;
      return;
    }
    if (!model || !this.editor) return;
    if (this.active !== path) this.leaveJava();
    const fromImage = !this.editorVisible;
    if (!this.openTabs.includes(path)) this.openTabs.push(path);
    this.active = path;
    if (fromImage) {
      // Show the editor again before restoring the view, so scrolling to a line uses the real size.
      flushSync();
      this.editor.layout();
    }
    this.editor.setModel(model);
    this.editor.updateOptions({
      readOnly: !this.isEditable(path),
      readOnlyMessage: {
        value: this.isReference(path) ? REFERENCE_READONLY_MESSAGE() : this.exercise.graded ? GRADED_READONLY_MESSAGE() : READONLY_MESSAGE()
      }
    });
    if (this.zones && this.exercise.graded) {
      // a reference file has no comments (placeComments finds none for its key): the zones are cleared
      this.zones.show(placeComments(this.exercise.graded.lineComments, path, this.lineCount(path)));
    }
    const vs = this.viewStates.get(path);
    if (vs) this.editor.restoreViewState(vs);
    this.editor.focus();
  }

  /** Opens the file and puts the cursor at the given position (Probleme list, exception links). */
  openAt(path: string, line: number, column = 1): void {
    const model = this.models.get(path);
    if (this.remote && model) {
      this.openFile(path);
      this.onReveal?.(path, line, column);
      return;
    }
    if (!model || !this.editor) return;
    this.openFile(path);
    const pos = model.validatePosition({ lineNumber: line, column });
    this.editor.setPosition(pos);
    this.editor.revealPositionInCenter(pos);
    this.editor.focus();
  }

  /** Current editor contents of all files (not the saved ones). */
  fileContents(): { path: string; content: string }[] {
    return this.files.map((f) => ({ path: f.path, content: this.models.get(f.path)?.getValue() ?? f.content }));
  }

  /** Number of lines of the student's code in a file (a trailing line break does not start a new line). */
  lineCount(path: string): number {
    const model = this.models.get(path);
    if (!model) return 0;
    const n = model.getLineCount();
    return n > 1 && model.getLineLength(n) === 0 ? n - 1 : n;
  }

  /** Sets the markers of every file; files not in the map get none. */
  setMarkers(owner: string, byFile: Map<string, MarkerData[]>): void {
    for (const [path, model] of this.models) {
      const markers = (byFile.get(path) ?? []).map((m) => {
        const r = model.validateRange(
          new monaco.Range(m.startLineNumber, m.startColumn, m.endLineNumber, m.endColumn)
        );
        return {
          severity: m.severity,
          message: m.message,
          startLineNumber: r.startLineNumber,
          startColumn: r.startColumn,
          endLineNumber: r.endLineNumber,
          endColumn: r.endColumn
        };
      });
      monaco.editor.setModelMarkers(model, owner, markers);
    }
  }

  /** Called after every edit of an editable file (auto-compile hooks in here). */
  onContentChange: (() => void) | undefined;

  /** Called with the path after every edit of an editable file (the debugger notes "Code geändert"). */
  onFileEdited: ((path: string) => void) | undefined;

  /** Counts the edits of editable files, so derived state (the "Code geändert" chip) can follow the typing. */
  editVersion = $state(0);

  private onEdit(path: string): void {
    this.editVersion++;
    this.onFileEdited?.(path);
    this.onContentChange?.();
    this.dirty.add(path);
    this.saveState = "saving";
    clearTimeout(this.timers.get(path));
    this.timers.set(
      path,
      setTimeout(() => void this.flush(path), AUTOSAVE_DELAY_MS)
    );
  }

  /** Saves the given file (or all dirty files) now. Resolves once the writes have finished. */
  flush(path?: string): Promise<void> {
    if (this.mirror) return Promise.resolve();
    const paths = path ? [path] : [...this.dirty];
    for (const p of paths) {
      clearTimeout(this.timers.get(p));
      this.timers.delete(p);
      if (!this.dirty.has(p)) continue;
      const model = this.models.get(p);
      if (!model) continue;
      const content = model.getValue();
      this.dirty.delete(p);
      this.inFlight++;
      this.saveState = "saving";
      // Writes are serialized so an older save can never overwrite a newer one.
      this.chain = this.chain.then(async () => {
        let result;
        try {
          result = await window.jide.saveFile(this.exercise.id, p, content);
        } catch {
          result = { ok: false as const, message: t("ui.editor.saveFailed") };
        }
        this.inFlight--;
        if (result.ok) {
          this.finish();
        } else {
          this.dirty.add(p); // retry on next change or flush
          this.saveError = result.message;
          this.saveState = "error";
        }
      });
    }
    return this.chain;
  }

  private finish(): void {
    if (this.inFlight === 0 && this.dirty.size === 0) {
      this.saveState = "saved";
      this.saveError = "";
    }
  }

  /** True when everything is on disk. */
  get clean(): boolean {
    return this.dirty.size === 0 && this.saveState !== "error";
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
    this.editor?.setModel(null);
    this.gutter.dispose();
    for (const m of this.models.values()) m.dispose();
    this.models.clear();
    for (const m of this.refModels.values()) m.dispose();
    this.refModels.clear();
  }
}
