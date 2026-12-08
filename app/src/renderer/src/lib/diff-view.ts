/** Pure helpers for the line diff in the Tests panel (T34). */
// Subpath import: the package root also holds Node-only code (files, yaml) that must not end up in the renderer.
import { diffOutput, splitDifference, type DiffMode, type DiffRow } from "@jide/shared/output-diff";
import { t } from "./translate";

export type DiffSegmentKind = "plain" | "mark" | "ws";
export interface DiffSegment {
  text: string;
  kind: DiffSegmentKind;
}

export const MSG_NOTE_NORMALISED = (): string => t("ui.diff.noteNormalised");
export const MSG_NOTE_EXACT = (): string => t("ui.diff.noteExact");
export const MSG_NOTE_CONTAINS = (): string => t("ui.diff.noteContains");

export const MSG_NOTE_VALUE = (): string => t("ui.diff.noteValue");

/** The diff modes of the shared output diff plus "value" (a failed check test comparing a return value). */
export type ResultDiffMode = DiffMode | "value";

export function diffNote(mode: ResultDiffMode): string {
  if (mode === "value") return MSG_NOTE_VALUE();
  return mode === "exact" ? MSG_NOTE_EXACT() : MSG_NOTE_NORMALISED();
}

/** `3 ⏎ 4 ⏎` for "3\n4\n"; empty for an empty input. */
export function inputLabel(input: string): string {
  return input
    .replace(/\r\n?|\n/g, " ⏎ ")
    .replace(/[ \t]+$/, "")
    .trim();
}

/** The grey summary after the test name. */
export function failSummary(input: string | undefined, match?: string): string {
  if (match === "value") return t("ui.diff.valueWrong");
  const label = inputLabel(input ?? "");
  return label === "" ? t("ui.diff.outputWrong") : t("ui.diff.inputOutputWrong", { input: label });
}

/** Summary of a failed `contains` test (M16). */
export function containsSummary(input: string | undefined): string {
  const label = inputLabel(input ?? "");
  return label === "" ? t("ui.diff.textMissing") : t("ui.diff.inputTextMissing", { input: label });
}

/** Summary of a passed io test (M16): the input, nothing without input. */
export function passedSummary(input: string | undefined): string {
  const label = inputLabel(input ?? "");
  return label === "" ? "" : t("ui.diff.input", { input: label });
}

/** A failed io test with `match: contains` (own view: expected text next to the whole output). */
export function isContainsFail(r: { status: string; match?: string }): boolean {
  return r.status === "failed" && r.match === "contains";
}

/** Failed results with a comparison to show (line diff, value diff or contains view). */
export function hasComparison(r: { status: string; match?: string }): boolean {
  return hasLineDiff(r) || isContainsFail(r);
}

/** Index of the first failed test with a comparison (it is open by default), or -1. */
export function firstDiffIndex(results: { status: string; match?: string; input?: string }[]): number {
  return results.findIndex((r) => hasComparison(r));
}

/** Lines of a text for a box (one row per line, no empty row for the final line break). */
export function textLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/**
 * Cuts an error message at its "Zeile N" so the number can become a link. Undefined without a line number
 * or if the message does not contain "Zeile N".
 */
export function splitAtLine(message: string, line: number | undefined): { before: string; after: string } | undefined {
  if (line === undefined) return undefined;
  const needle = t("ui.diff.lineWord", { line });
  const i = message.lastIndexOf(needle);
  return i < 0 ? undefined : { before: message.slice(0, i), after: message.slice(i + needle.length) };
}

/** True for failed io results of a new run with a mode that has a line diff (not `contains`, not old results). */
export function hasLineDiff(r: { status: string; match?: string }): r is { status: string; match: ResultDiffMode } {
  return (
    r.status === "failed" &&
    (r.match === "exact" || r.match === "trimmed" || r.match === "lines" || r.match === "value")
  );
}

/**
 * Cuts one cell text into styled pieces. `mark` bolds a [start, end) range (characters that differ).
 * `showWs` (exact mode) renders invisible whitespace as grey symbols (space "·", tab "→"): leading and trailing
 * whitespace, runs of 2+ spaces/tabs inside the line, and any single tab. A single space between words stays plain.
 * An empty line becomes a lone grey "⏎" so empty rows stay visible. Whitespace wins over `mark`.
 */
export function cellSegments(text: string, mark: [number, number] | null, showWs: boolean): DiffSegment[] {
  if (text === "") return showWs ? [{ text: "⏎", kind: "ws" }] : [];
  const kinds: DiffSegmentKind[] = Array.from({ length: text.length }, (_, i) =>
    mark && i >= mark[0] && i < mark[1] ? "mark" : "plain",
  );
  if (showWs) {
    for (const m of text.matchAll(/^[ \t]+|[ \t]+$|[ \t]{2,}|\t/g)) {
      for (let i = m.index; i < m.index + m[0].length; i++) kinds[i] = "ws";
    }
  }
  const out: DiffSegment[] = [];
  for (let i = 0; i < text.length; i++) {
    const ch = kinds[i] === "ws" ? (text[i] === "\t" ? "→" : "·") : text[i]!;
    const last = out[out.length - 1];
    if (last && last.kind === kinds[i]) last.text += ch;
    else out.push({ text: ch, kind: kinds[i]! });
  }
  return out;
}

/** Text with each line break shown as a faint ⏎ (contains mode), so blank lines become visible. */
export function visibleBreaks(text: string): DiffSegment[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const out: DiffSegment[] = [];
  lines.forEach((line, i) => {
    if (line !== "") out.push({ text: line, kind: "plain" });
    if (i < lines.length - 1) out.push({ text: "⏎\n", kind: "ws" });
  });
  return out;
}

export interface DiffViewRow {
  kind: DiffRow["kind"];
  expected: DiffSegment[];
  actual: DiffSegment[];
  tag: string;
}

const TAGS: Record<DiffRow["kind"], () => string> = {
  equal: () => "",
  extra: () => t("ui.diff.tagExtra"),
  missing: () => t("ui.diff.tagMissing"),
  different: () => t("ui.diff.tagDifferent"),
  ignored: () => t("ui.diff.tagIgnored"),
};

/** The rows of the diff block, ready to draw. */
export function diffViewRows(actual: string, expected: string, mode: ResultDiffMode): DiffViewRow[] {
  const exact = mode === "exact";
  return diffOutput(actual, expected, mode === "value" ? "trimmed" : mode).map((row) => {
    let mark: [number, number] | null = null;
    if (row.kind === "different") {
      const d = splitDifference(row.expected ?? "", row.actual ?? "");
      mark = [d.prefix.length, d.prefix.length + d.middle.length];
    }
    return {
      kind: row.kind,
      expected: row.expected === undefined ? [] : cellSegments(row.expected, mark, exact),
      actual: row.actual === undefined ? [] : cellSegments(row.actual, null, exact),
      tag: TAGS[row.kind](),
    };
  });
}
