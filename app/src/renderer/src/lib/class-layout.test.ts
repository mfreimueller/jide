import { describe, expect, it } from "vitest";
import type { OutlineClass } from "../../../shared-types/outline";
import { arrows, BOX_H, BOX_W, diagramSize, layers, layoutClasses } from "./class-layout";

function cls(name: string, extra: Partial<OutlineClass> = {}): OutlineClass {
  return {
    name,
    kind: "class",
    nested: false,
    outer: null,
    file: `${name}.java`,
    line: 1,
    extends: null,
    implements: [],
    uses: [],
    constructors: [],
    methods: [],
    ...extra
  };
}

const bank = [
  cls("Bank", { uses: ["Konto"] }),
  cls("Konto"),
  cls("Girokonto", { extends: "Konto" }),
  cls("Sparkonto", { extends: "Konto" })
];

function overlap(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
  return Math.abs(a.x - b.x) < BOX_W && Math.abs(a.y - b.y) < BOX_H;
}

describe("layers", () => {
  it("puts superclasses above subclasses", () => {
    const l = layers(bank);
    expect(l.get("Konto")).toBe(0);
    expect(l.get("Bank")).toBe(0);
    expect(l.get("Girokonto")).toBe(1);
    expect(l.get("Sparkonto")).toBe(1);
  });

  it("counts interfaces as parents and ignores classes outside the project", () => {
    const l = layers([cls("A", { implements: ["I"], extends: "Object" }), cls("I", { kind: "interface" }), cls("B", { extends: "A" })]);
    expect([l.get("I"), l.get("A"), l.get("B")]).toEqual([0, 1, 2]);
  });

  it("survives an inheritance cycle", () => {
    const l = layers([cls("A", { extends: "B" }), cls("B", { extends: "A" })]);
    expect(l.size).toBe(2);
  });
});

describe("layoutClasses", () => {
  it("places subclasses in a lower row than their superclass", () => {
    const pos = layoutClasses(bank);
    expect(pos["Girokonto"]!.y).toBeGreaterThan(pos["Konto"]!.y + BOX_H);
    expect(pos["Sparkonto"]!.y).toBe(pos["Girokonto"]!.y);
    expect(pos["Bank"]!.y).toBe(pos["Konto"]!.y);
  });

  it("never overlaps boxes, also with many classes in one row", () => {
    const many = Array.from({ length: 12 }, (_, i) => cls(`K${i}`, i > 0 ? { extends: "K0" } : {}));
    const pos = layoutClasses(many);
    const all = Object.values(pos);
    expect(all).toHaveLength(12);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
  });

  it("is deterministic", () => {
    expect(layoutClasses(bank)).toEqual(layoutClasses(bank));
  });

  it("keeps fixed positions and gives new classes a free spot", () => {
    const first = layoutClasses(bank);
    const more = [...bank, cls("Festgeld", { extends: "Konto" })];
    const next = layoutClasses(more, first);
    for (const c of bank) expect(next[c.name]).toEqual(first[c.name]);
    const all = Object.values(next);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(overlap(all[i]!, all[j]!)).toBe(false);
  });

  it("does not put a new class onto a box the student dragged there", () => {
    const stored = { Konto: { x: 40, y: 40 }, Girokonto: { x: 40, y: 40 + BOX_H + 72 } };
    const pos = layoutClasses([cls("Konto"), cls("Girokonto", { extends: "Konto" }), cls("Sparkonto", { extends: "Konto" })], stored);
    expect(pos["Konto"]).toEqual(stored.Konto);
    expect(overlap(pos["Sparkonto"]!, pos["Girokonto"]!)).toBe(false);
  });

  it("leaves deleted classes out", () => {
    const first = layoutClasses(bank);
    const next = layoutClasses(bank.slice(0, 2), first);
    expect(Object.keys(next).sort()).toEqual(["Bank", "Konto"]);
  });
});

describe("diagramSize", () => {
  it("covers all boxes and at least the minimum", () => {
    const s = diagramSize({ A: { x: 500, y: 300 } }, 100, 100);
    expect(s.width).toBeGreaterThanOrEqual(500 + BOX_W);
    expect(s.height).toBeGreaterThanOrEqual(300 + BOX_H);
    expect(diagramSize({}, 800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("arrows", () => {
  it("draws extends and implements as the same kind, uses as another", () => {
    const cs = [
      cls("A", { uses: ["B"] }),
      cls("B", { extends: "C", implements: ["I"] }),
      cls("C"),
      cls("I", { kind: "interface" })
    ];
    const list = arrows(cs, layoutClasses(cs));
    expect(list.filter((a) => a.kind === "extends").map((a) => `${a.from}>${a.to}`).sort()).toEqual(["B>C", "B>I"]);
    expect(list.filter((a) => a.kind === "uses").map((a) => `${a.from}>${a.to}`)).toEqual(["A>B"]);
  });

  it("skips a uses arrow where there is inheritance, unknown classes and self references", () => {
    const cs = [cls("A", { extends: "B", uses: ["B", "String", "A"] }), cls("B")];
    const list = arrows(cs, layoutClasses(cs));
    expect(list.map((a) => a.key)).toEqual(["extends:A>B"]);
  });

  it("starts and ends at the box edges", () => {
    const cs = [cls("A", { uses: ["B"] }), cls("B")];
    const pos = { A: { x: 0, y: 0 }, B: { x: 400, y: 0 } };
    const [a] = arrows(cs, pos);
    expect(a!.x1).toBeCloseTo(BOX_W);
    expect(a!.x2).toBeCloseTo(400);
    expect(a!.y1).toBeCloseTo(BOX_H / 2);
  });

  it("separates arrows in opposite directions", () => {
    const cs = [cls("A", { uses: ["B"] }), cls("B", { uses: ["A"] })];
    const [ab, ba] = arrows(cs, { A: { x: 0, y: 0 }, B: { x: 400, y: 0 } });
    expect(ab!.y1).not.toBeCloseTo(ba!.y1);
  });
});
