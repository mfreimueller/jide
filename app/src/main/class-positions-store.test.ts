import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanPositions, prunePositions } from "../shared-types/class-positions";
import { ClassPositionStore } from "./class-positions-store";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "jide-pos-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("ClassPositionStore", () => {
  it("starts empty and remembers positions across instances", () => {
    const file = path.join(dir, "p.json");
    const s = new ClassPositionStore(file, () => "a");
    expect(s.get("bank")).toEqual({});
    s.set("bank", { Konto: { x: 10, y: 20 } });
    expect(new ClassPositionStore(file, () => "a").get("bank")).toEqual({ Konto: { x: 10, y: 20 } });
  });

  it("keeps accounts and exercises apart", () => {
    const file = path.join(dir, "p.json");
    let acc = "a";
    const s = new ClassPositionStore(file, () => acc);
    s.set("bank", { Konto: { x: 1, y: 2 } });
    s.set("zoo", { Tier: { x: 3, y: 4 } });
    acc = "b";
    expect(s.get("bank")).toEqual({});
    acc = "a";
    expect(s.get("zoo")).toEqual({ Tier: { x: 3, y: 4 } });
    expect(s.get("bank")).toEqual({ Konto: { x: 1, y: 2 } });
  });

  it("replaces the positions and forgets an exercise when none are left", () => {
    const file = path.join(dir, "p.json");
    const s = new ClassPositionStore(file, () => "a");
    s.set("bank", { A: { x: 1, y: 1 }, B: { x: 2, y: 2 } });
    s.set("bank", { B: { x: 5, y: 5 } });
    expect(s.get("bank")).toEqual({ B: { x: 5, y: 5 } });
    s.set("bank", {});
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ a: {} });
  });

  it("refuses a bad id, drops bad entries and survives a broken file", () => {
    const file = path.join(dir, "p.json");
    const s = new ClassPositionStore(file, () => "a");
    expect(s.set("", {})).toBeUndefined();
    expect(s.set("bank", { A: { x: "1", y: 2 }, B: { x: 1, y: Infinity }, C: { x: 1.4, y: 2.6 } })).toEqual({ C: { x: 1, y: 3 } });
    writeFileSync(file, "{ not json", "utf8");
    expect(new ClassPositionStore(file, () => "a").get("bank")).toEqual({});
  });
});

describe("positions helpers", () => {
  it("cleanPositions ignores non-objects", () => {
    expect(cleanPositions(null)).toEqual({});
    expect(cleanPositions("x")).toEqual({});
  });
  it("prunePositions drops classes that are gone", () => {
    expect(prunePositions({ A: { x: 1, y: 1 }, B: { x: 2, y: 2 } }, ["B"])).toEqual({ B: { x: 2, y: 2 } });
  });
});
