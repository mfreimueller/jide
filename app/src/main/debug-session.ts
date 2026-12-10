import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { t } from "./i18n";
import type {
  BreakpointInfo,
  BreakpointMap,
  BreakpointState,
  DebugControl,
  DebugEvent,
  DebugExpandResult,
  DebugFrame,
  DebugNotYet,
  DebugVariable,
  DebugVariablesResult
} from "../shared-types/debug";
import type { AgentEvent, AgentReply, DebugLink, LinkHooks } from "./debug-link";

/** What the agent needs to tell student code from the rest (`init` request). */
export interface DebugInit {
  /** The run directory with the compiled classes. */
  classDir: string;
  /** The exercise's Java files, relative to the run directory, "/" separators. */
  sources: { path: string }[];
  /** Hidden harness: lines after `afterLine` of `file` are not the student's. */
  harness?: { file: string; afterLine: number };
}

/** Why the debugger could not start; the Konsole note names the reason. */
export type FailReason = "modules" | "connect" | "other";

export type DebugEventBody = DebugEvent extends infer E ? (E extends unknown ? Omit<E, "runId"> : never) : never;

export interface SessionDeps {
  /** Starts the agent (`java -jar debug-agent.jar`). */
  startAgent(hooks: LinkHooks): DebugLink;
  /** Starts the student's program with the jdwp agent pointing at `port`; output handling stays with the caller. */
  spawnProgram(port: number): ChildProcessWithoutNullStreams;
  init: DebugInit;
  breakpoints: BreakpointMap;
  emit(e: DebugEventBody): void;
  /** The agent must report `listening` within this time. */
  listenTimeoutMs?: number;
  /** The program must attach within this time. */
  attachTimeoutMs?: number;
}

export const LISTEN_TIMEOUT_MS = 20_000;
export const ATTACH_TIMEOUT_MS = 10_000;
const STOP_TIMEOUT_MS = 1_000;

export interface FailureFacts {
  /** `agent`: no `listening` event; `connect`: the program did not attach. */
  stage: "agent" | "connect";
  /** The message of the agent's `error` event, if any. */
  agentError?: string;
  agentStderr: string;
  /** What the program's JVM wrote to stderr before it was released. */
  programStderr: string;
  /** The program could not be started at all (no java). */
  spawnFailed?: boolean;
}

/** Decides which reason the Konsole note gives. A JVM without jdwp wins, then a connection failure (its message may name a JDI exception), then missing JDI, otherwise generic. */
export function classifyFailure(f: FailureFacts): FailReason {
  const jdiMissing = /JDI is not available|SocketListen is not available|com[./]sun[./]jdi|jdk\.jdi/i;
  // (a failed connection also prints "src/jdk.jdwp.agent/...debugInit.c": the module name alone says nothing)
  const jdwpMissing = /Could not find agent library|agent library.*not found|Failed to load agent library/i;
  if (jdwpMissing.test(f.programStderr)) return "modules";
  if (/did not attach|Cannot listen/i.test(f.agentError ?? "")) return "connect";
  if (jdiMissing.test(f.agentError ?? "") || jdiMissing.test(f.agentStderr)) return "modules";
  if (f.spawnFailed) return "other";
  if (f.stage === "connect") return "connect";
  return "other";
}

/** The two Konsole lines of the fallback: warning, then the grey reason. */
export function failureNote(reason: FailReason): { warning: string; reason: string } {
  const key = reason === "modules" ? "msg.debuggerReasonModules" : reason === "connect" ? "msg.debuggerReasonConnect" : "msg.debuggerReasonOther";
  return { warning: t("msg.debuggerFailed"), reason: t(key) };
}

function cleanFrames(raw: unknown): DebugFrame[] {
  if (!Array.isArray(raw)) return [];
  const out: DebugFrame[] = [];
  for (const f of raw as unknown[]) {
    const o = f as Record<string, unknown> | null;
    if (!o || typeof o["index"] !== "number" || typeof o["file"] !== "string" || typeof o["line"] !== "number") continue;
    const method = typeof o["method"] === "string" ? o["method"] : "";
    out.push({ index: o["index"], method, display: typeof o["display"] === "string" ? o["display"] : method, file: o["file"], line: o["line"] });
  }
  return out;
}

function cleanState(v: unknown): BreakpointState {
  return v === "verified" || v === "pending" ? v : "ignored";
}

function cleanInfo(raw: unknown): BreakpointInfo | undefined {
  const o = raw as Record<string, unknown> | null;
  if (!o || typeof o["line"] !== "number") return undefined;
  return { line: o["line"], effective: typeof o["effective"] === "number" ? o["effective"] : null, state: cleanState(o["state"]) };
}

