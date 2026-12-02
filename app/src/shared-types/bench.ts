import type { Diagnostic } from "./api";
import type { ConsoleOp } from "./panel-messages";

/** Typed argument for the bench agent (see bench-agent/README.md). Parsing the student's text into these is the UI's job. */
export type BenchArg =
  | { kind: "int" | "long" | "double" | "float"; value: number }
  | { kind: "boolean"; value: boolean }
  | { kind: "char" | "string"; value: string }
  | { kind: "null" }
  /** An object of the bench (`ref` of a BenchObject) or any handle the agent handed out. */
  | { kind: "ref"; value: number };

/** A value as the agent reports it (results, fields). */
export type BenchValue =
  | { kind: "value"; type: string; text: string }
  | { kind: "null"; text: "null" }
  | { kind: "ref"; ref: number; className: string };

export interface BenchField {
  type: string;
  name: string;
  value: BenchValue;
  declaringClass: string;
}

/** A named object on the bench ("Objektbank"). */
export interface BenchObject {
  name: string;
  ref: number;
  className: string;
}

/** What the renderers need to know about the bench; pushed after every change. */
export interface BenchState {
  /** Exercise the bench belongs to; null while there is none. */
  exerciseId: string | null;
  /** The bench JVM is running (Stopp is enabled). */
  alive: boolean;
  /** Starting or running a call (e.g. waiting for input): further calls are refused. */
  busy: boolean;
  /** A program started with Ausführen runs: bench actions are refused (the UI disables them). */
  programRunning: boolean;
  objects: BenchObject[];
}

export type BenchEvent =
  | { kind: "state"; state: BenchState }
  /** Konsole lines/output of the bench; only the owner window (which keeps the Konsole) writes them. */
  | { kind: "console"; ops: ConsoleOp[] };

/** Files the bench JVM is started with (only used when it is not running yet): the current editor contents. */
export interface BenchFiles {
  exerciseId: string;
  files: { path: string; content: string }[];
}

export interface BenchExceptionInfo {
  /** Simple class name, e.g. IllegalArgumentException. */
  exception: string;
  message: string;
  /** Where in the student's code (absent if unknown). */
  file?: string;
  line?: number;
  frameClass?: string;
  frameMethod?: string;
}

export type BenchFail = {
  ok: false;
  /** German message (for exceptions the same text the Konsole shows in its first line). */
  message: string;
  /** Compile errors of the code: show them under Probleme. */
  diagnostics?: Diagnostic[];
  /** The student's code threw. */
  exception?: BenchExceptionInfo;
};

export type BenchResult<T = Record<never, never>> = ({ ok: true } & T) | BenchFail;

export interface BenchNewRequest extends BenchFiles {
  className: string;
  paramTypes: string[];
  paramNames: string[];
  args: BenchArg[];
  /** The arguments as the student typed them (for the Konsole echo). */
  argTexts: string[];
  /** Name for the object on the bench (validated in main). */
  name: string;
}

export interface BenchCallRequest extends BenchFiles {
  /** An object of the bench by name, or a class for a static method. */
  target: { object: string } | { className: string };
  method: string;
  paramTypes: string[];
  paramNames: string[];
  args: BenchArg[];
  argTexts: string[];
}

export type BenchNewResult = BenchResult<{ name: string; ref: number; className: string }>;
/** `value` is absent for void methods; a `ref` value is an object that is not on the bench (yet): see keep. */
export type BenchCallResult = BenchResult<{ value?: BenchValue }>;
export type BenchInspectResult = BenchResult<{ className: string; fields: BenchField[] }>;

export interface BenchApi {
  /** Creates an object and puts it on the bench under `name`. Starts the bench JVM on first use. */
  new: (req: BenchNewRequest) => Promise<BenchNewResult>;
  call: (req: BenchCallRequest) => Promise<BenchCallResult>;
  /** Fields of an object (every `ref` the agent handed out is valid until the bench is cleared). */
  inspect: (ref: number) => Promise<BenchInspectResult>;
  /** Static fields of a class (starts the bench JVM on first use). */
  statics: (req: BenchFiles & { className: string }) => Promise<BenchInspectResult>;
  /** "Auf Objektbank legen": gives an object (e.g. a returned one) a name. */
  keep: (ref: number, name: string) => Promise<BenchNewResult>;
  /** Takes an object off the bench. */
  remove: (name: string) => Promise<BenchResult>;
  /** Ends the bench JVM and clears the bench. `silent`: no Konsole note (leaving the exercise). */
  stop: (silent?: boolean) => void;
  /** Current state (a window that opens later asks for it). */
  getState: () => Promise<BenchState>;
  /** Subscribes to bench events (state for every window, console for the owner); returns the unsubscribe function. */
  onEvent: (handler: (e: BenchEvent) => void) => () => void;
}
