import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { ExerciseError } from "./errors.js";
import { ref } from "./i18n/messages.js";
import { normaliseLoose, normaliseNewlines, normaliseNumeric } from "./output-normalise.js";

export type MatchMode = "exact" | "contains" | "trimmed" | "lines";

export interface IoTestCase {
  type: "io";
  name: string;
  input: string;
  expected: string;
  match: MatchMode;
  timeoutMs: number;
}

export type CheckTestCase =
  | { type: "check"; name: string; call: string; expected: string; timeoutMs: number }
  | { type: "check"; name: string; code: string; timeoutMs: number };

export type TestCase = IoTestCase | CheckTestCase;

export const DEFAULT_TEST_TIMEOUT_MS = 2000;
export const MAX_TEST_TIMEOUT_MS = 30_000;

const unknownKeys = (iss: { code: string; keys?: string[] }): string | undefined =>
  iss.code === "unrecognized_keys"
    ? ref("schema.unknownKey", { keys: (iss.keys ?? []).map((k) => `"${k}"`).join(", ") })
    : undefined;

const nameSchema = z
  .string({ error: ref("tests.nameText") })
  .refine((s) => s.trim().length > 0, { error: ref("tests.nameEmpty") });

const expectedSchema = z
  .union([z.string(), z.number(), z.boolean()], { error: ref("tests.expectedType") })
  .transform(String);

const timeoutSchema = z
  .string({ error: ref("tests.timeoutText") })
  .regex(/^\d+(ms|s)$/, { error: ref("tests.timeoutForm") })
  .transform((s) => (s.endsWith("ms") ? Number(s.slice(0, -2)) : Number(s.slice(0, -1)) * 1000))
  .refine((ms) => ms > 0, { error: ref("tests.timeoutPositive") })
  .refine((ms) => ms <= MAX_TEST_TIMEOUT_MS, { error: ref("tests.timeoutMax") })
  .default(DEFAULT_TEST_TIMEOUT_MS);

const ioSchema = z
  .strictObject(
    {
      name: nameSchema,
      type: z.literal("io"),
      input: z.string({ error: ref("tests.inputText") }).default(""),
      expected: expectedSchema,
      match: z
        .enum(["exact", "contains", "trimmed", "lines"], { error: ref("tests.matchEnum") })
        .default("trimmed"),
      timeout: timeoutSchema,
    },
    { error: unknownKeys },
  )
  .superRefine((t, ctx) => {
    // An empty expected would match any output in contains/lines; in exact/trimmed it means "prints nothing".
    if ((t.match === "contains" || t.match === "lines") && normaliseLoose(t.expected) === "") {
      ctx.addIssue({ code: "custom", message: ref("tests.expectedEmpty"), path: ["expected"] });
    }
  });

const checkSchema = z
  .strictObject(
    {
      name: nameSchema,
      type: z.literal("check"),
      call: z.string({ error: ref("tests.callText") }).min(1, { error: ref("tests.callEmpty") }).optional(),
      code: z.string({ error: ref("tests.codeText") }).min(1, { error: ref("tests.codeEmpty") }).optional(),
      expected: expectedSchema.optional(),
      timeout: timeoutSchema,
    },
    {
      error: (iss) =>
        iss.code === "unrecognized_keys" && iss.keys.includes("match")
          ? ref("tests.matchOnlyIo")
          : unknownKeys(iss),
    },
  )
  .superRefine((t, ctx) => {
    if (t.call === undefined && t.code === undefined) {
      ctx.addIssue({ code: "custom", message: ref("tests.checkNeeds") });
    } else if (t.call !== undefined && t.code !== undefined) {
      ctx.addIssue({ code: "custom", message: ref("tests.checkBoth") });
    } else if (t.call !== undefined && t.expected === undefined) {
      ctx.addIssue({ code: "custom", message: ref("tests.expectedMissing"), path: ["expected"] });
    } else if (t.code !== undefined && t.expected !== undefined) {
      ctx.addIssue({
        code: "custom",
        message: ref("tests.expectedWithCode"),
        path: ["expected"],
      });
    }
  });

const testsSchema = z.strictObject(
  {
    tests: z
      .array(z.discriminatedUnion("type", [ioSchema, checkSchema], { error: ref("tests.typeEnum") }), {
        error: ref("tests.testsList"),
      })
      .min(1, { error: ref("tests.testsEmpty") }),
  },
  { error: (iss) => unknownKeys(iss) ?? ref("tests.testsList") },
);

/** Parses and validates the text of a tests.yaml (no file access). Throws ExerciseError with a German message. */
export function parseTestsConfig(raw: string, name = "?"): TestCase[] {
  const fail = (problem: string): never => {
    throw new ExerciseError("exercise.scoped", { name, problem });
  };
  let data: unknown;
  try {
    data = parseYaml(raw);
  } catch (e) {
    const detail = e instanceof Error ? e.message.split("\n")[0]! : String(e);
    return fail(ref("tests.yamlSyntax", { detail }));
  }

  const parsed = testsSchema.safeParse(data);
  if (!parsed.success) {
    // A misspelt key (exepcted) also leaves the real key missing; the typo is the more useful message.
    const issue = parsed.error.issues.find((i) => i.code === "unrecognized_keys") ?? parsed.error.issues[0]!;
    const where = issue.path.length > 0 ? ` (${issue.path.join(".")})` : "";
    return fail(ref("tests.yamlInvalid", { issue: issue.message, where }));
  }

  const seen = new Set<string>();
  const result: TestCase[] = [];
  for (const t of parsed.data.tests) {
    if (seen.has(t.name)) fail(ref("tests.duplicateName", { name: t.name }));
    seen.add(t.name);
    if (t.type === "io") {
      result.push({ type: "io", name: t.name, input: t.input, expected: t.expected, match: t.match, timeoutMs: t.timeout });
    } else if (t.call !== undefined) {
      result.push({ type: "check", name: t.name, call: t.call, expected: t.expected!, timeoutMs: t.timeout });
    } else {
      result.push({ type: "check", name: t.name, code: t.code!, timeoutMs: t.timeout });
    }
  }
  return result;
}

/** True if every non-empty expected line equals a whole actual line, in order; other actual lines are ignored. */
function matchLines(actual: string, expected: string): boolean {
  const actualLines = normaliseNumeric(actual)
    .split("\n")
    .filter((l) => l !== "");
  const expectedLines = normaliseNumeric(expected)
    .split("\n")
    .filter((l) => l !== "");
  let next = 0;
  for (const want of expectedLines) {
    while (next < actualLines.length && actualLines[next] !== want) next++;
    if (next === actualLines.length) return false;
    next++;
  }
  return true;
}

/**
 * Compares program output with the expected text. All modes ignore the line-ending style.
 * trimmed, contains and lines also treat a comma/dot between two digits as the same; exact does not.
 */
export function matchOutput(actual: string, expected: string, mode: MatchMode): boolean {
  switch (mode) {
    case "exact":
      return normaliseNewlines(actual) === normaliseNewlines(expected);
    case "trimmed":
      return normaliseNumeric(actual) === normaliseNumeric(expected);
    case "contains":
      return normaliseNumeric(actual).includes(normaliseNumeric(expected));
    case "lines":
      return matchLines(actual, expected);
  }
}
