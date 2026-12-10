import { app } from "electron";
import { decideAvailability } from "./debug-plan";
import { examDebuggerAvailable, examMode } from "./exam-state";
import { javaExecutable } from "./java";
import { hasDebuggerModules, runJavaProbe } from "./jdk";

let probed: Promise<boolean> | undefined;

/** The java of dev/tests is probed once per process. */
function probeOnce(): Promise<boolean> {
  probed ??= hasDebuggerModules(javaExecutable(), runJavaProbe);
  return probed;
}

export function debuggerAvailable(): Promise<boolean> {
  return decideAvailability({ exam: examMode() !== undefined, examAvailable: examDebuggerAvailable, packaged: app.isPackaged, probe: probeOnce });
}
