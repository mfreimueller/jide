import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BreakpointStore } from "./breakpoint-store";
import { ClassPositionStore } from "./class-positions-store";
import { MSG_PREVIEW_EXAM_MODE } from "./deep-link";
import { fetchPreview, MSG_PREVIEW_GONE, runPreviewFlow } from "./preview-flow";
import { MSG_OFFLINE } from "./practice-import";
import { isPreviewId, PREVIEW_DIR_PREFIX, PreviewStore } from "./preview";
import { CompositeSource } from "./composite-source";
import { LocalSource } from "./source";
import { ScratchStore } from "./scratch";

const TOKEN = "Abc_def-0123456789Abc_def-0123456789Abc_def0";
const STARTER = "class Summe {\n  int add(int a, int b) {\n    // TODO\n    return 0;\n  }\n}\n";
const SOLUTION = "class Summe {\n  int add(int a, int b) {\n    return a + b;\n  }\n}\n";

function packageB64(extra: Record<string, Uint8Array> = {}): string {
  const zip = zipSync({
    "exercise.yaml": strToU8("id: summe\ntitle: Summe\nfiles:\n  - path: Summe.java\n  - path: Hilfe.java\n    editable: false\nmainFile: Summe.java\n"),
    "aufgabe.md": strToU8("# Summe\n"),
    "tests.yaml": strToU8("tests:\n  - name: eins\n    type: io\n    input: \"1\\n\"\n    expected: \"1\"\n    match: contains\n"),
    "files/Summe.java": strToU8(STARTER),
    "files/Hilfe.java": strToU8("class Hilfe {}\n"),
    "resources/daten.txt": strToU8("x"),
    ...extra
  });
  return Buffer.from(zip).toString("base64");
}
const payload = (over: Record<string, unknown> = {}) => ({
  title: "Summe (Entwurf)",
  package: packageB64(),
  solution: [
    { path: "Summe.java", content: SOLUTION },
    { path: "Hilfe.java", content: "class Hilfe { /* changed */ }\n" }
  ],
  ...over
});

let base: string;
let store: PreviewStore;
const folders = (): string[] => readdirSync(base).filter((n) => n.startsWith(PREVIEW_DIR_PREFIX));
beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), "jide-previewtest-"));
  store = new PreviewStore(base, () => new Date("2026-12-10T12:00:00Z"));
});
afterEach(() => rmSync(base, { recursive: true, force: true }));

async function open(p: unknown = payload()) {
  const r = await store.open(p);
  if (!r.ok) throw new Error(r.message);
  return r.info;
}
const file = (opened: Awaited<ReturnType<PreviewStore["opened"]>>, path: string) => {
  if (!opened.ok) throw new Error(opened.message);
  return opened.exercise.files.find((f) => f.path === path)!;
};

describe("PreviewStore.open", () => {
  it("unpacks into a jide-preview-* temp folder and opens on the Musterlösung", async () => {
    const info = await open();
    expect(info).toEqual({ id: info.id, title: "Summe (Entwurf)", createdAt: "2026-12-10T12:00:00.000Z", mode: "solution" });
    expect(isPreviewId(info.id)).toBe(true);
    expect(info.id).not.toMatch(/^[a-z0-9-]+$/); // cannot be an exercise.yaml id
    expect(folders()).toHaveLength(1);
    const o = await store.opened(info.id);
    expect(file(o, "Summe.java")).toMatchObject({ content: SOLUTION, editable: true });
    expect(file(o, "Hilfe.java")).toMatchObject({ editable: false }); // read-only files stay as the package has them
    expect(o.ok && o.exercise).toMatchObject({ id: info.id, preview: true, hasTests: true, mainFile: "Summe.java", deadline: null, submittedAt: null });
    const ex = store.find(info.id)!;
    expect(ex.id).toBe(info.id);
    expect(existsSync(join(ex.dir, "resources", "daten.txt"))).toBe(true); // resources/ + harness/ stay with the package
    expect(ex.dir.startsWith(base)).toBe(true);
  });

  it("find only knows the open preview", async () => {
    const info = await open();
    expect(store.find("summe")).toBeUndefined();
    expect(store.find(info.id + "x")).toBeUndefined();
  });

  it("rejects an invalid package and leaves no folder behind", async () => {
    for (const bad of [{ ...payload(), package: Buffer.from("not a zip").toString("base64") }, { title: 1 }, null, payload({ solution: [{ path: 1 }] })]) {
      expect((await store.open(bad)).ok).toBe(false);
    }
    expect(folders()).toEqual([]);
    expect(store.info()).toBeNull();
  });

  it("rejects a zip-slip package", async () => {
    const evil = Buffer.from(zipSync({ "exercise.yaml": strToU8("id: a\ntitle: A\nfiles: []\n"), "../../evil.txt": strToU8("x") })).toString("base64");
    expect((await store.open(payload({ package: evil }))).ok).toBe(false);
    expect(existsSync(join(base, "..", "evil.txt"))).toBe(false);
    expect(folders()).toEqual([]);
  });

  it("a failed new preview keeps the open one", async () => {
    const first = await open();
    expect((await store.open({ nope: true })).ok).toBe(false);
    expect(store.info()).toEqual(first);
    expect(folders()).toHaveLength(1);
  });

  it("a new preview replaces the open one and removes its folder", async () => {
    const first = await open();
    const second = await open();
    expect(second.id).not.toBe(first.id);
    expect(folders()).toHaveLength(1);
    expect(store.find(first.id)).toBeUndefined();
    expect((await store.opened(first.id)).ok).toBe(false);
    expect(store.info()?.id).toBe(second.id);
  });
});

