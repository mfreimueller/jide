import { norm } from './matrix.js';
import type { ExerciseGroup, ExerciseKind, GradeSymbol, Matrix, TestSummary } from './types.js';

/** Level 1: one unlocked exercise of the course, counted over the active students. */
export interface ExerciseSummary {
	id: string;
	title: string;
	kind: ExerciseKind;
	deadline: string | null;
	/** Active students in the course. */
	students: number;
	/** Students with at least one hand-in. */
	handedIn: number;
	/** Students whose latest hand-in is late. */
	late: number;
	/** Students whose latest hand-in the teacher has not opened yet. */
	isNew: number;
	/** Students with a graded hand-in. */
	graded: number;
	/** At least one hand-in and all of them graded. */
	fullyGraded: boolean;
}

/** Counts per exercise, in the order of `matrix.exercises`. */
export function summarize(matrix: Matrix): ExerciseSummary[] {
	return matrix.exercises.map((ex, j) => {
		const cells = matrix.rows.map((r) => r.cells[j] ?? null).filter((c) => c !== null);
		return {
			id: ex.id,
			title: ex.title,
			kind: ex.kind,
			deadline: ex.deadline,
			students: matrix.students.length,
			handedIn: cells.length,
			late: cells.filter((c) => c.late).length,
			isNew: cells.filter((c) => c.isNew).length,
			graded: ex.gradedCount,
			fullyGraded: cells.length > 0 && ex.gradedCount >= cells.length
		};
	});
}

export interface Section {
	/** null = "Ohne Gruppe" (or the only, plain section of a course without groups). */
	group: ExerciseGroup | null;
	items: ExerciseSummary[];
}

/**
 * Sections like the Aufgaben tab: groups in the order of `groups`, then the ungrouped exercises; inside a section the
 * order of `order` (the course exercise list). Exercises not in `order` come last, sections without an unlocked
 * exercise are left out.
 */
export function groupSections(
	summaries: ExerciseSummary[],
	order: { id: string; groupId: number | null }[],
	groups: ExerciseGroup[]
): Section[] {
	const rank = new Map(order.map((o, i) => [o.id, i]));
	const groupOf = new Map(order.map((o) => [o.id, o.groupId]));
	const sorted = [...summaries].sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
	const known = new Set(groups.map((g) => g.id));
	const sections: Section[] = [
		...groups.map((group) => ({ group: group as ExerciseGroup | null, items: sorted.filter((e) => groupOf.get(e.id) === group.id) })),
		{
			group: null,
			items: sorted.filter((e) => {
				const g = groupOf.get(e.id) ?? null;
				return g === null || !known.has(g);
			})
		}
	];
	return sections.filter((s) => s.items.length > 0);
}

export type RowStatus = 'submitted' | 'late' | 'none';

/** Level 2: one student for one exercise. */
export interface StudentRow {
	studentId: number;
	name: string;
	status: RowStatus;
	handinId: number | null;
	submittedAt: string | null;
	testSummary: TestSummary | null;
	count: number;
	grade: { symbol: GradeSymbol; gradedAt: string } | null;
	isNew: boolean;
}

export interface RowFilter {
	query: string;
	onlyMissing: boolean;
}

/** Students (in the order of the matrix: by name) with their latest hand-in of the exercise, filtered by name and missing. */
export function exerciseRows(matrix: Matrix, exerciseId: string, filter: RowFilter = { query: '', onlyMissing: false }): StudentRow[] {
	const j = matrix.exercises.findIndex((e) => e.id === exerciseId);
	if (j < 0) return [];
	const q = norm(filter.query.trim());
	const out: StudentRow[] = [];
	matrix.rows.forEach((row, i) => {
		const name = matrix.students[i]?.name ?? '';
		const c = row.cells[j] ?? null;
		if (filter.onlyMissing && c !== null) return;
		if (!norm(name).includes(q)) return;
		out.push({
			studentId: row.studentId,
			name,
			status: !c ? 'none' : c.late ? 'late' : 'submitted',
			handinId: c?.handinId ?? null,
			submittedAt: c?.submittedAt ?? null,
			testSummary: c?.testSummary ?? null,
			count: c?.count ?? 0,
			grade: c?.grade ?? null,
			isNew: c?.isNew ?? false
		});
	});
	return out;
}

/** Tests chip tone: all passed green, some or none passed yellow, no summary: no chip. */
export const testsTone = (t: TestSummary | null): 'ok' | 'part' | null => (!t || t.total === 0 ? null : t.passed >= t.total ? 'ok' : 'part');
