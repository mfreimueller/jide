import { currentLang, t } from "./i18n";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createServer, type Server, type Socket } from "node:net";
import { delimiter } from "node:path";

/** A response of the bench agent (bench-agent/README.md); everything besides id/ok is passed on as is. */
export type AgentResponse = { id: number; ok: boolean; [key: string]: unknown };

export class BenchStartError extends Error {}

/** The connection to a running bench JVM (T75). */
export interface AgentLink {
  /** Sends a request; resolves with the response once all output the call produced has been handed to `onOutput`. */
  request(msg: Record<string, unknown>): Promise<AgentResponse>;
  writeInput(text: string): void;
  /** Ends the JVM (idempotent). `onExit` still follows. */
  kill(): void;
}

export interface LinkHooks {
  /** stdout/stderr of the bench JVM (sync markers removed). */
  onOutput(stream: "stdout" | "stderr", data: Buffer): void;
  /** The JVM is gone and its output has been read. Called once. */
  onExit(code: number | null): void;
}

export interface LinkOptions {
  javaPath: string;
  agentJar: string;
  runDir: string;
  /** The student's source files (the agent maps exceptions to them). */
  files: string[];
  /** The hello of the agent must arrive within this time. */
  handshakeMs?: number;
  /** After a response, wait at most this long for the sync markers on stdout/stderr. */
  syncMs?: number;
}

export const HANDSHAKE_TIMEOUT_MS = 15_000;
export const SYNC_TIMEOUT_MS = 2_000;
const MSG_START_FAILED = (): string => t("msg.benchStartFailed");
const MSG_START_TIMEOUT = (): string => t("msg.benchStartTimeout");

const MARKER_START = Buffer.from("\u0001JIDESYNC:", "utf8");
const MARKER_END = 0x02;

/**
 * Removes the sync markers the agent writes after the output of every request (`\u0001JIDESYNC:<id>\u0002`) from
 * a byte stream and reports their ids. A marker may be split between two reads.
 */
export class SyncFilter {
  private held: Buffer = Buffer.alloc(0);

  constructor(
    private readonly emit: (data: Buffer) => void,
    private readonly onSync: (id: number) => void
  ) {}

  push(chunk: Buffer): void {
    const buf = this.held.length > 0 ? Buffer.concat([this.held, chunk]) : chunk;
    this.held = Buffer.alloc(0);
    let pos = 0;
    for (;;) {
      const idx = buf.indexOf(0x01, pos);
      if (idx < 0) {
        if (pos < buf.length) this.emit(buf.subarray(pos));
        return;
      }
      if (idx > pos) this.emit(buf.subarray(pos, idx));
      const verdict = this.match(buf, idx);
      if (verdict === "partial") {
        this.held = Buffer.from(buf.subarray(idx));
        return;
      }
      if (verdict === "no") {
        this.emit(buf.subarray(idx, idx + 1));
        pos = idx + 1;
      } else {
        pos = verdict;
      }
    }
  }

  /** Output that was held back because it might have been the start of a marker (the stream ended). */
  flush(): void {
    if (this.held.length > 0) this.emit(this.held);
    this.held = Buffer.alloc(0);
  }

  /** "partial": the buffer ends inside a possible marker; "no": not a marker; otherwise the index behind the marker. */
  private match(buf: Buffer, idx: number): "partial" | "no" | number {
    const head = Math.min(MARKER_START.length, buf.length - idx);
    if (buf.compare(MARKER_START, 0, head, idx, idx + head) !== 0) return "no";
    if (head < MARKER_START.length) return "partial";
    let i = idx + MARKER_START.length;
    const digitsFrom = i;
    while (i < buf.length && buf[i]! >= 0x30 && buf[i]! <= 0x39) i++;
    if (i >= buf.length) return "partial";
    if (buf[i] !== MARKER_END || i === digitsFrom) return "no";
    this.onSync(Number(buf.toString("latin1", digitsFrom, i)));
    return i + 1;
  }
}

/** Splits a stream of text into lines (the socket carries one JSON object per line). */
class LineBuffer {
  private rest = "";
  push(chunk: string, onLine: (line: string) => void): void {
    this.rest += chunk;
    let i;
    while ((i = this.rest.indexOf("\n")) >= 0) {
      const line = this.rest.slice(0, i);
      this.rest = this.rest.slice(i + 1);
      if (line.trim() !== "") onLine(line);
    }
  }
}

/**
 * Starts the bench JVM `java -cp <runDir>:<agent.jar> at.jide.bench.Agent <port> <token> <files>`, accepts its
 * connection on 127.0.0.1 and checks the token. Rejects with BenchStartError (the process is killed then).
 */
