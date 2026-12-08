/** Types and constructors for catalogue entries (the data itself lives in app/catalogue.yaml). */

export type MemberKind = "method" | "field" | "constant";

export interface Member {
  name: string;
  kind: MemberKind;
  /** Shown next to the label, e.g. "(int a, int b): int" or ": double". */
  detail: string;
  /** Parameter list as written, e.g. "int a, int b" (empty for fields and no-arg methods). */
  params: string;
  /** Return or field type, empty for constructors. */
  returns: string;
  /** Monaco snippet text with placeholders for parameters. */
  insert: string;
  /** Short German description. */
  doc: string;
  /** One-line example. */
  example: string;
  /** English description and example (catalogue.yaml `doc_en` / `example_en`). */
  docEn: string;
  exampleEn: string;
}

export interface ClassInfo {
  name: string;
  /** Short German description of the class. */
  doc: string;
  example: string;
  docEn: string;
  exampleEn: string;
  /** Constructors, offered after `new `. */
  constructors: Member[];
  /** Static members: `Math.max`, `IO.println`, `System.out.println` (class name "System.out"). */
  statics: Member[];
  /** Instance members: `sc.nextInt()`. */
  instance: Member[];
}

export type Param = readonly [type: string, name: string];

/** German and English description of a catalogue entry. */
export interface Texts {
  doc: string;
  example: string;
  docEn: string;
  exampleEn: string;
}

export function method(name: string, params: Param[], returns: string, texts: Texts): Member {
  const list = params.map(([t, n]) => `${t} ${n}`.trim()).join(", ");
  const detail = `(${list})` + (returns ? `: ${returns}` : "");
  const insert = `${name}(${params.map(([, n], i) => `\${${i + 1}:${n}}`).join(", ")})`;
  return { name, kind: "method", detail, params: list, returns, insert, ...texts };
}

export function field(name: string, type: string, texts: Texts, kind: MemberKind = "field"): Member {
  return { name, kind, detail: `: ${type}`, params: "", returns: type, insert: name, ...texts };
}

export function ctor(className: string, params: Param[], texts: Texts): Member {
  const m = method(className, params, "", texts);
  return { ...m, name: className };
}
