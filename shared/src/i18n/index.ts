// Tiny i18n core shared by the app, the teacher web and the backend.
// German is the source of truth; English must match its shape.

export type Lang = 'de' | 'en';
export const LANGS: readonly Lang[] = ['de', 'en'];

const isLang = (v: unknown): v is Lang => v === 'de' || v === 'en';

/** First candidate whose primary subtag is de or en (case-insensitive, `-` or `_`); otherwise 'de'. */
export function pickLang(candidates: readonly string[]): Lang {
  for (const c of candidates) {
    const primary = c.trim().split(/[-_]/)[0]?.toLowerCase();
    if (isLang(primary)) return primary;
  }
  return 'de';
}

/** For stored settings: a valid Lang, or 'system' for anything else. */
export function parseLangSetting(value: unknown): Lang | 'system' {
  return isLang(value) ? value : 'system';
}

/** Parse an HTTP Accept-Language header (q-values respected, header order for ties). */
export function acceptLanguage(header: string | null | undefined): Lang {
  if (!header) return 'de';
  const entries = header
    .split(',')
    .map((part, index) => {
      const [tag = '', ...params] = part.trim().split(';');
      let q = 1;
      for (const p of params) {
        const m = /^\s*q\s*=\s*([\d.]+)\s*$/i.exec(p);
        if (m) q = Number(m[1]);
      }
      return { tag: tag.trim(), q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((e) => e.tag !== '' && e.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  return pickLang(entries.map((e) => e.tag));
}

/** A dictionary: nested object with string leaves. */
export type DictShape = { readonly [key: string]: string | DictShape };

/** Same shape as T with string leaves; missing or extra keys are type errors. */
export type Dict<T> = { [K in keyof T]: T[K] extends string ? string : Dict<T[K]> };

/** Dotted key paths of all string leaves, e.g. 'menu.file.open'. */
export type KeyPath<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${KeyPath<T[K]>}`;
}[keyof T & string];

export type Params = Readonly<Record<string, string | number>>;
export type TFunction<T> = (key: KeyPath<T>, params?: Params) => string;

export function createT<T extends DictShape>(dict: T): TFunction<T> {
  return (key, params) => {
    let node: string | DictShape | undefined = dict;
    for (const part of key.split('.')) {
      node = typeof node === 'object' ? node[part] : undefined;
    }
    if (typeof node !== 'string') return key;
    if (!params) return node;
    return node.replace(/\{(\w+)\}/g, (whole, name: string) =>
      Object.hasOwn(params, name) ? String(params[name]) : whole,
    );
  };
}
