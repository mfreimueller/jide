// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Editor } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import { editorExtensions } from './editor_extensions.js';
import { cleanWordHtml, docxToHtml, isMonospaceFont, wordClipboardToHtml } from './word_import.js';

const fixtures = resolve(__dirname, 'word_fixtures');

function docx(name: string): ArrayBuffer {
	const buf = readFileSync(resolve(fixtures, name));
	// built from the test environment's own ArrayBuffer (jsdom's global differs from the one behind a Node Buffer)
	const ab = new ArrayBuffer(buf.byteLength);
	new Uint8Array(ab).set(buf);
	return ab;
}

/** The real editor: HTML in, markdown out (what the teacher would save). */
function toMarkdown(html: string): string {
	const editor = new Editor({ element: document.createElement('div'), extensions: editorExtensions(), content: html });
	const md = editor.getMarkdown();
	editor.destroy();
	return md.trim();
}

async function fromDocx(name: string) {
	const r = await docxToHtml(docx(name));
	const c = cleanWordHtml(r.html);
	return { ...r, ...c, droppedImages: r.droppedImages + c.droppedImages, markdown: toMarkdown(c.html) };
}

const clean = (html: string) => cleanWordHtml(html).html;

const WORD_FORMATTED_MARKDOWN = [
	'# Überschrift 1',
	'',
	'## Überschrift 2',
	'',
	'- Element 1',
	'- Element 2',
	'',
	'1. Element',
	'2. Element',
	'',
	'```java',
	'int a = 3;',
	'int b = 4;',
	'System.out.println(a + b);',
	'```',
	'',
	'One word in `Courier` inside a sentence.'
].join('\n');

