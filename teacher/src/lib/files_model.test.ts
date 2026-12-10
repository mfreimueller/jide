import { describe, expect, it } from 'vitest';
import {
	addImage,
	addJavaFile,
	canDeleteJavaFile,
	isHarnessFile,
	deleteImage,
	deleteJavaFile,
	hasSolution,
	javaNameProblem,
	markerErrors,
	MAX_IMAGE_BYTES,
	minimalEdit,
	newJavaContent,
	renameImage,
	renameJavaFile,
	setImageCaption,
	setMainFile,
	svgContentProblem,
	svgDataUrl,
	svgNameProblem
} from './files_model';

const doc = () => ({
	mainFile: 'Main.java' as string | null,
	files: [
		{ path: 'Main.java', content: 'void main() {}\n', editable: true },
		{ path: 'Helper.java', content: 'class Helper {}\n', editable: false }
	],
	images: [{ path: 'uml.svg', title: 'Klassen', svg: '<svg/>' }]
});

describe('names', () => {
	it('accepts a Java identifier with .java', () => {
		expect(javaNameProblem(doc(), 'Konto.java')).toBeNull();
		expect(javaNameProblem(doc(), '_x$1.java')).toBeNull();
	});
	it.each([
		['', 'empty'],
		['Konto', 'java'],
		['Konto.txt', 'java'],
		['.java', 'identifier'],
		['1Konto.java', 'identifier'],
		['Mein Konto.java', 'identifier'],
		['class.java', 'identifier'],
		['a/B.java', 'identifier'],
		['Main.java', 'duplicate'],
		['main.JAVA', 'java'],
		['uml.svg', 'java']
	])('refuses "%s"', (name, problem) => {
		expect(javaNameProblem(doc(), name)).toBe(problem);
	});
	it('treats names that differ only in case as duplicates, but not the file being renamed', () => {
		expect(javaNameProblem(doc(), 'MAIN.java')).toBe('duplicate');
		expect(javaNameProblem(doc(), 'Main.java', 'Main.java')).toBeNull();
	});
	it('checks image names against files and images', () => {
		expect(svgNameProblem(doc(), 'bild.svg')).toBeNull();
		expect(svgNameProblem(doc(), 'uml.svg')).toBe('duplicate');
		expect(svgNameProblem(doc(), 'uml.svg', 'uml.svg')).toBeNull();
		expect(svgNameProblem(doc(), 'bild.png')).toBe('svg');
		expect(svgNameProblem(doc(), '.svg')).toBe('svg');
		expect(svgNameProblem(doc(), 'a b.svg')).toBe('chars');
		expect(svgNameProblem(doc(), '../a.svg')).toBe('chars');
		expect(svgNameProblem(doc(), '')).toBe('empty');
	});
});

describe('Java files', () => {
	it('adds an editable file with a class named like it, main stays', () => {
		const d = doc();
		addJavaFile(d, 'Konto.java');
		expect(d.files.at(-1)).toEqual({ path: 'Konto.java', content: 'class Konto {\n    \n}\n', editable: true });
		expect(d.mainFile).toBe('Main.java');
		expect(newJavaContent('A.java')).toContain('class A {');
	});
	it('the first file becomes main when there was none', () => {
		const d = { ...doc(), mainFile: null, files: [] };
		addJavaFile(d, 'A.java');
		expect(d.mainFile).toBe('A.java');
	});
	it('renaming the main file updates mainFile, another file does not', () => {
		const d = doc();
		renameJavaFile(d, 'Main.java', 'Start.java');
		expect(d.mainFile).toBe('Start.java');
		expect(d.files[0]!.path).toBe('Start.java');
		renameJavaFile(d, 'Helper.java', 'Hilfe.java');
		expect(d.mainFile).toBe('Start.java');
		expect(d.files[1]!.path).toBe('Hilfe.java');
	});
	it('deleting the main file makes the first remaining file main', () => {
		const d = doc();
		expect(deleteJavaFile(d, 'Main.java')).toBe(true);
		expect(d.mainFile).toBe('Helper.java');
		expect(d.files.map((f) => f.path)).toEqual(['Helper.java']);
	});
	it('deleting another file keeps main; the last file cannot be deleted', () => {
		const d = doc();
		expect(deleteJavaFile(d, 'Helper.java')).toBe(true);
		expect(d.mainFile).toBe('Main.java');
		expect(canDeleteJavaFile(d)).toBe(false);
		expect(deleteJavaFile(d, 'Main.java')).toBe(false);
		expect(d.files).toHaveLength(1);
		expect(deleteJavaFile(doc(), 'Nope.java')).toBe(false);
	});
	it('setMainFile only accepts a listed Java file', () => {
		const d = doc();
		setMainFile(d, 'Helper.java');
		expect(d.mainFile).toBe('Helper.java');
		setMainFile(d, 'uml.svg');
		expect(d.mainFile).toBe('Helper.java');
	});
});

