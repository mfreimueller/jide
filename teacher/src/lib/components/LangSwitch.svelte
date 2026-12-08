<script lang="ts">
	import { LANGS } from '@jide/shared/i18n';
	import { locale, t } from '#lib/i18n.svelte.js';
</script>

<div class="seg" role="group" aria-label={t('lang.label')}>
	{#each LANGS as l (l)}
		<button type="button" class:on={locale.lang === l} aria-pressed={locale.lang === l} onclick={() => locale.set(l)}>{l.toUpperCase()}</button>
	{/each}
</div>

<style>
	.seg {
		display: inline-flex;
		overflow: hidden;
		border: 1px solid #d9dcdf;
		border-radius: 8px;
		background: #fff;
	}
	button {
		padding: 4px 10px;
		border: 0;
		background: #fff;
		color: var(--text-body);
		font-size: 12px;
		font-weight: 400;
		cursor: pointer;
	}
	button.on {
		background: var(--primary);
		color: #fff;
		font-weight: 600;
	}
</style>
