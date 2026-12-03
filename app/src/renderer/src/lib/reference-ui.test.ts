import { describe, expect, it } from "vitest";
import { pickerSections, referenceFrom, referenceInfo, referenceKey, tabAfterClose } from "./reference-ui";

describe("reference-ui", () => {
  it("the key cannot clash with a file path of the open exercise", () => {
    expect(referenceKey("zaunpfosten", "Zaunpfosten.java")).toBe("ref:zaunpfosten/Zaunpfosten.java");
    expect(referenceKey("a", "X.java")).not.toBe(referenceKey("b", "X.java"));
  });

  it("the blue line names the exercise and its status", () => {
    expect(referenceInfo("Zaunpfosten", "abgegeben")).toBe("Nur zum Ansehen – aus „Zaunpfosten“ (abgegeben). Kopieren geht, ändern nicht.");
    expect(referenceInfo("X", "in-arbeit")).toContain("(in Arbeit)");
    expect(referenceInfo("X", "beurteilt")).toContain("(beurteilt)");
    expect(referenceInfo("Mein Test", null)).toBe("Nur zum Ansehen – aus „Mein Test“. Kopieren geht, ändern nicht.");
  });

  it("the second line of a file row", () => {
    expect(referenceFrom("Zaunpfosten")).toBe("aus „Zaunpfosten“");
  });

  it("closing a tab hands over to its left neighbour, or the first one", () => {
    expect(tabAfterClose(["A.java", "ref:x/B.java", "ref:y/C.java"], "ref:y/C.java")).toBe("ref:x/B.java");
    expect(tabAfterClose(["A.java", "ref:x/B.java", "ref:y/C.java"], "ref:x/B.java")).toBe("A.java");
    expect(tabAfterClose(["ref:x/B.java", "A.java"], "ref:x/B.java")).toBe("A.java");
    expect(tabAfterClose(["ref:x/B.java"], "ref:x/B.java")).toBeUndefined();
  });

  it("splits the picker into tasks and Scratch", () => {
    const e = (id: string, scratch: boolean) => ({ id, title: id, status: null, scratch, files: [] });
    const s = pickerSections([e("a", false), e("s", true), e("b", false)]);
    expect(s.tasks.map((x) => x.id)).toEqual(["a", "b"]);
    expect(s.scratch.map((x) => x.id)).toEqual(["s"]);
  });
});
