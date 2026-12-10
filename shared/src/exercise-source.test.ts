import { describe, expect, it } from "vitest";
import { slugFromTitle, splitMarkers, translateMessage, wrapAsSolution } from "./index";

const block = [
  "class A {",
  "  int f() {",
  "    //@solution",
  "    return 1;",
  "    //@starter",
  "    // TODO",
  "    //@end",
  "  }",
  "}",
  "",
].join("\n");

describe("splitMarkers", () => {
  it("returns the text twice when there are no markers", () => {
    const r = splitMarkers("a\nb\n");
    expect(r).toEqual({ starter: "a\nb\n", solution: "a\nb\n", errors: [] });
  });

  it("splits a block with starter part", () => {
    const r = splitMarkers(block);
    expect(r.errors).toEqual([]);
    expect(r.solution).toBe("class A {\n  int f() {\n    return 1;\n  }\n}\n");
    expect(r.starter).toBe("class A {\n  int f() {\n    // TODO\n  }\n}\n");
  });

  it("treats a block without //@starter as solution only", () => {
    const r = splitMarkers("a\n//@solution\nb\n//@end\nc\n");
    expect(r.errors).toEqual([]);
    expect(r.solution).toBe("a\nb\nc\n");
    expect(r.starter).toBe("a\nc\n");
  });

  it("allows several blocks and whitespace around markers", () => {
    const r = splitMarkers("  //@solution  \n1\n\t//@starter\n2\n//@end\nx\n//@solution\n3\n//@end\n");
    expect(r.errors).toEqual([]);
    expect(r.solution).toBe("1\nx\n3\n");
    expect(r.starter).toBe("2\nx\n");
  });

  it("keeps CRLF line endings", () => {
    const r = splitMarkers("a\r\n//@solution\r\nb\r\n//@starter\r\nc\r\n//@end\r\nd\r\n");
    expect(r.errors).toEqual([]);
    expect(r.solution).toBe("a\r\nb\r\nd\r\n");
    expect(r.starter).toBe("a\r\nc\r\nd\r\n");
  });

  it("keeps a missing trailing newline", () => {
    const r = splitMarkers("a\n//@solution\nb\n//@starter\nc\n//@end\nd");
    expect(r.solution).toBe("a\nb\nd");
    expect(r.starter).toBe("a\nc\nd");
  });

  it("reports a marker that is not alone on its line", () => {
    const r = splitMarkers("//@solution\nx = 1; //@end\n//@end\n");
    expect(r.errors).toEqual([{ line: 2, key: "source.markerNotAlone", params: { marker: "//@end" } }]);
    // best effort: the line stays ordinary code
    expect(r.solution).toBe("x = 1; //@end\n");
    expect(r.starter).toBe("");
  });

  it("does not mistake longer words for markers", () => {
    expect(splitMarkers("// @end of file\n//@endpoint\n").errors).toEqual([]);
  });

  it("reports //@starter and //@end without an open //@solution", () => {
    const r = splitMarkers("a\n//@starter\nb\n//@end\n");
    expect(r.errors).toEqual([
      { line: 2, key: "source.noOpenSolution", params: { marker: "//@starter" } },
      { line: 4, key: "source.noOpenSolution", params: { marker: "//@end" } },
    ]);
    expect(r.solution).toBe("a\nb\n");
    expect(r.starter).toBe("a\nb\n");
  });

  it("reports a nested //@solution", () => {
    const r = splitMarkers("//@solution\na\n//@solution\nb\n//@end\nc\n");
    expect(r.errors).toEqual([{ line: 3, key: "source.nested" }]);
    expect(r.solution).toBe("a\nb\nc\n");
  });

  it("reports a second //@starter", () => {
    const r = splitMarkers("//@solution\na\n//@starter\nb\n//@starter\nc\n//@end\n");
    expect(r.errors).toEqual([{ line: 5, key: "source.starterTwice" }]);
    expect(r.starter).toBe("b\nc\n");
  });

  it("reports a block that is not closed, at the line of its //@solution", () => {
    const r = splitMarkers("a\n//@solution\nb\n");
    expect(r.errors).toEqual([{ line: 2, key: "source.unclosed" }]);
    expect(r.solution).toBe("a\nb\n");
    expect(r.starter).toBe("a\n");
  });

  it("has messages in German and English for every error", () => {
    const keys = [
      "source.markerNotAlone",
      "source.noOpenSolution",
      "source.nested",
      "source.starterTwice",
      "source.unclosed",
      "source.rangeInvalid",
      "source.overlapsBlock",
    ] as const;
    for (const k of keys) {
      const de = translateMessage("de", k, { marker: "//@end" });
      const en = translateMessage("en", k, { marker: "//@end" });
      expect(de).not.toBe(en);
      expect(de).not.toContain("{");
      expect(en).not.toContain("{");
    }
    expect(translateMessage("en", "source.noOpenSolution", { marker: "//@end" })).toBe(
      "//@end without a preceding //@solution.",
    );
  });
});

