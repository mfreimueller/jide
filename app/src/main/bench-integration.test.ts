import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { loadExercise, type Exercise } from "@jide/shared";
import type { BenchEvent, BenchFiles } from "../shared-types/bench";
import { BenchSession } from "./bench-session";
import { benchRunDirs, createStarter } from "./bench-start";
import { HelperClient, type HelperCompileRequest } from "./helper";

/**
 * Against the real jars (java-helper and bench-agent) and examples/bankkonto:
 * `cd java-helper && mvn -q -B verify` and `cd bench-agent && mvn -q -B verify` build them first.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..", "..");
const helperJar = resolve(root, "java-helper", "target", "java-helper.jar");
const agentJar = resolve(root, "bench-agent", "target", "bench-agent.jar");
const integration = spawnSync("java", ["-version"]).status === 0 && existsSync(helperJar) && existsSync(agentJar);

const EXTRA = `
    public double getStandMitAusgabe() {
        System.out.println("Stand wird gelesen");
        System.err.println("(Warnung)");
        return stand;
    }

    public Konto kopie() {
        return new Konto(inhaber, stand);
    }

    public static void beende() {
        System.exit(3);
    }

    public static String frage() {
        return new java.util.Scanner(System.in).nextLine();
    }
}
`;

function patch(src: string): string {
  const withAbheben = src.replace(
    "// Dein Code kommt hierher",
    'if (stand - betrag < 0) {\n            throw new IllegalArgumentException("Der Stand darf nicht negativ werden.");\n        }\n        stand = stand - betrag;'
  );
  return withAbheben.replace(/}\s*$/, EXTRA);
}

describe.skipIf(!integration)("object bench against the real bench agent", () => {
  const helper = new HelperClient("java", helperJar);
  afterAll(() => helper.shutdown());
  const sessions: BenchSession[] = [];
  afterEach(() => {
    for (const s of sessions.splice(0)) s.dispose();
  });

  let exercise: Exercise;
  let kontoSource: string;
  async function load(): Promise<void> {
    if (exercise) return;
    exercise = await loadExercise(resolve(root, "examples", "bankkonto"));
    kontoSource = patch(exercise.originals["Konto.java"]!);
  }

  function files(konto = kontoSource): BenchFiles {
    return {
      exerciseId: "bankkonto",
      files: exercise.files.map((f) => ({ path: f.path, content: f.path === "Konto.java" ? konto : (exercise.originals[f.path] ?? "") }))
    };
  }

  async function setup() {
    await load();
    const events: BenchEvent[] = [];
    const startBench = createStarter({
      findExercise: async () => exercise,
      buildRequest: (ex, given, outDir): HelperCompileRequest => ({
        files: (given as BenchFiles["files"]).map((f) => ({ path: f.path, content: f.content })),
        ...(outDir ? { outDir } : {})
      }),
      compile: (r) => helper.compile(r),
      compileMessage: (e) => String(e),
      javaPath: () => "java",
      agentJar: () => agentJar
    });
    const session = new BenchSession({ start: startBench, emit: (e) => events.push(e) }, 300);
    sessions.push(session);
    const ops = () => events.flatMap((e) => (e.kind === "console" ? e.ops : []));
    /** Console as text lines, program output as `out:`/`err:` (merged consecutive chunks). */
    const log = (): string[] =>
      ops().map((o) => {
        if (o.op === "output") return `${o.stream === "stderr" ? "err" : "out"}:${o.text.replace(/\n$/, "")}`;
        return "text" in o ? o.text : `<${o.op}:${(o as { running?: boolean }).running}>`;
      });
    const newKonto = (name: string, inhaber = "Anna") =>
      session.newObject({
        ...files(),
        className: "Konto",
        paramTypes: ["String"],
        paramNames: ["inhaber"],
        args: [{ kind: "string", value: inhaber }],
        argTexts: [`"${inhaber}"`],
        name
      });
    const call = (target: { object: string } | { className: string }, method: string, args: { kind: "double"; value: number }[] = [], argTexts: string[] = []) =>
      session.call({
        ...files(),
        target,
        method,
        paramTypes: args.map(() => "double"),
        paramNames: args.map(() => "betrag"),
        args,
        argTexts
      });
    return { session, events, ops, log, newKonto, call };
  }

  it("creates an object, calls it and echoes the values", async () => {
    const t = await setup();
    expect(await t.newKonto("konto1")).toMatchObject({ ok: true, name: "konto1", className: "Konto" });
    expect(await t.call({ object: "konto1" }, "einzahlen", [{ kind: "double", value: 150 }], ["150,0"])).toEqual({ ok: true });
    expect(await t.call({ object: "konto1" }, "getStand")).toEqual({ ok: true, value: { kind: "value", type: "double", text: "150.0" } });
    expect(await t.call({ object: "konto1" }, "getInhaber")).toMatchObject({ ok: true, value: { text: '"Anna"' } });
    expect(await t.call({ className: "Konto" }, "getAnzahlKonten")).toMatchObject({ ok: true, value: { text: "1" } });
    expect(t.log()).toEqual([
      '▶ new Konto("Anna")',
      " → konto1",
      "▶ konto1.einzahlen(150,0)",
      "▶ konto1.getStand()",
      " → 150.0",
      "▶ konto1.getInhaber()",
      ' → "Anna"',
      "▶ Konto.getAnzahlKonten()",
      " → 1"
    ]);
    const s = t.session.state();
    expect(s).toMatchObject({ alive: true, busy: false, objects: [{ name: "konto1", className: "Konto" }] });
  }, 60_000);

  it("prints the output of a method between the ▶ line and its result, every time", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    for (let i = 0; i < 25; i++) await t.call({ object: "konto1" }, "getStandMitAusgabe");
    const lines = t.log().slice(2).map((l) => l.replace(/\r$/, "")); // Windows: println ends with \r\n
    for (let i = 0; i < 25; i++) {
      const chunk = lines.slice(i * 4, i * 4 + 4);
      // stdout and stderr are separate pipes: their order among each other is not defined, both sit before the result
      expect(chunk[0]).toBe("▶ konto1.getStandMitAusgabe()");
      expect([...chunk.slice(1, 3)].sort()).toEqual(["err:(Warnung)", "out:Stand wird gelesen"]);
      expect(chunk[3]).toBe(" → 0.0");
    }
  }, 60_000);

  it("shows an exception with the student's file, class, method and line", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    const r = await t.call({ object: "konto1" }, "abheben", [{ kind: "double", value: 5 }], ["5"]);
    const line = kontoSource.split("\n").findIndex((l) => l.includes("throw new IllegalArgumentException")) + 1;
    expect(r).toMatchObject({
      ok: false,
      message: "✕ IllegalArgumentException: Der Stand darf nicht negativ werden.",
      exception: { exception: "IllegalArgumentException", file: "Konto.java", line, frameClass: "Konto", frameMethod: "abheben" }
    });
    expect(t.log().slice(-3)).toEqual([
      "▶ konto1.abheben(5)",
      "✕ IllegalArgumentException: Der Stand darf nicht negativ werden.",
      `    bei Konto.abheben (Konto.java, Zeile ${line})`
    ]);
    expect(t.ops().slice(-2).map((o) => o.op)).toEqual(["error", "error"]);
    expect(t.session.state().alive).toBe(true);
  }, 60_000);

  it("returns objects as handles, keeps them under a name, inspects objects and statics", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    const r = await t.call({ object: "konto1" }, "kopie");
    expect(r).toMatchObject({ ok: true, value: { kind: "ref", className: "Konto" } });
    expect(t.log().at(-1)).toBe(" → Konto (Objekt)");
    const ref = (r as { value: { ref: number } }).value.ref;
    expect(t.session.state().objects).toHaveLength(1);
    expect(t.session.keep(ref, "kopie1")).toMatchObject({ ok: true, name: "kopie1", ref });
    expect(t.session.state().objects.map((o) => o.name)).toEqual(["konto1", "kopie1"]);
    const ins = await t.session.inspect(ref);
    expect(ins).toMatchObject({ ok: true, className: "Konto" });
    expect(ins.ok && ins.fields.map((f) => f.name)).toEqual(["inhaber", "stand"]);
    const st = await t.session.statics({ ...files(), className: "Konto" });
    expect(st.ok && st.fields).toMatchObject([{ name: "anzahlKonten", value: { text: "2" } }]);
    // the kept copy can be called by name
    expect(await t.call({ object: "kopie1" }, "getInhaber")).toMatchObject({ ok: true, value: { text: '"Anna"' } });
    expect(await t.session.remove("kopie1")).toEqual({ ok: true });
    expect(await t.call({ object: "kopie1" }, "getInhaber")).toMatchObject({ ok: false });
  }, 60_000);

  it("Stopp ends the JVM, clears the bench and removes the directory", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    expect(benchRunDirs.size).toBe(1);
    t.session.stop();
    expect(t.session.state()).toMatchObject({ alive: false, objects: [] });
    expect(t.log().at(-1)).toBe("■ Objektbank beendet.");
    await waitUntil(() => benchRunDirs.size === 0);
    // a new action starts a new JVM: the old objects are gone (the count starts at 0 again)
    await t.newKonto("konto1");
    expect(await t.call({ className: "Konto" }, "getAnzahlKonten")).toMatchObject({ value: { text: "1" } });
  }, 60_000);

  it("a successful compile after an edit clears the bench with a note", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    t.session.onCompiled("bankkonto", files().files, true); // unchanged: stays
    expect(t.session.state().alive).toBe(true);
    t.session.onCompiled("bankkonto", files(kontoSource + "\n// geändert").files, true);
    expect(t.session.state()).toMatchObject({ alive: false, objects: [] });
    expect(t.log().at(-1)).toBe("Code geändert – Objektbank geleert.");
    await waitUntil(() => benchRunDirs.size === 0);
  }, 60_000);

  it("Ausführen clears the bench and refuses bench actions while the program runs", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    t.session.clearForRun();
    expect(t.session.state()).toMatchObject({ alive: false, objects: [] });
    t.session.setProgramRunning(true);
    expect(await t.newKonto("konto2")).toEqual({ ok: false, message: "Es läuft bereits ein Programm." });
    expect(t.session.state()).toMatchObject({ alive: false, programRunning: true });
    t.session.setProgramRunning(false);
    expect(await t.newKonto("konto2")).toMatchObject({ ok: true });
    await waitUntil(() => benchRunDirs.size === 1);
  }, 60_000);

  it("System.exit in the student's code clears the bench with a note", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    const r = await t.call({ className: "Konto" }, "beende");
    expect(r).toMatchObject({ ok: false });
    expect(t.session.state()).toMatchObject({ alive: false, busy: false, objects: [] });
    expect(t.log().at(-1)).toBe("■ Programm beendet (System.exit?) – Objektbank geleert.");
    await waitUntil(() => benchRunDirs.size === 0);
  }, 60_000);

  it("a method that waits for input gets it from the Konsole; other calls are refused meanwhile", async () => {
    const t = await setup();
    await t.newKonto("konto1");
    const pending = t.call({ className: "Konto" }, "frage");
    await waitUntil(() => t.log().includes("<running:true>"));
    expect(t.session.state().busy).toBe(true);
    expect(await t.call({ object: "konto1" }, "getStand")).toMatchObject({ ok: false, message: expect.stringContaining("beschäftigt") });
    t.session.writeInput("Ben\n");
    expect(await pending).toMatchObject({ ok: true, value: { text: '"Ben"' } });
    expect(t.log().slice(-4)).toEqual(["▶ Konto.frage()", "<running:true>", "<running:false>", ' → "Ben"']);
  }, 60_000);

  it("a code error is reported as diagnostics and starts nothing", async () => {
    const t = await setup();
    const r = await t.session.newObject({ ...files(kontoSource.replace("return stand;", "return stand")), className: "Konto", paramTypes: ["String"], paramNames: [], args: [{ kind: "string", value: "A" }], argTexts: ['"A"'], name: "konto1" });
    expect(r).toMatchObject({ ok: false, diagnostics: expect.arrayContaining([expect.objectContaining({ severity: "error" })]) });
    expect(t.session.state().alive).toBe(false);
    expect(t.log()).toEqual([]);
    await waitUntil(() => benchRunDirs.size === 0);
  }, 60_000);
});

async function waitUntil(cond: () => boolean, ms = 10_000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error("Zeitüberschreitung");
    await new Promise((r) => setTimeout(r, 20));
  }
}
