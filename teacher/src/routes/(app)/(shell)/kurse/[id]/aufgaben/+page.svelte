<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { api, upload } from '#lib/api.js';
	import Button from '#lib/components/Button.svelte';
	import { t } from '#lib/i18n.svelte.js';
	import Dialog from '#lib/components/Dialog.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import ExerciseRow from '#lib/components/ExerciseRow.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { courseLabel, courseStore } from '#lib/course.svelte.js';
	import { messageOf } from '#lib/errors.js';
	import type { Exercise, ExerciseGroup } from '#lib/types.js';
	import { exerciseIdOfZip } from '#lib/zip_id.js';

	let { data } = $props();
	const course = $derived(data.course);

	let input = $state<HTMLInputElement>();
	let dragging = $state(false);
	let uploading = $state(false);
	let uploadError = $state<string | null>(null);
	let result = $state<{ exercise: Exercise; replaced: boolean } | null>(null);

	interface Usage {
		courses: { id: number; subject: string; className: string }[];
		handInCount: number;
	}
	let deleteTarget = $state<Exercise | null>(null);
	let deleteUsage = $state<Usage | null>(null);
	let deleteOpen = $state(false);
	let deleting = $state(false);
	let deleteError = $state<string | null>(null);

	const courseList = $derived(deleteUsage?.courses.map(courseLabel).join(', ') ?? '');
	const deleteText = $derived(
		deleteUsage
			? t('exercises.deleteFromAll', { courses: deleteUsage.courses.length > 0 ? ` (${courseList})` : '' }) +
					(deleteUsage.handInCount === 1
						? t('exercises.deleteOne')
						: deleteUsage.handInCount > 1
							? t('exercises.deleteMany', { n: deleteUsage.handInCount })
							: '')
			: ''
	);

	async function askDelete(ex: Exercise) {
		deleteTarget = ex;
		deleteUsage = null;
		deleteError = null;
		deleteOpen = true;
		try {
			deleteUsage = await api<Usage>(`/teacher/exercises/${encodeURIComponent(ex.id)}/usage`);
		} catch (err) {
			deleteError = messageOf(err);
		}
	}

	async function remove() {
		if (!deleteTarget) return;
		deleting = true;
		deleteError = null;
		try {
			await api(`/teacher/exercises/${encodeURIComponent(deleteTarget.id)}`, { method: 'DELETE' });
			deleteOpen = false;
			await invalidate('app:exercises');
		} catch (err) {
			deleteError = messageOf(err);
		} finally {
			deleting = false;
		}
	}

	// ---- groups ----
	const base = $derived(`/teacher/courses/${course.id}`);

	// Without groups the table is one plain list; with groups every group gets a header and the rest goes under "Ohne Gruppe".
	const sections = $derived([
		...data.groups.map((group) => ({ group, items: data.exercises.filter((e) => e.groupId === group.id) })),
		{ group: null as ExerciseGroup | null, items: data.exercises.filter((e) => e.groupId === null) }
	]);
	const hasGroups = $derived(data.groups.length > 0);

	// create / rename dialog
	let nameOpen = $state(false);
	let nameTarget = $state<ExerciseGroup | null>(null);
	let nameValue = $state('');
	let nameBusy = $state(false);
	let nameError = $state<string | null>(null);

	function openName(g: ExerciseGroup | null) {
		nameTarget = g;
		nameValue = g?.name ?? '';
		nameError = null;
		nameOpen = true;
	}
	async function saveName(e: Event) {
		e.preventDefault();
		const name = nameValue.trim();
		if (name === '') {
			nameError = t('exercises.emptyName');
			return;
		}
		nameBusy = true;
		nameError = null;
		try {
			if (nameTarget) await api(`${base}/groups/${nameTarget.id}`, { method: 'PUT', body: { name } });
			else await api(`${base}/groups`, { method: 'POST', body: { name } });
			nameOpen = false;
			await invalidate('app:exercises');
		} catch (err) {
			nameError = messageOf(err);
		} finally {
			nameBusy = false;
		}
	}

	// delete dialog
	let removeTarget = $state<ExerciseGroup | null>(null);
	let removeOpen = $state(false);
	let removing = $state(false);
	let removeError = $state<string | null>(null);
	function askRemoveGroup(g: ExerciseGroup) {
		removeTarget = g;
		removeError = null;
		removeOpen = true;
	}
	async function removeGroup() {
		if (!removeTarget) return;
		removing = true;
		removeError = null;
		try {
			await api(`${base}/groups/${removeTarget.id}`, { method: 'DELETE' });
			removeOpen = false;
			await invalidate('app:exercises');
		} catch (err) {
			removeError = messageOf(err);
		} finally {
			removing = false;
		}
	}

	$effect(() => {
		courseStore.exerciseCount = data.exercises.length;
	});

	async function send(file: File | undefined) {
		if (!file) return;
		uploadError = null;
		result = null;
		if (!/\.zip$/i.test(file.name)) {
			uploadError = t('exercises.needZip');
			return;
		}
		// A ZIP replaces the package and clears the Musterlösung of the editor: ask first.
		const id = exerciseIdOfZip(new Uint8Array(await file.arrayBuffer()));
		const existing = id === null ? undefined : data.exercises.find((e) => e.id === id);
		if (existing?.hasSolution) {
			overwriteFile = file;
			overwriteTitle = existing.title;
			overwriteOpen = true;
			return;
		}
		await doUpload(file);
	}

	let overwriteOpen = $state(false);
	let overwriteFile = $state<File | null>(null);
	let overwriteTitle = $state('');
	// Closing (Abbrechen, Escape, click outside) forgets the file and clears the picker so the same file can be chosen again.
	$effect(() => {
		if (!overwriteOpen) {
			overwriteFile = null;
			if (input) input.value = '';
		}
	});
	async function confirmOverwrite() {
		const file = overwriteFile;
		overwriteOpen = false;
		if (file) await doUpload(file);
	}

	async function doUpload(file: File) {
		uploading = true;
		try {
			const res = await upload<{ exercise: Exercise; replaced: boolean }>('/teacher/exercises', file, 'application/zip');
			result = res.data;
			await invalidate('app:exercises');
		} catch (err) {
			uploadError = messageOf(err);
		} finally {
			uploading = false;
			if (input) input.value = '';
		}
	}

	function onDrop(e: DragEvent) {
		e.preventDefault();
		dragging = false;
		send(e.dataTransfer?.files[0]);
	}
