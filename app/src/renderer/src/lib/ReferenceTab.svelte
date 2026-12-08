<!-- Tab of a file of another exercise: "<Datei> · <Aufgabe> ×" (Figma: Schüler-App 45 / 45d). -->
<script lang="ts">
  import { t } from "./translate";
  import type { PanelReference } from "../../../shared-types/panel-messages";

  let {
    reference,
    active,
    onopen,
    onclose
  }: { reference: PanelReference; active: boolean; onopen: () => void; onclose: () => void } = $props();
</script>

<span class="tab" class:active data-testid="reference-tab">
  <button class="open" onclick={onopen}>{reference.path}<span class="from">{" · "}{reference.exerciseTitle}</span></button>
  <button class="x" aria-label={t("ui.reference.closeTab", { path: reference.path })} onclick={onclose} data-testid="reference-tab-close">×</button>
</span>

<style>
  .tab {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0 6px 0 0;
    border-radius: 6px 6px 0 0;
    color: var(--text-muted);
  }
  .tab.active {
    background: var(--bg-panel);
    color: var(--text);
  }
  button {
    font: inherit;
    border: none;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .open {
    font-size: 13px;
    padding: 8px 4px 8px 14px;
    white-space: nowrap;
  }
  .tab.active .open {
    font-weight: 500;
  }
  .from {
    font-size: 12px;
    font-weight: 400;
    color: var(--text-faint);
  }
  .x {
    width: 18px;
    height: 18px;
    border-radius: 4px;
    font-size: 15px;
    line-height: 1;
    color: var(--text-faint);
  }
  .x:hover {
    background: var(--bg-err);
    color: var(--text-err);
  }
</style>
