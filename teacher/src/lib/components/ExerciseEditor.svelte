<!-- Exercise editor shell (M21 / T101): header, tabs, tab "Aufgabe", save with the hand-in warning, unsaved-changes guard.
     Tab "Dateien" is FilesTab (T102), tab "Tests" is TestsTab (T103). -->
<script lang="ts">
	import { tick } from 'svelte';
	import { beforeNavigate, goto } from '$app/navigation';
	import { api, download } from '#lib/api.js';
	import { buildPreviewRequest, DOWNLOAD_URL, previewLink } from '#lib/preview.js';
	import type { PreviewCreated } from '@jide/shared';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import KindPill from '#lib/components/KindPill.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { courseLabel } from '#lib/course.svelte.js';
	import { markerErrors, type Selection } from '#lib/files_model.js';
	import { cloneDoc, followKurzname, isDirty, needsPublishWarning, slugFollowingTitle, slugProblem, tabCounts } from '#lib/editor_doc.js';
	import { messageOf } from '#lib/errors.js';
	import { t, type Key } from '#lib/i18n.svelte.js';
	import { formatRelative } from '#lib/time.js';
	import type { ExerciseKind } from '#lib/types.js';
	import type { EditorDocument } from '@jide/shared';
	import { MAX_EXERCISE_ID_LENGTH } from '@jide/shared/exercise-source';
	import { translateMessage } from '@jide/shared/i18n/messages';
	import { locale } from '#lib/i18n.svelte.js';
	import FilesTab from './FilesTab.svelte';
	import TestsTab from './TestsTab.svelte';
	import TextEditor from './TextEditor.svelte';
	import { MAX_TIMEOUT_SECONDS, PROBLEM_KEYS, problemTestName } from '#lib/tests_edit.js';
	import { validateEditorTests } from '@jide/shared/tests-model';

	interface Usage {
		courses: { id: number; subject: string; className: string }[];
		handInCount: number;
	}
	interface Props {
		course: { id: number; subject: string; className: string };
		/** The loaded document (or the empty one of a new exercise). */
		initial: EditorDocument;
		isNew: boolean;
		/** ISO time of the stored version (existing exercises). */
		savedAt: string | null;
		usage: Usage | null;
		/** `harness.appendTo` of the stored exercise, null for none / a new exercise. */
		harnessFile?: string | null;
	}
	let { course, initial, isNew, savedAt, usage, harnessFile = null }: Props = $props();

	// The component is created per route load, so the initial values are all it needs.
	/* svelte-ignore state_referenced_locally */
	let saved = $state.raw<EditorDocument>(cloneDoc(initial));
	/* svelte-ignore state_referenced_locally */
	let draft = $state<EditorDocument>(cloneDoc(initial));
	/* svelte-ignore state_referenced_locally */
	let lastSaved = $state<string | null>(savedAt);
	let slugTouched = $state(false);
	let tab = $state<'text' | 'files' | 'tests'>('text');
	let selection = $state<Selection | null>(null);

	const dirty = $derived(isDirty(saved, draft));
	const counts = $derived(tabCounts(draft));
	// Rules of tests.yaml per field; shown at the fields after the first blocked save.
	const testProblems = $derived(validateEditorTests(draft.tests, draft.mainFile !== null));
	let showTestProblems = $state(false);
	const title = $derived(draft.title.trim() === '' ? t('editor.newTitle') : draft.title);

	// ---- header ----
	const classNames = $derived.by(() => {
		const names = (usage?.courses ?? []).map((c) => c.className);
		if (names.length <= 1) return names.join('');
		return names.slice(0, -1).join(', ') + t('editor.and') + names[names.length - 1];
	});
	const handIns = $derived(usage ? (usage.handInCount === 1 ? t('editor.handInOne') : t('editor.handInMany', { n: usage.handInCount })) : '');
	// "summe · in 1AHIF und 1BHIF freigeschaltet · 9 Abgaben · " (the saved / unsaved note follows)
	const subParts = $derived(
		isNew ? [] : [saved.id, usage && usage.courses.length > 0 ? t('editor.unlockedIn', { courses: classNames }) : t('editor.notUnlocked'), ...(usage ? [handIns] : [])]
	);
	const savedText =$derived(lastSaved ? t('editor.savedAt', { when: formatRelative(lastSaved) }) : t('editor.notSavedYet'));

	// ---- fields ----
	let slugError = $state<string | null>(null);
	let titleError = $state<string | null>(null);
	// Until the first save the generated starter file (and mainFile) follows the Kurzname.
	/* svelte-ignore state_referenced_locally */
	let lastSlug = initial.id;
	function syncStarterFile() {
		const old = lastSlug;
		lastSlug = draft.id;
		if (isNew) followKurzname(draft, old);
	}
	function onTitle() {
		if (titleError) saveError = null; // the banner belonged to this error
		titleError = null;
		if (!isNew) return;
		draft.id = slugFollowingTitle(draft.title, draft.id, slugTouched);
		syncStarterFile();
	}
	const slugMessage = (p: NonNullable<ReturnType<typeof slugProblem>>) =>
		t(p === 'empty' ? 'editor.slugEmpty' : p === 'chars' ? 'editor.slugChars' : p === 'long' ? 'editor.slugLong' : 'editor.slugReserved', { max: MAX_EXERCISE_ID_LENGTH });

	const kinds: { key: ExerciseKind; label: () => string }[] = [
		{ key: 'pflicht', label: () => t('submissions.kindPflicht') },
		{ key: 'uebung', label: () => t('submissions.kindUebung') },
		{ key: 'bonus', label: () => t('submissions.kindBonus') }
	];

	// ---- save ----
	let saving = $state(false);
	let saveError = $state<string | null>(null);
	let publishOpen = $state(false);
	let publishUsage = $state<Usage | null>(null);

	/** The checks "Speichern" and "In J;DE testen" share: true if the draft may go to the backend (errors are shown, see below). */
	async function validateDraft(): Promise<boolean> {
		saveError = null;
		// Same rule as the backend (title required), but with the message at the field instead of a raw yaml error.
		if (draft.title.trim() === '') {
			titleError = t('editor.titleEmpty');
			saveError = titleError;
			tab = 'text';
			await tick();
			document.getElementById('ed-title')?.focus();
			return false;
		}
		if (isNew) {
			const p = slugProblem(draft.id);
			slugError = p ? slugMessage(p) : null;
			if (p) return false;
		}
		// Broken Musterlösung markers would be refused by the backend (INVALID_MARKERS): stop here and show where.
		const bad = markerErrors(draft)[0];
		if (bad) {
			saveError = t('editor.markersBlocked', { where: `${bad.path}:${bad.line}: ${translateMessage(locale.lang, bad.key, bad.params)}` });
			selection = { kind: 'file', path: bad.path };
			tab = 'files';
			return false;
		}
		// Tests the parser would refuse (empty call, empty expected output for contains/lines, bad time limit ...).
		const badTest = testProblems[0];
		if (badTest) {
			showTestProblems = true;
			const kind = draft.tests[badTest.test]?.kind;
			const name = problemTestName(draft.tests, badTest) || t(kind === 'calls' ? 'testsEd.kindCalls' : kind === 'io' ? 'testsEd.kindIo' : 'testsEd.kindCode');
			const message = t(PROBLEM_KEYS[badTest.code] as Key, { max: MAX_TIMEOUT_SECONDS });
			saveError = t('testsEd.blocked', { where: t('testsEd.blockedWhere', { test: name, message }) });
			tab = 'tests';
			return false;
		}
		return true;
	}

	// Heading of the error banner: the same checks run for "Speichern" and "In J;DE testen".
	let errorFor = $state<'save' | 'preview'>('save');

	async function requestSave() {
		errorFor = 'save';
		if (!(await validateDraft())) return;
		if (isNew) return doSave();
		saving = true;
		try {
			// Fresh numbers: hand-ins may have arrived while the editor was open.
			publishUsage = await api<Usage>(`/teacher/exercises/${encodeURIComponent(draft.id)}/usage`);
		} catch (err) {
			saveError = messageOf(err);
			saving = false;
			return;
		}
		saving = false;
		if (needsPublishWarning(false, publishUsage.handInCount)) publishOpen = true;
		else await doSave();
	}

	async function doSave() {
		publishOpen = false;
		saving = true;
		saveError = null;
		try {
			const body = cloneDoc(draft);
			if (isNew) await api('/teacher/exercises/editor', { method: 'POST', body });
			else await api(`/teacher/exercises/${encodeURIComponent(body.id)}/editor`, { method: 'PUT', body });
			saved = body;
			lastSaved = new Date().toISOString();
			// The Kurzname is fixed now: continue on the edit route (replace, so "back" does not open an empty form).
			if (isNew) await goto(`/kurse/${course.id}/aufgaben/${encodeURIComponent(body.id)}`, { replaceState: true });
		} catch (err) {
			saveError = messageOf(err);
		} finally {
			saving = false;
		}
	}

	// ---- export ----
	let exporting = $state(false);
	async function exportZip() {
		errorFor = 'save';
		exporting = true;
		saveError = null;
		try {
			await download(`/teacher/exercises/${encodeURIComponent(saved.id)}/package`, `${saved.id}.zip`);
		} catch (err) {
			saveError = `${t('editor.exportFailed')}: ${messageOf(err)}`;
		} finally {
			exporting = false;
		}
	}

	// ---- preview in the app (T118) ----
	let previewing = $state(false);
	let previewOpen = $state(false);
	let previewEl = $state<HTMLElement | null>(null);
	let opening = false; // the link is not a page leave: no "unsaved changes" prompt for it

	async function testInApp() {
		if (previewing) return;
		errorFor = 'preview';
		if (!(await validateDraft())) return;
		previewing = true;
		try {
			const body = buildPreviewRequest(draft, isNew ? null : saved.id);
			const { token } = await api<PreviewCreated>('/teacher/exercises/preview', { method: 'POST', body });
			previewOpen = true;
			opening = true;
			// A link click to a custom scheme hands over to the app; the page stays.
			const a = document.createElement('a');
			a.href = previewLink(token);
			a.click();
			setTimeout(() => (opening = false), 2000);
		} catch (err) {
			saveError = messageOf(err);
		} finally {
			previewing = false;
		}
	}
	function onWindowPointerDown(e: PointerEvent) {
		if (previewOpen && previewEl && !previewEl.contains(e.target as Node)) previewOpen = false;
	}
	function onWindowKeydown(e: KeyboardEvent) {
		if (previewOpen && e.key === 'Escape') previewOpen = false;
	}

	// ---- unsaved changes ----
	let discardOpen = $state(false);
	let leaveTo = $state<URL | null>(null);
	let leaving = false;

	beforeNavigate(({ cancel, to, type }) => {
		// A tab close or reload is the browser's own prompt (onbeforeunload below).
		if (leaving || !dirty || type === 'leave' || !to) return;
		cancel();
		leaveTo = to.url;
		discardOpen = true;
	});
	function discard() {
		discardOpen = false;
		leaving = true;
		if (leaveTo) goto(leaveTo);
	}
	function onBeforeUnload(e: BeforeUnloadEvent) {
		if (dirty && !leaving && !opening) e.preventDefault();
	}
