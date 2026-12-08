import type { Params } from "@jide/shared/i18n";
import { translate, type AppKey, type Lang } from "../i18n";

/** The effective UI language of this process (decided at start, changed by Ansicht > Sprache). No Electron imports: usable in unit tests. */
let current: Lang = "de";

export function currentLang(): Lang {
  return current;
}

export function setCurrentLang(lang: Lang): void {
  current = lang;
}

/** Translates a text for the current language. */
export function t(key: AppKey, params?: Params): string {
  return translate(current, key, params);
}
