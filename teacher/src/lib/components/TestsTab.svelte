<!-- Tab "Tests" of the exercise editor (M21 / T103): one card per test (per call group for method calls).
     Edits `draft.tests` (editor model of @jide/shared/tests-model). The rules come from shared `validateEditorTests`;
     `problems` are shown at the fields once `showProblems` is set (after a blocked save). -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import CallCell from '#lib/components/CallCell.svelte';
	import InlineCode from '#lib/components/InlineCode.svelte';
	import { t, type Key } from '#lib/i18n.svelte.js';
	import {
		MATCH_MODES,
		MAX_TIMEOUT_SECONDS,
		PROBLEM_KEYS,
		addRow,
		addTest,
		deleteRow,
		deleteTest,
		moveTest,
		problemsAt,
		secondsText,
		setCall,
		setRowName,
		setTimeoutText,
		splitsOffRow,
		type TestKind
	} from '#lib/tests_edit.js';
	import type { EditorDocument } from '@jide/shared';
	import type { MatchMode } from '@jide/shared/tests';
	import type { TestProblem } from '@jide/shared/tests-model';
	import { tick } from 'svelte';

	interface Props {
		draft: EditorDocument;
		problems: TestProblem[];
		showProblems: boolean;
	}
	let { draft, problems, showProblems }: Props = $props();

	// Stable identity of a card (reorder and delete must not mix up Monaco instances or input state).
	const keys = new WeakMap<object, number>();
	let nextKey = 1;
	const keyOf = (g: object): number => {
		let k = keys.get(g);
		if (k === undefined) keys.set(g, (k = nextKey++));
		return k;
	};

	const shown = $derived(showProblems ? problems : []);
	function errors(test: number, field: TestProblem['field'], row?: number): string[] {
		return problemsAt(shown, test, field, row).map((p) => t(PROBLEM_KEYS[p.code] as Key, { max: MAX_TIMEOUT_SECONDS }));
	}

	// ---- add ----
	const defaultNames = { io: () => t('testsEd.kindIo'), code: () => t('testsEd.kindCode'), calls: () => '' } as const;
	async function add(kind: TestKind) {
		const g = addTest(draft.tests, kind, defaultNames[kind]());
		await tick();
		const card = document.getElementById(`tc-${keyOf(g)}`);
		card?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
		card?.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
	}

	// ---- delete (inline confirmation) ----
	let confirming = $state<number | null>(null);

	// ---- time limit: the text as typed (an incomplete number must not jump back) ----
	let timeText = $state<Record<number, string>>({});
	let timeOpen = $state<Record<number, boolean>>({});
	function onTime(g: { timeoutMs?: number }, key: number, text: string) {
		timeText[key] = text;
		setTimeoutText(g, text);
	}

	const matchLabel = (m: MatchMode): string =>
		t(m === 'lines' ? 'testsEd.matchLines' : m === 'trimmed' ? 'testsEd.matchTrimmed' : m === 'exact' ? 'testsEd.matchExact' : 'testsEd.matchContains');
	const matchHelp = (m: MatchMode): string =>
		t(m === 'lines' ? 'testsEd.helpLines' : m === 'trimmed' ? 'testsEd.helpTrimmed' : m === 'exact' ? 'testsEd.helpExact' : 'testsEd.helpContains');
	const otherModes = (m: MatchMode): string =>
		MATCH_MODES.filter((x) => x !== m)
			.map(matchLabel)
			.join(' · ');
	const kindLabel = (k: TestKind): string => t(k === 'calls' ? 'testsEd.kindCalls' : k === 'io' ? 'testsEd.kindIo' : 'testsEd.kindCode');
	const subText = (g: EditorDocument['tests'][number]): string =>
		g.kind === 'io'
			? t('testsEd.subIo')
			: g.kind === 'code'
				? t('testsEd.subCode')
				: g.rows.length === 0
					? t('testsEd.subCallsNone')
					: g.rows.length === 1
						? t('testsEd.subCallsOne')
						: t('testsEd.subCallsMany', { n: g.rows.length });
