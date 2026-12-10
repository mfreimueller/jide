<script lang="ts">
	import { download } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import KindPill from '#lib/components/KindPill.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { courseLabel } from '#lib/course.svelte.js';
	import { messageOf } from '#lib/errors.js';
	import { t } from '#lib/i18n.svelte.js';
	import { symbolLabelAttrs, symbolText, symbolTone } from '#lib/matrix.js';
	import { exerciseRows, summarize, testsTone } from '#lib/submissions.js';
	import { formatDateTime } from '#lib/time.js';

	let { data } = $props();
	const course = $derived(data.course);
	const ex = $derived(summarize(data.matrix).find((e) => e.id === data.exerciseId)!);

	let query = $state('');
	let onlyMissing = $state(false);
	let zipBusy = $state(false);
	let error = $state<string | null>(null);

	const rows = $derived(exerciseRows(data.matrix, data.exerciseId, { query, onlyMissing }));

	async function zip() {
		zipBusy = true;
		error = null;
		try {
			await download(`/teacher/courses/${course.id}/exercises/${encodeURIComponent(ex.id)}/handins.zip`, `${ex.id}-abgaben.zip`);
		} catch (err) {
			error = messageOf(err);
		} finally {
			zipBusy = false;
		}
	}
</script>

<svelte:head><title>{ex.title} · {t('submissions.title')} · {courseLabel(course)} · {t('app.title')}</title></svelte:head>

<PageHeader
	title={ex.title}
	crumbs={[{ label: t('submissions.title'), href: `/kurse/${course.id}/abgaben` }, { label: ex.title }]}
>
	{#snippet badge()}<KindPill kind={ex.kind} />{/snippet}
	{#snippet sub()}
		{ex.deadline ? t('submissions.deadline', { when: formatDateTime(ex.deadline) }) : t('time.noDeadline')}
		· {t('submissions.summaryHandedIn', { done: ex.handedIn, total: ex.students })}
		{#if ex.late > 0}· {t('submissions.summaryLate', { n: ex.late })}{/if}
		{#if ex.graded > 0}· {t('submissions.summaryGraded', { n: ex.graded })}{/if}
	{/snippet}
	{#snippet actions()}
		<Button loading={zipBusy} onclick={zip}>{t('submissions.zip')}</Button>
	{/snippet}
</PageHeader>

<div class="body">
	<div class="toolbar">
		<input class="search" type="search" bind:value={query} placeholder={t('submissions.searchPlaceholder')} aria-label={t('submissions.search')} />
		<Button pressed={onlyMissing} onclick={() => (onlyMissing = !onlyMissing)}>{t('submissions.onlyMissing')}</Button>
	</div>

	{#if error}<p class="alert" role="alert">{error}</p>{/if}

	<div class="panel table">
		<table class="data">
			<thead>
				<tr>
					<th>{t('submissions.colStudent')}</th>
					<th>{t('submissions.colStatus')}</th>
					<th>{t('submissions.colLast')}</th>
					<th>{t('submissions.colTests')}</th>
					<th>{t('submissions.colCount')}</th>
					<th>{t('submissions.colGrade')}</th>
					<th class="go"></th>
				</tr>
			</thead>
			<tbody>
				{#each rows as r (r.studentId)}
					{@const tone = testsTone(r.testSummary)}
					<tr class:open={r.handinId !== null} class:none={r.handinId === null}>
						<td class="name">
							{#if r.handinId !== null}
								<a class="cover" href="/kurse/{course.id}/abgaben/{r.handinId}">{r.name}</a>
							{:else}
								{r.name}
							{/if}
							{#if r.isNew}<span class="chip new">{t('row.new')}</span>{/if}
						</td>
						<td>
							<span class="chip" class:ok={r.status === 'submitted'} class:late={r.status === 'late'} class:grey={r.status === 'none'}>
								{r.status === 'submitted' ? t('submissions.statusSubmitted') : r.status === 'late' ? t('submissions.statusLate') : t('submissions.statusNone')}
							</span>
						</td>
						<td>{r.submittedAt ? formatDateTime(r.submittedAt) : '–'}</td>
						<td>
							{#if tone && r.testSummary}
								<span class="chip" class:ok={tone === 'ok'} class:warn={tone === 'part'}>{tone === 'ok' ? '✓ ' : ''}{r.testSummary.passed}/{r.testSummary.total}</span>
							{:else}–{/if}
						</td>
						<td title={r.count > 1 ? t('matrix.multiple', { n: r.count }) : undefined}>{r.handinId !== null ? r.count : '–'}</td>
						<td>
							{#if r.grade}
								<span class="pill" title={t('matrix.gradedLocked')}>🔒 <b class={symbolTone(r.grade.symbol)} {...symbolLabelAttrs(r.grade.symbol)}>{symbolText(r.grade.symbol)}</b></span>
							{:else if r.handinId !== null}
								<span class="small">{t('submissions.notGraded')}</span>
							{:else}–{/if}
						</td>
						<td class="go" aria-hidden="true">{r.handinId !== null ? '›' : ''}</td>
					</tr>
				{:else}
					<tr><td colspan="7" class="muted empty">{data.matrix.students.length === 0 ? t('matrix.noStudents') : t('common.noMatches')}</td></tr>
				{/each}
			</tbody>
		</table>
	</div>
	<span class="small">{t('submissions.rowFootnote')}</span>
</div>

<style>
	.toolbar {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.search {
		width: 260px;
		height: 40px;
		padding: 0 12px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.table {
		overflow-x: auto;
	}
	tr.open {
		position: relative;
	}
	tr.open:hover {
		background: var(--primary-wash);
	}
	tr.none {
		color: var(--text-faint);
	}
	.name {
		font-weight: 500;
	}
	.name .chip {
		margin-left: 6px;
	}
	/* The whole row is clickable: the name link stretches over the row. */
	.cover {
		color: inherit;
		text-decoration: none;
	}
	.cover::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.go {
		width: 24px;
		color: var(--text-faint);
		font-size: 18px;
		text-align: right;
	}
	.pill {
		padding: 1px 8px;
		border: 1px solid var(--border);
		border-radius: 999px;
		background: var(--surface);
		font-size: 12px;
		white-space: nowrap;
	}
	.pill b {
		font-weight: 700;
	}
	.pill .good {
		color: var(--success);
	}
	.pill .mid {
		color: var(--warn);
	}
	.pill .bad {
		color: var(--danger);
	}
	.empty {
		padding: 24px 12px;
	}
</style>
