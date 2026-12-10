// Pure logic of the tab "Dateien" (M21 / T102): adding, renaming and deleting Java files and SVG images of the
// editor document, name rules, marker checks over all files. No Svelte, no DOM: unit-tested in files_model.test.ts.
import type { EditorDocument } from '@jide/shared';
import { splitMarkers, type MarkerError } from '@jide/shared/exercise-source';

/** What the tab "Dateien" shows: a Java file or an image, by path. */
export interface Selection {
	kind: 'file' | 'image';
	path: string;
}

type Doc = Pick<EditorDocument, 'files' | 'images' | 'mainFile'>;

const JAVA_KEYWORDS = new Set(
	('abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for goto if ' +
		'implements import instanceof int interface long native new package private protected public return short static strictfp super switch ' +
		'synchronized this throw throws transient try void volatile while true false null _').split(' ')
);

/** Backend limit of an image file (exercise.imageTooBig). */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type NameProblem = 'empty' | 'java' | 'identifier' | 'svg' | 'chars' | 'duplicate';

const allPaths = (doc: Doc): string[] => [...doc.files.map((f) => f.path), ...doc.images.map((i) => i.path)];
const taken = (doc: Doc, name: string, except?: string): boolean =>
	allPaths(doc).some((p) => p !== except && p.toLowerCase() === name.toLowerCase());

/** Why `name` cannot be a new Java file (`*.java`, a valid Java identifier before the dot, unique), else null. `except` is the file being renamed. */
export function javaNameProblem(doc: Doc, name: string, except?: string): NameProblem | null {
	if (name === '') return 'empty';
	if (!name.endsWith('.java')) return 'java';
	const base = name.slice(0, -'.java'.length);
	if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(base) || JAVA_KEYWORDS.has(base)) return 'identifier';
	if (taken(doc, name, except)) return 'duplicate';
	return null;
}

/** Why `name` cannot be an image file (`*.svg`, plain file name, unique), else null. */
export function svgNameProblem(doc: Doc, name: string, except?: string): NameProblem | null {
	if (name === '') return 'empty';
	if (!name.toLowerCase().endsWith('.svg') || name.length === '.svg'.length) return 'svg';
	if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(name)) return 'chars';
	if (taken(doc, name, except)) return 'duplicate';
	return null;
}

/** Content of a newly added Java file: an empty class named like the file. */
export const newJavaContent = (name: string): string => `class ${name.replace(/\.java$/, '')} {\n    \n}\n`;

/** Adds an editable Java file. The caller checks the name first. */
export function addJavaFile(doc: Doc, name: string): void {
	doc.files.push({ path: name, content: newJavaContent(name), editable: true });
	if (doc.mainFile === null) doc.mainFile = name;
}

/** Renames a Java file; mainFile follows. */
export function renameJavaFile(doc: Doc, from: string, to: string): void {
	const f = doc.files.find((x) => x.path === from);
	if (!f) return;
	f.path = to;
	if (doc.mainFile === from) doc.mainFile = to;
}

/** The last Java file cannot be deleted (the backend needs at least one). */
export const canDeleteJavaFile = (doc: Doc): boolean => doc.files.length > 1;

/** The Java file `harness.appendTo` points at keeps its name and stays: the backend rejects a package without it. */
export const isHarnessFile = (harnessFile: string | null, path: string): boolean => harnessFile !== null && harnessFile === path;

/** Deletes a Java file. Deleting the main file makes the first remaining file the main one. Returns false if refused. */
export function deleteJavaFile(doc: Doc, path: string): boolean {
	if (!canDeleteJavaFile(doc)) return false;
	const i = doc.files.findIndex((f) => f.path === path);
	if (i < 0) return false;
	doc.files.splice(i, 1);
	if (doc.mainFile === path) doc.mainFile = doc.files[0]?.path ?? null;
	return true;
}

/** Makes `path` the file that is started (radio semantics: there is always exactly one). */
export function setMainFile(doc: Doc, path: string): void {
	if (doc.files.some((f) => f.path === path)) doc.mainFile = path;
}

export function addImage(doc: Doc, name: string, svg: string): void {
	doc.images.push({ path: name, svg });
}

export function renameImage(doc: Doc, from: string, to: string): void {
	const i = doc.images.find((x) => x.path === from);
	if (i) i.path = to;
}

export function deleteImage(doc: Doc, path: string): void {
	const i = doc.images.findIndex((x) => x.path === path);
	if (i >= 0) doc.images.splice(i, 1);
}

/** The caption of an image; an empty text removes it (the backend then writes no `title`). */
export function setImageCaption(doc: Doc, path: string, caption: string): void {
	const i = doc.images.find((x) => x.path === path);
	if (!i) return;
	if (caption.trim() === '') delete i.title;
	else i.title = caption;
}

/** Why an uploaded SVG is refused, else null. `bytes` is the size of the file. */
export function svgContentProblem(svg: string, bytes: number): 'tooBig' | 'notSvg' | null {
	if (bytes > MAX_IMAGE_BYTES) return 'tooBig';
	return /<svg[\s>]/i.test(svg) ? null : 'notSvg';
}

/** `<img src>` for an SVG text. The markup is never put into the page itself (an image cannot run scripts). */
export const svgDataUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** True if the file text has a Musterlösung block (a `//@solution` line). */
export const hasSolution = (content: string): boolean => /^[ \t]*\/\/@solution[ \t]*\r?$/m.test(content);

export interface FileMarkerError extends MarkerError {
	path: string;
}

/**
 * The smallest single replacement that turns `from` into `to`: replace `from.slice(start, end)` by `text`.
 * Applying it as one editor edit (instead of replacing the whole text) keeps cursor, scroll and decorations steady.
 */
export function minimalEdit(from: string, to: string): { start: number; end: number; text: string } {
	let start = 0;
	const max = Math.min(from.length, to.length);
	while (start < max && from[start] === to[start]) start++;
	let endFrom = from.length;
	let endTo = to.length;
	while (endFrom > start && endTo > start && from[endFrom - 1] === to[endTo - 1]) {
		endFrom--;
		endTo--;
	}
	return { start, end: endFrom, text: to.slice(start, endTo) };
}

/** Marker errors of all Java files, in file order. Saving must be blocked while this is not empty. */
export function markerErrors(doc: Pick<EditorDocument, 'files'>): FileMarkerError[] {
	return doc.files.flatMap((f) => splitMarkers(f.content).errors.map((e) => ({ ...e, path: f.path })));
}
