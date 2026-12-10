import { monaco } from "./monaco";
import { normalizeLines, sameLines } from "./breakpoint-lines";

type Model = monaco.editor.ITextModel;

const DOT = "jide-bp";
const RING = "jide-bp jide-bp-ring";
const IGNORED = "jide-bp jide-bp-ignored";
/** The change of a moved breakpoint is saved after this pause in typing. */
export const BREAKPOINT_SAVE_DELAY_MS = 300;

/** The breakpoints of one file as the gutter shows them: all lines, and the lines drawn as ring / grey dot. */
export interface GutterLines {
  lines: number[];
  ring: number[];
  ignored: number[];
}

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
  /** What the owner knows per file (JSON), so a typing pause only reports real moves. */
  private readonly known = new Map<string, string>();
  /** A change of the lines of a file (click, F9, or moved by typing): the owner stores it. */
  onChange: ((path: string, now: GutterLines) => void) | undefined;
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

  /** Lines, ring lines and ignored lines of a file, read from the decorations (they know where the breakpoints moved to). */
  read(path: string): GutterLines {
    const model = this.models.get(path);
    const ids = this.marks.get(path) ?? [];
    if (!model || model.isDisposed()) return { lines: [], ring: [], ignored: [] };
    const dot: number[] = [];
    const ring: number[] = [];
    const ignored: number[] = [];
    for (const id of ids) {
      const range = model.getDecorationRange(id);
      if (!range) continue;
      const cls = model.getDecorationOptions(id)?.glyphMarginClassName;
      (cls === RING ? ring : cls === IGNORED ? ignored : dot).push(range.startLineNumber);
    }
    // breakpoints that moved onto one line: the normal dot wins over a ring, a ring over a grey dot
    const dots = new Set(dot);
    const ringOnly = normalizeLines(ring.filter((l) => !dots.has(l)));
    const ignoredOnly = normalizeLines(ignored.filter((l) => !dots.has(l) && !ring.includes(l)));
    return { lines: normalizeLines([...dot, ...ring, ...ignored]), ring: ringOnly, ignored: ignoredOnly };
  }

  /** Shows the lines the owner knows; a file with unsaved moves of its own (typing in progress) keeps them. */
  apply(path: string, lines: readonly number[], ring: readonly number[], ignored: readonly number[] = []): void {
    if (this.timers.has(path)) return;
    const model = this.models.get(path);
    if (!model || model.isDisposed()) return;
    const want = normalizeLines(lines).filter((l) => l <= model.getLineCount());
    const wantRing = normalizeLines(ring).filter((l) => want.includes(l));
    const wantIgnored = normalizeLines(ignored).filter((l) => want.includes(l) && !wantRing.includes(l));
    const now = this.read(path);
    if (sameLines(now.lines, want) && sameLines(now.ring, wantRing) && sameLines(now.ignored, wantIgnored)) return;
    this.set(path, { lines: want, ring: wantRing, ignored: wantIgnored });
  }

  /** Click in the gutter or F9. A toggled breakpoint loses its grey look (it is a new breakpoint then). */
  toggle(path: string, line: number): void {
    const model = this.models.get(path);
    if (!model || line < 1 || line > model.getLineCount()) return;
    const now = this.read(path);
    const had = now.lines.includes(line);
    const lines = had ? now.lines.filter((l) => l !== line) : normalizeLines([...now.lines, line]);
    const ring = now.ring.filter((l) => l !== line);
    if (!had && this.ringNew()) ring.push(line);
    const next = { lines, ring: normalizeLines(ring), ignored: now.ignored.filter((l) => l !== line) };
    this.set(path, next);
    clearTimeout(this.timers.get(path));
    this.timers.delete(path);
    this.onChange?.(path, next);
  }

  private set(path: string, now: GutterLines): void {
    const model = this.models.get(path);
    if (!model) return;
    const decos = now.lines.map((l) => ({
      range: new monaco.Range(l, 1, l, 1),
      options: {
        glyphMarginClassName: now.ring.includes(l) ? RING : now.ignored.includes(l) ? IGNORED : DOT,
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
      }
    }));
    this.marks.set(path, model.deltaDecorations(this.marks.get(path) ?? [], decos));
    this.known.set(path, JSON.stringify([now.lines, now.ring, now.ignored]));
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
        this.set(path, now);
        if (this.known.get(path) !== before) this.onChange?.(path, now);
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
