import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { editorToTests, editorToYaml, parseTestsConfig, validateEditorTests, testsToEditor, testsYamlToEditor, type EditorTest } from "./index";

const examplesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../examples");

/** yaml -> model -> yaml -> parsed must equal the parsed original; also model -> tests directly. */
function roundTrip(raw: string): EditorTest[] {
  const original = parseTestsConfig(raw);
  const model = testsToEditor(original);
  expect(editorToTests(model)).toEqual(original);
  expect(parseTestsConfig(editorToYaml(model))).toEqual(original);
  expect(testsYamlToEditor(editorToYaml(model))).toEqual(model);
  return model;
}

describe("tests model round trip of the examples", () => {
  it.each(["summe", "maximum", "bankkonto"])("%s", async (name) => {
    const raw = await readFile(path.join(examplesDir, name, "tests.yaml"), "utf8");
    roundTrip(raw);
  });

  it("summe: io tests keep input, match and timeout", async () => {
    const raw = await readFile(path.join(examplesDir, "summe", "tests.yaml"), "utf8");
    const model = roundTrip(raw);
    expect(model.every((g) => g.kind === "io")).toBe(true);
  });

  it("bankkonto: calls and code tests keep their order", async () => {
    const raw = await readFile(path.join(examplesDir, "bankkonto", "tests.yaml"), "utf8");
    const model = roundTrip(raw);
    expect(model.map((g) => g.kind).slice(0, 3)).toEqual(["calls", "code", "code"]);
  });
});

describe("tests model grouping", () => {
  it("groups consecutive calls of one method, omitting names equal to the call", () => {
    const model = roundTrip(`
tests:
  - { name: "add(1, 2)", type: check, call: "add(1, 2)", expected: 3 }
  - { name: "zwei plus drei", type: check, call: "add(2, 3)", expected: 5 }
  - { name: "sub(5, 2)", type: check, call: " sub (5, 2)", expected: 3 }
`);
    expect(model).toEqual([
      {
        kind: "calls",
        method: "add",
        rows: [
          { call: "add(1, 2)", expected: "3" },
          { call: "add(2, 3)", expected: "5", name: "zwei plus drei" },
        ],
      },
      { kind: "calls", method: "sub", rows: [{ call: " sub (5, 2)", expected: "3", name: "sub(5, 2)" }] },
    ]);
  });

  it("keeps interleaved methods as separate groups in order", () => {
    const model = roundTrip(`
tests:
  - { name: a1, type: check, call: "a(1)", expected: 1 }
  - { name: b1, type: check, call: "b(1)", expected: 1 }
  - { name: a2, type: check, call: "a(2)", expected: 2 }
`);
    expect(model.map((g) => (g.kind === "calls" ? g.method : g.kind))).toEqual(["a", "b", "a"]);
  });

  it("mixes io, calls and code in any order", () => {
    const model = roundTrip(`
tests:
  - { name: c1, type: check, code: "return true;" }
  - { name: i1, type: io, input: "5\\n", expected: "10", match: exact }
  - { name: k1, type: check, call: "f(1)", expected: "x" }
  - { name: k2, type: check, call: "f(2)", expected: "y" }
  - { name: i2, type: io, expected: "hi", match: contains }
  - { name: k3, type: check, call: "f(3)", expected: "z" }
`);
    expect(model.map((g) => g.kind)).toEqual(["code", "io", "calls", "io", "calls"]);
  });

  it("keeps non-default timeouts and splits call groups on a different timeout", () => {
    const model = roundTrip(`
tests:
  - { name: i, type: io, expected: "1", timeout: 500ms }
  - { name: c, type: check, code: "return true;", timeout: 10s }
  - { name: f1, type: check, call: "f(1)", expected: 1, timeout: 3s }
  - { name: f2, type: check, call: "f(2)", expected: 2, timeout: 3s }
  - { name: f3, type: check, call: "f(3)", expected: 3 }
  - { name: f4, type: check, call: "f(4)", expected: 4, timeout: 2s }
`);
    expect(model).toEqual([
      { kind: "io", name: "i", input: "", expected: "1", match: "trimmed", timeoutMs: 500 },
      { kind: "code", name: "c", code: "return true;", timeoutMs: 10000 },
      {
        kind: "calls",
        method: "f",
        timeoutMs: 3000,
        rows: [
          { call: "f(1)", expected: "1", name: "f1" },
          { call: "f(2)", expected: "2", name: "f2" },
        ],
      },
      {
        kind: "calls",
        method: "f",
        rows: [
          { call: "f(3)", expected: "3", name: "f3" },
          { call: "f(4)", expected: "4", name: "f4" },
        ],
      },
    ]);
    expect(editorToYaml(model)).toContain("timeout: 500ms");
    expect(editorToYaml(model)).toContain("timeout: 10s");
  });

  it("round-trips awkward texts", () => {
    roundTrip(`
tests:
  - name: "yes: no # not a comment"
    type: io
    input: "  leading\\n\\ntrailing  \\n\\n"
    expected: "line1\\nline2\\n"
    match: lines
  - { name: "num", type: check, call: "f()", expected: "007" }
  - { name: "num2", type: check, call: "g()", expected: "1.50" }
  - { name: "bool", type: check, call: "h()", expected: true }
  - { name: "str true", type: check, call: "h(1)", expected: "True" }
  - { name: "neg", type: check, call: "k()", expected: -3 }
  - { name: "null-ish", type: check, call: "n()", expected: "null" }
  - name: code
    type: check
    code: |
      int a = 1;
      return a == 1;
`);
  });

  it("writes plain numbers and booleans unquoted", () => {
    const yaml = editorToYaml([
      { kind: "calls", method: "f", rows: [{ call: "f(1)", expected: "42" }, { call: "f(2)", expected: "true" }, { call: "f(3)", expected: "007" }] },
    ]);
    expect(yaml).toContain("expected: 42");
    expect(yaml).toContain("expected: true");
    expect(yaml).toContain('expected: "007"');
  });
});

