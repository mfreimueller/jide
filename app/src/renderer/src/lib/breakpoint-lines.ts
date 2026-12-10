/** Pure helpers for the breakpoint lines of one file (1-based line numbers). */

/** Ascending, unique, positive integers. */
export function normalizeLines(lines: readonly number[]): number[] {
  return [...new Set(lines.filter((l) => Number.isInteger(l) && l >= 1))].sort((a, b) => a - b);
}

export function sameLines(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((l, i) => l === b[i]);
}

/** Adds the line, or removes it when it is a breakpoint already (click in the gutter, F9). */
export function toggleLine(lines: readonly number[], line: number): number[] {
  return lines.includes(line) ? lines.filter((l) => l !== line) : normalizeLines([...lines, line]);
}

/**
 * What the gutter shows for a line: a set breakpoint as red dot, hollow ring (set during a plain run) or grey dot
 * (the debugger reported it as `ignored`: hidden harness line or not a file of the exercise), or nothing.
 * Pending and verified breakpoints are the normal dot.
 */
export type GutterMark = "dot" | "ring" | "ignored" | undefined;

export function gutterMark(lines: readonly number[], ring: readonly number[], line: number, ignored: readonly number[] = []): GutterMark {
  if (!lines.includes(line)) return undefined;
  if (ignored.includes(line)) return "ignored";
  return ring.includes(line) ? "ring" : "dot";
}

/** Lines the debugger reported as `ignored` in a `breakpoints` / `breakpoint` event (all other states are the normal dot). */
export function ignoredLines(infos: readonly { line: number; state: string }[]): number[] {
  return normalizeLines(infos.filter((i) => i.state === "ignored").map((i) => i.line));
}

/**
 * The tooltip of the glyph margin on a line: "Haltepunkt setzen" on a free line, "Haltepunkt entfernen" on a set one,
 * "Gilt ab dem nächsten Ausführen" on a ring, "Hier kann das Programm nicht anhalten" on a grey dot.
 */
export function gutterTip(mark: GutterMark): "set" | "remove" | "later" | "ignored" {
  if (mark === undefined) return "set";
  if (mark === "ring") return "later";
  return mark === "ignored" ? "ignored" : "remove";
}