</script>

<svelte:head><title>{t('exercises.title')} · {courseLabel(course)} · {t('app.title')}</title></svelte:head>

<PageHeader title={t('exercises.title')} crumb={courseLabel(course)} />

<div class="body">
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		class="drop"
		class:dragging
		ondragover={(e) => {
			e.preventDefault();
			dragging = true;
		}}
		ondragleave={() => (dragging = false)}
		ondrop={onDrop}
	>
		<div class="drop-ico" aria-hidden="true">⤒</div>
		<div class="drop-text">
			<span class="drop-title">{t('exercises.uploadTitle')}</span>
			<span class="muted">{t('exercises.uploadText')}</span>
		</div>
		<Button variant="primary" href="/kurse/{course.id}/aufgaben/neu">{t('exercises.newExercise')}</Button>
		<Button loading={uploading} onclick={() => input?.click()}>{t('exercises.pickFile')}</Button>
		<input bind:this={input} type="file" accept=".zip,application/zip" hidden onchange={() => send(input?.files?.[0])} />
	</div>

	{#if uploadError}
		<div class="panel card-pad fail" role="alert">
			<span class="mark">✗</span>
			<div class="res-text">
				<span class="res-title">{t('exercises.uploadFailed')}</span>
				<span class="muted">{uploadError}</span>
			</div>
		</div>
	{:else if result}
		<div class="panel card-pad ok" role="status">
			<span class="mark">✓</span>
			<div class="res-text">
				<span class="res-title">{t(result.replaced ? 'exercises.updated' : 'exercises.uploaded', { title: result.exercise.title })}</span>
				<span class="small">
					{t('exercises.checked', { state: result.replaced ? t('exercises.keepsState') : t('exercises.notUnlocked') })}
				</span>
			</div>
		</div>
	{/if}

	<div class="group-bar">
		<span class="small">{t('exercises.groupsHint')}</span>
		<Button size="sm" onclick={() => openName(null)}>{t('exercises.newGroup')}</Button>
	</div>

	<div class="panel table">
		<table class="data">
			<thead>
				<tr><th>{t('exercises.colExercise')}</th><th>{t('exercises.colUnlocked')}</th><th>{t('exercises.colDeadline')}</th><th>{data.exercises.some((e) => e.gradedCount > 0) ? t('exercises.colSubmissionsGraded') : t('exercises.colSubmissions')}</th><th>{t('exercises.colGroup')}</th><th></th></tr>
			</thead>
			<tbody>
				{#each sections as section (section.group?.id ?? 'none')}
					{#if hasGroups}
						{#if section.group}
							{@const g = section.group}
							<tr class="group-row">
								<!-- name and actions share one wide cell, so the actions don't widen the last column -->
								<td colspan="6">
									<div class="group-head">
										<span>
											<span class="group-name">{g.name}</span>
											<span class="small count">{section.items.length} {section.items.length === 1 ? t('exercises.one') : t('exercises.many')}</span>
										</span>
										<span class="group-actions">
											<button type="button" class="link" onclick={() => openName(g)}>{t('exercises.rename')}</button>
											<button type="button" class="link" onclick={() => askRemoveGroup(g)}>{t('common.delete')}</button>
										</span>
									</div>
								</td>
							</tr>
						{:else}
							<tr class="group-row">
								<td colspan="6">
									<span class="group-name">{t('exercises.noGroup')}</span>
									<span class="small count">{t('exercises.noGroupHint')}</span>
								</td>
							</tr>
						{/if}
					{/if}
					{#each section.items as ex (ex.id)}
						{#key `${ex.id}|${ex.deadline}|${ex.unlocked}|${ex.groupId}`}
							<ExerciseRow
								courseId={course.id}
								exercise={ex}
								groups={data.groups}
								handIns={ex.unlocked ? (data.handIns[ex.id] ?? null) : null}
								isNew={result?.exercise.id === ex.id && !result.replaced}
								onchange={() => invalidate('app:exercises')}
								ondelete={() => askDelete(ex)}
							/>
						{/key}
					{/each}
				{/each}
				{#if data.exercises.length === 0}
					<tr><td colspan="6" class="muted empty">{t('exercises.empty')}</td></tr>
				{/if}
			</tbody>
		</table>
	</div>
	<span class="small">{t('exercises.softDeadline')}</span>
</div>

<Dialog bind:open={nameOpen} title={nameTarget ? t('exercises.renameGroup') : t('exercises.newGroupTitle')} width={420}>
	<form class="name-form" onsubmit={saveName}>
		<TextField label={t('common.name')} bind:value={nameValue} max={100} error={nameError} required />
		<div class="dialog-actions">
			<Button onclick={() => (nameOpen = false)}>{t('common.cancel')}</Button>
			<Button type="submit" variant="primary" loading={nameBusy}>{nameTarget ? t('common.save') : t('exercises.create')}</Button>
		</div>
	</form>
</Dialog>

<Dialog bind:open={overwriteOpen} title={t('exercises.overwriteTitle')} width={460}>
	<p class="muted">{t('exercises.overwriteText', { title: overwriteTitle })}</p>
	<div class="dialog-actions">
		<Button onclick={() => (overwriteOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="primary" onclick={confirmOverwrite}>{t('exercises.overwriteConfirm')}</Button>
	</div>
</Dialog>

<Dialog bind:open={removeOpen} title={t('exercises.deleteGroup', { name: removeTarget?.name ?? '' })} width={460}>
	<p class="muted">{t('exercises.deleteGroupText')}</p>
	{#if removeError}<p class="alert" role="alert">{removeError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (removeOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="danger" loading={removing} onclick={removeGroup}>{t('common.delete')}</Button>
	</div>
</Dialog>

<Dialog bind:open={deleteOpen} title={t('exercises.deleteExercise', { title: deleteTarget?.title ?? '' })} width={460}>
	{#if deleteUsage}
		<p class="muted">{deleteText}</p>
	{/if}
	{#if deleteError}<p class="alert" role="alert">{deleteError}</p>{/if}
	<div class="dialog-actions">
		<Button onclick={() => (deleteOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="danger" loading={deleting} disabled={!deleteUsage} onclick={remove}>{t('common.delete')}</Button>
	</div>
</Dialog>

<style>
	.group-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.name-form {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	:global(table.data tr.group-row td) {
		background: var(--surface-alt);
	}
	.group-name {
		font-weight: 600;
	}
	.count {
		margin-left: 10px;
	}
	.group-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.group-actions {
		white-space: nowrap;
	}
	.link {
		margin-left: 14px;
		padding: 0;
		border: 0;
		background: none;
		color: var(--primary);
		font-size: 13px;
		cursor: pointer;
	}
	.link:hover {
		text-decoration: underline;
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
	}
	.drop {
		display: flex;
		align-items: center;
		gap: 18px;
		padding: 22px;
		border: 2px dashed var(--primary-line);
		border-radius: var(--radius-lg);
		background: var(--primary-wash);
	}
	.drop.dragging {
		background: var(--primary-soft);
	}
	.drop-ico {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 10px;
		background: var(--primary-soft);
		color: var(--primary);
		font-size: 22px;
		font-weight: 700;
	}
	.drop-text {
		display: flex;
		flex-direction: column;
		gap: 4px;
		flex: 1;
	}
	.drop-title {
		font-size: 15px;
		font-weight: 600;
	}
	.ok,
	.fail {
		flex-direction: row;
		align-items: center;
		gap: 14px;
	}
	.ok {
		border-color: var(--success-line);
		background: var(--success-wash);
	}
	.fail {
		border-color: #f4b6b8;
		background: #fff8f8;
	}
	.ok .mark {
		color: var(--success);
		font-weight: 700;
	}
	.fail .mark {
		color: var(--danger);
		font-weight: 700;
	}
	.res-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		flex: 1;
	}
	.res-title {
		font-size: 14px;
		font-weight: 600;
	}
	.table {
		overflow: hidden;
	}
	.empty {
		padding: 24px 12px;
	}
</style>
