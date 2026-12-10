import { describe, expect, it } from 'vitest';
import type { EditorCalls, EditorIo, EditorTest } from '@jide/shared/tests-model';
import { validateEditorTests } from '@jide/shared/tests-model';
import { tabCounts } from './editor_doc.js';
import {
	MATCH_MODES,
	PROBLEM_KEYS,
	addRow,
	addTest,
	deleteRow,
	deleteTest,
	moveTest,
	parseSeconds,
	problemTestName,
	problemsAt,
	secondsText,
	setCall,
	setRowName,
	setTimeoutText,
	splitsOffRow,
	uniqueName
} from './tests_edit.js';
import { de } from './i18n/de.js';

const io = (name: string): EditorTest => ({ kind: 'io', name, input: '', expected: 'x', match: 'trimmed' });
const names = (m: EditorTest[]) => m.map((g) => (g.kind === 'calls' ? g.method : g.name));

describe('reorder and delete', () => {
	it('moves a test and refuses at the ends', () => {
		const m = [io('a'), io('b'), io('c')];
		expect(moveTest(m, 0, -1)).toBe(false);
		expect(moveTest(m, 2, 1)).toBe(false);
		expect(moveTest(m, 2, -1)).toBe(true);
		expect(names(m)).toEqual(['a', 'c', 'b']);
		expect(moveTest(m, 0, 1)).toBe(true);
		expect(names(m)).toEqual(['c', 'a', 'b']);
	});
	it('deletes a test', () => {
		const m = [io('a'), io('b')];
		deleteTest(m, 0);
		deleteTest(m, 5);
		expect(names(m)).toEqual(['b']);
	});
});

describe('adding', () => {
	it('appends the three kinds with unique default names', () => {
		const m: EditorTest[] = [];
		const a = addTest(m, 'io', 'Ausgabe prüfen') as EditorIo;
		addTest(m, 'io', 'Ausgabe prüfen');
		addTest(m, 'code', 'Eigener Prüfcode');
		const c = addTest(m, 'calls', '') as EditorCalls;
		expect(names(m)).toEqual(['Ausgabe prüfen', 'Ausgabe prüfen 2', 'Eigener Prüfcode', '']);
		expect(a.match).toBe('lines');
		expect(c.rows).toEqual([{ call: '', expected: '' }]);
		expect(m[3]).toBe(c);
	});
	it('unique names look at call rows too', () => {
		const m: EditorTest[] = [{ kind: 'calls', method: 'f', rows: [{ call: 'f(1)', expected: '1' }, { call: 'f(2)', expected: '2', name: 'Test' }] }];
		expect(uniqueName(m, 'f(1)')).toBe('f(1) 2');
		expect(uniqueName(m, 'Test')).toBe('Test 2');
		expect(uniqueName(m, 'free')).toBe('free');
	});
});

describe('split hint', () => {
	const g = (...calls: string[]): EditorCalls => ({ kind: 'calls', method: methodOf(calls[0]), rows: calls.map((call) => ({ call, expected: '1' })) });
	const methodOf = (c?: string) => (c ?? '').split('(')[0]!.trim();
	it('flags only rows of another method', () => {
		const x = g('summe(1, 2)', 'summe(3, 4)', ' produkt (2, 3)', 'summe(0, 0)');
		expect([0, 1, 2, 3].map((i) => splitsOffRow(x, i))).toEqual([false, false, true, false]);
	});
	it('ignores empty rows and missing indexes', () => {
		const x = g('summe(1, 2)', '', '  ');
		expect([0, 1, 2, 5, -1].map((i) => splitsOffRow(x, i))).toEqual([false, false, false, false, false]);
	});
});

