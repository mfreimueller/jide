import { describe, expect, it } from "vitest";
import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
import { classMenu, constructorSignature, mergeOutline, methodSignature, uncompiledFiles } from "./class-state";

const files = [
  { path: "A.java", content: "class A {}" },
  { path: "B.java", content: "class B {}" }
];

describe("uncompiledFiles", () => {
  it("shows nothing before the first compile has finished", () => {
    expect(uncompiledFiles(files, undefined, false).size).toBe(0);
  });

  it("marks every file while no compile has succeeded", () => {
    expect([...uncompiledFiles(files, undefined, true)]).toEqual(["A.java", "B.java"]);
  });

  it("marks only the files that differ from the last successful compile", () => {
    const compiled = new Map([
      ["A.java", "class A {}"],
      ["B.java", "class B { }"]
    ]);
    expect([...uncompiledFiles(files, compiled, true)]).toEqual(["B.java"]);
  });

  it("is normal again after a successful compile of the same contents", () => {
    const compiled = new Map(files.map((f) => [f.path, f.content]));
    expect(uncompiledFiles(files, compiled, true).size).toBe(0);
  });

  it("counts a file the compile did not know as changed", () => {
    expect([...uncompiledFiles(files, new Map([["A.java", "class A {}"]]), true)]).toEqual(["B.java"]);
  });
});

function cls(name: string): OutlineClass {
  return { name, kind: "class", nested: false, outer: null, file: `${name}.java`, line: 1, extends: null, implements: [], uses: [], constructors: [], methods: [] };
}

describe("mergeOutline", () => {
  const old = [cls("Old")];
  it("takes a complete outline", () => {
    expect(mergeOutline(old, { complete: true, classes: [cls("New")] })[0]!.name).toBe("New");
  });
  it("keeps the last complete outline when the code has syntax errors", () => {
    expect(mergeOutline(old, { complete: false, classes: [cls("Partial")] })).toBe(old);
  });
  it("shows a partial outline when there is none yet", () => {
    expect(mergeOutline(undefined, { complete: false, classes: [cls("Partial")] })[0]!.name).toBe("Partial");
  });
});

const member = (name: string, returnType: string | null, params: [string, string][], isStatic = false): OutlineMember => ({
  name,
  returnType,
  params: params.map(([type, n]) => ({ type, name: n })),
  static: isStatic,
  line: 3
});

describe("signatures and menu", () => {
  it("formats constructors and methods", () => {
    expect(constructorSignature("Konto", member("Konto", null, [["String", "inhaber"], ["double", "stand"]]))).toBe("new Konto(String inhaber, double stand)");
    expect(methodSignature(member("getAnzahlKonten", "int", [], true))).toBe("int getAnzahlKonten()");
    expect(methodSignature(member("lauf", null, []))).toBe("void lauf()");
  });

  it("lists constructors and only the static methods", () => {
    const c = {
      ...cls("Konto"),
      constructors: [member("Konto", null, [["String", "inhaber"]])],
      methods: [member("getStand", "double", []), member("getAnzahlKonten", "int", [], true)]
    };
    const m = classMenu(c);
    expect(m.constructors.map((e) => e.label)).toEqual(["new Konto(String inhaber)"]);
    expect(m.statics.map((e) => e.label)).toEqual(["int getAnzahlKonten()"]);
  });

  it("offers no constructors for abstract classes, interfaces and enums", () => {
    for (const kind of ["abstract", "interface", "enum"] as const) {
      const c = { ...cls("X"), kind, constructors: [member("X", null, [])] };
      expect(classMenu(c).constructors).toEqual([]);
    }
  });
});
