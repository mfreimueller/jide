<!-- Small inline form "Auf Objektbank legen": name with a default, validated, then `onKeep`. -->
<script lang="ts">
  import { t } from "./translate";
  import { onMount } from "svelte";
  import { defaultObjectName, objectNameError } from "../../../shared-types/bench-names";

  let {
    className,
    taken,
    onKeep,
    onCancel
  }: {
    className: string;
    taken: string[];
    /** Returns an error text (e.g. from the agent) or undefined when it worked. */
    onKeep: (name: string) => Promise<string | undefined>;
    onCancel: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let name = $state(defaultObjectName(className, taken));
  let error = $state<string | undefined>();
  let busy = $state(false);
  let input = $state<HTMLInputElement>();

  onMount(() => {
    input?.focus();
    input?.select();
  });

  async function submit(): Promise<void> {
    if (busy) return;
    error = objectNameError(name, taken);
    if (error) return;
    busy = true;
    try {
      error = await onKeep(name.trim());
    } catch {
      error = t("msg.genericFailure");
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      void submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    }
  }
</script>

<div class="keep" data-testid="bench-keep">
  <div class="row">
    <input bind:this={input} bind:value={name} class:bad={error} aria-label={t("ui.benchDialog.nameLabel")} aria-invalid={error ? "true" : "false"} oninput={() => (error = undefined)} onkeydown={onKey} autocomplete="off" spellcheck="false" data-testid="bench-keep-name" />
    <button class="btn primary" onclick={() => void submit()} disabled={busy} data-testid="bench-keep-confirm">{t("ui.keep.confirm")}</button>
  </div>
  {#if error}<p class="error" data-testid="bench-keep-error">{error}</p>{/if}
</div>

<style>
  .keep {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }
  .row {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 10px;
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text);
    background: var(--bg-panel);
    border: 1px solid var(--border-strong);
    border-radius: 6px;
  }
  input:focus {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 3px var(--focus-ring);
  }
  input.bad {
    border: 1.5px solid var(--text-err);
  }
  .error {
    margin: 0;
    font-size: 12px;
    line-height: 17px;
    color: var(--text-err);
  }
</style>
