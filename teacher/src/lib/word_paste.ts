// The paste hook of the text editor (`transformPastedHTML`): clipboard HTML from Word goes through the same cleanup as a
// .docx file; HTML from anywhere else is returned untouched. Synchronous, as ProseMirror needs it, and free of mammoth.
import { cleanWordHtml, isWordClipboardHtml, wordClipboardToHtml, type ImportStats } from '#lib/word_import.js';

/** Returns the HTML to paste; `onWord` is called with the cleanup counts only for Word HTML. */
export function transformWordPaste(html: string, onWord?: (stats: ImportStats) => void): string {
	if (!isWordClipboardHtml(html)) return html;
	const plain = wordClipboardToHtml(html);
	if (plain === null) return html;
	const { html: cleaned, ...stats } = cleanWordHtml(plain);
	onWord?.(stats);
	return cleaned;
}
