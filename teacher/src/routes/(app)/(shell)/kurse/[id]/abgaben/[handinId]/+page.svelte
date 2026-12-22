<script lang="ts">
	import { untrack } from 'svelte';
	import { beforeNavigate, goto, invalidateAll } from '$app/navigation';
	import { api, ApiError } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import { t } from '#lib/i18n.svelte.js';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import {
		COMMENT_MAX,
		LINE_COMMENT_MAX,
		LINE_COMMENTS_MAX,
		SYMBOLS,
		canAcceptLineComment,
		canAddLineComment,
		canSave,
		draftFromGrade,
		emptyDraft,
		isDirty,
		newest,
		removeLineComment,
		setLineComment,
		setPendingDraft,
		takePendingDraft,
		toRequestBody,
		type Draft
	} from '#lib/grading.js';
	import { highlightJava, splitHighlightedLines } from '#lib/highlight.js';
	import { lineCommentsText, symbolLabelAttrs, symbolName, symbolNameVisible, symbolText, symbolTone } from '#lib/matrix.js';
	import { formatDateTime, toLocalParts } from '#lib/time.js';
	import type { HandInDetail } from '#lib/types.js';

	let { data } = $props();
	const course = $derived(data.course);
	const h = $derived(data.handin);
	const firstName = $derived(h.student.name.split(' ')[0] ?? '');

	// Selected file tab; reset when another hand-in is opened.
	let picked = $state<{ id: number; index: number }>({ id: -1, index: 0 });
	const index = $derived(picked.id === h.id ? Math.min(picked.index, h.files.length - 1) : 0);
	const file = $derived(h.files[index]);
	// A trailing newline would show as an empty last line.
	const source = $derived(file ? file.content.replace(/\n$/, '') : '');
	const lines = $derived(splitHighlightedLines(highlightJava(source)));
	const grade = $derived(h.grade);

	// ---- grading form (M22) ----
	let form = $state<{ handinId: number; base: Draft; draft: Draft } | null>(null);
	const formOpen = $derived(form !== null && form.handinId === h.id && h.canGrade);
	const draft = $derived(formOpen && form ? form.draft : null);
	const dirty = $derived(formOpen && form ? isDirty(form.draft, form.base) : false);
	let editor = $state<{ path: string; line: number; index: number | null; text: string } | null>(null);
	let saving = $state(false);
	let saveError = $state('');
	let newer = $state<{ id: number; at: string } | null>(null);
	let withdrawOpen = $state(false);
	let withdrawing = $state(false);
	let withdrawError = $state('');
	let leaveTo = $state<URL | null>(null);
	let leaveOpen = $state(false);
	let leaving = false;

	// Reset transient state when another hand-in is shown; pick up a draft carried over from a newer-hand-in conflict.
	$effect(() => {
		const id = h.id;
		untrack(() => {
			editor = null;
			newer = null;
			saveError = '';
			const carried = h.canGrade ? takePendingDraft(id) : null;
			if (carried) form = { handinId: id, base: emptyDraft(), draft: carried };
		});
	});

	const lcText = (n: number): string => (n === 1 ? t('handin.lcOne') : t('handin.lcMany', { n }));

	function startForm(): void {
		const base = grade ? draftFromGrade(grade) : emptyDraft();
		form = { handinId: h.id, base, draft: structuredClone(base) };
	}
	function startLine(n: number): void {
		if (!h.canGrade || !file) return;
		if (!formOpen) startForm();
		editor = { path: file.path, line: n, index: null, text: '' };
	}
	function editLine(i: number): void {
		const c = draft?.lineComments[i];
		if (c) editor = { path: c.path, line: c.line, index: i, text: c.text };
	}
	function applyLine(): void {
		if (!editor || !form || !canAcceptLineComment(editor.text)) return;
		if (editor.index === null && !canAddLineComment(form.draft)) return;
		form.draft = setLineComment(form.draft, { path: editor.path, line: editor.line, text: editor.text }, editor.index);
		editor = null;
	}
	function deleteLine(i: number): void {
		if (!form) return;
		form.draft = removeLineComment(form.draft, i);
		if (editor?.index === i) editor = null;
	}
	function cancelForm(): void {
		form = null;
		editor = null;
		newer = null;
		saveError = '';
	}

	async function save(): Promise<void> {
		if (!form || !canSave(form.draft) || saving) return;
		saving = true;
		saveError = '';
		try {
			await api(`/teacher/handins/${h.id}/grade`, { method: 'PUT', body: toRequestBody(form.draft) });
			form = null;
			editor = null;
			await invalidateAll();
		} catch (err) {
			if (err instanceof ApiError && err.status === 409 && err.code === 'NEWER_HANDIN') {
				try {
					const latest = newest((await api<{ handin: HandInDetail }>(`/teacher/handins/${h.id}`)).handin.history);
					if (latest && latest.id !== h.id) newer = { id: latest.id, at: latest.submittedAt };
					else saveError = err.message;
				} catch {
					saveError = err.message;
				}
			} else saveError = err instanceof Error ? err.message : t('common.wrong');
		} finally {
			saving = false;
		}
	}

	async function takeDraftToNewer(): Promise<void> {
		if (!form || !newer) return;
		setPendingDraft(newer.id, form.draft);
		const id = newer.id;
		form = null;
		editor = null;
		await goto(`/kurse/${course.id}/abgaben/${id}`, { invalidateAll: true });
	}

	async function withdraw(): Promise<void> {
		withdrawing = true;
		withdrawError = '';
		try {
			await api(`/teacher/handins/${h.id}/grade`, { method: 'DELETE' });
			withdrawOpen = false;
			await invalidateAll();
		} catch (err) {
			withdrawError = err instanceof Error ? err.message : t('common.wrong');
		} finally {
			withdrawing = false;
		}
	}

	// Leave guard: in-app navigation asks; closing the tab gets the browser's own prompt (SvelteKit hooks beforeunload for willUnload).
	beforeNavigate(({ cancel, to, willUnload }) => {
		if (!dirty || leaving) return;
		cancel();
		if (willUnload || !to) return;
		leaveTo = to.url;
		leaveOpen = true;
	});
	async function discardAndLeave(): Promise<void> {
		const to = leaveTo;
		leaveOpen = false;
		leaving = true;
		cancelForm();
		if (to) await goto(to);
		leaving = false;
	}

	// Line comments of the shown file by line number: the draft while editing, the saved grade otherwise.
	const commentsByLine = $derived.by(() => {
		const map = new Map<number, { text: string; i: number }[]>();
		const list = draft ? draft.lineComments : (grade?.lineComments ?? []);
		list.forEach((c, i) => {
			if (c.path !== file?.path) return;
			map.set(c.line, [...(map.get(c.line) ?? []), { text: c.text, i }]);
		});
		return map;
	});
	const savedLineCount = $derived(grade?.lineComments.length ?? 0);
	const newestItem = $derived(newest(h.history));

	const tests = $derived(h.testSummary);
	const toneClass = $derived(!tests || tests.total === 0 ? '' : tests.passed >= tests.total ? 'good' : 'partial');
	const nameOf = (id: number) => data.names[id] ?? t('handin.next');

	function focusEl(node: HTMLElement): void {
		node.focus();
	}
	function lineKey(e: KeyboardEvent): void {
		if (e.key === 'Escape') {
			e.stopPropagation();
			e.preventDefault();
			editor = null;
		} else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			applyLine();
		}
	}