describe("validateEditorTests", () => {
  const io = (o: Partial<Extract<EditorTest, { kind: "io" }>> = {}): EditorTest => ({ kind: "io", name: "a", input: "", expected: "7", match: "trimmed", ...o });
  const codes = (m: EditorTest[], main = true) => validateEditorTests(m, main).map((p) => `${p.test}${p.row === undefined ? "" : "." + p.row}:${p.field}:${p.code}`);

  it("accepts the examples", async () => {
    for (const name of ["summe", "maximum", "bankkonto"]) {
      const raw = await readFile(path.join(examplesDir, name, "tests.yaml"), "utf8");
      expect(validateEditorTests(testsYamlToEditor(raw), true)).toEqual([]);
    }
  });
  it("empty expected only matters for contains and lines", () => {
    expect(codes([io({ expected: "", match: "exact" }), io({ name: "b", expected: " \n", match: "trimmed" })])).toEqual([]);
    expect(codes([io({ expected: " \n ", match: "lines" })])).toEqual(["0:expected:expectedEmpty"]);
    expect(codes([io({ expected: "", match: "contains" })])).toEqual(["0:expected:expectedEmpty"]);
  });
  it("io needs a mainFile", () => {
    expect(codes([io()], false)).toEqual(["0:card:ioNeedsMain"]);
    expect(codes([{ kind: "code", name: "c", code: "return true;" }], false)).toEqual([]);
  });
  it("names must be filled and unique, a row without name uses its call", () => {
    const m: EditorTest[] = [io({ name: " " }), io({ name: "x" }), { kind: "calls", method: "f", rows: [{ call: "f(1)", expected: "1" }, { call: "f(2)", expected: "2", name: "x" }, { call: "f(1)", expected: "1" }] }];
    expect(codes(m)).toEqual(["0:name:nameEmpty", "2.1:name:nameDuplicate", "2.2:name:nameDuplicate"]);
  });
  it("call, code, rows", () => {
    expect(codes([{ kind: "calls", method: "", rows: [{ call: "", expected: "" }] }])).toEqual(["0.0:call:callEmpty"]);
    expect(codes([{ kind: "calls", method: "", rows: [{ call: "", expected: "", name: " " }] }])).toEqual(["0.0:call:callEmpty", "0.0:name:nameEmpty"]);
    expect(codes([{ kind: "calls", method: "", rows: [] }])).toEqual(["0:rows:noRows"]);
    expect(codes([{ kind: "code", name: "c", code: "" }])).toEqual(["0:code:codeEmpty"]);
  });
  it("timeout range", () => {
    const bad = [0, -1, 30001, Number.NaN];
    for (const timeoutMs of bad) expect(codes([io({ timeoutMs })])).toEqual(["0:timeout:timeoutRange"]);
    expect(codes([io({ timeoutMs: 30000 }), io({ name: "b", timeoutMs: 500 })])).toEqual([]);
  });
  it("a model without problems is accepted by the parser", () => {
    const m: EditorTest[] = [io(), { kind: "calls", method: "f", rows: [{ call: "f(1)", expected: "1" }] }, { kind: "code", name: "c", code: "return true;", timeoutMs: 5000 }];
    expect(validateEditorTests(m, true)).toEqual([]);
    expect(parseTestsConfig(editorToYaml(m))).toEqual(editorToTests(m));
  });
});
