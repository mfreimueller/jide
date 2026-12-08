<script lang="ts">
	import '../app.css';
	import { t } from '#lib/i18n.svelte.js';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="icon" href="/icon.svg" type="image/svg+xml" />
	<title>{t('app.title')}</title>
</svelte:head>

{@render children()}
