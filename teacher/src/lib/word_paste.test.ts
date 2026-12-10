// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { transformWordPaste } from './word_paste.js';

describe('transformWordPaste', () => {
	it('Word clipboard HTML is cleaned and reports the counts', () => {
		const clip = readFileSync(resolve(__dirname, 'word_fixtures', 'word-formatiert-clipboard.html'), 'utf8');
		let stats: unknown;
		const out = transformWordPaste(clip, (s) => (stats = s));
		expect(out).toContain('<h1>Überschrift 1</h1>');
		expect(out).toContain('<pre>');
		expect(out).not.toMatch(/mso-|MsoNormal|<o:p>/);
		expect(stats).toMatchObject({ droppedImages: 0, codeBlocks: 1 });
	});

	it('HTML from anywhere else is returned untouched and reports nothing', () => {
		const html = '<meta charset="utf-8"><p style="color:red">from a web page</p><img src="x.png">';
		let called = false;
		expect(transformWordPaste(html, () => (called = true))).toBe(html);
		expect(called).toBe(false);
	});
});
