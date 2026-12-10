<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { highlightJava, splitHighlightedLines } from '#lib/highlight.js';
	import { lineCommentsText, symbolLabelAttrs, symbolName, symbolNameVisible, symbolText, symbolTone } from '#lib/matrix.js';
	import { formatDateTime } from '#lib/time.js';

	let { data } = $props();
	const course = $derived(data.course);
	const h = $derived(data.handin);

	// Selected file tab; reset when another hand-in is opened.
	let picked = $state<{ id: number; index: number }>({ id: -1, index: 0 });
	const index = $derived(picked.id === h.id ? Math.min(picked.index, h.files.length - 1) : 0);
	const file = $derived(h.files[index]);
	// A trailing newline would show as an empty last line.
	const source = $derived(file ? file.content.replace(/\n$/, '') : '');
	const lines = $derived(splitHighlightedLines(highlightJava(source)));
	const grade = $derived(h.grade);
	// Line comments of the shown file, by line number.
	const commentsByLine = $derived.by(() => {
		const map = new Map<number, string[]>();
		for (const c of grade?.lineComments ?? []) {
			if (c.path !== file?.path) continue;
			map.set(c.line, [...(map.get(c.line) ?? []), c.text]);
		}
		return map;
	});

	const tests = $derived(h.testSummary);
	const toneClass = $derived(!tests || tests.total === 0 ? '' : tests.passed >= tests.total ? 'good' : 'partial');
	const nameOf = (id: number) => data.names[id] ?? t('handin.next');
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
		{#if grade}<span class="chip grade {symbolTone(grade.symbol)}" {...symbolLabelAttrs(grade.symbol)}>{t('handin.graded', { symbol: symbolText(grade.symbol) })}</span>{/if}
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
							<div class="line"><span class="gutter" aria-hidden="true">{n + 1}</span><pre class="code"><code>{@html line}</code></pre></div>
							{#each commentsByLine.get(n + 1) ?? [] as text}
								<div class="lc"><span aria-hidden="true">💬</span> {text}</div>
							{/each}
						{/each}
					</div>
				</div>
			{:else}
				<p class="muted pad">{t('handin.noFiles')}</p>
			{/if}
		</div>

		<div class="infocol">
			{#if grade}
				<div class="panel card-pad">
					<span class="card-title">{t('handin.gradeTitle')}</span>
					<div class="kv">
						<span>{t('handin.grade')}</span>
						<span class="sym {symbolTone(grade.symbol)}" {...symbolLabelAttrs(grade.symbol)}>{symbolText(grade.symbol)}{#if symbolNameVisible()}&nbsp; {symbolName(grade.symbol)}{/if}</span>
					</div>
					<div class="kv"><span>{t('handin.gradedAt')}</span><span>{formatDateTime(grade.gradedAt)}</span></div>
					<div class="kv"><span>{t('handin.submission')}</span><span class="locked">{t('handin.locked')}</span></div>
					{#if grade.comment.trim() !== ''}<div class="gcomment">„{grade.comment}“</div>{/if}
					<span class="small">
						{t('handin.lockedHint', { name: h.student.name.split(' ')[0] ?? '' })}
						{lineCommentsText(grade.lineComments.length)}
					</span>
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
