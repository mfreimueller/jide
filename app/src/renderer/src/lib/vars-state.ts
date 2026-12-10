import type { DebugFrame, DebugVariable } from "../../../shared-types/debug";

// Pure logic of the Variablen tab (M23, T115): identity of frames and variables across pauses, change detection,
// and what a value looks like. Kept free of Svelte and window.jide so it is unit-testable.

/** Elements the agent returns per `expand` call of an array. */
export const ARRAY_PAGE = 100;

/**
 * Identity of a frame across pauses: its distance from the outermost frame plus file and method. The same call
 * stack position in the next pause (a step in a loop, a second call of a method) is "the same frame"; the frame
 * index counts from the innermost one and shifts with every step in or out.
 */
export function frameKey(frames: readonly DebugFrame[], index: number): string {
  const f = frames[index];
  return f ? `${frames.length - index}|${f.file}|${f.method}` : "";
}

/** Path of a variable inside its frame: `this/inhaber`, `buchungen/[0]`. Variable names never contain "/". */
export function childPath(parent: string, name: string): string {
  return parent === "" ? name : `${parent}/${name}`;
}

/** What the table shows for the value; equal signatures = nothing to highlight. Objects compare by type only (their refs change every pause). */
export function signature(v: DebugVariable): string {
  return `${v.kind}|${v.type}|${v.value ?? ""}|${v.length ?? ""}`;
}

/** What one pause showed of one frame: the signature of every variable that was visible, and the paths that were expanded. */
export interface VarsSnapshot {
  sigs: Map<string, string>;
  expanded: Set<string>;
}

export function newSnapshot(): VarsSnapshot {
  return { sigs: new Map(), expanded: new Set() };
}

/**
 * Is this variable highlighted yellow? `prev` is what the same frame showed at the last pause that displayed it
 * (undefined = never seen: nothing is highlighted). A variable the earlier pause did not have is new (a local that has
 * just been assigned); inside an object only when the earlier pause had that object open (otherwise it simply was not looked at).
 */
export function isChanged(prev: VarsSnapshot | undefined, path: string, parentPath: string, sig: string): boolean {
  if (!prev) return false;
  const before = prev.sigs.get(path);
  if (before !== undefined) return before !== sig;
  return parentPath === "" || prev.expanded.has(parentPath);
}

export interface ValueView {
  kind: DebugVariable["kind"];
  /** primitive/string: as Java prints it; object/array: nothing (the row shows the label). */
  text: string;
  /** string that the agent cut: the original number of characters. */
  cutFrom?: number;
}

/** The agent ends a cut string with `…"`; the table shows the cut text, then "… (n Zeichen)". */
export function valueView(v: DebugVariable): ValueView {
  switch (v.kind) {
    case "null":
      return { kind: "null", text: "null" };
    case "object":
    case "array":
      return { kind: v.kind, text: "" };
    case "string": {
      const raw = v.value ?? "";
      if (v.length !== undefined && raw.endsWith('…"')) return { kind: "string", text: raw.slice(0, -2), cutFrom: v.length };
      return { kind: "string", text: raw };
    }
    default:
      return { kind: "primitive", text: v.value ?? "" };
  }
}

/** Can the row be opened? Objects and arrays have a handle; an empty array has nothing to show. */
export function isExpandable(v: DebugVariable): boolean {
  return (v.kind === "object" || v.kind === "array") && v.ref !== undefined && !(v.kind === "array" && v.length === 0);
}

/** Replaces the part of the last pause's `expanded` paths that is no longer reachable: only paths under a path that is still open count. */
export function reachable(expanded: ReadonlySet<string>, path: string): boolean {
  if (!path.includes("/")) return true;
  return expanded.has(path.slice(0, path.lastIndexOf("/")));
}
