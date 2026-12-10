<!-- Monaco for a short Java snippet that grows with its content (M21 / T103: the body of "Eigener Prüfcode").
     Loaded on first use like CodeEditor. The text lives in the parent (`value`); edits go out through `oninput`. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import type * as Monaco from 'monaco-editor/editor/editor.api';

	interface Props {
		value: string;
		label: string;
		failedLabel: string;
		invalid?: boolean;
		oninput: (value: string) => void;
	}
	let { value, label, failedLabel, invalid = false, oninput }: Props = $props();

	const LINE = 21;
	const MIN_LINES = 5;
	const MAX_LINES = 22;

	let host: HTMLDivElement;
	let ready = $state(false);
	let failed = $state(false);
	let height = $state(MIN_LINES * LINE + 16);
	let editor: Monaco.editor.IStandaloneCodeEditor | undefined;
	let model: Monaco.editor.ITextModel | undefined;

	onMount(() => {
		let disposed = false;
		(async () => {
			try {
				const setup = await import('#lib/monaco_setup.js');
				await setup.codeFontReady;
				if (disposed) return;
				const { monaco } = setup;
				model = monaco.editor.createModel(value, 'java');
				model.updateOptions({ tabSize: 4, insertSpaces: true });
				model.onDidChangeContent(() => oninput(model!.getValue()));
				editor = monaco.editor.create(host, {
					model,
					theme: 'jide-teacher',
					language: 'java',
					fontFamily: setup.CODE_FONT_FAMILY,
					fontSize: 13,
					lineHeight: LINE,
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
					scrollbar: { alwaysConsumeMouseWheel: false, vertical: 'auto', horizontal: 'auto' }
				});
				const fit = () => {
					const h = editor!.getContentHeight();
					// +3: the border of the wrapper takes space from the editor.
					height = Math.min(Math.max(h, MIN_LINES * LINE + 16), MAX_LINES * LINE + 16) + 3;
				};
				editor.onDidContentSizeChange(fit);
				fit();
				ready = true;
			} catch {
				failed = true;
			}
		})();
		return () => {
			disposed = true;
			editor?.dispose();
			model?.dispose();
		};
	});

	// The document is the truth: a change that did not come from the editor replaces the text.
	$effect(() => {
		const v = value;
		if (ready && model && model.getValue() !== v) model.setValue(v);
	});

	/** Puts the cursor into the editor. */
	export function focus(): void {
		editor?.focus();
	}
</script>

<div class="wrap" class:invalid style:height="{height}px">
	<div class="host" bind:this={host}></div>
	{#if !ready && !failed}<div class="state muted">…</div>{/if}
	{#if failed}<div class="state" role="alert">{failedLabel}</div>{/if}
</div>

<style>
	.wrap {
		position: relative;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.wrap.invalid {
		border-color: var(--danger);
	}
	.wrap:focus-within {
		border-color: var(--primary);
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
</style>
