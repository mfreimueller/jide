import { describe, expect, it } from "vitest";
import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
import { benchDisabledReason, callTitle, MSG_BENCH_BUSY, MSG_PROGRAM_RUNNING, objectMenu } from "./bench-menu";

const m = (name: string, returnType: string | null, params: [string, string][] = [], isStatic = false): OutlineMember => ({
  name,
  returnType,
  params: params.map(([type, n]) => ({ type, name: n })),
  static: isStatic,
  line: 1
});
const cls = (name: string, ext: string | null, methods: OutlineMember[]): OutlineClass => ({
  name,
  kind: "class",
  nested: false,
  outer: null,
  file: `${name}.java`,
  line: 1,
  extends: ext,
  implements: [],
  uses: [],
  constructors: [],
  methods
});

const konto = cls("Konto", null, [m("einzahlen", "void", [["double", "betrag"]]), m("getStand", "double"), m("getAnzahl", "int", [], true)]);
const giro = cls("Girokonto", "Konto", [m("getStand", "double"), m("limit", "double")]);
const spar = cls("Sparkonto", "Konto", [m("toString", "String")]);

describe("objectMenu", () => {
  it("lists own instance methods, no statics", () => {
    const menu = objectMenu("Konto", [konto, giro]);
    expect(menu.own.map((e) => e.label)).toEqual(["void einzahlen(double betrag)", "double getStand()"]);
  });
  it("groups inherited methods per superclass; overridden ones only once", () => {
    const menu = objectMenu("Girokonto", [konto, giro, spar]);
    expect(menu.own.map((e) => e.member.name)).toEqual(["getStand", "limit"]);
    expect(menu.inherited.map((g) => g.from)).toEqual(["Konto", "Object"]);
    expect(menu.inherited[0]!.entries.map((e) => e.member.name)).toEqual(["einzahlen"]);
  });
  it("Object offers equals, hashCode and toString", () => {
    const menu = objectMenu("Konto", [konto]);
    const object = menu.inherited.find((g) => g.from === "Object")!;
    expect(object.entries.map((e) => e.label)).toEqual(["boolean equals(Object obj)", "int hashCode()", "String toString()"]);
  });
  it("an overriding toString is listed in the class, not again under Object", () => {
    const menu = objectMenu("Sparkonto", [konto, spar]);
    expect(menu.own.map((e) => e.label)).toEqual(["String toString()"]);
    expect(menu.inherited.find((g) => g.from === "Object")!.entries.map((e) => e.member.name)).toEqual(["equals", "hashCode"]);
  });
  it("a superclass without methods gets no group; cycles and unknown classes do not hang", () => {
    const empty = cls("A", "B", []);
    const b = cls("B", "A", [m("x", "void")]);
    expect(objectMenu("A", [empty, b]).inherited.map((g) => g.from)).toEqual(["B", "Object"]);
    expect(objectMenu("Unbekannt", []).own).toEqual([]);
  });
});

describe("callTitle", () => {
  it("shows the target and an ellipsis", () => {
    expect(callTitle("konto1", "einzahlen")).toBe("konto1.einzahlen(…)");
    expect(callTitle("Konto", "getAnzahlKonten")).toBe("Konto.getAnzahlKonten(…)");
  });
});

describe("benchDisabledReason", () => {
  it("a running program wins over a busy bench", () => {
    expect(benchDisabledReason(true, true)).toBe(MSG_PROGRAM_RUNNING());
    expect(benchDisabledReason(false, true)).toBe(MSG_BENCH_BUSY());
    expect(benchDisabledReason(false, false)).toBeUndefined();
  });
});
