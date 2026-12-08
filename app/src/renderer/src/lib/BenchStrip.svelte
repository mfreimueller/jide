<!-- Strip "OBJEKTE" with the object chips and their context menu (Figma 37 / 38). -->
<script lang="ts">
  import { t } from "./translate";
  import { onMount } from "svelte";
  import type { BenchObject } from "../../../shared-types/bench";
  import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
  import { objectMenu } from "./bench-menu";

  let {
    objects,
    classes,
    selected,
    disabledReason,
    onMethod,
    onInspect,
    onRemove,
    onMenuOpen
  }: {
    objects: BenchObject[];
    classes: readonly OutlineClass[];
    /** Chip with the accent border (inspected object). */
    selected?: string;
    /** Bench actions are not possible now: the entries are disabled with this tooltip. */
    disabledReason?: string;
    onMethod: (o: BenchObject, m: OutlineMember) => void;
    onInspect: (o: BenchObject) => void;
    onRemove: (o: BenchObject) => void;
    /** The name of the object whose menu is open, undefined when it closes (the chip stays selected meanwhile). */
    onMenuOpen: (name: string | undefined) => void;
  } = $props();

  let menu = $state.raw<{ obj: BenchObject; x: number; y: number } | undefined>();
  let sub = $state<string | undefined>();
  let flip = $state(false);
  let menuEl = $state<HTMLDivElement>();
  const model = $derived(menu ? objectMenu(menu.obj.className, classes) : undefined);

  function open(e: MouseEvent, obj: BenchObject): void {
    e.preventDefault();
    menu = { obj, x: e.clientX, y: e.clientY };
    sub = undefined;
    onMenuOpen(obj.name);
  }
  function openFromKey(e: KeyboardEvent, obj: BenchObject): void {
    const r = (e.currentTarget as Element).getBoundingClientRect();
    menu = { obj, x: r.left, y: r.top };
    sub = undefined;
    onMenuOpen(obj.name);
  }
  function close(): void {
    if (!menu) return;
    menu = undefined;
    onMenuOpen(undefined);
  }

  // Keep the menu inside the window; the submenu opens to the left when it would not fit on the right.
  $effect(() => {
    if (!menu || !menuEl) return;
    const r = menuEl.getBoundingClientRect();
    const x = Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4));
    const y = Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4));
    menuEl.style.left = `${x}px`;
    menuEl.style.top = `${y}px`;
    flip = x + r.width + 440 > window.innerWidth;
  });

  onMount(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", close);
    };
  });

  /** Runs `action` for the object of the open menu; reads it before the menu closes. */
  function act(action: (o: BenchObject) => void): void {
    const obj = menu?.obj;
    close();
    if (obj) action(obj);
  }
</script>

