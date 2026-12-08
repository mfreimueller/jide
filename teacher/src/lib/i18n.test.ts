import { describe, expect, it } from 'vitest';
import { LANG_KEY, Locale, resolveLang } from './i18n.svelte.js';
import { formatDateTime, formatRelative } from './time.js';

function storage(initial?: string) {
	const data = new Map<string, string>(initial ? [[LANG_KEY, initial]] : []);
	return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('resolveLang', () => {
	it('prefers the stored choice', () => {
		expect(resolveLang('en', ['de-AT'])).toBe('en');
		expect(resolveLang('de', ['en-GB'])).toBe('de');
	});
	it('falls back to the browser languages, then German', () => {
		expect(resolveLang(null, ['en-GB', 'de'])).toBe('en');
		expect(resolveLang('fr', ['fr-FR'])).toBe('de');
		expect(resolveLang(undefined, [])).toBe('de');
	});
});

describe('Locale', () => {
	it('starts from the browser language when nothing is stored', () => {
		expect(new Locale({ storage: storage(), languages: ['en-US'] }).lang).toBe('en');
		expect(new Locale({ storage: storage(), languages: ['fr'] }).lang).toBe('de');
	});
	it('starts from the stored choice', () => {
		expect(new Locale({ storage: storage('de'), languages: ['en-US'] }).lang).toBe('de');
	});
	it('stores the choice and switches live', () => {
		const s = storage();
		const root = { lang: '' };
		const l = new Locale({ storage: s, languages: ['de'], root });
		expect(root.lang).toBe('de');
		expect(l.t('lang.label')).toBe('Sprache');
		l.set('en');
		expect(s.data.get(LANG_KEY)).toBe('en');
		expect(root.lang).toBe('en');
		expect(l.t('lang.label')).toBe('Language');
		expect(new Locale({ storage: s, languages: ['de'] }).lang).toBe('en');
	});
	it('lets ?lang= force the language without storing it', () => {
		const s = storage();
		const l = new Locale({ storage: s, languages: ['de'], search: '?lang=en' });
		expect(l.lang).toBe('en');
		expect(s.data.has(LANG_KEY)).toBe(false);
	});
	it('survives broken storage', () => {
		const broken = {
			getItem: () => {
				throw new Error('blocked');
			},
			setItem: () => {
				throw new Error('blocked');
			}
		};
		const l = new Locale({ storage: broken, languages: ['en'] });
		expect(l.lang).toBe('en');
		expect(() => l.set('de')).not.toThrow();
		expect(l.lang).toBe('de');
	});
	it('fills parameters', () => {
		expect(new Locale({ languages: ['en'] }).t('settings.hostLimit', { max: 5 })).toBe('A course can have at most 5 hosts.');
	});
});

describe('time formatting follows the language only through the store', () => {
	it('stays German by default (node has no browser)', () => {
		expect(formatDateTime('2026-11-13T22:59:00Z')).toBe('Fr, 13.11. 23:59');
		expect(formatRelative(null)).toBe('noch nie angemeldet');
	});
});
