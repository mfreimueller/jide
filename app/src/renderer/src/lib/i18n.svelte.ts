import type { Lang } from "../../../i18n";
import { setLanguage, setTracker } from "./translate";

export { t, currentLanguage } from "./translate";

/** The UI language of this window. Main owns it (Ansicht > Sprache, exam.json) and pushes changes to every window. */
export const i18n = $state<{ lang: Lang }>({ lang: "de" });

// Reading `i18n.lang` inside a template or `$derived` makes that place update when the language changes.
setTracker(() => {
  void i18n.lang;
});

function apply(lang: Lang): void {
  setLanguage(lang);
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
