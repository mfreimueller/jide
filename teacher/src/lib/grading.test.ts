import { describe, expect, it } from 'vitest';
import {
	canAddLineComment,
	canAcceptLineComment,
	canSave,
	carryOver,
	draftFromGrade,
	emptyDraft,
	isDirty,
	newest,
	removeLineComment,
	setLineComment,
	setPendingDraft,
	takePendingDraft,
	toRequestBody,
	COMMENT_MAX,
	LINE_COMMENT_MAX,
	LINE_COMMENTS_MAX
} from './grading.js';

const lc = (line: number, text = 'x') => ({ path: 'A.java', line, text });

describe('canSave', () => {
	it('needs a symbol', () => {
		expect(canSave(emptyDraft())).toBe(false);
		expect(canSave({ ...emptyDraft(), symbol: 'WELLE' })).toBe(true);
	});
	it('allows an empty overall comment', () => {
		expect(canSave({ symbol: 'PLUS', comment: '', lineComments: [] })).toBe(true);
	});
	it('enforces the limits', () => {
		const d = { symbol: 'PLUS' as const, comment: 'a'.repeat(COMMENT_MAX), lineComments: [] };
		expect(canSave(d)).toBe(true);
		expect(canSave({ ...d, comment: d.comment + 'a' })).toBe(false);
		expect(canSave({ ...d, lineComments: [lc(1, 'a'.repeat(LINE_COMMENT_MAX + 1))] })).toBe(false);
		const many = Array.from({ length: LINE_COMMENTS_MAX + 1 }, (_, i) => lc(i + 1));
		expect(canSave({ ...d, lineComments: many })).toBe(false);
		expect(canSave({ ...d, lineComments: many.slice(1) })).toBe(true);
	});
});

describe('line comments', () => {
	it('adds, replaces and removes', () => {
		let d = emptyDraft();
		d = setLineComment(d, lc(3, 'a'), null);
		d = setLineComment(d, lc(5, 'b'), null);
		d = setLineComment(d, lc(3, 'c'), 0);
		expect(d.lineComments.map((c) => c.text)).toEqual(['c', 'b']);
		expect(removeLineComment(d, 0).lineComments).toEqual([lc(5, 'b')]);
	});
	it('rejects blank or too long text', () => {
		expect(canAcceptLineComment('  ')).toBe(false);
		expect(canAcceptLineComment('ok')).toBe(true);
		expect(canAcceptLineComment('a'.repeat(LINE_COMMENT_MAX + 1))).toBe(false);
	});
	it('stops adding at 200', () => {
		const d = { ...emptyDraft(), lineComments: Array.from({ length: LINE_COMMENTS_MAX }, (_, i) => lc(i + 1)) };
		expect(canAddLineComment(d)).toBe(false);
		expect(canAddLineComment(removeLineComment(d, 0))).toBe(true);
	});
});

describe('draft', () => {
	const grade = { symbol: 'MINUS_WELLE' as const, comment: 'hm', gradedAt: '2026-01-01T00:00:00Z', lineComments: [lc(2)], source: 'api' as const };
	it('is prefilled from a grade and not dirty until changed', () => {
		const base = draftFromGrade(grade);
		expect(isDirty(structuredClone(base), base)).toBe(false);
		expect(isDirty({ ...base, symbol: 'PLUS' }, base)).toBe(true);
		expect(isDirty({ ...base, comment: 'hm!' }, base)).toBe(true);
		expect(isDirty(removeLineComment(base, 0), base)).toBe(true);
	});
	it('sends trimmed line comments and refuses a missing symbol', () => {
		const body = toRequestBody({ symbol: 'PLUS', comment: 'c', lineComments: [lc(1, ' hi ')] });
		expect(body).toEqual({ symbol: 'PLUS', comment: 'c', lineComments: [lc(1, 'hi')] });
		expect(() => toRequestBody(emptyDraft())).toThrow();
	});
});

describe('carry-over', () => {
	it('keeps symbol and comment, drops line comments', () => {
		expect(carryOver({ symbol: 'WELLE', comment: 'k', lineComments: [lc(1)] })).toEqual({ symbol: 'WELLE', comment: 'k', lineComments: [] });
	});
	it('is handed to the new hand-in once', () => {
		setPendingDraft(7, { symbol: 'PLUS', comment: 'k', lineComments: [lc(1)] });
		expect(takePendingDraft(8)).toBeNull();
		expect(takePendingDraft(7)).toEqual({ symbol: 'PLUS', comment: 'k', lineComments: [] });
		expect(takePendingDraft(7)).toBeNull();
	});
	it('newest is history[0]', () => {
		expect(newest([{ id: 9, submittedAt: 'a', late: false, graded: false }, { id: 3, submittedAt: 'b', late: false, graded: false }])?.id).toBe(9);
		expect(newest([])).toBeUndefined();
	});
});
