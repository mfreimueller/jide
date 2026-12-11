import { t } from "./i18n";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, rmSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { app, ipcMain, type WebContents } from "electron";
import type { ConsoleOp } from "../shared-types/panel-messages";
import type { RunEndReason, RunEvent, RunStartResult } from "../shared-types/api";
import { benchBeforeRun, benchProgramRunning, benchWriteInput } from "./bench";
import { isTesting } from "./busy";
import { buildRequest, helper, helperMessage } from "./compile";
import { context } from "./context";
import { debuggerAvailable } from "./debug-availability";
import { startAgent } from "./debug-link";
import { buildInit, decideRun, exerciseBreakpoints, programArgs } from "./debug-plan";
import { ATTACH_TIMEOUT_MS, DebugSession, failureNote, type DebugEventBody, type FailReason } from "./debug-session";
import { examAutosaveSoon } from "./exam-session";
import { findExercise } from "./exercises";
import { chooseMainClass } from "./main-class";
import { debugAgentJarPath, javaExecutable } from "./java";
import { OutputBatcher } from "./output";

const MAX_INPUT_CHARS = 64 * 1024;

interface ActiveRun {
  id: number;
  proc: ChildProcessWithoutNullStreams;
  runDir: string;
  stopRequested: boolean;
  /** The exercise the program belongs to (breakpoint changes of that exercise reach the debugger). */
  exerciseId: string;
  /** Set when the program runs under the debugger. */
  session?: DebugSession;
}

let starting = false;
let active: ActiveRun | undefined;
let runCounter = 0;

function removeDir(dir: string): Promise<void> {
  return rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
}

function syncBench(): void {
  benchProgramRunning(starting || active !== undefined);
}

/** True while a program is starting or running (also under the debugger, also while it is paused). */
export function isProgramRunning(): boolean {
  return starting || active !== undefined;
}

/** The debug session of the running program, if it runs under the debugger. */
export function activeDebug(): { exerciseId: string; session: DebugSession } | undefined {
  return active?.session ? { exerciseId: active.exerciseId, session: active.session } : undefined;
}

/**
 * Ends a program, and its debug agent if it has one. `immediate`: kill right away (quit, window closed, output limit);
 * otherwise a debug run is stopped through the agent first, which also works while the program is paused.
 */
function stopProgram(run: ActiveRun, immediate: boolean): void {
  if (!run.session) run.proc.kill();
  else if (immediate) run.session.kill();
  else void run.session.stop();
}

/** Kills a running program (leaving the exercise, closing the app). */
export function killRun(immediate = false): void {
  if (!active) return;
  active.stopRequested = true;
  stopProgram(active, immediate);
}

