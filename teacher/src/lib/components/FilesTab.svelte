<!-- Tab "Dateien" of the exercise editor (M21 / T102): the Java files and SVG images of the exercise, Monaco with the
     Musterlösung markers, "Als Lösung markieren", the Vorgabe view. Edits `draft.files`, `draft.mainFile`, `draft.images`. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import CodeEditor from '#lib/components/CodeEditor.svelte';
	import {
		addImage,
		addJavaFile,
		canDeleteJavaFile,
		deleteImage,
		deleteJavaFile,
		hasSolution,
		isHarnessFile,
		javaNameProblem,
		markerErrors,
		renameImage,
		renameJavaFile,
		setImageCaption,
		setMainFile,
		svgContentProblem,
		svgDataUrl,
		svgNameProblem,
		type NameProblem,
		type Selection
	} from '#lib/files_model.js';
	import { locale, t } from '#lib/i18n.svelte.js';
	import type { EditorDocument } from '@jide/shared';
	import { translateMessage } from '@jide/shared/i18n/messages';
	import type { MarkerError } from '@jide/shared/exercise-source';
	import { tick } from 'svelte';

	interface Props {
		draft: EditorDocument;
		selection: Selection | null;
		/** `harness.appendTo` of the stored exercise (cannot be renamed or deleted), null without harness. */
		harnessFile?: string | null;
	}
	let { draft, selection = $bindable(), harnessFile = null }: Props = $props();

	// ---- selection ----
	const file = $derived(selection?.kind === 'file' ? (draft.files.find((f) => f.path === selection!.path) ?? null) : null);
	const image = $derived(selection?.kind === 'image' ? (draft.images.find((i) => i.path === selection!.path) ?? null) : null);
	// A selection that points at nothing (deleted, first load) falls back to the main file / first file.
	$effect(() => {
		if (file || image) return;
		const first = draft.files.find((f) => f.path === draft.mainFile) ?? draft.files[0];
		if (first) selection = { kind: 'file', path: first.path };
	});
	function select(s: Selection) {
		selection = s;
		resetForms();
	}

	// ---- editor state ----
	let view = $state<'solution' | 'starter'>('solution');
	let editorRef = $state<{ wrapSelection(): MarkerError | null } | undefined>();
	let wrapError = $state<string | null>(null);
	const javaPaths = $derived(draft.files.map((f) => f.path));
	// The editor keeps showing the last Java file while an image is selected, so its models (and undo history) survive.
	let editorPath = $state('');
	$effect(() => {
		if (file) editorPath = file.path;
	});
	const editorFile = $derived(draft.files.find((f) => f.path === editorPath) ?? null);

	const issues = $derived(markerErrors(draft).map((e) => ({ ...e, message: translateMessage(locale.lang, e.key, e.params) })));
	const fileIssues = $derived(file ? issues.filter((e) => e.path === file.path) : []);
	const otherIssues = $derived(file ? issues.filter((e) => e.path !== file.path) : issues);

	function onCodeChange(path: string, text: string) {
		const f = draft.files.find((x) => x.path === path);
		if (f && f.content !== text) f.content = text;
	}
	function markAsSolution() {
		wrapError = null;
		const err = editorRef?.wrapSelection();
		if (err) wrapError = translateMessage(locale.lang, err.key, err.params);
	}

	// ---- add a Java file ----
	let adding = $state(false);
	let addName = $state('');
	let addError = $state<string | null>(null);
	let addInput = $state<HTMLInputElement | undefined>();
	const nameMessage = (p: NameProblem) =>
		t(
			p === 'empty'
				? 'editor.nameEmpty'
				: p === 'java'
					? 'editor.nameJava'
					: p === 'identifier'
						? 'editor.nameIdentifier'
						: p === 'svg'
							? 'editor.nameSvg'
							: p === 'chars'
								? 'editor.nameChars'
								: 'editor.nameDuplicate'
		);
	async function openAdd() {
		resetForms();
		adding = true;
		addName = '';
		await tick();
		addInput?.focus();
	}
	function confirmAdd() {
		const name = addName.trim();
		const p = javaNameProblem(draft, name);
		if (p) {
			addError = nameMessage(p);
			return;
		}
		addJavaFile(draft, name);
		adding = false;
		selection = { kind: 'file', path: name };
	}

	// ---- rename ----
	let renaming = $state(false);
	let renameValue = $state('');
	let renameError = $state<string | null>(null);
	let renameInput = $state<HTMLInputElement | undefined>();
	async function openRename() {
		resetForms();
		renaming = true;
		renameValue = selection?.path ?? '';
		await tick();
		renameInput?.focus();
		renameInput?.select();
	}
	function confirmRename() {
		if (!selection) return;
		const from = selection.path;
		const to = renameValue.trim();
		if (to === from) {
			renaming = false;
			return;
		}
		const p = selection.kind === 'file' ? javaNameProblem(draft, to, from) : svgNameProblem(draft, to, from);
		if (p) {
			renameError = nameMessage(p);
			return;
		}
		if (selection.kind === 'file') renameJavaFile(draft, from, to);
		else renameImage(draft, from, to);
		selection = { kind: selection.kind, path: to };
		renaming = false;
	}

	// ---- delete ----
	let deleting = $state(false);
	function confirmDelete() {
		if (!selection) return;
		const gone = selection;
		if (gone.kind === 'file') {
			if (!deleteJavaFile(draft, gone.path)) return;
		} else deleteImage(draft, gone.path);
		deleting = false;
		selection = null; // the effect above picks the main / first file
	}

	function resetForms() {
		adding = false;
		addError = null;
		renaming = false;
		renameError = null;
		deleting = false;
		wrapError = null;
		uploadError = null;
	}

	// ---- images ----
	let uploadError = $state<string | null>(null);
	let upload = $state<HTMLInputElement | undefined>();
	let replace = $state<HTMLInputElement | undefined>();

	async function readSvg(f: File): Promise<string | null> {
		const svg = await f.text();
		const problem = svgContentProblem(svg, f.size);
		if (problem) {
			uploadError = t(problem === 'tooBig' ? 'editor.svgTooBig' : 'editor.svgNotSvg', { name: f.name });
			return null;
		}
		return svg;
	}
	async function onUpload(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f) return;
		resetForms();
		const p = svgNameProblem(draft, f.name);
		if (p) {
			uploadError = `${f.name}: ${nameMessage(p)}`;
			return;
		}
		const svg = await readSvg(f);
		if (svg === null) return;
		addImage(draft, f.name, svg);
		selection = { kind: 'image', path: f.name };
	}
	async function onReplace(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0];
		input.value = '';
		if (!f || !image) return;
		uploadError = null;
		const svg = await readSvg(f);
		if (svg !== null) image.svg = svg;
	}

	function subLine(f: EditorDocument['files'][number]): string {
		const parts: string[] = [];
		if (f.path === draft.mainFile) parts.push(t('editor.partMain'));
		parts.push(f.editable ? t('editor.partEditable') : t('editor.partReadOnly'));
		if (hasSolution(f.content)) parts.push(t('editor.partSolution'));
		if (isHarnessFile(harnessFile, f.path)) parts.push(t('editor.partHarness'));
		return parts.join(' · ');
	}
	const locked = $derived(file ? isHarnessFile(harnessFile, file.path) : false);
	const imageSub = (i: EditorDocument['images'][number]): string => (i.title ? t('editor.imageWithCaption', { caption: i.title }) : t('editor.imageSub'));
