<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { api, ApiError } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';

	const email = $derived(page.url.searchParams.get('email') ?? '');
	const COOLDOWN = 45;

	let seconds = $state(COOLDOWN);
	let message = $state<string | null>(null);
	let resending = $state(false);

	onMount(() => {
		const id = setInterval(() => {
			if (seconds > 0) seconds -= 1;
		}, 1000);
		return () => clearInterval(id);
	});

	async function resend() {
		resending = true;
		message = null;
		try {
			await api('/teacher/auth/request-link', { method: 'POST', body: { email }, auth: false });
			seconds = COOLDOWN;
			message = t('sent.resent');
		} catch (err) {
			message = err instanceof ApiError && err.code !== 'RATE_LIMITED' ? err.message : t('login.rateLimited');
		} finally {
			resending = false;
		}
	}

	const label = $derived(seconds > 0 ? t('sent.resendIn', { seconds: String(seconds).padStart(2, '0') }) : t('sent.resend'));
</script>

<svelte:head><title>{t('sent.title')} · {t('app.title')}</title></svelte:head>

<div class="icon" aria-hidden="true">✉</div>
<div class="head">
	<h1>{t('sent.title')}</h1>
	<p class="muted">
		{t('sent.body1')} <strong>{email || t('sent.yourAddress')}</strong> {t('sent.body2')}
	</p>
</div>
<p class="tip">{t('sent.tip')}</p>
<div class="actions">
	<Button block disabled={seconds > 0} loading={resending} onclick={resend}>{label}</Button>
	<Button variant="ghost" block href="/login">{t('sent.otherEmail')}</Button>
</div>
<p class="status" role="status">{message ?? ''}</p>

<style>
	.icon {
		display: grid;
		place-items: center;
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--primary-soft);
		color: var(--primary);
		font-size: 26px;
	}
	.head {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h1 {
		font-size: 24px;
		font-weight: 700;
	}
	.tip {
		padding: 12px 14px;
		border-radius: 10px;
		background: var(--surface-alt);
		color: var(--text-muted);
		font-size: 13px;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.status {
		min-height: 1.5em;
		color: var(--text-muted);
		font-size: 13px;
	}
</style>
