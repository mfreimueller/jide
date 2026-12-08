<!-- Popup after a call returned an object that is not on the bench (Figma 40 / 40d, lower right). -->
<script lang="ts">
  import { t } from "./translate";
  import BenchKeep from "./BenchKeep.svelte";
  import type { ReturnedObject } from "./bench.svelte";

  let {
    returned,
    taken,
    onInspect,
    onKeep,
    onClose
  }: {
    returned: ReturnedObject;
    taken: string[];
    onInspect: () => void;
    onKeep: (name: string) => Promise<string | undefined>;
    onClose: () => void;
  } = $props();

  let naming = $state(false);
  let root = $state<HTMLDivElement>();

  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") onClose();
  }
  function onDown(e: PointerEvent): void {
    if (root && !root.contains(e.target as Node)) onClose();
  }
</script>

<svelte:window onkeydown={onKey} onpointerdown={onDown} />

<div class="popup" bind:this={root} role="dialog" aria-label={t("ui.result.label")} data-testid="bench-result">
  <div class="call" data-testid="bench-result-call">{returned.call}</div>
  <div class="line">
    {t("ui.result.returned")}
    <span class="pill" data-testid="bench-result-class">{returned.className}</span>
  </div>
  {#if naming}
    <BenchKeep className={returned.className} {taken} {onKeep} onCancel={() => (naming = false)} />
  {:else}
    <div class="actions">
      <button class="btn" onclick={onInspect} data-testid="bench-result-inspect">{t("ui.result.inspect")}</button>
      <button class="btn primary" onclick={() => (naming = true)} data-testid="bench-result-keep">{t("ui.inspector.keep")}</button>
    </div>
  {/if}
</div>

<style>
  .popup {
    position: absolute;
    z-index: 35;
    right: 24px;
    bottom: 8px;
    width: 400px;
    box-sizing: border-box;
    padding: 16px 16px 14px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 10px;
    box-shadow: 0 8px 24px rgba(28, 32, 36, 0.16);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .call {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .line {
    font-size: 13px;
    color: var(--text);
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }
  .pill {
    padding: 1px 10px;
    border-radius: 999px;
    background: var(--obj-bg);
    border: 1px solid var(--obj-border);
    color: var(--obj-name);
    font-size: 12px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
