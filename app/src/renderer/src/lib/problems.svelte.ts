import type { Diagnostic } from "../../../shared-types/api";
import type { OutlineClass } from "../../../shared-types/outline";
import { mergeOutline, uncompiledFiles } from "./class-state";
import { errorCountByFile, markersByFile } from "./diagnostics";
import type { EditorSession } from "./session.svelte";
import { t } from "./translate";

export const COMPILE_DELAY_MS = 500;
export const MARKER_OWNER = "javac";

/**
 * Auto-compile: compiles all files of the exercise 500 ms after the last edit, shows the result
 * as Monaco markers and keeps the list for the "Probleme" tab. Only the latest request counts.
 */
export class LiveCompiler {
  diagnostics = $state<Diagnostic[]>([]);
  /** Set when the compile helper / Java is not available (German message). */
  systemError = $state("");

  /** objectBench: the classes of the exercise (the last complete outline; see mergeOutline). */
  outline = $state.raw<OutlineClass[] | undefined>(undefined);
  /** objectBench: file contents at the last compile without errors; undefined = none yet. */
  private compiled = $state.raw<ReadonlyMap<string, string> | undefined>(undefined);
  /** objectBench: a compile has finished (so "nicht übersetzt" can be told). */
  private settled = $state(false);

  private seq = 0;
  private outlineSeq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private disposed = false;

  constructor(
    private readonly session: EditorSession,
    private readonly exerciseId: string,
    /** objectBench: also ask for the class outline with every compile. */
    private readonly objectBench = false
  ) {
    session.onContentChange = () => this.schedule();
  }

  /** objectBench: a compile has finished since the exercise opened. */
  get compileSettled(): boolean {
    return this.settled;
  }

  get errorsByFile(): Map<string, number> {
    return errorCountByFile(this.diagnostics);
  }

  /** Files changed since the last compile without errors (empty until the first compile has finished). */
  get uncompiled(): Set<string> {
    this.session.editVersion; // follows the typing
    return uncompiledFiles(this.session.fileContents(), this.compiled, this.settled);
  }

  get errorCount(): number {
    return this.diagnostics.filter((d) => d.severity === "error").length;
  }

  schedule(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.compileNow(), COMPILE_DELAY_MS);
  }

  async compileNow(): Promise<void> {
    clearTimeout(this.timer);
    const mine = ++this.seq;
    const files = this.session.fileContents();
    if (this.objectBench) void this.loadOutline(files);
    let result;
    try {
      result = await window.jide.compile(this.exerciseId, files);
    } catch {
      result = { ok: false as const, message: t("ui.problems.helperSilent") };
    }
    if (mine !== this.seq || this.disposed) return; // a newer request exists: this answer is stale
    if (result.ok) {
      this.set(result.diagnostics);
      if (this.objectBench) {
        this.settled = true;
        if (!result.diagnostics.some((d) => d.severity === "error")) {
          this.compiled = new Map(files.map((f) => [f.path, f.content]));
        }
      }
    } else this.systemError = result.message;
  }

  /** Class outline of the same contents; a newer request makes older answers stale. A failed request keeps the last one. */
  private async loadOutline(files: { path: string; content: string }[]): Promise<void> {
    const mine = ++this.outlineSeq;
    try {
      const r = await window.jide.outline(this.exerciseId, files);
      if (mine !== this.outlineSeq || this.disposed || !r.ok) return;
      this.outline = mergeOutline(this.outline, r);
    } catch {
      /* the diagram keeps what it has */
    }
  }

  /** Takes over the diagnostics of a run (the same compile) and drops older answers still in flight. */
  setFromRun(diagnostics: Diagnostic[]): void {
    this.seq++;
    this.set(diagnostics);
  }

  private set(diagnostics: Diagnostic[]): void {
    this.systemError = "";
    this.diagnostics = diagnostics;
    this.session.setMarkers(MARKER_OWNER, markersByFile(diagnostics));
  }

  dispose(): void {
    this.disposed = true;
    clearTimeout(this.timer);
    this.session.onContentChange = undefined;
  }
}
