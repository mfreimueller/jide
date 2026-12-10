// The Tiptap extension set of the assignment-text editor. Kept free of Svelte so the markdown round trip is unit-tested
// with the very same configuration (editor_markdown.test.ts).
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';

export function editorExtensions() {
	return [
		StarterKit.configure({
			// Markdown has no underline; links open nothing inside the editor.
			underline: false,
			link: { openOnClick: false, autolink: false, HTMLAttributes: { rel: 'noopener', target: '_blank' } }
		}),
		TableKit.configure({ table: { resizable: false } }),
		Markdown
	];
}
