import type { OpenedFile, SourceFileInput, TestResult } from "../../../shared-types/api";
import { t } from "./translate";

/** The last finished test run of an exercise, with the code it ran against. */
export interface LastTest {
  results: TestResult[];
  summary: { passed: number; total: number };
  /** Contents of the editable files when the run started. */
  snapshot: SourceFileInput[];
  /** ISO 8601 UTC, when the run finished. */
  at: string;
}

/** Kept in memory per exercise while the app runs (not persisted). */
const lastByExercise = new Map<string, LastTest>();

export function getLastTest(exerciseId: string): LastTest | undefined {
  return lastByExercise.get(exerciseId);
}

export function setLastTest(exerciseId: string, last: LastTest): void {
  lastByExercise.set(exerciseId, last);
}

export function clearLastTests(): void {
  lastByExercise.clear();
}

/** Only the editable files: read-only ones cannot change and are not handed in. */
export function editableContents(files: OpenedFile[], contents: SourceFileInput[]): SourceFileInput[] {
  const editable = new Set(files.filter((f) => f.editable).map((f) => f.path));
  return contents.filter((c) => editable.has(c.path));
}

/**
 * What counts as "the same code": line endings (CRLF/CR → LF), spaces and tabs at line ends and
 * blank lines at the end of the file do not matter. Blank lines in the middle and leading
 * indentation do (Java text blocks).
 */
export function normalizeForCompare(content: string): string {
  return content
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n+$/, "");
}

export function sameContents(a: SourceFileInput[], b: SourceFileInput[]): boolean {
  if (a.length !== b.length) return false;
  const byPath = new Map(b.map((f) => [f.path, f.content]));
  return a.every((f) => {
    const other = byPath.get(f.path);
    return other !== undefined && normalizeForCompare(other) === normalizeForCompare(f.content);
  });
}

export function allPassed(summary: { passed: number; total: number }): boolean {
  return summary.total > 0 && summary.passed === summary.total;
}

export const MSG_TESTS_OK = (): string => t("ui.tests.ok");
export const MSG_TESTS_FAILED = (): string => t("ui.tests.failed");

export function countLabel(summary: { passed: number; total: number }): string {
  return t("ui.tests.count", { passed: summary.passed, total: summary.total });
}

/** True if the editable files differ from the code of the last run (nothing tested yet: false). */
export function isStale(last: LastTest | undefined, currentEditable: SourceFileInput[]): boolean {
  return last !== undefined && !sameContents(last.snapshot, currentEditable);
}

/** Why `planHandIn` asks (or not); `changed` wins over `failed`. For the bug report (T44). */
export type HandInReason = "no-tests" | "never-tested" | "failed" | "changed" | "ok";

export function handInReason(hasTests: boolean, last: LastTest | undefined, currentEditable: SourceFileInput[]): HandInReason {
  if (!hasTests) return "no-tests";
  if (!last) return "never-tested";
  if (isStale(last, currentEditable)) return "changed";
  return allPassed(last.summary) ? "ok" : "failed";
}

export interface HandInPlan {
  /**
   * Ask "Wirklich abgeben?" first. The text depends on `handInReason`: "changed" (code changed
   * since the last run), "never-tested", otherwise "Da sind noch Fehler in deinem Programm.".
   */
  confirm: boolean;
  /** Goes with the hand-in: the last run, if the files are unchanged since then; otherwise null. */
  summary: { passed: number; total: number } | null;
}

/** SPEC 3.5: ask if never tested, the last run failed, or the code changed since; no tests: never. */
export function planHandIn(
  hasTests: boolean,
  last: LastTest | undefined,
  currentEditable: SourceFileInput[]
): HandInPlan {
  if (!hasTests) return { confirm: false, summary: null };
  if (!last) return { confirm: true, summary: null };
  const current = sameContents(last.snapshot, currentEditable);
  return { confirm: !current || !allPassed(last.summary), summary: current ? last.summary : null };
}
