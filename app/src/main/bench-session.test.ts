import { describe, expect, it } from "vitest";
import type { BenchEvent, BenchFiles } from "../shared-types/bench";
import type { ConsoleOp } from "../shared-types/panel-messages";
import type { AgentLink, AgentResponse, LinkHooks } from "./bench-link";
import { BenchSession, MSG_BENCH_BUSY, MSG_PROGRAM_RUNNING, type StartResult } from "./bench-session";

const FILES: BenchFiles = { exerciseId: "bank", files: [{ path: "Konto.java", content: "class Konto {}" }] };

/** A bench JVM that answers from a script; `pause` keeps a response back until `release`. */
class FakeLink implements AgentLink {
  requests: Record<string, unknown>[] = [];
  killed = 0;
  hooks!: LinkHooks;
  private handler: (msg: Record<string, unknown>) => AgentResponse | Promise<AgentResponse> = (m) =>
    m["op"] === "new" ? refResponse(1) : { id: 0, ok: true };
  private rejectAll: (() => void)[] = [];

  answer(h: FakeLink["handler"]): void {
    this.handler = h;
  }

  request(msg: Record<string, unknown>): Promise<AgentResponse> {
    this.requests.push(msg);
    return new Promise((resolve, reject) => {
      this.rejectAll.push(() => reject(new Error("closed")));
      Promise.resolve(this.handler(msg)).then(resolve, reject);
    });
  }
  writeInput = (): void => undefined;
  kill(): void {
    this.killed++;
    for (const r of this.rejectAll.splice(0)) r();
  }
  /** The JVM ends by itself. */
  die(): void {
    for (const r of this.rejectAll.splice(0)) r();
    this.hooks.onExit(0);
  }
}

function setup(opts: { startResult?: (req: BenchFiles) => StartResult } = {}) {
  const events: BenchEvent[] = [];
  const links: FakeLink[] = [];
  const session = new BenchSession(
    {
      start: async (req, hooks) => {
        if (opts.startResult) {
          const r = opts.startResult(req);
          if (!r.ok) return r;
        }
        const link = new FakeLink();
        link.hooks = hooks;
        links.push(link);
        return { ok: true, link, files: req.files };
      },
      emit: (e) => events.push(e)
    },
    20
  );
  const console_ = (): ConsoleOp[] => events.flatMap((e) => (e.kind === "console" ? e.ops : []));
  const texts = (): string[] => console_().map((o) => ("text" in o ? o.text : `<${o.op}>`));
  const lastState = () => {
    const s = [...events].reverse().find((e) => e.kind === "state");
    return s && s.kind === "state" ? s.state : undefined;
  };
  return { session, events, links, console_, texts, lastState };
}

const newKonto = (name: string, className = "Konto") => ({
  ...FILES,
  className,
  paramTypes: ["String"],
  paramNames: ["inhaber"],
  args: [{ kind: "string" as const, value: "Anna" }],
  argTexts: ['"Anna"'],
  name
});

function refResponse(ref: number, className = "Konto"): AgentResponse {
  return { id: 1, ok: true, value: { kind: "ref", ref, className } };
}