describe('call rows', () => {
	const group = (): EditorCalls => ({ kind: 'calls', method: 'summe', rows: [{ call: 'summe(1, 2)', expected: '3' }] });
	it('adds and deletes rows', () => {
		const g = group();
		addRow(g);
		expect(g.rows).toHaveLength(2);
		deleteRow(g, 0);
		expect(g.rows).toEqual([{ call: '', expected: '' }]);
		expect(g.method).toBe('');
		deleteRow(g, 0);
		expect(g.rows).toEqual([]);
	});
	it('the method follows the first call', () => {
		const g = group();
		addRow(g);
		setCall(g, 1, 'max(1, 2)');
		expect(g.method).toBe('summe');
		setCall(g, 0, 'plus(1, 2)');
		expect(g.method).toBe('plus');
	});
	it('an empty row name means "like the call" (key removed)', () => {
		const r: { call: string; expected: string; name?: string } = { call: 'f()', expected: '1' };
		setRowName(r, 'Eigener Name');
		expect(r.name).toBe('Eigener Name');
		setRowName(r, '');
		expect('name' in r).toBe(false);
	});
	it('every row counts as a test in the tab count', () => {
		const m: EditorTest[] = [io('a'), { kind: 'calls', method: 'f', rows: [{ call: 'f(1)', expected: '1' }, { call: 'f(2)', expected: '2' }] }, { kind: 'code', name: 'c', code: 'return true;' }];
		expect(tabCounts({ files: [], images: [], tests: m } as never).tests).toBe(4);
	});
});

describe('time limit', () => {
	it('parses seconds with comma or dot', () => {
		expect(parseSeconds('2')).toBe(2000);
		expect(parseSeconds(' 0,5 ')).toBe(500);
		expect(parseSeconds('1.25')).toBe(1250);
		expect(parseSeconds('')).toBeNaN();
		expect(parseSeconds('abc')).toBeNaN();
		expect(parseSeconds('-1')).toBeNaN();
		expect(parseSeconds('1e3')).toBeNaN();
	});
	it('the default is not stored; an unreadable value is invalid but keeps the model JSON-safe', () => {
		const g: { timeoutMs?: number } = {};
		setTimeoutText(g, '5');
		expect(g.timeoutMs).toBe(5000);
		setTimeoutText(g, '2');
		expect('timeoutMs' in g).toBe(false);
		setTimeoutText(g, 'x');
		expect(g.timeoutMs).toBe(0);
		expect(secondsText(undefined)).toBe('2');
		expect(secondsText(500)).toBe('0.5');
	});
	it('out of range values are reported by the shared validation', () => {
		const m = [{ ...io('a') }] as EditorTest[];
		setTimeoutText(m[0]!, '31');
		expect(validateEditorTests(m, true).map((p) => p.code)).toEqual(['timeoutRange']);
		setTimeoutText(m[0]!, '30');
		expect(validateEditorTests(m, true)).toEqual([]);
	});
});

describe('labels and problems', () => {
	it('has a german text for every match mode and every problem', () => {
		expect(MATCH_MODES).toEqual(['lines', 'trimmed', 'exact', 'contains']);
		const t = de.testsEd as Record<string, string>;
		for (const m of MATCH_MODES) {
			expect(t['match' + m[0]!.toUpperCase() + m.slice(1)]).toBeTruthy();
			expect(t['help' + m[0]!.toUpperCase() + m.slice(1)]).toBeTruthy();
		}
		for (const key of Object.values(PROBLEM_KEYS)) expect(t[key.slice('testsEd.'.length)]).toBeTruthy();
	});
	it('finds the problems of a field and names the test', () => {
		const m: EditorTest[] = [{ kind: 'calls', method: '', rows: [{ call: 'f(1)', expected: '1' }, { call: '', expected: '' }] }];
		const p = validateEditorTests(m, true);
		expect(problemsAt(p, 0, 'call', 1).map((x) => x.code)).toEqual(['callEmpty']);
		expect(problemsAt(p, 0, 'call', 0)).toEqual([]);
		expect(problemTestName(m, p[0]!)).toBe('');
		expect(problemTestName([io('Summe')], { test: 0, field: 'name', code: 'nameEmpty' })).toBe('Summe');
	});
});
