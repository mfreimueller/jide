// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Editor } from '@tiptap/core';
import { locale } from '#lib/i18n.svelte.js';
import TextEditor from './TextEditor.svelte';

const until = async (check: () => boolean) => {
	for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
};

describe('TextEditor', () => {
	it('loads Tiptap, shows the markdown as formatted text and leaves an untouched text alone', async () => {
		let value = '# Titel\n\n* a\n* b\n';
		const props = {
			get text() {
				return value;
			},
			set text(v: string) {
				value = v;
			}
		};
		const target = document.body.appendChild(document.createElement('div'));
		const app = mount(TextEditor, { target, props });
		await until(() => !!target.querySelector('.ProseMirror'));
		expect(target.querySelector('.ProseMirror h1')?.textContent).toBe('Titel');
		expect(target.querySelectorAll('.ProseMirror li')).toHaveLength(2);
		expect(value).toBe('# Titel\n\n* a\n* b\n'); // not normalised until the teacher edits
		// markdown view shows the text as is
		const buttons = [...target.querySelectorAll<HTMLButtonElement>('.switch button')];
		buttons[1]!.click();
		flushSync();
		expect(target.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('# Titel\n\n* a\n* b\n');
		// editing there and switching back updates the formatted view
		const ta = target.querySelector<HTMLTextAreaElement>('textarea')!;
		ta.value = '## Neu';
		ta.dispatchEvent(new Event('input', { bubbles: true }));
		buttons[0]!.click();
		flushSync();
		expect(target.querySelector('.ProseMirror h2')?.textContent).toBe('Neu');
		expect(value).toBe('## Neu');
		unmount(app);
	});

	describe('Word import', () => {
		// jsdom has no modal <dialog>: open/close are enough for the Dialog component here.
		beforeAll(() => {
			const proto = HTMLDialogElement.prototype;
			proto.showModal = function () {
				this.setAttribute('open', '');
			};
			proto.close = function () {
				this.removeAttribute('open');
				this.dispatchEvent(new Event('close'));
			};
		});
		const fixture = (name: string) => readFileSync(resolve(__dirname, '..', 'word_fixtures', name));
		const docxFile = (name: string, fixtureName = 'word-formatiert.docx') => new File([new Uint8Array(fixture(fixtureName))], name);

		async function setup(initial: string) {
			locale.set('de');
			const state = { value: initial };
			const props = {
				get text() {
					return state.value;
				},
				set text(v: string) {
					state.value = v;
				}
			};
			const target = document.body.appendChild(document.createElement('div'));
			const app = mount(TextEditor, { target, props });
			await until(() => !!target.querySelector('.ProseMirror'));
			const pm = target.querySelector<HTMLElement & { editor: Editor }>('.ProseMirror')!;
			const choose = async (file: File) => {
				const input = target.querySelector<HTMLInputElement>('input[type=file]')!;
				Object.defineProperty(input, 'files', { value: [file], configurable: true });
				input.dispatchEvent(new Event('change', { bubbles: true }));
			};
			const notice = () => target.querySelector('.notice');
			return { state, target, pm, editor: pm.editor, choose, notice, stop: () => unmount(app) };
		}

		it('the toolbar has the import button, right of a spacer, and a .docx-only file input', async () => {
			const { target, stop } = await setup('');
			const toolbar = target.querySelector('.toolbar')!;
			const button = toolbar.querySelector<HTMLButtonElement>('button.import')!;
			expect(button.textContent).toBe('⤒ Word-Datei importieren …');
			expect(toolbar.lastElementChild?.matches('input[type=file]')).toBe(true);
			expect(target.querySelector('input[type=file]')?.getAttribute('accept')).toBe('.docx');
			stop();
		});

		it('an empty text is replaced without asking; notice with the file name; text is saved as markdown', async () => {
			const { target, state, choose, notice, stop } = await setup('');
			await choose(docxFile('Summe.docx'));
			await until(() => !!notice());
			expect(document.querySelector('dialog[open]')).toBeNull();
			expect(state.value).toContain('# Überschrift 1');
			expect(state.value).toContain('```java\nint a = 3;');
			expect(notice()?.getAttribute('role')).toBe('status');
			expect(notice()?.textContent).toContain('„Summe.docx“ importiert. 1 Codeblock erkannt.');
			// the markdown view shows the new text
			target.querySelectorAll<HTMLButtonElement>('.switch button')[1]!.click();
			flushSync();
			expect(target.querySelector<HTMLTextAreaElement>('textarea')?.value).toContain('# Überschrift 1');
			stop();
		});

		it('a non-empty text asks; replace swaps the text, and Ctrl+Z (undo) brings the old one back', async () => {
			const { editor, state, choose, notice, stop } = await setup('Alt\n');
			await choose(docxFile('a.docx'));
			await until(() => !!document.querySelector('dialog[open]'));
			const dialog = document.querySelector('dialog[open]')!;
			expect(dialog.querySelector('h2')?.textContent).toBe('Word-Datei importieren');
			expect(dialog.textContent).toContain('Wohin soll der Text aus „a.docx“?');
			const buttons = [...dialog.querySelectorAll('button')].map((b) => b.textContent?.trim());
			expect(buttons).toEqual(['Abbrechen', 'Text ersetzen', 'An der Cursorposition einfügen']);
			[...dialog.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('ersetzen'))!.click();
			flushSync();
			expect(state.value).not.toContain('Alt');
			expect(state.value).toContain('# Überschrift 1');
			expect(notice()).not.toBeNull();
			expect(editor.commands.undo()).toBe(true);
			expect(state.value.trim()).toBe('Alt');
			stop();
		});

		it('insert puts the text at the cursor, keeps the rest, parses code blocks, and is undoable', async () => {
			const { editor, state, choose, stop } = await setup('Vorher\n\nNachher\n');
			editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize); // start of the second paragraph
			await choose(docxFile('a.docx'));
			await until(() => !!document.querySelector('dialog[open]'));
			[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find((b) => b.textContent?.includes('Cursorposition'))!.click();
			flushSync();
			const md = state.value;
			expect(md.indexOf('Vorher')).toBeLessThan(md.indexOf('# Überschrift 1'));
			expect(md.indexOf('# Überschrift 1')).toBeLessThan(md.indexOf('Nachher'));
			expect(md).toContain('```java');
			expect(editor.getJSON().content?.some((n) => n.type === 'codeBlock' && n.attrs?.language === 'java')).toBe(true);
			expect(editor.commands.undo()).toBe(true);
			expect(state.value.trim()).toBe('Vorher\n\nNachher');
			stop();
		});

		it('Abbrechen leaves the text alone and shows no notice', async () => {
			const { state, choose, notice, stop } = await setup('Alt\n');
			await choose(docxFile('a.docx'));
			await until(() => !!document.querySelector('dialog[open]'));
			[...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find((b) => b.textContent === 'Abbrechen')!.click();
			flushSync();
			expect(state.value).toBe('Alt\n');
			expect(notice()).toBeNull();
			stop();
		});

		it('a file that is not .docx, and a broken .docx, show the error notice (role alert); the notice closes with the cross', async () => {
			const { state, choose, notice, target, stop } = await setup('Alt\n');
			await choose(new File(['x'], 'x.pdf'));
			await until(() => !!notice());
			expect(notice()?.getAttribute('role')).toBe('alert');
			expect(notice()?.textContent).toContain('„x.pdf“ ist keine Word-Datei (.docx).');
			await choose(new File(['not a zip'], 'x.docx'));
			await until(() => !!notice()?.textContent?.includes('x.docx'));
			expect(notice()?.textContent).toContain('„x.docx“ konnte nicht gelesen werden.');
			expect(state.value).toBe('Alt\n');
			target.querySelector<HTMLButtonElement>('.notice .x')!.click();
			flushSync();
			expect(notice()).toBeNull();
			stop();
		});

		it('a picture in the file is named in the notice', async () => {
			const { choose, notice, stop } = await setup('');
			await choose(docxFile('Bank.docx', 'bankkonten-gekuerzt.docx'));
			await until(() => !!notice());
			expect(notice()?.textContent).toContain('1 Bild wurde weggelassen');
			stop();
		});

		it('pasting Word HTML is cleaned and noted; other HTML is pasted as it is and shows no notice', async () => {
			const { editor, state, notice, stop } = await setup('');
			const clip = fixture('word-formatiert-clipboard.html').toString('utf8');
			const evt = new Event('paste') as ClipboardEvent; // jsdom has no ClipboardEvent
			editor.view.pasteHTML(clip, evt);
			flushSync();
			expect(state.value).toContain('# Überschrift 1');
			expect(state.value).not.toMatch(/mso-/i);
			expect(notice()?.querySelector('span')?.textContent).toBe('Aus Word eingefügt. 1 Codeblock erkannt.');
			editor.commands.clearContent();
			editor.view.pasteHTML('<p>Hallo <strong>Welt</strong></p>', evt);
			flushSync();
			expect(state.value).toContain('Hallo **Welt**');
			stop();
		});

		it('a drag with files shows the drop zone; a text drag does not; the drop imports', async () => {
			const { target, pm, state, notice, stop } = await setup('');
			const area = target.querySelector('.area')!;
			const drag = (type: string, types: string[], files: File[] = []) => {
				const e = new Event(type, { bubbles: true, cancelable: true }) as Event & { dataTransfer: unknown };
				e.dataTransfer = { types, files, dropEffect: 'none' };
				pm.dispatchEvent(e);
				flushSync();
				return e;
			};
			void area;
			drag('dragenter', ['text/plain']);
			expect(target.querySelector('.drop')).toBeNull();
			drag('dragenter', ['Files']);
			expect(target.querySelector('.drop')?.textContent).toContain('Word-Datei hier ablegen');
			drag('dragleave', ['Files']);
			expect(target.querySelector('.drop')).toBeNull();
			drag('dragenter', ['Files']);
			const drop = drag('drop', ['Files'], [docxFile('Drop.docx')]);
			expect(drop.defaultPrevented).toBe(true);
			expect(target.querySelector('.drop')).toBeNull();
			await until(() => !!notice());
			expect(state.value).toContain('# Überschrift 1');
			expect(notice()?.textContent).toContain('„Drop.docx“ importiert.');
			stop();
		});
	});
});