</script>

<svelte:window onbeforeunload={onBeforeUnload} onpointerdown={onWindowPointerDown} onkeydown={onWindowKeydown} />
<svelte:head><title>{title} · {t('exercises.title')} · {courseLabel(course)} · {t('app.title')}</title></svelte:head>

<PageHeader title={title} crumbs={[{ label: t('exercises.title'), href: `/kurse/${course.id}/aufgaben` }, { label: title }]}>
	{#snippet badge()}<KindPill kind={draft.kind} />{/snippet}
	{#snippet sub()}
		{subParts.map((p) => `${p} · `).join('')}
		{#if dirty}<span class="unsaved">{t('editor.unsaved')}</span>{:else}{savedText}{/if}
	{/snippet}
	{#snippet actions()}
		<div class="preview-wrap" bind:this={previewEl}>
			<button type="button" class="preview-btn" disabled={previewing} aria-busy={previewing} aria-expanded={previewOpen} onclick={testInApp}>{t('editor.preview')}</button>
			{#if previewOpen}
				<div class="popover" role="dialog" aria-label={t('editor.previewOpening')}>
					<div class="pop-head">
						<strong>{t('editor.previewOpening')}</strong>
						<button type="button" class="pop-close" aria-label={t('editor.previewClose')} onclick={() => (previewOpen = false)}>✕</button>
					</div>
					<p class="pop-text">{t('editor.previewText')}</p>
					<p class="pop-hint">{t('editor.previewHint')}</p>
					<hr />
					<div class="pop-links">
						<button type="button" class="link" disabled={previewing} onclick={testInApp}>{t('editor.previewAgain')}</button>
						<a class="link" href={DOWNLOAD_URL} target="_blank" rel="noopener">{t('editor.previewDownload')}</a>
					</div>
				</div>
			{/if}
		</div>
		<span title={isNew ? undefined : dirty ? t('editor.exportDirty') : undefined}>
			<Button loading={exporting} disabled={isNew} onclick={exportZip}>{t('editor.export')}</Button>
		</span>
		<span title={dirty ? undefined : t('editor.saveNoChanges')}>
			<Button variant="primary" loading={saving} disabled={!dirty} onclick={requestSave}>{t('editor.save')}</Button>
		</span>
	{/snippet}
</PageHeader>

<div class="body">
	{#if saveError}
		<div class="alert" role="alert"><strong>{t(errorFor === 'preview' ? 'editor.previewFailed' : 'editor.saveFailed')}.</strong> {saveError}</div>
	{/if}

	<div class="tabs" role="tablist" aria-label={t('editor.tabsLabel')}>
		<button type="button" role="tab" id="tab-text" aria-selected={tab === 'text'} aria-controls="panel-text" class:on={tab === 'text'} onclick={() => (tab = 'text')}>{t('editor.tabText')}</button>
		<button type="button" role="tab" id="tab-files" aria-selected={tab === 'files'} aria-controls="panel-files" class:on={tab === 'files'} onclick={() => (tab = 'files')}>{t('editor.tabFiles')}<span class="count">{counts.files}</span></button>
		<button type="button" role="tab" id="tab-tests" aria-selected={tab === 'tests'} aria-controls="panel-tests" class:on={tab === 'tests'} onclick={() => (tab = 'tests')}>{t('editor.tabTests')}<span class="count">{counts.tests}</span></button>
	</div>

	<!-- All panels stay mounted (hidden): the text editor keeps its state when the tab changes. -->
	<div id="panel-text" role="tabpanel" aria-labelledby="tab-text" class="split" hidden={tab !== 'text'}>
		<section class="panel general">
			<h2 class="card-title">{t('editor.general')}</h2>
			<div class="field">
				<label for="ed-title">{t('editor.fieldTitle')}</label>
				<input
					id="ed-title"
					type="text"
					bind:value={draft.title}
					oninput={onTitle}
					autocomplete="off"
					aria-invalid={titleError ? 'true' : undefined}
					aria-describedby={titleError ? 'ed-title-err' : undefined}
				/>
				{#if titleError}<p id="ed-title-err" class="error" role="alert">{titleError}</p>{/if}
			</div>
			<div class="field">
				<label for="ed-slug">{t('editor.fieldSlug')}</label>
				<input
					id="ed-slug"
					class="mono"
					type="text"
					bind:value={draft.id}
					disabled={!isNew}
					maxlength={MAX_EXERCISE_ID_LENGTH}
					autocomplete="off"
					spellcheck="false"
					oninput={() => {
						slugTouched = true;
						slugError = null;
						syncStarterFile();
					}}
					aria-invalid={slugError ? 'true' : undefined}
					aria-describedby="ed-slug-note"
				/>
				<p id="ed-slug-note" class={slugError ? 'error' : 'hint'} role={slugError ? 'alert' : undefined}>{slugError ?? t('editor.slugHint')}</p>
			</div>
			<div class="field">
				<span class="label" id="ed-kind">{t('editor.fieldKind')}</span>
				<div class="seg" role="radiogroup" aria-labelledby="ed-kind">
					{#each kinds as k (k.key)}
						<button type="button" role="radio" aria-checked={draft.kind === k.key} class:on={draft.kind === k.key} onclick={() => (draft.kind = k.key)}>{k.label()}</button>
					{/each}
				</div>
				<p class="hint">{t('editor.kindHint')}</p>
			</div>
		</section>
		<TextEditor bind:text={draft.text} />
	</div>
	<div id="panel-files" role="tabpanel" aria-labelledby="tab-files" hidden={tab !== 'files'}>
		<FilesTab {draft} bind:selection {harnessFile} />
	</div>
	<div id="panel-tests" role="tabpanel" aria-labelledby="tab-tests" hidden={tab !== 'tests'}>
		<TestsTab {draft} problems={testProblems} showProblems={showTestProblems} />
	</div>
</div>

<Dialog bind:open={publishOpen} title={t('editor.publishTitle')} width={520}>
	{#if publishUsage}
		<p class="muted">
			{publishUsage.courses.length > 0
				? t('editor.publishText', {
						title: draft.title,
						courses: publishUsage.courses.map((c) => c.className).join(t('editor.and')),
						handIns: publishUsage.handInCount === 1 ? t('editor.handInOne') : t('editor.handInMany', { n: publishUsage.handInCount })
					})
				: t('editor.publishTextAnyCourse', {
						title: draft.title,
						handIns: publishUsage.handInCount === 1 ? t('editor.handInOne') : t('editor.handInMany', { n: publishUsage.handInCount })
					})}
		</p>
	{/if}
	<ul class="warn">
		<li>{t('editor.publishReplaced')}</li>
		<li>{t('editor.publishKept')}</li>
		<li>{t('editor.publishUnchanged')}</li>
	</ul>
	<div class="dialog-actions">
		<Button onclick={() => (publishOpen = false)}>{t('common.cancel')}</Button>
		<Button variant="primary" loading={saving} onclick={doSave}>{t('editor.publishConfirm')}</Button>
	</div>
</Dialog>

<Dialog bind:open={discardOpen} title={t('editor.discardTitle')} width={460}>
	<p class="muted">{t('editor.discardText')}</p>
	<div class="dialog-actions">
		<Button onclick={() => (discardOpen = false)}>{t('editor.keepEditing')}</Button>
		<Button variant="danger-solid" onclick={discard}>{t('editor.discard')}</Button>
	</div>
</Dialog>

<style>
	.preview-wrap {
		position: relative;
	}
	.preview-btn {
		display: inline-flex;
		align-items: center;
		height: 34px;
		padding: 0 14px;
		border: 1px solid #cbc1f6;
		border-radius: 8px;
		background: #efeafe;
		color: #5f3fc5;
		font-size: 14px;
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
	}
	.preview-btn:hover:not(:disabled) {
		background: #e6dffc;
	}
	.preview-btn:disabled {
		opacity: 0.55;
		cursor: not-allowed;
	}
	.popover {
		position: absolute;
		top: calc(100% + 8px);
		right: 0;
		z-index: 20;
		width: 380px;
		padding: 16px 14px;
		border: 1px solid #d9dcdf;
		border-radius: 10px;
		background: #fff;
		box-shadow: 0 8px 24px rgb(22 24 29 / 0.14);
		white-space: normal;
	}
	.pop-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 14px;
		font-weight: 600;
	}
	.pop-close {
		border: 0;
		background: none;
		color: var(--text-muted);
		font-size: 14px;
		cursor: pointer;
	}
	.pop-text {
		margin: 10px 0 0;
		color: #40454d;
		font-size: 13px;
		line-height: 19px;
	}
	.pop-hint {
		margin: 8px 0 0;
		color: #6b7380;
		font-size: 12px;
		line-height: 17px;
	}
	.popover hr {
		margin: 12px 0;
		border: 0;
		border-top: 1px solid #d9dcdf;
	}
	.pop-links {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: #2f5bd3;
		font-size: 13px;
		font-weight: 500;
		text-decoration: none;
		cursor: pointer;
	}
	.link:hover:not(:disabled) {
		text-decoration: underline;
	}
	.unsaved {
		color: var(--warn);
		font-weight: 500;
	}
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		margin-bottom: -1px;
		padding: 10px 16px;
		border: 0;
		border-bottom: 2px solid transparent;
		background: none;
		color: var(--text-muted);
		font-size: 14px;
		cursor: pointer;
	}
	.count {
		display: inline-block;
		min-width: 20px;
		margin-left: 8px;
		padding: 1px 7px;
		border-radius: 999px;
		background: var(--surface-alt);
		color: var(--text-muted);
		font-size: 12px;
		font-weight: 500;
		line-height: 16px;
		text-align: center;
	}
	.tabs button.on .count {
		background: var(--primary-soft);
		color: var(--primary);
	}
	.tabs button.on {
		border-bottom-color: var(--primary);
		color: var(--primary);
		font-weight: 600;
	}
	.split {
		display: flex;
		gap: 16px;
		align-items: flex-start;
	}
	[hidden] {
		display: none;
	}
	.general {
		display: flex;
		flex-direction: column;
		flex: none;
		gap: 16px;
		width: 320px;
		padding: 16px 18px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field label,
	.label {
		font-size: 13px;
		font-weight: 500;
	}
	.field input {
		height: 40px;
		padding: 0 12px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 14px;
	}
	.field input:disabled {
		background: var(--surface-alt);
		color: var(--text-muted);
	}
	.field input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.hint,
	.error {
		font-size: 12px;
		line-height: 17px;
	}
	.hint {
		color: var(--text-muted);
	}
	.error {
		color: var(--danger);
	}
	.seg {
		display: flex;
		padding: 2px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-alt);
	}
	.seg button {
		flex: 1;
		height: 32px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 13px;
		cursor: pointer;
	}
	.seg button.on {
		background: var(--surface);
		color: var(--text);
		font-weight: 600;
		box-shadow: 0 1px 2px rgb(22 24 29 / 0.12);
	}
	.warn {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding: 12px 14px 12px 32px;
		border-radius: var(--radius);
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
	}
</style>
