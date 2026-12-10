import type { Diagnostic, OpenedFile, OpenedImage, ReferenceStatus, TestResult } from "./api";
import type { BreakpointMap, DebugControl, DebugFrame } from "./debug";
import type { OutlineClass } from "./outline";

/**
 * Messages between the main window (the owner of all exercise state) and the windows of detached
 * panels (M10). Main only relays them; it never looks into them.
 */

/** One change of the console; the owner records them so a new Konsole window can replay the history. */
export type ConsoleOp =
  | { op: "system"; text: string }
  | { op: "error"; text: string }
  /** Yellow note of the app, e.g. the debugger could not start. */
  | { op: "warning"; text: string }
  /**
   * Grey `▶` line of an object bench action, left open: without program output the following `result`
   * is appended to the same line; output starts on a new line.
   */
  | { op: "call"; text: string }
  /** Green line: the result of an object bench action (` → 150.0`). */
  | { op: "result"; text: string }
  | { op: "output"; stream: "stdout" | "stderr"; text: string }
  | { op: "echo"; text: string }
  | { op: "clear" }
  | { op: "running"; running: boolean };

export type RunStateName = "idle" | "starting" | "running";

export interface PanelFileInfo {
  path: string;
  editable: boolean;
  /** Lines of the student's code (the console only links stack frames that exist). */
  lineCount: number;
}

export interface PanelTestsState {
  state: "idle" | "running";
  last?: { results: TestResult[]; summary: { passed: number; total: number }; at: string };
  /** The code changed since the last run. */
  stale: boolean;
  mainFile?: string;
}

/** A file of another exercise opened to look at (M17): a read-only tab; the content is read once when it is opened. */
export interface PanelReference {
  /** The tab key (see `referenceKey`). */
  key: string;
  exerciseId: string;
  exerciseTitle: string;
  path: string;
  /** null for Scratch programs. */
  status: ReferenceStatus | null;
  content: string;
}

/** Debugger state (M23) for the detached Code window (debug bar, paused line) and Angabe window (Variablen tab). */
export interface PanelDebugState {
  /** The running program runs under the debugger. */
  active: boolean;
  /** Set while the program is stopped; `seq` counts the pauses of the run (a new pause = new values to compare). */
  paused: { reason: "breakpoint" | "step"; frames: DebugFrame[]; seq: number } | null;
  /** Index into `paused.frames` whose locals and line are shown. */
  selectedFrame: number;
  /** The code was edited since the debug run started. */
  codeChanged: boolean;
  /** Files edited since the debug run started (the paused line of such a file is no longer shown). */
  editedFiles: string[];
  /** A program runs without the debugger: breakpoints set now only apply from the next run (hollow ring). */
  plainRunning: boolean;
  /** Breakpoint lines per file (T114: the editor window shows them, the main window stores them). */
  breakpoints: BreakpointMap;
  /** Subset of `breakpoints` that was set while a program ran without the debugger (drawn as a ring). */
  deferred: BreakpointMap;
  /** Subset of `breakpoints` the debugger reported as `ignored` (drawn as a grey dot). */
  ignored: BreakpointMap;
}

/** Everything the detached panels show except the editor text; sent again after every change. */
export interface PanelState {
  saveState: "saved" | "saving" | "error";
  saveError: string;
  runState: RunStateName;
  /** objectBench: the bench JVM runs, so Stopp is enabled. */
  benchAlive?: boolean;
  /** False in the graded read-only view: nothing can be run or tested there. */
  runnable: boolean;
  files: PanelFileInfo[];
  openTabs: string[];
  active: string;
  /** Files of other exercises open as read-only tabs (their keys are in `openTabs`). */
  references: PanelReference[];
  diagnostics: Diagnostic[];
  systemError: string;
  /** objectBench: what the "▦ Klassen" tab of the Code window shows. */
  classes?: { classes: OutlineClass[] | null; uncompiled: string[] };
  /** Absent: this exercise has no tests. */
  tests?: PanelTestsState;
  debug: PanelDebugState;
  assignment: {
    markdown: string;
    deadline: string | null;
    submittedAt: string | null;
    late: boolean;
    /** Teacher preview: ISO instant it was fetched (shown instead of hand-in status / deadline). */
    previewAt?: string;
    /** Scratch: "Angabe wählen …" / "Ändern …". */
    canPick: boolean;
  };
}

export interface PanelInit {
  exercise: {
    id: string;
    title: string;
    mainFile?: string;
    objectBench?: boolean;
    /** The live editor contents, not the saved ones. */
    files: OpenedFile[];
    images: OpenedImage[];
  };
  state: PanelState;
  consoleLog: ConsoleOp[];
}

/** Owner -> detached windows. */
export type OwnerMessage =
  | { kind: "init"; panel: string; init: PanelInit }
  | { kind: "state"; state: PanelState }
  | { kind: "console-op"; op: ConsoleOp }
  /** The Code window shows the position (Probleme, stack frames, test rows). */
  | { kind: "reveal"; path: string; line: number; column: number };

/** Detached window -> owner. */
export type WindowMessage =
  | { kind: "hello"; panel: string }
  | { kind: "edit"; path: string; content: string }
  | { kind: "open-file"; path: string }
  /** The × of a reference tab in the Code window. */
  | { kind: "close-reference"; key: string }
  | { kind: "open-at"; path: string; line: number; column?: number }
  | { kind: "run" }
  | { kind: "stop" }
  | { kind: "test" }
  | { kind: "clear-console" }
  /** Local echo of what was typed into a detached Konsole, so the owner's console has it too. */
  | { kind: "console-op"; op: ConsoleOp }
  | { kind: "pick-assignment" }
  /** Debug bar / shortcuts in a detached window (M23). */
  | { kind: "debug-control"; op: DebugControl }
  /** A frame of the call stack was clicked in a detached Variablen tab. */
  | { kind: "debug-select-frame"; index: number }
  /** Breakpoints of one file changed in the detached Code window (owner stores them, T114). */
  | { kind: "debug-breakpoints"; path: string; lines: number[]; /** Subset of `lines` shown as a ring (set during a plain run). */ ring?: number[]; /** Subset of `lines` drawn as a grey dot. */ ignored?: number[] }
  /** Alt+1/2/3 typed in a detached window toggles the panel in the main window. */
  | { kind: "toggle-panel"; panel: "files" | "assign" | "bottom" };
