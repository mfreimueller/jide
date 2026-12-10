import { spawn } from "node:child_process";

/** An event of the debug agent (debug-agent/README.md): `{"event":"paused", ...}`. */
export type AgentEvent = { event: string; [key: string]: unknown };

/** A successful reply of the agent; everything besides id/ok is passed on as is. */
export type AgentReply = Record<string, unknown>;

/** The connection to a running debug agent (JSON lines on its stdin/stdout). */
export interface DebugLink {
  /** Sends a request; resolves with the reply, rejects with the agent's error text or `Error("closed")`. */
  request(op: string, fields?: Record<string, unknown>): Promise<AgentReply>;
  /** Resolves with the first event called `name` (also one that already arrived); rejects when the agent ends or after `timeoutMs`. */
  waitFor(name: string, timeoutMs: number): Promise<AgentEvent>;
  /** Everything the agent wrote to stderr so far (diagnostics, e.g. a missing module). */
  stderr(): string;
  /** True once the agent process is gone. */
  readonly closed: boolean;
  /** Ends the agent (stdin closed, then killed). Idempotent. */
  kill(): void;
}

export interface LinkOptions {
  javaPath: string;
  agentJar: string;
  /** How long the agent waits for the program to attach (`--timeout`). */
  attachTimeoutMs: number;
}

export interface LinkHooks {
  /** Every event of the agent, in order. */
  onEvent(e: AgentEvent): void;
  /** The agent process is gone (after its last event). Called once. */
  onClose(code: number | null): void;
}

const MAX_STDERR = 16 * 1024;

/** Starts `java -jar debug-agent.jar --timeout <ms>`. Never throws: a failed start shows as a closed link. */
export function startAgent(opts: LinkOptions, hooks: LinkHooks): DebugLink {
  const proc = spawn(opts.javaPath, ["-Dstdout.encoding=UTF-8", "-Dstderr.encoding=UTF-8", "-jar", opts.agentJar, "--timeout", String(opts.attachTimeoutMs)], {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });
  proc.stdout.setEncoding("utf8");
  proc.stderr.setEncoding("utf8");
  const pending = new Map<number, { resolve: (r: AgentReply) => void; reject: (e: Error) => void }>();
  const history: AgentEvent[] = [];
  const waiters = new Set<{ name: string; resolve: (e: AgentEvent) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  let nextId = 1;
  let closed = false;
  let rest = "";
  let err = "";

  function onLine(line: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    if (typeof msg["event"] === "string") {
      const e = msg as AgentEvent;
      history.push(e);
      for (const w of [...waiters]) {
        if (w.name === e.event) {
          clearTimeout(w.timer);
          waiters.delete(w);
          w.resolve(e);
        }
      }
      hooks.onEvent(e);
      return;
    }
    const id = msg["id"];
    const p = typeof id === "number" ? pending.get(id) : undefined;
    if (!p || typeof id !== "number") return;
    pending.delete(id);
    if (typeof msg["error"] === "string") p.reject(new Error(msg["error"]));
    else p.resolve(msg);
  }

  proc.stdout.on("data", (chunk: string) => {
    rest += chunk;
    let i;
    while ((i = rest.indexOf("\n")) >= 0) {
      const line = rest.slice(0, i);
      rest = rest.slice(i + 1);
      if (line.trim() !== "") onLine(line);
    }
  });
  proc.stderr.on("data", (chunk: string) => {
    if (err.length < MAX_STDERR) err += chunk;
  });
  proc.stdin.on("error", () => undefined); // agent already gone (EPIPE)

  function finish(code: number | null, message: string): void {
    if (closed) return;
    closed = true;
    for (const p of pending.values()) p.reject(new Error("closed"));
    pending.clear();
    for (const w of [...waiters]) {
      clearTimeout(w.timer);
      w.reject(new Error(message));
    }
    waiters.clear();
    hooks.onClose(code);
  }
  proc.on("error", (e: NodeJS.ErrnoException) => finish(null, e.code === "ENOENT" ? "java not found" : "agent could not start"));
  proc.on("close", (code) => finish(code, "agent exited"));

  return {
    request(op, fields) {
      return new Promise<AgentReply>((resolve, reject) => {
        if (closed || !proc.stdin.writable) {
          reject(new Error("closed"));
          return;
        }
        const id = nextId++;
        pending.set(id, { resolve, reject });
        proc.stdin.write(JSON.stringify({ id, op, ...fields }) + "\n");
      });
    },
    waitFor(name, timeoutMs) {
      const seen = history.find((e) => e.event === name);
      if (seen) return Promise.resolve(seen);
      return new Promise<AgentEvent>((resolve, reject) => {
        if (closed) {
          reject(new Error("agent exited"));
          return;
        }
        const w = {
          name,
          resolve,
          reject,
          timer: setTimeout(() => {
            waiters.delete(w);
            reject(new Error(`timeout waiting for ${name}`));
          }, timeoutMs)
        };
        waiters.add(w);
      });
    },
    stderr: () => err,
    get closed() {
      return closed;
    },
    kill() {
      if (closed) return;
      proc.stdin.end();
      proc.kill();
    }
  };
}
