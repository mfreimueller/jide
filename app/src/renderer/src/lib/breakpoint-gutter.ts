import { monaco } from "./monaco";
import { normalizeLines, sameLines } from "./breakpoint-lines";

type Model = monaco.editor.ITextModel;

const DOT = "jide-bp";
const RING = "jide-bp jide-bp-ring";
/** The change of a moved breakpoint is saved after this pause in typing. */
export const BREAKPOINT_SAVE_DELAY_MS = 300;

/**
 * Breakpoints and the paused line of the files of one exercise, as decorations of the Monaco models. Decorations move
 * with the edits, so the lines follow the code; the lines are read back from them when something changes.
 * The owner of the lines is the main window (DebugController); this class is the editor's view of them.
 */
export class BreakpointGutter {
  private readonly models = new Map<string, Model>();
  private readonly marks = new Map<string, string[]>();
  private readonly paused = new Map<string, string[]>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
  /** What the owner knows per file (JSON of lines and ring), so a typing pause only reports real moves. */
  private readonly known = new Map<string, string>();
  /** A change of the lines of a file (click, F9, or moved by typing): the owner stores it. */
  onChange: ((path: string, lines: number[], ring: number[]) => void) | undefined;
  /** New breakpoints are a ring while a program runs without the debugger. */
  ringNew: () => boolean = () => false;

  addModel(path: string, model: Model): void {
    this.models.set(path, model);
    model.onDidChangeContent(() => this.schedule(path));
  }

  removeModel(path: string): void {
    clearTimeout(this.timers.get(path));
    this.timers.delete(path);
    this.models.delete(path);
    this.marks.delete(path);
    this.paused.delete(path);
  }

  has(path: string): boolean {
    return this.models.has(path);
  }

  /** Lines and ring lines of a file, read from the decorations (they know where the breakpoints moved to). */
  read(path: string): { lines: number[]; ring: number[] } {
    const model = this.models.get(path);
    const ids = this.marks.get(path) ?? [];
    if (!model || model.isDisposed()) return { lines: [], ring: [] };
    const all: number[] = [];
    const ring: number[] = [];
    for (const id of ids) {
      const range = model.getDecorationRange(id);
      if (!range) continue;
      all.push(range.startLineNumber);
      if (model.getDecorationOptions(id)?.glyphMarginClassName === RING) ring.push(range.startLineNumber);
    }
    const lines = normalizeLines(all);
    // a dot and a ring that moved onto the same line: the dot wins
    const dots = new Set(all.filter((l) => !ring.includes(l)));
    return { lines, ring: normalizeLines(ring.filter((l) => !dots.has(l))) };
  }

  /** Shows the lines the owner knows; a file with unsaved moves of its own (typing in progress) keeps them. */
  apply(path: string, lines: readonly number[], ring: readonly number[]): void {
    if (this.timers.has(path)) return;
    const model = this.models.get(path);
    if (!model || model.isDisposed()) return;
    const want = normalizeLines(lines).filter((l) => l <= model.getLineCount());
    const wantRing = normalizeLines(ring).filter((l) => want.includes(l));
    const now = this.read(path);
    if (sameLines(now.lines, want) && sameLines(now.ring, wantRing)) return;
    this.set(path, want, wantRing);
  }

  /** Click in the gutter or F9. */
  toggle(path: string, line: number): void {
    const model = this.models.get(path);
    if (!model || line < 1 || line > model.getLineCount()) return;
    const now = this.read(path);
    const lines = now.lines.includes(line) ? now.lines.filter((l) => l !== line) : normalizeLines([...now.lines, line]);
    const ring = now.ring.filter((l) => l !== line);
    if (!now.lines.includes(line) && this.ringNew()) ring.push(line);
    this.set(path, lines, ring);
    clearTimeout(this.timers.get(path));
    this.timers.delete(path);
    this.onChange?.(path, lines, normalizeLines(ring));
  }

  private set(path: string, lines: number[], ring: number[]): void {
    const model = this.models.get(path);
    if (!model) return;
    const decos = lines.map((l) => ({
      range: new monaco.Range(l, 1, l, 1),
      options: {
        glyphMarginClassName: ring.includes(l) ? RING : DOT,
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
      }
    }));
    this.marks.set(path, model.deltaDecorations(this.marks.get(path) ?? [], decos));
    this.known.set(path, JSON.stringify([lines, ring]));
  }

  private schedule(path: string): void {
    if ((this.marks.get(path) ?? []).length === 0) return;
    clearTimeout(this.timers.get(path));
    this.timers.set(
      path,
      setTimeout(() => {
        this.timers.delete(path);
        const now = this.read(path);
        const before = this.known.get(path);
        // also collapses breakpoints that ended up on one line
        this.set(path, now.lines, now.ring);
        if (this.known.get(path) !== before) this.onChange?.(path, now.lines, now.ring);
      }, BREAKPOINT_SAVE_DELAY_MS)
    );
  }

  /** Marks the paused line (yellow, with the orange bar in the margin); `undefined` removes the mark. */
  showPaused(frame: { file: string; line: number } | undefined): void {
    for (const [path, ids] of this.paused) {
      const model = this.models.get(path);
      if (model && !model.isDisposed()) model.deltaDecorations(ids, []);
    }
    this.paused.clear();
    if (!frame) return;
    const model = this.models.get(frame.file);
    if (!model || model.isDisposed()) return;
    const line = Math.min(Math.max(frame.line, 1), model.getLineCount());
    this.paused.set(
      frame.file,
      model.deltaDecorations(
        [],
        [
          {
            range: new monaco.Range(line, 1, line, 1),
            options: {
              isWholeLine: true,
              className: "jide-paused-line",
              marginClassName: "jide-paused-margin",
              stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
            }
          }
        ]
      )
    );
  }

  dispose(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    this.models.clear();
    this.marks.clear();
    this.paused.clear();
    this.onChange = undefined;
  }
}
