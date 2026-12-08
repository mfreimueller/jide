// State rules of the class diagram (M15 T73): "nicht übersetzt" and the class context menu. Pure functions.
import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
import { t } from "./translate";

export const CLASSES_TAB = "▦ Klassen";
/** The tab key (never shown). */
export const CLASSES_TAB_LABEL = (): string => t("ui.classes.tab");
export const NOT_COMPILED_LABEL = (): string => t("ui.classes.notCompiled");

/**
 * Files whose content differs from the content at the last successful compile.
 * `compiled` undefined = no compile has succeeded yet (every file counts as changed, once a compile has finished at all).
 */
export function uncompiledFiles(
  current: { path: string; content: string }[],
  compiled: ReadonlyMap<string, string> | undefined,
  settled: boolean
): Set<string> {
  if (!settled) return new Set();
  const out = new Set<string>();
  for (const f of current) if (!compiled || compiled.get(f.path) !== f.content) out.add(f.path);
  return out;
}

/** The last complete outline stays on screen; an incomplete one (syntax errors) only counts if there is none yet. */
export function mergeOutline(
  previous: OutlineClass[] | undefined,
  next: { complete: boolean; classes: OutlineClass[] }
): OutlineClass[] {
  if (next.complete || previous === undefined) return next.classes;
  return previous;
}

/** `String inhaber, double stand` */
export function paramList(m: OutlineMember): string {
  return m.params.map((p) => `${p.type} ${p.name}`).join(", ");
}

/** `new Konto(String inhaber, double stand)` */
export function constructorSignature(className: string, m: OutlineMember): string {
  return `new ${className}(${paramList(m)})`;
}

/** `int getAnzahlKonten()` */
export function methodSignature(m: OutlineMember): string {
  return `${m.returnType ?? "void"} ${m.name}(${paramList(m)})`;
}

export interface MenuEntry {
  /** Signature in monospace. */
  label: string;
  member: OutlineMember;
}
export interface ClassMenu {
  constructors: MenuEntry[];
  statics: MenuEntry[];
}

/**
 * Entries of the class context menu: constructors only for classes one can instantiate (not abstract, interface
 * or enum), the static methods of every class. Empty sections are left out by the caller.
 */
export function classMenu(c: OutlineClass): ClassMenu {
  const instantiable = c.kind === "class" || c.kind === "record";
  return {
    constructors: instantiable ? c.constructors.map((m) => ({ label: constructorSignature(c.name, m), member: m })) : [],
    statics: c.methods.filter((m) => m.static).map((m) => ({ label: methodSignature(m), member: m }))
  };
}
