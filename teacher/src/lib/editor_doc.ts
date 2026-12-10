// Pure logic of the exercise editor (M21): the document the page holds, dirty detection, tab counts, Kurzname rules.
// No Svelte, no DOM: unit-tested in editor_doc.test.ts.
import type { EditorDocument, EditorDocumentResponse } from '@jide/shared';
import { MAX_EXERCISE_ID_LENGTH, slugFromTitle } from '@jide/shared/exercise-source';

/** Kurzname values that would clash with the editor's own route (`aufgaben/neu`). */
export const RESERVED_SLUGS = ['neu'];

/** The document of a new exercise: nothing but a Pflicht kind. */
export function emptyDoc(): EditorDocument {
	return { id: '', title: '', kind: 'pflicht', mainFile: null, text: '', files: [], images: [], tests: [] };
}

/** The editor document out of a GET .../editor answer (drops `hasSolution` / `preserved`, which are not sent back). */
export function docFromResponse(res: EditorDocumentResponse): EditorDocument {
	return {
		id: res.id,
		title: res.title,
		kind: res.kind,
		mainFile: res.mainFile,
		text: res.text,
		files: res.files.map((f) => ({ ...f })),
		images: res.images.map((i) => ({ ...i })),
		tests: structuredClone(res.tests)
	};
}

export const cloneDoc = (doc: EditorDocument): EditorDocument => structuredClone(doc);

/** Same content, regardless of object identity (the saved snapshot against the form state). */
export function docsEqual(a: EditorDocument, b: EditorDocument): boolean {
	return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
}

// Key order must not matter: a document that went through JSON may order keys differently.
function canonical(v: unknown): unknown {
	if (Array.isArray(v)) return v.map(canonical);
	if (v && typeof v === 'object') {
		return Object.fromEntries(
			Object.entries(v as Record<string, unknown>)
				.filter(([, x]) => x !== undefined)
				.sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
				.map(([k, x]) => [k, canonical(x)])
		);
	}
	return v;
}

/** Unsaved changes. A new exercise is dirty as soon as anything differs from the empty document. */
export const isDirty = (saved: EditorDocument, draft: EditorDocument): boolean => !docsEqual(saved, draft);

export interface TabCounts {
	/** Source files plus images. */
	files: number;
	/** io checks + code checks + call rows. */
	tests: number;
}

export function tabCounts(doc: EditorDocument): TabCounts {
	let tests = 0;
	for (const t of doc.tests) tests += t.kind === 'calls' ? t.rows.length : 1;
	return { files: doc.files.length + doc.images.length, tests };
}

/**
 * The Kurzname while the exercise is still new: follows the title until the teacher typed into the field.
 * `touched` is true once the teacher edited the field by hand (even to empty: then it stays as typed).
 */
export function slugFollowingTitle(title: string, current: string, touched: boolean): string {
	return touched ? current : slugFromTitle(title);
}

/** Message key of the first problem with a Kurzname the browser can see before asking the server, else null. */
export function slugProblem(slug: string): 'empty' | 'chars' | 'long' | 'reserved' | null {
	if (slug === '') return 'empty';
	if (!/^[a-z0-9-]+$/.test(slug)) return 'chars';
	if (slug.length > MAX_EXERCISE_ID_LENGTH) return 'long';
	if (RESERVED_SLUGS.includes(slug)) return 'reserved';
	return null;
}

/** The "Änderungen veröffentlichen?" dialog is only for an existing exercise with hand-ins. */
export const needsPublishWarning = (isNew: boolean, handInCount: number): boolean => !isNew && handInCount > 0;
