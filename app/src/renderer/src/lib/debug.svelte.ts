import type { DebugControl, DebugEvent } from "../../../shared-types/debug";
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

  /** Called by RunController when Ausführen started a program. */
  runStarted(runId: number, debug: boolean): void {
    // the first pause can arrive before the result of `run` (a breakpoint in the first line)
    if (this.runId !== runId) this.reset(runId);
    this.active = debug;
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
      codeChanged: this.codeChanged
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
    for (const l of this.listeners) l(e);
  }

  dispose(): void {
    this.unsubscribe();
    this.listeners.clear();
  }
}
