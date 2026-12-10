import { describe, expect, it } from "vitest";
import { debugShortcut, type KeyLike } from "./run-shortcuts";

const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key: k, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...mods });

describe("debugShortcut", () => {
  it("maps F5, F10, F11 and Shift+F11 while paused", () => {
    expect(debugShortcut(key("F5"), true)).toBe("continue");
    expect(debugShortcut(key("F10"), true)).toBe("stepOver");
    expect(debugShortcut(key("F11"), true)).toBe("stepInto");
    expect(debugShortcut(key("F11", { shiftKey: true }), true)).toBe("stepOut");
  });
  it("does nothing when not paused (F5 then keeps running the program)", () => {
    for (const k of ["F5", "F10", "F11"]) expect(debugShortcut(key(k), false)).toBeUndefined();
  });
  it("leaves other keys and modified keys alone", () => {
    expect(debugShortcut(key("F9"), true)).toBeUndefined();
    expect(debugShortcut(key("F5", { shiftKey: true }), true)).toBeUndefined(); // Shift+F5 is Testen
    expect(debugShortcut(key("F10", { shiftKey: true }), true)).toBeUndefined();
    expect(debugShortcut(key("F5", { ctrlKey: true }), true)).toBeUndefined();
    expect(debugShortcut(key("F11", { altKey: true }), true)).toBeUndefined();
    expect(debugShortcut(key("F11", { metaKey: true }), true)).toBeUndefined();
  });
});
