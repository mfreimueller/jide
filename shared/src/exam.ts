import { z } from "zod";
import { ExamConfigError } from "./errors.js";
import { ref } from "./i18n/messages.js";

export interface ExamConfig {
  mode: "exam";
  title: string;
  handInPath: string;
  jdkPath: string | null;
  allowTests: boolean;
  /** Fixed UI language of the exam; absent = system language and the student's own choice. */
  language?: "de" | "en";
}

export const DEFAULT_HAND_IN_PATH = "P:\\";

const unknownKeys = (iss: { code: string; keys?: string[] }): string | undefined =>
  iss.code === "unrecognized_keys"
    ? ref("schema.unknownKey", { keys: (iss.keys ?? []).map((k) => `"${k}"`).join(", ") })
    : undefined;

const examSchema = z.strictObject(
  {
    mode: z.literal("exam", { error: ref("exam.modeExam") }),
    title: z
      .string({ error: ref("exam.titleText") })
      .refine((s) => s.trim().length > 0, { error: ref("exam.titleEmpty") }),
    handInPath: z
      .string({ error: ref("exam.handInPathText") })
      .refine((s) => s.trim().length > 0, { error: ref("exam.handInPathEmpty") })
      .default(DEFAULT_HAND_IN_PATH),
    jdkPath: z.string({ error: ref("exam.jdkPathText") }).nullable().default(null),
    allowTests: z.boolean({ error: ref("exam.allowTestsBool") }).default(true),
    language: z.enum(["de", "en"], { error: ref("exam.languageEnum") }).optional(),
  },
  { error: (iss) => unknownKeys(iss) ?? ref("exam.notObject") },
);

/** Parses and validates the text of an exam.json (no file access). Throws ExamConfigError with a German message. */
export function parseExamConfig(raw: string): ExamConfig {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    const detail = e instanceof Error ? e.message.split("\n")[0]! : String(e);
    throw new ExamConfigError("exam.jsonSyntax", { detail });
  }
  const parsed = examSchema.safeParse(data);
  if (!parsed.success) {
    // A misspelt key also leaves the real key missing; the typo is the more useful message.
    const issue = parsed.error.issues.find((i) => i.code === "unrecognized_keys") ?? parsed.error.issues[0]!;
    const where = issue.path.length > 0 ? ` (${issue.path.join(".")})` : "";
    throw new ExamConfigError("exam.invalid", { issue: issue.message, where });
  }
  return parsed.data;
}