describe('images', () => {
	it('adds, renames, deletes', () => {
		const d = doc();
		addImage(d, 'neu.svg', '<svg></svg>');
		expect(d.images.map((i) => i.path)).toEqual(['uml.svg', 'neu.svg']);
		renameImage(d, 'neu.svg', 'b.svg');
		expect(d.images[1]!.path).toBe('b.svg');
		deleteImage(d, 'uml.svg');
		expect(d.images.map((i) => i.path)).toEqual(['b.svg']);
	});
	it('an empty caption removes the title', () => {
		const d = doc();
		setImageCaption(d, 'uml.svg', 'Neu');
		expect(d.images[0]!.title).toBe('Neu');
		setImageCaption(d, 'uml.svg', '  ');
		expect('title' in d.images[0]!).toBe(false);
	});
	it('checks size and content of an upload', () => {
		expect(svgContentProblem('<svg xmlns="x"></svg>', 100)).toBeNull();
		expect(svgContentProblem('<?xml version="1.0"?>\n<svg>', 100)).toBeNull();
		expect(svgContentProblem('hello', 5)).toBe('notSvg');
		expect(svgContentProblem('<svg>', MAX_IMAGE_BYTES + 1)).toBe('tooBig');
	});
	it('builds a data URL that carries the markup encoded', () => {
		const url = svgDataUrl('<svg a="1">&</svg>');
		expect(url.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
		expect(url).not.toContain('<');
		expect(decodeURIComponent(url.split(',')[1]!)).toBe('<svg a="1">&</svg>');
	});
});

describe('minimalEdit', () => {
	const apply = (from: string, to: string) => {
		const e = minimalEdit(from, to);
		return from.slice(0, e.start) + e.text + from.slice(e.end);
	};
	it('replaces only the changed middle', () => {
		expect(minimalEdit('abcdef', 'abXYef')).toEqual({ start: 2, end: 4, text: 'XY' });
		expect(minimalEdit('a\nb\n', 'a\nS\nb\nE\n')).toEqual({ start: 2, end: 3, text: 'S\nb\nE' });
	});
	it('applying it gives the new text', () => {
		const pairs: [string, string][] = [['', 'x'], ['x', ''], ['same', 'same'], ['aaa', 'aa'], ['aa', 'aaa'], ['a\n  b\n', 'a\n  //@solution\n  b\n  //@end\n']];
		for (const [a, b] of pairs) expect(apply(a, b)).toBe(b);
	});
});

describe('markers', () => {
	it('detects a Musterlösung', () => {
		expect(hasSolution('a\n  //@solution\nb\n//@end\n')).toBe(true);
		expect(hasSolution('a\r\n//@solution\r\n')).toBe(true);
		expect(hasSolution('// not //@solution here\n')).toBe(false);
	});
	it('collects the marker errors of all files with their path', () => {
		const d = doc();
		d.files[1]!.content = 'class H {\n//@end\n}\n//@solution\nx\n';
		expect(markerErrors(d).map((e) => [e.path, e.line, e.key])).toEqual([
			['Helper.java', 2, 'source.noOpenSolution'],
			['Helper.java', 4, 'source.unclosed']
		]);
		d.files[1]!.content = 'class H {}\n';
		expect(markerErrors(d)).toEqual([]);
	});
});

describe('isHarnessFile', () => {
	it('is true only for the appendTo file of an exercise with a harness', () => {
		expect(isHarnessFile('Main.java', 'Main.java')).toBe(true);
		expect(isHarnessFile('Main.java', 'Helper.java')).toBe(false);
		expect(isHarnessFile(null, 'Main.java')).toBe(false);
	});
});
