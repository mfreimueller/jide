import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanBreakpointLines } from "../shared-types/debug";
import { BreakpointStore, cleanBreakpointMap } from "./breakpoint-store";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "jide-bp-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("cleanBreakpointLines", () => {
  it("keeps positive integers, sorted and unique", () => {
    expect(cleanBreakpointLines([13, 7, 7, 0, -1, 1.5, "3", null, 2])).toEqual([2, 7, 13]);
    expect(cleanBreakpointLines("x")).toEqual([]);
  });
  it("caps the number of lines", () => {
    expect(cleanBreakpointLines(Array.from({ length: 500 }, (_, i) => i + 1))).toHaveLength(200);
  });
});

describe("cleanBreakpointMap", () => {
  it("drops empty and malformed entries", () => {
    expect(cleanBreakpointMap({ "A.java": [3, 1], "B.java": [], "": [1], "C.java": "no" })).toEqual({ "A.java": [1, 3] });
    expect(cleanBreakpointMap(null)).toEqual({});
  });
});

describe("BreakpointStore", () => {
  it("starts empty and remembers breakpoints across instances", () => {
    const file = path.join(dir, "b.json");
    const s = new BreakpointStore(file, () => "a");
    expect(s.get("summe")).toEqual({});
    expect(s.setFile("summe", "Summe.java", [13, 7])).toEqual({ "Summe.java": [7, 13] });
    expect(new BreakpointStore(file, () => "a").get("summe")).toEqual({ "Summe.java": [7, 13] });
  });

  it("keeps accounts, exercises and files apart", () => {
    let acc = "a";
    const s = new BreakpointStore(path.join(dir, "b.json"), () => acc);
    s.setFile("bank", "Konto.java", [1]);
    s.setFile("bank", "Main.java", [2]);
    s.setFile("zoo", "Tier.java", [3]);
    expect(s.get("bank")).toEqual({ "Konto.java": [1], "Main.java": [2] });
    expect(s.get("zoo")).toEqual({ "Tier.java": [3] });
    acc = "b";
    expect(s.get("bank")).toEqual({});
  });

  it("replaces the lines of a file and forgets files and exercises that have none left", () => {
    const file = path.join(dir, "b.json");
    const s = new BreakpointStore(file, () => "a");
    s.setFile("bank", "Konto.java", [1, 2]);
    s.setFile("bank", "Konto.java", [5]);
    expect(s.get("bank")).toEqual({ "Konto.java": [5] });
    expect(s.setFile("bank", "Konto.java", [])).toEqual({});
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ a: {} });
  });

  it("refuses a bad exercise id or file", () => {
    const s = new BreakpointStore(null, () => "a");
    expect(s.setFile(5, "A.java", [1])).toBeUndefined();
    expect(s.setFile("x", "", [1])).toBeUndefined();
    expect(s.setFile("x", 7, [1])).toBeUndefined();
    expect(s.get(undefined)).toEqual({});
  });

  it("get returns a copy", () => {
    const s = new BreakpointStore(null, () => "a");
    s.setFile("x", "A.java", [1]);
    s.get("x")["A.java"]!.push(99);
    expect(s.get("x")).toEqual({ "A.java": [1] });
  });

  it("without a file nothing is written (exam mode) but breakpoints are kept in memory", () => {
    const s = new BreakpointStore(null, () => "exam");
    s.setFile("x", "A.java", [4]);
    expect(s.get("x")).toEqual({ "A.java": [4] });
  });

  it("survives a broken file", () => {
    const file = path.join(dir, "b.json");
    writeFileSync(file, "{ not json");
    const s = new BreakpointStore(file, () => "a");
    expect(s.get("x")).toEqual({});
    expect(s.setFile("x", "A.java", [1])).toEqual({ "A.java": [1] });
  });
});
