// Text typed into the bench dialogs -> typed BenchArg (M15 T76). Pure; German inline errors.
import type { BenchArg, BenchObject } from "../../../shared-types/bench";

export type ParsedArg = { ok: true; arg: BenchArg } | { ok: false; error: string };

const INT_RANGE: Record<string, [bigint, bigint]> = {
  byte: [-128n, 127n],
  short: [-32768n, 32767n],
  int: [-2147483648n, 2147483647n],
  long: [-9223372036854775808n, 9223372036854775807n]
};
const FLOAT_MAX = 3.4028234663852886e38;

type Category = "int" | "long" | "double" | "float" | "boolean" | "char" | "string" | "object" | "reference" | "array";

/** Primitive and wrapper types by name; everything else is a reference type. */
function category(type: string): { cat: Category; primitive: boolean; range?: string } {
  const t = type.replace(/\s+/g, "");
  if (t.endsWith("[]") || t.endsWith("...")) return { cat: "array", primitive: false };
  switch (t) {
    case "int":
    case "short":
    case "byte":
    case "long":
    case "double":
    case "float":
    case "boolean":
    case "char":
      return { cat: t === "short" || t === "byte" ? "int" : (t as Category), primitive: true, range: t };
    case "Integer":
    case "Short":
    case "Byte":
      return { cat: "int", primitive: false, range: t === "Integer" ? "int" : t.toLowerCase() };
    case "Long":
      return { cat: "long", primitive: false, range: "long" };
    case "Double":
      return { cat: "double", primitive: false };
    case "Float":
      return { cat: "float", primitive: false };
    case "Boolean":
      return { cat: "boolean", primitive: false };
    case "Character":
      return { cat: "char", primitive: false };
    case "String":
      return { cat: "string", primitive: false };
    case "Object":
      return { cat: "object", primitive: false };
    default:
      return { cat: "reference", primitive: false };
  }
}

const err = (error: string): ParsedArg => ({ ok: false, error });

function parseInteger(text: string, kind: "int" | "long", rangeType: string): ParsedArg {
  if (!/^[+-]?\d+$/.test(text)) return err("Ganze Zahl erwartet, z. B. 42.");
  const [min, max] = INT_RANGE[rangeType] ?? INT_RANGE[kind]!;
  const n = BigInt(text.replace(/^\+/, ""));
  if (n < min || n > max) return err(`Die Zahl passt nicht in ${rangeType} (erlaubt: ${min} bis ${max}).`);
  return { ok: true, arg: { kind, value: Number(n) } };
}

function parseDecimal(text: string, kind: "double" | "float"): ParsedArg {
  if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)([eE][+-]?\d+)?$/.test(text)) return err("Zahl erwartet, z. B. 100,5 oder 100.5.");
  const n = Number(text.replace(",", "."));
  if (!Number.isFinite(n) || (kind === "float" && Math.abs(n) > FLOAT_MAX)) return err(`Die Zahl ist zu groß für ${kind}.`);
  return { ok: true, arg: { kind, value: n } };
}

const SIMPLE_ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f", "0": "\0", "\\": "\\", '"': '"', "'": "'" };

/** Reads the escape after a backslash at `s[i]` (the char after `\`); returns the character and how many chars were used. */
function readEscape(s: string, i: number): { ch: string; len: number } | undefined {
  const c = s[i];
  if (c === undefined) return undefined;
  if (c === "u") {
    const hex = s.slice(i + 1, i + 5);
    if (/^[0-9a-fA-F]{4}$/.test(hex)) return { ch: String.fromCharCode(parseInt(hex, 16)), len: 5 };
    return undefined;
  }
  const ch = SIMPLE_ESCAPES[c];
  return ch === undefined ? undefined : { ch, len: 1 };
}

