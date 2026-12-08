import { describe, expect, it } from 'vitest';
import { LANGS, acceptLanguage, createT, parseLangSetting, pickLang, type Dict } from './index';

const de = { hello: 'Hallo {name}', count: '{n} Dateien', menu: { open: 'Öffnen', nested: { x: 'X' } } };
const en: Dict<typeof de> = { hello: 'Hello {name}', count: '{n} files', menu: { open: 'Open', nested: { x: 'X' } } };

// Type-level checks (typechecked by `npm run typecheck`).
// @ts-expect-error missing key
const missing: Dict<typeof de> = { hello: 'a', count: 'b', menu: { open: 'c' } };
// @ts-expect-error extra key
const extra: Dict<typeof de> = { hello: 'a', count: 'b', menu: { open: 'c', nested: { x: 'x' } }, more: 'd' };
// @ts-expect-error extra nested key
const extraNested: Dict<typeof de> = { hello: 'a', count: 'b', menu: { open: 'c', nested: { x: 'x', y: 'y' } } };
void [missing, extra, extraNested];

describe('pickLang', () => {
  it('picks the first de/en candidate', () => {
    expect(pickLang(['fr', 'en-US', 'de'])).toBe('en');
    expect(pickLang(['de-AT'])).toBe('de');
    expect(pickLang(['en_US'])).toBe('en');
    expect(pickLang(['EN'])).toBe('en');
  });
  it('falls back to de', () => {
    expect(pickLang([])).toBe('de');
    expect(pickLang(['fr', 'es-ES'])).toBe('de');
    expect(pickLang(['english'])).toBe('de');
  });
  it('LANGS lists both', () => expect([...LANGS]).toEqual(['de', 'en']));
});

describe('parseLangSetting', () => {
  it('accepts de/en, else system', () => {
    expect(parseLangSetting('de')).toBe('de');
    expect(parseLangSetting('en')).toBe('en');
    for (const v of ['system', 'EN', 'fr', '', null, undefined, 3, {}]) expect(parseLangSetting(v)).toBe('system');
  });
});

describe('acceptLanguage', () => {
  it('respects q-values', () => {
    expect(acceptLanguage('de;q=0.5, en;q=0.9')).toBe('en');
    expect(acceptLanguage('fr-CH, fr;q=0.9, en;q=0.8, de;q=0.7, *;q=0.5')).toBe('en');
  });
  it('keeps header order for ties', () => {
    expect(acceptLanguage('de-AT,en-US')).toBe('de');
    expect(acceptLanguage('en-US,de')).toBe('en');
  });
  it('ignores q=0 and falls back to de', () => {
    expect(acceptLanguage('en;q=0, fr')).toBe('de');
    expect(acceptLanguage('')).toBe('de');
    expect(acceptLanguage(null)).toBe('de');
    expect(acceptLanguage(undefined)).toBe('de');
    expect(acceptLanguage('*')).toBe('de');
  });
});

describe('createT', () => {
  const t = createT(de);
  const tEn = createT(en);
  it('resolves dotted keys', () => {
    expect(t('menu.open')).toBe('Öffnen');
    expect(t('menu.nested.x')).toBe('X');
    expect(tEn('menu.open')).toBe('Open');
  });
  it('replaces params, stringifies numbers, repeats', () => {
    expect(t('hello', { name: 'Eva' })).toBe('Hallo Eva');
    expect(t('count', { n: 3 })).toBe('3 Dateien');
    expect(createT({ a: '{x}{x}' })('a', { x: 0 })).toBe('00');
  });
  it('leaves missing params as is', () => {
    expect(t('hello')).toBe('Hallo {name}');
    expect(t('hello', {})).toBe('Hallo {name}');
  });
  it('does not treat inherited properties as params', () => {
    expect(createT({ a: '{toString}' })('a', {})).toBe('{toString}');
  });
  it('rejects invalid keys at type level', () => {
    // @ts-expect-error unknown key
    t('menu.nope');
    // @ts-expect-error a branch is not a leaf
    t('menu');
  });
});
