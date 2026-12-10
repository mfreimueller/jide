<script lang="ts">
	import KindPill from '#lib/components/KindPill.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { courseLabel } from '#lib/course.svelte.js';
	import { t } from '#lib/i18n.svelte.js';
	import { formatDateTime } from '#lib/time.js';

	let { data } = $props();
	const course = $derived(data.course);
</script>

<svelte:head><title>{t('submissions.title')} · {courseLabel(course)} · {t('app.title')}</title></svelte:head>

<PageHeader title={t('submissions.title')} crumb={courseLabel(course)} />

<div class="body">
	{#each data.sections as section (section.group?.id ?? 'none')}
		<section>
			{#if data.hasGroups}
				<h2>
					<span class="gname">{section.group?.name ?? t('exercises.noGroup')}</span>
					<span class="gcount">{section.items.length === 1 ? t('submissions.groupOne') : t('submissions.groupMany', { n: section.items.length })}</span>
				</h2>
			{/if}
			<div class="panel list">
				{#each section.items as ex (ex.id)}
					<a class="row" class:done={ex.fullyGraded} href="/kurse/{course.id}/abgaben/aufgabe/{encodeURIComponent(ex.id)}">
						<div class="main">
							<span class="title"><b>{ex.title}</b><KindPill kind={ex.kind} /></span>
							<span class="small">{ex.deadline ? t('submissions.deadline', { when: formatDateTime(ex.deadline) }) : t('time.noDeadline')}</span>
						</div>
						<div class="progress">
							<span class="count">
								<b>{ex.handedIn} / {ex.students}</b> {ex.handedIn > 0 ? t('submissions.handedIn') : t('submissions.handedInNone')}
							</span>
							<span class="bar" aria-hidden="true"><span style="width: {ex.students > 0 ? (100 * ex.handedIn) / ex.students : 0}%"></span></span>
						</div>
						<div class="chips">
							{#if ex.fullyGraded}
								<span class="chip ok">{t('submissions.allGraded')}</span>
							{:else}
								{#if ex.isNew > 0}<span class="chip new">{t('submissions.chipNew', { n: ex.isNew })}</span>{/if}
								{#if ex.late > 0}<span class="chip late">{t('submissions.chipLate', { n: ex.late })}</span>{/if}
								{#if ex.graded > 0}<span class="chip grey">{t('submissions.chipGraded', { n: ex.graded })}</span>{/if}
							{/if}
						</div>
						<span class="arrow" aria-hidden="true">›</span>
					</a>
				{/each}
			</div>
		</section>
	{:else}
		<div class="panel card-pad">
			<span class="card-title">{t('matrix.noneUnlockedTitle')}</span>
			<span class="muted">{t('matrix.noneUnlocked1')} <a href="/kurse/{course.id}/aufgaben">{t('exercises.title')}</a> {t('matrix.noneUnlocked2')}</span>
		</div>
	{/each}
	{#if data.sections.length > 0}<span class="small">{t('submissions.footnote')}</span>{/if}
</div>

<style>
	.body {
		gap: 24px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		display: flex;
		align-items: baseline;
		gap: 8px;
		padding: 0 4px;
	}
	.gname {
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--text-muted);
	}
	.gcount {
		font-size: 11px;
		font-weight: 400;
		color: var(--text-faint);
	}
	.list {
		overflow: hidden;
	}
	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 280px minmax(0, 1fr) 16px;
		align-items: center;
		gap: 24px;
		padding: 14px 20px;
		border-bottom: 1px solid var(--surface-alt);
		color: inherit;
		text-decoration: none;
	}
	.row:last-child {
		border-bottom: 0;
	}
	.row:hover {
		background: var(--primary-wash);
	}
	.main {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 14px;
	}
	.title b {
		min-width: 0;
		overflow: hidden;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.progress {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 13px;
		color: var(--text-muted);
	}
	.count b {
		font-weight: 600;
		color: var(--text-body);
	}
	.bar {
		display: block;
		height: 6px;
		border-radius: 999px;
		background: var(--surface-alt);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--success-dot);
	}
	.chips {
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 6px;
	}
	.arrow {
		color: var(--text-faint);
		font-size: 18px;
	}
	.row.done .main,
	.row.done .progress {
		opacity: 0.55;
	}
</style>
