<!--
  Debug bar above the editor (M23, Figma 46/47 and "M23 Bausteine – Debugger"): Weiter / Schritt über / Schritt hinein /
  Schritt heraus with the status "Angehalten · Zeile N", greyed while the program runs; plus the "Code geändert" note.
  Shown only during a debug run, in the main window and in the detached Code window.
-->
<script lang="ts">
  import type { DebugControl } from "../../../shared-types/debug";
  import type { PanelDebugState } from "../../../shared-types/panel-messages";
  import { t } from "./translate";

  let { state, onControl }: { state: PanelDebugState; onControl: (op: DebugControl) => void } = $props();

  const paused = $derived(state.paused !== null);
  const line = $derived(state.paused?.frames[state.selectedFrame]?.line ?? state.paused?.frames[0]?.line ?? 0);
  const buttons = $derived<{ op: DebugControl; label: string; tip: string }[]>([
    { op: "continue", label: t("ui.debug.continue"), tip: t("ui.debug.continueTip") },
    { op: "stepOver", label: t("ui.debug.stepOver"), tip: t("ui.debug.stepOverTip") },
    { op: "stepInto", label: t("ui.debug.stepInto"), tip: t("ui.debug.stepIntoTip") },
    { op: "stepOut", label: t("ui.debug.stepOut"), tip: t("ui.debug.stepOutTip") }
  ]);
</script>

{#if state.active}
  <div class="debug-bar" class:paused role="toolbar" aria-label={t("ui.debug.barLabel")} data-testid="debug-bar">
    <span class="status" data-testid="debug-status">{paused ? t("ui.debug.pausedStatus", { line }) : t("ui.debug.runningStatus")}</span>
    {#each buttons as b (b.op)}
      <!-- A disabled button gets no mouse events: the wrapper carries the tooltip. -->
      <span class="tipwrap" data-tip={b.tip}>
        <button class="dbtn" class:go={b.op === "continue"} disabled={!paused} onclick={() => onControl(b.op)} data-testid="debug-{b.op}">
          {b.label}
        </button>
      </span>
    {/each}
  </div>
  {#if state.codeChanged}
    <div class="changed" role="status" data-testid="code-changed">{t("ui.debug.codeChanged")}</div>
  {/if}
{/if}

<style>
  .debug-bar {
    flex: none;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 8px 5px 12px;
    background: var(--bg-subtle);
    border-bottom: 1px solid var(--border);
    overflow: hidden;
  }
  .debug-bar.paused {
    background: #fff8e1;
    border-bottom-color: var(--border-warn);
  }
  .status {
    font-size: 12.5px;
    font-weight: 600;
    color: var(--text-muted);
    white-space: pre;
    margin-right: 4px;
  }
  .paused .status {
    color: #8a5a00;
  }
  .tipwrap {
    position: relative;
    flex: none;
    display: inline-flex;
  }
  .tipwrap button:disabled {
    pointer-events: none; /* the wrapper gets the hover */
  }
  .tipwrap:hover::after {
    content: attr(data-tip);
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 30;
    width: 170px;
    background: var(--bg-dark);
    color: #fff;
    font-size: 11.5px;
    font-weight: 400;
    line-height: 15px;
    padding: 5px 8px;
    border-radius: 6px;
    pointer-events: none;
  }
  .dbtn {
    font: inherit;
    font-size: 12.5px;
    font-weight: 500;
    padding: 4px 10px;
    border-radius: 6px;
    border: 1px solid var(--border-strong);
    background: var(--bg-panel);
    color: var(--text);
    cursor: pointer;
    white-space: nowrap;
  }
  .dbtn.go {
    background: var(--bg-ok);
    border-color: var(--border-ok);
    color: var(--text-ok);
  }
  .dbtn:disabled {
    background: var(--bg-subtle);
    border-color: var(--border);
    color: var(--text-disabled);
    cursor: default;
  }
  .changed {
    flex: none;
    padding: 7px 12px;
    font-size: 12px;
    background: #eff4ff;
    border-bottom: 1px solid var(--border);
    color: #334a8c;
  }
  @media (prefers-color-scheme: dark) {
    .debug-bar.paused {
      background: #2a1f08;
    }
    .paused .status {
      color: var(--text-warn);
    }
    .changed {
      background: #1c2642;
      color: #9eb1ff;
    }
  }
</style>
