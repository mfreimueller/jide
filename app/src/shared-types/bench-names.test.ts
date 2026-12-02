import { describe, expect, it } from "vitest";
import { defaultObjectName, objectNameError } from "./bench-names";

describe("objectNameError", () => {
  it("accepts Java identifiers", () => {
    for (const n of ["konto1", "k", "_x", "$y", "Größe", "meinKonto_2"]) expect(objectNameError(n, [])).toBeUndefined();
  });

  it("rejects empty names, spaces, digits at the start, symbols", () => {
    expect(objectNameError("", [])).toBe("Bitte gib dem Objekt einen Namen.");
    expect(objectNameError("  ", [])).toBe("Bitte gib dem Objekt einen Namen.");
    for (const n of ["mein konto", "1konto", "a-b", "a.b", "konto 1", "ä ö"]) {
      expect(objectNameError(n, []), n).toMatch(/kein gültiger Name/);
    }
  });

  it("rejects reserved words and literals", () => {
    for (const n of ["class", "int", "new", "true", "null", "_", "static"]) {
      expect(objectNameError(n, []), n).toMatch(/reserviertes Wort/);
    }
    expect(objectNameError("record", [])).toBeUndefined();
    expect(objectNameError("var", [])).toBeUndefined();
  });

  it("rejects a name that is already taken", () => {
    expect(objectNameError("konto1", ["konto1", "konto2"])).toBe("Es gibt schon ein Objekt mit dem Namen „konto1“.");
    expect(objectNameError("konto3", ["konto1", "konto2"])).toBeUndefined();
  });
});

describe("defaultObjectName", () => {
  it("lower-cases the first letter and takes the smallest free number", () => {
    expect(defaultObjectName("Konto", [])).toBe("konto1");
    expect(defaultObjectName("Konto", ["konto1", "konto2"])).toBe("konto3");
    expect(defaultObjectName("Konto", ["konto2"])).toBe("konto1");
    expect(defaultObjectName("Girokonto", ["konto1"])).toBe("girokonto1");
  });

  it("works for single letters and nested names", () => {
    expect(defaultObjectName("A", [])).toBe("a1");
    expect(defaultObjectName("Bank.Filiale", [])).toBe("filiale1");
  });
});
