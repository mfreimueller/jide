<script lang="ts">
	import { goto } from '$app/navigation';
	import { api, ApiError } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { t } from '#lib/i18n.svelte.js';

	let email = $state('');
	let error = $state<string | null>(null);
	let sending = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		error = null;
		sending = true;
		try {
			await api('/teacher/auth/request-link', { method: 'POST', body: { email }, auth: false });
			await goto(`/login/sent?email=${encodeURIComponent(email.trim())}`);
		} catch (err) {
			error = err instanceof ApiError ? friendly(err) : t('common.wrong');
		} finally {
			sending = false;
		}
	}

	function friendly(err: ApiError): string {
		if (err.code === 'VALIDATION') return t('login.invalidEmail');
		if (err.code === 'RATE_LIMITED') return t('login.rateLimited');
		return err.message;
	}
</script>

<svelte:head><title>{t('login.title')} · {t('app.title')}</title></svelte:head>

<p class="muted">{t('login.intro')}</p>

<form onsubmit={submit} novalidate>
	<TextField label={t('login.email')} type="email" autocomplete="email" bind:value={email} {error} required />
	<Button variant="primary" type="submit" block loading={sending}>{t('login.send')}</Button>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
</style>
