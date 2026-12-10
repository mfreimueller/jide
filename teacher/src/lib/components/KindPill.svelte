<!-- Category pill of an exercise (Pflicht / Übung / Bonus), same look as on the student's exercise card. -->
<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import type { ExerciseKind } from '#lib/types.js';

	let { kind }: { kind: ExerciseKind } = $props();
	const label = $derived(kind === 'pflicht' ? t('submissions.kindPflicht') : kind === 'uebung' ? t('submissions.kindUebung') : t('submissions.kindBonus'));
</script>

<span class="kind {kind}">{label}</span>

<style>
	.kind {
		display: inline-flex;
		align-items: center;
		padding: 2px 9px;
		border: 1px solid color-mix(in srgb, var(--c) 35%, transparent);
		border-radius: 999px;
		background: var(--bg);
		color: var(--c);
		font-size: 12px;
		font-weight: 500;
		line-height: 16px;
		white-space: nowrap;
	}
	.kind.pflicht {
		--c: var(--kind-pflicht);
		--bg: var(--kind-pflicht-bg);
	}
	.kind.uebung {
		--c: var(--kind-uebung);
		--bg: var(--kind-uebung-bg);
	}
	.kind.bonus {
		--c: var(--kind-bonus);
		--bg: var(--kind-bonus-bg);
	}
</style>
