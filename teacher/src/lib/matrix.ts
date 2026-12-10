import { locale, t } from './i18n.svelte.js';
import type { GradeSymbol } from './types.js';

export const norm = (s: string): string => s.toLocaleLowerCase('de').normalize('NFD').replace(/\p{M}/gu, '');

// ---- grades ----

type SymbolNameKey = 'matrix.symbolPlus' | 'matrix.symbolPlusWave' | 'matrix.symbolWave' | 'matrix.symbolMinusWave' | 'matrix.symbolMinus';
const SYMBOLS: Record<GradeSymbol, { text: string; name: SymbolNameKey; tone: 'good' | 'mid' | 'bad' }> = {
	PLUS: { text: '+', name: 'matrix.symbolPlus', tone: 'good' },
	PLUS_WELLE: { text: '+~', name: 'matrix.symbolPlusWave', tone: 'good' },
	WELLE: { text: '~', name: 'matrix.symbolWave', tone: 'mid' },
	MINUS_WELLE: { text: '\u2212~', name: 'matrix.symbolMinusWave', tone: 'bad' },
	MINUS: { text: '\u2212', name: 'matrix.symbolMinus', tone: 'bad' }
};

/** "+", "+~", "~", "−~", "−" (U+2212). */
export const symbolText = (s: GradeSymbol): string => SYMBOLS[s].text;
/** "Plus", "Plus-Welle", "Welle", "Minus-Welle", "Minus". */
export const symbolName = (s: GradeSymbol): string => t(SYMBOLS[s].name);
/** English UI: the symbol alone is the visible text; the name is only tooltip and aria-label. German keeps the name next to it. */
export const symbolNameVisible = (): boolean => locale.lang !== 'en';
/** Attributes for an element that shows only the symbol (English): tooltip and aria-label carry the name. */
export const symbolLabelAttrs = (s: GradeSymbol): Record<string, string> =>
	symbolNameVisible() ? {} : { title: symbolName(s), 'aria-label': symbolName(s), role: 'img' };
/** + and +~ green, ~ amber, −~ and − red. */
export const symbolTone = (s: GradeSymbol): 'good' | 'mid' | 'bad' => SYMBOLS[s].tone;

/** "2 Zeilenkommentare im Code." / "1 Zeilenkommentar im Code." / "" for none. */
export function lineCommentsText(n: number): string {
	if (n <= 0) return '';
	return n === 1 ? t('matrix.lineComment') : t('matrix.lineComments', { n });
}

/** "16 / 16" or "16 / 16 · 🔒 12" */
export const handInsText = (done: number, total: number, graded: number): string =>
	graded > 0 ? `${done} / ${total} · \u{1F512} ${graded}` : `${done} / ${total}`;
