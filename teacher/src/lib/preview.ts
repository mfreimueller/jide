// "In J;DE testen" (M21 stage C / T118): the request of the editor state and the deep link the app opens.
import type { EditorDocument, PreviewRequest } from '@jide/shared';
import { cloneDoc } from '#lib/editor_doc.js';

/** Where the app can be downloaded if the link opens nothing. */
export const DOWNLOAD_URL = 'https://github.com/mfreimueller/jide/releases/latest';

/**
 * The body of POST /teacher/exercises/preview: the same document a save sends (a copy), plus the id of the stored exercise
 * (its harness/, resources/ and unknown yaml keys are kept). A new, unsaved exercise sends no `exerciseId`.
 */
export function buildPreviewRequest(draft: EditorDocument, storedId: string | null): PreviewRequest {
	const body: PreviewRequest = cloneDoc(draft);
	if (storedId !== null) body.exerciseId = storedId;
	return body;
}

/** The link of a preview token (no host: the app uses its configured server). */
export const previewLink = (token: string): string => `jide://preview?token=${encodeURIComponent(token)}`;
