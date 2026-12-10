import { stringify as stringifyYaml } from "yaml";
import { normaliseLoose } from "./output-normalise.js";
import { DEFAULT_TEST_TIMEOUT_MS, MAX_TEST_TIMEOUT_MS, parseTestsConfig, type MatchMode, type TestCase } from "./tests.js";

/**
 * Editor model of a tests.yaml (teacher editor): what the forms show. `timeoutMs` is only present when it
 * differs from DEFAULT_TEST_TIMEOUT_MS.
 *
 * Consecutive `check` tests with a `call` of the same method AND the same timeout form one `calls` group (one
 * table, one row per test). The timeout belongs to the group, so tests with a different timeout start a new
 * group; this keeps the round trip lossless without a per-row field. A row's `name` is omitted when it equals
 * the call.
 */
export interface EditorIo {
  kind: "io";
  name: string;
  input: string;
  expected: string;
  match: MatchMode;
  timeoutMs?: number;
}
export interface EditorCallRow {
  call: string;
  expected: string;
  name?: string;
}
export interface EditorCalls {
  kind: "calls";
  method: string;
  rows: EditorCallRow[];
  timeoutMs?: number;
}
export interface EditorCode {
  kind: "code";
  name: string;
  code: string;
  timeoutMs?: number;
}
export type EditorTest = EditorIo | EditorCalls | EditorCode;

/** Method name of a call expression: the text before the first "(", trimmed (the whole text if there is none). */
export function methodOfCall(call: string): string {
  const i = call.indexOf("(");
  return (i < 0 ? call : call.slice(0, i)).trim();
}

const optTimeout = (ms: number): number | undefined => (ms === DEFAULT_TEST_TIMEOUT_MS ? undefined : ms);
const withTimeout = (ms: number | undefined): { timeoutMs?: number } => (ms === undefined ? {} : { timeoutMs: ms });

/** Parsed tests -> editor model; consecutive call checks of one method become a table. */
export function testsToEditor(tests: readonly TestCase[]): EditorTest[] {
  const result: EditorTest[] = [];
  for (const t of tests) {
    const timeoutMs = optTimeout(t.timeoutMs);
    if (t.type === "io") {
      result.push({ kind: "io", name: t.name, input: t.input, expected: t.expected, match: t.match, ...withTimeout(timeoutMs) });
    } else if ("code" in t) {
      result.push({ kind: "code", name: t.name, code: t.code, ...withTimeout(timeoutMs) });
    } else {
      const row: EditorCallRow = { call: t.call, expected: t.expected, ...(t.name === t.call ? {} : { name: t.name }) };
      const method = methodOfCall(t.call);
      const last = result[result.length - 1];
      if (last?.kind === "calls" && last.method === method && last.timeoutMs === timeoutMs) {
        last.rows.push(row);
      } else {
        result.push({ kind: "calls", method, rows: [row], ...withTimeout(timeoutMs) });
      }
    }
  }
  return result;
}

/** Editor model -> parsed tests (what parseTestsConfig returns for the yaml written by editorToYaml). */
export function editorToTests(model: readonly EditorTest[]): TestCase[] {
  const result: TestCase[] = [];
  for (const g of model) {
    const timeoutMs = g.timeoutMs ?? DEFAULT_TEST_TIMEOUT_MS;
    if (g.kind === "io") {
      result.push({ type: "io", name: g.name, input: g.input, expected: g.expected, match: g.match, timeoutMs });
    } else if (g.kind === "code") {
      result.push({ type: "check", name: g.name, code: g.code, timeoutMs });
    } else {
      for (const r of g.rows) {
        result.push({ type: "check", name: r.name ?? r.call, call: r.call, expected: r.expected, timeoutMs });
      }
    }
  }
  return result;
}

/** Reads a tests.yaml text into the editor model. Throws ExerciseError like parseTestsConfig. */
export function testsYamlToEditor(raw: string, name = "?"): EditorTest[] {
  return testsToEditor(parseTestsConfig(raw, name));
}

