/** F5 = Ausführen, Shift+F5 = Testen: what a key press does, with the same enabled state as the buttons. */

import type { DebugControl } from "../../../shared-types/debug";

export interface RunShortcutState {
  /** False in the graded read-only view (no toolbar there). */
  runnable: boolean;
  /** False for exercises without a main file (objectBench): F5 does nothing, Shift+F5 (Testen) still works. */
  hasMain?: boolean;
  runState: "idle" | "starting" | "running";
  /** Undefined: the exercise has no (allowed) tests, so there is no Testen button. */
  testsState: "idle" | "running" | undefined;
}

export interface KeyLike {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

/** True for the keys this module handles (also when the action is disabled: the key is swallowed). */
export function isRunShortcutKey(e: KeyLike): boolean {
  return e.key === "F5" && !e.altKey && !e.ctrlKey && !e.metaKey;
}

/**
 * F5 = Weiter, F10 = Schritt über, F11 = Schritt hinein, Shift+F11 = Schritt heraus: only while the debug run is paused
 * (otherwise F5 keeps running the program and F10/F11 are not ours). The keys match the tooltips of the debug bar.
 */
export function debugShortcut(e: KeyLike, paused: boolean): DebugControl | undefined {
  if (!paused || e.altKey || e.ctrlKey || e.metaKey) return undefined;
  if (e.key === "F5") return e.shiftKey ? undefined : "continue";
  if (e.key === "F10") return e.shiftKey ? undefined : "stepOver";
  if (e.key === "F11") return e.shiftKey ? "stepOut" : "stepInto";
  return undefined;
}

/** The action of a key press; undefined when the matching button would be disabled or absent. */
export function runShortcut(e: KeyLike, s: RunShortcutState): "run" | "test" | undefined {
  if (!isRunShortcutKey(e)) return undefined;
  // the buttons: both are disabled while a program runs or the tests run
  if (!s.runnable || s.runState !== "idle" || s.testsState === "running") return undefined;
  if (e.shiftKey) return s.testsState === undefined ? undefined : "test";
  return s.hasMain === false ? undefined : "run";
}