describe("PreviewStore.onChange", () => {
  it("tells listeners when a preview opens (also a replacing one) and closes, not on a failed open or an empty close", async () => {
    const changed = vi.fn();
    store.onChange(changed);
    await store.open({ nonsense: true });
    await store.close();
    expect(changed).not.toHaveBeenCalled();
    await open();
    expect(changed).toHaveBeenCalledTimes(1);
    await open();
    expect(changed).toHaveBeenCalledTimes(2);
    await store.close();
    expect(changed).toHaveBeenCalledTimes(3);
  });
});

describe("PreviewStore modes and editing", () => {
  it("switchMode rewrites the files: Schüleransicht = package as is, Musterlösung = solution over it; edits are dropped", async () => {
    const info = await open();
    expect((await store.save(info.id, "Summe.java", "// my edit")).ok).toBe(true);
    expect(file(await store.opened(info.id), "Summe.java").content).toBe("// my edit");

    const starter = await store.switchMode("starter");
    expect(starter.ok && starter.exercise.files.find((f) => f.path === "Summe.java")?.content).toBe(STARTER);
    expect(store.info()?.mode).toBe("starter");

    await store.save(info.id, "Summe.java", "// again");
    const sol = await store.switchMode("solution");
    expect(sol.ok && sol.exercise.files.find((f) => f.path === "Summe.java")?.content).toBe(SOLUTION);
    expect(store.info()?.mode).toBe("solution");
    // the read-only file is never overwritten by the solution
    expect(sol.ok && sol.exercise.files.find((f) => f.path === "Hilfe.java")?.content).toBe("class Hilfe {}\n");
  });

  it("switchMode refuses unknown modes and works without a preview", async () => {
    expect((await store.switchMode("solution")).ok).toBe(false);
    await open();
    expect((await store.switchMode("x")).ok).toBe(false);
  });

  it("edits stay in the temp folder; reset goes back to the current mode's content", async () => {
    const info = await open();
    await store.save(info.id, "Summe.java", "// edit");
    const written = join(base, readdirSync(base)[0]!, "work", info.id, "Summe.java");
    expect(readFileSync(written, "utf8")).toBe("// edit");
    expect((await store.reset(info.id, "Summe.java")).ok).toBe(true);
    expect(readFileSync(written, "utf8")).toBe(SOLUTION);
    await store.switchMode("starter");
    await store.save(info.id, "Summe.java", "// edit");
    await store.reset(info.id, "Summe.java");
    expect(readFileSync(written, "utf8")).toBe(STARTER);
  });

  it("save / reset refuse read-only files, unknown files and other ids", async () => {
    const info = await open();
    expect((await store.save(info.id, "Hilfe.java", "x")).ok).toBe(false);
    expect((await store.save(info.id, "../x.java", "x")).ok).toBe(false);
    expect((await store.save("preview_other", "Summe.java", "x")).ok).toBe(false);
    expect((await store.reset(info.id, "Hilfe.java")).ok).toBe(false);
  });
});

