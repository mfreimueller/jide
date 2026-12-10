import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentEvent, AgentReply, DebugLink, LinkHooks } from "./debug-link";
import { classifyFailure, DebugSession, failureNote, type DebugEventBody, type SessionDeps } from "./debug-session";

describe("classifyFailure", () => {
  const base = { stage: "agent" as const, agentStderr: "", programStderr: "" };
  it("a missing JDI module (agent message or JVM error) is a module problem", () => {
    expect(classifyFailure({ ...base, agentError: "JDI is not available: java.lang.NoClassDefFoundError" })).toBe("modules");
    expect(classifyFailure({ ...base, agentStderr: "Exception in thread main java.lang.NoClassDefFoundError: com/sun/jdi/Bootstrap" })).toBe("modules");
    expect(classifyFailure({ ...base, agentStderr: "Error: Module jdk.jdi not found" })).toBe("modules");
  });
  it("a program JVM without the jdwp agent is a module problem", () => {
    expect(classifyFailure({ ...base, stage: "connect", programStderr: "Error occurred during initialization of VM\nCould not find agent library jdwp" })).toBe("modules");
    expect(
      classifyFailure({
        ...base,
        stage: "connect",
        programStderr: "Error occurred during initialization of VM\nCould not find agent library jdwp",
        agentError: "The program did not attach to the debugger within 1500 ms: com.sun.jdi.connect.TransportTimeoutException"
      })
    ).toBe("modules");
  });
  it("a program that did not connect is a connection problem", () => {
    expect(classifyFailure({ ...base, stage: "connect", programStderr: "ERROR: transport error 202: connect failed: Connection refused" })).toBe("connect");
    expect(
      classifyFailure({
        ...base,
        stage: "connect",
        programStderr: "ERROR: JDWP Transport dt_socket failed to initialize, TRANSPORT_INIT(510)\nJDWP exit error AGENT_ERROR_TRANSPORT_INIT(197): No transports initialized [src/jdk.jdwp.agent/share/native/libjdwp/debugInit.c:697]"
      })
    ).toBe("connect");
    expect(classifyFailure({ ...base, agentError: "The program did not attach to the debugger within 10000 ms" })).toBe("connect");
    expect(classifyFailure({ ...base, agentError: "Cannot listen on 127.0.0.1: x" })).toBe("connect");
    expect(classifyFailure({ ...base, agentError: "The program did not attach to the debugger within 1500 ms: com.sun.jdi.connect.TransportTimeoutException" })).toBe("connect");
    expect(classifyFailure({ ...base, agentError: "Cannot listen on 127.0.0.1: com.sun.jdi.connect.IllegalConnectorArgumentsException: x" })).toBe("connect");
  });
  it("anything else is generic", () => {
    expect(classifyFailure(base)).toBe("other");
    expect(classifyFailure({ ...base, stage: "connect", spawnFailed: true })).toBe("other");
  });
});

describe("failureNote", () => {
  it("has the warning and a reason per cause", () => {
    expect(failureNote("modules")).toEqual({
      warning: "⚠ Der Debugger konnte nicht starten – dein Programm läuft ohne Haltepunkte.",
      reason: "(Grund: Dem Java auf diesem Computer fehlen die Module für den Debugger (jdk.jdi, jdk.jdwp.agent).)"
    });
    expect(failureNote("connect").reason).toBe("(Grund: Die Verbindung zum Programm wurde blockiert (Firewall?).)");
    expect(failureNote("other").reason).toMatch(/^\(Grund: /);
  });
});

class FakeLink implements DebugLink {
  requests: { op: string; fields?: Record<string, unknown> }[] = [];
  closed = false;
  killed = false;
  hooks!: LinkHooks;
  listening: AgentEvent | Error = { event: "listening", port: 4242 };
  attached: AgentEvent | Error | "never" = { event: "attached" };
  replies: Record<string, AgentReply | Error> = {};
  stderrText = "";

  request(op: string, fields?: Record<string, unknown>): Promise<AgentReply> {
    this.requests.push({ op, ...(fields ? { fields } : {}) });
    if (this.closed) return Promise.reject(new Error("closed"));
    const r = this.replies[op] ?? { ok: true };
    return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
  }
  waitFor(name: string): Promise<AgentEvent> {
    const v = name === "listening" ? this.listening : this.attached;
    if (v === "never") return new Promise(() => undefined);
    return v instanceof Error ? Promise.reject(v) : Promise.resolve(v);
  }
  stderr(): string {
    return this.stderrText;
  }
  kill(): void {
    this.killed = true;
    this.closed = true;
  }
  fire(e: AgentEvent): void {
    this.hooks.onEvent(e);
  }
}

const procs: ChildProcessWithoutNullStreams[] = [];
afterEach(() => {
  for (const p of procs.splice(0)) p.kill("SIGKILL");
});

function idleProgram(): ChildProcessWithoutNullStreams {
  const p = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: ["pipe", "pipe", "pipe"] });
  procs.push(p);
  return p;
}

