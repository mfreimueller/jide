import { spawn, spawnSync, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { loadExercise } from "@jide/shared";
import type { DebugEvent } from "../shared-types/debug";
import { startAgent } from "./debug-link";
import { buildInit, programArgs } from "./debug-plan";
import { ATTACH_TIMEOUT_MS, DebugSession, type DebugEventBody } from "./debug-session";
import { HelperClient, type HelperCompileRequest } from "./helper";

/**
 * Against the real jars (java-helper and debug-agent) and a real JVM; needs a JDK with jdk.jdi:
 * `npm run build -w java-helper -w debug-agent` builds the jars first.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..", "..");
const helperJar = resolve(root, "java-helper", "target", "java-helper.jar");
const agentJar = resolve(root, "debug-agent", "target", "debug-agent.jar");
const hasJdi = spawnSync("java", ["--list-modules"]).stdout?.toString().includes("jdk.jdi") ?? false;
const integration = hasJdi && existsSync(helperJar) && existsSync(agentJar);

const PROG = `public class Prog {
    static int add(int a, int b) {
        int s = a + b;
        return s;
    }

    public static void main(String[] args) {
        int x = add(2, 3);
        System.out.println("Summe: " + x);
        System.out.println("fertig");
    }
}
`;

describe.skipIf(!integration)("debugger against the real agent and a real JVM", () => {
  vi.setConfig({ testTimeout: 30_000 });
  const helper = new HelperClient("java", helperJar);
  afterAll(() => helper.shutdown());
  const cleanup: (() => void | Promise<void>)[] = [];
  afterEach(async () => {
    // last registered first: the session (its JVM runs in the dir) ends before the dir is removed
    for (const c of cleanup.splice(0).reverse()) await c();
  });

  /** Compiles into a fresh run dir (helper compiles with -g). */
  async function compile(req: HelperCompileRequest): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "jide-dbgtest-"));
    // on Windows a JVM that is still exiting keeps the dir busy; a leftover temp dir must not fail the run
    cleanup.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => undefined));
    const r = await helper.compile({ ...req, outDir: dir });
    expect(r.success, JSON.stringify(r.diagnostics)).toBe(true);
    return dir;
  }

  interface Run {
    session: DebugSession;
    proc: ChildProcessWithoutNullStreams;
    events: DebugEventBody[];
    output: () => string;
    waitEvent: (kind: DebugEvent["kind"], from?: number) => Promise<DebugEventBody>;
    exited: Promise<number | null>;
  }

  async function debugRun(req: HelperCompileRequest, mainClass: string, breakpoints: Record<string, number[]>, jar = agentJar): Promise<{ run?: Run; reason?: string; dir: string }> {
    const dir = await compile(req);
    const events: DebugEventBody[] = [];
    const session = new DebugSession({
      startAgent: (hooks) => startAgent({ javaPath: "java", agentJar: jar, attachTimeoutMs: ATTACH_TIMEOUT_MS }, hooks),
      spawnProgram: (port) => spawn("java", programArgs(dir, mainClass, port), { cwd: dir, stdio: ["pipe", "pipe", "pipe"] }),
      init: buildInit(req, dir),
      breakpoints,
      emit: (e) => events.push(e)
    });
    const r = await session.connect();
    if (!r.ok) return { reason: r.reason, dir };
    const proc = session.program!;
    cleanup.push(() => session.kill());
    let out = "";
    // like run.ts: the output is wired only when the program is released
    proc.stdout.on("data", (d: Buffer) => (out += d.toString("utf8")));
    proc.stderr.on("data", (d: Buffer) => (out += d.toString("utf8")));
    const exited = new Promise<number | null>((res) => proc.once("close", res));
    session.go();
    const waitEvent = async (kind: DebugEvent["kind"], from = 0): Promise<DebugEventBody> => {
      const until = Date.now() + 20_000;
      for (;;) {
        const e = events.slice(from).find((x) => x.kind === kind);
        if (e) return e;
        if (Date.now() > until) throw new Error(`timeout waiting for ${kind}; got ${JSON.stringify(events)}; output ${JSON.stringify(out)}`);
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    return { run: { session, proc, events, output: () => out.replace(/\r\n/g, "\n"), waitEvent, exited }, dir };
  }

  /** Waits for the next pause after `events.length` was `from`. */
  async function nextPause(run: Run, from: number): Promise<Extract<DebugEventBody, { kind: "paused" }>> {
    return (await run.waitEvent("paused", from)) as Extract<DebugEventBody, { kind: "paused" }>;
  }

  it("pauses at a breakpoint, steps, shows variables and runs to the end", async () => {
    const { run } = await debugRun({ files: [{ path: "Prog.java", content: PROG }] }, "Prog", { "Prog.java": [3] });
    expect(run).toBeDefined();
    const r = run!;
    const first = await nextPause(r, 0);
    expect(first.reason).toBe("breakpoint");
    expect(first.frames.map((f) => [f.method, f.file, f.line])).toEqual([
      ["add", "Prog.java", 3],
      ["main", "Prog.java", 8]
    ]);
    // before the class was loaded the breakpoint was pending; resolving it is reported as an event
    expect(r.events.find((e) => e.kind === "breakpoints")).toMatchObject({ file: "Prog.java", breakpoints: [{ line: 3, state: "pending" }] });
    expect(r.events.find((e) => e.kind === "breakpoint")).toMatchObject({ file: "Prog.java", breakpoint: { line: 3, effective: 3, state: "verified" } });

    const vars = await r.session.variables(0);
    expect(vars).toMatchObject({ ok: true });
    if (vars.ok) {
      expect(vars.vars.map((v) => [v.name, v.value])).toEqual([
        ["a", "2"],
        ["b", "3"]
      ]);
      expect(vars.notYet.map((n) => n.name)).toEqual(["s"]);
    }

    const mark = r.events.length;
    r.session.control("stepOver");
    const second = await nextPause(r, mark);
    expect(second.reason).toBe("step");
    expect(second.frames[0]).toMatchObject({ method: "add", line: 4 });
    const vars2 = await r.session.variables(0);
    if (vars2.ok) expect(vars2.vars.find((v) => v.name === "s")?.value).toBe("5");

    r.session.control("continue");
    await r.exited;
    expect(r.output()).toBe("Summe: 5\nfertig\n");
    expect(r.output()).not.toMatch(/Listening|JDWP|transport/i);
  });

  it("control and inspection are ignored unless paused", async () => {
    const { run } = await debugRun({ files: [{ path: "Prog.java", content: PROG }] }, "Prog", { "Prog.java": [3] });
    const r = run!;
    await nextPause(r, 0);
    const mark = r.events.length;
    r.session.control("stepInto");
    // a second command before the agent answered does nothing
    r.session.control("stepOver");
    expect(await r.waitEvent("resumed", mark)).toEqual({ kind: "resumed" });
    // the step pauses again on the next line; only then is continue accepted
    const step = await nextPause(r, mark);
    expect(step.frames[0]).toMatchObject({ method: "add", line: 4 });
    r.session.control("continue");
    await r.exited;
    expect((await r.session.variables(0)).ok).toBe(false);
  });

  it("hidden harness: stops in student code only, frames without the hidden main", async () => {
    const ex = await loadExercise(resolve(root, "examples", "maximum"));
    const student = ex.originals["Maximum.java"]!.replace("return 0;", "return a > b ? a : b;");
    const req: HelperCompileRequest = {
      files: [{ path: "Maximum.java", content: student }],
      harness: { appendTo: "Maximum.java", content: ex.harnessContent! }
    };
    const lineOfReturn = student.split("\n").findIndex((l) => l.includes("return a > b")) + 1;
    // the comment line before the first statement moves to the return statement
    const lineOfComment = student.split("\n").findIndex((l) => l.includes("Dein Code kommt hierher")) + 1;
    expect(lineOfComment).toBeGreaterThan(0);
    expect(lineOfComment).toBeLessThan(lineOfReturn);
    const { run } = await debugRun(req, "Maximum", { "Maximum.java": [lineOfComment] });
    const r = run!;
    const first = await nextPause(r, 0);
    expect(r.events.find((e) => e.kind === "breakpoint")).toMatchObject({ breakpoint: { line: lineOfComment, effective: lineOfReturn, state: "verified" } });
    expect(first.frames.map((f) => [f.method, f.line])).toEqual([["maximum", lineOfReturn]]);
    const vars = await r.session.variables(0);
    if (vars.ok) expect(vars.vars.map((v) => [v.name, v.value])).toEqual([["this", undefined], ["a", "3"], ["b", "7"]]);

    // a breakpoint on a harness line is ignored
    r.session.setBreakpoints("Maximum.java", [lineOfComment, student.split("\n").length + 1]);
    const mark = r.events.length;
    r.session.control("continue");
    const second = await nextPause(r, mark);
    expect(second.frames[0]).toMatchObject({ method: "maximum" });
    r.session.control("continue");
    await r.exited;
    expect(r.output()).toBe("maximum(3, 7) = 7\nmaximum(-4, -8) = -4\n");
    const last = [...r.events].reverse().find((e) => e.kind === "breakpoints");
    expect(last).toMatchObject({ breakpoints: [{ state: "verified" }, { state: "ignored" }] });
  });

  it("Stopp while paused ends the program and the agent", async () => {
    const { run } = await debugRun({ files: [{ path: "Prog.java", content: PROG }] }, "Prog", { "Prog.java": [3] });
    const r = run!;
    await nextPause(r, 0);
    const t0 = Date.now();
    await r.session.stop();
    await r.exited;
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.output()).toBe("");
  });

  it("a program without a breakpoint hit runs to its end and the agent exits with it", async () => {
    const { run } = await debugRun({ files: [{ path: "Prog.java", content: PROG }] }, "Prog", { "Prog.java": [99] });
    const r = run!;
    expect(r.events.find((e) => e.kind === "breakpoints")).toMatchObject({ breakpoints: [{ line: 99, state: "pending" }] });
    await r.exited;
    expect(r.output()).toBe("Summe: 5\nfertig\n");
    expect(r.events.some((e) => e.kind === "paused")).toBe(false);
  });

  it("falls back when the agent jar is missing: nothing of the attempt is left, a plain run works", async () => {
    const req = { files: [{ path: "Prog.java", content: PROG }] };
    const { reason, dir } = await debugRun(req, "Prog", { "Prog.java": [3] }, join(tmpdir(), "no-such-debug-agent.jar"));
    expect(reason).toBe("other");
    const plain = spawn("java", programArgs(dir, "Prog"), { cwd: dir, stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    plain.stdout.on("data", (d: Buffer) => (out += d.toString("utf8")));
    await new Promise((res) => plain.once("close", res));
    expect(out.replace(/\r\n/g, "\n")).toBe("Summe: 5\nfertig\n");
  });

  it("falls back as 'connect' when the program cannot attach", async () => {
    const req = { files: [{ path: "Prog.java", content: PROG }] };
    const dir = await compile(req);
    await writeFile(join(dir, "marker"), "");
    const session = new DebugSession({
      startAgent: (hooks) => startAgent({ javaPath: "java", agentJar, attachTimeoutMs: 1500 }, hooks),
      // a wrong port: the JVM's jdwp agent cannot connect and exits with a transport error
      spawnProgram: (port) => spawn("java", programArgs(dir, "Prog", port === 1 ? 2 : 1), { cwd: dir, stdio: ["pipe", "pipe", "pipe"] }),
      init: buildInit(req, dir),
      breakpoints: { "Prog.java": [3] },
      emit: () => undefined
    });
    expect(await session.connect()).toEqual({ ok: false, reason: "connect" });
  });
});
