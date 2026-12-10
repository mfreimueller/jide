<!-- The "Aufgabentext" card: Tiptap WYSIWYG that saves markdown, with a switch to the plain markdown. Tiptap is imported
     here only (dynamic import), so the other pages of the teacher web stay light. -->
<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import type { Editor } from '@tiptap/core';
	import { t } from '#lib/i18n.svelte.js';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import { docxNotice, notDocxNotice, pasteNotice, unreadableNotice, type Notice } from '#lib/word_notice.js';
	import type { ImportStats } from '#lib/word_import.js';

	let { text = $bindable() }: { text: string } = $props();

	const uid = $props.id();
	let mode = $state<'edit' | 'md'>('edit');
	let host = $state<HTMLDivElement>();
	let editor = $state.raw<Editor | null>(null);
	let failed = $state(false);
	/** Bumped on every transaction so the toolbar re-reads which marks are active. */
	let tick = $state(0);
	// The markdown the WYSIWYG view last produced or was given. Only a different `text` (typed in the markdown view)
	// is pushed into the editor, so switching views never rewrites a text nobody changed.
	let synced = text;

	let linkOpen = $state(false);
	let linkValue = $state('');

	// Word import: the notice bar under the toolbar, the replace/insert dialog, the drop zone.
	let notice = $state<Notice | null>(null);
	let pending = $state<{ file: string; html: string; stats: ImportStats } | null>(null);
	let askOpen = $state(false);
	let dragging = $state(false);
	let dragDepth = 0;
	let fileInput = $state<HTMLInputElement>();

	onMount(() => {
		let gone = false;
		(async () => {
			try {
				const [{ Editor }, { editorExtensions }, { transformWordPaste }] = await Promise.all([
					import('@tiptap/core'),
					import('#lib/editor_extensions.js'),
					import('#lib/word_paste.js')
				]);
				if (gone || !host) return;
				editor = new Editor({
					element: host,
					extensions: editorExtensions(),
					content: text,
					contentType: 'markdown',
					editorProps: {
						attributes: { 'aria-label': t('editor.textLabel'), role: 'textbox', 'aria-multiline': 'true' },
						// Pasting from Word gets the same cleanup as a .docx file; HTML from anywhere else is left alone.
						transformPastedHTML: (html) => transformWordPaste(html, (stats) => (notice = pasteNotice(stats)))
					},
					// Only a real edit writes back: an untouched text is saved byte for byte as it was loaded.
					onUpdate: ({ editor: e }) => {
						synced = e.getMarkdown();
						text = synced;
					},
					onTransaction: () => tick++
				});
			} catch {
				failed = true;
			}
		})();
		return () => {
			gone = true;
		};
	});
	onDestroy(() => editor?.destroy());

	function setMode(next: 'edit' | 'md') {
		mode = next;
		if (next === 'edit' && editor && text !== synced) {
			editor.commands.setContent(text, { contentType: 'markdown', emitUpdate: false });
			synced = text;
		}
	}

	// Reads of `tick` make these re-evaluate after every transaction.
	const active = (name: string, attrs?: Record<string, unknown>) => {
		void tick;
		return editor?.isActive(name, attrs) ?? false;
	};
	const blockValue = $derived.by(() => {
		void tick;
		if (!editor) return 'p';
		for (const level of [1, 2, 3]) if (editor.isActive('heading', { level })) return `h${level}`;
		return 'p';
	});
	const inTable = $derived.by(() => {
		void tick;
		return editor?.isActive('table') ?? false;
	});

	function setBlock(e: Event & { currentTarget: HTMLSelectElement }) {
		const v = e.currentTarget.value;
		const chain = editor?.chain().focus();
		if (!chain) return;
		if (v === 'p') chain.setParagraph().run();
		else chain.setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run();
	}

	/** A .docx chosen or dropped: convert it (mammoth loads now), then replace / insert, asking first if there is text. */
	async function importFile(file: File) {
		if (!editor) return;
		if (!/\.docx$/i.test(file.name)) {
			notice = notDocxNotice(file.name);
			return;
		}
		try {
			const { importDocx } = await import('#lib/word_import.js');
			const { html, ...stats } = await importDocx(await file.arrayBuffer());
			pending = { file: file.name, html, stats };
		} catch {
			notice = unreadableNotice(file.name);
			return;
		}
		if (editor.isEmpty) applyImport('replace');
		else askOpen = true;
	}

	function applyImport(how: 'replace' | 'insert') {
		askOpen = false;
		if (!editor || !pending) return;
		const { file, html, stats } = pending;
		pending = null;
		const chain = editor.chain().focus();
		if (how === 'replace') chain.setContent(html, { contentType: 'html' }).run();
		else chain.insertContent(html, { contentType: 'html' }).run();
		notice = docxNotice(file, stats);
	}

	function pickFile(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		e.currentTarget.value = ''; // the same file can be chosen again
		if (file) void importFile(file);
	}

	const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
	function dragEnter(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault();
		dragDepth++;
		dragging = true;
	}
	function dragOver(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault(); // makes the area a drop target
		if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
	}
	function dragLeave(e: DragEvent) {
		if (!hasFiles(e)) return;
		dragDepth = Math.max(0, dragDepth - 1);
		if (dragDepth === 0) dragging = false;
	}
	function dropFile(e: DragEvent) {
		if (!hasFiles(e)) return;
		e.preventDefault();
		e.stopPropagation(); // ProseMirror must not also handle the drop
		dragDepth = 0;
		dragging = false;
		const file = e.dataTransfer?.files[0];
		if (file) void importFile(file);
	}

	function openLink() {
		linkValue = (editor?.getAttributes('link').href as string | undefined) ?? '';
		linkOpen = true;
	}
	function applyLink(e: Event) {
		e.preventDefault();
		const href = linkValue.trim();
		const chain = editor?.chain().focus().extendMarkRange('link');
		if (href === '') chain?.unsetLink().run();
		else chain?.setLink({ href }).run();
		linkOpen = false;
	}