function cleanInfos(raw: unknown): BreakpointInfo[] {
  if (!Array.isArray(raw)) return [];
  return (raw as unknown[]).map(cleanInfo).filter((x): x is BreakpointInfo => x !== undefined);
}

function cleanVars(raw: unknown): DebugVariable[] {
  if (!Array.isArray(raw)) return [];
  const kinds = new Set(["primitive", "string", "null", "object", "array"]);
  const out: DebugVariable[] = [];
  for (const v of raw as unknown[]) {
    const o = v as Record<string, unknown> | null;
    if (!o || typeof o["name"] !== "string" || typeof o["type"] !== "string" || typeof o["kind"] !== "string" || !kinds.has(o["kind"])) continue;
    const x: DebugVariable = { name: o["name"], type: o["type"], kind: o["kind"] as DebugVariable["kind"] };
    if (typeof o["value"] === "string") x.value = o["value"];
    if (typeof o["ref"] === "number") x.ref = o["ref"];
    if (typeof o["length"] === "number") x.length = o["length"];
    out.push(x);
  }
  return out;
}

function cleanNotYet(raw: unknown): DebugNotYet[] {
  if (!Array.isArray(raw)) return [];
  const out: DebugNotYet[] = [];
  for (const v of raw as unknown[]) {
    if (typeof v === "string") out.push({ name: v, line: null });
    else {
      const o = v as Record<string, unknown> | null;
      if (o && typeof o["name"] === "string") out.push({ name: o["name"], line: typeof o["line"] === "number" ? o["line"] : null });
    }
  }
  return out;
}

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * One debug run: the agent, the program's JVM and the protocol between them and the renderer.
 * `connect()` brings both up and sends init + breakpoints; `go()` releases the program.
 */
export class DebugSession {
  private link: DebugLink | undefined;
  private proc: ChildProcessWithoutNullStreams | undefined;
  private state: "setup" | "ready" | "running" | "paused" | "ended" = "setup";
  private agentError: string | undefined;
  private queue: DebugEventBody[] | undefined = [];
  private programGone = false;

  constructor(private readonly deps: SessionDeps) {}

  /** The program's JVM (after a successful `connect()`). */
  get program(): ChildProcessWithoutNullStreams | undefined {
    return this.proc;
  }

  get paused(): boolean {
    return this.state === "paused";
  }

  /** Starts the agent and the program and sets everything up. On failure everything started is killed again. */
  async connect(): Promise<{ ok: true } | { ok: false; reason: FailReason }> {
    const d = this.deps;
    const link = d.startAgent({
      onEvent: (e) => this.onAgentEvent(e),
      onClose: () => this.onAgentClose()
    });
    this.link = link;
    let port: number;
    try {
      const ev = await link.waitFor("listening", d.listenTimeoutMs ?? LISTEN_TIMEOUT_MS);
      port = Number(ev["port"]);
      if (!Number.isInteger(port) || port <= 0) throw new Error("no port");
    } catch {
      return this.fail({ stage: "agent", agentStderr: link.stderr(), programStderr: "" });
    }

    let proc: ChildProcessWithoutNullStreams;
    try {
      proc = d.spawnProgram(port);
    } catch {
      return this.fail({ stage: "connect", agentStderr: link.stderr(), programStderr: "", spawnFailed: true });
    }
    this.proc = proc;
    let programStderr = "";
    let spawnFailed = false;
    // Until `go()` the program's output is the JVM's own jdwp text, never the student's: the caller attaches its output
    // handlers only when it calls go(), so nothing of this reaches the Konsole.
    proc.stdout.on("data", () => undefined);
    proc.stderr.on("data", (c: Buffer) => {
      if (this.state === "setup" && programStderr.length < 16 * 1024) programStderr += c.toString("utf8");
    });
    const goneP = new Promise<"program">((resolve) => {
      proc.once("error", () => {
        spawnFailed = true;
        this.programGone = true;
        resolve("program");
      });
      proc.once("close", () => {
        this.programGone = true;
        resolve("program");
      });
    });
    const attachedP = link.waitFor("attached", (d.attachTimeoutMs ?? ATTACH_TIMEOUT_MS) + 3000).then(
      () => "attached" as const,
      () => "agent" as const
    );
    const winner = await Promise.race([attachedP, goneP]);
    if (winner !== "attached") {
      return this.fail({
        stage: "connect",
        ...(this.agentError === undefined ? {} : { agentError: this.agentError }),
        agentStderr: link.stderr(),
        programStderr,
        spawnFailed
      });
    }

    try {
      await link.request("init", {
        sources: d.init.sources,
        classDir: d.init.classDir,
        ...(d.init.harness ? { harness: d.init.harness } : {})
      });
      for (const [file, lines] of Object.entries(d.breakpoints)) {
        const r = await link.request("breakpoints", { file, lines });
        this.emit({ kind: "breakpoints", file, breakpoints: cleanInfos(r["breakpoints"]) });
      }
    } catch {
      return this.fail({ stage: "agent", agentStderr: link.stderr(), programStderr, ...(this.agentError === undefined ? {} : { agentError: this.agentError }) });
    }
    this.state = "ready";
    return { ok: true };
  }

