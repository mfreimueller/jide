// Pure logic of the grading form on the hand-in detail (M22, T123): draft state, limits, carry-over.
import type { GradeSymbol, HandInDetail } from './types.js';

export const SYMBOLS: GradeSymbol[] = ['PLUS', 'PLUS_WELLE', 'WELLE', 'MINUS_WELLE', 'MINUS'];
export const COMMENT_MAX = 2000;
export const LINE_COMMENT_MAX = 1000;
export const LINE_COMMENTS_MAX = 200;

export interface LineComment {
	path: string;
	/** 1-based */
	line: number;
	text: string;
}

export interface Draft {
	symbol: GradeSymbol | null;
	comment: string;
	lineComments: LineComment[];
}

export const emptyDraft = (): Draft => ({ symbol: null, comment: '', lineComments: [] });

/** Prefilled draft for "Bearbeiten" (also for a grade that came from Grader). */
export function draftFromGrade(grade: NonNullable<HandInDetail['grade']>): Draft {
	return { symbol: grade.symbol, comment: grade.comment, lineComments: grade.lineComments.map((c) => ({ ...c })) };
}

const sameLineComments = (a: LineComment[], b: LineComment[]): boolean =>
	a.length === b.length && a.every((c, i) => c.path === b[i]!.path && c.line === b[i]!.line && c.text === b[i]!.text);

export const isDirty = (draft: Draft, base: Draft): boolean =>
	draft.symbol !== base.symbol || draft.comment !== base.comment || !sameLineComments(draft.lineComments, base.lineComments);

/** Saving needs a symbol; the limits are those of the backend (comment 2000, line comment 1000, 200 line comments). */
export function canSave(draft: Draft): boolean {
	return (
		draft.symbol !== null &&
		draft.comment.length <= COMMENT_MAX &&
		draft.lineComments.length <= LINE_COMMENTS_MAX &&
		draft.lineComments.every((c) => c.text.trim() !== '' && c.text.length <= LINE_COMMENT_MAX)
	);
}

/** A line comment can be taken over when it has text within the limit and the 200 limit is not exceeded by a new one. */
export const canAcceptLineComment = (text: string): boolean => text.trim() !== '' && text.length <= LINE_COMMENT_MAX;
export const canAddLineComment = (draft: Draft): boolean => draft.lineComments.length < LINE_COMMENTS_MAX;

/** Request body of `PUT /teacher/handins/:id/grade`. */
export function toRequestBody(draft: Draft): { symbol: GradeSymbol; comment: string; lineComments: LineComment[] } {
	if (draft.symbol === null) throw new Error('symbol missing');
	return {
		symbol: draft.symbol,
		comment: draft.comment,
		lineComments: draft.lineComments.map((c) => ({ path: c.path, line: c.line, text: c.text.trim() }))
	};
}

/** Adds a comment, or replaces the one at `index`. */
export function setLineComment(draft: Draft, comment: LineComment, index: number | null): Draft {
	const lineComments = [...draft.lineComments];
	if (index === null) lineComments.push(comment);
	else lineComments[index] = comment;
	return { ...draft, lineComments };
}

export const removeLineComment = (draft: Draft, index: number): Draft => ({
	...draft,
	lineComments: draft.lineComments.filter((_, i) => i !== index)
});

/** Draft for a newer hand-in: symbol and overall comment stay, line comments go (the code changed). */
export const carryOver = (draft: Draft): Draft => ({ symbol: draft.symbol, comment: draft.comment, lineComments: [] });

// The carried draft waits in memory for the page of the new hand-in.
let pending: { handinId: number; draft: Draft } | null = null;
export function setPendingDraft(handinId: number, draft: Draft): void {
	pending = { handinId, draft: carryOver(draft) };
}
/** Takes the carried draft if it was meant for this hand-in. */
export function takePendingDraft(handinId: number): Draft | null {
	if (pending?.handinId !== handinId) return null;
	const { draft } = pending;
	pending = null;
	return draft;
}

/** The newest hand-in of the history (history is newest first). */
export const newest = (history: HandInDetail['history']): HandInDetail['history'][number] | undefined => history[0];
