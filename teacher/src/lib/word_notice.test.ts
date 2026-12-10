import { beforeEach, describe, expect, it } from 'vitest';
import { locale } from './i18n.svelte.js';
import { docxNotice, noticeParts, notDocxNotice, pasteNotice, unreadableNotice } from './word_notice.js';

const none = { droppedImages: 0, codeBlocks: 0, unpackedTables: 0 };

describe('notice texts', () => {
	describe('de', () => {
		beforeEach(() => locale.set('de'));

		it('docx: file name plus only the parts that apply, singular and plural', () => {
			expect(docxNotice('Summe.docx', none).text).toBe('„Summe.docx“ importiert.');
			expect(docxNotice('Summe.docx', { droppedImages: 1, codeBlocks: 2, unpackedTables: 1 }).text).toBe(
				'„Summe.docx“ importiert. 1 Bild wurde weggelassen – Aufgaben zeigen nur SVG-Bilder (Reiter Dateien → + SVG-Bild hochladen). 2 Codeblöcke erkannt. 1 Tabelle wurde in Text umgewandelt.'
			);
			expect(noticeParts({ droppedImages: 3, codeBlocks: 1, unpackedTables: 2 })).toEqual([
				'3 Bilder wurden weggelassen – Aufgaben zeigen nur SVG-Bilder (Reiter Dateien → + SVG-Bild hochladen).',
				'1 Codeblock erkannt.',
				'2 Tabellen wurden in Text umgewandelt.'
			]);
			expect(docxNotice('a.docx', { ...none, codeBlocks: 1 }).kind).toBe('info');
		});

		it('paste: no bar if nothing special happened', () => {
			expect(pasteNotice(none)).toBeNull();
			expect(pasteNotice({ ...none, codeBlocks: 1 })?.text).toBe('Aus Word eingefügt. 1 Codeblock erkannt.');
		});

		it('errors', () => {
			expect(notDocxNotice('x.pdf')).toEqual({ kind: 'error', text: '„x.pdf“ ist keine Word-Datei (.docx).' });
			expect(unreadableNotice('x.docx')).toEqual({ kind: 'error', text: '„x.docx“ konnte nicht gelesen werden.' });
		});
	});

	describe('en', () => {
		beforeEach(() => locale.set('en'));

		it('docx, paste, errors', () => {
			expect(docxNotice('Sum.docx', { droppedImages: 2, codeBlocks: 1, unpackedTables: 0 }).text).toBe(
				'“Sum.docx” imported. 2 pictures were left out – exercises only show SVG images (Files tab → + Upload SVG image). 1 code block detected.'
			);
			expect(pasteNotice({ ...none, unpackedTables: 2 })?.text).toBe('Pasted from Word. 2 tables were converted to text.');
			expect(pasteNotice(none)).toBeNull();
			expect(notDocxNotice('x.pdf').text).toBe('“x.pdf” is not a Word file (.docx).');
			expect(unreadableNotice('x.docx').text).toBe('“x.docx” could not be read.');
		});
	});
});
