// Word → assignment text (stage B of M21). Three entry points share one cleanup (`cleanWordHtml`):
//   docxToHtml          .docx file → HTML (mammoth), monospace runs/paragraphs marked as code
//   wordClipboardToHtml Word's text/html clipboard flavour → plain HTML (null for HTML from anywhere else)
//   cleanWordHtml       HTML → only what aufgabe.md / the Tiptap editor supports
// Browser code (DOMParser); the unit tests run it in jsdom.
// mammoth is loaded with a dynamic import inside `docxToHtml` only, so the Word clipboard path (a paste in the editor)
// and `cleanWordHtml` do not pull its ~300 kB into the editor chunk.

/** Fonts that mark text as code (compared lower case, exact name). */
const MONOSPACE_FONTS = new Set([
	'consolas',
	'courier',
	'courier new',
	'lucida console',
	'menlo',
	'monaco',
	'source code pro',
	'jetbrains mono',
	'fira code',
	'cascadia code',
	'cascadia mono',
	'dejavu sans mono',
	'liberation mono'
]);

export function isMonospaceFont(name: string | undefined | null): boolean {
	if (!name) return false;
	return MONOSPACE_FONTS.has(name.trim().replace(/^["']|["']$/g, '').toLowerCase());
}

/** First family of a CSS font-family list (`"Courier New", monospace` → `Courier New`). */
function firstFontFamily(css: string): string {
	const first = css.split(',')[0] ?? '';
	return first.trim().replace(/^["']|["']$/g, '');
}

export interface DocxResult {
	html: string;
	droppedImages: number;
	messages: string[];
}

// --- docx (mammoth) -------------------------------------------------------------------------------------------------

const CODE_PARAGRAPH = 'Code';
const CODE_RUN = 'InlineCode';
const STYLE_MAP = [`p[style-name='${CODE_PARAGRAPH}'] => pre:separator('\\n')`, `r[style-name='${CODE_RUN}'] => code`];

/** mammoth document element (loosely typed: its typings declare `any`). */
interface DocElement {
	type: string;
	children?: DocElement[];
	font?: string;
	value?: string;
	numbering?: unknown;
	styleId?: string | null;
	styleName?: string | null;
	[key: string]: unknown;
}

/** Runs of a paragraph that carry text (descends into hyperlinks), ignoring runs with only tabs/breaks. */
function textRuns(el: DocElement): DocElement[] {
	const out: DocElement[] = [];
	for (const child of el.children ?? []) {
		if (child.type === 'run') {
			if (hasText(child)) out.push(child);
		} else if (child.children) {
			out.push(...textRuns(child));
		}
	}
	return out;
}

function hasText(el: DocElement): boolean {
	if (el.type === 'text') return typeof el.value === 'string' && el.value.trim() !== '';
	return (el.children ?? []).some(hasText);
}

function markMonospace(el: DocElement): DocElement {
	if (el.type === 'paragraph') {
		const runs = textRuns(el);
		const allMono = runs.length > 0 && runs.every((r) => isMonospaceFont(r.font));
		if (allMono && !el.numbering) {
			return { ...el, styleId: CODE_PARAGRAPH, styleName: CODE_PARAGRAPH };
		}
	}
	if (el.type === 'run' && isMonospaceFont(el.font) && hasText(el)) {
		return { ...el, styleId: CODE_RUN, styleName: CODE_RUN };
	}
	if (el.children) return { ...el, children: el.children.map(markMonospace) };
	return el;
}

export async function docxToHtml(data: ArrayBuffer): Promise<DocxResult> {
	// The prebuilt browser bundle: unlike the package entry it reads `{ arrayBuffer }` without Node's fs/zip modules and
	// is the same file in the app build and in the tests.
	const { default: mammoth } = await import('mammoth/mammoth.browser.min.js');
	let droppedImages = 0;
	const result = await mammoth.convertToHtml(
		{ arrayBuffer: data },
		{
			styleMap: STYLE_MAP,
			transformDocument: markMonospace,
			// mammoth wants an <img>; the converter returns nothing instead, so no picture is ever embedded.
			convertImage: (async (_image: unknown) => {
				droppedImages++;
				return [];
			}) as unknown as never
		}
	);
	return { html: result.value, droppedImages, messages: result.messages.map((m) => m.message) };
}

export interface ImportStats {
	droppedImages: number;
	codeBlocks: number;
	unpackedTables: number;
}

/** A .docx file all the way to editor HTML: mammoth, then the shared cleanup; picture counts of both steps added. */
export async function importDocx(data: ArrayBuffer): Promise<{ html: string } & ImportStats> {
	const r = await docxToHtml(data);
	const c = cleanWordHtml(r.html);
	return { html: c.html, droppedImages: r.droppedImages + c.droppedImages, codeBlocks: c.codeBlocks, unpackedTables: c.unpackedTables };
}

// --- shared DOM helpers ---------------------------------------------------------------------------------------------

function parseBody(html: string): HTMLElement {
	return new DOMParser().parseFromString(`<!DOCTYPE html><html><body>${html}</body></html>`, 'text/html').body;
}

const BLOCK_TAGS = new Set([
	'p',
	'div',
	'h1',
	'h2',
	'h3',
	'h4',
	'h5',
	'h6',
	'ul',
	'ol',
	'li',
	'pre',
	'table',
	'thead',
	'tbody',
	'tfoot',
	'tr',
	'td',
	'th',
	'blockquote',
	'hr'
]);

function tag(node: Node): string {
	return node.nodeType === 1 ? (node as Element).tagName.toLowerCase() : '';
}

function isBlock(node: Node): boolean {
	return BLOCK_TAGS.has(tag(node));
}

function unwrap(el: Element): void {
	const parent = el.parentNode;
	if (!parent) return;
	while (el.firstChild) parent.insertBefore(el.firstChild, el);
	parent.removeChild(el);
}

function inCode(node: Node): boolean {
	for (let n: Node | null = node.parentNode; n; n = n.parentNode) {
		const t = tag(n);
		if (t === 'code' || t === 'pre') return true;
	}
	return false;
}

function textNodes(root: Node): Text[] {
	const out: Text[] = [];
	const walk = (n: Node) => {
		for (let c = n.firstChild; c; c = c.nextSibling) {
			if (c.nodeType === 3) out.push(c as Text);
			else walk(c);
		}
	};
	walk(root);
	return out;
}

// --- cleanup --------------------------------------------------------------------------------------------------------

export interface CleanResult {
	html: string;
	droppedImages: number;
	codeBlocks: number;
	unpackedTables: number;
}

/** Marker characters of typed bullets; the first group needs whitespace after it, the second does not (`•Der …`). */
const BULLET_NEEDS_SPACE = '-–o';
const BULLET_ALWAYS = '•·▪';
const BULLET_RE = new RegExp(`^[ \\t\\u00a0]*(?:([${BULLET_ALWAYS}])|([${BULLET_NEEDS_SPACE}])(?=[ \\t\\u00a0]))[ \\t\\u00a0]*`);
const PAGE_RE = /^(?:seite|page)\s+\d+\s+(?:von|of)\s+\d+$/i;

export function cleanWordHtml(html: string): CleanResult {
	const body = parseBody(html);
	const stats = { droppedImages: 0, unpackedTables: 0 };

	removeJunk(body, stats);
	simplifyInline(body);
	normalizeBlocks(body);
	handleTables(body, stats);
	normalizeBlocks(body); // table cells may have exposed loose inline content
	convertCodeBlocks(body);
	dropLoneBullets(body);
	dropEmptyColumns(body);
	typedBullets(body);
	body.querySelectorAll('[data-from-table]').forEach((e) => e.removeAttribute('data-from-table'));
	normalizeWhitespace(body);
	removeEmpty(body);
	removePageNumbers(body);
	joinHyphenated(body);
	mergeCodeSiblings(body);
	body.querySelectorAll('[data-plain]').forEach((e) => e.removeAttribute('data-plain'));
	removeEmpty(body);

	return { html: body.innerHTML, ...stats, codeBlocks: body.querySelectorAll('pre').length };
}

/** Comments, scripts, styles, `<o:p>`, pictures (counted). */
function removeJunk(body: HTMLElement, stats: { droppedImages: number }): void {
	const walker = body.ownerDocument.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
	const comments: Node[] = [];
	while (walker.nextNode()) comments.push(walker.currentNode);
	comments.forEach((c) => c.parentNode?.removeChild(c));
	body.querySelectorAll('script, style, xml, meta, link, title, head').forEach((e) => e.remove());
	body.querySelectorAll('img, svg, picture, canvas, object, embed').forEach((e) => {
		stats.droppedImages++;
		e.remove();
	});
	// VML pictures (`<v:imagedata>` inside a `<v:shape>`) – count the shape once
	body.querySelectorAll('v\\:shape, v\\:imagedata').forEach((e) => {
		if (!e.closest('v\\:shape') || tag(e) === 'v:shape') {
			stats.droppedImages++;
			e.remove();
		}
	});
	body.querySelectorAll('o\\:p').forEach(unwrap);
}

const KEEP_INLINE = new Set(['a', 'strong', 'em', 'code', 'br']);
const INLINE_MAP: Record<string, string> = { b: 'strong', i: 'em', cite: 'em' };

/** Only bold, italic, code, links and hard breaks stay; every other inline element is unwrapped. */
function simplifyInline(body: HTMLElement): void {
	const all = [...body.querySelectorAll('*')];
	for (const el of all) {
		const t = tag(el);
		if (BLOCK_TAGS.has(t) || KEEP_INLINE.has(t)) continue;
		const mapped = INLINE_MAP[t];
		if (mapped) {
			const repl = el.ownerDocument.createElement(mapped);
			while (el.firstChild) repl.appendChild(el.firstChild);
			el.replaceWith(repl);
		} else {
			unwrap(el);
		}
	}
	for (const a of body.querySelectorAll('a')) {
		const href = a.getAttribute('href');
		for (const attr of [...a.attributes]) a.removeAttribute(attr.name);
		if (href && !/^\s*javascript:/i.test(href)) a.setAttribute('href', href);
		else unwrap(a);
	}
	for (const el of body.querySelectorAll('*')) {
		if (tag(el) === 'a') continue;
		const span = tag(el) === 'td' || tag(el) === 'th'; // handleTables needs these, then removes them
		for (const attr of [...el.attributes]) {
			if (!(span && (attr.name === 'colspan' || attr.name === 'rowspan'))) el.removeAttribute(attr.name);
		}
	}
}

/**
 * Puts loose inline content (text directly in body / div / li / td) into `<p>` and unwraps `div` / `blockquote`, so every
 * block has either block children or inline children.
 */
function normalizeBlocks(root: HTMLElement): void {
	const doc = root.ownerDocument;
	// deepest first: a div with block children disappears, a div with only inline content is a paragraph
	for (const el of [...root.querySelectorAll('div, blockquote')].reverse()) {
		if ([...el.childNodes].some(isBlock)) {
			wrapLooseInline(el as HTMLElement);
			unwrap(el);
		} else {
			const p = doc.createElement('p');
			while (el.firstChild) p.appendChild(el.firstChild);
			el.replaceWith(p);
		}
	}
	const containers = [root, ...root.querySelectorAll('li, td, th')];
	for (const c of containers) wrapLooseInline(c as HTMLElement);
}

const WRAP_CONTAINERS = new Set(['body', 'li', 'td', 'th', 'div', 'blockquote']);
function wrapLooseInline(container: HTMLElement): void {
	if (!WRAP_CONTAINERS.has(tag(container))) return;
	const hasBlock = [...container.childNodes].some(isBlock);
	// li with only inline content: leave (the editor wraps it); mixed content: wrap each inline run
	if (!hasBlock && tag(container) !== 'body') return;
	let run: Node[] = [];
	const flush = () => {
		if (!run.length) return;
		const hasContent = run.some((n) => n.nodeType === 1 || (n.textContent ?? '').trim() !== '');
		if (hasContent) {
			const p = container.ownerDocument.createElement('p');
			container.insertBefore(p, run[0]!);
			run.forEach((n) => p.appendChild(n));
		} else {
			run.forEach((n) => n.parentNode?.removeChild(n));
		}
		run = [];
	};
	for (const n of [...container.childNodes]) {
		if (isBlock(n)) flush();
		else run.push(n);
	}
	flush();
}

// --- tables ---------------------------------------------------------------------------------------------------------

function cellIsSimple(cell: Element): boolean {
	if ((cell.getAttribute('rowspan') ?? '1') !== '1' || (cell.getAttribute('colspan') ?? '1') !== '1') return false;
	if (cell.querySelector('br, table, ul, ol, pre, h1, h2, h3, h4, h5, h6')) return false;
	const blocks = [...cell.children].filter((c) => tag(c) === 'p');
	return blocks.length <= 1 && [...cell.children].every((c) => tag(c) === 'p' || !isBlock(c));
}

function tableIsSimple(table: Element): boolean {
	const rows = [...table.querySelectorAll('tr')];
	if (rows.length === 0 || table.querySelector('table table')) return false;
	const widths = new Set<number>();
	for (const row of rows) {
		const cells = [...row.children].filter((c) => tag(c) === 'td' || tag(c) === 'th');
		widths.add(cells.length);
		if (cells.length === 0 || !cells.every(cellIsSimple)) return false;
	}
	return widths.size === 1;
}

/** Lines of a one-column table in reading order (one per paragraph / `<br>`), trimmed at both ends, inner spacing kept. */
function umlBoxLines(table: Element): string[] | null {
	const rows = [...table.querySelectorAll('tr')];
	if (rows.length === 0 || table.querySelector('table table, ul, ol, pre')) return null;
	const lines: string[] = [];
	for (const row of rows) {
		const cells = [...row.children].filter((c) => tag(c) === 'td' || tag(c) === 'th');
		if (cells.length !== 1) return null;
		const blocks = [...cells[0]!.children].some(isBlock) ? [...cells[0]!.children] : [cells[0]!];
		for (const block of blocks) {
			for (const line of splitLines(block)) {
				const text = lineText(line).replace(/\u00a0/g, ' ').trim();
				if (text !== '') lines.push(text);
			}
		}
	}
	// class name first, then only UML members (+ public, - private, # protected)
	if (lines.length < 2 || !lines.slice(1).every((l) => /^[-+#]/.test(l))) return null;
	return lines;
}

function handleTables(body: HTMLElement, stats: { unpackedTables: number }): void {
	for (const table of [...body.querySelectorAll('table')]) {
		if (!table.isConnected) continue;
		const uml = umlBoxLines(table);
		if (uml) {
			const pre = table.ownerDocument.createElement('pre');
			pre.setAttribute('data-plain', ''); // a UML box is no Java: fence without a language
			pre.textContent = uml.join('\n');
			table.replaceWith(pre);
			continue;
		}
		if (tableIsSimple(table)) {
			keepTable(table);
		} else {
			unpackTable(table);
			stats.unpackedTables++;
		}
	}
	for (const el of body.querySelectorAll('td, th')) {
		el.removeAttribute('colspan');
		el.removeAttribute('rowspan');
	}
}

/** Rebuilds a simple table as `<table><tr>…` with the first row as header (GFM needs one). */
function keepTable(table: Element): void {
	const doc = table.ownerDocument;
	const rows = [...table.querySelectorAll('tr')];
	const out = doc.createElement('table');
	rows.forEach((row, i) => {
		const tr = doc.createElement('tr');
		for (const cell of [...row.children]) {
			const c = doc.createElement(i === 0 ? 'th' : 'td');
			const p = doc.createElement('p');
			const src = cell.querySelector('p') ?? cell;
			while (src.firstChild) p.appendChild(src.firstChild);
			c.appendChild(p);
			tr.appendChild(c);
		}
		out.appendChild(tr);
	});
	table.replaceWith(out);
}

/** Replaces a table by its cell contents in reading order (row by row, cell by cell). */
function unpackTable(table: Element): void {
	const doc = table.ownerDocument;
	const frag = doc.createDocumentFragment();
	for (const cell of [...table.querySelectorAll('td, th')].filter((c) => c.closest('table') === table)) {
		// a nested table moves out as it is and is handled on its own (handleTables visits it afterwards)
		const marker = doc.createElement('p');
		marker.setAttribute('data-from-table', '');
		for (const n of [...cell.childNodes]) {
			if (isBlock(n)) {
				if (marker.firstChild) {
					frag.appendChild(marker.cloneNode(true));
					marker.textContent = '';
				}
				(n as Element).setAttribute?.('data-from-table', '');
				frag.appendChild(n);
			} else {
				marker.appendChild(n);
			}
		}
		if (marker.firstChild) frag.appendChild(marker.cloneNode(true));
	}
	table.replaceWith(frag);
}

// --- code blocks ----------------------------------------------------------------------------------------------------

/** `<pre>text</pre>` → `<pre><code class="language-java">text</code></pre>` (what the Tiptap code block parses). */
function convertCodeBlocks(body: HTMLElement): void {
	const doc = body.ownerDocument;
	for (const pre of [...body.querySelectorAll('pre')]) {
		for (const br of pre.querySelectorAll('br')) br.replaceWith(doc.createTextNode('\n'));
		const text = (pre.textContent ?? '').replace(/ /g, ' ').replace(/\s+$/, '');
		if (text.trim() === '') {
			pre.remove();
			continue;
		}
		const code = doc.createElement('code');
		if (!pre.hasAttribute('data-plain')) code.className = 'language-java';
		code.textContent = text;
		const fresh = doc.createElement('pre');
		if (pre.hasAttribute('data-plain')) fresh.setAttribute('data-plain', '');
		fresh.appendChild(code);
		pre.replaceWith(fresh);
	}
}

/** Consecutive code blocks (as a Word copy might produce them) become one. */
function mergeCodeSiblings(body: HTMLElement): void {
	for (const pre of [...body.querySelectorAll('pre')]) {
		let next = pre.nextElementSibling;
		while (next && tag(next) === 'pre' && !pre.hasAttribute('data-plain') && !next.hasAttribute('data-plain') && !textBetweenIsText(pre, next)) {
			pre.firstElementChild!.textContent += '\n' + next.textContent;
			next.remove();
			next = pre.nextElementSibling;
		}
	}
}
function textBetweenIsText(a: Node, b: Node): boolean {
	for (let n = a.nextSibling; n && n !== b; n = n.nextSibling) if (n.nodeType === 3 && (n.textContent ?? '').trim()) return true;
	return false;
}

// --- typed bullets --------------------------------------------------------------------------------------------------

/** Splits a paragraph's child nodes into lines at `<br>`. */
function splitLines(p: Element): Node[][] {
	const lines: Node[][] = [[]];
	for (const n of [...p.childNodes]) {
		if (tag(n) === 'br') lines.push([]);
		else lines[lines.length - 1]!.push(n);
	}
	return lines;
}

function lineText(nodes: Node[]): string {
	return nodes.map((n) => n.textContent ?? '').join('');
}

/** True if the line starts with a typed bullet. `strict`: only unambiguous bullet characters (UML boxes use `- name : int`). */
function bulletOf(nodes: Node[], strict: boolean): boolean {
	const m = BULLET_RE.exec(lineText(nodes));
	if (!m) return false;
	if (strict && !m[1]) return false;
	return lineText(nodes).slice(m[0].length).trim() !== '' || !!m[1];
}

/** Removes the leading bullet (and the whitespace after it) from the text nodes of a line. */
function stripBullet(nodes: Node[]): void {
	let toRemove = BULLET_RE.exec(lineText(nodes))![0].length;
	for (const t of nodes.flatMap((n) => (n.nodeType === 3 ? [n as Text] : textNodes(n)))) {
		if (toRemove <= 0) break;
		const data = t.data;
		if (data.length <= toRemove) {
			toRemove -= data.length;
			t.data = '';
		} else {
			t.data = data.slice(toRemove);
			toRemove = 0;
		}
	}
}

/** A column that is empty in every row (header included) goes; one column left is treated like any one-column table. */
function dropEmptyColumns(body: HTMLElement): void {
	const doc = body.ownerDocument;
	for (const table of [...body.querySelectorAll('table')]) {
		const rows = [...table.querySelectorAll('tr')].map((r) => [...r.children].filter((c) => tag(c) === 'td' || tag(c) === 'th'));
		const width = rows[0]?.length ?? 0;
		if (width === 0 || rows.some((r) => r.length !== width)) continue;
		const empty = Array.from({ length: width }, (_, i) => rows.every((r) => (r[i]!.textContent ?? '').trim() === ''));
		if (!empty.some(Boolean)) continue;
		rows.forEach((r) => r.forEach((c, i) => empty[i] && c.remove()));
		const left = empty.filter((e) => !e).length;
		if (left === 0) {
			table.remove();
		} else if (left === 1) {
			const lines = umlBoxLines(table);
			if (lines) {
				const pre = doc.createElement('pre');
				pre.setAttribute('data-plain', '');
				const code = doc.createElement('code');
				code.textContent = lines.join('\n');
				pre.appendChild(code);
				table.replaceWith(pre);
			}
		}
	}
}

const LONE_BULLET = new RegExp(`^[\\s\\u00a0]*[${BULLET_NEEDS_SPACE}${BULLET_ALWAYS}][\\s\\u00a0]*$`);

/** Lines (paragraphs, or `<br>`-separated lines) that are nothing but a bullet character are leftovers of a PDF conversion. */
function dropLoneBullets(body: HTMLElement): void {
	for (const p of [...body.querySelectorAll('p')]) {
		if (p.closest('pre')) continue;
		const lines = splitLines(p);
		if (!lines.some((l) => LONE_BULLET.test(lineText(l)))) continue;
		const keep = lines.filter((l) => !LONE_BULLET.test(lineText(l)));
		while (p.firstChild) p.removeChild(p.firstChild);
		const doc = p.ownerDocument;
		keep.forEach((l, i) => {
			if (i > 0) p.appendChild(doc.createElement('br'));
			l.forEach((n) => p.appendChild(n));
		});
	}
}

function typedBullets(body: HTMLElement): void {
	const doc = body.ownerDocument;
	const paragraphs = [...body.querySelectorAll('p')].filter(
		(p) => !p.closest('li, td, th, pre') && p.parentElement === body
	);
	let previousList = null as HTMLElement | null;
	for (const p of paragraphs) {
		const strict = p.hasAttribute('data-from-table');
		const lines = splitLines(p);
		if (!lines.some((l) => bulletOf(l, strict))) {
			previousList = null;
			continue;
		}
		const frag = doc.createDocumentFragment();
		let list = null as HTMLElement | null;
		let item = null as HTMLElement | null;
		let lead = null as HTMLElement | null;
		const append = (target: HTMLElement, nodes: Node[]) => {
			if (target.firstChild) target.appendChild(doc.createElement('br'));
			nodes.forEach((n) => target.appendChild(n));
		};
		for (const line of lines) {
			if (bulletOf(line, strict)) {
				stripBullet(line);
				if (!list) {
					// consecutive bullet paragraphs form one list
					list = previousList && previousList.nextSibling === p ? previousList : doc.createElement('ul');
				}
				item = doc.createElement('li');
				append(item, line);
				list.appendChild(item);
				lead = null;
			} else if (item) {
				append(item, line); // wrapped continuation line of the bullet before it
			} else {
				if (!lead) {
					lead = doc.createElement('p');
					frag.appendChild(lead);
				}
				append(lead, line);
			}
		}
		if (list && !list.parentNode) frag.appendChild(list);
		p.replaceWith(frag);
		previousList = list;
	}
}

// --- whitespace -----------------------------------------------------------------------------------------------------

/**
 * Tabs and runs of spaces → one space, trimmed at the start and end of every line (a line ends at a block end or `<br>`).
 * Text in code is left alone.
 */
function normalizeWhitespace(body: HTMLElement): void {
	const blocks = [...body.querySelectorAll('p, li, td, th, h1, h2, h3, h4, h5, h6')].filter((b) => !b.closest('pre'));
	for (const block of blocks) {
		if ([...block.children].some((c) => isBlock(c))) continue; // container (li with p, td with p): its children are handled
		let afterSpace = true; // at a line start or right after a space: a further space is dropped
		const all = collectLineItems(block);
		for (const item of all) {
			if (item === 'br') {
				afterSpace = true;
				continue;
			}
			if (inCode(item)) {
				afterSpace = false;
				continue;
			}
			let s = item.data.replace(/[ \t\r\n\u00a0\f\v]+/g, ' ');
			if (afterSpace) s = s.replace(/^ /, '');
			if (s !== '') afterSpace = s.endsWith(' ');
			item.data = s;
		}
		// trailing spaces at every line end
		let lastText: Text | null = null;
		for (const item of [...all, 'br' as const]) {
			if (item === 'br') {
				if (lastText) lastText.data = lastText.data.replace(/ $/, '');
				lastText = null;
			} else if (item.nodeType === 3 && !inCode(item)) {
				if (item.data !== '') lastText = item as Text;
			} else {
				lastText = null; // code text ends a "line" of plain text: the space before it is meaningful
			}
		}
	}
}

/** Text nodes and `br` markers of a block in document order. */
function collectLineItems(block: Element): (Text | 'br')[] {
	const out: (Text | 'br')[] = [];
	const walk = (n: Node) => {
		for (let c = n.firstChild; c; c = c.nextSibling) {
			if (c.nodeType === 3) out.push(c as Text);
			else if (tag(c) === 'br') out.push('br');
			else walk(c);
		}
	};
	walk(block);
	return out;
}

// --- empties, page numbers ------------------------------------------------------------------------------------------

function isEmptyInline(el: Element): boolean {
	return (el.textContent ?? '').trim() === '' && !el.querySelector('br, img');
}

function removeEmpty(body: HTMLElement): void {
	// empty inline elements (`<strong></strong>`, `<code> </code>` → their whitespace stays as plain text)
	for (const el of [...body.querySelectorAll('strong, em, a, code')]) {
		if (tag(el.parentNode!) === 'pre' || !el.isConnected) continue;
		if ((el.textContent ?? '') === '') el.remove();
		else if (tag(el) === 'code' && (el.textContent ?? '').trim() === '') unwrap(el);
	}
	// leading / trailing `<br>` of a block
	for (const block of body.querySelectorAll('p, li, h1, h2, h3, h4, h5, h6, td, th')) {
		while (block.firstChild && (tag(block.firstChild) === 'br' || isBlankText(block.firstChild))) block.firstChild.remove();
		while (block.lastChild && (tag(block.lastChild) === 'br' || isBlankText(block.lastChild))) block.lastChild.remove();
	}
	for (const el of [...body.querySelectorAll('p, h1, h2, h3, h4, h5, h6, li')].reverse()) {
		if (!el.isConnected) continue;
		if (isEmptyInline(el) && ![...el.children].some((c) => isBlock(c))) el.remove();
	}
	for (const list of [...body.querySelectorAll('ul, ol')].reverse()) {
		if (!list.querySelector('li')) list.remove();
	}
	body.normalize();
}

function isBlankText(n: Node): boolean {
	return n.nodeType === 3 && (n.textContent ?? '') === '';
}

function removePageNumbers(body: HTMLElement): void {
	for (const p of body.querySelectorAll('p')) {
		if (PAGE_RE.test((p.textContent ?? '').trim())) p.remove();
	}
}

// --- hyphenation ----------------------------------------------------------------------------------------------------

const HYPHEN_END = /[a-zäöüß]-$/;
const LOWER_START = /^[a-zäöüß]/;
// "Ein-" + "und Ausgabe" is a suspended hyphen (Ergänzungsstrich), not a split word
const CONJUNCTION_START = /^(?:und|oder|bzw\.|sowie)(?![\p{L}])/u;
const joinable = (before: string, after: string) => HYPHEN_END.test(before) && LOWER_START.test(after) && !CONJUNCTION_START.test(after);

function lastTextNode(el: Node): Text | null {
	const nodes = textNodes(el).filter((t) => t.data !== '');
	return nodes[nodes.length - 1] ?? null;
}
function firstTextNode(el: Node): Text | null {
	return textNodes(el).find((t) => t.data !== '') ?? null;
}

/**
 * A word split at a line end ("Ban-" + "kAccountException", also with a `<br>` or a paragraph (or an unpacked table cell)
 * in between) is rejoined – only if a lower-case letter + hyphen ends the line and a lower-case letter starts the next one
 * ("Customer-" + "ID" stays).
 */
function joinHyphenated(body: HTMLElement): void {
	// inside a block, across `<br>`
	for (const block of body.querySelectorAll('p, li')) {
		if (block.closest('pre')) continue;
		for (let guard = 0; guard < 1000; guard++) {
			const br = [...block.querySelectorAll('br')].find((b) => {
				const before = lastTextBefore(b);
				const after = firstTextAfter(b);
				return !!before && !!after && joinable(before.data, after.data);
			});
			if (!br) break;
			const before = lastTextBefore(br)!;
			before.data = before.data.slice(0, -1);
			br.remove();
		}
	}
	// across paragraphs
	for (const p of [...body.querySelectorAll('p')]) {
		if (!p.isConnected || p.closest('td, th, li')) continue;
		for (let guard = 0; guard < 1000; guard++) {
			const next = p.nextElementSibling;
			if (!next || tag(next) !== 'p') break;
			const before = lastTextNode(p);
			const after = firstTextNode(next);
			const endsLine = !!before && lastTextNodeIsLineEnd(p, before);
			if (!before || !after || !endsLine || !joinable(before.data, after.data)) break;
			before.data = before.data.slice(0, -1);
			while (next.firstChild) p.appendChild(next.firstChild);
			next.remove();
		}
	}
	body.normalize();
	removeEmpty(body);
}

function lastTextNodeIsLineEnd(p: Element, t: Text): boolean {
	// no `<br>` after the text (a `<br>` ends a different line)
	for (let n: Node | null = t; n && n !== p; n = n.parentNode) {
		for (let s = n.nextSibling; s; s = s.nextSibling) {
			if (s.nodeType === 3 ? (s.textContent ?? '') !== '' : (s as Element).textContent !== '' || tag(s) === 'br') return false;
		}
	}
	return true;
}

function lastTextBefore(br: Element): Text | null {
	for (let n: Node | null = br; n; n = n.parentNode) {
		for (let s = n.previousSibling; s; s = s.previousSibling) {
			if (s.nodeType === 3) {
				if ((s as Text).data !== '') return s as Text;
			} else if (tag(s) === 'br') {
				return null;
			} else {
				const t = lastTextNode(s);
				if (t) return t;
			}
		}
		if (isBlock(n.parentNode ?? n)) break;
	}
	return null;
}
function firstTextAfter(br: Element): Text | null {
	for (let n: Node | null = br; n; n = n.parentNode) {
		for (let s = n.nextSibling; s; s = s.nextSibling) {
			if (s.nodeType === 3) {
				if ((s as Text).data !== '') return s as Text;
			} else if (tag(s) === 'br') {
				return null;
			} else {
				const t = firstTextNode(s);
				if (t) return t;
			}
		}
		if (isBlock(n.parentNode ?? n)) break;
	}
	return null;
}

// --- Word clipboard -------------------------------------------------------------------------------------------------

/** True for the text/html flavour Word puts on the clipboard (namespaces, `MsoNormal` classes, `mso-` styles). */
export function isWordClipboardHtml(html: string): boolean {
	return /urn:schemas-microsoft-com:office|<o:p>|\bclass=["']?Mso[A-Za-z]|style=["'][^"']*\bmso-[a-z-]+:/i.test(html);
}

function styleOf(el: Element, prop: string): string | null {
	const style = el.getAttribute('style') ?? '';
	const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]*)`, 'i').exec(style.replace(/\s+/g, ' '));
	return m ? m[1]!.trim() : null;
}

/**
 * Word's clipboard HTML → plain HTML (fragment markers, conditional comments, `<o:p>`, fake list markers, monospace fonts).
 * Returns null if `html` does not come from Word (a paste from somewhere else stays untouched).
 */
export function wordClipboardToHtml(html: string): string | null {
	if (!isWordClipboardHtml(html)) return null;
	let src = html;
	const start = src.indexOf('<!--StartFragment-->');
	const end = src.indexOf('<!--EndFragment-->');
	if (start >= 0 && end > start) src = src.slice(start + '<!--StartFragment-->'.length, end);
	else src = src.replace(/^[\s\S]*?<body[^>]*>/i, '').replace(/<\/body>[\s\S]*$/i, '');
	// downlevel-hidden blocks: <!--[if gte vml 1]>…<![endif]--> (the browser shows their content only inside the comment)
	src = src.replace(/<!--\[if [^\]]*\]>[\s\S]*?<!\[endif\]-->/gi, '');

	const body = parseBody(src);
	const doc = body.ownerDocument;
	body.querySelectorAll('o\\:p').forEach(unwrap);
	// `<![if !supportLists]>` / `<![endif]>` are parsed as comments; their content is the fake list marker (handled below)
	const walker = doc.createTreeWalker(body, NodeFilter.SHOW_COMMENT);
	const comments: Node[] = [];
	while (walker.nextNode()) comments.push(walker.currentNode);
	comments.forEach((c) => c.parentNode?.removeChild(c));
	// newlines inside Word's HTML are source wrapping, not content
	for (const t of textNodes(body)) t.data = t.data.replace(/[ \t\r\n]+/g, ' ');

	convertWordLists(body);
	convertMonospace(body);
	void doc;
	return body.innerHTML;
}

interface ListInfo {
	id: string;
	level: number;
}

function listInfo(p: Element): ListInfo | null {
	const m = /mso-list:\s*(?!none)(l\d+)\s+level(\d+)/i.exec((p.getAttribute('style') ?? '').replace(/\s+/g, ' '));
	return m ? { id: m[1]!, level: Number(m[2]) } : null;
}

/** `<p style="mso-list:l0 level1 lfo1">` with a fake marker → real `<ul>` / `<ol>` (nested by level). */
function convertWordLists(body: HTMLElement): void {
	const doc = body.ownerDocument;
	const paragraphs = [...body.querySelectorAll('p')].filter((p) => listInfo(p));
	let stack: { el: HTMLElement; level: number; id: string }[] = [];
	let lastPara: Element | null = null;
	for (const p of paragraphs) {
		const info = listInfo(p)!;
		const ignore = p.querySelector('[style*="mso-list:Ignore" i], [style*="mso-list: Ignore" i]');
		const marker = (ignore?.textContent ?? '').replace(/[\s ]+/g, '');
		// the fake marker is the whole `<![if !supportLists]>` span around the `mso-list:Ignore` one
		let markerEl: Node | null = ignore;
		while (markerEl && markerEl.parentNode !== p) markerEl = markerEl.parentNode;
		markerEl?.parentNode?.removeChild(markerEl);
		const ordered = /^(?:\d+|[a-zA-Z]{1,3}|[ivxlcdmIVXLCDM]+)[.)]?$/.test(marker) && marker !== 'o';
		const adjacent = lastPara !== null && lastPara.nextElementSibling === p;
		if (!adjacent || (stack.length && stack[0]!.id !== info.id)) stack = [];
		while (stack.length && stack[stack.length - 1]!.level > info.level) stack.pop();
		const li = doc.createElement('li');
		while (p.firstChild) li.appendChild(p.firstChild);
		let top = stack[stack.length - 1];
		if (!top || top.level < info.level) {
			const list = doc.createElement(ordered ? 'ol' : 'ul');
			if (top) top.el.lastElementChild?.appendChild(list) ?? top.el.appendChild(list);
			else p.before(list);
			top = { el: list, level: info.level, id: info.id };
			stack.push(top);
		}
		top.el.appendChild(li);
		lastPara = list_after(top.el);
		p.remove();
	}
}
function list_after(list: Element): Element {
	let root = list;
	while (root.parentElement && tag(root.parentElement) !== 'body') root = root.parentElement;
	return root;
}

/** Whole paragraphs in a monospace font → `<pre>` (lines joined by `\n`), monospace spans inside text → `<code>`. */
function convertMonospace(body: HTMLElement): void {
	const doc = body.ownerDocument;
	const fontOf = (n: Node, stopAt: Element): string | null => {
		for (let e: Node | null = n.parentNode; e && e !== stopAt.parentNode; e = e.parentNode) {
			if (e.nodeType !== 1) continue;
			const f = styleOf(e as Element, 'font-family');
			if (f) return firstFontFamily(f);
		}
		return null;
	};
	for (const p of [...body.querySelectorAll('p')]) {
		if (p.closest('li, td, th')) {
			markInlineMono(p, doc);
			continue;
		}
		const texts = textNodes(p).filter((t) => t.data.trim() !== '');
		if (texts.length > 0 && texts.every((t) => isMonospaceFont(fontOf(t, p)))) {
			const pre = doc.createElement('pre');
			const lines = splitLines(p).map((l) => l.map((n) => n.textContent ?? '').join(''));
			pre.textContent = lines.join('\n');
			p.replaceWith(pre);
		} else {
			markInlineMono(p, doc);
		}
	}
	mergePre(body);
}

function markInlineMono(p: Element, doc: Document): void {
	for (const span of [...p.querySelectorAll('span, font')]) {
		const f = styleOf(span, 'font-family');
		if (f && isMonospaceFont(firstFontFamily(f)) && (span.textContent ?? '') !== '') {
			const code = doc.createElement('code');
			while (span.firstChild) code.appendChild(span.firstChild);
			span.replaceWith(code);
		}
	}
}

function mergePre(body: HTMLElement): void {
	for (const pre of [...body.querySelectorAll('pre')]) {
		let next = pre.nextElementSibling;
		while (pre.isConnected && next && tag(next) === 'pre') {
			pre.textContent = (pre.textContent ?? '') + '\n' + (next.textContent ?? '');
			next.remove();
			next = pre.nextElementSibling;
		}
	}
}
