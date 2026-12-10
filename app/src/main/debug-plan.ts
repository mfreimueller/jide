import type { BreakpointMap } from "../shared-types/debug";
import type { HelperCompileRequest } from "./helper";
import type { DebugInit } from "./debug-session";

/**
 * Number of lines of a text like java-helper's HelperCompiler.countLines: a trailing line terminator does not start
 * a new line; terminators are \n, \r and \r\n.
 */
export function countLines(s: string): number {
  if (s === "") return 0;
  let lines = 1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\r" && s[i + 1] === "\n") i++;
    if (c === "\n" || c === "\r") lines++;
  }
  const last = s[s.length - 1];
  if (last === "\n" || last === "\r") lines--;
  return lines;
}

/** The stored breakpoints that belong to files of the exercise (a renamed or removed file leaves stale entries behind). */
export function exerciseBreakpoints(stored: BreakpointMap, paths: string[]): BreakpointMap {
  const mine = new Set(paths);
  const out: BreakpointMap = {};
  for (const [file, lines] of Object.entries(stored)) {
    if (mine.has(file) && lines.length > 0) out[file] = lines;
  }
  return out;
}

export interface AvailabilityEnv {
  exam: boolean;
  /** Exam mode: the answer of the start-up probe (exam-state.ts). */
  examAvailable: () => boolean;
  packaged: boolean;
  /** Dev and tests: asks the java of the run (cached by the caller). */
  probe: () => Promise<boolean>;
}

/**
 * Can programs run under the debugger? Exam mode: the student's JDK, probed at start-up. Installed app: the bundled
 * runtime, which has `jdk.jdi` and `jdk.jdwp.agent` since T111. Dev and tests: the java of JAVA_HOME (or the PATH).
 */
export function decideAvailability(env: AvailabilityEnv): Promise<boolean> {
  if (env.exam) return Promise.resolve(env.examAvailable());
  if (env.packaged) return Promise.resolve(true);
  return env.probe();
}

/** Arguments of the program's JVM; with `jdwpPort` it waits (suspended) for the debugger to attach on that local port. */
export function programArgs(runDir: string, mainClass: string, jdwpPort?: number): string[] {
  return [
    "-Dstdout.encoding=UTF-8",
    "-Dstderr.encoding=UTF-8",
    "-Dstdin.encoding=UTF-8",
    ...(jdwpPort === undefined ? [] : [`-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=127.0.0.1:${jdwpPort}`]),
    "-cp",
    runDir,
    mainClass
  ];
}

export type RunDecision =
  /** Run under the debugger. */
  | { kind: "debug"; breakpoints: BreakpointMap }
  /** Run as always: no breakpoints, or none that count. */
  | { kind: "plain" }
  /** Breakpoints exist but the debugger is unavailable: run plainly and say why in the Konsole. */
  | { kind: "plain-with-note"; reason: "modules" };

/** Ausführen: under the debugger if there is at least one breakpoint and the debugger is available. */
export function decideRun(breakpoints: BreakpointMap, debuggerAvailable: boolean): RunDecision {
  if (Object.keys(breakpoints).length === 0) return { kind: "plain" };
  if (!debuggerAvailable) return { kind: "plain-with-note", reason: "modules" };
  return { kind: "debug", breakpoints };
}

/** The `init` message of the agent for this compile request: the Java files and, with a hidden main, where the student's code ends. */
export function buildInit(req: HelperCompileRequest, classDir: string): DebugInit {
  const init: DebugInit = {
    classDir,
    sources: req.files.filter((f) => f.path.endsWith(".java")).map((f) => ({ path: f.path.replace(/\\/g, "/") }))
  };
  if (req.harness) {
    const target = req.files.find((f) => f.path === req.harness!.appendTo);
    if (target) init.harness = { file: target.path.replace(/\\/g, "/"), afterLine: countLines(target.content) };
  }
  return init;
}
