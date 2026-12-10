// The Tiptap extension set of the assignment-text editor. Kept free of Svelte so the markdown round trip is unit-tested
// with the very same configuration (editor_markdown.test.ts).
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { Paragraph } from '@tiptap/extension-paragraph';
import { TableKit } from '@tiptap/extension-table';

/**
 * A line of paragraph text that would read back as a block (list item, heading, rule, setext underline) gets a backslash,
 * so the paragraph survives a save/reload and the student app's renderer. `@tiptap/markdown` only escapes inline syntax.
 * `>` and `<` need nothing: the serializer already writes them as `&gt;` / `&lt;`.
 */
export function escapeLineStarts(markdown: string): string {
	return markdown
		.split('\n')
		.map((line) =>
			line
				.replace(/^( {0,3})([-+*])(?=[ \t]|$)/, '$1\\$2') // - x   + x   * x   (and a lone marker)
				.replace(/^( {0,3})(\d{1,9})([.)])(?=[ \t]|$)/, '$1$2\\$3') // 1. x   1) x
				.replace(/^( {0,3})(#{1,6})(?=[ \t]|$)/, '$1\\$2') // # x
				.replace(/^( {0,3})([-_])(?=([ \t]*\2){2,}[ \t]*$)/, '$1\\$2') // --- ___ (rule)
				.replace(/^( {0,3})(=+[ \t]*$)/, '$1\\$2') // === (setext underline)
		)
		.join('\n');
}

const ParagraphWithEscapes = Paragraph.extend({
	renderMarkdown(node, h, ctx) {
		const out = this.parent?.(node, h, ctx) ?? '';
		return escapeLineStarts(out);
	}
});

export function editorExtensions() {
	return [
		StarterKit.configure({
			paragraph: false,
			// Markdown has no underline; links open nothing inside the editor.
			underline: false,
			link: { openOnClick: false, autolink: false, HTMLAttributes: { rel: 'noopener', target: '_blank' } }
		}),
		ParagraphWithEscapes,
		TableKit.configure({ table: { resizable: false } }),
		Markdown
	];
}
