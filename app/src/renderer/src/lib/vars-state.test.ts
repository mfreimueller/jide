import { describe, expect, it } from "vitest";
import type { DebugFrame, DebugVariable } from "../../../shared-types/debug";
import { childPath, frameKey, isChanged, isExpandable, newSnapshot, signature, valueView } from "./vars-state";

const frame = (index: number, method: string, file = "Summe.java"): DebugFrame => ({ index, method, display: `${method}()`, file, line: 1 });
const prim = (name: string, value: string, type = "int"): DebugVariable => ({ name, type, kind: "primitive", value });

describe("frameKey", () => {
  it("counts from the outermost frame, so a step in a loop keeps the key but a step into a method does not shift the caller", () => {
    const inner = [frame(0, "addiere"), frame(1, "main")];
    const after = [frame(0, "main")];
    expect(frameKey(inner, 1)).toBe(frameKey(after, 0));
    expect(frameKey(inner, 0)).not.toBe(frameKey(inner, 1));
  });
  it("is empty for a missing frame", () => {
    expect(frameKey([], 0)).toBe("");
  });
});

describe("childPath", () => {
  it("joins with a slash, roots stay bare", () => {
    expect(childPath("", "this")).toBe("this");
    expect(childPath("buchungen", "[0]")).toBe("buchungen/[0]");
  });
});

describe("isChanged", () => {
  const snap = (sigs: Record<string, string>, expanded: string[] = []) => ({ sigs: new Map(Object.entries(sigs)), expanded: new Set(expanded) });

  it("highlights nothing without an earlier pause of the frame", () => {
    expect(isChanged(undefined, "a", "", signature(prim("a", "3")))).toBe(false);
  });
  it("highlights a different value, not an equal one", () => {
    const prev = snap({ a: signature(prim("a", "3")), b: signature(prim("b", "4")) });
    expect(isChanged(prev, "a", "", signature(prim("a", "5")))).toBe(true);
    expect(isChanged(prev, "b", "", signature(prim("b", "4")))).toBe(false);
  });
  it("highlights a top-level variable the earlier pause did not have (just assigned)", () => {
    expect(isChanged(snap({ a: "x" }), "summe", "", signature(prim("summe", "7")))).toBe(true);
  });
  it("highlights a new field only inside an object that was open before", () => {
    const sig = signature(prim("x", "1"));
    expect(isChanged(snap({ p: "o" }, ["p"]), "p/x", "p", sig)).toBe(true);
    expect(isChanged(snap({ p: "o" }), "p/x", "p", sig)).toBe(false);
  });
  it("sees null becoming an object and a string getting longer", () => {
    const nul: DebugVariable = { name: "p", type: "Konto", kind: "null" };
    const obj: DebugVariable = { name: "p", type: "Konto", kind: "object", ref: 7 };
    expect(isChanged(snap({ p: signature(nul) }), "p", "", signature(obj))).toBe(true);
    const s1: DebugVariable = { name: "s", type: "String", kind: "string", value: '"ab"' };
    const s2: DebugVariable = { name: "s", type: "String", kind: "string", value: '"abc"' };
    expect(isChanged(snap({ s: signature(s1) }), "s", "", signature(s2))).toBe(true);
  });
  it("ignores the ref of an object: it differs at every pause", () => {
    const a: DebugVariable = { name: "k", type: "Konto", kind: "object", ref: 1 };
    const b: DebugVariable = { name: "k", type: "Konto", kind: "object", ref: 99 };
    expect(signature(a)).toBe(signature(b));
  });
  it("starts from an empty snapshot", () => {
    expect(newSnapshot().sigs.size).toBe(0);
  });
});

describe("valueView", () => {
  it("shows primitives, null, objects and arrays", () => {
    expect(valueView(prim("a", "3"))).toEqual({ kind: "primitive", text: "3" });
    expect(valueView({ name: "p", type: "Konto", kind: "null" })).toEqual({ kind: "null", text: "null" });
    expect(valueView({ name: "k", type: "Konto", kind: "object", ref: 1 }).kind).toBe("object");
    expect(valueView({ name: "z", type: "int[3]", kind: "array", ref: 2, length: 3 }).kind).toBe("array");
  });
  it("shows a whole string as is", () => {
    expect(valueView({ name: "s", type: "String", kind: "string", value: '"Anna"' })).toEqual({ kind: "string", text: '"Anna"' });
  });
  it("drops the agent's closing …\" of a cut string and reports the original length", () => {
    expect(valueView({ name: "s", type: "String", kind: "string", value: '"abc…"', length: 5000 })).toEqual({ kind: "string", text: '"abc', cutFrom: 5000 });
  });
});

describe("isExpandable", () => {
  it("opens objects and non-empty arrays that have a handle", () => {
    expect(isExpandable({ name: "k", type: "Konto", kind: "object", ref: 1 })).toBe(true);
    expect(isExpandable({ name: "z", type: "int[3]", kind: "array", ref: 2, length: 3 })).toBe(true);
    expect(isExpandable({ name: "z", type: "int[0]", kind: "array", ref: 2, length: 0 })).toBe(false);
    expect(isExpandable(prim("a", "3"))).toBe(false);
    expect(isExpandable({ name: "s", type: "String", kind: "string", value: '"x"' })).toBe(false);
  });
});
