import { describe, expect, it } from 'vitest';
import { exerciseRows, groupSections, summarize, testsTone } from './submissions.js';
import type { Matrix, MatrixCell, MatrixExercise } from './types.js';

const cell = (handinId: number, over: Partial<MatrixCell> = {}): MatrixCell => ({
	handinId,
	submittedAt: '2026-11-20T10:00:00.000Z',
	late: false,
	testSummary: { passed: 4, total: 4 },
	count: 1,
	grade: null,
	isNew: false,
	...over
});
const ex = (id: string, over: Partial<MatrixExercise> = {}): MatrixExercise => ({
	id,
	title: id.toUpperCase(),
	deadline: null,
	gradedCount: 0,
	kind: 'pflicht',
	unlockedAt: null,
	...over
});
const graded = { symbol: 'PLUS' as const, gradedAt: '2026-11-21T10:00:00.000Z' };

// Ada, Max, Zoe x exercises a, b, c.
const matrix: Matrix = {
	students: [
		{ id: 1, name: 'Ada Müller' },
		{ id: 2, name: 'Max Huber' },
		{ id: 3, name: 'Zoe Berger' }
	],
	exercises: [ex('a', { gradedCount: 2 }), ex('b', { gradedCount: 1 }), ex('c')],
	newCount: 2,
	rows: [
		{ studentId: 1, cells: [cell(11, { grade: graded }), cell(12, { isNew: true, late: true }), null] },
		{ studentId: 2, cells: [cell(21, { grade: graded }), null, null] },
		{ studentId: 3, cells: [null, cell(32, { isNew: true, grade: graded, testSummary: null }), null] }
	]
};

describe('summarize', () => {
	const s = summarize(matrix);
	it('counts hand-ins, late, new and graded per exercise', () => {
		expect(s.map((e) => [e.id, e.handedIn, e.late, e.isNew, e.graded, e.students])).toEqual([
			['a', 2, 0, 0, 2, 3],
			['b', 2, 1, 2, 1, 3],
			['c', 0, 0, 0, 0, 3]
		]);
	});
	it('fully graded: all hand-ins graded and at least one', () => {
		expect(s.map((e) => e.fullyGraded)).toEqual([true, false, false]);
	});
	it('exercise without hand-ins is never fully graded, even with gradedCount 0', () => {
		expect(s[2]!.fullyGraded).toBe(false);
	});
	it('carries title, kind and deadline', () => {
		expect(summarize({ ...matrix, exercises: [ex('a', { kind: 'bonus', deadline: '2026-11-20T22:59:00.000Z' }), ...matrix.exercises.slice(1)] })[0]).toMatchObject({
			title: 'A',
			kind: 'bonus',
			deadline: '2026-11-20T22:59:00.000Z'
		});
	});
	it('empty course', () => {
		expect(summarize({ students: [], exercises: [ex('a')], newCount: 0, rows: [] })[0]).toMatchObject({ students: 0, handedIn: 0, fullyGraded: false });
	});
});

describe('groupSections', () => {
	const s = summarize(matrix);
	const order = [
		{ id: 'a', groupId: 2 },
		{ id: 'b', groupId: 1 },
		{ id: 'c', groupId: null },
		{ id: 'locked', groupId: 1 }
	];
	it('follows the group order, then ungrouped; empty groups are left out', () => {
		const groups = [
			{ id: 1, name: 'Schleifen' },
			{ id: 2, name: 'Variablen' },
			{ id: 3, name: 'Leer' }
		];
		const sections = groupSections(s, order, groups);
		expect(sections.map((x) => [x.group?.name ?? null, x.items.map((e) => e.id)])).toEqual([
			['Schleifen', ['b']],
			['Variablen', ['a']],
			[null, ['c']]
		]);
	});
	it('keeps the order of the exercise list inside a group', () => {
		const sections = groupSections(s, [{ id: 'c', groupId: 1 }, { id: 'a', groupId: 1 }, { id: 'b', groupId: 1 }], [{ id: 1, name: 'G' }]);
		expect(sections).toHaveLength(1);
		expect(sections[0]!.items.map((e) => e.id)).toEqual(['c', 'a', 'b']);
	});
	it('course without groups: one plain section', () => {
		const sections = groupSections(s, [{ id: 'b', groupId: null }, { id: 'a', groupId: null }, { id: 'c', groupId: null }], []);
		expect(sections).toHaveLength(1);
		expect(sections[0]!.group).toBeNull();
		expect(sections[0]!.items.map((e) => e.id)).toEqual(['b', 'a', 'c']);
	});
	it('no unlocked exercise: no section', () => {
		expect(groupSections([], order, [{ id: 1, name: 'G' }])).toEqual([]);
	});
});

describe('exerciseRows', () => {
	it('lists every student in matrix (name) order with status', () => {
		const rows = exerciseRows(matrix, 'b');
		expect(rows.map((r) => [r.name, r.status, r.handinId, r.isNew])).toEqual([
			['Ada Müller', 'late', 12, true],
			['Max Huber', 'none', null, false],
			['Zoe Berger', 'submitted', 32, true]
		]);
		expect(rows[2]).toMatchObject({ testSummary: null, grade: graded, count: 1 });
	});
	it('a student without hand-in has no data', () => {
		expect(exerciseRows(matrix, 'a')[2]).toMatchObject({ status: 'none', handinId: null, submittedAt: null, testSummary: null, count: 0, grade: null, isNew: false });
	});
	it('search ignores case and accents', () => {
		expect(exerciseRows(matrix, 'a', { query: ' muller ', onlyMissing: false }).map((r) => r.studentId)).toEqual([1]);
		expect(exerciseRows(matrix, 'a', { query: 'xyz', onlyMissing: false })).toEqual([]);
	});
	it('only missing: students without a hand-in for this exercise', () => {
		expect(exerciseRows(matrix, 'a', { query: '', onlyMissing: true }).map((r) => r.studentId)).toEqual([3]);
		expect(exerciseRows(matrix, 'c', { query: '', onlyMissing: true })).toHaveLength(3);
		expect(exerciseRows(matrix, 'a', { query: 'ada', onlyMissing: true })).toEqual([]);
	});
	it('unknown exercise: no rows', () => {
		expect(exerciseRows(matrix, 'nope')).toEqual([]);
	});
});

describe('testsTone', () => {
	it('all passed green, otherwise yellow, none: no chip', () => {
		expect(testsTone({ passed: 5, total: 5 })).toBe('ok');
		expect(testsTone({ passed: 2, total: 5 })).toBe('part');
		expect(testsTone({ passed: 0, total: 5 })).toBe('part');
		expect(testsTone({ passed: 0, total: 0 })).toBeNull();
		expect(testsTone(null)).toBeNull();
	});
});
