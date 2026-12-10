import { describe, expect, it } from "vitest";
import { gutterMark, gutterTip, ignoredLines, normalizeLines, sameLines, toggleLine } from "./breakpoint-lines";

describe("breakpoint lines", () => {
  it("normalizes: unique, ascending, positive integers", () => {
    expect(normalizeLines([9, 3, 3, 0, -1, 2.5])).toEqual([3, 9]);
  });
  it("toggles a line on and off, keeping the order", () => {
    expect(toggleLine([3, 9], 5)).toEqual([3, 5, 9]);
    expect(toggleLine([3, 5, 9], 5)).toEqual([3, 9]);
    expect(toggleLine([], 1)).toEqual([1]);
  });
  it("compares line lists", () => {
    expect(sameLines([1, 2], [1, 2])).toBe(true);
    expect(sameLines([1, 2], [1, 3])).toBe(false);
    expect(sameLines([1], [1, 2])).toBe(false);
  });
  it("marks dot or ring, nothing on free lines", () => {
    expect(gutterMark([3, 5], [5], 3)).toBe("dot");
    expect(gutterMark([3, 5], [5], 5)).toBe("ring");
    expect(gutterMark([3, 5], [5], 4)).toBeUndefined();
  });
  it("marks an ignored breakpoint grey; pending and verified stay the normal dot", () => {
    expect(gutterMark([3, 5], [], 3, [3])).toBe("ignored");
    expect(gutterMark([3, 5], [], 5, [3])).toBe("dot");
    expect(gutterMark([3], [], 4, [4])).toBeUndefined(); // not a breakpoint (any more): nothing
    const infos = [
      { line: 3, state: "verified" },
      { line: 5, state: "pending" },
      { line: 9, state: "ignored" },
      { line: 7, state: "ignored" }
    ];
    expect(ignoredLines(infos)).toEqual([7, 9]);
  });
  it("has the tooltip of every state", () => {
    expect(gutterTip(undefined)).toBe("set");
    expect(gutterTip("dot")).toBe("remove");
    expect(gutterTip("ring")).toBe("later");
    expect(gutterTip("ignored")).toBe("ignored");
  });
});
