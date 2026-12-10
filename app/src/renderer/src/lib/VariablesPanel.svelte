<!-- The "Variablen" tab of the right panel while a program runs under the debugger (M23, T115; Figma 46/47/46d/47d, Bausteine 127:180). -->
<script lang="ts">
  import { untrack } from "svelte";
  import type { PanelDebugState } from "../../../shared-types/panel-messages";
  import { t } from "./translate";
  import { isExpandable, valueView } from "./vars-state";
  import { VarsModel, type VarNode } from "./vars.svelte";

  let { debug, onselect }: { debug: Pick<PanelDebugState, "active" | "paused" | "selectedFrame">; onselect: (index: number) => void } = $props();

  const model = new VarsModel();
  // Depend on numbers only: a detached window gets a new `debug` object with every state message.
  const seq = $derived(debug.paused?.seq ?? 0);
  const selected = $derived(debug.selectedFrame);
  const active = $derived(debug.active);

  $effect(() => {
    const s = seq;
    const i = selected;
    untrack(() => {
      const frames = debug.paused?.frames;
      if (s > 0 && frames) void model.load(s, frames, i);
      else model.reset();
    });
  });
  $effect(() => {
    if (!active) untrack(() => model.clearHistory());
  });

  const frames = $derived(debug.paused?.frames ?? []);
  const frame = $derived(frames[selected] ?? frames[0]);
</script>

{#snippet rows(nodes: readonly VarNode[])}
  {#each nodes as n (n.path)}
    {@const view = valueView(n.v)}
    {@const open = isExpandable(n.v)}
    {#snippet cells()}
      <span class="name">{#if open && n.expanded}<span class="chev" aria-hidden="true">⌄</span>{/if}{n.v.name}</span>
      <span class="type">{n.v.type}</span>
      <span class="fill"></span>
      <span class="value {view.kind}" title={view.cutFrom !== undefined ? t("ui.vars.stringLength", { n: view.cutFrom }) : undefined}>
        {#if view.kind === "object" || view.kind === "array"}
          {view.kind === "object" ? t("ui.vars.object") : t("ui.vars.array")}{#if open && !n.expanded}<span class="chev-r" aria-hidden="true">›</span>{/if}
        {:else}
          {view.text}{#if view.cutFrom !== undefined}<span class="cut">{t("ui.vars.cut", { n: view.cutFrom })}</span>{/if}
        {/if}
      </span>
    {/snippet}
    {#if open}
      <button
        class="row open"
        class:changed={n.changed}
        style:padding-left="{10 + n.depth * 16}px"
        aria-expanded={n.expanded}
        onclick={() => void model.toggle(n)}
        data-testid="vars-row"
        data-name={n.v.name}
        data-path={n.path}
        data-changed={n.changed}
      >
        {@render cells()}
      </button>
    {:else}
      <div class="row" class:changed={n.changed} style:padding-left="{10 + n.depth * 16}px" data-testid="vars-row" data-name={n.v.name} data-path={n.path} data-changed={n.changed}>
        {@render cells()}
      </div>
    {/if}
    {#if n.expanded}
      {@render rows(n.children)}
      {#if n.more > 0}
        <button class="row more" style:padding-left="{10 + (n.depth + 1) * 16}px" onclick={() => void model.loadMore(n)} data-testid="vars-more">
          {t("ui.vars.more", { n: n.more })}
        </button>
      {/if}
    {/if}
  {/each}
{/snippet}

<div class="vars" data-testid="vars">
  {#if !debug.paused || !frame}
    <p class="hint" data-testid="vars-running">{t("ui.vars.running")}</p>
  {:else}
    <h3 class="sec">{t("ui.vars.calls")}</h3>
    <div class="calls" data-testid="vars-frames">
      {#each frames as f (f.index)}
        <button class="call" class:sel={f.index === selected} aria-current={f.index === selected} onclick={() => onselect(f.index)} data-testid="vars-frame">
          <span class="method">{f.display}</span>
          <span class="fill"></span>
          <span class="loc">{t("ui.vars.at", { file: f.file, line: f.line })}</span>
        </button>
      {/each}
    </div>
    <div class="gap"></div>
    <h3 class="sec" data-testid="vars-heading">{t("ui.vars.varsIn")} <span class="mname">{frame.display}</span></h3>
    {#if model.status === "error"}
      <p class="hint" data-testid="vars-unavailable">{t("ui.vars.unavailable")}</p>
    {:else if model.status === "ready" && model.roots.length === 0 && model.notYet.length === 0}
      <p class="hint" data-testid="vars-none">{t("ui.vars.none")}</p>
    {:else if model.roots.length > 0}
      <div class="table" data-testid="vars-table">
        {@render rows(model.roots)}
      </div>
    {/if}
    {#each model.notYet as ny (ny.name)}
      <p class="hint" data-testid="vars-notyet">
        {ny.line !== null ? t("ui.vars.notYet", { name: ny.name, line: ny.line }) : t("ui.vars.notYetNoLine", { name: ny.name })}
      </p>
    {/each}
    {#if model.anyChanged}
      <p class="hint" data-testid="vars-legend">{t("ui.vars.legend")}</p>
    {/if}
  {/if}
</div>

<style>
  .vars {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px;
    font-size: 12px;
    line-height: normal;
    color: var(--text-faint);
  }
  .vars > :global(*) {
    flex-shrink: 0;
  }
  .sec {
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-faint);
    text-transform: uppercase;
  }
  .mname {
    text-transform: none;
  }
  .gap {
    height: 10px;
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--text-faint);
  }
  .calls {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .call {
    font: inherit;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-radius: 6px;
    background: none;
    text-align: left;
    cursor: pointer;
    color: var(--text);
    overflow: hidden;
  }
  .call:hover {
    background: var(--bg-subtle);
  }
  .call.sel {
    background: var(--bg-selected);
  }
  .method {
    font-family: var(--jide-code-font);
    font-size: 12.5px;
    white-space: nowrap;
  }
  .call.sel .method {
    color: var(--text-call);
  }
  .loc {
    font-size: 12px;
    color: var(--text-faint);
    white-space: nowrap;
  }
  .fill {
    flex: 1;
    min-width: 8px;
  }
  .table {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-panel);
    overflow: hidden;
  }
  .row {
    font: inherit;
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border: none;
    border-bottom: 1px solid var(--border-row);
    background: none;
    text-align: left;
    color: var(--text);
    overflow: hidden;
  }
  .row:last-child {
    border-bottom: none;
  }
  .row.open {
    cursor: pointer;
  }
  .row.open:hover {
    background: var(--bg-subtle);
  }
  .row.changed {
    background: var(--bg-changed);
  }
  .name,
  .value {
    font-family: var(--jide-code-font);
    font-size: 12.5px;
    white-space: nowrap;
  }
  .name {
    color: var(--text);
  }
  .chev {
    display: inline-block;
    width: 12px;
    margin-right: 2px;
  }
  .chev-r {
    margin-left: 6px;
  }
  .type {
    font-size: 11.5px;
    color: var(--text-faint);
    white-space: nowrap;
  }
  .value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .value.primitive {
    color: var(--val-num);
  }
  .value.string {
    color: var(--val-str);
  }
  .value.null {
    color: var(--text-muted);
  }
  .value.object,
  .value.array {
    color: var(--text);
  }
  .cut {
    color: var(--text-faint);
    margin-left: 4px;
    font-family: inherit;
  }
  .row.more {
    cursor: pointer;
    font-size: 12px;
    color: var(--text-link);
  }
  .row.more:hover {
    text-decoration: underline;
    background: none;
  }
</style>
