import { t } from "./i18n";
import { rmSync } from "node:fs";
import { app, BrowserWindow, ipcMain, type WebContents } from "electron";
import type { BenchArg, BenchEvent, BenchFiles } from "../shared-types/bench";
import { BenchSession } from "./bench-session";
import { benchRunDirs, createStarter } from "./bench-start";
import { buildRequest, helper, helperMessage } from "./compile";
import { findExercise } from "./exercises";
import { benchAgentJarPath, javaExecutable } from "./java";

const MAX_TEXTS = 64;
const ARG_KINDS = new Set(["int", "long", "double", "float", "boolean", "char", "string", "null", "ref"]);
const MSG_INVALID = (): string => t("msg.invalidRequest");

const startBench = createStarter({
  findExercise,
  buildRequest,
  compile: (r) => helper.compile(r),
  compileMessage: helperMessage,
  javaPath: javaExecutable,
  agentJar: benchAgentJarPath
});

let owner: WebContents | undefined;
let ownerGone: (() => void) | undefined;

function setOwner(sender: WebContents): void {
  if (owner === sender) return;
  if (owner && ownerGone) owner.removeListener("destroyed", ownerGone);
  owner = sender;
  ownerGone = () => {
    if (owner === sender) owner = undefined;
    session.stop(true);
  };
  sender.once("destroyed", ownerGone);
}

function emit(e: BenchEvent): void {
  if (e.kind === "console") {
    if (owner && !owner.isDestroyed()) owner.send("jide:bench-event", e);
    return;
  }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && !w.webContents.isDestroyed()) w.webContents.send("jide:bench-event", e);
  }
}

const session = new BenchSession({ start: startBench, emit });

// ---------- hooks of the other main-process modules ----------

/** Ausführen is about to start a program: the bench goes away. */
export function benchBeforeRun(): void {
  session.clearForRun();
}

/** A program started with Ausführen starts/ends: bench actions are refused meanwhile. */
export function benchProgramRunning(running: boolean): void {
  session.setProgramRunning(running);
}

/** Konsole input while no program runs goes to the bench JVM. Returns false if there is none. */
export function benchWriteInput(text: string): boolean {
  if (!session.alive) return false;
  session.writeInput(text);
  return true;
}

const compileSeq = new Map<string, number>();

/** A live compile of an exercise starts; the number identifies it. */
export function benchCompileStarted(exerciseId: string): number {
  const n = (compileSeq.get(exerciseId) ?? 0) + 1;
  compileSeq.set(exerciseId, n);
  return n;
}

/** The live compile `seq` finished; only the newest one counts (an older answer may describe outdated code). */
export function benchCompileFinished(exerciseId: string, seq: number, files: { path: string; content: string }[], success: boolean): void {
  if (compileSeq.get(exerciseId) !== seq) return;
  session.onCompiled(exerciseId, files, success);
}

// ---------- IPC ----------

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

function strings(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_TEXTS || !v.every((x) => typeof x === "string")) return undefined;
  return v as string[];
}

function args(v: unknown): BenchArg[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_TEXTS) return undefined;
  const out: BenchArg[] = [];
  for (const a of v) {
    const o = a as { kind?: unknown; value?: unknown } | null;
    if (!o || typeof o.kind !== "string" || !ARG_KINDS.has(o.kind)) return undefined;
    if (o.kind === "null") out.push({ kind: "null" });
    else out.push({ kind: o.kind, value: o.value } as BenchArg);
  }
  return out;
}

function files(v: unknown): BenchFiles | undefined {
  const o = v as { exerciseId?: unknown; files?: unknown } | null;
  if (!o || typeof o.exerciseId !== "string" || !Array.isArray(o.files)) return undefined;
  const list: BenchFiles["files"] = [];
  for (const f of o.files as unknown[]) {
    const x = f as { path?: unknown; content?: unknown } | null;
    if (!x || typeof x.path !== "string" || typeof x.content !== "string") return undefined;
    list.push({ path: x.path, content: x.content });
  }
  return { exerciseId: o.exerciseId, files: list };
}

const invalid = { ok: false as const, message: MSG_INVALID() };

export function registerBenchIpc(): void {
  app.on("before-quit", () => session.dispose());
  app.on("will-quit", () => {
    for (const d of benchRunDirs) rmSync(d, { recursive: true, force: true, maxRetries: 3 });
  });

  ipcMain.handle("jide:bench-new", (e, raw: unknown) => {
    const base = files(raw);
    const r = raw as Record<string, unknown>;
    const className = str(r?.["className"]);
    const paramTypes = strings(r?.["paramTypes"]);
    const paramNames = strings(r?.["paramNames"]);
    const a = args(r?.["args"]);
    const argTexts = strings(r?.["argTexts"]);
    const name = str(r?.["name"]);
    if (!base || className === undefined || !paramTypes || !paramNames || !a || !argTexts || name === undefined) return invalid;
    setOwner(e.sender);
    return session.newObject({ ...base, className, paramTypes, paramNames, args: a, argTexts, name });
  });

  ipcMain.handle("jide:bench-call", (e, raw: unknown) => {
    const base = files(raw);
    const r = raw as Record<string, unknown>;
    const t = r?.["target"] as { object?: unknown; className?: unknown } | null;
    const method = str(r?.["method"]);
    const paramTypes = strings(r?.["paramTypes"]);
    const paramNames = strings(r?.["paramNames"]);
    const a = args(r?.["args"]);
    const argTexts = strings(r?.["argTexts"]);
    let target: { object: string } | { className: string } | undefined;
    if (t && typeof t.object === "string") target = { object: t.object };
    else if (t && typeof t.className === "string") target = { className: t.className };
    if (!base || !target || method === undefined || !paramTypes || !paramNames || !a || !argTexts) return invalid;
    setOwner(e.sender);
    return session.call({ ...base, target, method, paramTypes, paramNames, args: a, argTexts });
  });

  ipcMain.handle("jide:bench-inspect", (_e, ref: unknown) => {
    if (typeof ref !== "number" || !Number.isInteger(ref)) return invalid;
    return session.inspect(ref);
  });

  ipcMain.handle("jide:bench-statics", (e, raw: unknown) => {
    const base = files(raw);
    const className = str((raw as Record<string, unknown> | null)?.["className"]);
    if (!base || className === undefined) return invalid;
    setOwner(e.sender);
    return session.statics({ ...base, className });
  });

  ipcMain.handle("jide:bench-keep", (_e, ref: unknown, name: unknown) => {
    if (typeof ref !== "number" || !Number.isInteger(ref) || typeof name !== "string") return invalid;
    return session.keep(ref, name);
  });

  ipcMain.handle("jide:bench-remove", (_e, name: unknown) => {
    if (typeof name !== "string") return invalid;
    return session.remove(name);
  });

  ipcMain.on("jide:bench-stop", (_e, silent: unknown) => session.stop(silent === true));
  ipcMain.handle("jide:bench-state", () => session.state());
}
