<script lang="ts">
  import { t } from "./translate";
  import { MSG_NOTE_CONTAINS, visibleBreaks } from "./diff-view";

  // M16: failed `match: contains` test: expected text next to the whole output, no per-line comparison.
  let { expected, actual }: { expected: string; actual: string } = $props();
</script>

<div class="contains" data-testid="test-contains">
  <div class="head">{t("ui.tests.labelExpectedContains")}</div>
  <div class="head">{t("ui.tests.labelOutput")}</div>
  <div class="cell" data-testid="contains-expected">{#each visibleBreaks(expected) as s}<span class={s.kind}>{s.text}</span>{/each}</div>
  <div class="cell" data-testid="contains-actual">{#each visibleBreaks(actual) as s}<span class={s.kind}>{s.text}</span>{/each}</div>
  <div class="note" data-testid="test-note">{MSG_NOTE_CONTAINS()}</div>
</div>

<style>
  .contains {
    display: grid;
    grid-template-columns: 1fr 1fr;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-panel);
    overflow: hidden;
  }
  .head {
    background: var(--bg-app);
    color: var(--text-faint);
    font-family: Inter, system-ui, sans-serif;
    font-weight: 600;
    font-size: 11px;
    padding: 4px 10px;
  }
  .cell {
    font-family: var(--jide-code-font);
    font-size: 12.5px;
    line-height: 16px;
    padding: 3px 10px;
    color: var(--text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    min-width: 0;
  }
  .ws {
    color: var(--text-faint);
  }
  .note {
    grid-column: 1 / -1;
    background: var(--bg-app);
    color: var(--text-faint);
    font-family: Inter, system-ui, sans-serif;
    font-size: 12px;
    padding: 6px 10px;
  }
</style>
