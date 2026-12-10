import type { Params } from "./i18n/index.js";
import type { MsgKey } from "./i18n/messages.js";

/**
 * Musterlösung markers in a source file of an exercise (teacher editor):
 *
 *   //@solution   starts a block; the lines up to //@starter (or //@end) are solution only
 *   //@starter    the lines up to //@end are starter only
 *   //@end        closes the block
 *
 * Each marker stands alone on its line (surrounding whitespace allowed). Text outside blocks is in both outputs.
 */

/** A problem with the markers; `key` + `params` go to `translateMessage(lang, key, params)`. */
export interface MarkerError {
  /** 1-based line of the offending marker (for an unclosed block: the line of its `//@solution`). */
  line: number;
  key: MsgKey;
  params?: Params;
}

export interface SplitResult {
  starter: string;
  solution: string;
  /**
   * Empty if the markers are well-formed. With errors, starter/solution are still filled on a best-effort basis
   * (stray or nested marker lines are dropped, a marker that is not alone on its line is kept as ordinary code, an
   * unclosed block ends at the end of the text) so the editor can keep showing something; callers must not
   * save or publish them while `errors` is non-empty.
   */
  errors: MarkerError[];
}

const MARKERS = ["//@solution", "//@starter", "//@end"] as const;
type Marker = (typeof MARKERS)[number];
const MARKER_ANYWHERE = /\/\/@(solution|starter|end)(?![A-Za-z0-9_])/;

