import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseLangSetting, type Lang } from "@jide/shared/i18n";

/** The colour scheme choice of Ansicht > Darstellung; "system" follows the OS. */
export type ThemeChoice = "system" | "light" | "dark";

export const DEFAULT_THEME: ThemeChoice = "system";

export function isThemeChoice(v: unknown): v is ThemeChoice {
  return v === "system" || v === "light" || v === "dark";
}

function readObject(file: string): Record<string, unknown> {
  try {
    const d: unknown = JSON.parse(readFileSync(file, "utf8"));
    return typeof d === "object" && d !== null && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** userData/settings.json -> theme. A missing, unreadable or invalid file means "system". */
export function readTheme(file: string): ThemeChoice {
  const theme = readObject(file)["theme"];
  return isThemeChoice(theme) ? theme : DEFAULT_THEME;
}

function writeKey(file: string, key: string, value: string): void {
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify({ ...readObject(file), [key]: value }), "utf8");
    renameSync(tmp, file);
  } catch {
    // not remembered; the running app keeps the choice
  }
}

/** Remembers the choice (other keys of the file stay). Never throws: a failed write only means the choice is not remembered. */
export function writeTheme(file: string, theme: ThemeChoice): void {
  writeKey(file, "theme", theme);
}

/** The language choice of Ansicht > Sprache; "system" follows the OS. */
export type LanguageChoice = Lang | "system";

/** userData/settings.json -> language. A missing, unreadable or invalid value means "system". */
export function readLanguage(file: string): LanguageChoice {
  return parseLangSetting(readObject(file)["language"]);
}

/** Remembers the language choice (other keys of the file stay). Never throws. */
export function writeLanguage(file: string, language: LanguageChoice): void {
  writeKey(file, "language", language);
}