export async function startLink(opts: LinkOptions, hooks: LinkHooks): Promise<AgentLink> {
  const token = randomBytes(16).toString("hex");
  const server: Server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as { port: number }).port;

  const proc: ChildProcessWithoutNullStreams = spawn(
    opts.javaPath,
    [
      "-Dstdout.encoding=UTF-8",
      "-Dstderr.encoding=UTF-8",
      "-Dstdin.encoding=UTF-8",
      `-Djide.lang=${currentLang()}`, // language of the agent's messages at start; every request repeats it (live switch)
      "-cp",
      opts.runDir + delimiter + opts.agentJar,
      "at.jide.bench.Agent",
      String(port),
      token,
      ...opts.files
    ],
    { cwd: opts.runDir, stdio: ["pipe", "pipe", "pipe"], windowsHide: true }
  );

  let socket: Socket | undefined;
  let exited = false;
  let connected = false;
  let ready = false;
  const pending = new Map<number, { resolve: (r: AgentResponse) => void; reject: (e: Error) => void }>();
  const synced = { stdout: -1, stderr: -1 };
  const syncWaiters = new Set<() => void>();
  let nextId = 1;

  const filters = {
    stdout: new SyncFilter(
      (d) => hooks.onOutput("stdout", d),
      (id) => noteSync("stdout", id)
    ),
    stderr: new SyncFilter(
      (d) => hooks.onOutput("stderr", d),
      (id) => noteSync("stderr", id)
    )
  };
  function noteSync(stream: "stdout" | "stderr", id: number): void {
    synced[stream] = Math.max(synced[stream], id);
    for (const w of [...syncWaiters]) w();
  }
  proc.stdout.on("data", (d: Buffer) => filters.stdout.push(d));
  proc.stderr.on("data", (d: Buffer) => filters.stderr.push(d));
  proc.stdin.on("error", () => undefined); // JVM already gone (EPIPE)

  function waitForSync(id: number): Promise<void> {
    if (synced.stdout >= id && synced.stderr >= id) return Promise.resolve();
    return new Promise((resolve) => {
      const done = (): void => {
        if (synced.stdout >= id && synced.stderr >= id) finish();
      };
      const finish = (): void => {
        clearTimeout(timer);
        syncWaiters.delete(done);
        resolve();
      };
      const timer = setTimeout(finish, opts.syncMs ?? SYNC_TIMEOUT_MS);
      syncWaiters.add(done);
    });
  }

  function failPending(message: string): void {
    for (const p of pending.values()) p.reject(new Error(message));
    pending.clear();
  }

  const link: AgentLink = {
    request(msg) {
      return new Promise<AgentResponse>((resolve, reject) => {
        if (exited || !socket || socket.destroyed) {
          reject(new Error("closed"));
          return;
        }
        const id = nextId++;
        pending.set(id, { resolve, reject });
        socket.write(JSON.stringify({ id, lang: currentLang(), ...msg }) + "\n");
      });
    },
    writeInput(text) {
      if (!exited) proc.stdin.write(text);
    },
    kill() {
      socket?.destroy();
      proc.kill();
    }
  };

  return new Promise<AgentLink>((resolveStart, rejectStart) => {
    let settled = false;
    const startFailed = (message: string): void => {
      if (settled) return;
      settled = true;
      clearTimeout(handshakeTimer);
      server.close();
      socket?.destroy();
      proc.kill();
      rejectStart(new BenchStartError(message));
    };
    const handshakeTimer = setTimeout(() => startFailed(MSG_START_TIMEOUT()), opts.handshakeMs ?? HANDSHAKE_TIMEOUT_MS);

    proc.on("error", (e: NodeJS.ErrnoException) => {
      exited = true;
      startFailed(e.code === "ENOENT" ? t("msg.javaNotFound") : MSG_START_FAILED());
    });
    proc.on("close", (code) => {
      exited = true;
      filters.stdout.flush();
      filters.stderr.flush();
      server.close();
      socket?.destroy();
      failPending("closed");
      for (const w of [...syncWaiters]) w();
      if (!ready) startFailed(MSG_START_FAILED());
      else hooks.onExit(code);
    });

    server.on("connection", (s) => {
      if (socket) {
        s.destroy(); // only the agent we started may connect
        return;
      }
      socket = s;
      s.setNoDelay(true);
      s.setEncoding("utf8");
      s.on("error", () => undefined);
      s.on("close", () => failPending("closed"));
      const lines = new LineBuffer();
      s.on("data", (chunk: string) =>
        lines.push(chunk, (line) => {
          let msg: Record<string, unknown>;
          try {
            msg = JSON.parse(line) as Record<string, unknown>;
          } catch {
            return;
          }
          if (!connected) {
            if (msg["op"] !== "hello" || msg["token"] !== token) {
              startFailed(MSG_START_FAILED());
              return;
            }
            connected = true;
            if (!settled) {
              settled = true;
              clearTimeout(handshakeTimer);
              server.close(); // no further connections
              ready = true;
              resolveStart(link);
            }
            return;
          }
          const id = msg["id"];
          const p = typeof id === "number" ? pending.get(id) : undefined;
          if (!p || typeof id !== "number") return;
          pending.delete(id);
          // The output of the call travels on other pipes: wait until it has been read before the result is used.
          void waitForSync(id).then(() => p.resolve(msg as AgentResponse));
        })
      );
    });
  });
}
