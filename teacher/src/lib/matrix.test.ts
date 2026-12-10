import { afterEach, describe, expect, it } from 'vitest';
import { locale } from './i18n.svelte.js';
import {
	handInsText,
	lineCommentsText,
	norm,
	symbolLabelAttrs,
	symbolName,
	symbolNameVisible,
	symbolText,
	symbolTone
} from './matrix.js';

describe('names', () => {
	it('search ignores case and accents', () => {
		expect(norm('Müller')).toContain(norm('muller'));
		expect(norm('ANNA')).toBe('anna');
	});
});

describe('grade symbol names by language', () => {
	afterEach(() => locale.set('de'));
	it('German shows the name, no extra attributes', () => {
		locale.set('de');
		expect(symbolNameVisible()).toBe(true);
		expect(symbolLabelAttrs('PLUS_WELLE')).toEqual({});
	});
	it('English hides the name from the visible text and keeps it as tooltip and aria-label', () => {
		locale.set('en');
		expect(symbolNameVisible()).toBe(false);
		const names = ['Plus', 'Plus-tilde', 'Tilde', 'Minus-tilde', 'Minus'];
		(['PLUS', 'PLUS_WELLE', 'WELLE', 'MINUS_WELLE', 'MINUS'] as const).forEach((s, i) => {
			expect(symbolLabelAttrs(s)).toEqual({ title: names[i], 'aria-label': names[i], role: 'img' });
		});
	});
});

describe('grade symbols', () => {
	it('text, name and tone', () => {
		expect(symbolText('MINUS_WELLE')).toBe('\u2212~');
		expect(symbolText('MINUS')).toBe('\u2212');
		expect(symbolText('PLUS_WELLE')).toBe('+~');
		expect(symbolName('MINUS_WELLE')).toBe('Minus-Welle');
		expect(symbolName('PLUS_WELLE')).toBe('Plus-Welle');
		expect(['PLUS', 'PLUS_WELLE', 'WELLE', 'MINUS_WELLE', 'MINUS'].map((s) => symbolTone(s as never))).toEqual([
			'good',
			'good',
			'mid',
			'bad',
			'bad'
		]);
	});

	it('line comment counts', () => {
		expect(lineCommentsText(0)).toBe('');
		expect(lineCommentsText(1)).toBe('1 Zeilenkommentar im Code.');
		expect(lineCommentsText(2)).toBe('2 Zeilenkommentare im Code.');
	});

	it('hand-ins text', () => {
		expect(handInsText(16, 16, 0)).toBe('16 / 16');
		expect(handInsText(16, 16, 12)).toBe('16 / 16 \u00b7 \u{1F512} 12');
	});
});