describe("BenchSession lifecycle", () => {
  it("starts lazily with the first action and puts the new object on the bench", async () => {
    const t = setup();
    expect(t.links).toHaveLength(0);
    expect(t.session.state()).toMatchObject({ alive: false, busy: false, objects: [] });
    // the link is created inside start(); answer its first request
    const p = t.session.newObject(newKonto("konto1"));
    expect(await p).toEqual({ ok: true, name: "konto1", ref: 1, className: "Konto" });
    expect(t.links[0]!.requests[0]).toMatchObject({ op: "new", class: "Konto", paramTypes: ["String"] });
    expect(t.lastState()).toEqual({
      exerciseId: "bank",
      alive: true,
      busy: false,
      programRunning: false,
      objects: [{ name: "konto1", ref: 1, className: "Konto" }]
    });
    expect(t.texts()).toEqual(['▶ new Konto("Anna")', " → konto1"]);
    expect(t.console_()[0]!.op).toBe("system");
    expect(t.console_()[1]!.op).toBe("result");
  });

  it("returns compile diagnostics and starts nothing", async () => {
    const diagnostics = [{ file: "Konto.java", line: 1, column: 1, endLine: 1, endColumn: 2, severity: "error" as const, message: "x", origin: "student" as const }];
    const t = setup({ startResult: () => ({ ok: false, message: "kaputt", diagnostics }) });
    const r = await t.session.newObject(newKonto("konto1"));
    expect(r).toMatchObject({ ok: false, diagnostics });
    expect(t.session.state()).toMatchObject({ alive: false, busy: false });
    expect(t.texts()).toEqual([]);
  });

  it("validates the name before anything starts", async () => {
    const t = setup();
    const r = await t.session.newObject(newKonto("class"));
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("reserviertes Wort") });
    expect(t.links).toHaveLength(0);
  });

  it("refuses a name that is taken", async () => {
    const t = await withKonto();
    const r = await t.session.newObject(newKonto("konto1"));
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("schon ein Objekt") });
    expect(t.links[0]!.requests).toHaveLength(1);
  });

  it("echoes calls, results and void calls", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    link.answer(() => ({ id: 2, ok: true, value: { kind: "value", type: "double", text: "150.0" } }));
    const r = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "getStand", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(r).toEqual({ ok: true, value: { kind: "value", type: "double", text: "150.0" } });
    expect(link.requests[1]).toMatchObject({ op: "call", ref: 1, method: "getStand" });
    link.answer(() => ({ id: 3, ok: true }));
    const v = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "einzahlen", paramTypes: ["double"], paramNames: ["betrag"], args: [{ kind: "double", value: 150 }], argTexts: ["150,0"] });
    expect(v).toEqual({ ok: true });
    link.answer(() => ({ id: 4, ok: true, value: { kind: "value", type: "int", text: "1" } }));
    await t.session.call({ ...FILES, target: { className: "Konto" }, method: "getAnzahlKonten", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(link.requests[3]).toMatchObject({ op: "call", class: "Konto", method: "getAnzahlKonten" });
    expect(t.texts().slice(2)).toEqual([
      "▶ konto1.getStand()",
      " → 150.0",
      "▶ konto1.einzahlen(150,0)",
      "▶ Konto.getAnzahlKonten()",
      " → 1"
    ]);
  });

  it("a returned object prints (Objekt), is not on the bench until kept, and keeps working with inspect", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    link.answer(() => refResponse(7, "Girokonto"));
    const r = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "kopie", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(r).toEqual({ ok: true, value: { kind: "ref", ref: 7, className: "Girokonto" } });
    expect(t.texts().at(-1)).toBe(" → Girokonto (Objekt)");
    expect(t.session.state().objects).toHaveLength(1);
    expect(t.session.keep(7, "konto1")).toMatchObject({ ok: false });
    expect(t.session.keep(7, "giro1")).toEqual({ ok: true, name: "giro1", ref: 7, className: "Girokonto" });
    expect(t.session.state().objects.map((o) => o.name)).toEqual(["konto1", "giro1"]);
    expect(t.session.keep(99, "x")).toMatchObject({ ok: false });
    // inspect hands out children whose class is known afterwards
    link.answer(() => ({
      id: 5,
      ok: true,
      className: "Girokonto",
      fields: [{ type: "Konto", name: "partner", value: { kind: "ref", ref: 8, className: "Konto" }, declaringClass: "Girokonto" }]
    }));
    expect(await t.session.inspect(7)).toMatchObject({ ok: true, className: "Girokonto" });
    expect(t.session.keep(8, "partner")).toMatchObject({ ok: true, className: "Konto" });
  });

  it("shows exceptions in red with the position, and the call fails", async () => {
    const t = await withKonto();
    t.links[0]!.answer(() => ({
      id: 2,
      ok: false,
      error: "exception",
      exception: "IllegalArgumentException",
      message: "Der Stand darf nicht negativ werden.",
      file: "Konto.java",
      line: 18,
      frameClass: "Konto",
      frameMethod: "abheben"
    }));
    const r = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "abheben", paramTypes: ["double"], paramNames: ["betrag"], args: [{ kind: "double", value: 5 }], argTexts: ["5"] });
    expect(r).toMatchObject({
      ok: false,
      message: "✕ IllegalArgumentException: Der Stand darf nicht negativ werden.",
      exception: { exception: "IllegalArgumentException", file: "Konto.java", line: 18 }
    });
    const tail = t.console_().slice(-3);
    expect(tail.map((o) => [o.op, "text" in o ? o.text : ""])).toEqual([
      ["system", "▶ konto1.abheben(5)"],
      ["error", "✕ IllegalArgumentException: Der Stand darf nicht negativ werden."],
      ["error", "    bei Konto.abheben (Konto.java, Zeile 18)"]
    ]);
    expect(t.session.state().alive).toBe(true); // the bench survives exceptions
  });

  it("agent errors without exception are shown as ✕ lines", async () => {
    const t = await withKonto();
    t.links[0]!.answer(() => ({ id: 2, ok: false, error: "argument", message: "Parameter 1 'betrag' (double): Erwartet wird double." }));
    const r = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "einzahlen", paramTypes: ["double"], paramNames: ["betrag"], args: [{ kind: "string", value: "x" }], argTexts: ['"x"'] });
    expect(r).toMatchObject({ ok: false, message: "Parameter 1 'betrag' (double): Erwartet wird double." });
    expect(t.texts().at(-1)).toBe("✕ Parameter 1 'betrag' (double): Erwartet wird double.");
  });

  it("refuses actions while a call runs and offers console input for a long call", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    let finish!: (r: AgentResponse) => void;
    link.answer(() => new Promise<AgentResponse>((r) => (finish = r)));
    const slow = t.session.call({ ...FILES, target: { className: "Eingabe" }, method: "frage", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(t.session.state().busy).toBe(true);
    const second = await t.session.call({ ...FILES, target: { object: "konto1" }, method: "getStand", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(second).toEqual({ ok: false, message: MSG_BENCH_BUSY });
    expect(await t.session.inspect(1)).toEqual({ ok: false, message: MSG_BENCH_BUSY });
    await new Promise((r) => setTimeout(r, 60));
    expect(t.console_().at(-1)).toEqual({ op: "running", running: true });
    finish({ id: 3, ok: true, value: { kind: "value", type: "String", text: '"Ben"' } });
    await slow;
    const ops = t.console_().slice(-2);
    expect(ops).toEqual([{ op: "running", running: false }, { op: "result", text: ' → "Ben"' }]);
    expect(t.session.state().busy).toBe(false);
  });

  it("does not open the console input for a quick call", async () => {
    const t = await withKonto();
    t.links[0]!.answer(() => ({ id: 2, ok: true }));
    await t.session.call({ ...FILES, target: { object: "konto1" }, method: "x", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(t.console_().some((o) => o.op === "running")).toBe(false);
  });

  it("Stopp ends the JVM, clears the bench and notes it; a pending call fails", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    link.answer(() => new Promise<AgentResponse>(() => undefined));
    const pending = t.session.call({ ...FILES, target: { object: "konto1" }, method: "warte", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    t.session.stop();
    expect(link.killed).toBe(1);
    expect(await pending).toMatchObject({ ok: false, message: "Die Objektbank wurde beendet." });
    expect(t.session.state()).toEqual({ exerciseId: null, alive: false, busy: false, programRunning: false, objects: [] });
    expect(t.texts().at(-1)).toBe("■ Objektbank beendet.");
    t.session.stop(); // idempotent, no second note
    expect(t.texts().filter((x) => x === "■ Objektbank beendet.")).toHaveLength(1);
  });

  it("a silent stop (leaving the exercise) writes no note", async () => {
    const t = await withKonto();
    t.session.stop(true);
    expect(t.texts().some((x) => x.includes("Objektbank beendet"))).toBe(false);
    expect(t.session.state().alive).toBe(false);
  });

  it("the next action after Stopp starts a fresh JVM", async () => {
    const t = await withKonto();
    t.session.stop();
    const p = t.session.newObject(newKonto("konto1"));
    expect(await p).toMatchObject({ ok: true, name: "konto1" });
    expect(t.links).toHaveLength(2);
  });

  it("Ausführen clears the bench without a note and is refused while a program runs", async () => {
    const t = await withKonto();
    t.session.clearForRun();
    expect(t.links[0]!.killed).toBe(1);
    expect(t.session.state()).toMatchObject({ alive: false, objects: [] });
    expect(t.texts().some((x) => x.includes("beendet"))).toBe(false);
    t.session.setProgramRunning(true);
    expect(t.lastState()?.programRunning).toBe(true);
    expect(await t.session.newObject(newKonto("konto1"))).toEqual({ ok: false, message: MSG_PROGRAM_RUNNING });
    expect(await t.session.statics({ ...FILES, className: "Konto" })).toEqual({ ok: false, message: MSG_PROGRAM_RUNNING });
    t.session.setProgramRunning(false);
    expect(t.lastState()?.programRunning).toBe(false);
  });

  it("a successful compile of changed code clears the bench with a note; unchanged code or errors do not", async () => {
    const t = await withKonto();
    t.session.onCompiled("bank", FILES.files, true);
    t.session.onCompiled("bank", [{ path: "Konto.java", content: "class Konto { int x; }" }], false);
    expect(t.session.state().alive).toBe(true);
    t.session.onCompiled("andere", [{ path: "Konto.java", content: "x" }], true);
    expect(t.session.state().alive).toBe(true);
    t.session.onCompiled("bank", [{ path: "Konto.java", content: "class Konto { int x; }" }], true);
    expect(t.session.state()).toMatchObject({ alive: false, objects: [] });
    expect(t.links[0]!.killed).toBe(1);
    expect(t.texts().at(-1)).toBe("Code geändert – Objektbank geleert.");
  });

  it("System.exit / a crash clears the bench with a note and fails the pending call", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    link.answer(() => new Promise<AgentResponse>(() => undefined));
    const pending = t.session.call({ ...FILES, target: { className: "Konto" }, method: "beende", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    link.die();
    expect(await pending).toMatchObject({ ok: false });
    expect(t.session.state()).toMatchObject({ alive: false, busy: false, objects: [] });
    expect(t.texts().at(-1)).toBe("■ Die Objektbank wurde beendet (z. B. durch System.exit) – Objektbank geleert.");
  });

  it("output of the call comes between the ▶ line and the result", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    link.answer(() => {
      link.hooks.onOutput("stdout", Buffer.from("Hallo\n"));
      return { id: 2, ok: true, value: { kind: "value", type: "int", text: "5" } };
    });
    await t.session.call({ ...FILES, target: { object: "konto1" }, method: "sprich", paramTypes: [], paramNames: [], args: [], argTexts: [] });
    expect(t.console_().slice(-3).map((o) => (o.op === "output" ? `out:${o.text}` : "text" in o ? o.text : o.op))).toEqual([
      "▶ konto1.sprich()",
      "out:Hallo\n",
      " → 5"
    ]);
  });

  it("remove drops the name and releases the handle unless another name holds it", async () => {
    const t = await withKonto();
    const link = t.links[0]!;
    expect(await t.session.remove("gibtsnicht")).toMatchObject({ ok: false });
    t.session.keep(1, "zweiter");
    expect(await t.session.remove("zweiter")).toEqual({ ok: true });
    expect(link.requests.some((r) => r["op"] === "release")).toBe(false);
    expect(await t.session.remove("konto1")).toEqual({ ok: true });
    expect(link.requests.at(-1)).toEqual({ op: "release", refs: [1] });
    expect(t.session.state().objects).toEqual([]);
    expect(t.session.state().alive).toBe(true);
  });

  it("another exercise gets its own JVM", async () => {
    const t = await withKonto();
    await t.session.newObject({ ...newKonto("a"), exerciseId: "zwei" });
    expect(t.links[0]!.killed).toBe(1);
    expect(t.session.state().exerciseId).toBe("zwei");
  });
});

async function withKonto() {
  const t = setup();
  await t.session.newObject(newKonto("konto1"));
  return t;
}