/** The student's program; with `jdwpPort` it waits (suspended) for the debugger to attach on that local port. */
function spawnProgram(runDir: string, mainClass: string, jdwpPort?: number): ChildProcessWithoutNullStreams {
  return spawn(javaExecutable(), programArgs(runDir, mainClass, jdwpPort), { cwd: runDir, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
}

/** The two Konsole lines when the debugger could not start: the warning, then the grey reason. */
function failureOps(reason: FailReason): ConsoleOp[] {
  const note = failureNote(reason);
  return [
    { op: "warning", text: note.warning },
    { op: "system", text: note.reason }
  ];
}

interface RunOptions {
  exerciseId: string;
  /** The program runs under this debugger; it is released after the output handlers are wired. */
  session?: DebugSession;
  /** Plain run although the debugger was wanted: the Konsole says why before the output. */
  note?: FailReason;
}

function runProgram(sender: WebContents, id: number, runDir: string, proc: ChildProcessWithoutNullStreams, opts: RunOptions): void {
  const send = (e: RunEvent): void => {
    if (!sender.isDestroyed()) sender.send("jide:run-event", e);
  };
  const run: ActiveRun = { id, proc, runDir, stopRequested: false, exerciseId: opts.exerciseId, ...(opts.session ? { session: opts.session } : {}) };
  active = run;
  syncBench();
  let limitHit = false;
  let ended = false;

  const batcher = new OutputBatcher(
    (chunks) => send({ runId: id, kind: "output", chunks }),
    () => {
      limitHit = true;
      stopProgram(run, true);
    }
  );
  const onDestroyed = (): void => killRun(true);
  sender.once("destroyed", onDestroyed);
  if (sender.isDestroyed()) killRun(true);

  const end = (reason: RunEndReason, code: number | null, message?: string): void => {
    if (ended) return;
    ended = true;
    sender.removeListener("destroyed", onDestroyed);
    batcher.finish();
    opts.session?.kill(); // the agent goes with the program
    if (active === run) active = undefined;
    syncBench();
    send({ runId: id, kind: "ended", reason, code, ...(message ? { message } : {}) });
    void removeDir(runDir);
  };

  const started = (): void => {
    send({ runId: id, kind: "started" });
    if (opts.note) send({ runId: id, kind: "console", ops: failureOps(opts.note) });
  };
  const wireOutput = (): void => {
    proc.stdout.on("data", (d: Buffer) => batcher.push("stdout", d));
    proc.stderr.on("data", (d: Buffer) => batcher.push("stderr", d));
  };

  proc.on("error", (e: NodeJS.ErrnoException) => {
    end("failed", null, e.code === "ENOENT" ? t("msg.javaNotFound") : t("msg.programStartFailed"));
  });
  proc.stdin.on("error", () => undefined); // program already ended (EPIPE)
  proc.on("close", (code) => {
    const reason: RunEndReason = limitHit ? "output-limit" : run.stopRequested ? "stopped" : "exited";
    end(reason, code);
  });

  const session = opts.session;
  if (session) {
    // The program is suspended until `go()`. The renderer learns the run id from the answer of jide:run first: the release
    // happens after the handler returned, and output handlers are attached only now, so the JVM's jdwp text never shows.
    setImmediate(() => {
      if (ended) return;
      wireOutput();
      started();
      session.go();
    });
  } else {
    wireOutput();
    proc.on("spawn", started);
  }
}

export function registerRunIpc(): void {
  app.on("before-quit", () => killRun(true));
  app.on("will-quit", () => {
    if (active) rmSync(active.runDir, { recursive: true, force: true, maxRetries: 3 });
  });

  ipcMain.handle("jide:run", async (e, id: unknown, files: unknown, activeFile: unknown): Promise<RunStartResult> => {
    if (starting || active || isTesting()) return { ok: false, message: t("msg.programRunning") };
    starting = true;
    syncBench();
    let runDir: string | undefined;
    try {
      const ex = await findExercise(id);
      if (!ex) return { ok: false, message: t("msg.noSuchExercise") };
      if (ex.mainFile === undefined) return { ok: false, message: t("msg.noMainFile") };
      // A fresh directory per run, so nothing of an earlier run is ever on the class path.
      runDir = await mkdtemp(join(tmpdir(), "jide-run-"));
      const req = buildRequest(ex, files, runDir);
      if (!req) return { ok: false, message: t("msg.invalidRequest") };
      let result;
      try {
        result = await helper.compile(req);
      } catch (err) {
        return { ok: false, message: helperMessage(err) };
      }
      if (!result.success) {
        return { ok: true, started: false, diagnostics: result.diagnostics };
      }
      const resources = join(ex.dir, "resources");
      if (existsSync(resources)) await cp(resources, runDir, { recursive: true });
      const mainClass = chooseMainClass({ ...ex, mainFile: ex.mainFile }, req, activeFile);
      const exerciseId = typeof id === "string" ? id : "";
      benchBeforeRun(); // Ausführen clears the object bench: one program uses the Konsole at a time
      const runId = ++runCounter;
      const sender = e.sender;

      // Breakpoints: under the debugger if there is at least one and the debugger is available, otherwise as always.
      const stored = exerciseBreakpoints(
        context().breakpoints.get(exerciseId),
        ex.files.map((f) => f.path)
      );
      const wanted = Object.keys(stored).length > 0;
      const decision = decideRun(stored, wanted && (await debuggerAvailable()));
      let session: DebugSession | undefined;
      let note: FailReason | undefined = decision.kind === "plain-with-note" ? decision.reason : undefined;
      if (decision.kind === "debug") {
        const dir = runDir;
        const candidate = new DebugSession({
          startAgent: (hooks) => startAgent({ javaPath: javaExecutable(), agentJar: debugAgentJarPath(), attachTimeoutMs: ATTACH_TIMEOUT_MS }, hooks),
          spawnProgram: (port) => spawnProgram(dir, mainClass, port),
          init: buildInit(req, dir),
          breakpoints: decision.breakpoints,
          emit: (body: DebugEventBody) => {
            if (!sender.isDestroyed()) sender.send("jide:debug-event", { runId, ...body });
          }
        });
        const r = await candidate.connect();
        if (r.ok) session = candidate;
        else note = r.reason; // nothing of the failed attempt is kept: the program starts again below, plainly
      }

      runProgram(sender, runId, runDir, session?.program ?? spawnProgram(runDir, mainClass), {
        exerciseId,
        ...(session ? { session } : {}),
        ...(note ? { note } : {})
      });
      runDir = undefined; // now owned by the running program, which removes it when it ends
      return { ok: true, started: true, runId, debug: session !== undefined, diagnostics: result.diagnostics };
    } finally {
      starting = false;
      syncBench();
      examAutosaveSoon(id);
      if (runDir) void removeDir(runDir);
    }
  });

  ipcMain.on("jide:run-stop", () => killRun());

  ipcMain.on("jide:run-input", (_e, text: unknown) => {
    if (typeof text !== "string" || text.length > MAX_INPUT_CHARS) return;
    if (active) active.proc.stdin.write(text);
    else benchWriteInput(text); // a bench call may be waiting for input
  });
}
