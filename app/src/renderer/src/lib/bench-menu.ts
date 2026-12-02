// Menu model of the object context menu (M15 T76). Pure.
import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
import { methodSignature, type MenuEntry } from "./class-state";

/** Methods every object has; the object menu offers exactly these three under "Geerbt von Object ›". */
export const OBJECT_METHODS: OutlineMember[] = [
  { name: "equals", returnType: "boolean", params: [{ name: "obj", type: "Object" }], static: false, line: 0 },
  { name: "hashCode", returnType: "int", params: [], static: false, line: 0 },
  { name: "toString", returnType: "String", params: [], static: false, line: 0 }
];

export interface InheritedMenu {
  /** Name of the superclass ("Object" for the JDK one). */
  from: string;
  entries: MenuEntry[];
}
export interface ObjectMenu {
  /** Non-private instance methods declared in the object's own class. */
  own: MenuEntry[];
  /** One group per project superclass (nearest first), then Object. */
  inherited: InheritedMenu[];
}

const signatureKey = (m: OutlineMember): string => `${m.name}(${m.params.map((p) => p.type.replace(/\s+/g, "")).join(",")})`;

/**
 * Entries of the object context menu: instance methods of the class itself, of every project superclass
 * (a method that a subclass overrides is listed once, where it is nearest) and of Object (equals, hashCode, toString;
 * left out where a project class overrides them).
 */
export function objectMenu(className: string, classes: readonly OutlineClass[]): ObjectMenu {
  const byName = new Map(classes.map((c) => [c.name, c]));
  const seenKeys = new Set<string>();
  const seenClasses = new Set<string>();
  const groups: { name: string; entries: MenuEntry[] }[] = [];
  let current = byName.get(className);
  while (current && !seenClasses.has(current.name)) {
    seenClasses.add(current.name);
    const entries: MenuEntry[] = [];
    for (const m of current.methods) {
      if (m.static) continue;
      const key = signatureKey(m);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      entries.push({ label: methodSignature(m), member: m });
    }
    groups.push({ name: current.name, entries });
    current = current.extends ? byName.get(current.extends) : undefined;
  }
  const objectEntries = OBJECT_METHODS.filter((m) => !seenKeys.has(signatureKey(m))).map((m) => ({ label: methodSignature(m), member: m }));
  const [own, ...supers] = groups;
  return {
    own: own?.entries ?? [],
    inherited: [
      ...supers.filter((g) => g.entries.length > 0).map((g) => ({ from: g.name, entries: g.entries })),
      ...(objectEntries.length > 0 ? [{ from: "Object", entries: objectEntries }] : [])
    ]
  };
}

/** `konto1.einzahlen(…)` / `Konto.getAnzahlKonten(…)`: title of the call dialog. */
export function callTitle(target: string, method: string): string {
  return `${target}.${method}(…)`;
}

export const MSG_PROGRAM_RUNNING = "Während ein Programm läuft, kann die Objektbank nicht verwendet werden.";
export const MSG_BENCH_BUSY = "Die Objektbank arbeitet noch. Warte kurz, bis der Aufruf fertig ist.";

/** Tooltip for disabled bench entries, or undefined when the bench can be used. */
export function benchDisabledReason(programRunning: boolean, busy: boolean): string | undefined {
  if (programRunning) return MSG_PROGRAM_RUNNING;
  if (busy) return MSG_BENCH_BUSY;
  return undefined;
}