  private fail(facts: FailureFacts): { ok: false; reason: FailReason } {
    this.state = "ended";
    this.kill();
    return { ok: false, reason: classifyFailure(facts) };
  }

  /** Releases the program (and the events collected during the setup). */
  go(): void {
    if (this.state !== "ready" || !this.link) return;
    this.state = "running";
    const q = this.queue ?? [];
    this.queue = undefined;
    for (const e of q) this.deps.emit(e);
    this.link.request("start").catch(() => undefined);
  }

  private emit(e: DebugEventBody): void {
    if (this.queue) this.queue.push(e);
    else this.deps.emit(e);
  }

  private onAgentEvent(e: AgentEvent): void {
    switch (e.event) {
      case "paused": {
        this.state = "paused";
        this.emit({ kind: "paused", reason: e["reason"] === "breakpoint" ? "breakpoint" : "step", frames: cleanFrames(e["frames"]) });
        break;
      }
      case "resumed":
        if (this.state === "paused" || this.state === "running") this.state = "running";
        this.emit({ kind: "resumed" });
        break;
      case "breakpoint": {
        const info = cleanInfo(e);
        if (info && typeof e["file"] === "string") this.emit({ kind: "breakpoint", file: e["file"], breakpoint: info });
        break;
      }
      case "exited":
        this.state = "ended";
        break;
      case "error":
        this.agentError = typeof e["message"] === "string" ? e["message"] : "error";
        break;
    }
  }

  /** The agent ended. A paused program would hang for ever then: the debugger lets go of it (JDI dispose resumes it). */
  private onAgentClose(): void {
    if (this.state === "paused") {
      this.state = "running";
      this.emit({ kind: "resumed" });
    }
  }

  /** Weiter / Schritt ...: only while paused. */
  control(op: DebugControl): void {
    if (this.state !== "paused" || !this.link) return;
    this.state = "running";
    this.link.request(op).catch(() => undefined);
  }

  /** Replaces the breakpoints of one file in the running debugger. */
  setBreakpoints(file: string, lines: number[]): void {
    const link = this.link;
    if (!link || this.state === "ended" || link.closed) return;
    link.request("breakpoints", { file, lines }).then(
      (r) => this.emit({ kind: "breakpoints", file, breakpoints: cleanInfos(r["breakpoints"]) }),
      () => undefined
    );
  }

  async variables(frame: number): Promise<DebugVariablesResult> {
    const gone = (): DebugVariablesResult => ({ ok: false, message: t("msg.debuggerGone") });
    if (this.state !== "paused" || !this.link) return gone();
    try {
      const r: AgentReply = await this.link.request("variables", { frame });
      return { ok: true, vars: cleanVars(r["vars"]), notYet: cleanNotYet(r["notYet"]) };
    } catch (e) {
      return { ok: false, message: e instanceof Error && e.message !== "closed" ? e.message : t("msg.debuggerGone") };
    }
  }

  async expand(ref: number, offset: number): Promise<DebugExpandResult> {
    if (this.state !== "paused" || !this.link) return { ok: false, message: t("msg.debuggerGone") };
    try {
      const r: AgentReply = await this.link.request("expand", { ref, offset });
      return { ok: true, vars: cleanVars(r["vars"]), more: typeof r["more"] === "number" ? r["more"] : 0 };
    } catch (e) {
      return { ok: false, message: e instanceof Error && e.message !== "closed" ? e.message : t("msg.debuggerGone") };
    }
  }

  /**
   * Ends the program through the agent (`stop` kills the VM from inside, which also works while it is suspended at a
   * breakpoint), then kills whatever is left.
   */
  async stop(): Promise<void> {
    const link = this.link;
    if (link && !link.closed && this.state !== "setup") {
      await Promise.race([link.request("stop").catch(() => undefined), delay(STOP_TIMEOUT_MS)]);
    }
    this.kill();
  }

  /** Immediately kills the agent and the program's JVM (quit, window closed, failed setup). */
  kill(): void {
    this.state = "ended";
    this.link?.kill();
    const p = this.proc;
    if (p && !this.programGone && p.exitCode === null && p.signalCode === null) p.kill("SIGKILL");
  }
}