// Plain numbers and true/false are written unquoted so the file stays readable; they read back as the same text.
function yamlExpected(s: string): string | number | boolean {
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^-?\d+(\.\d+)?$/.test(s) && String(Number(s)) === s) return Number(s);
  return s;
}

function yamlTimeout(ms: number): string {
  return ms % 1000 === 0 ? `${ms / 1000}s` : `${ms}ms`;
}

/** Editor model -> tests.yaml text (one test per call row, in order). */
export function editorToYaml(model: readonly EditorTest[]): string {
  const tests = editorToTests(model).map((t) => {
    const timeout = t.timeoutMs === DEFAULT_TEST_TIMEOUT_MS ? {} : { timeout: yamlTimeout(t.timeoutMs) };
    if (t.type === "io") {
      return { name: t.name, type: "io", input: t.input, expected: yamlExpected(t.expected), match: t.match, ...timeout };
    }
    if ("code" in t) return { name: t.name, type: "check", code: t.code, ...timeout };
    return { name: t.name, type: "check", call: t.call, expected: yamlExpected(t.expected), ...timeout };
  });
  return stringifyYaml({ tests }, { lineWidth: 0 });
}

/**
 * What is wrong with one field of the editor model. The rules are those of parseTestsConfig / loadExercise (tests.ts,
 * exercise.ts), so a model without problems always yields a tests.yaml the parser accepts. `row` is set for call rows.
 */
export type TestProblemCode =
  | "nameEmpty"
  | "nameDuplicate"
  | "callEmpty"
  | "codeEmpty"
  | "expectedEmpty"
  | "timeoutRange"
  | "noRows"
  | "ioNeedsMain";
export interface TestProblem {
  /** Index in the model. */
  test: number;
  row?: number;
  field: "name" | "call" | "code" | "expected" | "timeout" | "rows" | "card";
  code: TestProblemCode;
}

/** Checks the editor model like the parser would. `hasMainFile`: the exercise has a mainFile (io tests run it). */
export function validateEditorTests(model: readonly EditorTest[], hasMainFile: boolean): TestProblem[] {
  const problems: TestProblem[] = [];
  const seen = new Set<string>();
  const checkName = (name: string, test: number, row?: number) => {
    const at = row === undefined ? {} : { row };
    if (name.trim().length === 0) problems.push({ test, ...at, field: "name", code: "nameEmpty" });
    else if (seen.has(name)) problems.push({ test, ...at, field: "name", code: "nameDuplicate" });
    seen.add(name);
  };
  const checkTimeout = (g: { timeoutMs?: number }, test: number) => {
    const ms = g.timeoutMs ?? DEFAULT_TEST_TIMEOUT_MS;
    if (!Number.isFinite(ms) || ms <= 0 || ms > MAX_TEST_TIMEOUT_MS) problems.push({ test, field: "timeout", code: "timeoutRange" });
  };
  model.forEach((g, test) => {
    checkTimeout(g, test);
    if (g.kind === "io") {
      checkName(g.name, test);
      if ((g.match === "contains" || g.match === "lines") && normaliseLoose(g.expected) === "") {
        problems.push({ test, field: "expected", code: "expectedEmpty" });
      }
      if (!hasMainFile) problems.push({ test, field: "card", code: "ioNeedsMain" });
    } else if (g.kind === "code") {
      checkName(g.name, test);
      if (g.code.length === 0) problems.push({ test, field: "code", code: "codeEmpty" });
    } else {
      if (g.rows.length === 0) problems.push({ test, field: "rows", code: "noRows" });
      g.rows.forEach((r, row) => {
        if (r.call.length === 0) problems.push({ test, row, field: "call", code: "callEmpty" });
        // An empty call without its own name is reported once (callEmpty), not again as an empty name.
        if (r.call.length > 0 || r.name !== undefined) checkName(r.name ?? r.call, test, row);
      });
    }
  });
  return problems;
}