describe("PreviewStore cleanup", () => {
  it("close removes the folder and forgets the preview", async () => {
    const info = await open();
    await store.close();
    expect(folders()).toEqual([]);
    expect(store.info()).toBeNull();
    expect(store.find(info.id)).toBeUndefined();
    await store.close(); // closing twice is fine
  });

  it("closeSync (app quit) removes the folder", async () => {
    await open();
    store.closeSync();
    expect(folders()).toEqual([]);
  });

  it("start: removes only our own leftovers of dead processes", async () => {
    const dead = join(base, `${PREVIEW_DIR_PREFIX}dead`);
    const alive = join(base, `${PREVIEW_DIR_PREFIX}alive`);
    const foreign = join(base, "jide-something-else");
    const fileNamed = join(base, `${PREVIEW_DIR_PREFIX}file`);
    for (const d of [dead, alive, foreign]) mkdirSync(d);
    writeFileSync(join(dead, "owner.pid"), "111");
    writeFileSync(join(alive, "owner.pid"), "222");
    writeFileSync(join(foreign, "owner.pid"), "111");
    writeFileSync(fileNamed, "x");
    const removed = await store.cleanupLeftovers((pid) => pid === 222);
    expect(removed).toBe(1);
    expect(existsSync(dead)).toBe(false);
    expect(existsSync(alive)).toBe(true);
    expect(existsSync(foreign)).toBe(true);
    expect(existsSync(fileNamed)).toBe(true);
  });

  it("start: a folder without owner.pid goes only when older than a minute", async () => {
    const young = join(base, `${PREVIEW_DIR_PREFIX}young`);
    const old = join(base, `${PREVIEW_DIR_PREFIX}old`);
    mkdirSync(young);
    mkdirSync(old);
    const t = new Date("2026-12-10T11:00:00Z");
    utimesSync(old, t, t);
    utimesSync(young, new Date("2026-12-10T11:59:50Z"), new Date("2026-12-10T11:59:50Z"));
    expect(await store.cleanupLeftovers(() => false)).toBe(1);
    expect(existsSync(young)).toBe(true);
    expect(existsSync(old)).toBe(false);
  });

  it("start: never removes the open preview of a live process (this one)", async () => {
    await open();
    expect(await store.cleanupLeftovers()).toBe(0);
    expect(folders()).toHaveLength(1);
  });

  it("start: a missing temp folder is fine", async () => {
    expect(await new PreviewStore(join(base, "nope")).cleanupLeftovers()).toBe(0);
  });
});

describe("never an exercise of a source", () => {
  it("is not in the exercise list and the composite source does not find it", async () => {
    const exDir = mkdtempSync(join(tmpdir(), "jide-previewsrc-"));
    try {
      const composite = new CompositeSource(new LocalSource(exDir), new ScratchStore(join(exDir, "scratch")));
      const info = await open();
      expect((await composite.list()).exercises.map((e) => e.id)).not.toContain(info.id);
      expect(await composite.find(info.id)).toBeUndefined();
      expect(composite.handIn).toBeUndefined(); // the local source has no hand-in either; online: see exercises.ts guard
    } finally {
      rmSync(exDir, { recursive: true, force: true });
    }
  });
});

describe("stores keep preview ids in memory only", () => {
  it("breakpoints", () => {
    const file = join(base, "bp.json");
    const s = new BreakpointStore(file, () => "acc");
    expect(s.setFile("preview_abc", "Summe.java", [3, 5])).toEqual({ "Summe.java": [3, 5] });
    expect(s.get("preview_abc")).toEqual({ "Summe.java": [3, 5] });
    expect(existsSync(file)).toBe(false);
    s.setFile("real", "A.java", [1]); // a real exercise still persists, without the preview entry
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ acc: { real: { "A.java": [1] } } });
    expect(new BreakpointStore(file, () => "acc").get("preview_abc")).toEqual({});
    s.setFile("preview_abc", "Summe.java", []);
    expect(s.get("preview_abc")).toEqual({});
  });

  it("class positions", () => {
    const file = join(base, "pos.json");
    const s = new ClassPositionStore(file, () => "acc");
    expect(s.set("preview_abc", { A: { x: 1, y: 2 } })).toEqual({ A: { x: 1, y: 2 } });
    expect(s.get("preview_abc")).toEqual({ A: { x: 1, y: 2 } });
    expect(existsSync(file)).toBe(false);
  });
});

