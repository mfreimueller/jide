import type { Params } from "@jide/shared/i18n";
import { translate, type AppKey, type Lang } from "../../../i18n";

// The renderer's translator without Svelte runes, so plain .ts modules (and their unit tests, which run in
// plain Node) can use it. i18n.svelte.ts feeds it the language and hooks reactivity in through `setTracker`.

let current: Lang = "de";
let track: () => void = () => {};

/**
 * Translates a text for the current language. Calling it inside a template or a `$derived` makes that
 * place update by itself when the language changes (the tracker reads the reactive language).
 */
export function t(key: AppKey, params?: Params): string {
  track();
  return translate(current, key, params);
}

/** The language of this window, read reactively where a tracker is installed. */
export function currentLanguage(): Lang {
  track();
  return current;
}

export function setLanguage(lang: Lang): void {
  current = lang;
}

/** Installed by i18n.svelte.ts: reads the reactive language so callers register a dependency. */
export function setTracker(fn: () => void): void {
  track = fn;
}
