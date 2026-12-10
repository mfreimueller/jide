<!-- Monaco for one Java file at a time (M21 / T102). One editor, one text model per file (and one read-only model for the
     generated starter), so undo survives switching files. Monaco is loaded on first use (dynamic import).
     The text lives in the parent (`text`); every edit goes out through `onchange`, the parent writes it into the document. -->
<script lang="ts">
	import { markerLineRanges, splitMarkers, wrapAsSolution, type MarkerError } from '@jide/shared/exercise-source';
	import { minimalEdit } from '#lib/files_model.js';
	import { onMount, untrack } from 'svelte';
	import type * as Monaco from 'monaco-editor/editor/editor.api';

	interface Props {
		/** File shown (key of its model). */
		path: string;
		/** Paths of all Java files: models of files that are gone are disposed. */
		paths: string[];
		/** Text of the file WITH markers. */
		text: string;
		/** `solution`: the editable text with markers and decorations. `starter`: what students get, read-only. */
		view: 'solution' | 'starter';
		/** Marker errors of this file (1-based lines), shown as squiggles. */
		errors: { line: number; message: string }[];
		pillSolution: string;
		pillStarter: string;
		readOnlyLabel: string;
		label: string;
		failedLabel: string;
		onchange: (path: string, text: string) => void;
	}
	let { path, paths, text, view, errors, pillSolution, pillStarter, readOnlyLabel, label, failedLabel, onchange }: Props = $props();

	let host: HTMLDivElement;
	let ready = $state(false);
	let failed = $state(false);
	let monaco: typeof Monaco;
	let editor: Monaco.editor.IStandaloneCodeEditor | undefined;
	let decorations: Monaco.editor.IEditorDecorationsCollection | undefined;
	const models = new Map<string, Monaco.editor.ITextModel>();

	const uri = (kind: 's' | 'v', p: string) => monaco.Uri.parse(`inmemory://jide/${kind}/${encodeURIComponent(p)}`);

	/** The model of `kind` for `p`; a solution model is created from the current text and reports edits. */
	function modelFor(kind: 's' | 'v', p: string, initial: string): Monaco.editor.ITextModel {
		const key = kind + ':' + p;
		let m = models.get(key);
		if (!m) {
			m = monaco.editor.createModel(initial, 'java', uri(kind, p));
			m.updateOptions({ tabSize: 4, insertSpaces: true });
			if (kind === 's') {
				const model = m;
				m.onDidChangeContent(() => onchange(p, model.getValue()));
			}
			models.set(key, m);
		}
		return m;
	}

	onMount(() => {
		let disposed = false;
		(async () => {
			try {
				const setup = await import('#lib/monaco_setup.js');
				await setup.codeFontReady;
				if (disposed) return;
				monaco = setup.monaco;
				editor = monaco.editor.create(host, {
					model: null,
					theme: 'jide-teacher',
					language: 'java',
					fontFamily: setup.CODE_FONT_FAMILY,
					fontSize: 13,
					lineHeight: 21,
					minimap: { enabled: false },
					scrollBeyondLastLine: false,
					automaticLayout: true,
					lineNumbers: 'on',
					lineDecorationsWidth: 10,
					glyphMargin: false,
					folding: false,
					renderLineHighlight: 'none',
					occurrencesHighlight: 'off',
					selectionHighlight: false,
					quickSuggestions: false,
					wordBasedSuggestions: 'off',
					suggestOnTriggerCharacters: false,
					contextmenu: false,
					bracketPairColorization: { enabled: false },
					padding: { top: 8, bottom: 8 },
					ariaLabel: label,
					domReadOnly: false,
					readOnlyMessage: { value: readOnlyLabel },
					scrollbar: { alwaysConsumeMouseWheel: false }
				});
				decorations = editor.createDecorationsCollection();
				ready = true;
			} catch {
				failed = true;
			}
		})();
		return () => {
			disposed = true;
			decorations?.clear();
			editor?.dispose();
			for (const m of models.values()) m.dispose();
			models.clear();
		};
	});

	// Show the model of the current file and view.
	$effect(() => {
		if (!ready || !editor) return;
		const p = path;
		const v = view;
		const model = untrack(() => (v === 'solution' ? modelFor('s', p, text) : modelFor('v', p, splitMarkers(text).starter)));
		editor.setModel(model);
		editor.updateOptions({ readOnly: v === 'starter' });
	});

	// Dispose the models of deleted or renamed files (after the editor has switched away from them).
	$effect(() => {
		if (!ready) return;
		const live = new Set(paths);
		for (const [key, m] of [...models]) {
			if (!live.has(key.slice(2))) {
				m.dispose();
				models.delete(key);
			}
		}
	});

	// The document is the truth: a change that did not come from the editor (not expected today) replaces the model text.
	$effect(() => {
		if (!ready) return;
		const t = text;
		const p = path;
		const m = models.get('s:' + p);
		if (m && m.getValue() !== t) {
			const e = minimalEdit(m.getValue(), t);
			m.applyEdits([{ range: monaco.Range.fromPositions(m.getPositionAt(e.start), m.getPositionAt(e.end)), text: e.text }]);
		}
	});

	// The starter model follows the text.
	$effect(() => {
		if (!ready) return;
		const starter = splitMarkers(text).starter;
		const m = models.get('v:' + path);
		if (m && m.getValue() !== starter) m.setValue(starter);
	});

	// Marker decorations (solution view only).
	$effect(() => {
		if (!ready || !decorations) return;
		const v = view;
		const t = text;
		// Re-run when the editor shows another model.
		void path;
		if (v !== 'solution') {
			decorations.set([]);
			return;
		}
		const classes = { marker: 'marker', solution: 'solution', starter: 'starter' } as const;
		decorations.set(
			markerLineRanges(t).flatMap((r) => [
				{
					range: new monaco.Range(r.startLine, 1, r.endLine, 1),
					options: {
						isWholeLine: true,
						className: `jide-line jide-line-${classes[r.kind]}`,
						linesDecorationsClassName: `jide-bar jide-bar-${classes[r.kind]}`
					}
				},
				// The pill sits on the first line of the block only.
				...(r.kind !== 'marker'
					? [{ range: new monaco.Range(r.startLine, 1, r.startLine, 1), options: { isWholeLine: true, className: `jide-pill-${r.kind}` } }]
					: [])
			])
		);
	});

	// Marker errors as squiggles.
	$effect(() => {
		if (!ready) return;
		const errs = errors;
		const m = models.get('s:' + path);
		if (!m) return;
		monaco.editor.setModelMarkers(
			m,
			'jide-markers',
			errs
				.filter((e) => e.line >= 1 && e.line <= m.getLineCount())
				.map((e) => ({
					severity: monaco.MarkerSeverity.Error,
					message: e.message,
					startLineNumber: e.line,
					startColumn: 1,
					endLineNumber: e.line,
					endColumn: m.getLineMaxColumn(e.line)
				}))
		);
	});

	/**
	 * "Als Lösung markieren": wraps the selected whole lines (the cursor line without a selection) as one undoable edit.
	 * Returns the problem if the selection cannot be wrapped (overlaps a block).
	 */
	export function wrapSelection(): MarkerError | null {
		if (!ready || !editor || view !== 'solution') return null;
		const model = models.get('s:' + path);
		const sel = editor.getSelection();
		if (!model || !sel) return null;
		const start = sel.startLineNumber;
		// A selection that ends at column 1 of a line (triple click, shift+down) does not include that line.
		const end = !sel.isEmpty() && sel.endColumn === 1 && sel.endLineNumber > start ? sel.endLineNumber - 1 : sel.endLineNumber;
		const before = model.getValue();
		const res = wrapAsSolution(before, start, end);
		if (!res.ok) return res.error;
		const e = minimalEdit(before, res.text);
		editor.pushUndoStop();
		editor.executeEdits('jide-wrap-solution', [{ range: monaco.Range.fromPositions(model.getPositionAt(e.start), model.getPositionAt(e.end)), text: e.text }]);
		editor.pushUndoStop();
		// Select the "// TODO" line so the teacher can type the replacement right away.
		const todo = res.todoLine;
		const first = model.getLineContent(todo).search(/\S/);
		editor.setSelection(new monaco.Selection(todo, model.getLineMaxColumn(todo), todo, Math.max(first, 0) + 1));
		editor.revealLineInCenterIfOutsideViewport(todo);
		editor.focus();
		return null;
	}
