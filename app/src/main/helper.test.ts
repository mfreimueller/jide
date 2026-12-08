import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { HelperClient } from "./helper";
import { setCurrentLang } from "./i18n";

const here = dirname(fileURLToPath(import.meta.url));
const jar = resolve(here, "..", "..", "..", "java-helper", "target", "java-helper.jar");
const integration = spawnSync("java", ["-version"]).status === 0 && existsSync(jar);

describe.skipIf(!integration)("HelperClient.outline", () => {
  const client = new HelperClient("java", jar);
  afterAll(() => client.shutdown());

  it("describes a small project", async () => {
    const r = await client.outline({
      files: [
        { path: "Konto.java", content: "public class Konto {\n  public void einzahlen(double betrag) {}\n}\n" },
        { path: "Girokonto.java", content: "public class Girokonto extends Konto {}\n" }
      ]
    });
    expect(r.complete).toBe(true);
    const g = r.classes.find((c) => c.name === "Girokonto");
    expect(g).toMatchObject({ kind: "class", extends: "Konto", implements: [], nested: false, outer: null });
    const k = r.classes.find((c) => c.name === "Konto");
    expect(k?.methods[0]).toMatchObject({
      name: "einzahlen",
      returnType: "void",
      static: false,
      line: 2,
      params: [{ name: "betrag", type: "double" }]
    });
  });

  it("reports incomplete code and an empty project", async () => {
    const bad = await client.outline({ files: [{ path: "A.java", content: "class A { void m( }" }] });
    expect(bad.complete).toBe(false);
    expect(bad.classes.map((c) => c.name)).toEqual(["A"]);
    expect(await client.outline({ files: [] })).toEqual({ complete: true, classes: [] });
  });
});

describe.skipIf(!integration)("HelperClient.compile follows the app language", () => {
  const client = new HelperClient("java", jar);
  const files = [{ path: "A.java", content: "void main() {\n    int x = y;\n}\n" }];
  afterAll(() => {
    setCurrentLang("de");
    client.shutdown();
  });

  it("sends the current language with every request (live switch)", async () => {
    setCurrentLang("en");
    expect((await client.compile({ files })).diagnostics[0]!.message).toMatch(/^cannot find symbol/);
    setCurrentLang("de");
    expect((await client.compile({ files })).diagnostics[0]!.message).toMatch(/^Symbol nicht gefunden/);
    setCurrentLang("en");
    expect((await client.compile({ files })).diagnostics[0]!.message).toMatch(/^cannot find symbol/);
  });
});