describe('fixtures through the whole pipeline (Word file → HTML → cleanup → Tiptap → markdown)', () => {
	it('word-formatiert.docx', async () => {
		const r = await fromDocx('word-formatiert.docx');
		expect(r.markdown).toBe(WORD_FORMATTED_MARKDOWN);
		expect(r.droppedImages).toBe(0);
		expect(r.codeBlocks).toBe(1);
		expect(r.messages).toEqual([]);
	});

	it('word-formatiert-clipboard.html (the same text copied from Word) gives the same markdown', () => {
		const clip = readFileSync(resolve(fixtures, 'word-formatiert-clipboard.html'), 'utf8');
		const normalized = wordClipboardToHtml(clip);
		expect(normalized).not.toBeNull();
		const c = cleanWordHtml(normalized!);
		expect(toMarkdown(c.html)).toBe(WORD_FORMATTED_MARKDOWN);
		expect(c.codeBlocks).toBe(1);
		expect(c.droppedImages).toBe(0);
	});

	it('bankkonten-gekuerzt.docx (PDF converted)', async () => {
		const r = await fromDocx('bankkonten-gekuerzt.docx');
		const md = r.markdown;
		expect(r.droppedImages).toBe(1);
		expect(r.unpackedTables).toBe(1); // the merged-cell table; the 2×3 table stays
		expect(md).not.toContain('Seite 1 von 2');
		expect(md).not.toMatch(/\t/);
		expect(md.split('\n').filter((l) => !l.startsWith('|')).join('\n')).not.toMatch(/\S {2,}\S/); // no runs of spaces inside lines
		// typed bullets → list items, marker gone
		expect(md).toContain('- **accountNumber** int: Identifiziert');
		expect(md).toContain('- **balance**: int: Kontostand (in Euro-Cents)');
		expect(md).not.toMatch(/^- -\s/m);
		// "Ban-" at the end of a table cell + "kAccountException" in the next paragraph
		expect(md).toContain('die **BankAccountException** geworfen');
		expect(md).not.toContain('Ban-');
		// hyphen kept where the next word starts upper case / mid-line hyphens untouched
		expect(md).toContain('Verwaltung-HashMap');
		expect(md).toContain('Refe-renz');
		expect(md).toContain('set/get-Methoden');
		// the simple table stays a table (first row → header row)
		// the lone "-" cells are gone, and with them the first column
		expect(md).toContain('| **bankAccounts** | HashMap &lt;Integer, BankAccount&gt; |\n| ---------------- | ------------------------------------ |\n| **customers**    | HashMap &lt;String, Customer&gt;     |');
		expect(md).not.toMatch(/^-\s*$/m);
		// Courier New IDs inside a sentence → inline code, not a code block
		expect(md).toContain('customerId: `„HAM100000“`');
		expect(md).not.toContain('```');
		// the merged table is in reading order as paragraphs
		const order = ['Der erste erzeugte Kunde', 'HAM100000', 'Der zweite erzeugte Kunde', 'WIL100001', '**lastname**'].map((s) => md.indexOf(s));
		expect(order.every((i) => i >= 0)).toBe(true);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});

	it('rechteck-gekuerzt.docx (PDF converted)', async () => {
		const r = await fromDocx('rechteck-gekuerzt.docx');
		const md = r.markdown;
		expect(r.droppedImages).toBe(0);
		expect(r.unpackedTables).toBe(0); // the UML box is a code block, not an unpacked table
		expect(r.codeBlocks).toBe(1);
		expect(md).not.toMatch(/\t/);
		expect(md.replace(/```[\s\S]*?```/g, '')).not.toMatch(/\S {2,}\S/); // (the UML code block keeps its spacing)
		// "Hinweise: <br>•Der Konstruktor …": split at the line break into a paragraph and a list
		expect(md).toContain('- Der Konstruktor soll die *set*-Methoden verwenden\n- *printInfo()* soll alle Informationen');
		expect(md).not.toContain('•Der');
		expect(md).toContain('Hinweise:\n\n- einen Überblick');
		// links kept; wrapped continuation lines stay in the same list item
		expect(md).toContain('[http://de.wikibooks.org/wiki/Java\\_Standard:\\_Primitive\\_Datentypen](http://de.wikibooks.org/wiki/Java_Standard:_Primitive_Datentypen)');
		expect(md).toMatch(/- einen Überblick der einfachen Datentypen von Java findet Ihr auf:  \n\[http/);
		// the UML box: one fence without a language, class name first, spacing inside the line kept
		expect(md).toContain('```\nRechteck\n- laenge : int\n- breite : int\n+ Rechteck()   ');
		expect(md).toContain('+ printInfo()\n```');
		expect(md).not.toContain('```java');
	});
});

describe('typed bullets', () => {
	it('paragraphs starting with a bullet character become one list', () => {
		expect(clean('<p>- a</p><p>• b</p><p>o c</p><p>– d</p><p>▪ e</p><p>\tf</p><p>·\tg</p>')).toBe(
			'<ul><li>a</li><li>b</li><li>c</li><li>d</li><li>e</li><li>f</li><li>g</li></ul>'
		);
	});
	it('a tab or a space after the marker is enough; the marker may sit before a formatted word', () => {
		expect(clean('<p>-\t<strong>x</strong> y</p>')).toBe('<ul><li><strong>x</strong> y</li></ul>');
	});
	it('the bullet characters • · ▪ need no whitespace (•Der Konstruktor)', () => {
		expect(clean('<p>•Der <em>x</em></p>')).toBe('<ul><li>Der <em>x</em></li></ul>');
	});
	it('a bullet after a line break splits the paragraph there; wrapped lines stay with their item', () => {
		expect(clean('<p>Hinweise: <br>•Eins<br>noch Eins<br>•Zwei</p>')).toBe(
			'<p>Hinweise:</p><ul><li>Eins<br>noch Eins</li><li>Zwei</li></ul>'
		);
	});
	it('bullet paragraphs after a split paragraph continue the same list', () => {
		expect(clean('<p>Kopf<br>• a</p><p>• b</p>')).toBe('<p>Kopf</p><ul><li>a</li><li>b</li></ul>');
	});
	it('text paragraphs between bullets make separate lists', () => {
		expect(clean('<p>- a</p><p>Text</p><p>- b</p>')).toBe('<ul><li>a</li></ul><p>Text</p><ul><li>b</li></ul>');
	});
	it('negative: a) / 1. / 1) stay text, a hyphen or o without whitespace is a word', () => {
		for (const t of ['a) Eins', '1. Eins', '1) Eins', '-5 Grad', 'oder so', 'Ofen', 'o-ring']) {
			expect(clean(`<p>${t}</p>`)).toBe(`<p>${t.trim()}</p>`);
		}
	});
	it('negative: a bullet in the middle of a line is not split', () => {
		expect(clean('<p>Satz. •Bitte auch</p>')).toBe('<p>Satz. •Bitte auch</p>');
	});
	it('unpacked table cells only treat unambiguous bullet characters as bullets (UML "- name : int" stays)', () => {
		const html = '<table><tr><td colspan="2"><p>- laenge : int<br>- breite : int</p><p>• Punkt</p></td></tr></table>';
		expect(clean(html)).toBe('<p>- laenge : int<br>- breite : int</p><ul><li>Punkt</li></ul>');
	});
});

describe('lines that are only a bullet character', () => {
	it('are dropped: whole paragraphs, <br>-separated lines, Symbol-font bullets', () => {
		expect(clean('<p>-</p><p>o</p><p>•</p><p>·</p><p>▪</p><p>\uF0B7</p><p>–</p><p> \t- </p><p>A</p>')).toBe('<p>A</p>');
		expect(clean('<p>-<br>x<br>-<br>y<br>-</p>')).toBe('<p>x<br>y</p>');
	});
	it('a bullet with text, or a word that merely starts with the letter, stays', () => {
		expect(clean('<p>o-ring</p><p>ok</p>')).toBe('<p>o-ring</p><p>ok</p>');
	});
});

describe('empty table columns', () => {
	const t = (rows: string[][]) => '<table>' + rows.map((r) => '<tr>' + r.map((c) => `<td><p>${c}</p></td>`).join('') + '</tr>').join('') + '</table>';
	it('a column empty in every row (header included, lone bullets count as empty) is removed', () => {
		expect(clean(t([['-', 'a', 'b'], ['-', 'c', 'd']]))).toBe('<table><tr><th><p>a</p></th><th><p>b</p></th></tr><tr><td><p>c</p></td><td><p>d</p></td></tr></table>');
	});
	it('a column with any content stays', () => {
		expect(clean(t([['', 'a'], ['x', 'b']]))).toBe('<table><tr><th></th><th><p>a</p></th></tr><tr><td><p>x</p></td><td><p>b</p></td></tr></table>');
	});
	it('one column left: handled like any one-column table (UML box → code, else stays a table)', () => {
		expect(clean(t([['-', 'A'], ['-', '- x']]))).toBe('<pre><code>A\n- x</code></pre>');
		expect(clean(t([['', 'a'], ['', 'b']]))).toBe('<table><tr><th><p>a</p></th></tr><tr><td><p>b</p></td></tr></table>');
	});
	it('a table with no content at all vanishes', () => {
		expect(clean('<p>x</p>' + t([['-', ''], ['', '']]))).toBe('<p>x</p>');
	});
});

describe('UML boxes', () => {
	const box = '<table><tr><td><p>Rechteck </p></td></tr><tr><td><p>- laenge : int <br>- breite : int</p></td></tr><tr><td><p>+ Rechteck()   // Standard</p><p>+ get() : int</p></td></tr></table>';
	it('a one-column table with members (+ - #) becomes ONE code block without language, lines in reading order', () => {
		const r = cleanWordHtml(box);
		expect(r.html).toBe('<pre><code>Rechteck\n- laenge : int\n- breite : int\n+ Rechteck()   // Standard\n+ get() : int</code></pre>');
		expect(r.codeBlocks).toBe(1);
		expect(r.unpackedTables).toBe(0);
	});
	it('the editor writes a fence without a language and reads it back unchanged', () => {
		const md = toMarkdown(clean(box));
		expect(md).toBe('```\nRechteck\n- laenge : int\n- breite : int\n+ Rechteck()   // Standard\n+ get() : int\n```');
		const editor = new Editor({ element: document.createElement('div'), extensions: editorExtensions(), content: md, contentType: 'markdown' });
		expect(editor.getMarkdown().trim()).toBe(md);
		expect(editor.getJSON().content?.[0]).toMatchObject({ type: 'codeBlock', attrs: { language: null } });
		editor.destroy();
	});
	it('# members count too; two boxes in a row stay two blocks; a Java block next to a box is not merged', () => {
		const b2 = '<table><tr><td>A</td></tr><tr><td># x</td></tr></table>';
		expect(clean(b2 + b2)).toBe('<pre><code>A\n# x</code></pre><pre><code>A\n# x</code></pre>');
		expect(clean('<pre>int a;</pre>' + b2)).toBe('<pre><code class="language-java">int a;</code></pre><pre><code>A\n# x</code></pre>');
	});
	it('negative: other one-column tables are unpacked as before', () => {
		// a member line without + - #, no member line at all, two columns
		expect(cleanWordHtml('<table><tr><td><p>A</p></td></tr><tr><td><p>x : int<br>y</p></td></tr></table>')).toMatchObject({ html: '<p>A</p><p>x : int<br>y</p>', unpackedTables: 1, codeBlocks: 0 });
		expect(cleanWordHtml('<table><tr><td><p>A<br>B</p></td></tr></table>')).toMatchObject({ html: '<p>A<br>B</p>', unpackedTables: 1 });
		expect(cleanWordHtml('<table><tr><td>A</td><td>B</td></tr><tr><td>- x</td><td>y<br>z</td></tr></table>').unpackedTables).toBe(1);
	});
});

describe('page numbers and empty paragraphs', () => {
	it('removes "Seite N von M" / "Page N of M" paragraphs only', () => {
		expect(clean('<p>A</p><p>Seite 1 von 2</p><p> page 3 of 10 </p><p>Seite 1 von 2 Text</p><p>Seite eins</p>')).toBe(
			'<p>A</p><p>Seite 1 von 2 Text</p><p>Seite eins</p>'
		);
	});
	it('removes empty paragraphs, whitespace-only paragraphs and leading / trailing line breaks', () => {
		expect(clean('<p></p><p> \t </p><p>&nbsp;</p><p><br>A<br></p><p><strong></strong></p>')).toBe('<p>A</p>');
	});
});

describe('whitespace', () => {
	it('tabs and runs of spaces become one space, lines are trimmed', () => {
		expect(clean('<p>\t a \t\t b    c <br>  d  e  </p>')).toBe('<p>a b c<br>d e</p>');
	});
	it('across inline elements', () => {
		expect(clean('<p>a <strong> b</strong>  c</p>')).toBe('<p>a <strong>b</strong> c</p>');
	});
	it('never inside code blocks or inline code', () => {
		expect(clean('<pre>if (a)  {\n\tb();\n}</pre>')).toBe('<pre><code class="language-java">if (a)  {\n\tb();\n}</code></pre>');
		expect(clean('<p>x  <code>a  b\tc</code>  y</p>')).toBe('<p>x <code>a  b\tc</code> y</p>');
	});
});

describe('hyphenated words', () => {
	it('rejoins across a paragraph break (lower case letter + hyphen, lower case start)', () => {
		expect(clean('<p>die Ban-</p><p>kAccountException geworfen</p>')).toBe('<p>die BankAccountException geworfen</p>');
	});
	it('rejoins across a line break and across inline elements', () => {
		expect(clean('<p>die <strong>Ban-</strong><br><strong>kAccount</strong> x</p>')).toBe(
			'<p>die <strong>Ban</strong><strong>kAccount</strong> x</p>'
		);
	});
	it('rejoins several lines in a row', () => {
		expect(clean('<p>Ver-<br>wal-<br>tung</p>')).toBe('<p>Verwaltung</p>');
	});
	it('rejoins after a table was unpacked', () => {
		expect(clean('<table><tr><td colspan="2"><p>die Ban-</p></td></tr></table><p>kAccount</p>')).toBe('<p>die BankAccount</p>');
	});
	it('negative: next line upper case, digit, or not a letter before the hyphen', () => {
		expect(clean('<p>Customer-</p><p>ID</p>')).toBe('<p>Customer-</p><p>ID</p>');
		expect(clean('<p>Teil A-</p><p>b</p>')).toBe('<p>Teil A-</p><p>b</p>');
		expect(clean('<p>x-<br>1</p>')).toBe('<p>x-<br>1</p>');
		expect(clean('<p>a -</p><p>b</p>')).toBe('<p>a -</p><p>b</p>');
	});
	it('negative: hyphens inside a line, double hyphen / dash at the end', () => {
		expect(clean('<p>Refe-renz und Verwaltung-HashMap</p>')).toBe('<p>Refe-renz und Verwaltung-HashMap</p>');
		expect(clean('<p>wort--</p><p>klein</p>')).toBe('<p>wort--</p><p>klein</p>');
	});
	it('negative: never in code', () => {
		expect(clean('<pre>a-\nb</pre>')).toBe('<pre><code class="language-java">a-\nb</code></pre>');
	});
});

describe('suspended hyphens (Ergänzungsstrich)', () => {
	it('"Ein-" + "und Ausgabe" is not joined (und / oder / bzw. / sowie), paragraphs and line breaks', () => {
		for (const w of ['und Ausgabe', 'oder Ausgabe', 'bzw. Ausgabe', 'sowie Ausgabe', 'und']) {
			expect(clean(`<p>Ein-</p><p>${w}</p>`)).toBe(`<p>Ein-</p><p>${w}</p>`);
			expect(clean(`<p>Ein-<br>${w}</p>`)).toBe(`<p>Ein-<br>${w}</p>`);
		}
	});
	it('a word that only starts with such letters is still joined ("Ver-" + "undefined")', () => {
		expect(clean('<p>Ver-</p><p>undefined</p>')).toBe('<p>Verundefined</p>');
		expect(clean('<p>Ver-<br>oderwald</p>')).toBe('<p>Veroderwald</p>');
	});
});

describe('tables', () => {
	it('a simple table stays; its first row becomes the header row', () => {
		const html = '<table><tr><td><p>a</p></td><td><p>b</p></td></tr><tr><td><p>1</p></td><td>2</td></tr></table>';
		const r = cleanWordHtml(html);
		expect(r.unpackedTables).toBe(0);
		expect(r.html).toBe('<table><tr><th><p>a</p></th><th><p>b</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>');
		expect(toMarkdown(r.html)).toBe('| a   | b   |\n| --- | --- |\n| 1   | 2   |');
	});
	it('rowspan / colspan unpacks the table in reading order', () => {
		const r = cleanWordHtml('<table><tr><td rowspan="2"><p>A</p></td><td><p>B</p></td></tr><tr><td><p>C</p></td></tr></table>');
		expect(r.unpackedTables).toBe(1);
		expect(r.html).toBe('<p>A</p><p>B</p><p>C</p>');
		expect(clean('<table><tr><td colspan="2"><p>A</p></td></tr></table>')).toBe('<p>A</p>');
	});
	it('a cell with several lines (<br>) or several paragraphs unpacks the table', () => {
		expect(cleanWordHtml('<table><tr><td><p>a<br>b</p></td></tr></table>')).toMatchObject({ html: '<p>a<br>b</p>', unpackedTables: 1 });
		expect(cleanWordHtml('<table><tr><td><p>a</p><p>b</p></td></tr></table>')).toMatchObject({ html: '<p>a</p><p>b</p>', unpackedTables: 1 });
	});
	it('rows with different numbers of cells unpack the table', () => {
		expect(cleanWordHtml('<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>')).toMatchObject({
			html: '<p>a</p><p>b</p><p>c</p>',
			unpackedTables: 1
		});
	});
	it('empty cells of an unpacked table vanish', () => {
		expect(clean('<table><tr><td colspan="2"><p>a</p></td></tr><tr><td><p></p></td><td><p>b</p></td></tr></table>')).toBe('<p>a</p><p>b</p>');
	});
	it('a table around the other tables: the nested one is handled on its own', () => {
		const r = cleanWordHtml('<table><tr><td><table><tr><td>x</td></tr></table></td></tr></table>');
		expect(r.unpackedTables).toBe(1);
		expect(r.html).toBe('<table><tr><th><p>x</p></th></tr></table>');
	});
});

describe('what the editor does not support', () => {
	it('pictures are removed and counted (img, VML shapes)', () => {
		const r = cleanWordHtml('<p>a<img src="data:image/png;base64,xx"></p><p><img src="x.png"></p><p><v:shape><v:imagedata src="y"></v:imagedata></v:shape>b</p>');
		expect(r.html).toBe('<p>a</p><p>b</p>');
		expect(r.droppedImages).toBe(3);
	});
	it('spans, underline, colours, fonts, classes are dropped; b/i become strong/em; links keep only href', () => {
		expect(clean('<p class="x" style="color:red"><span style="font-family:Arial"><b>a</b> <i>b</i> <u>c</u></span> <a href="https://x.org" target="_blank" class="y">l</a></p>')).toBe(
			'<p><strong>a</strong> <em>b</em> c <a href="https://x.org">l</a></p>'
		);
	});
	it('javascript: links lose the link', () => {
		expect(clean('<p><a href="javascript:alert(1)">x</a></p>')).toBe('<p>x</p>');
	});
	it('scripts, styles, comments are dropped', () => {
		expect(clean('<style>p{}</style><!-- c --><script>x()</script><p>a</p>')).toBe('<p>a</p>');
	});
	it('loose text and div become paragraphs; headings and lists stay', () => {
		expect(clean('loose<div>in div</div><h2>H</h2><ul><li>a</li></ul>')).toBe('<p>loose</p><p>in div</p><h2>H</h2><ul><li>a</li></ul>');
	});
});

describe('code blocks', () => {
	it('become <pre><code class="language-java">; consecutive ones are one block', () => {
		const r = cleanWordHtml('<pre>a</pre><pre>b<br>c</pre><p>text</p><pre>d</pre>');
		expect(r.html).toBe('<pre><code class="language-java">a\nb\nc</code></pre><p>text</p><pre><code class="language-java">d</code></pre>');
		expect(r.codeBlocks).toBe(2); // after merging
	});
	it('empty code blocks vanish', () => {
		expect(clean('<pre> \n </pre><p>a</p>')).toBe('<p>a</p>');
	});
	it('are written by the editor as a fenced java block', () => {
		expect(toMarkdown(clean('<pre>int a;</pre>'))).toBe('```java\nint a;\n```');
	});
});

describe('monospace fonts', () => {
	it('are recognised case-insensitively, quoted or not', () => {
		for (const f of ['Consolas', 'consolas', 'Courier', 'Courier New', '"Courier New"', 'Lucida Console', 'Menlo', 'Monaco', 'Source Code Pro', 'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Cascadia Mono', 'DejaVu Sans Mono', 'Liberation Mono']) {
			expect(isMonospaceFont(f), f).toBe(true);
		}
		for (const f of ['Calibri', 'Arial', 'Times New Roman', '', undefined, null]) expect(isMonospaceFont(f), String(f)).toBe(false);
	});
});

describe('Word clipboard HTML', () => {
	const wrap = (body: string) =>
		`<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><!--StartFragment-->${body}<!--EndFragment--></body></html>`;

	it('is detected; HTML from anywhere else gives null', () => {
		expect(wordClipboardToHtml('<p>plain</p>')).toBeNull();
		expect(wordClipboardToHtml('<meta charset="utf-8"><p style="color:red">from a web page</p>')).toBeNull();
		expect(wordClipboardToHtml(wrap('<p class=MsoNormal>x<o:p></o:p></p>'))).not.toBeNull();
		expect(wordClipboardToHtml('<p style="mso-margin-top-alt:auto">x</p>')).not.toBeNull();
	});
	it('only the fragment is used', () => {
		const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><title>T</title></head><body>before<!--StartFragment--><p class=MsoNormal>in</p><!--EndFragment-->after</body></html>`;
		expect(clean(wordClipboardToHtml(html)!)).toBe('<p>in</p>');
	});
	it('conditional comments and <o:p> are dropped', () => {
		const html = wrap('<p class=MsoNormal>a<!--[if gte vml 1]><v:shape>pic</v:shape><![endif]--><o:p></o:p></p>');
		expect(clean(wordClipboardToHtml(html)!)).toBe('<p>a</p>');
	});
	it('a picture (<![if !vml]><img>) is counted by the cleanup', () => {
		const html = wrap('<p class=MsoNormal><![if !vml]><img width=10 src="file:///x.png"><![endif]></p><p class=MsoNormal>t</p>');
		const r = cleanWordHtml(wordClipboardToHtml(html)!);
		expect(r.droppedImages).toBe(1);
		expect(r.html).toBe('<p>t</p>');
	});
	const li = (cls: string, id: string, level: number, marker: string, text: string) =>
		`<p class=${cls} style='text-indent:-18.0pt;mso-list:${id} level${level} lfo1'><![if !supportLists]><span style='font-family:Symbol'><span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;&nbsp;</span></span></span><![endif]>${text}<o:p></o:p></p>`;
	it('list paragraphs become ul / ol by the fake marker; lists are told apart by their id', () => {
		const html = wrap(li('MsoListParagraph', 'l0', 1, '·', 'a') + li('MsoListParagraph', 'l0', 1, '·', 'b') + li('MsoListParagraph', 'l1', 1, '1.', 'c') + li('MsoListParagraph', 'l1', 1, '2.', 'd'));
		expect(clean(wordClipboardToHtml(html)!)).toBe('<ul><li>a</li><li>b</li></ul><ol><li>c</li><li>d</li></ol>');
	});
	it('letters and roman numerals as markers make an ordered list, "o" and "§" a bulleted one', () => {
		expect(clean(wordClipboardToHtml(wrap(li('M', 'l2', 1, 'a)', 'x')))!)).toBe('<ol><li>x</li></ol>');
		expect(clean(wordClipboardToHtml(wrap(li('M', 'l3', 1, 'o', 'x')))!)).toBe('<ul><li>x</li></ul>');
		expect(clean(wordClipboardToHtml(wrap(li('M', 'l4', 1, '§', 'x')))!)).toBe('<ul><li>x</li></ul>');
	});
	it('a deeper level nests', () => {
		const html = wrap(li('M', 'l0', 1, '·', 'a') + li('M', 'l0', 2, 'o', 'a1') + li('M', 'l0', 1, '·', 'b'));
		expect(clean(wordClipboardToHtml(html)!)).toBe('<ul><li><p>a</p><ul><li>a1</li></ul></li><li>b</li></ul>');
	});
	it('a list after an unrelated paragraph starts a new list', () => {
		const html = wrap(li('M', 'l0', 1, '·', 'a') + '<p class=MsoNormal>mid</p>' + li('M', 'l0', 1, '·', 'b'));
		expect(clean(wordClipboardToHtml(html)!)).toBe('<ul><li>a</li></ul><p>mid</p><ul><li>b</li></ul>');
	});
	it('paragraphs entirely in a monospace font become one code block (line breaks inside Word source are not content)', () => {
		const html = wrap(
			"<p class=MsoNormal><span style='font-family:Consolas'>int a = 3;<o:p></o:p></span></p>\n<p class=MsoNormal><span style='font-family:Consolas'>foo(a +\nb);<o:p></o:p></span></p>"
		);
		expect(clean(wordClipboardToHtml(html)!)).toBe('<pre><code class="language-java">int a = 3;\nfoo(a + b);</code></pre>');
	});
	it('a code block is separated by a normal paragraph', () => {
		const html = wrap(
			"<p><span style='font-family:Consolas'>a</span></p><p class=MsoNormal>text</p><p><span style='font-family:\"Courier New\",monospace'>b</span></p>"
		);
		expect(clean(wordClipboardToHtml(html)!)).toBe('<pre><code class="language-java">a</code></pre><p>text</p><pre><code class="language-java">b</code></pre>');
	});
	it('a monospace word inside a sentence becomes inline code; a mixed paragraph is not code', () => {
		const html = wrap("<p>One <span style='font-family:\"Courier New\"'>Courier</span> word and <span style='font-family:Consolas'>x</span></p>");
		expect(clean(wordClipboardToHtml(html)!)).toBe('<p>One <code>Courier</code> word and <code>x</code></p>');
	});
	it('font-family on the paragraph itself counts', () => {
		expect(clean(wordClipboardToHtml(wrap("<p class=MsoNormal style='font-family:Consolas'>x</p>"))!)).toBe('<pre><code class="language-java">x</code></pre>');
	});
});

describe('docxToHtml', () => {
	it('a broken file rejects', async () => {
		await expect(docxToHtml(new ArrayBuffer(8))).rejects.toThrow();
	});
	it('monospace paragraphs: consecutive ones are one <pre> before cleanup, runs inside text are <code>', async () => {
		const r = await docxToHtml(docx('word-formatiert.docx'));
		expect(r.html).toContain('<pre>int a = 3;\nint b = 4;\nSystem.out.println(a + b);</pre>');
		expect(r.html).toContain('<p>One word in <code>Courier</code> inside a sentence.</p>');
		expect(r.droppedImages).toBe(0);
	});
	it('pictures are counted and never embedded', async () => {
		const r = await docxToHtml(docx('bankkonten-gekuerzt.docx'));
		expect(r.droppedImages).toBe(1);
		expect(r.html).not.toContain('<img');
		expect(r.html).not.toContain('base64');
	});
	it('mammoth warnings are passed on', async () => {
		const r = await docxToHtml(docx('rechteck-gekuerzt.docx'));
		expect(r.messages.length).toBeGreaterThan(0);
	});
});
