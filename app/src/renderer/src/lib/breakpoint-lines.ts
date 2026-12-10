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

/** What the gutter shows for a line: a set breakpoint (dot or ring) or nothing. */
export type GutterMark = "dot" | "ring" | undefined;

export function gutterMark(lines: readonly number[], ring: readonly number[], line: number): GutterMark {
  if (!lines.includes(line)) return undefined;
  return ring.includes(line) ? "ring" : "dot";
}

/**
 * The tooltip of the glyph margin on a line: "Haltepunkt setzen" on a free line, "Gilt ab dem nächsten Ausführen" on a ring,
 * none on a set breakpoint (the design defines no text for it).
 */
export function gutterTip(mark: GutterMark): "set" | "later" | undefined {
  if (mark === undefined) return "set";
  return mark === "ring" ? "later" : undefined;
}
