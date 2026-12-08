<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api, ApiError } from '#lib/api.js';
	import { auth, type Teacher } from '#lib/auth.svelte.js';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';

	let phase = $state<'checking' | 'expired' | 'invalid' | 'error'>('checking');
	let errorMessage = $state('');

	onMount(async () => {
		const token = page.url.searchParams.get('token');
		if (!token) {
			phase = 'invalid';
			return;
		}
		try {
			const res = await api<{ token: string; expiresAt: string; teacher: Teacher }>('/teacher/auth/verify', {
				method: 'POST',
				body: { token },
				auth: false
			});
			auth.set(res);
			await goto('/', { replaceState: true });
		} catch (err) {
			if (err instanceof ApiError && err.code === 'LINK_EXPIRED') phase = 'expired';
			else if (err instanceof ApiError && err.code === 'LINK_INVALID') phase = 'invalid';
			else {
				phase = 'error';
				errorMessage = err instanceof ApiError ? err.message : t('common.wrong');
			}
		}
	});
</script>

<svelte:head><title>{t('verify.title')} · {t('app.title')}</title></svelte:head>

{#if phase === 'checking'}
	<p class="muted" role="status">{t('verify.checking')}</p>
{:else if phase === 'expired'}
	<h1>{t('verify.expiredTitle')}</h1>
	<p class="muted">{t('verify.expiredText')}</p>
	<Button variant="primary" block href="/login">{t('verify.newLink')}</Button>
{:else if phase === 'invalid'}
	<h1>{t('verify.invalidTitle')}</h1>
	<p class="muted">{t('verify.invalidText')}</p>
	<Button variant="primary" block href="/login">{t('verify.newLink')}</Button>
{:else}
	<h1>{t('verify.failedTitle')}</h1>
	<p class="muted">{errorMessage}</p>
	<Button variant="primary" block href="/login">{t('verify.back')}</Button>
{/if}

<style>
	h1 {
		font-size: 24px;
		font-weight: 700;
	}
</style>