describe("wrapAsSolution", () => {
  it("wraps lines with the indentation of the first non-empty line", () => {
    const r = wrapAsSolution("void f() {\n\n    int a = 1;\n    return a;\n}\n", 2, 4);
    expect(r).toEqual({
      ok: true,
      text: "void f() {\n    //@solution\n\n    int a = 1;\n    return a;\n    //@starter\n    // TODO\n    //@end\n}\n",
      todoLine: 7,
    });
  });

  it("round-trips through splitMarkers", () => {
    const src = "a\n  b\n  c\nd\n";
    const r = wrapAsSolution(src, 2, 3);
    if (!r.ok) throw new Error("expected ok");
    const s = splitMarkers(r.text);
    expect(s.errors).toEqual([]);
    expect(s.solution).toBe(src);
    expect(s.starter).toBe("a\n  // TODO\nd\n");
  });

  it("uses CRLF when the text does", () => {
    const r = wrapAsSolution("a\r\nb\r\n", 1, 1);
    expect(r).toEqual({ ok: true, text: "//@solution\r\na\r\n//@starter\r\n// TODO\r\n//@end\r\nb\r\n", todoLine: 4 });
  });

  it("handles a last line without newline", () => {
    const r = wrapAsSolution("a\nb", 2, 2);
    expect(r).toEqual({ ok: true, text: "a\n//@solution\nb\n//@starter\n// TODO\n//@end", todoLine: 5 });
  });

  it("rejects a selection that overlaps or lies inside an existing block", () => {
    const text = "a\n//@solution\nb\n//@starter\nc\n//@end\nd\n";
    for (const [s, e] of [
      [1, 3],
      [3, 3],
      [5, 7],
      [2, 6],
    ] as const) {
      const r = wrapAsSolution(text, s, e);
      expect(r.ok, `${s}-${e}`).toBe(false);
      if (!r.ok) expect(r.error.key).toBe("source.overlapsBlock");
    }
    expect(wrapAsSolution(text, 7, 7).ok).toBe(true);
    expect(wrapAsSolution(text, 1, 1).ok).toBe(true);
  });

  it("rejects an invalid range", () => {
    for (const [s, e] of [
      [0, 1],
      [2, 1],
      [1, 9],
      [1.5, 2],
    ] as const) {
      const r = wrapAsSolution("a\nb\n", s, e);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.key).toBe("source.rangeInvalid");
    }
  });
});

describe("slugFromTitle", () => {
  it.each([
    ["Summe zweier Zahlen", "summe-zweier-zahlen"],
    ["Größter gemeinsamer Teiler", "groesster-gemeinsamer-teiler"],
    ["Übung: Äpfel & Öl, Straße", "uebung-aepfel-oel-strasse"],
    ["ÄÖÜ ẞ", "aeoeue-ss"],
    ["  --Hallo,   Welt!!  ", "hallo-welt"],
    ["Aufgabe 1.2 (Schleifen)", "aufgabe-1-2-schleifen"],
    ["???", ""],
    ["", ""],
  ])("%j -> %j", (title, slug) => {
    expect(slugFromTitle(title)).toBe(slug);
  });

  it("cuts to 100 characters without a trailing hyphen", () => {
    const slug = slugFromTitle("ab ".repeat(60));
    expect(slug.length).toBeLessThanOrEqual(100);
    expect(slug.endsWith("-")).toBe(false);
    expect(slug).toMatch(/^[a-z0-9-]+$/);
  });
});