</script>

<section class="panel card">
	<header>
		<h2 class="card-title">{t('editor.textTitle')}</h2>
		<div class="switch" role="group" aria-label={t('editor.modeLabel')}>
			<button type="button" class:on={mode === 'edit'} aria-pressed={mode === 'edit'} onclick={() => setMode('edit')}>{t('editor.modeEdit')}</button>
			<button type="button" class:on={mode === 'md'} aria-pressed={mode === 'md'} onclick={() => setMode('md')}>{t('editor.modeMarkdown')}</button>
		</div>
	</header>

	{#if mode === 'edit'}
		<div class="toolbar" role="toolbar" aria-label={t('editor.toolbar')}>
			<span class="select-wrap">
				<select aria-label={t('editor.block')} value={blockValue} disabled={!editor} onchange={setBlock}>
					<option value="p">{t('editor.paragraph')}</option>
					<option value="h1">{t('editor.h1')}</option>
					<option value="h2">{t('editor.h2')}</option>
					<option value="h3">{t('editor.h3')}</option>
				</select>
			</span>
			<span class="sep" aria-hidden="true"></span>
			<button type="button" class="tb bold" title={t('editor.bold')} aria-label={t('editor.bold')} aria-pressed={active('bold')} disabled={!editor} onclick={() => editor?.chain().focus().toggleBold().run()}>B</button>
			<button type="button" class="tb italic" title={t('editor.italic')} aria-label={t('editor.italic')} aria-pressed={active('italic')} disabled={!editor} onclick={() => editor?.chain().focus().toggleItalic().run()}>I</button>
			<button type="button" class="tb mono" title={t('editor.code')} aria-label={t('editor.code')} aria-pressed={active('code')} disabled={!editor} onclick={() => editor?.chain().focus().toggleCode().run()}>&lt;/&gt;</button>
			<span class="sep" aria-hidden="true"></span>
			<button type="button" class="tb" title={t('editor.bullets')} aria-label={t('editor.bullets')} aria-pressed={active('bulletList')} disabled={!editor} onclick={() => editor?.chain().focus().toggleBulletList().run()}>• {t('editor.tbBullets')}</button>
			<button type="button" class="tb" title={t('editor.numbers')} aria-label={t('editor.numbers')} aria-pressed={active('orderedList')} disabled={!editor} onclick={() => editor?.chain().focus().toggleOrderedList().run()}>{t('editor.tbNumbers')}</button>
			<button type="button" class="tb" title={t('editor.codeBlock')} aria-label={t('editor.codeBlock')} aria-pressed={active('codeBlock')} disabled={!editor} onclick={() => editor?.chain().focus().toggleCodeBlock().run()}>{t('editor.tbCodeBlock')}</button>
			<button type="button" class="tb" title={t('editor.table')} aria-label={t('editor.table')} aria-pressed={inTable} disabled={!editor || inTable} onclick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>{t('editor.tbTable')}</button>
			<button type="button" class="tb" title={t('editor.link')} aria-label={t('editor.link')} aria-pressed={active('link')} disabled={!editor} onclick={openLink}>🔗 {t('editor.tbLink')}</button>
			{#if inTable}
				<span class="sep" aria-hidden="true"></span>
				<button type="button" class="tb wide" onclick={() => editor?.chain().focus().addRowAfter().run()}>{t('editor.addRow')}</button>
				<button type="button" class="tb wide" onclick={() => editor?.chain().focus().addColumnAfter().run()}>{t('editor.addColumn')}</button>
				<button type="button" class="tb wide" onclick={() => editor?.chain().focus().deleteTable().run()}>{t('editor.deleteTable')}</button>
			{/if}
			<span class="spacer"></span>
			<button type="button" class="import" disabled={!editor} onclick={() => fileInput?.click()}>{t('editor.wordImport')}</button>
			<input bind:this={fileInput} class="file" type="file" accept=".docx" tabindex="-1" aria-hidden="true" onchange={pickFile} />
		</div>
		{#if linkOpen}
			<form class="link-bar" onsubmit={applyLink}>
				<label for="{uid}-link">{t('editor.linkPrompt')}</label>
				<input id="{uid}-link" type="text" bind:value={linkValue} placeholder="https://" />
				<button type="submit" class="tb wide">OK</button>
				<button type="button" class="tb wide" onclick={() => { linkOpen = false; editor?.commands.focus(); }}>{t('common.cancel')}</button>
			</form>
		{/if}
		{#if notice}
			<div class="notice" class:error={notice.kind === 'error'} role={notice.kind === 'error' ? 'alert' : 'status'}>
				<span>{notice.text}</span>
				<button type="button" class="x" title={t('editor.wordNoticeClose')} aria-label={t('editor.wordNoticeClose')} onclick={() => (notice = null)}>✕</button>
			</div>
		{/if}
	{/if}

	{#if failed}<p class="alert" role="alert">{t('editor.loadFailed')}</p>{/if}
	<div class="areawrap" hidden={mode !== 'edit'}>
		<div class="area" role="presentation" ondragentercapture={dragEnter} ondragovercapture={dragOver} ondragleavecapture={dragLeave} ondropcapture={dropFile}>
			<div class="prose" bind:this={host}></div>
			{#if !editor && !failed}<p class="small loading">{t('editor.loading')}</p>{/if}
		</div>
		{#if dragging}
			<div class="drop" aria-hidden="true">
				<span class="drop-icon">⤒</span>
				<span class="drop-title">{t('editor.wordDropTitle')}</span>
				<span class="drop-hint">{t('editor.wordDropHint')}</span>
			</div>
		{/if}
	</div>
	{#if mode === 'md'}
		<textarea class="md mono" aria-label={t('editor.markdownLabel')} spellcheck="false" bind:value={text}></textarea>
	{/if}

	<p class="small foot">{t('editor.textFooter')}</p>
</section>

<Dialog bind:open={askOpen} title={t('editor.wordImportTitle')} width={480}>
	<p class="muted">{t('editor.wordImportAsk', { file: pending?.file ?? '' })}</p>
	<div class="dialog-actions">
		<Button onclick={() => { askOpen = false; pending = null; }}>{t('common.cancel')}</Button>
		<Button onclick={() => applyImport('replace')}>{t('editor.wordReplace')}</Button>
		<Button variant="primary" onclick={() => applyImport('insert')}>{t('editor.wordInsert')}</Button>
	</div>
</Dialog>

<style>
	.card {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
		overflow: hidden;
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 12px 16px;
		border-bottom: 1px solid var(--border);
	}
	.switch {
		display: inline-flex;
		padding: 2px;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface-alt);
	}
	.switch button {
		height: 26px;
		padding: 0 12px;
		border: 0;
		border-radius: 6px;
		background: transparent;
		color: var(--text-muted);
		font-size: 13px;
		cursor: pointer;
	}
	.switch button.on {
		background: var(--surface);
		color: var(--text);
		font-weight: 600;
		box-shadow: 0 1px 2px rgb(22 24 29 / 0.12);
	}
	.toolbar,
	.link-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
		background: var(--surface-head);
	}
	/* Styled select as in the design: small bordered field with its own caret, not the native control. */
	.select-wrap {
		position: relative;
		display: inline-flex;
	}
	.select-wrap::after {
		content: '▾';
		position: absolute;
		top: 50%;
		right: 8px;
		transform: translateY(-50%);
		color: var(--text-muted);
		font-size: 11px;
		pointer-events: none;
	}
	.toolbar select {
		height: 28px;
		padding: 0 24px 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text-body);
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		appearance: none;
	}
	.toolbar select:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	.sep {
		width: 1px;
		height: 18px;
		margin: 0 4px;
		background: var(--border-strong);
	}
	.tb {
		min-width: 30px;
		height: 28px;
		padding: 0 6px;
		border: 1px solid transparent;
		border-radius: 6px;
		background: transparent;
		color: var(--text-body);
		font-size: 13px;
		cursor: pointer;
	}
	.tb.wide {
		padding: 0 10px;
	}
	.tb:hover:not(:disabled) {
		background: var(--surface-alt);
	}
	.tb[aria-pressed='true'] {
		border-color: var(--primary-line);
		background: var(--primary-soft);
		color: var(--primary);
	}
	.tb:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	.bold {
		font-weight: 700;
	}
	.italic {
		font-style: italic;
	}
	.link-bar label {
		font-size: 13px;
	}
	.link-bar input {
		flex: 1;
		min-width: 200px;
		height: 28px;
		padding: 0 8px;
		border: 1.5px solid var(--border-strong);
		border-radius: 6px;
		font-size: 13px;
	}
	.areawrap {
		position: relative;
		display: flex;
		flex-direction: column;
		flex: 1;
		min-height: 320px;
	}
	.areawrap[hidden] {
		display: none;
	}
	.area {
		flex: 1;
		min-height: 320px;
		overflow: auto;
	}
	.spacer {
		flex: 1;
	}
	.import {
		height: 28px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text-body);
		font-size: 13px;
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
	}
	.import:hover:not(:disabled) {
		background: var(--surface-alt);
	}
	.import:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}
	.file {
		display: none;
	}
	.notice {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 16px;
		border-bottom: 1px solid var(--warn);
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 12px;
		line-height: 18px;
	}
	.notice.error {
		border-bottom-color: var(--danger);
		background: var(--danger-soft);
		color: var(--danger);
	}
	.notice .x {
		flex: none;
		width: 22px;
		height: 22px;
		border: 0;
		border-radius: 4px;
		background: transparent;
		color: inherit;
		font-size: 12px;
		cursor: pointer;
	}
	.notice .x:hover {
		background: rgb(0 0 0 / 0.07);
	}
	.drop {
		position: absolute;
		inset: 8px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 6px;
		border: 2px dashed var(--primary);
		border-radius: 10px;
		background: rgb(234 240 252 / 0.94);
		color: var(--primary);
		pointer-events: none;
	}
	.drop-icon {
		font-size: 28px;
		line-height: 1;
	}
	.drop-title {
		font-size: 16px;
		font-weight: 600;
	}
	.drop-hint {
		color: var(--text-muted);
		font-size: 13px;
	}
	.dialog-actions {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		margin-top: 16px;
	}
	.loading {
		padding: 16px 20px;
	}
	.prose {
		min-height: 320px;
	}
	.prose :global(.ProseMirror) {
		min-height: 320px;
		padding: 16px 20px;
		outline: none;
		font-size: 14px;
		line-height: 22px;
	}
	.prose :global(.ProseMirror:focus-visible) {
		box-shadow: inset 0 0 0 2px var(--primary-line);
	}
	.prose :global(h1) {
		margin: 0 0 12px;
		font-size: 22px;
		font-weight: 700;
	}
	.prose :global(h2) {
		margin: 18px 0 8px;
		font-size: 18px;
		font-weight: 700;
	}
	.prose :global(h3) {
		margin: 14px 0 6px;
		font-size: 15px;
		font-weight: 600;
	}
	.prose :global(p) {
		margin: 0 0 10px;
	}
	.prose :global(ul),
	.prose :global(ol) {
		margin: 0 0 10px;
		padding-left: 24px;
	}
	.prose :global(li > p) {
		margin: 0;
	}
	.prose :global(a) {
		color: var(--primary);
		text-decoration: underline;
	}
	.prose :global(code) {
		padding: 1px 5px;
		border-radius: 4px;
		background: var(--surface-alt);
		font-family: var(--font-mono);
		font-size: 13px;
	}
	.prose :global(pre) {
		margin: 0 0 10px;
		padding: 12px 14px;
		border-radius: var(--radius);
		background: var(--surface-alt);
		overflow-x: auto;
	}
	.prose :global(pre code) {
		padding: 0;
		background: none;
	}
	.prose :global(blockquote) {
		margin: 0 0 10px;
		padding-left: 12px;
		border-left: 3px solid var(--border-strong);
		color: var(--text-muted);
	}
	.prose :global(table) {
		border-collapse: collapse;
		margin: 0 0 10px;
	}
	.prose :global(th),
	.prose :global(td) {
		min-width: 60px;
		padding: 5px 10px;
		border: 1px solid var(--border-strong);
		text-align: left;
		vertical-align: top;
	}
	.prose :global(th) {
		background: var(--surface-alt);
		font-weight: 600;
	}
	.prose :global(td > p),
	.prose :global(th > p) {
		margin: 0;
	}
	.prose :global(.selectedCell) {
		background: var(--primary-soft);
	}
	.md {
		flex: 1;
		min-height: 320px;
		padding: 16px 20px;
		border: 0;
		outline: none;
		resize: vertical;
		font-size: 13px;
		line-height: 20px;
	}
	.md:focus-visible {
		box-shadow: inset 0 0 0 2px var(--primary-line);
	}
	.foot {
		padding: 10px 16px;
		border-top: 1px solid var(--border);
		background: var(--surface-head);
	}
</style>