function parseChar(text: string): ParsedArg {
  const hint = "Ein Zeichen muss in Apostrophen stehen, z. B. 'a'.";
  if (text.length < 2 || !text.startsWith("'") || !text.endsWith("'")) return err(hint);
  const inner = text.slice(1, -1);
  if (inner === "") return err("Zwischen den Apostrophen fehlt ein Zeichen, z. B. 'a'.");
  let ch: string;
  if (inner.startsWith("\\")) {
    const e = readEscape(inner, 1);
    if (!e || 1 + e.len !== inner.length) return err(`Unbekannte Schreibweise ${inner}. Erlaubt sind z. B. '\\n', '\\t', '\\'' und '\\\\'.`);
    ch = e.ch;
  } else {
    if ([...inner].length !== 1) return err("Hier ist genau ein Zeichen erlaubt, z. B. 'a'.");
    if (inner === "'") return err("Ein Apostroph wird als '\\'' geschrieben.");
    ch = inner;
  }
  return { ok: true, arg: { kind: "char", value: ch } };
}

function parseString(text: string): ParsedArg {
  if (!text.startsWith('"')) return err(`Text muss in Anführungszeichen stehen, z. B. "${text.trim() === "" ? "Ben" : text}".`);
  let out = "";
  let i = 1;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '"') {
      if (i !== text.length - 1) return err('Ein Anführungszeichen im Text schreibst du als \\".');
      return { ok: true, arg: { kind: "string", value: out } };
    }
    if (c === "\\") {
      const e = readEscape(text, i + 1);
      if (!e) {
        const bad = text.slice(i, i + 2);
        return err(`Unbekannte Schreibweise ${bad}. Erlaubt sind \\" \\\\ \\n und \\t.`);
      }
      out += e.ch;
      i += 1 + e.len;
      continue;
    }
    out += c;
    i++;
  }
  return err("Am Ende fehlt ein Anführungszeichen.");
}

function parseObjectName(text: string, objects: readonly BenchObject[]): ParsedArg {
  const o = objects.find((x) => x.name === text);
  if (o) return { ok: true, arg: { kind: "ref", value: o.ref } };
  if (/^[\p{L}_$][\p{L}\p{N}_$]*$/u.test(text)) return err(`Auf der Objektbank gibt es kein Objekt „${text}“.`);
  const example = objects[0]?.name ?? "konto1";
  return err(`Hier wird der Name eines Objekts von der Objektbank erwartet, z. B. ${example}, oder null.`);
}

/** Tries the literal kinds for an `Object` parameter. */
function parseAny(text: string, objects: readonly BenchObject[]): ParsedArg {
  if (text === "true" || text === "false") return { ok: true, arg: { kind: "boolean", value: text === "true" } };
  if (text.startsWith('"')) return parseString(text);
  if (text.startsWith("'")) return parseChar(text);
  if (/^[+-]?\d+$/.test(text)) {
    const asInt = parseInteger(text, "int", "int");
    return asInt.ok ? asInt : parseInteger(text, "long", "long");
  }
  if (/^[+-]?(\d|[.,]\d)/.test(text)) return parseDecimal(text, "double");
  return parseObjectName(text, objects);
}

/**
 * Turns what the student typed into the argument for a parameter of type `type`.
 * `objects` = the bench (names usable for reference parameters).
 */
export function parseArg(input: string, type: string, objects: readonly BenchObject[]): ParsedArg {
  const text = input.trim();
  const { cat, primitive, range } = category(type);
  if (text === "") return err("Bitte gib einen Wert ein.");
  if (cat === "array") return err(`Für ${type} kann man hier noch nichts eingeben.`);
  if (text === "null") {
    return primitive ? err(`null geht hier nicht: ${type} ist ein einfacher Datentyp und braucht einen Wert.`) : { ok: true, arg: { kind: "null" } };
  }
  switch (cat) {
    case "int":
    case "long":
      return parseInteger(text, cat, range ?? cat);
    case "double":
    case "float":
      return parseDecimal(text, cat);
    case "boolean":
      return text === "true" || text === "false" ? { ok: true, arg: { kind: "boolean", value: text === "true" } } : err("true oder false erwartet (klein geschrieben).");
    case "char":
      return parseChar(text);
    case "string":
      return parseString(text);
    case "object":
      return parseAny(text, objects);
    default:
      return parseObjectName(text, objects);
  }
}