describe("fetchPreview", () => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("GET /api/preview/<token> without a personal code header", async () => {
    const f = vi.fn(async () => json(payload()));
    const r = await fetchPreview("https://jide.example.org/", TOKEN, { fetch: f as unknown as typeof fetch });
    expect(r.ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://jide.example.org/api/preview/${TOKEN}`);
    expect(init.redirect).toBe("manual");
    expect(Object.keys(init.headers as Record<string, string>).map((h) => h.toLowerCase())).toEqual(["accept"]);
  });

  it("410 -> gone", async () => {
    const f = vi.fn(async () => json({ error: "PREVIEW_GONE", message: "x" }, 410));
    expect(await fetchPreview("http://x", TOKEN, { fetch: f as unknown as typeof fetch })).toEqual({ ok: false, gone: true, message: MSG_PREVIEW_GONE() });
  });

  it("network failure and timeout -> the offline notice", async () => {
    const down = vi.fn(async () => Promise.reject(new TypeError("fetch failed")));
    expect(await fetchPreview("http://x", TOKEN, { fetch: down as unknown as typeof fetch })).toMatchObject({ ok: false, gone: false, message: MSG_OFFLINE() });
    const slow = vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_, rej) => init.signal!.addEventListener("abort", () => rej(new Error("aborted")))));
    expect(await fetchPreview("http://x", TOKEN, { fetch: slow as unknown as typeof fetch, timeoutMs: 10 })).toMatchObject({ message: MSG_OFFLINE() });
  });

  it("other statuses, redirects, oversize and bad JSON are errors", async () => {
    const run = (res: () => Response, max?: number) => fetchPreview("http://x", TOKEN, { fetch: (async () => res()) as unknown as typeof fetch, maxBytes: max });
    expect((await run(() => new Response("x", { status: 500 }))).ok).toBe(false);
    expect((await run(() => new Response(null, { status: 302, headers: { location: "http://evil" } }))).ok).toBe(false);
    expect((await run(() => json(payload()), 100)).ok).toBe(false);
    expect((await run(() => new Response("not json", { status: 200 }))).ok).toBe(false);
  });
});

describe("runPreviewFlow", () => {
  const link = { kind: "preview" as const, token: TOKEN };
  const deps = (over: Record<string, unknown> = {}) => ({
    examMode: false,
    apiUrl: () => "http://api.test",
    store,
    download: { fetch: vi.fn(async () => new Response(JSON.stringify(payload()))) as unknown as typeof fetch },
    ...over
  });

  it("exam mode: notice, nothing fetched, nothing unpacked", async () => {
    const d = deps({ examMode: true });
    expect(await runPreviewFlow(link, d)).toEqual({ kind: "notice", notice: { kind: "info", text: MSG_PREVIEW_EXAM_MODE() } });
    expect(MSG_PREVIEW_EXAM_MODE()).toBe("Vorschau-Links sind im Prüfungsmodus gesperrt.");
    expect(d.download.fetch).not.toHaveBeenCalled();
    expect(folders()).toEqual([]);
  });

  it("success (no sign-in involved): preview info for the renderer", async () => {
    const d = deps();
    const out = await runPreviewFlow(link, d);
    expect(out).toMatchObject({ kind: "preview", info: { title: "Summe (Entwurf)", mode: "solution" } });
    expect(d.download.fetch).toHaveBeenCalledTimes(1);
    expect(folders()).toHaveLength(1);
  });

  it("410: expired notice, the open preview stays", async () => {
    const first = await runPreviewFlow(link, deps());
    const gone = deps({ download: { fetch: vi.fn(async () => new Response("{}", { status: 410 })) as unknown as typeof fetch } });
    expect(await runPreviewFlow(link, gone)).toEqual({ kind: "notice", notice: { kind: "error", text: MSG_PREVIEW_GONE() } });
    expect(MSG_PREVIEW_GONE()).toBe("Der Vorschau-Link ist abgelaufen oder wurde schon benutzt. Klick im Lehrer-Web noch einmal auf „In J;DE testen“.");
    expect(store.info()).toEqual(first.kind === "preview" ? first.info : null);
  });

  it("offline: the existing offline notice", async () => {
    const d = deps({ download: { fetch: vi.fn(async () => Promise.reject(new TypeError("x"))) as unknown as typeof fetch } });
    expect(await runPreviewFlow(link, d)).toEqual({ kind: "notice", notice: { kind: "error", text: MSG_OFFLINE() } });
  });

  it("a second link replaces the first", async () => {
    const a = await runPreviewFlow(link, deps());
    const b = await runPreviewFlow(link, deps());
    expect(folders()).toHaveLength(1);
    expect(a.kind === "preview" && b.kind === "preview" && a.info.id !== b.info.id).toBe(true);
  });

  it("a broken package is a notice", async () => {
    const d = deps({ download: { fetch: vi.fn(async () => new Response(JSON.stringify({ title: "x", package: "AAAA", solution: [] }))) as unknown as typeof fetch } });
    expect((await runPreviewFlow(link, d)).kind).toBe("notice");
    expect(folders()).toEqual([]);
  });
});
