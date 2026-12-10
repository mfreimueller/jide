<!-- One-line Java input with highlighting (M21 / T103): a plain <input> whose text is transparent, over a highlight.js
     rendering of the same text. Cheap enough for tables with many rows (a Monaco instance per cell would not be). -->
<script lang="ts">
	import { highlightJava } from '#lib/highlight.js';

	interface Props {
		value: string;
		label: string;
		placeholder?: string;
		invalid?: boolean;
		errorId?: string;
		oninput: (value: string) => void;
	}
	let { value, label, placeholder = '', invalid = false, errorId, oninput }: Props = $props();

	let hl: HTMLDivElement | undefined;
	let input: HTMLInputElement | undefined;
	const html = $derived(highlightJava(value));

	// The input scrolls sideways for long calls: the rendering below must follow.
	function sync() {
		if (hl && input) hl.scrollLeft = input.scrollLeft;
	}
</script>

<div class="cell" class:invalid>
	<div class="hl" bind:this={hl} aria-hidden="true">{@html html}</div>
	<input
		bind:this={input}
		type="text"
		class="mono"
		{value}
		{placeholder}
		aria-label={label}
		aria-invalid={invalid ? 'true' : undefined}
		aria-describedby={invalid ? errorId : undefined}
		autocomplete="off"
		spellcheck="false"
		oninput={(e) => {
			oninput(e.currentTarget.value);
			sync();
		}}
		onscroll={sync}
		onkeyup={sync}
		onfocus={sync}
		onclick={sync}
	/>
</div>

<style>
	.cell {
		position: relative;
		height: 36px;
		border: 1.5px solid var(--border-strong);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.cell:focus-within {
		border-color: var(--primary);
	}
	.cell.invalid {
		border-color: var(--danger);
	}
	.hl,
	input {
		position: absolute;
		inset: 0;
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 0 10px;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 13px;
		font-variant-ligatures: none;
		line-height: 33px;
		letter-spacing: 0;
		white-space: pre;
	}
	.hl {
		overflow: hidden;
		color: var(--text);
		pointer-events: none;
	}
	input {
		border: 0;
		background: transparent;
		color: transparent;
		caret-color: var(--text);
		outline: none;
	}
	input::placeholder {
		color: var(--text-faint);
	}
	.hl :global(.hljs-keyword),
	.hl :global(.hljs-literal) {
		color: #8e4ec6;
	}
	.hl :global(.hljs-type),
	.hl :global(.hljs-built_in),
	.hl :global(.hljs-title.class_) {
		color: #0d74ce;
	}
	.hl :global(.hljs-string) {
		color: var(--success);
	}
	.hl :global(.hljs-number) {
		color: var(--warn);
	}
	.hl :global(.hljs-comment) {
		color: var(--text-faint);
		font-style: italic;
	}
</style>
