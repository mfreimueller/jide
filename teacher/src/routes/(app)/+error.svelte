<script lang="ts">
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';
</script>

<div class="box">
	<h1>{page.status === 404 ? t('error.notFound') : t('common.wrong')}</h1>
	<p class="muted">
		{page.status === 404 ? t('error.notFoundText') : (page.error?.message ?? t('error.retry'))}
	</p>
	<Button href="/">{t('error.home')}</Button>
</div>

<style>
	.box {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 12px;
		padding: 48px;
	}
	h1 {
		font-size: 24px;
		font-weight: 700;
	}
</style>