/** A program that fails at once like a JVM that cannot connect to the debugger. */
function failingProgram(stderr: string): ChildProcessWithoutNullStreams {
  const p = spawn(process.execPath, ["-e", `process.stderr.write(${JSON.stringify(stderr)}); process.exit(2)`], { stdio: ["pipe", "pipe", "pipe"] });
  procs.push(p);
  return p;
}

function setup(over: Partial<SessionDeps> = {}, link = new FakeLink()) {
  const events: DebugEventBody[] = [];
  const ports: number[] = [];
  const session = new DebugSession({
    startAgent: (hooks) => {
      link.hooks = hooks;
      return link;
    },
    spawnProgram: (port) => {
      ports.push(port);
      return idleProgram();
    },
    init: { classDir: "/run", sources: [{ path: "Summe.java" }], harness: { file: "Summe.java", afterLine: 5 } },
    breakpoints: { "Summe.java": [3, 4] },
    emit: (e) => events.push(e),
    attachTimeoutMs: 50,
    ...over
  });
  return { session, link, events, ports };
}

describe("DebugSession.connect", () => {
  it("starts the program on the agent's port and sends init and the breakpoints", async () => {
    const { session, link, events, ports } = setup();
    link.replies["breakpoints"] = { ok: true, breakpoints: [{ line: 3, effective: 3, state: "verified" }, { line: 4, effective: null, state: "pending" }] };
    expect(await session.connect()).toEqual({ ok: true });
    expect(ports).toEqual([4242]);
    expect(link.requests.map((r) => r.op)).toEqual(["init", "breakpoints"]);
    expect(link.requests[0]!.fields).toEqual({ sources: [{ path: "Summe.java" }], classDir: "/run", harness: { file: "Summe.java", afterLine: 5 } });
    expect(link.requests[1]!.fields).toEqual({ file: "Summe.java", lines: [3, 4] });
    // nothing reaches the renderer before the program is released
    expect(events).toEqual([]);
    session.go();
    expect(events).toEqual([
      {
        kind: "breakpoints",
        file: "Summe.java",
        breakpoints: [
          { line: 3, effective: 3, state: "verified" },
          { line: 4, effective: null, state: "pending" }
        ]
      }
    ]);
    expect(link.requests.at(-1)!.op).toBe("start");
    session.kill();
  });

  it("leaves the harness out when there is none", async () => {
    const { session, link } = setup({ init: { classDir: "/run", sources: [{ path: "A.java" }] } });
    await session.connect();
    expect(link.requests[0]!.fields).toEqual({ sources: [{ path: "A.java" }], classDir: "/run" });
    session.kill();
  });

  it("fails as 'other' when the agent never reports listening, and kills it", async () => {
    const { session, link, ports } = setup();
    link.listening = new Error("agent exited");
    expect(await session.connect()).toEqual({ ok: false, reason: "other" });
    expect(ports).toEqual([]);
    expect(link.killed).toBe(true);
  });

  it("fails as 'modules' when the agent JVM lacks jdk.jdi", async () => {
    const { session, link } = setup();
    link.listening = new Error("agent exited");
    link.stderrText = "Exception in thread \"main\" java.lang.NoClassDefFoundError: com/sun/jdi/connect/Connector";
    expect(await session.connect()).toEqual({ ok: false, reason: "modules" });
  });

  it("fails as 'connect' when the program exits before it attached, and kills the agent", async () => {
    const link = new FakeLink();
    link.attached = "never";
    const { session } = setup({ spawnProgram: () => failingProgram("ERROR: transport error 202: connect failed: Connection refused") }, link);
    expect(await session.connect()).toEqual({ ok: false, reason: "connect" });
    expect(link.killed).toBe(true);
  });

  it("fails as 'modules' when the program's JVM has no jdwp agent", async () => {
    const link = new FakeLink();
    link.attached = "never";
    const { session } = setup({ spawnProgram: () => failingProgram("Error occurred during initialization of VM\nCould not find agent library jdwp in module jdk.jdwp.agent") }, link);
    expect(await session.connect()).toEqual({ ok: false, reason: "modules" });
  });

  it("fails as 'connect' when the agent reports that nothing attached", async () => {
    const link = new FakeLink();
    link.attached = new Error("agent exited");
    const { session } = setup({}, link);
    // the agent's error event arrives before it ends
    const p = session.connect();
    link.fire({ event: "error", message: "The program did not attach to the debugger within 50 ms: x" });
    expect(await p).toEqual({ ok: false, reason: "connect" });
    expect(link.killed).toBe(true);
  });

  it("kills the program it started when the setup fails afterwards", async () => {
    const { session, link } = setup();
    link.replies["init"] = new Error("bad init");
    expect(await session.connect()).toEqual({ ok: false, reason: "other" });
    expect(session.program?.killed).toBe(true);
  });
});

