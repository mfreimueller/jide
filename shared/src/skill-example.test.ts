import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { loadExercise } from "./index";

const skill = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../skills/jide-uebung/SKILL.md");

let tmp: string | undefined;
afterEach(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
  tmp = undefined;
});

/** The files of an example in SKILL.md: a line with `<id>/<path>` followed by a fenced block. */
function exampleFiles(md: string, id: string): Map<string, string> {
  const re = new RegExp("`" + id + "/([^`]+)`\\n\\n(`{3,4})[a-z]*\\n([\\s\\S]*?)\\n\\2", "g");
  const out = new Map<string, string>();
  for (const m of md.matchAll(re)) out.set(m[1]!, m[3]! + "\n");
  return out;
}

describe("examples in skills/jide-uebung/SKILL.md", () => {
  it("the objectBench example is accepted by the strict validator (upload / import)", async () => {
    const files = exampleFiles(await readFile(skill, "utf8"), "konto-demo");
    expect([...files.keys()].sort()).toEqual(["aufgabe.md", "exercise.yaml", "files/Girokonto.java", "files/Konto.java", "tests.yaml"]);
    tmp = await mkdtemp(path.join(os.tmpdir(), "jide-skill-"));
    const dir = path.join(tmp, "konto-demo");
    for (const [rel, content] of files) {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
      await writeFile(path.join(dir, rel), content);
    }
    const ex = await loadExercise(dir, { strict: true });
    expect(ex.objectBench).toBe(true);
    expect(ex.mainFile).toBeUndefined();
    expect(ex.tests).toHaveLength(3);
    expect(ex.tests!.every((t) => t.type === "check")).toBe(true);
  });
});
