import { describe, expect, it } from 'vitest';
import type { EditorDocument, EditorDocumentResponse } from '@jide/shared';
import { cloneDoc, docFromResponse, docsEqual, emptyDoc, followKurzname, isDirty, needsPublishWarning, slugFollowingTitle, slugProblem, starterFileName, tabCounts } from './editor_doc.js';

const sample: EditorDocument = {
	id: 'summe',
	title: 'Summe',
	kind: 'uebung',
	mainFile: 'Main.java',
	text: '# Summe\n',
	files: [
		{ path: 'Main.java', content: 'class Main {}', editable: true },
		{ path: 'Util.java', content: 'class Util {}', editable: false }
	],
	images: [{ path: 'bild.svg', svg: '<svg/>' }],
	tests: [
		{ kind: 'io', name: 'a', input: '1', expected: '2', match: 'exact' },
		{ kind: 'calls', method: 'f', rows: [{ call: 'f(1)', expected: '1' }, { call: 'f(2)', expected: '2' }, { call: 'f(3)', expected: '3' }] },
		{ kind: 'code', name: 'c', code: 'check(true);' }
	]
};

describe('emptyDoc', () => {
	it('is the start document of a new exercise', () => {
		expect(emptyDoc()).toEqual({
			id: '',
			title: '',
			kind: 'pflicht',
			mainFile: 'Main.java',
			text: '',
			files: [{ path: 'Main.java', content: 'void main() {\n    \n}\n', editable: true }],
			images: [],
			tests: []
		});
	});
	it('counts one file', () => {
		expect(tabCounts(emptyDoc())).toEqual({ files: 1, tests: 0 });
	});
	it('is not dirty against itself and a fresh empty document', () => {
		expect(isDirty(emptyDoc(), emptyDoc())).toBe(false);
	});
});

describe('docFromResponse', () => {
	it('drops hasSolution, preserved and harnessFile and copies the rest', () => {
		const res: EditorDocumentResponse = { ...sample, hasSolution: true, preserved: ['harness/x.java'], harnessFile: 'Main.java' };
		const doc = docFromResponse(res);
		expect(doc).toEqual(sample);
		expect('hasSolution' in doc).toBe(false);
		expect('harnessFile' in doc).toBe(false);
		expect(doc.files[0]).not.toBe(res.files[0]);
	});
});

describe('dirty detection', () => {
	it('is clean for an identical clone', () => {
		expect(isDirty(sample, cloneDoc(sample))).toBe(false);
	});
	it('ignores key order', () => {
		const reordered = JSON.parse(JSON.stringify({ tests: sample.tests, text: sample.text, id: sample.id, title: sample.title, kind: sample.kind, mainFile: sample.mainFile, files: sample.files, images: sample.images }));
		expect(docsEqual(sample, reordered)).toBe(true);
	});
	it.each([
		['title', (d: EditorDocument) => (d.title = 'Summe 2')],
		['kind', (d: EditorDocument) => (d.kind = 'bonus')],
		['text', (d: EditorDocument) => (d.text += 'x')],
		['file content', (d: EditorDocument) => (d.files[0]!.content += ' ')],
		['editable flag', (d: EditorDocument) => (d.files[1]!.editable = true)],
		['image', (d: EditorDocument) => d.images.pop()],
		['test row', (d: EditorDocument) => d.tests[0] && ((d.tests[0] as { expected: string }).expected = '3')]
	])('is dirty after changing %s', (_name, change) => {
		const draft = cloneDoc(sample);
		change(draft);
		expect(isDirty(sample, draft)).toBe(true);
	});
	it('is clean again after changing back', () => {
		const draft = cloneDoc(sample);
		draft.title = 'x';
		draft.title = sample.title;
		expect(isDirty(sample, draft)).toBe(false);
	});
});

describe('tabCounts', () => {
	it('counts files with images, and io + code + call rows', () => {
		expect(tabCounts(sample)).toEqual({ files: 3, tests: 5 });
	});
	it('is 0 / 0 without files and tests', () => {
		expect(tabCounts({ ...emptyDoc(), files: [] })).toEqual({ files: 0, tests: 0 });
	});
});

describe('Kurzname', () => {
	it('follows the title until the teacher edited it', () => {
		expect(slugFollowingTitle('Größter Wert', '', false)).toBe('groesster-wert');
		expect(slugFollowingTitle('Größter Wert 2', 'mein-name', true)).toBe('mein-name');
	});
	it('stays as typed when emptied by hand', () => {
		expect(slugFollowingTitle('Titel', '', true)).toBe('');
	});
	it('reports the first problem', () => {
		expect(slugProblem('')).toBe('empty');
		expect(slugProblem('Summe')).toBe('chars');
		expect(slugProblem('a b')).toBe('chars');
		expect(slugProblem('a'.repeat(101))).toBe('long');
		expect(slugProblem('neu')).toBe('reserved');
		expect(slugProblem('summe-2')).toBeNull();
	});
});

describe('starterFileName', () => {
	it.each([
		['groesster-gemeinsamer-teiler', 'GroessterGemeinsamerTeiler.java'],
		['summe', 'Summe.java'],
		['2-felder', 'Aufgabe2Felder.java'],
		['42', 'Aufgabe42.java'],
		['a--b-', 'AB.java'],
		['', 'Main.java']
	])('%s -> %s', (slug, name) => {
		expect(starterFileName(slug)).toBe(name);
	});
});

describe('followKurzname', () => {
	it('renames the generated file and mainFile', () => {
		const doc = emptyDoc();
		const old = doc.id;
		doc.id = 'groesster-wert';
		followKurzname(doc, old);
		expect(doc.files[0]!.path).toBe('GroessterWert.java');
		expect(doc.mainFile).toBe('GroessterWert.java');
		const prev = doc.id;
		doc.id = 'max';
		followKurzname(doc, prev);
		expect(doc.files[0]!.path).toBe('Max.java');
	});
	it('leaves a file the teacher renamed alone', () => {
		const doc = emptyDoc();
		doc.files[0]!.path = 'Eigen.java';
		doc.mainFile = 'Eigen.java';
		doc.id = 'x';
		followKurzname(doc, '');
		expect(doc.files[0]!.path).toBe('Eigen.java');
		expect(doc.mainFile).toBe('Eigen.java');
	});
});

describe('needsPublishWarning', () => {
	it('only for an existing exercise with hand-ins', () => {
		expect(needsPublishWarning(false, 9)).toBe(true);
		expect(needsPublishWarning(false, 0)).toBe(false);
		expect(needsPublishWarning(true, 9)).toBe(false);
	});
});