<div class="strip" data-testid="bench-strip">
  <div class="head">
    <span class="title">{t("ui.benchStrip.title")}</span>
    <span class="hint">{t("ui.benchStrip.hint")}</span>
  </div>
  <div class="chips">
    {#each objects as o (o.name)}
      <button
        class="chip"
        class:selected={selected === o.name}
        oncontextmenu={(e) => open(e, o)}
        ondblclick={() => !disabledReason && onInspect(o)}
        onkeydown={(e) => (e.key === "Enter" || e.key === "ContextMenu" ? (e.preventDefault(), openFromKey(e, o)) : undefined)}
        data-testid="bench-chip"
        data-name={o.name}
        data-class={o.className}
      >
        <span class="name">{o.name}</span>
        <span class="cls">: {o.className}</span>
      </button>
    {/each}
  </div>
</div>

{#if menu && model}
  {@const o = menu.obj}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="backdrop" onpointerdown={close} oncontextmenu={(e) => (e.preventDefault(), close())}></div>
  <div class="menu" bind:this={menuEl} style:left="{menu.x}px" style:top="{menu.y}px" role="menu" data-testid="bench-object-menu">
    {#if model.own.length > 0}
      <div class="section" role="presentation">{t("ui.benchStrip.methodsOf", { name: o.className })}</div>
      {#each model.own as e (e.label)}
        <button class="item mono" role="menuitem" disabled={!!disabledReason} title={disabledReason} onclick={() => act((x) => onMethod(x, e.member))} onmouseenter={() => (sub = undefined)} data-testid="bench-object-method">{e.label}</button>
      {/each}
    {/if}
    {#each model.inherited as g (g.from)}
      <div class="subrow" role="presentation">
        <button
          class="item parent"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={sub === g.from}
          onclick={() => (sub = sub === g.from ? undefined : g.from)}
          onmouseenter={() => (sub = g.from)}
          onkeydown={(e) => (e.key === "ArrowRight" ? ((sub = g.from), e.preventDefault()) : e.key === "ArrowLeft" ? ((sub = undefined), e.preventDefault()) : undefined)}
          data-testid="bench-object-inherited"
          data-from={g.from}
        >
          <span>{t("ui.benchStrip.inheritedFrom", { name: g.from })}</span><span class="arrow">›</span>
        </button>
        {#if sub === g.from}
          <div class="menu flyout" class:flip role="menu" data-testid="bench-object-submenu">
            {#each g.entries as e (e.label)}
              <button class="item mono" role="menuitem" disabled={!!disabledReason} title={disabledReason} onclick={() => act((x) => onMethod(x, e.member))} data-testid="bench-object-method">{e.label}</button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
    <div class="sep" role="separator"></div>
    <button class="item" role="menuitem" disabled={!!disabledReason} title={disabledReason} onmouseenter={() => (sub = undefined)} onclick={() => act(onInspect)} data-testid="bench-object-inspect">{t("ui.benchStrip.inspect")}</button>
    <button class="item" role="menuitem" disabled={!!disabledReason} title={disabledReason} onmouseenter={() => (sub = undefined)} onclick={() => act(onRemove)} data-testid="bench-object-remove">{t("ui.benchStrip.remove")}</button>
  </div>
{/if}

<style>
  .strip {
    flex: none;
    max-height: 190px;
    overflow-y: auto;
    box-sizing: border-box;
    padding: 12px 16px 14px;
    background: var(--bg-panel);
    border-top: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .head {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: 11px;
  }
  .title {
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-muted);
  }
  .hint {
    color: var(--text-faint);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
  }
  .chip {
    font: inherit;
    width: 112px;
    height: 58px;
    box-sizing: border-box;
    border-radius: 12px;
    background: var(--obj-bg);
    border: 1px solid var(--obj-border);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
    padding: 0 6px;
  }
  .chip.selected,
  .chip:focus-visible {
    border: 2px solid var(--primary);
    outline: none;
  }
  .name {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 600;
    color: var(--obj-name);
  }
  .cls {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--obj-class);
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .menu {
    position: fixed;
    z-index: 41;
    min-width: 220px;
    max-width: 520px;
    padding: 6px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(28, 32, 36, 0.16);
    display: flex;
    flex-direction: column;
  }
  .section {
    padding: 6px 10px 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-faint);
  }
  .item {
    font: inherit;
    font-size: 13px;
    text-align: left;
    border: none;
    background: none;
    color: var(--text);
    padding: 6px 10px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
  }
  .item.mono {
    font-family: var(--jide-code-font);
    font-size: 12px;
  }
  .item:hover:not(:disabled),
  .item:focus-visible {
    background: var(--bg-selected);
    color: var(--text-link);
    outline: none;
  }
  .item:disabled {
    color: var(--text-disabled);
    cursor: default;
  }
  .sep {
    height: 1px;
    margin: 6px 4px;
    background: var(--border);
  }
  .subrow {
    position: relative;
    display: flex;
    flex-direction: column;
  }
  .parent {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .arrow {
    color: var(--text-faint);
  }
  .flyout {
    position: absolute;
    top: -7px;
    left: calc(100% + 2px);
  }
  .flyout.flip {
    left: auto;
    right: calc(100% + 2px);
  }
</style>
