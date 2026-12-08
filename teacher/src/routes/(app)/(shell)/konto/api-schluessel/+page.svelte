<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { api } from '#lib/api.js';
	import { auth } from '#lib/auth.svelte.js';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';
	import Dialog from '#lib/components/Dialog.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { messageOf } from '#lib/errors.js';
	import { formatRelative } from '#lib/time.js';
	import type { ApiKey } from '#lib/types.js';

	let { data } = $props();
	const keys = $derived(data.apiKeys);

	let name = $state('');
	let creating = $state(false);
	let error = $state<string | null>(null);
	/** The full key of the key created last. Only kept in memory; gone after a reload. */
	let created = $state<string | null>(null);
	let copied = $state(false);

	let revokeTarget = $state<ApiKey | null>(null);
	let revokeOpen = $state(false);
	let revoking = $state(false);
	let revokeError = $state<string | null>(null);

	let logoutAllOpen = $state(false);
	let loggingOutAll = $state(false);

	let logoutAllError = $state<string | null>(null);

	// Unlike signOut in the shell layout, a failed request keeps us signed in: the other devices are still signed in,
	// so pretending otherwise would be wrong. (A 401 is handled by api.ts, which signs out.)
	async function logoutAll() {
		loggingOutAll = true;
		logoutAllError = null;
		try {
			await api('/teacher/auth/logout-all', { method: 'POST', body: {} });
			auth.clear();
			await goto('/login');
		} catch {
			logoutAllError = t('keys.logoutAllFailed');
		} finally {
			loggingOutAll = false;
		}
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		error = null;
		creating = true;
		try {
			const res = await api<{ apiKey: ApiKey; key: string }>('/teacher/api-keys', { method: 'POST', body: { name } });
			created = res.key;
			copied = false;
			name = '';
			await invalidate('app:api-keys');
		} catch (err) {
			error = messageOf(err);
		} finally {
			creating = false;
		}
	}

	async function copy() {
		if (!created) return;
		try {
			await navigator.clipboard.writeText(created);
			copied = true;
		} catch {
			error = t('keys.copyFailed');
		}
	}

	function askRevoke(k: ApiKey) {
		revokeTarget = k;
		revokeError = null;
		revokeOpen = true;
	}

	async function revoke() {
		if (!revokeTarget) return;
		revoking = true;
		revokeError = null;
		try {
			await api(`/teacher/api-keys/${revokeTarget.id}`, { method: 'DELETE' });
			revokeOpen = false;
			await invalidate('app:api-keys');
		} catch (err) {
			revokeError = messageOf(err);
		} finally {
			revoking = false;
		}
	}
</script>

<svelte:head><title>{t('keys.title')} · {t('app.title')}</title></svelte:head>

<PageHeader title={t('keys.title')} crumb={t('keys.crumb')} />

<div class="body">
	<div class="split">
		<div class="panel table">
			<table class="data">
				<thead>
					<tr><th>{t('keys.colName')}</th><th>{t('keys.colKey')}</th><th>{t('keys.colLastUsed')}</th><th>{t('keys.colCreated')}</th><th></th></tr>
				</thead>
				<tbody>
					{#each keys as k (k.id)}
						<tr>
							<td class="nm">{k.name}</td>
							<td class="nowrap"><span class="code-pill">{k.prefix}…</span></td>
							<td class="nowrap">
								<span class="dot" class:never={k.lastUsedAt === null}></span>{k.lastUsedAt === null ? t('keys.neverUsed') : formatRelative(k.lastUsedAt)}
							</td>
							<td class="nowrap">{formatRelative(k.createdAt)}</td>
							<td class="right"><Button variant="danger" size="sm" onclick={() => askRevoke(k)}>{t('keys.revoke')}</Button></td>
						</tr>
					{:else}
						<tr><td colspan="5" class="muted empty">{t('keys.empty')}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="infocol">
			<form class="panel card-pad" onsubmit={create}>
				<span class="card-title">{t('keys.newTitle')}</span>
				<span class="muted">
					{t('keys.newText')}
				</span>
				<TextField label={t('common.name')} bind:value={name} max={100} placeholder={t('keys.namePlaceholder')} />
				{#if error}<p class="alert" role="alert">{error}</p>{/if}
				<Button variant="primary" type="submit" loading={creating} disabled={name.trim() === ''}>{t('keys.generate')}</Button>
			</form>

			{#if created}
				<div class="panel card-pad created" role="status">
					<span class="card-title">{t('keys.createdTitle')}</span>
					<span class="muted">{t('keys.createdText')}</span>
					<code class="full" data-testid="new-key">{created}</code>
					<Button variant="primary" onclick={copy}>{copied ? t('keys.copied') : t('keys.copy')}</Button>
				</div>
			{/if}

			<div class="panel card-pad">
				<span class="card-title">{t('common.note')}</span>
				<span class="muted">
					{t('keys.hint')}
				</span>
			</div>

			<div class="panel card-pad">
				<span class="card-title">{t('keys.devicesTitle')}</span>
				<span class="muted">
					{t('keys.devicesText')}
				</span>
				<Button variant="danger" block onclick={() => {
					logoutAllError = null;
					logoutAllOpen = true;
				}}>{t('keys.logoutAll')}</Button>
			</div>
		</div>
	</div>
</div>

<Dialog bind:open={revokeOpen} title={t('keys.revokeDialog', { name: revokeTarget?.name ?? '' })} width={460}>
	<p class="muted">
		{t('keys.revokeText1')} <span class="code-pill">{revokeTarget?.prefix}…</span> {t('keys.revokeText2')}
	</p>
	{#if revokeError}<p class="alert" role="alert">{revokeError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (revokeOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="danger" loading={revoking} onclick={revoke}>{t('keys.revokeConfirm')}</Button>
	</div>
</Dialog>

<Dialog bind:open={logoutAllOpen} title={t('keys.logoutAllDialog')} width={460}>
	<p class="muted">{t('keys.logoutAllText')}</p>
	{#if logoutAllError}<p class="alert" role="alert">{logoutAllError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (logoutAllOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="danger-solid" loading={loggingOutAll} onclick={logoutAll}>{t('keys.logoutAllConfirm')}</Button>
	</div>
</Dialog>

<style>
	.table {
		flex: 1;
		overflow: hidden;
	}
	.nm {
		font-weight: 500;
	}
	.right {
		text-align: right;
	}
	.empty {
		padding: 24px 12px;
	}
	.dot {
		display: inline-block;
		width: 8px;
		height: 8px;
		margin-right: 6px;
		border-radius: 50%;
		background: var(--success-dot);
	}
	.dot.never {
		background: var(--text-faint);
	}
	.nowrap {
		white-space: nowrap;
	}
	form {
		display: flex;
		flex-direction: column;
	}
	.created {
		border-color: var(--success-line);
		background: var(--success-wash);
	}
	.full {
		display: block;
		padding: 10px 12px;
		border-radius: var(--radius);
		background: var(--surface);
		border: 1px solid var(--border);
		font-family: var(--font-mono);
		font-size: 13px;
		word-break: break-all;
		user-select: all;
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
	}
</style>
