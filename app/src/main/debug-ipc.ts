import { ipcMain } from "electron";
import { DEBUG_CONTROLS, type BreakpointMap, type DebugControl, type DebugExpandResult, type DebugVariablesResult } from "../shared-types/debug";
import { context } from "./context";
import { t } from "./i18n";
import { activeDebug } from "./run";

const MAX_REF = 2 ** 31;
const MAX_OFFSET = 10_000_000;

function isIndex(v: unknown, max: number): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < max;
}

/**
 * IPC of the debugger (M23). Debug events travel on `jide:debug-event` to the window that started the run (like run
 * events); detached panel windows get them from that window (M10), and their commands come back the same way.
 */
export function registerDebugIpc(): void {
  ipcMain.handle("jide:debug-breakpoints-get", (_e, exerciseId: unknown): BreakpointMap => context().breakpoints.get(exerciseId));

  ipcMain.handle("jide:debug-breakpoints-set", (_e, exerciseId: unknown, file: unknown, lines: unknown, live: unknown): BreakpointMap => {
    const stored = context().breakpoints.setFile(exerciseId, file, lines);
    if (!stored) return context().breakpoints.get(exerciseId);
    // A debug run of this exercise takes the change over at once; during a plain run it only applies from the next run.
    // live === false: the file was edited during the debug run, its lines no longer match the code that runs.
    if (live === false) return stored;
    const run = activeDebug();
    if (run && run.exerciseId === exerciseId && typeof file === "string") run.session.setBreakpoints(file, stored[file] ?? []);
    return stored;
  });

  ipcMain.on("jide:debug-control", (_e, op: unknown) => {
    if (typeof op !== "string" || !(DEBUG_CONTROLS as readonly string[]).includes(op)) return;
    activeDebug()?.session.control(op as DebugControl);
  });

  ipcMain.handle("jide:debug-variables", async (_e, frame: unknown): Promise<DebugVariablesResult> => {
    const run = activeDebug();
    if (!run || !isIndex(frame, 10_000)) return { ok: false, message: t("msg.debuggerGone") };
    return run.session.variables(frame);
  });

  ipcMain.handle("jide:debug-expand", async (_e, ref: unknown, offset: unknown): Promise<DebugExpandResult> => {
    const run = activeDebug();
    if (!run || !isIndex(ref, MAX_REF) || !isIndex(offset, MAX_OFFSET)) return { ok: false, message: t("msg.debuggerGone") };
    return run.session.expand(ref, offset);
  });
}
