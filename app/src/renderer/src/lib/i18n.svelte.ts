import type { Params } from "@jide/shared/i18n";
import { translate, type AppKey, type Lang } from "../../../i18n";

/** The UI language of this window. Main owns it (Ansicht > Sprache, exam.json) and pushes changes to every window. */
export const i18n = $state<{ lang: Lang }>({ lang: "de" });

/**
 * Translates a text for the current language. Reading `i18n.lang` makes every `{t(...)}` in a template
 * (and every `$derived` that calls it) update by itself when the language changes.
 */
export function t(key: AppKey, params?: Params): string {
  return translate(i18n.lang, key, params);
}

function apply(lang: Lang): void {
  i18n.lang = lang;
  document.documentElement.lang = lang;
}

let started = false;

/** Once per window, before the first component is mounted: take the language main gave this window, then follow changes. */
export function startLanguage(): void {
  if (started) return;
  started = true;
  apply(window.jide.language.get());
  window.jide.language.onChange(apply);
}
