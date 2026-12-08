import { parseLangSetting, pickLang, type Lang } from "@jide/shared/i18n";
import type { LanguageChoice } from "./settings";

export interface LanguageInput {
  /** `language` of exam.json (exam mode only); wins over everything else. */
  exam?: Lang | undefined;
  /** `JIDE_LANG` (tests); anything but "de" / "en" is ignored. */
  env?: string | undefined;
  /** The remembered choice of Ansicht > Sprache. */
  stored: LanguageChoice;
  /** The preferred system languages, most wanted first. */
  system: readonly string[];
}

/**
 * The effective UI language: exam.json -> JIDE_LANG -> the remembered choice (unless "system") ->
 * the first de / en of the system languages -> German.
 */
export function resolveLanguage(i: LanguageInput): Lang {
  if (i.exam) return i.exam;
  const env = parseLangSetting(i.env);
  if (env !== "system") return env;
  if (i.stored !== "system") return i.stored;
  return pickLang(i.system);
}