</script>

<div class="tests">
	<div class="top">
		<button type="button" class="add" onclick={() => add('calls')}>{t('testsEd.addCalls')}</button>
		<button type="button" class="add" onclick={() => add('io')}>{t('testsEd.addIo')}</button>
		<button type="button" class="add" onclick={() => add('code')}>{t('testsEd.addCode')}</button>
		<span class="hint">{t('testsEd.hint')}</span>
	</div>

	{#if draft.tests.length === 0}
		<p class="panel empty muted">{t('testsEd.empty')}</p>
	{/if}

	{#each draft.tests as g, i (keyOf(g))}
		{@const key = keyOf(g)}
		<section class="panel card" id="tc-{key}" aria-label={kindLabel(g.kind)}>
			<header class="head">
				<span class="pill {g.kind}">{kindLabel(g.kind)}</span>
				{#if g.kind === 'calls'}
					<h2 class="title method mono" title={t('testsEd.methodLabel')}>{g.method || t('testsEd.methodNone')}</h2>
				{:else}
					<input
						class="title"
						data-first
						type="text"
						aria-label={t('testsEd.nameLabel')}
						aria-invalid={errors(i, 'name').length > 0 ? 'true' : undefined}
						aria-describedby="tc-{key}-name-err"
						bind:value={g.name}
						autocomplete="off"
					/>
				{/if}
				<span class="sub">{subText(g)}</span>
				<span class="spacer"></span>
				<button type="button" class="icon" aria-label={t('testsEd.up')} title={t('testsEd.up')} disabled={i === 0} onclick={() => moveTest(draft.tests, i, -1)}>↑</button>
				<button type="button" class="icon" aria-label={t('testsEd.down')} title={t('testsEd.down')} disabled={i === draft.tests.length - 1} onclick={() => moveTest(draft.tests, i, 1)}>↓</button>
				<button type="button" class="link danger" onclick={() => (confirming = key)}>{t('testsEd.delete')}</button>
			</header>
			{#each errors(i, 'name') as m}<p class="error pad" id="tc-{key}-name-err" role="alert">{m}</p>{/each}
			{#each errors(i, 'card') as m}<p class="error pad" role="alert">{m}</p>{/each}

			{#if confirming === key}
				<div class="confirm" role="alertdialog" aria-label={t('testsEd.delete')}>
					<span>{g.kind === 'calls' && g.rows.length > 1 ? t('testsEd.deleteCallsText', { n: g.rows.length, name: g.method }) : t('testsEd.deleteText', { name: g.kind === 'calls' ? g.method || kindLabel('calls') : g.name })}</span>
					<span class="spacer"></span>
					<Button size="sm" onclick={() => (confirming = null)}>{t('common.cancel')}</Button>
					<Button
						size="sm"
						variant="danger-solid"
						onclick={() => {
							confirming = null;
							deleteTest(draft.tests, i);
						}}>{t('testsEd.delete')}</Button
					>
				</div>
			{/if}

			<div class="body">
				{#if g.kind === 'calls'}
					<div class="grid head-row" aria-hidden="true">
						<span>{t('testsEd.colCall')}</span>
						<span>{t('testsEd.colExpected')}</span>
						<span>{t('testsEd.colName')}</span>
						<span></span>
					</div>
					{#each g.rows as r, ri (ri)}
						{@const callErr = errors(i, 'call', ri)}
						{@const nameErr = errors(i, 'name', ri)}
						<div class="grid">
							<CallCell
								value={r.call}
								label="{t('testsEd.colCall')} {ri + 1}"
								placeholder={t('testsEd.callPlaceholder')}
								invalid={callErr.length > 0}
								errorId="tc-{key}-r{ri}-err"
								oninput={(v) => setCall(g, ri, v)}
							/>
							<input class="cellinput mono" type="text" aria-label="{t('testsEd.colExpected')} {ri + 1}" placeholder={t('testsEd.expectedPlaceholder')} bind:value={r.expected} autocomplete="off" spellcheck="false" />
							<input
								class="cellinput"
								type="text"
								aria-label="{t('testsEd.colName')} {ri + 1}"
								aria-invalid={nameErr.length > 0 ? 'true' : undefined}
								aria-describedby="tc-{key}-r{ri}-err"
								placeholder={t('testsEd.nameAsCall')}
								value={r.name ?? ''}
								oninput={(e) => setRowName(r, e.currentTarget.value)}
								autocomplete="off"
							/>
							<button type="button" class="icon x" aria-label={t('testsEd.deleteRow')} title={t('testsEd.deleteRow')} onclick={() => deleteRow(g, ri)}>×</button>
						</div>
						{#if splitsOffRow(g, ri)}<p class="hint split">{t('testsEd.splitHint')}</p>{/if}
						{#each [...callErr, ...nameErr] as m}<p class="error" id="tc-{key}-r{ri}-err" role="alert">{m}</p>{/each}
					{/each}
					{#each errors(i, 'rows') as m}<p class="error" role="alert">{m}</p>{/each}
					<button type="button" class="link addrow" onclick={() => addRow(g)}>{t('testsEd.addRow')}</button>
					<p class="hint note">{t('testsEd.callsNote')}</p>
				{:else if g.kind === 'io'}
					<div class="cols">
						<div class="field">
							<label for="tc-{key}-in">{t('testsEd.inputLabel')}</label>
							<textarea id="tc-{key}-in" class="mono" rows="4" bind:value={g.input} spellcheck="false"></textarea>
							<p class="hint">{t('testsEd.inputHint')}</p>
						</div>
						<div class="field">
							<label for="tc-{key}-out">{t('testsEd.outputLabel')}</label>
							<textarea id="tc-{key}-out" class="mono" rows="4" bind:value={g.expected} spellcheck="false" aria-invalid={errors(i, 'expected').length > 0 ? 'true' : undefined} aria-describedby="tc-{key}-out-err"></textarea>
							{#each errors(i, 'expected') as m}<p class="error" id="tc-{key}-out-err" role="alert">{m}</p>{/each}
						</div>
						<div class="field match">
							<label for="tc-{key}-match">{t('testsEd.matchLabel')}</label>
							<select id="tc-{key}-match" bind:value={g.match}>
								{#each MATCH_MODES as m (m)}<option value={m}>{matchLabel(m)}</option>{/each}
							</select>
							<p class="hint">{matchHelp(g.match)}</p>
							<p class="hint">{t('testsEd.helpOthers', { list: otherModes(g.match) })}</p>
							{@render timeField(g, key, i, true)}
						</div>
					</div>
				{:else}
					<InlineCode
						value={g.code}
						label={t('testsEd.codeLabel', { name: g.name })}
						failedLabel={t('editor.monacoFailed')}
						invalid={errors(i, 'code').length > 0}
						oninput={(v) => (g.code = v)}
					/>
					{#each errors(i, 'code') as m}<p class="error" role="alert">{m}</p>{/each}
					{@render timeField(g, key, i, false)}
				{/if}
				{#if g.kind === 'calls'}{@render timeField(g, key, i, false)}{/if}
			</div>
		</section>
	{/each}
</div>

{#snippet timeField(g: { timeoutMs?: number }, key: number, i: number, always: boolean)}
	{@const errs = errors(i, 'timeout')}
	{#if always || g.timeoutMs !== undefined || timeOpen[key]}
		<div class="time">
			<label for="tc-{key}-time">{t('testsEd.timeLabel')}</label>
			<input id="tc-{key}-time" class="num mono" type="text" inputmode="decimal" value={timeText[key] ?? secondsText(g.timeoutMs)} oninput={(e) => onTime(g, key, e.currentTarget.value)} aria-invalid={errs.length > 0 ? 'true' : undefined} aria-describedby="tc-{key}-time-err" autocomplete="off" />
			<span>{t('testsEd.timeUnit')}</span>
		</div>
		{#each errs as m}<p class="error" id="tc-{key}-time-err" role="alert">{m}</p>{/each}
	{:else}
		<button type="button" class="link small" onclick={() => (timeOpen[key] = true)}>{t('testsEd.timeSet')}</button>
	{/if}
{/snippet}

<style>
	.tests {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
	}
	.add {
		height: 34px;
		padding: 0 14px;
		border: 1.5px solid var(--primary);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--primary);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.add:hover {
		background: var(--primary-wash);
	}
	.hint {
		margin: 0;
		color: var(--text-muted);
		font-size: 12px;
		line-height: 17px;
	}
	.top .hint {
		margin-left: 6px;
	}
	.empty {
		margin: 0;
		padding: 24px;
		text-align: center;
	}
	.card {
		display: flex;
		flex-direction: column;
	}
	.head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px 18px;
	}
	.pill {
		flex: none;
		padding: 0 10px;
		border: 1px solid;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 600;
		line-height: 20px;
	}
	.pill.calls {
		border-color: #b7d9f8;
		background: #f1f8fe;
		color: #0d74ce;
	}
	.pill.io {
		border-color: #f2d27a;
		background: var(--warn-soft);
		color: var(--warn);
	}
	.pill.code {
		border-color: #d9c3ee;
		background: #f8f2fc;
		color: #8e4ec6;
	}
	.title {
		margin: 0;
		min-width: 120px;
		max-width: 320px;
		padding: 3px 8px;
		border: 1.5px solid transparent;
		border-radius: var(--radius);
		background: transparent;
		font-size: 15px;
		font-weight: 600;
	}
	input.title {
		flex: 0 1 280px;
	}
	input.title:hover {
		border-color: var(--border);
	}
	input.title:focus {
		border-color: var(--primary);
		background: var(--surface);
		outline: none;
	}
	input.title[aria-invalid='true'] {
		border-color: var(--danger);
	}
	h2.title {
		padding-left: 0;
		border: 0;
	}
	.sub {
		color: var(--text-muted);
		font-size: 12px;
	}
	.spacer {
		flex: 1;
	}
	.icon {
		width: 30px;
		height: 30px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font-size: 14px;
		cursor: pointer;
	}
	.icon:disabled {
		color: var(--text-ghost);
		cursor: not-allowed;
	}
	.icon.x {
		border-color: transparent;
		background: transparent;
		color: var(--text-muted);
		font-size: 18px;
	}
	.icon.x:hover {
		color: var(--danger);
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--primary);
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}
	.link:hover {
		text-decoration: underline;
	}
	.link.danger {
		color: var(--danger);
	}
	.link.small {
		align-self: flex-start;
		font-size: 12px;
	}
	.addrow {
		align-self: flex-start;
	}
	.confirm {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0 18px 10px;
		padding: 10px 12px;
		border-radius: var(--radius);
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 13px;
	}
	.body {
		container-type: inline-size;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 4px 18px 18px;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) 30px;
		gap: 10px;
		align-items: center;
	}
	.head-row {
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 500;
	}
	.cellinput {
		height: 36px;
		min-width: 0;
		padding: 0 10px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 13px;
	}
	.cellinput:focus,
	textarea:focus,
	select:focus,
	.num:focus {
		border-color: var(--primary);
		outline: none;
	}
	[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.note {
		margin-top: 2px;
	}
	/* Eingabe | Erwartete Ausgabe | Vergleich; stacked when the card is narrow. */
	.cols {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 16px;
		align-items: start;
	}
	@container (max-width: 700px) {
		.cols {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.field label,
	.time label {
		font-size: 13px;
		font-weight: 500;
	}
	textarea {
		padding: 8px 10px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 13px;
		line-height: 20px;
		resize: vertical;
	}
	select {
		align-self: stretch;
		min-width: 0;
		height: 36px;
		padding: 0 10px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 13px;
	}
	.time {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
	.num {
		width: 64px;
		height: 32px;
		padding: 0 8px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		text-align: right;
		font-size: 13px;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 12px;
		line-height: 17px;
	}
	.pad {
		padding: 0 18px 8px;
	}
</style>
