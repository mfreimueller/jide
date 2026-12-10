// Pure logic of the tab "Tests" (M21 / T103): adding, moving and deleting tests, call rows, time limits, match modes.
// Works on the editor model of `@jide/shared/tests-model` (the same objects the form edits). No Svelte, no DOM:
// unit-tested in tests_edit.test.ts. The rules (what is valid) live in shared `validateEditorTests`.
import { DEFAULT_TEST_TIMEOUT_MS, MAX_TEST_TIMEOUT_MS, type MatchMode } from '@jide/shared/tests';
import { methodOfCall, type EditorCallRow, type EditorCalls, type EditorCode, type EditorIo, type EditorTest, type TestProblem } from '@jide/shared/tests-model';

export type TestKind = EditorTest['kind'];

/** Match modes in the order of the select: the most useful first (`lines` is what programs with prompts need). */
export const MATCH_MODES: readonly MatchMode[] = ['lines', 'trimmed', 'exact', 'contains'];

/** Default of a new io test (the parser's default match mode is `trimmed`; `lines` is the design's first choice). */
export const DEFAULT_MATCH: MatchMode = 'lines';

/** Moves the test at `index` by `dir` (-1 up, +1 down). False (nothing changes) at the ends. */
export function moveTest(tests: EditorTest[], index: number, dir: -1 | 1): boolean {
	const to = index + dir;
	if (index < 0 || index >= tests.length || to < 0 || to >= tests.length) return false;
	const [t] = tests.splice(index, 1);
	tests.splice(to, 0, t!);
	return true;
}

export function deleteTest(tests: EditorTest[], index: number): void {
	if (index >= 0 && index < tests.length) tests.splice(index, 1);
}

/** Names of all tests as the parser sees them (a call row without a name is named like its call). */
export function testNames(tests: readonly EditorTest[]): Set<string> {
	const names = new Set<string>();
	for (const g of tests) {
		if (g.kind === 'calls') for (const r of g.rows) names.add(r.name ?? r.call);
		else names.add(g.name);
	}
	return names;
}

/** `base` or `base 2`, `base 3` ... : the first one no test already has. */
export function uniqueName(tests: readonly EditorTest[], base: string): string {
	const names = testNames(tests);
	if (!names.has(base)) return base;
	for (let n = 2; ; n++) if (!names.has(`${base} ${n}`)) return `${base} ${n}`;
}

/** Appends a new test of `kind` and returns it. `name` is the default name of an io / code test. */
export function addTest(tests: EditorTest[], kind: TestKind, name: string): EditorTest {
	let t: EditorTest;
	if (kind === 'io') t = { kind: 'io', name: uniqueName(tests, name), input: '', expected: '', match: DEFAULT_MATCH } satisfies EditorIo;
	else if (kind === 'code') t = { kind: 'code', name: uniqueName(tests, name), code: '' } satisfies EditorCode;
	else t = { kind: 'calls', method: '', rows: [{ call: '', expected: '' }] } satisfies EditorCalls;
	tests.push(t);
	// Return the element as stored (a Svelte $state array hands out its own proxy).
	return tests[tests.length - 1]!;
}

export function addRow(g: EditorCalls): EditorCallRow {
	g.rows.push({ call: '', expected: '' });
	return g.rows[g.rows.length - 1]!;
}

export function deleteRow(g: EditorCalls, index: number): void {
	if (index >= 0 && index < g.rows.length) g.rows.splice(index, 1);
	syncMethod(g);
}

/** The group's method follows its first call (the group is split on the method when the file is read again). */
export function syncMethod(g: EditorCalls): void {
	const method = g.rows.length > 0 ? methodOfCall(g.rows[0]!.call) : '';
	if (g.method !== method) g.method = method;
}

/**
 * True if the call row `row` of `g` calls another method than the card (= the method of its first row): the shared model
 * splits such a row off into its own card when the file is written. Empty calls and the first row never get the hint.
 */
export function splitsOffRow(g: EditorCalls, row: number): boolean {
	if (row <= 0) return false;
	const r = g.rows[row];
	const first = g.rows[0];
	if (!r || !first || r.call.trim() === '') return false;
	return methodOfCall(r.call) !== methodOfCall(first.call);
}

export function setCall(g: EditorCalls, row: number, call: string): void {
	const r = g.rows[row];
	if (!r) return;
	r.call = call;
	syncMethod(g);
}

/** An empty name means "wie Aufruf": the key goes away (the model omits `name` when it equals the call). */
export function setRowName(r: EditorCallRow, name: string): void {
	if (name === '') delete r.name;
	else r.name = name;
}

/** Seconds as the teacher typed them ("2", "0,5", "1.5") -> ms; NaN for anything that is not a number. */
export function parseSeconds(text: string): number {
	const s = text.trim().replace(',', '.');
	if (!/^\d+(\.\d+)?$/.test(s)) return Number.NaN;
	return Math.round(Number(s) * 1000);
}

/** The time limit text shown in the field: seconds, comma-free ("2", "0.5"). */
export function secondsText(timeoutMs: number | undefined): string {
	return String((timeoutMs ?? DEFAULT_TEST_TIMEOUT_MS) / 1000);
}

/** Stores a typed time limit. The default (2 s) is stored as "not set"; garbage becomes 0 and is reported by the validation. */
export function setTimeoutText(g: { timeoutMs?: number }, text: string): void {
	const ms = parseSeconds(text);
	if (ms === DEFAULT_TEST_TIMEOUT_MS) delete g.timeoutMs;
	else g.timeoutMs = Number.isNaN(ms) ? 0 : ms;
}

/** Problems of one field. */
export function problemsAt(problems: readonly TestProblem[], test: number, field: TestProblem['field'], row?: number): TestProblem[] {
	return problems.filter((p) => p.test === test && p.field === field && p.row === row);
}

/** Message key (group `testsEd`) of a problem. The time limit text has the parameter `max` (seconds). */
export const PROBLEM_KEYS = {
	nameEmpty: 'testsEd.problemName',
	nameDuplicate: 'testsEd.problemNameDuplicate',
	callEmpty: 'testsEd.problemCall',
	codeEmpty: 'testsEd.problemCode',
	expectedEmpty: 'testsEd.problemExpected',
	timeoutRange: 'testsEd.problemTimeout',
	noRows: 'testsEd.problemRows',
	ioNeedsMain: 'testsEd.problemIoNeedsMain'
} as const satisfies Record<TestProblem['code'], string>;

/** The limit named in the time limit message, in seconds. */
export const MAX_TIMEOUT_SECONDS = MAX_TEST_TIMEOUT_MS / 1000;

/** The name the teacher sees for the test a problem belongs to ('' if it has none yet). */
export function problemTestName(tests: readonly EditorTest[], p: TestProblem): string {
	const g = tests[p.test];
	if (!g) return '';
	if (g.kind !== 'calls') return g.name;
	const r = p.row === undefined ? g.rows[0] : g.rows[p.row];
	return r ? (r.name ?? r.call) : g.method;
}
