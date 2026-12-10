// Debugger (M23): breakpoints, pause events and variables. Contract between the main process (run.ts, debug-session.ts)
// and the renderer. The shapes of frames and variables follow debug-agent/README.md.

/** Exercise file path (as in exercise.yaml, "/" separators) -> breakpoint lines (1-based, ascending, unique). */
export type BreakpointMap = Record<string, number[]>;

export const MAX_BREAKPOINTS_PER_FILE = 200;
export const MAX_BREAKPOINT_LINE = 1_000_000;

/** Keeps well-formed lines only: integers 1..MAX_BREAKPOINT_LINE, unique, ascending, at most MAX_BREAKPOINTS_PER_FILE. */
export function cleanBreakpointLines(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set<number>();
  for (const v of raw as unknown[]) {
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_BREAKPOINT_LINE) set.add(v);
  }
  return [...set].sort((a, b) => a - b).slice(0, MAX_BREAKPOINTS_PER_FILE);
}

/** A stack frame of student code, innermost first (`index` 0 is where the program stopped). */
export interface DebugFrame {
  index: number;
  method: string;
  /** `method(argName, ...)` */
  display: string;
  /** Exercise file path. */
  file: string;
  line: number;
}

/**
 * verified: set, `effective` is the line it stops at (a line without code moves to the next line with code).
 * pending: no loaded class has code there (yet); a later `breakpoint` event may verify it.
 * ignored: hidden harness line or not a file of the exercise.
 */
export type BreakpointState = "verified" | "pending" | "ignored";

export interface BreakpointInfo {
  line: number;
  effective: number | null;
  state: BreakpointState;
}

/** Events of a debug run, on channel `jide:debug-event` (to the window that started the run, like run events). */
export type DebugEvent =
  /** The program stopped; all threads are suspended. */
  | { runId: number; kind: "paused"; reason: "breakpoint" | "step"; frames: DebugFrame[] }
  /** Weiter or a step was executed; the program runs until the next `paused` or its end. */
  | { runId: number; kind: "resumed" }
  /** State of all breakpoints of one file (the answer to a `breakpoints` request: replaces what the renderer knew). */
  | { runId: number; kind: "breakpoints"; file: string; breakpoints: BreakpointInfo[] }
  /** One pending breakpoint resolved while the program runs. */
  | { runId: number; kind: "breakpoint"; file: string; breakpoint: BreakpointInfo };

export interface DebugVariable {
  name: string;
  /** Simple Java type name; arrays with the length of the first dimension (`int[3]`). */
  type: string;
  kind: "primitive" | "string" | "null" | "object" | "array";
  /** primitive/string: as Java prints it (strings as a quoted literal); enum constants: the constant name. */
  value?: string;
  /** object/array: handle for `expand`, valid until the next resume. */
  ref?: number;
  /** array: element count; string that was cut: original number of characters. */
  length?: number;
}

/** A local that is declared later in the method: shown as "<name> erscheint hier, sobald Zeile <line> ausgeführt ist". */
export interface DebugNotYet {
  name: string;
  line: number | null;
}

export type DebugVariablesResult =
  | { ok: true; vars: DebugVariable[]; notYet: DebugNotYet[] }
  /** `message` is for the log/tooltip only (German if the run is gone, otherwise the agent's English text). */
  | { ok: false; message: string };

export type DebugExpandResult =
  | { ok: true; vars: DebugVariable[]; /** Array elements after the returned ones. */ more: number }
  | { ok: false; message: string };

export type DebugControl = "continue" | "stepOver" | "stepInto" | "stepOut";

export const DEBUG_CONTROLS: readonly DebugControl[] = ["continue", "stepOver", "stepInto", "stepOut"];

/** The debugger part of `window.jide`. */
export interface DebugApi {
  /** Breakpoints of one exercise (only on this laptop, per account; in exam mode only until the app ends). */
  breakpointsGet: (exerciseId: string) => Promise<BreakpointMap>;
  /**
   * Replaces the breakpoint lines of one file; returns all breakpoints of the exercise. During a debug run of this exercise
   * the change is also sent to the debugger (answered by a `breakpoints` event), unless `live` is false (the file was edited
   * during the debug run: its line numbers no longer match the code that runs); during a plain run it only applies from the next run.
   */
  breakpointsSet: (exerciseId: string, file: string, lines: number[], live?: boolean) => Promise<BreakpointMap>;
  /** Weiter / Schritt über / hinein / heraus. Ignored unless the debug run is paused. */
  control: (op: DebugControl) => void;
  /** Variables of a frame (`DebugFrame.index`) of the paused debug run. */
  variables: (frame: number) => Promise<DebugVariablesResult>;
  /** Fields of an object or elements of an array (`offset`: first element, up to 100 per call). */
  expand: (ref: number, offset: number) => Promise<DebugExpandResult>;
  /** Subscribes to debug events; returns the unsubscribe function. */
  onEvent: (handler: (e: DebugEvent) => void) => () => void;
}
