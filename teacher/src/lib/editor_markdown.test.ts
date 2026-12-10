// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { marked } from 'marked';
import { editorExtensions } from './editor_extensions.js';

function roundTrip(md: string): string {
	const el = document.createElement('div');
	const editor = new Editor({ element: el, extensions: editorExtensions(), content: md, contentType: 'markdown' });
	const out = editor.getMarkdown();
	editor.destroy();
	return out;
}

const examples = resolve(__dirname, '../../../examples');

describe('markdown round trip (no edits)', () => {
	// only the exercise folders (macOS puts a .DS_Store file next to them)
	const dirs = readdirSync(examples, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
	for (const dir of dirs) {
		it(`examples/${dir}/aufgabe.md`, () => {
			const md = readFileSync(resolve(examples, dir, 'aufgabe.md'), 'utf8');
			expect(roundTrip(md).trim()).toBe(md.trim());
		});
	}
	it('GFM table (columns get padded, then stable)', () => {
		const once = roundTrip('| a | b |\n| --- | --- |\n| 1 | 2 |').trim();
		expect(once).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
		expect(roundTrip(once).trim()).toBe(once);
	});
	it('known normalisations: bullet and emphasis style', () => {
		expect(roundTrip('* a\n* b\n\n__fett__ _schräg_').trim()).toBe('- a\n- b\n\n**fett** *schräg*');
	});
	it('creating the editor and setContent(emitUpdate: false) fire no update (an untouched text is never rewritten)', () => {
		let updates = 0;
		const editor = new Editor({ element: document.createElement('div'), extensions: editorExtensions(), content: '* a', contentType: 'markdown', onUpdate: () => updates++ });
		editor.commands.setContent('__b__', { contentType: 'markdown', emitUpdate: false });
		expect(updates).toBe(0);
		editor.commands.setContent('c', { contentType: 'markdown' });
		expect(updates).toBe(1);
		editor.destroy();
	});
	it('known loss: raw HTML keeps only its text', () => {
		expect(roundTrip('<div>x</div>').trim()).toBe('x');
	});
	it('inline formats and links', () => {
		const md = 'Ein **fetter** und *schräger* Text mit `code` und [Link](https://example.org).';
		expect(roundTrip(md).trim()).toBe(md);
	});
});

describe('paragraphs that start like Markdown blocks stay paragraphs', () => {
	const html = (text: string) => `<p>${text}</p>`;
	const fromHtml = (h: string) => {
		const editor = new Editor({ element: document.createElement('div'), extensions: editorExtensions(), content: h });
		const md = editor.getMarkdown();
		editor.destroy();
		return md.trim();
	};
	const markers = ['- x', '+ x', '* x', '1. x', '12) x', '# x', '###### x', '---', '___', '- - -', '-', '+', '1.', '===', '> x'];
	for (const text of markers) {
		it(`"${text}"`, () => {
			const md = fromHtml(html(text.replace('>', '&gt;')));
			// stays one paragraph in the editor after save + reload
			const editor = new Editor({ element: document.createElement('div'), extensions: editorExtensions(), content: md, contentType: 'markdown' });
			const doc = editor.getJSON();
			editor.destroy();
			expect(doc.content).toHaveLength(1);
			expect(doc.content![0]).toMatchObject({ type: 'paragraph', content: [{ type: 'text', text }] });
			expect(roundTrip(md).trim()).toBe(md); // stable
			// the student app's renderer (marked) gives the same text
			expect(marked.parse(md, { async: false })).toBe(`<p>${text.replace('>', '&gt;')}</p>\n`);
		});
	}
	it('also after a hard break, in the middle of a paragraph', () => {
		const md = fromHtml('<p>Kopf<br>- laenge : int<br>+ breite : int</p>');
		expect(md).toBe('Kopf  \n\\- laenge : int  \n\\+ breite : int');
		expect(marked.parse(md, { async: false })).toBe('<p>Kopf<br>- laenge : int<br>+ breite : int</p>\n');
	});
	it('text that only contains a marker is left alone', () => {
		expect(fromHtml('<p>a - b, 3.5 und 1.x, #tag, -5</p>')).toBe('a - b, 3.5 und 1.x, #tag, -5');
	});
	it('marked leaves real lists and headings alone', () => {
		expect(fromHtml('<ul><li>- x</li></ul>')).toBe('- \\- x');
		expect(fromHtml('<h1># x</h1>')).toBe('# # x');
	});
});
