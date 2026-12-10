import { describe, expect, it } from 'vitest';
import { emptyDoc } from './editor_doc.js';
import { buildPreviewRequest, previewLink } from './preview.js';

describe('buildPreviewRequest', () => {
	it('sends the document with the id of a stored exercise', () => {
		const doc = { ...emptyDoc(), id: 'summe', title: 'Summe' };
		expect(buildPreviewRequest(doc, 'summe')).toEqual({ ...doc, exerciseId: 'summe' });
	});
	it('sends no exerciseId for a new exercise', () => {
		const doc = { ...emptyDoc(), id: 'neu-1', title: 'Neu' };
		const body = buildPreviewRequest(doc, null);
		expect(body).toEqual(doc);
		expect('exerciseId' in body).toBe(false);
	});
	it('sends a copy, not the draft itself', () => {
		const doc = emptyDoc();
		const body = buildPreviewRequest(doc, null);
		body.title = 'changed';
		expect(doc.title).not.toBe('changed');
	});
});

describe('previewLink', () => {
	it('has no host and the token URL-encoded', () => {
		expect(previewLink('abc-DEF_123')).toBe('jide://preview?token=abc-DEF_123');
		expect(previewLink('a+b/c=&d')).toBe('jide://preview?token=a%2Bb%2Fc%3D%26d');
	});
});
