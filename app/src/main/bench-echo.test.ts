import { describe, expect, it } from "vitest";
import { echoCall, echoNew, exceptionLine, exceptionWhere, resultNew, resultValue } from "./bench-echo";

describe("bench echo", () => {
  it("echoes new and call with the argument texts as typed", () => {
    expect(echoNew("Konto", ['"Anna"'])).toBe('▶ new Konto("Anna")');
    expect(echoNew("Konto", ['"Anna"', "100,5"])).toBe('▶ new Konto("Anna", 100,5)');
    expect(echoNew("Bank", [])).toBe("▶ new Bank()");
    expect(echoCall("konto1", "einzahlen", ["150,0"])).toBe("▶ konto1.einzahlen(150,0)");
    expect(echoCall("Konto", "getAnzahlKonten", [])).toBe("▶ Konto.getAnzahlKonten()");
  });

  it("formats results", () => {
    expect(resultNew("konto1")).toBe(" → konto1");
    expect(resultValue({ kind: "value", type: "double", text: "150.0" })).toBe(" → 150.0");
    expect(resultValue({ kind: "value", type: "String", text: '"Anna"' })).toBe(' → "Anna"');
    expect(resultValue({ kind: "value", type: "char", text: "'a'" })).toBe(" → 'a'");
    expect(resultValue({ kind: "null", text: "null" })).toBe(" → null");
    expect(resultValue({ kind: "ref", ref: 3, className: "Konto" })).toBe(" → Konto (Objekt)");
    expect(resultValue(undefined)).toBeUndefined();
  });

  it("formats exceptions with their position", () => {
    const e = {
      exception: "IllegalArgumentException",
      message: "Der Stand darf nicht negativ werden.",
      file: "Konto.java",
      line: 18,
      frameClass: "Konto",
      frameMethod: "abheben"
    };
    expect(exceptionLine(e)).toBe("✕ IllegalArgumentException: Der Stand darf nicht negativ werden.");
    expect(exceptionWhere(e)).toBe("    bei Konto.abheben (Konto.java, Zeile 18)");
    expect(exceptionLine({ exception: "NullPointerException", message: "" })).toBe("✕ NullPointerException");
  });

  it("leaves out the position line when file or line are unknown", () => {
    expect(exceptionWhere({ exception: "Error", message: "x" })).toBeUndefined();
    expect(exceptionWhere({ exception: "Error", message: "x", file: "A.java" })).toBeUndefined();
    expect(exceptionWhere({ exception: "Error", message: "x", file: "A.java", line: 2 })).toBe("    bei A.java, Zeile 2");
  });
});
