<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { api } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';
	import Dialog from '#lib/components/Dialog.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { courseLabel, courseStore } from '#lib/course.svelte.js';
	import { messageOf } from '#lib/errors.js';
	import { formatRelative } from '#lib/time.js';
	import type { Student } from '#lib/types.js';

	let { data } = $props();
	const course = $derived(data.course);
	const students = $derived(data.students);

	let names = $state('');
	let adding = $state(false);
	let error = $state<string | null>(null);
	let resetTarget = $state<Student | null>(null);
	let resetOpen = $state(false);
	let resetting = $state(false);
	let resetError = $state<string | null>(null);

	let removeTarget = $state<Student | null>(null);
	let removeOpen = $state(false);
	let removing = $state(false);
	let removeError = $state<string | null>(null);

	const nameCount = $derived(new Set(names.split('\n').map((n) => n.trim()).filter(Boolean)).size);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		error = null;
		adding = true;
		try {
			await api(`/teacher/courses/${course.id}/students`, { method: 'POST', body: { names } });
			names = '';
			await Promise.all([invalidate('app:students'), courseStore.refresh()]);
		} catch (err) {
			error = messageOf(err);
		} finally {
			adding = false;
		}
	}

	function askReset(s: Student) {
		resetTarget = s;
		resetError = null;
		resetOpen = true;
	}

	async function reset() {
		if (!resetTarget) return;
		resetting = true;
		resetError = null;
		try {
			await api(`/teacher/courses/${course.id}/students/${resetTarget.id}/reset-code`, { method: 'POST', body: {} });
			resetOpen = false;
			await invalidate('app:students');
		} catch (err) {
			resetError = messageOf(err);
		} finally {
			resetting = false;
		}
	}

	function askRemove(s: Student) {
		removeTarget = s;
		removeError = null;
		removeOpen = true;
	}

	async function remove() {
		if (!removeTarget) return;
		removing = true;
		removeError = null;
		try {
			await api(`/teacher/courses/${course.id}/students/${removeTarget.id}`, { method: 'DELETE' });
			removeOpen = false;
			await Promise.all([invalidate('app:students'), courseStore.refresh()]);
		} catch (err) {
			removeError = messageOf(err);
		} finally {
			removing = false;
		}
	}
</script>

<svelte:head><title>{t('students.title')} · {courseLabel(course)} · {t('app.title')}</title></svelte:head>

<PageHeader title={t('students.title')} crumb={courseLabel(course)}>
	{#snippet actions()}
		<Button href="/kurse/{course.id}/codezettel">{t('students.printSlips')}</Button>
	{/snippet}
</PageHeader>

<div class="body">
	<div class="split">
		<div class="panel table">
			<table class="data">
				<thead>
					<tr><th>{t('students.colName')}</th><th>{t('students.colCode')}</th><th>{t('students.colActive')}</th><th>{t('students.colSubmissions')}</th><th></th></tr>
				</thead>
				<tbody>
					{#each students as s (s.id)}
						<tr>
							<td class="stud">{s.name}</td>
							<td><span class="code-pill">{s.code}</span></td>
							<td>
								<span class="dot" class:never={s.lastActivityAt === null}></span>{formatRelative(s.lastActivityAt)}
							</td>
							<td>{s.handInCount} / {s.unlockedExerciseCount}</td>
							<td class="right">
								<div class="actions">
									<Button size="sm" onclick={() => askReset(s)}>{t('students.resetCode')}</Button>
									<Button size="sm" onclick={() => askRemove(s)}>{t('common.remove')}</Button>
								</div>
							</td>
						</tr>
					{:else}
						<tr><td colspan="5" class="muted empty">{t('students.empty')}</td></tr>
					{/each}
				</tbody>
			</table>
		</div>

		<div class="infocol">
			<form class="panel card-pad" onsubmit={add}>
				<span class="card-title">{t('students.addTitle')}</span>
				<span class="muted">{t('students.addText')}</span>
				<textarea bind:value={names} rows="9" aria-label={t('students.namesLabel')} placeholder={'Ida Hofer\nJonas Lehner'}></textarea>
				{#if error}<p class="alert" role="alert">{error}</p>{/if}
				<Button variant="primary" type="submit" loading={adding} disabled={nameCount === 0}>
					{nameCount === 1 ? t('students.oneCode') : nameCount === 0 ? t('students.codes') : t('students.nCodes', { n: nameCount })}
				</Button>
			</form>
			<div class="panel card-pad">
				<span class="card-title">{t('common.note')}</span>
				<span class="muted">{t('students.hint')}</span>
			</div>
		</div>
	</div>
</div>

<Dialog bind:open={resetOpen} title={t('students.resetDialog')} width={460}>
	<p class="muted">
		{t('students.resetText1')} <strong>{resetTarget?.name}</strong> {t('students.resetText2')}
	</p>
	{#if resetError}<p class="alert" role="alert">{resetError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (resetOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="primary" loading={resetting} onclick={reset}>{t('students.resetCode')}</Button>
	</div>
</Dialog>

<Dialog bind:open={removeOpen} title={t('students.removeDialog', { name: removeTarget?.name ?? '' })} width={460}>
	<p class="muted">{t('students.removeText')}</p>
	{#if removeError}<p class="alert" role="alert">{removeError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (removeOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="danger" loading={removing} onclick={remove}>{t('common.remove')}</Button>
	</div>
</Dialog>

<style>
	.table {
		flex: 1;
		overflow: hidden;
	}
	.stud {
		font-weight: 500;
	}
	.right {
		text-align: right;
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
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
		background: var(--danger-dot);
	}
	form {
		display: flex;
		flex-direction: column;
	}
	textarea {
		height: 210px;
		padding: 10px 12px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 13px;
		line-height: 21px;
		resize: vertical;
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
	}
</style>