</script>

<svelte:head><title>{h.student.name} · {h.exercise.title} · {t('app.title')}</title></svelte:head>

<PageHeader
	title={h.student.name}
	crumbs={[
		{ label: t('submissions.title'), href: `/kurse/${course.id}/abgaben` },
		{ label: h.exercise.title, href: `/kurse/${course.id}/abgaben/aufgabe/${encodeURIComponent(h.exercise.id)}` },
		{ label: h.student.name }
	]}
>
	{#snippet badge()}
		{#if h.late}<span class="chip late">{t('handin.late')}</span>{/if}
		{#if !h.canGrade}<span class="chip grey">{t('handin.older')}</span>{/if}
		{#if formOpen}
			<span class="chip warn">{t('handin.draftChip')}</span>
		{:else if grade}
			<span class="chip grade {symbolTone(grade.symbol)}" {...symbolLabelAttrs(grade.symbol)}>{t('handin.graded', { symbol: symbolText(grade.symbol) })}</span>
		{/if}
	{/snippet}
	{#snippet actions()}
		{#if h.previous}
			<Button href="/kurse/{course.id}/abgaben/{h.previous.handinId}">← {nameOf(h.previous.studentId)}</Button>
		{/if}
		{#if h.next}
			<Button href="/kurse/{course.id}/abgaben/{h.next.handinId}">{nameOf(h.next.studentId)} →</Button>
		{/if}
	{/snippet}
</PageHeader>

<div class="body">
	<div class="split">
		<div class="panel codeview">
			<div class="ftabs" role="tablist">
				{#each h.files as f, i (f.path)}
					<button role="tab" aria-selected={i === index} class="ftab" class:active={i === index} onclick={() => (picked = { id: h.id, index: i })}>
						{f.path}
					</button>
				{/each}
			</div>
			{#if file}
				<div class="code-area" role="tabpanel">
					<div class="lines">
						{#each lines as line, n (n)}
							<div class="line" class:active={editor !== null && editor.path === file.path && editor.line === n + 1}>
								{#if h.canGrade}
									<button class="gutter add" type="button" aria-label={t('handin.lineTooltip', { n: n + 1 })} onclick={() => startLine(n + 1)}>
										<span class="num">{n + 1}</span><span class="plus" aria-hidden="true">+</span><span class="tip" aria-hidden="true">{t('handin.lineTooltip', { n: n + 1 })}</span>
									</button>
								{:else}
									<span class="gutter" aria-hidden="true">{n + 1}</span>
								{/if}
								<pre class="code"><code>{@html line}</code></pre>
							</div>
							{#each commentsByLine.get(n + 1) ?? [] as c (c.i)}
								{#if formOpen && editor && editor.index === c.i}
									{@render lineEditor()}
								{:else}
									<div class="lc">
										<span aria-hidden="true">💬</span>
										<span class="lc-text">{c.text}</span>
										{#if formOpen}
											<span class="lc-actions">
												<button type="button" class="link" onclick={() => editLine(c.i)}>{t('handin.lineEdit')}</button>
												<button type="button" class="link del" onclick={() => deleteLine(c.i)}>{t('handin.lineDelete')}</button>
											</span>
										{/if}
									</div>
								{/if}
							{/each}
							{#if editor && editor.index === null && editor.path === file.path && editor.line === n + 1}
								{@render lineEditor()}
							{/if}
						{/each}
					</div>
				</div>
			{:else}
				<p class="muted pad">{t('handin.noFiles')}</p>
			{/if}
		</div>

		<div class="infocol">
			{#if formOpen && draft}
				<div class="panel card-pad">
					<span class="card-title">{t('handin.gradeTitle')}</span>
					<span class="label">{t('handin.grade')}</span>
					<div class="symbols" role="group" aria-label={t('handin.grade')}>
						{#each SYMBOLS as s (s)}
							<button
								type="button"
								class="symbtn {symbolTone(s)}"
								class:on={draft.symbol === s}
								aria-pressed={draft.symbol === s}
								title={symbolName(s)}
								aria-label={symbolName(s)}
								onclick={() => form && (form.draft.symbol = s)}
							>{symbolText(s)}</button>
						{/each}
					</div>
					{#if draft.symbol}
						<span class="symname sym {symbolTone(draft.symbol)}">{symbolText(draft.symbol)}&nbsp; {symbolName(draft.symbol)}</span>
					{/if}
					<label class="label" for="overall">{t('handin.overall')} <span class="faint">· {t('handin.overallHint', { name: firstName })}</span></label>
					<textarea id="overall" rows="4" bind:value={form!.draft.comment}></textarea>
					<span class="counter" class:over={draft.comment.length > COMMENT_MAX}>{t('handin.counter', { n: draft.comment.length, max: COMMENT_MAX })}</span>
					<span class="lcsum">💬 <b>{t('handin.lineCommentsInCode', { lineComments: lcText(draft.lineComments.length) })}</b></span>
					{#if newer}
						<div class="newer" role="alert">
							<span>{t('handin.newerBox', { name: firstName, time: toLocalParts(newer.at).time })}</span>
							<span class="newer-keep">
								{draft.lineComments.length === 0
									? t('handin.newerKeepNone')
									: draft.lineComments.length === 1
										? t('handin.newerKeepOne')
										: t('handin.newerKeep', { n: draft.lineComments.length })}
							</span>
							<Button variant="primary" size="sm" block onclick={takeDraftToNewer}>{t('handin.newerGo')}</Button>
						</div>
					{:else}
						<div class="lock-notice">{t('handin.lockNotice', { name: firstName })}</div>
						{#if saveError}<div class="alert" role="alert">{saveError}</div>{/if}
					{/if}
					<div class="btnrow">
						<Button onclick={cancelForm}>{t('handin.cancel')}</Button>
						<Button variant="primary" loading={saving} disabled={!canSave(draft) || newer !== null} onclick={save}>{t('handin.save')}</Button>
					</div>
				</div>
			{:else if grade}
				<div class="panel card-pad">
					<span class="card-title">{t('handin.gradeTitle')}</span>
					<div class="kv">
						<span>{t('handin.grade')}</span>
						<span class="sym {symbolTone(grade.symbol)}" {...symbolLabelAttrs(grade.symbol)}>{symbolText(grade.symbol)}{#if symbolNameVisible()}&nbsp; {symbolName(grade.symbol)}{/if}</span>
					</div>
					<div class="kv"><span>{t('handin.gradedAt')}</span><span>{formatDateTime(grade.gradedAt)}</span></div>
					<div class="kv"><span>{t('handin.gradedBy')}</span><span>{grade.source === 'web' ? t('handin.byWeb') : t('handin.byApi')}</span></div>
					<div class="kv"><span>{t('handin.submission')}</span><span class="locked">{t('handin.locked')}</span></div>
					{#if grade.comment.trim() !== ''}<div class="gcomment">{t('handin.quote', { text: grade.comment })}</div>{/if}
					<span class="small">
						{t('handin.lockedHint', { name: firstName })}
						{lineCommentsText(grade.lineComments.length)}
					</span>
					{#if h.canGrade}
						<div class="btnrow">
							<Button onclick={startForm}>{t('handin.edit')}</Button>
							<Button variant="danger" onclick={() => ((withdrawError = ''), (withdrawOpen = true))}>{t('handin.withdraw')}</Button>
						</div>
					{/if}
				</div>
			{:else if h.canGrade}
				<div class="panel card-pad">
					<span class="card-title">{t('handin.gradeTitle')}</span>
					<span class="muted">{t('handin.notGraded')}</span>
					<Button variant="primary" block onclick={startForm}>{t('handin.gradeAction')}</Button>
					<span class="small">{t('handin.gradeHint', { name: firstName })}</span>
				</div>
			{:else}
				<div class="panel card-pad">
					<span class="card-title">{t('handin.gradeTitle')}</span>
					<span class="muted">{t('handin.olderText')}</span>
					{#if newestItem}
						<Button block href="/kurse/{course.id}/abgaben/{newestItem.id}">{t('handin.toNewest', { time: toLocalParts(newestItem.submittedAt).time })}</Button>
					{/if}
				</div>
			{/if}
			<div class="panel card-pad">
				<span class="card-title">{t('handin.submission')}</span>
				<div class="kv"><span>{t('handin.submittedAt')}</span><span>{formatDateTime(h.submittedAt)}</span></div>
				<div class="kv"><span>{t('handin.deadline')}</span><span>{formatDateTime(h.exercise.deadline)}</span></div>
				<div class="kv">
					<span>{t('handin.testsLocal')}</span>
					{#if tests}<span class="tests {toneClass}">{t('handin.testsOf', { passed: tests.passed, total: tests.total })}</span>{:else}<span>–</span>{/if}
				</div>
			</div>
			<div class="panel card-pad">
				<span class="card-title">{t('handin.testResults')}</span>
				{#if tests}
					<div class="trow">
						<span class={tests.passed >= tests.total ? 'pass' : 'fail'}>{tests.passed >= tests.total ? '✓' : '✗'}</span>
						{t('handin.testsPassed', { passed: tests.passed, total: tests.total })}
					</div>
				{:else}
					<span class="muted">{t('handin.noTests')}</span>
				{/if}
				<span class="small">{t('handin.testsHint')}</span>
			</div>
			<div class="panel card-pad">
				<span class="card-title">{t('handin.history', { n: h.history.length, unit: h.history.length === 1 ? t('handin.unitOne') : t('handin.unitMany') })}</span>
				{#each h.history as item, i (item.id)}
					<a class="hist" class:cur={item.id === h.id} href="/kurse/{course.id}/abgaben/{item.id}">
						<span>{formatDateTime(item.submittedAt)}</span>
						<span>{#if item.late}{t('handin.late')}{/if}{#if item.late && i === 0} · {/if}{#if i === 0}{t('handin.counts')}{/if}{#if item.graded}{i === 0 || item.late ? ' · ' : ''}🔒{/if}</span>
					</a>
				{/each}
			</div>
		</div>
	</div>
</div>

{#snippet lineEditor()}
	{#if editor}
		<div class="editor">
			<span class="etitle">{t('handin.lineEditorTitle', { n: editor.line })}</span>
			<textarea rows="2" use:focusEl bind:value={editor.text} onkeydown={lineKey} aria-label={t('handin.lineEditorTitle', { n: editor.line })}></textarea>
			<div class="erow">
				<span class="small">{t('handin.lineEditorHint')}</span>
				{#if editor.text.length > LINE_COMMENT_MAX}<span class="counter over">{t('handin.counter', { n: editor.text.length, max: LINE_COMMENT_MAX })}</span>{/if}
				{#if editor.index === null && form && !canAddLineComment(form.draft)}<span class="counter over">{t('handin.lineLimit', { max: LINE_COMMENTS_MAX })}</span>{/if}
				<span class="spacer-flex"></span>
				<Button size="sm" onclick={() => (editor = null)}>{t('handin.cancel')}</Button>
				<Button size="sm" variant="primary" disabled={!canAcceptLineComment(editor.text) || (editor.index === null && !!form && !canAddLineComment(form.draft))} onclick={applyLine}>{t('handin.lineApply')}</Button>
			</div>
		</div>
	{/if}
{/snippet}

<Dialog bind:open={withdrawOpen} title={t('handin.withdrawTitle')}>
	<p class="muted">
		{savedLineCount > 0
			? t('handin.withdrawBody', { lineComments: lcText(savedLineCount), name: firstName })
			: t('handin.withdrawBodyNone', { name: firstName })}
	</p>
	{#if withdrawError}<div class="alert" role="alert">{withdrawError}</div>{/if}
	<div class="btnrow end">
		<Button onclick={() => (withdrawOpen = false)}>{t('handin.cancel')}</Button>
		<Button variant="danger-solid" loading={withdrawing} onclick={withdraw}>{t('handin.withdrawConfirm')}</Button>
	</div>
</Dialog>

<Dialog bind:open={leaveOpen} title={t('handin.discardTitle')}>
	<p class="muted">{t('handin.discardBody', { name: firstName })}</p>
	<div class="btnrow end">
		<Button onclick={() => (leaveOpen = false)}>{t('handin.keepEditing')}</Button>
		<Button variant="danger-solid" onclick={discardAndLeave}>{t('handin.discard')}</Button>
	</div>
</Dialog>

<style>
	.codeview {
		flex: 1;
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
	}
	.ftabs {
		display: flex;
		gap: 2px;
		padding: 8px 8px 0;
		background: var(--surface-alt);
		border-bottom: 1px solid var(--border);
		overflow-x: auto;
	}
	.ftab {
		padding: 7px 14px;
		border: 0;
		border-radius: 6px 6px 0 0;
		background: none;
		color: var(--text-muted);
		font-size: 13px;
		cursor: pointer;
		white-space: nowrap;
	}
	.ftab.active {
		background: var(--surface);
		color: var(--text);
		font-weight: 500;
	}
	.code-area {
		display: flex;
		padding: 12px 0;
		overflow-x: auto;
		font-family: var(--font-mono);
		font-size: 13.5px;
		line-height: 22px;
	}
	.lines {
		min-width: 100%;
	}
	.line {
		display: flex;
		min-height: 22px;
	}
	.gutter {
		flex: none;
		width: 50px;
		padding-right: 14px;
		text-align: right;
		color: var(--text-ghost);
		user-select: none;
	}
	.line.active {
		background: var(--primary-wash);
	}
	.gutter.add {
		position: relative;
		height: 22px;
		padding: 0 14px 0 0;
		border: 0;
		background: none;
		font: inherit;
		cursor: pointer;
	}
	.gutter.add .plus {
		display: none;
		position: absolute;
		top: 1px;
		right: 14px;
		width: 20px;
		height: 20px;
		align-items: center;
		justify-content: center;
		border-radius: 5px;
		background: var(--primary);
		color: var(--text-inverse);
		font-weight: 700;
		line-height: 1;
	}
	.gutter.add .tip {
		display: none;
		position: absolute;
		top: 50%;
		left: calc(100% + 4px);
		transform: translateY(-50%);
		z-index: 5;
		padding: 4px 8px;
		border-radius: 6px;
		background: var(--text);
		color: var(--text-inverse);
		font-size: 12px;
		font-weight: 500;
		line-height: 1.4;
		text-align: left;
		white-space: nowrap;
		pointer-events: none;
	}
	.gutter.add:hover .tip,
	.gutter.add:focus-visible .tip {
		display: block;
	}
	.gutter.add:hover .num,
	.gutter.add:focus-visible .num {
		visibility: hidden;
	}
	.gutter.add:hover .plus,
	.gutter.add:focus-visible .plus {
		display: inline-flex;
	}
	.lc {
		display: flex;
		gap: 6px;
		align-items: baseline;
	}
	.lc-text {
		flex: 1;
		white-space: pre-wrap;
	}
	.lc-actions {
		display: flex;
		gap: 10px;
	}
	.link {
		border: 0;
		background: none;
		padding: 0;
		color: var(--primary);
		font-size: 12px;
		cursor: pointer;
	}
	.link.del {
		color: var(--danger);
	}
	.editor {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 4px 16px 4px 64px;
		padding: 10px 12px;
		border: 1.5px solid var(--primary);
		border-radius: 10px;
		background: var(--surface);
		font-family: var(--font-sans);
		font-size: 12.5px;
		line-height: 18px;
		white-space: normal;
	}
	.etitle {
		color: var(--text-muted);
		font-size: 12px;
	}
	.erow {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.spacer-flex {
		flex: 1;
	}
	textarea {
		width: 100%;
		padding: 8px 10px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 13px;
		line-height: 1.45;
		resize: vertical;
	}
	textarea:focus {
		outline: 2px solid var(--primary-line);
		border-color: var(--primary);
	}
	.label {
		color: var(--text-muted);
		font-size: 13px;
	}
	.faint {
		color: var(--text-faint);
		font-size: 12px;
	}
	.symbols {
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		gap: 8px;
	}
	.symbtn {
		height: 34px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		font-size: 14px;
		font-weight: 600;
		cursor: pointer;
	}
	.symbtn.good {
		color: var(--success);
	}
	.symbtn.mid {
		color: var(--warn);
	}
	.symbtn.bad {
		color: var(--danger);
	}
	.symbtn.good.on {
		background: var(--success-soft);
		border-color: var(--success);
	}
	.symbtn.mid.on {
		background: var(--warn-soft);
		border-color: var(--warn);
	}
	.symbtn.bad.on {
		background: var(--danger-soft);
		border-color: var(--danger);
	}
	.symname {
		font-size: 12px;
	}
	.counter {
		font-size: 12px;
		color: var(--text-faint);
	}
	.counter.over {
		color: var(--danger);
	}
	.lcsum {
		font-size: 13px;
	}
	.lock-notice {
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
		line-height: 1.4;
	}
	.newer {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border: 1px solid var(--danger-dot);
		border-radius: 8px;
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 12.5px;
		font-weight: 400;
		line-height: 1.4;
	}
	.newer :global(.btn) {
		height: auto;
		padding: 6px 12px;
		border-radius: 6px;
		font-size: 12.5px;
		font-weight: 500;
	}
	.newer-keep {
		color: var(--text-muted);
		font-size: 12px;
	}
	.btnrow {
		display: flex;
		gap: 10px;
	}
	.btnrow :global(.btn.primary) {
		flex: 1;
	}
	.btnrow.end {
		justify-content: flex-end;
	}
	.lc {
		margin: 3px 16px 3px 64px;
		padding: 5px 10px;
		border: 1px solid var(--primary-line);
		border-radius: 8px;
		background: var(--primary-wash);
		color: var(--text-body);
		font-family: var(--font-sans);
		font-size: 12.5px;
		line-height: 18px;
		white-space: normal;
	}
	.chip.grade.good {
		background: var(--success-soft);
		color: var(--success);
	}
	.chip.grade.mid {
		background: var(--warn-soft);
		color: var(--warn);
	}
	.chip.grade.bad {
		background: var(--danger-soft);
		color: var(--danger);
	}
	.sym {
		font-weight: 600;
	}
	.sym.good {
		color: var(--success);
	}
	.sym.mid {
		color: var(--warn);
	}
	.sym.bad {
		color: var(--danger);
	}
	.locked {
		font-weight: 600;
	}
	.gcomment {
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--surface-alt);
		color: var(--text-body);
		font-size: 13px;
		line-height: 1.45;
		white-space: pre-wrap;
	}
	.code {
		margin: 0;
		font: inherit;
		white-space: pre;
	}
	.code code {
		font: inherit;
	}
	.pad {
		padding: 18px;
	}
	/* highlight.js token colours from the design */
	.code :global(.hljs-keyword),
	.code :global(.hljs-literal) {
		color: #8e4ec6;
	}
	.code :global(.hljs-type),
	.code :global(.hljs-built_in),
	.code :global(.hljs-title.class_),
	.code :global(.hljs-title.class_.inherited__) {
		color: #0d74ce;
	}
	.code :global(.hljs-string) {
		color: var(--success);
	}
	.code :global(.hljs-number) {
		color: var(--warn);
	}
	.code :global(.hljs-comment),
	.code :global(.hljs-doctag) {
		color: var(--text-faint);
		font-style: italic;
	}
	.code :global(.hljs-title.function_) {
		font-weight: 600;
	}
	.code :global(.hljs-meta) {
		color: var(--text-muted);
	}
	.kv {
		display: flex;
		justify-content: space-between;
		font-size: 13px;
	}
	.kv span:first-child {
		color: var(--text-muted);
	}
	.tests.good {
		color: var(--success);
		font-weight: 600;
	}
	.tests.partial {
		color: var(--warn);
		font-weight: 600;
	}
	.trow {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 13px;
	}
	.pass,
	.fail {
		width: 14px;
		font-weight: 700;
	}
	.pass {
		color: var(--success);
	}
	.fail {
		color: var(--danger);
	}
	.hist {
		display: flex;
		justify-content: space-between;
		padding: 6px 8px;
		border-radius: 6px;
		font-size: 13px;
		color: inherit;
		text-decoration: none;
	}
	.hist:hover {
		background: var(--surface-alt);
	}
	.hist.cur {
		background: var(--primary-soft);
		color: var(--primary);
		font-weight: 500;
	}
</style>
