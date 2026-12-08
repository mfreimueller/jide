import { createT, parseLangSetting, pickLang, type KeyPath, type Lang, type Params } from '@jide/shared/i18n';
import { de } from './i18n/de.js';
import { en } from './i18n/en.js';

export const LANG_KEY = 'jide.lang';

const TRANSLATORS = { de: createT(de), en: createT(en) } as const;

export type Key = KeyPath<typeof de>;

/** Stored choice wins; otherwise the browser's language list; neither de nor en gives German. */
export function resolveLang(stored: unknown, languages: readonly string[]): Lang {
	const setting = parseLangSetting(stored);
	return setting === 'system' ? pickLang(languages) : setting;
}

interface Env {
	storage?: Pick<Storage, 'getItem' | 'setItem'>;
	languages?: readonly string[];
	/** `?lang=de|en` forces the language (tests, screenshots) without storing it. */
	search?: string;
	root?: { lang: string };
}

function browserEnv(): Env {
	if (typeof window === 'undefined') return {};
	let storage: Env['storage'];
	try {
		storage = window.localStorage;
	} catch {
		// Storage blocked: the choice lasts until reload.
	}
	return { storage, languages: navigator.languages?.length ? navigator.languages : [navigator.language], search: window.location.search, root: document.documentElement };
}

export class Locale {
	lang = $state<Lang>('de');
	#env: Env;

	constructor(env: Env = browserEnv()) {
		this.#env = env;
		let stored: unknown;
		try {
			stored = env.storage?.getItem(LANG_KEY);
		} catch {
			// ignore
		}
		const forced = parseLangSetting(new URLSearchParams(env.search ?? '').get('lang'));
		this.lang = forced !== 'system' ? forced : resolveLang(stored, env.languages ?? []);
		this.#apply();
	}

	/** The user picked a language: remember it and switch live. */
	set(lang: Lang): void {
		this.lang = lang;
		try {
			this.#env.storage?.setItem(LANG_KEY, lang);
		} catch {
			// Lasts until reload only.
		}
		this.#apply();
	}

	#apply(): void {
		if (this.#env.root) this.#env.root.lang = this.lang;
	}

	t = (key: Key, params?: Params): string => TRANSLATORS[this.lang](key, params);
}

export const locale = new Locale();

/** Translate with the current language. Reactive: reads `locale.lang`. */
export const t = (key: Key, params?: Params): string => locale.t(key, params);
