import type { BenchExceptionInfo, BenchValue } from "../shared-types/bench";

/** Konsole lines of the object bench (T75). The `▶` line is grey, the ` → …` line green, `✕` lines red. */

export const MSG_BENCH_CODE_CHANGED = "Code geändert – Objektbank geleert.";
export const MSG_BENCH_STOPPED = "■ Objektbank beendet.";
export const MSG_BENCH_EXITED = "■ Die Objektbank wurde beendet (z. B. durch System.exit) – Objektbank geleert.";
export const MSG_BENCH_OUTPUT_LIMIT = "Dein Code hat sehr viel ausgegeben und wurde gestoppt (Endlosschleife?) – Objektbank geleert.";

function argList(texts: string[]): string {
  return texts.join(", ");
}

/** `▶ new Konto("Anna")` */
export function echoNew(className: string, argTexts: string[]): string {
  return `▶ new ${className}(${argList(argTexts)})`;
}

/** `▶ konto1.einzahlen(150,0)` or `▶ Konto.getAnzahlKonten()` (target = object name or class name). */
export function echoCall(target: string, method: string, argTexts: string[]): string {
  return `▶ ${target}.${method}(${argList(argTexts)})`;
}

/** ` → konto1` after `new`. */
export function resultNew(name: string): string {
  return ` → ${name}`;
}

/** ` → 150.0`, ` → "Anna"`, ` → null`, ` → Konto (Objekt)`; nothing (undefined) for void. */
export function resultValue(value: BenchValue | undefined): string | undefined {
  if (!value) return undefined;
  if (value.kind === "ref") return ` → ${value.className} (Objekt)`;
  return ` → ${value.text}`;
}

/** `✕ IllegalArgumentException: Text` (without a message just the name). */
export function exceptionLine(e: BenchExceptionInfo): string {
  return e.message === "" ? `✕ ${e.exception}` : `✕ ${e.exception}: ${e.message}`;
}

/** `    bei Konto.abheben (Konto.java, Zeile 18)`; undefined if file or line are unknown. */
export function exceptionWhere(e: BenchExceptionInfo): string | undefined {
  if (e.file === undefined || e.line === undefined) return undefined;
  const where = `${e.file}, Zeile ${e.line}`;
  return e.frameClass !== undefined && e.frameMethod !== undefined
    ? `    bei ${e.frameClass}.${e.frameMethod} (${where})`
    : `    bei ${where}`;
}
