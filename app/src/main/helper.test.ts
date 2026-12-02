import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { HelperClient } from "./helper";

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
