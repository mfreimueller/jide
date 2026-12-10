// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it } from 'vitest';
import TextEditor from './TextEditor.svelte';

const until = async (check: () => boolean) => {
	for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20));
};

describe('TextEditor', () => {
	it('loads Tiptap, shows the markdown as formatted text and leaves an untouched text alone', async () => {
		let value = '# Titel\n\n* a\n* b\n';
		const props = {
			get text() {
				return value;
			},
			set text(v: string) {
				value = v;
			}
		};
		const target = document.body.appendChild(document.createElement('div'));
		const app = mount(TextEditor, { target, props });
		await until(() => !!target.querySelector('.ProseMirror'));
		expect(target.querySelector('.ProseMirror h1')?.textContent).toBe('Titel');
		expect(target.querySelectorAll('.ProseMirror li')).toHaveLength(2);
		expect(value).toBe('# Titel\n\n* a\n* b\n'); // not normalised until the teacher edits
		// markdown view shows the text as is
		const buttons = [...target.querySelectorAll<HTMLButtonElement>('.switch button')];
		buttons[1]!.click();
		flushSync();
		expect(target.querySelector<HTMLTextAreaElement>('textarea')?.value).toBe('# Titel\n\n* a\n* b\n');
		// editing there and switching back updates the formatted view
		const ta = target.querySelector<HTMLTextAreaElement>('textarea')!;
		ta.value = '## Neu';
		ta.dispatchEvent(new Event('input', { bubbles: true }));
		buttons[0]!.click();
		flushSync();
		expect(target.querySelector('.ProseMirror h2')?.textContent).toBe('Neu');
		expect(value).toBe('## Neu');
		unmount(app);
	});
});