describe("DebugSession while running", () => {
  async function ready() {
    const s = setup();
    await s.session.connect();
    s.session.go();
    s.events.length = 0;
    return s;
  }
  const frames = [{ index: 0, method: "main", display: "main()", file: "Summe.java", line: 3 }];

  it("forwards paused and resumed events and tracks the state", async () => {
    const { session, link, events } = await ready();
    link.fire({ event: "paused", reason: "breakpoint", frames });
    expect(session.paused).toBe(true);
    expect(events).toEqual([{ kind: "paused", reason: "breakpoint", frames }]);
    link.fire({ event: "resumed" });
    expect(session.paused).toBe(false);
    expect(events.at(-1)).toEqual({ kind: "resumed" });
    session.kill();
  });

  it("ignores control while the program runs and sends it while paused", async () => {
    const { session, link } = await ready();
    const before = link.requests.length;
    session.control("stepOver");
    expect(link.requests.length).toBe(before);
    link.fire({ event: "paused", reason: "step", frames });
    session.control("stepOver");
    session.control("stepOver"); // a second one before the agent answered is ignored
    expect(link.requests.slice(before).map((r) => r.op)).toEqual(["stepOver"]);
    session.kill();
  });

  it("forwards a resolved pending breakpoint", async () => {
    const { session, link, events } = await ready();
    link.fire({ event: "breakpoint", file: "Summe.java", line: 8, effective: 9, state: "verified" });
    expect(events).toEqual([{ kind: "breakpoint", file: "Summe.java", breakpoint: { line: 8, effective: 9, state: "verified" } }]);
    session.kill();
  });

  it("sends changed breakpoints live and reports their state", async () => {
    const { session, link, events } = await ready();
    link.replies["breakpoints"] = { ok: true, breakpoints: [{ line: 5, effective: 6, state: "verified" }] };
    session.setBreakpoints("Summe.java", [5]);
    await new Promise((r) => setTimeout(r, 0));
    expect(link.requests.at(-1)).toEqual({ op: "breakpoints", fields: { file: "Summe.java", lines: [5] } });
    expect(events).toEqual([{ kind: "breakpoints", file: "Summe.java", breakpoints: [{ line: 5, effective: 6, state: "verified" }] }]);
    session.kill();
  });

  it("answers variables and expand only while paused", async () => {
    const { session, link } = await ready();
    expect((await session.variables(0)).ok).toBe(false);
    link.fire({ event: "paused", reason: "breakpoint", frames });
    link.replies["variables"] = {
      ok: true,
      vars: [{ name: "a", type: "int", kind: "primitive", value: "3" }, { name: "o", type: "Item", kind: "object", ref: 7 }, { junk: true }],
      notYet: [{ name: "ergebnis", line: 13 }]
    };
    expect(await session.variables(0)).toEqual({
      ok: true,
      vars: [
        { name: "a", type: "int", kind: "primitive", value: "3" },
        { name: "o", type: "Item", kind: "object", ref: 7 }
      ],
      notYet: [{ name: "ergebnis", line: 13 }]
    });
    link.replies["expand"] = { ok: true, vars: [{ name: "[0]", type: "int", kind: "primitive", value: "1" }], more: 4 };
    expect(await session.expand(9, 0)).toEqual({ ok: true, vars: [{ name: "[0]", type: "int", kind: "primitive", value: "1" }], more: 4 });
    link.replies["variables"] = new Error("Unknown frame");
    expect(await session.variables(5)).toEqual({ ok: false, message: "Unknown frame" });
    session.kill();
  });

  it("lets the paused program go when the agent ends", async () => {
    const { session, link, events } = await ready();
    link.fire({ event: "paused", reason: "breakpoint", frames });
    link.hooks.onClose(1);
    expect(session.paused).toBe(false);
    expect(events.at(-1)).toEqual({ kind: "resumed" });
    session.kill();
  });

  it("stop asks the agent to end the program, then kills the agent and the program", async () => {
    const { session, link } = await ready();
    link.fire({ event: "paused", reason: "breakpoint", frames });
    await session.stop();
    expect(link.requests.some((r) => r.op === "stop")).toBe(true);
    expect(link.killed).toBe(true);
    const p = session.program!;
    await new Promise<void>((resolve) => (p.exitCode !== null || p.signalCode !== null ? resolve() : p.once("close", () => resolve())));
  });
});
