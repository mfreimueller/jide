<!--
  Action buttons on the right side of the workspace top bar:
  Ausführen / Stopp (T6), Testen (M3, only with tests), Abgeben (online mode).
-->
<script lang="ts" module>
  /** What the buttons need: the controllers in the main window, a thin proxy in the Code window. */
  export interface RunLike {
    state: "idle" | "starting" | "running";
    start: () => void | Promise<void>;
    stop: () => void;
    /** objectBench: the bench JVM is running (Stopp ends it). */
    benchAlive?: boolean;
  }
  export interface TestsLike {
    state: "idle" | "running";
    start: () => void | Promise<void>;
  }
</script>

<script lang="ts">
  import { t } from "./translate";
  import { MSG_TEST_BLOCKED } from "./test.svelte";

  let {
    run,
    tests,
    handIn,
    canRun = true,
    hasBench = false
  }: {
    /** False without a main file (objectBench exercise): no Ausführen / Stopp. */
    canRun?: boolean;
    /** objectBench exercise: Stopp stays visible without a main file (it ends the object bench). */
    hasBench?: boolean;
    run: RunLike;
    /** Only for exercises that have tests. */
    tests?: TestsLike;
    /** Online mode only. */
    handIn?: { label: string; busy: boolean; onClick: () => void };
  } = $props();
</script>

<div class="toolbar">
  {#if canRun}
  <button class="btn run" disabled={run.state !== "idle" || tests?.state === "running"} onclick={() => void run.start()} data-testid="run">
    {t("ui.toolbar.run")}
  </button>
  {/if}
  {#if canRun || hasBench}
  <button
    class="btn stop"
    disabled={run.state !== "running" && !(run.benchAlive ?? false)}
    onclick={() => run.stop()}
    data-testid="stop"
  >
    {t("ui.toolbar.stop")}
  </button>
  {/if}
  {#if tests}
    <!-- A disabled button gets no mouse events: the wrapper carries the tooltip (dark tooltip as in PanelButton). -->
    <span class="tipwrap" data-tip={run.state !== "idle" ? MSG_TEST_BLOCKED() : undefined} data-testid="test-wrap">
      <button
        class="btn"
        disabled={run.state !== "idle" || tests.state === "running"}
        onclick={() => void tests.start()}
        data-testid="test"
      >
        {t("ui.toolbar.test")}
      </button>
    </span>
  {/if}
  {#if handIn}
    <button class="btn primary" disabled={handIn.busy} onclick={handIn.onClick} data-testid="hand-in">
      {handIn.busy ? t("ui.toolbar.submitting") : handIn.label}
    </button>
  {/if}
</div>

<style>
  .toolbar {
    flex: none; /* the action buttons are never pushed out or squeezed */
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .toolbar .btn {
    flex: none;
    white-space: nowrap;
  }
  .tipwrap {
    position: relative;
    flex: none;
    display: inline-flex;
  }
  .tipwrap button:disabled {
    pointer-events: none; /* the wrapper gets the hover */
  }
  .tipwrap[data-tip]:hover::after {
    content: attr(data-tip);
    position: absolute;
    top: calc(100% + 6px);
    right: 0;
    z-index: 30;
    width: 250px;
    background: var(--bg-dark);
    color: #fff;
    font-size: 12px;
    line-height: 16px;
    padding: 6px 10px;
    border-radius: 6px;
    pointer-events: none;
  }
  .btn.run {
    background: var(--bg-ok);
    border-color: var(--border-ok);
    color: var(--text-ok);
  }
  .btn.primary:disabled {
    color: #fff;
    background: var(--primary-off);
    border-color: var(--primary-off);
  }
  .btn:disabled:not(.primary) {
    color: var(--text-disabled);
    background: var(--bg-subtle);
    border-color: var(--border-strong);
    cursor: default;
  }
</style>