</script>

<div class="files">
	<section class="panel list" aria-label={t('editor.filesTitle')}>
		<h2 class="card-title head">{t('editor.filesTitle')}</h2>
		<ul>
			{#each draft.files as f (f.path)}
				<li>
					<button type="button" class="row" class:on={selection?.kind === 'file' && selection.path === f.path} onclick={() => select({ kind: 'file', path: f.path })}>
						<span class="name mono">{f.path}</span>
						<span class="sub">{subLine(f)}</span>
					</button>
				</li>
			{/each}
			{#each draft.images as i (i.path)}
				<li>
					<button type="button" class="row" class:on={selection?.kind === 'image' && selection.path === i.path} onclick={() => select({ kind: 'image', path: i.path })}>
						<span class="name mono">{i.path}</span>
						<span class="sub">{imageSub(i)}</span>
					</button>
				</li>
			{/each}
		</ul>
		<div class="adds">
			{#if adding}
				<form class="inline" onsubmit={(e) => (e.preventDefault(), confirmAdd())}>
					<label for="add-name">{t('editor.newJavaFileName')}</label>
					<input id="add-name" class="mono" bind:this={addInput} bind:value={addName} oninput={() => (addError = null)} placeholder="Konto.java" autocomplete="off" spellcheck="false" aria-invalid={addError ? 'true' : undefined} />
					{#if addError}<p class="error" role="alert">{addError}</p>{/if}
					<div class="buttons">
						<Button size="sm" onclick={() => (adding = false)}>{t('common.cancel')}</Button>
						<Button size="sm" variant="primary" type="submit">{t('editor.add')}</Button>
					</div>
				</form>
			{:else}
				<button type="button" class="link" onclick={openAdd}>{t('editor.addJava')}</button>
			{/if}
			<button type="button" class="link" onclick={() => upload?.click()}>{t('editor.addSvg')}</button>
			<input bind:this={upload} type="file" accept=".svg,image/svg+xml" class="hidden" onchange={onUpload} tabindex="-1" aria-hidden="true" />
			{#if uploadError}<p class="error" role="alert">{uploadError}</p>{/if}
		</div>
		<p class="note">{t('editor.preservedNote')}</p>
	</section>

	<section class="panel detail" aria-label={t('editor.fileDetail')}>
		{#if file || image}
			{@const path = selection!.path}
			<header class="dhead">
				{#if renaming}
					<form class="rename" onsubmit={(e) => (e.preventDefault(), confirmRename())}>
						<input class="mono" aria-label={t('editor.rename')} bind:this={renameInput} bind:value={renameValue} oninput={() => (renameError = null)} autocomplete="off" spellcheck="false" aria-invalid={renameError ? 'true' : undefined} />
						<Button size="sm" onclick={() => (renaming = false)}>{t('common.cancel')}</Button>
						<Button size="sm" variant="primary" type="submit">{t('editor.renameConfirm')}</Button>
					</form>
				{:else}
					<h2 class="fname mono">{path}</h2>
					<span class="spacer"></span>
					<button type="button" class="link small-link" disabled={locked} title={locked ? t('editor.harnessLocked') : undefined} onclick={openRename}>{t('editor.rename')}</button>
					<button
						type="button"
						class="link small-link danger"
						disabled={locked || (file ? !canDeleteJavaFile(draft) : false)}
						title={locked ? t('editor.harnessLocked') : file && !canDeleteJavaFile(draft) ? t('editor.deleteLast') : undefined}
						onclick={() => (deleting = true)}>{t('editor.delete')}</button
					>
				{/if}
			</header>
			{#if locked}<p class="hint pad lockhint">{t('editor.harnessLocked')}</p>{/if}
			{#if renameError}<p class="error pad" role="alert">{renameError}</p>{/if}
			{#if deleting}
				<div class="confirm" role="alertdialog" aria-label={t('editor.deleteTitle')}>
					<span>{t(file ? 'editor.deleteFileText' : 'editor.deleteImageText', { name: path })}{file && path === draft.mainFile ? ' ' + t('editor.deleteMainNote') : ''}</span>
					<span class="spacer"></span>
					<Button size="sm" onclick={() => (deleting = false)}>{t('common.cancel')}</Button>
					<Button size="sm" variant="danger-solid" onclick={confirmDelete}>{t('editor.delete')}</Button>
				</div>
			{/if}

			{#if file}
				<div class="opts">
					<!-- The main file stays checked (blue) and cannot be unchecked: there is always exactly one; pick another file to switch. -->
					<label class="check" title={draft.mainFile === file.path ? t('editor.mainFileFixed') : undefined}>
						<input
							type="checkbox"
							checked={draft.mainFile === file.path}
							aria-disabled={draft.mainFile === file.path ? 'true' : undefined}
							onclick={(e) => {
								if (draft.mainFile === file.path) e.preventDefault();
							}}
							onchange={() => setMainFile(draft, file.path)}
						/>
						{t('editor.mainFile')}
					</label>
					<label class="check"><input type="checkbox" bind:checked={file.editable} />{t('editor.studentsMayEdit')}</label>
					<span class="spacer"></span>
					<div class="seg" role="radiogroup" aria-label={t('editor.viewLabel')}>
						<button type="button" role="radio" aria-checked={view === 'solution'} class:on={view === 'solution'} onclick={() => (view = 'solution')}>{t('editor.viewSolution')}</button>
						<button type="button" role="radio" aria-checked={view === 'starter'} class:on={view === 'starter'} onclick={() => (view = 'starter')}>{t('editor.viewStarter')}</button>
					</div>
				</div>
				<div class="toolbar">
					<button type="button" class="solution-btn" disabled={view !== 'solution'} onclick={markAsSolution}>{t('editor.markSolution')}</button>
					<span class="hint">{view === 'solution' ? t('editor.markSolutionHint') : t('editor.starterHint')}</span>
				</div>
			{/if}

			<!-- The editor stays mounted while an image is selected (hidden), so models and undo history survive. -->
			<div class="editor" hidden={!file}>
				{#if editorFile}
					<CodeEditor
						bind:this={editorRef}
						path={editorFile.path}
						paths={javaPaths}
						text={editorFile.content}
						{view}
						errors={fileIssues.map((e) => ({ line: e.line, message: e.message }))}
						pillSolution={t('editor.pillSolution')}
						pillStarter={t('editor.pillStarter')}
						readOnlyLabel={t('editor.starterReadOnly')}
						label={t('editor.codeLabel', { name: editorFile.path })}
						failedLabel={t('editor.monacoFailed')}
						onchange={onCodeChange}
					/>
				{/if}
			</div>
			{#if file}
				{#if wrapError}<p class="error pad" role="alert">{wrapError}</p>{/if}
				{#if fileIssues.length > 0 || otherIssues.length > 0}
					<ul class="issues" role="alert">
						{#each fileIssues as e (e.line + e.message)}
							<li>{t('editor.markerErrorLine', { line: e.line, message: e.message })}</li>
						{/each}
						{#each otherIssues as e (e.path + e.line + e.message)}
							<li>{e.path}:{e.line}: {e.message}</li>
						{/each}
					</ul>
				{/if}
				<footer class="legend">
					<span><i class="sw solution"></i>{t('editor.legendSolution')}</span>
					<span><i class="sw starter"></i>{t('editor.legendStarter')}</span>
					<span><i class="sw marker"></i>{t('editor.legendMarker')}</span>
				</footer>
			{:else if image}
				<div class="imagebox">
					<div class="field">
						<label for="img-caption">{t('editor.caption')}</label>
						<input id="img-caption" type="text" value={image.title ?? ''} oninput={(e) => setImageCaption(draft, image.path, e.currentTarget.value)} autocomplete="off" />
						<p class="hint">{t('editor.captionHint')}</p>
					</div>
					<div class="preview">
						<img src={svgDataUrl(image.svg)} alt={image.title ?? image.path} />
					</div>
					<div class="actions">
						<Button onclick={() => replace?.click()}>{t('editor.replace')}</Button>
						<input bind:this={replace} type="file" accept=".svg,image/svg+xml" class="hidden" onchange={onReplace} tabindex="-1" aria-hidden="true" />
						{#if uploadError}<p class="error" role="alert">{uploadError}</p>{/if}
					</div>
				</div>
			{/if}
		{:else}
			<p class="muted pad">{t('editor.noFile')}</p>
		{/if}
	</section>
</div>

<style>
	.files {
		display: flex;
		gap: 16px;
		align-items: flex-start;
	}
	.list {
		display: flex;
		flex: none;
		flex-direction: column;
		width: 320px;
	}
	.head {
		padding: 14px 18px 10px;
	}
	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.row {
		display: flex;
		flex-direction: column;
		gap: 2px;
		width: 100%;
		padding: 9px 18px 9px 15px;
		border: 0;
		border-left: 3px solid transparent;
		background: none;
		text-align: left;
		cursor: pointer;
	}
	.row:hover {
		background: var(--surface-alt);
	}
	.row.on {
		border-left-color: var(--primary);
		background: var(--primary-wash);
	}
	.name {
		font-size: 13px;
		font-weight: 600;
		color: var(--text);
		overflow-wrap: anywhere;
	}
	.sub {
		font-size: 12px;
		line-height: 17px;
		color: var(--text-muted);
	}
	.adds {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 8px;
		padding: 12px 18px 4px;
		border-top: 1px solid var(--border);
		margin-top: 8px;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--primary);
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}
	.link:hover:not(:disabled) {
		text-decoration: underline;
	}
	.link:disabled {
		color: var(--text-ghost);
		cursor: not-allowed;
	}
	.link.danger:not(:disabled) {
		color: var(--danger);
	}
	.note {
		margin: 0;
		padding: 8px 18px 16px;
		color: var(--text-faint);
		font-size: 12px;
		line-height: 17px;
	}
	.inline {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
	}
	.inline label {
		font-size: 12px;
		font-weight: 500;
	}
	input[type='text'],
	.inline input,
	.rename input {
		height: 34px;
		padding: 0 10px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
		font-size: 13px;
		min-width: 0;
	}
	input[aria-invalid='true'] {
		border-color: var(--danger);
	}
	.buttons {
		display: flex;
		justify-content: flex-end;
		gap: 8px;
	}
	.hidden {
		display: none;
	}
	.error {
		margin: 0;
		color: var(--danger);
		font-size: 12px;
		line-height: 17px;
	}
	.lockhint {
		margin: 0 0 10px;
	}
	.pad {
		padding: 0 18px;
	}
	.detail {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 0;
		min-width: 0;
		overflow: hidden;
	}
	.dhead {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: 12px 18px;
		min-height: 52px;
	}
	.fname {
		margin: 0;
		font-size: 15px;
		font-weight: 600;
	}
	.small-link {
		font-size: 13px;
	}
	.spacer {
		flex: 1;
	}
	.rename {
		display: flex;
		flex: 1;
		gap: 8px;
		align-items: center;
	}
	.rename input {
		flex: 1;
	}
	.confirm {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 0 18px 10px;
		padding: 10px 12px;
		border-radius: var(--radius);
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 13px;
	}
	.opts {
		display: flex;
		align-items: center;
		gap: 20px;
		padding: 0 18px 12px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
	}
	.seg {
		display: flex;
		padding: 2px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-alt);
	}
	.seg button {
		height: 28px;
		padding: 0 14px;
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
	.toolbar {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 18px 12px;
	}
	.solution-btn {
		height: 32px;
		padding: 0 14px;
		border: 1.5px solid var(--success-dot);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--success);
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
	}
	.solution-btn:hover:not(:disabled) {
		background: var(--success-soft);
	}
	.solution-btn:disabled {
		border-color: var(--border-strong);
		color: var(--text-ghost);
		cursor: not-allowed;
	}
	.hint {
		color: var(--text-muted);
		font-size: 12px;
		line-height: 17px;
	}
	.editor {
		display: flex;
		flex-direction: column;
		height: clamp(380px, calc(100vh - 430px), 760px);
	}
	[hidden] {
		display: none;
	}
	.issues {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0;
		padding: 10px 18px;
		background: var(--danger-soft);
		color: var(--danger);
		font-size: 13px;
	}
	.legend {
		display: flex;
		gap: 18px;
		padding: 10px 18px;
		color: var(--text-muted);
		font-size: 12px;
	}
	.legend span {
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.sw {
		display: inline-block;
		width: 14px;
		height: 14px;
		border-radius: 3px;
		border-left: 3px solid;
	}
	.sw.solution {
		background: var(--success-soft);
		border-color: var(--success-dot);
	}
	.sw.starter {
		background: var(--warn-soft);
		border-color: #e5a50a;
	}
	.sw.marker {
		background: #f1f3f5;
		border-color: #b0b4ba;
	}
	.imagebox {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 4px 18px 18px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
		max-width: 460px;
	}
	.field label {
		font-size: 13px;
		font-weight: 500;
	}
	.preview {
		display: grid;
		place-items: center;
		min-height: 200px;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.preview img {
		max-width: 100%;
		max-height: 420px;
	}
	.actions {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.muted {
		margin: 0;
	}
</style>
