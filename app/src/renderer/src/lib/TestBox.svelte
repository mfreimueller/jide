<script lang="ts">
  // M16: one labelled box of an opened test row. `side`: grey label cell on the left (EINGABE, AUFRUF, PRÜFUNG);
  // `head`: single column with the label as a head row (DEINE AUSGABE, DEIN ERGEBNIS).
  let {
    label,
    lines,
    variant = "side",
    placeholder
  }: { label: string; lines: string[]; variant?: "side" | "head"; placeholder?: string } = $props();
  const empty = $derived(placeholder !== undefined && lines.length === 1 && lines[0] === "");
</script>

<div class="box {variant}" data-testid="test-box" data-label={label}>
  <div class="label">{label}</div>
  <div class="content" data-testid="test-box-content">
    {#if empty}
      <div class="line placeholder" data-testid="test-box-placeholder">{placeholder}</div>
    {:else}
      {#each lines as l}
        <div class="line">{l}</div>
      {/each}
    {/if}
  </div>
</div>

<style>
  .box {
    display: flex;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-panel);
    overflow: hidden;
  }
  .box.head {
    flex-direction: column;
  }
  .label {
    background: var(--bg-app);
    color: var(--text-faint);
    font-family: Inter, system-ui, sans-serif;
    font-weight: 600;
    font-size: 11px;
    text-transform: uppercase;
    padding: 4px 10px;
  }
  .box.side .label {
    width: 130px;
    flex: none;
    padding-top: 5px;
    box-sizing: border-box;
  }
  .content {
    font-family: var(--jide-code-font);
    font-size: 12.5px;
    line-height: 16px;
    padding: 3px 10px;
    color: var(--text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    min-width: 0;
    flex: 1;
  }
  .line:empty::before {
    content: "\200b";
  }
  .placeholder {
    color: var(--text-faint);
  }
</style>
