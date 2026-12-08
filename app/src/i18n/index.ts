import { createT, type Dict, type KeyPath, type Lang, type Params } from "@jide/shared/i18n";
import { de } from "./de";
import { en } from "./en";

export type { Lang } from "@jide/shared/i18n";
export type AppKey = KeyPath<typeof de>;

export const dictionaries: Record<Lang, Dict<typeof de>> = { de, en };

const translators = { de: createT(de), en: createT(en) };

/** Looks `key` up in the dictionary of `lang`; `{name}` placeholders come from `params`. */
export function translate(lang: Lang, key: AppKey, params?: Params): string {
  return translators[lang](key, params);
}
