import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadExercise, type Exercise } from "@jide/shared";
import { listReferenceFiles, readReferenceFile, REFERENCE_NOT_ALLOWED_MESSAGE, type ReferenceDeps } from "./reference-files";
import type { SourceEntry } from "./source";

const examples = resolve(__dirname, "../../../examples");
let tmp: string;
let summe: Exercise;
let maximum: Exercise;
let bank: Exercise;
beforeEach(async () => {
  tmp = await mkdtemp(join(tmpdir(), "jide-ref-"));
  summe = await loadExercise(join(examples, "summe"));
  maximum = await loadExercise(join(examples, "maximum"));
  bank = await loadExercise(join(examples, "bankkonto"));
});
afterEach(() => rm(tmp, { recursive: true, force: true }));

const entry = (ex: Exercise, over: Partial<SourceEntry> = {}): SourceEntry => ({ id: ex.id, title: ex.title, deadline: null, groupId: null, ...over });

function deps(over: Partial<ReferenceDeps> = {}, entries?: SourceEntry[]): ReferenceDeps {
  const all = [summe, maximum, bank];
  return {
    examMode: () => false,
    list: async () => ({ exercises: entries ?? all.map((e) => entry(e)), groups: [], errors: [], offline: false }),
    find: async (id) => all.find((e) => e.id === id),
    workspaceRoot: () => join(tmp, "ws"),
    gradedView: async () => null,
    handedIn: () => false,
    ...over
  };
}

async function workspace(ex: Exercise, files: Record<string, string>): Promise<void> {
  await mkdir(join(tmp, "ws", ex.id), { recursive: true });
  for (const [p, c] of Object.entries(files)) await writeFile(join(tmp, "ws", ex.id, p), c);
}

describe("listReferenceFiles", () => {
  it("lists only exercises with a local working copy, with status and Java files", async () => {
    await workspace(summe, {});
    await workspace(maximum, {});
    const r = await listReferenceFiles("other", deps({ handedIn: (id) => id === maximum.id }));
    expect(r).toEqual({
      ok: true,
      exercises: [
        { id: summe.id, title: summe.title, status: "in-arbeit", scratch: false, files: summe.files.map((f) => f.path).filter((p) => p.endsWith(".java")) },
        { id: maximum.id, title: maximum.title, status: "abgegeben", scratch: false, files: maximum.files.map((f) => f.path).filter((p) => p.endsWith(".java")) }
      ]
    });
  });

  it("does not list the open exercise, nor exercises never worked on", async () => {
    await workspace(summe, {});
    await workspace(maximum, {});
    const r = await listReferenceFiles(summe.id, deps());
    expect(r.ok && r.exercises.map((e) => e.id)).toEqual([maximum.id]);
  });

  it("a graded exercise is listed without a local copy, as beurteilt", async () => {
    const r = await listReferenceFiles("other", deps({}, [entry(summe, { grade: { symbol: "PLUS", gradedAt: "2026-12-01T10:00:00Z" } }), entry(maximum)]));
    expect(r.ok && r.exercises.map((e) => [e.id, e.status])).toEqual([[summe.id, "beurteilt"]]);
  });

  it("every Scratch program is listed, without status", async () => {
    const r = await listReferenceFiles("other", deps({}, [entry(summe, { scratch: true })]));
    expect(r.ok && r.exercises.map((e) => [e.id, e.status, e.scratch])).toEqual([[summe.id, null, true]]);
  });

  it("is refused in exam mode before anything is listed", async () => {
    const list = vi.fn();
    expect(await listReferenceFiles("x", deps({ examMode: () => true, list }))).toEqual({ ok: false, message: REFERENCE_NOT_ALLOWED_MESSAGE() });
    expect(list).not.toHaveBeenCalled();
  });
});

describe("readReferenceFile", () => {
  const mainFile = (): string => summe.mainFile!;

  it("reads the local copy without creating anything", async () => {
    await workspace(summe, { [mainFile()]: "// mein Code\n" });
    const r = await readReferenceFile(summe.id, mainFile(), deps());
    expect(r).toEqual({ ok: true, content: "// mein Code\n", title: summe.title, status: "in-arbeit", scratch: false });
  });

  it("a Scratch program without a local copy shows the package's text", async () => {
    const r = await readReferenceFile(summe.id, mainFile(), deps({}, [entry(summe, { scratch: true })]));
    expect(r).toMatchObject({ ok: true, content: summe.originals[mainFile()], status: null, scratch: true });
  });

  it("read-only given files come from the package", async () => {
    await workspace(bank, {});
    const given = bank.files.find((f) => !f.editable && f.path.endsWith(".java"));
    if (!given) return; // example without a given class
    const r = await readReferenceFile(bank.id, given.path, deps());
    expect(r).toMatchObject({ ok: true, content: bank.originals[given.path] });
  });

  it("a graded exercise shows the graded hand-in, not the local copy", async () => {
    await workspace(summe, { [mainFile()]: "// lokal\n" });
    const grade = { files: [{ path: mainFile(), content: "// abgegeben\n" }] };
    const gradedView = vi.fn(async () => ({ ok: true, grade }) as never);
    const r = await readReferenceFile(summe.id, mainFile(), deps({ gradedView }, [entry(summe, { grade: { symbol: "PLUS", gradedAt: "2026-12-01T10:00:00Z" } })]));
    expect(r).toMatchObject({ ok: true, content: "// abgegeben\n", status: "beurteilt" });
  });

  it("a refused graded view passes its message on", async () => {
    const r = await readReferenceFile(
      summe.id,
      mainFile(),
      deps({ gradedView: async () => ({ ok: false, message: "Offline." }) }, [entry(summe, { grade: { symbol: "PLUS", gradedAt: "2026-12-01T10:00:00Z" } })])
    );
    expect(r).toEqual({ ok: false, message: "Offline." });
  });

  it("only accepts paths the exercise lists (no traversal, no non-Java files)", async () => {
    await workspace(summe, {});
    for (const p of ["../maximum/Maximum.java", "../../secret.java", "/etc/passwd", `./${mainFile()}`, "exercise.yaml", 42, undefined]) {
      expect((await readReferenceFile(summe.id, p, deps())).ok).toBe(false);
    }
  });

  it("an exercise the student has not worked on, or an unknown one, is refused", async () => {
    expect(await readReferenceFile(summe.id, mainFile(), deps())).toEqual({ ok: false, message: "Diese Aufgabe gibt es nicht." });
    for (const id of ["nope", "../x", 1]) expect((await readReferenceFile(id, mainFile(), deps())).ok).toBe(false);
  });

  it("is refused in exam mode", async () => {
    await workspace(summe, {});
    expect(await readReferenceFile(summe.id, mainFile(), deps({ examMode: () => true }))).toEqual({ ok: false, message: REFERENCE_NOT_ALLOWED_MESSAGE() });
  });
});
