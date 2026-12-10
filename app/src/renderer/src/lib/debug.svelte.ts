import type { BreakpointMap, DebugControl, DebugEvent } from "../../../shared-types/debug";
import { ignoredLines } from "./breakpoint-lines";
import type { PanelDebugState } from "../../../shared-types/panel-messages";

/**
 * Debugger state of the exercise in the main window (M23), shared by the editor (T114: breakpoints, paused line,
 * debug bar) and the Variablen tab (T115). Detached windows get it as `PanelState.debug` and send their commands back
 * as `WindowMessage`s (debug-control, debug-select-frame, debug-breakpoints).
 */
export class DebugController {
  /** The running program runs under the debugger (`RunStartResult.debug`). */
  active = $state(false);
  /** Set while the program is stopped; `seq` counts the pauses of this run (1, 2, ...). */
  paused = $state<PanelDebugState["paused"]>(null);
  /** Index into `paused.frames` whose locals and line are shown (0 = where the program stopped). */
  selectedFrame = $state(0);
  /** The code was edited since this debug run started ("Code geändert" note); set by the editor side (T114). */
  codeChanged = $state(false);
  /** Files edited since this debug run started; the paused line of such a file is not marked any more. */
  editedFiles = $state.raw<string[]>([]);
  /** A program started with Ausführen runs without the debugger (breakpoints set now apply from the next run). */
  plainRunning = $state(false);
  /** Breakpoint lines per file of the exercise (also while nothing runs); the editor reads and writes them. */
  breakpoints = $state.raw<BreakpointMap>({});
  /** Subset of `breakpoints` set while a program ran without the debugger: drawn as a ring until that run ends. */
  deferred = $state.raw<BreakpointMap>({});
  /** Subset of `breakpoints` the debugger reported as `ignored`; stays until a later debug run reports the file again or the student toggles the line. */
  ignored = $state.raw<BreakpointMap>({});

  private exerciseId: string | undefined;
  private runId: number | null = null;
  /** Late events of runs that ended are dropped. */
  private lastEnded = 0;
  private seq = 0;
  private readonly unsubscribe: () => void;
  /** Extra handlers for `breakpoints`/`breakpoint` events (T114). */
  private readonly listeners = new Set<(e: DebugEvent) => void>();

  constructor() {
    this.unsubscribe = window.jide.debug.onEvent((e) => this.onEvent(e));
  }

  /** Loads the stored breakpoints of the exercise; later changes are saved for it. */
  bindExercise(exerciseId: string): void {
    this.exerciseId = exerciseId;
    void window.jide.debug.breakpointsGet(exerciseId).then(
      (map) => {
        // a click that came in while loading wins
        if (Object.keys(this.breakpoints).length === 0) this.breakpoints = map;
      },
      () => undefined
    );
  }

  /** The lines of one file changed in an editor (in this window or the detached Code window): remember and store them. */
  setBreakpoints(path: string, lines: number[], ring: number[] = [], ignored: number[] = []): void {
    this.breakpoints = withLines(this.breakpoints, path, lines);
    this.deferred = withLines(this.deferred, path, ring);
    this.ignored = withLines(this.ignored, path, ignored);
    if (this.exerciseId !== undefined) void window.jide.debug.breakpointsSet(this.exerciseId, path, lines, !this.editedFiles.includes(path)).catch(() => undefined);
  }

  /** The editor saw an edit of a file of the exercise ("Code geändert" note, paused line hidden). Only counts during a debug run. */
  fileEdited(path: string): void {
    if (!this.active) return;
    this.codeChanged = true;
    if (!this.editedFiles.includes(path)) this.editedFiles = [...this.editedFiles, path];
  }

  /** Called by RunController when Ausführen started a program. */
  runStarted(runId: number, debug: boolean): void {
    // the first pause can arrive before the result of `run` (a breakpoint in the first line)
    if (this.runId !== runId) this.reset(runId);
    this.active = debug;
    this.plainRunning = !debug;
  }

  /** Called by RunController when the program ended (any reason). */
  runEnded(runId: number): void {
    this.lastEnded = Math.max(this.lastEnded, runId);
    this.reset(null);
  }

  private reset(runId: number | null): void {
    this.runId = runId;
    this.active = false;
    this.paused = null;
    this.selectedFrame = 0;
    this.codeChanged = false;
    this.editedFiles = [];
    this.plainRunning = false;
    // the rings are gone with the run: from now on the breakpoints apply to the next run
    if (Object.keys(this.deferred).length > 0) this.deferred = {};
    this.seq = 0;
  }

  /** Weiter / Schritt über / hinein / heraus; ignored unless paused. */
  control(op: DebugControl): void {
    if (this.paused === null) return;
    window.jide.debug.control(op);
  }

  selectFrame(index: number): void {
    if (this.paused === null || index < 0 || index >= this.paused.frames.length) return;
    this.selectedFrame = index;
  }

  /** Subscribes to all debug events of the current run (after this controller applied them); returns the unsubscribe function. */
  onDebugEvent(handler: (e: DebugEvent) => void): () => void {
    this.listeners.add(handler);
    return () => this.listeners.delete(handler);
  }

  snapshot(): PanelDebugState {
    return {
      active: this.active,
      paused: this.paused === null ? null : $state.snapshot(this.paused),
      selectedFrame: this.selectedFrame,
      codeChanged: this.codeChanged,
      editedFiles: [...this.editedFiles],
      plainRunning: this.plainRunning,
      breakpoints: this.breakpoints,
      deferred: this.deferred,
      ignored: this.ignored
    };
  }

  private onEvent(e: DebugEvent): void {
    if (e.runId <= this.lastEnded) return;
    if (this.runId === null || e.runId > this.runId) this.reset(e.runId);
    else if (e.runId !== this.runId) return;
    this.active = true;
    if (e.kind === "paused") {
      this.paused = { reason: e.reason, frames: e.frames, seq: ++this.seq };
      this.selectedFrame = 0;
    } else if (e.kind === "resumed") {
      this.paused = null;
      this.selectedFrame = 0;
    }
    else if (e.kind === "breakpoints") this.ignored = withLines(this.ignored, e.file, ignoredLines(e.breakpoints));
    else if (e.kind === "breakpoint") {
      const now = (this.ignored[e.file] ?? []).filter((l) => l !== e.breakpoint.line);
      this.ignored = withLines(this.ignored, e.file, e.breakpoint.state === "ignored" ? [...now, e.breakpoint.line] : now);
    }
    for (const l of this.listeners) l(e);
  }

  dispose(): void {
    this.unsubscribe();
    this.listeners.clear();
  }
}

/** `map` with the lines of one file replaced; a file without lines is dropped. */
function withLines(map: BreakpointMap, path: string, lines: number[]): BreakpointMap {
  const next = { ...map };
  if (lines.length === 0) delete next[path];
  else next[path] = [...lines];
  return next;
}
