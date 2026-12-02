import { describe, expect, it } from "vitest";
import type { BenchObject } from "../../../shared-types/bench";
import { parseArg } from "./bench-args";

const bench: BenchObject[] = [
  { name: "konto1", ref: 4, className: "Konto" },
  { name: "bank1", ref: 7, className: "Bank" }
];
const ok = (text: string, type: string) => {
  const r = parseArg(text, type, bench);
  if (!r.ok) throw new Error(`${text} as ${type}: ${r.error}`);
  return r.arg;
};
const fail = (text: string, type: string) => {
  const r = parseArg(text, type, bench);
  if (r.ok) throw new Error(`${text} as ${type} should fail`);
  return r.error;
};

describe("integers", () => {
  it("parses int and long with an optional sign", () => {
    expect(ok("42", "int")).toEqual({ kind: "int", value: 42 });
    expect(ok(" -7 ", "int")).toEqual({ kind: "int", value: -7 });
    expect(ok("+5", "long")).toEqual({ kind: "long", value: 5 });
    expect(ok("12", "Integer")).toEqual({ kind: "int", value: 12 });
  });
  it("checks the range", () => {
    expect(ok("2147483647", "int")).toEqual({ kind: "int", value: 2147483647 });
    expect(fail("2147483648", "int")).toContain("passt nicht in int");
    expect(ok("2147483648", "long")).toEqual({ kind: "long", value: 2147483648 });
    expect(fail("9223372036854775808", "long")).toContain("passt nicht in long");
    expect(fail("200", "byte")).toContain("byte");
  });
  it("rejects decimals and text", () => {
    expect(fail("1,5", "int")).toBe("Ganze Zahl erwartet, z. B. 42.");
    expect(fail("abc", "int")).toBe("Ganze Zahl erwartet, z. B. 42.");
  });
});

describe("decimals", () => {
  it("accepts comma and dot", () => {
    expect(ok("100,5", "double")).toEqual({ kind: "double", value: 100.5 });
    expect(ok("100.5", "double")).toEqual({ kind: "double", value: 100.5 });
    expect(ok("150,0", "double")).toEqual({ kind: "double", value: 150 });
    expect(ok("-0,25", "float")).toEqual({ kind: "float", value: -0.25 });
    expect(ok("3", "double")).toEqual({ kind: "double", value: 3 });
    expect(ok(",5", "double")).toEqual({ kind: "double", value: 0.5 });
    expect(ok("1e3", "Double")).toEqual({ kind: "double", value: 1000 });
  });
  it("rejects text and too big floats", () => {
    expect(fail("zehn", "double")).toBe("Zahl erwartet, z. B. 100,5 oder 100.5.");
    expect(fail("1,2,3", "double")).toContain("Zahl erwartet");
    expect(fail("1e40", "float")).toContain("zu groß für float");
  });
});

describe("boolean, char", () => {
  it("parses true and false", () => {
    expect(ok("true", "boolean")).toEqual({ kind: "boolean", value: true });
    expect(ok("false", "Boolean")).toEqual({ kind: "boolean", value: false });
    expect(fail("True", "boolean")).toContain("true oder false");
    expect(fail("1", "boolean")).toContain("true oder false");
  });
  it("parses chars with escapes", () => {
    expect(ok("'a'", "char")).toEqual({ kind: "char", value: "a" });
    expect(ok("'\\n'", "char")).toEqual({ kind: "char", value: "\n" });
    expect(ok("'\\''", "char")).toEqual({ kind: "char", value: "'" });
    expect(ok("'\\\\'", "char")).toEqual({ kind: "char", value: "\\" });
    expect(ok("'\\u0041'", "char")).toEqual({ kind: "char", value: "A" });
    expect(ok("'ä'", "Character")).toEqual({ kind: "char", value: "ä" });
  });
  it("explains char errors", () => {
    expect(fail("a", "char")).toBe("Ein Zeichen muss in Apostrophen stehen, z. B. 'a'.");
    expect(fail('"a"', "char")).toContain("Apostrophen");
    expect(fail("'ab'", "char")).toContain("genau ein Zeichen");
    expect(fail("''", "char")).toContain("fehlt ein Zeichen");
    expect(fail("'\\q'", "char")).toContain("Unbekannte Schreibweise");
  });
});