</script>

<div class="wrap" style:--pill-solution={JSON.stringify(pillSolution)} style:--pill-starter={JSON.stringify(pillStarter)}>
	<div class="host" bind:this={host} data-view={view}></div>
	{#if !ready && !failed}<div class="state muted">…</div>{/if}
	{#if failed}<div class="state" role="alert">{failedLabel}</div>{/if}
</div>

<style>
	.wrap {
		position: relative;
		flex: 1;
		min-height: 360px;
		border-top: 1px solid var(--border);
		border-bottom: 1px solid var(--border);
	}
	.host {
		position: absolute;
		inset: 0;
	}
	.state {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
	}
	/* Monaco renders outside Svelte's scope: the decoration classes are global. */
	:global(.jide-line-marker) {
		background: #f1f3f5;
	}
	:global(.jide-line-solution) {
		background: var(--success-soft);
	}
	:global(.jide-line-starter) {
		background: var(--warn-soft);
	}
	:global(.jide-bar) {
		border-left: 3px solid transparent;
		margin-left: 2px;
		box-sizing: border-box;
	}
	:global(.jide-bar-marker) {
		border-left-color: #b0b4ba;
	}
	:global(.jide-bar-solution) {
		border-left-color: var(--success-dot);
	}
	:global(.jide-bar-starter) {
		border-left-color: #e5a50a;
	}
	:global(.jide-pill-solution::after),
	:global(.jide-pill-starter::after) {
		position: absolute;
		top: 50%;
		right: 16px;
		transform: translateY(-50%);
		padding: 0 8px;
		border-radius: 999px;
		font: 600 11px/17px var(--font-sans);
		letter-spacing: 0;
	}
	:global(.jide-pill-solution::after) {
		content: var(--pill-solution);
		background: #fff;
		border: 1px solid var(--success-line);
		color: var(--success);
	}
	:global(.jide-pill-starter::after) {
		content: var(--pill-starter);
		background: #fff;
		border: 1px solid #f2d27a;
		color: var(--warn);
	}
</style>
