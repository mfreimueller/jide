import { describe, expect, it } from 'vitest';
import { cloneDoc, emptyDoc, isDirty } from './editor_doc.js';

// The editor holds its document in $state, i.e. a deep proxy: structuredClone rejects it.
describe('document in $state', () => {
	it('clones a $state proxy (save payload, saved baseline)', () => {
		const draft = $state(emptyDoc());
		draft.title = 'Summe';
		draft.files[0]!.content += '// x\n';
		const copy = cloneDoc(draft);
		expect(copy).toEqual($state.snapshot(draft));
		expect(isDirty(emptyDoc(), copy)).toBe(true);
		draft.title = 'Anders';
		expect(copy.title).toBe('Summe');
	});
});
