// Text of the notice bar under the editor toolbar after a Word import (docx or paste). The sentence is assembled from the
// parts that apply: dropped pictures, code blocks, tables turned into text.
import { t, type Key } from '#lib/i18n.svelte.js';
import type { ImportStats } from '#lib/word_import.js';

export interface Notice {
	kind: 'info' | 'error';
	text: string;
}

const plural = (n: number, one: Key, many: Key) => (n === 1 ? t(one) : t(many, { n }));

/** The "special" parts only; empty if the import was plain. */
export function noticeParts(stats: ImportStats): string[] {
	const parts: string[] = [];
	if (stats.droppedImages > 0) parts.push(plural(stats.droppedImages, 'editor.wordImagesOne', 'editor.wordImagesMany'));
	if (stats.codeBlocks > 0) parts.push(plural(stats.codeBlocks, 'editor.wordCodeOne', 'editor.wordCodeMany'));
	if (stats.unpackedTables > 0) parts.push(plural(stats.unpackedTables, 'editor.wordTablesOne', 'editor.wordTablesMany'));
	return parts;
}

/** After a .docx: always shown, starts with the file name. */
export function docxNotice(file: string, stats: ImportStats): Notice {
	return { kind: 'info', text: [t('editor.wordImported', { file }), ...noticeParts(stats)].join(' ') };
}

/** After a Word paste: null if nothing special happened (no bar then). */
export function pasteNotice(stats: ImportStats): Notice | null {
	const parts = noticeParts(stats);
	return parts.length === 0 ? null : { kind: 'info', text: [t('editor.wordPasted'), ...parts].join(' ') };
}

export const notDocxNotice = (file: string): Notice => ({ kind: 'error', text: t('editor.wordNotDocx', { file }) });
export const unreadableNotice = (file: string): Notice => ({ kind: 'error', text: t('editor.wordUnreadable', { file }) });
