<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		crumb?: string;
		crumbHref?: string;
		/** Breadcrumb trail ("Abgaben › Aufgabe › Name"); parts with `href` are links. Replaces `crumb`. */
		crumbs?: { label: string; href?: string }[];
		badge?: Snippet;
		actions?: Snippet;
		/** Shown under the title. */
		sub?: Snippet;
	}
	let { title, crumb, crumbHref, crumbs, badge, actions, sub }: Props = $props();
</script>

<header>
	<div class="titles">
		{#if crumbs}
			<nav class="trail" aria-label={crumbs.map((c) => c.label).join(' › ')}>
				{#each crumbs as c, i (i)}
					{#if i > 0}<span class="sep" aria-hidden="true">›</span>{/if}
					{#if c.href}<a class="crumb link" href={c.href}>{c.label}</a>{:else}<span class="crumb">{c.label}</span>{/if}
				{/each}
			</nav>
		{:else if crumb}
			{#if crumbHref}<a class="crumb" href={crumbHref}>{crumb}</a>{:else}<span class="crumb">{crumb}</span>{/if}
		{/if}
		<div class="title-row">
			<h1>{title}</h1>
			{#if badge}<span class="badge">{@render badge()}</span>{/if}
		</div>
		{#if sub}<div class="sub">{@render sub()}</div>{/if}
	</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
</header>

<style>
	header {
		display: flex;
		align-items: flex-start;
		gap: 14px;
		padding: 26px 36px 18px;
	}
	/* Takes the free width (a long meta line wraps here) so the buttons stay top right. */
	.titles {
		display: flex;
		flex: 1;
		min-width: 0;
		flex-direction: column;
	}
	.title-row {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		column-gap: 12px;
	}
	.trail {
		display: flex;
		align-items: baseline;
		gap: 6px;
		margin-bottom: 4px;
	}
	.sep {
		font-size: 13px;
		color: var(--text-faint);
	}
	.crumb {
		margin-bottom: 4px;
		font-size: 13px;
		color: var(--text-faint);
		text-decoration: none;
	}
	.trail .crumb {
		margin-bottom: 0;
	}
	.crumb.link {
		color: var(--primary);
		text-decoration: underline;
	}
	a.crumb:hover {
		color: var(--primary);
	}
	h1 {
		font-size: 24px;
		font-weight: 700;
	}
	.sub {
		margin-top: 2px;
		font-size: 13px;
		color: var(--text-faint);
	}
	.actions {
		display: flex;
		flex-shrink: 0;
		/* level with the title row, below the breadcrumb */
		margin-top: 18px;
		gap: 10px;
		align-items: center;
	}
</style>