describe("String", () => {
  it("parses quoted text with escapes", () => {
    expect(ok('"Ben"', "String")).toEqual({ kind: "string", value: "Ben" });
    expect(ok('""', "String")).toEqual({ kind: "string", value: "" });
    expect(ok('"a\\"b\\\\c\\nd\\te"', "String")).toEqual({ kind: "string", value: 'a"b\\c\nd\te' });
    expect(ok('"Komma, Punkt."', "String")).toEqual({ kind: "string", value: "Komma, Punkt." });
  });
  it("asks for quotes and shows the student's text in the example", () => {
    expect(fail("Ben", "String")).toBe('Text muss in Anführungszeichen stehen, z. B. "Ben".');
    expect(fail("Anna Maier", "String")).toBe('Text muss in Anführungszeichen stehen, z. B. "Anna Maier".');
  });
  it("detects broken literals", () => {
    expect(fail('"Ben', "String")).toBe("Am Ende fehlt ein Anführungszeichen.");
    expect(fail('"a"b"', "String")).toContain("Anführungszeichen im Text");
    expect(fail('"a\\q"', "String")).toContain("Unbekannte Schreibweise \\q");
    expect(fail('"abc\\', "String")).toContain("Unbekannte Schreibweise");
  });
});

describe("null and objects", () => {
  it("null for reference types", () => {
    expect(ok("null", "String")).toEqual({ kind: "null" });
    expect(ok("null", "Konto")).toEqual({ kind: "null" });
    expect(ok("null", "Integer")).toEqual({ kind: "null" });
  });
  it("null for primitives is refused", () => {
    expect(fail("null", "int")).toContain("einfacher Datentyp");
    expect(fail("null", "boolean")).toContain("einfacher Datentyp");
  });
  it("bench names for reference parameters", () => {
    expect(ok("konto1", "Konto")).toEqual({ kind: "ref", value: 4 });
    expect(ok("bank1", "ArrayList<Konto>")).toEqual({ kind: "ref", value: 7 });
    expect(fail("konto9", "Konto")).toBe("Auf der Objektbank gibt es kein Objekt „konto9“.");
    expect(fail('"x"', "Konto")).toContain("z. B. konto1");
    expect(fail("42", "Konto")).toContain("Objekts von der Objektbank");
  });
  it("Object accepts literals and bench objects", () => {
    expect(ok("konto1", "Object")).toEqual({ kind: "ref", value: 4 });
    expect(ok('"x"', "Object")).toEqual({ kind: "string", value: "x" });
    expect(ok("5", "Object")).toEqual({ kind: "int", value: 5 });
    expect(ok("5000000000", "Object")).toEqual({ kind: "long", value: 5000000000 });
    expect(ok("2,5", "Object")).toEqual({ kind: "double", value: 2.5 });
    expect(ok("true", "Object")).toEqual({ kind: "boolean", value: true });
    expect(ok("'c'", "Object")).toEqual({ kind: "char", value: "c" });
    expect(ok("null", "Object")).toEqual({ kind: "null" });
    expect(fail("nix", "Object")).toContain("kein Objekt");
  });
  it("an empty field asks for a value; arrays are not supported", () => {
    expect(fail("  ", "int")).toBe("Bitte gib einen Wert ein.");
    expect(fail("", "String")).toBe("Bitte gib einen Wert ein.");
    expect(fail("1", "int[]")).toContain("noch nichts eingeben");
    expect(fail("1", "String...")).toContain("noch nichts eingeben");
  });
});
