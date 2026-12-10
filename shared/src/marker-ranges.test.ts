import { describe, expect, it } from "vitest";
import { markerLineRanges, splitMarkers } from "./exercise-source";

describe("markerLineRanges", () => {
  it("is empty without markers", () => {
    expect(markerLineRanges("class A {\n}\n")).toEqual([]);
    expect(markerLineRanges("")).toEqual([]);
  });

  it("lists marker lines, solution-only and starter-only runs", () => {
    const text = ["class A {", "  void f() {", "    //@solution", "    int a = 1;", "    int b = 2;", "    //@starter", "    // TODO", "    //@end", "  }", "}", ""].join("\n");
    expect(markerLineRanges(text)).toEqual([
      { kind: "marker", startLine: 3, endLine: 3 },
      { kind: "solution", startLine: 4, endLine: 5 },
      { kind: "marker", startLine: 6, endLine: 6 },
      { kind: "starter", startLine: 7, endLine: 7 },
      { kind: "marker", startLine: 8, endLine: 8 },
    ]);
  });

  it("handles a block without starter part, CRLF and several blocks", () => {
    const text = "//@solution\r\nx\r\n//@end\r\nplain\r\n//@solution\r\ny\r\n//@end";
    expect(markerLineRanges(text).map((r) => `${r.kind}:${r.startLine}-${r.endLine}`)).toEqual([
      "marker:1-1",
      "solution:2-2",
      "marker:3-3",
      "marker:5-5",
      "solution:6-6",
      "marker:7-7",
    ]);
  });

  it("is tolerant of errors: unclosed block runs to the end, stray marker is a marker line", () => {
    expect(markerLineRanges("a\n//@solution\nb\nc\n")).toEqual([
      { kind: "marker", startLine: 2, endLine: 2 },
      { kind: "solution", startLine: 3, endLine: 4 },
    ]);
    expect(markerLineRanges("a\n//@end\nb\n")).toEqual([{ kind: "marker", startLine: 2, endLine: 2 }]);
  });

  it("agrees with splitMarkers: dropping marker and solution-only lines leaves the starter", () => {
    const text = "a\n//@solution\nb\n//@starter\nc\n//@end\nd\n";
    const ranges = markerLineRanges(text);
    const kept = text
      .split("\n")
      .filter((_, i) => !ranges.some((r) => i + 1 >= r.startLine && i + 1 <= r.endLine && r.kind !== "starter"));
    expect(kept.join("\n")).toBe(splitMarkers(text).starter);
  });
});
