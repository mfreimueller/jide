import { describe, expect, it } from "vitest";
import { gutterMark, gutterTip, normalizeLines, sameLines, toggleLine } from "./breakpoint-lines";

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
  it("has a tooltip on free lines and rings only", () => {
    expect(gutterTip(undefined)).toBe("set");
    expect(gutterTip("ring")).toBe("later");
    expect(gutterTip("dot")).toBeUndefined();
  });
});