/** Lines of a text, each with its own terminator (\n, \r\n or none for the last line). */
function linesWithEol(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

function stripEol(line: string): string {
  return line.replace(/\r?\n$/, "");
}

/** The marker if the line consists of just a marker, "mixed" if it has one among other text, else undefined. */
function classify(line: string): Marker | "mixed" | undefined {
  const body = stripEol(line).trim();
  if ((MARKERS as readonly string[]).includes(body)) return body as Marker;
  return MARKER_ANYWHERE.test(body) ? "mixed" : undefined;
}

/** Splits marked-up text into the starter and the solution version. Line endings and a trailing newline are kept. */
export function splitMarkers(text: string): SplitResult {
  const errors: MarkerError[] = [];
  let starter = "";
  let solution = "";
  let state: "none" | "solution" | "starter" = "none";
  let openedAt = 0;

  linesWithEol(text).forEach((line, i) => {
    const no = i + 1;
    const kind = classify(line);
    if (kind === "mixed") {
      const marker = "//@" + MARKER_ANYWHERE.exec(line)![1]!;
      errors.push({ line: no, key: "source.markerNotAlone", params: { marker } });
    } else if (kind === "//@solution") {
      if (state === "none") {
        state = "solution";
        openedAt = no;
      } else {
        errors.push({ line: no, key: "source.nested" });
      }
      return;
    } else if (kind === "//@starter") {
      if (state === "solution") state = "starter";
      else if (state === "none") errors.push({ line: no, key: "source.noOpenSolution", params: { marker: kind } });
      else errors.push({ line: no, key: "source.starterTwice" });
      return;
    } else if (kind === "//@end") {
      if (state === "none") errors.push({ line: no, key: "source.noOpenSolution", params: { marker: kind } });
      else state = "none";
      return;
    }
    if (state !== "starter") solution += line;
    if (state !== "solution") starter += line;
  });

  if (state !== "none") errors.push({ line: openedAt, key: "source.unclosed" });
  return { starter, solution, errors };
}

/** What a line is in the editor view of a marked-up file: a marker line, solution-only, starter-only (never plain lines). */
export type MarkerLineKind = "marker" | "solution" | "starter";

/** A run of lines of one kind, 1-based and inclusive. */
export interface MarkerLineRange {
  kind: MarkerLineKind;
  startLine: number;
  endLine: number;
}

/**
 * The line ranges the editor colours: marker lines (`//@solution`, `//@starter`, `//@end`), the lines only in the
 * solution and the lines only in the starter. Lines outside blocks are not listed. Follows the same state machine as
 * splitMarkers and is tolerant of errors (a stray marker line is a marker line, an unclosed block runs to the end).
 */
export function markerLineRanges(text: string): MarkerLineRange[] {
  const ranges: MarkerLineRange[] = [];
  const add = (kind: MarkerLineKind, line: number) => {
    const last = ranges[ranges.length - 1];
    if (last && last.kind === kind && last.endLine === line - 1) last.endLine = line;
    else ranges.push({ kind, startLine: line, endLine: line });
  };
  let state: "none" | "solution" | "starter" = "none";
  linesWithEol(text).forEach((line, i) => {
    const no = i + 1;
    const kind = classify(line);
    if (kind === "//@solution") {
      if (state === "none") state = "solution";
      add("marker", no);
    } else if (kind === "//@starter") {
      if (state === "solution") state = "starter";
      add("marker", no);
    } else if (kind === "//@end") {
      state = "none";
      add("marker", no);
    } else if (state !== "none") {
      add(state, no);
    }
  });
  return ranges;
}

export type WrapResult =
  | { ok: true; text: string; /** 1-based line of the inserted `// TODO` line (to select it in the editor). */ todoLine: number }
  | { ok: false; error: MarkerError };

/**
 * Wraps the lines `startLine`..`endLine` (1-based, inclusive) as a solution:
 * `//@solution`, the lines, `//@starter`, `// TODO`, `//@end`. Markers and TODO get the indentation of the
 * first non-blank selected line. Fails if the range is invalid or touches an existing block.
 */
export function wrapAsSolution(text: string, startLine: number, endLine: number): WrapResult {
  const lines = linesWithEol(text);
  if (!Number.isInteger(startLine) || !Number.isInteger(endLine) || startLine < 1 || endLine < startLine || endLine > lines.length) {
    return { ok: false, error: { line: startLine, key: "source.rangeInvalid" } };
  }

  // Lines covered by existing blocks (from //@solution to //@end, or to the end of the text if unclosed).
  let open = false;
  let overlap = 0;
  for (let i = 0; i < lines.length && overlap === 0; i++) {
    const kind = classify(lines[i]!);
    if (kind === "//@solution") open = true;
    const inBlock = open;
    if (kind === "//@end") open = false;
    if (inBlock && i + 1 >= startLine && i + 1 <= endLine) overlap = i + 1;
  }
  if (overlap > 0) return { ok: false, error: { line: overlap, key: "source.overlapsBlock" } };

  const eol = /\r\n$/.test(lines.find((l) => l.endsWith("\n")) ?? "") ? "\r\n" : "\n";
  const selected = lines.slice(startLine - 1, endLine);
  const first = selected.find((l) => stripEol(l).trim() !== "");
  const indent = first === undefined ? "" : /^[ \t]*/.exec(first)![0];
  const lastHasEol = selected[selected.length - 1]!.endsWith("\n");
  const body = selected.map((l, i) => (i === selected.length - 1 && !lastHasEol ? l + eol : l));

  const wrapped = [
    indent + "//@solution" + eol,
    ...body,
    indent + "//@starter" + eol,
    indent + "// TODO" + eol,
    indent + "//@end" + (lastHasEol ? eol : ""),
  ];
  const result = [...lines.slice(0, startLine - 1), ...wrapped, ...lines.slice(endLine)].join("");
  return { ok: true, text: result, todoLine: startLine + selected.length + 2 };
}

/** Longest id the backend accepts. */
export const MAX_EXERCISE_ID_LENGTH = 100;

/**
 * Kurzname (exercise id) from a title: lower case, ä→ae ö→oe ü→ue ß→ss, every other run of characters outside
 * a-z0-9 becomes one "-", trimmed of "-", cut to MAX_EXERCISE_ID_LENGTH. An empty result means "no usable id".
 */
export function slugFromTitle(title: string): string {
  const slug = title
    .replace(/ẞ/g, "ss")
    .replace(/Ä/g, "ae")
    .replace(/Ö/g, "oe")
    .replace(/Ü/g, "ue")
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.slice(0, MAX_EXERCISE_ID_LENGTH).replace(/-+$/, "");
}
