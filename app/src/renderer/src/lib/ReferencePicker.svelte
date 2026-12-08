<!-- "Datei zum Nachschauen öffnen": Java files of the student's other exercises and Scratch programs (Figma: Schüler-App 44 / 44d). -->
<script lang="ts">
  import { t } from "./translate";
  import { onMount } from "svelte";
  import type { ReferenceExercise } from "../../../shared-types/api";
  import { pickerSections, STATUS_CHIP } from "./reference-ui";

  let {
    openId,
    onPick,
    onCancel
  }: {
    openId: string;
    /** Reads and opens the file; returns a German error message to show here, or undefined when it opened (the dialog closes). */
    onPick: (exercise: ReferenceExercise, path: string) => Promise<string | undefined>;
    onCancel: () => void;
  } = $props();

  let list = $state.raw<ReferenceExercise[] | undefined>();
  let error = $state("");
  let open = $state<Record<string, boolean>>({});
  let busy = false;

  const sections = $derived(pickerSections(list ?? []));

  onMount(() => {
    void (async () => {
      try {
        const r = await window.jide.listReferenceFiles(openId);
        if (r.ok) list = r.exercises;
        else error = r.message;
      } catch {
        error = t("msg.genericFailure");
      }
    })();
  });

  async function pick(e: ReferenceExercise, path: string): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      error = (await onPick(e, path)) ?? "";
    } catch {
      error = t("msg.genericFailure");
    } finally {
      busy = false;
    }
  }

  function onKey(ev: KeyboardEvent): void {
    if (ev.key === "Escape") onCancel();
  }
</script>

<svelte:window onkeydown={onKey} />

{#snippet group(e: ReferenceExercise)}
  <button class="row task" aria-expanded={open[e.id] === true} onclick={() => (open[e.id] = !open[e.id])} data-testid="reference-exercise" data-id={e.id}>
    <span class="caret" aria-hidden="true">{open[e.id] ? "⌄" : "›"}</span>
    <span class="name">{e.title}</span>
    {#if e.status}<span class="pill {STATUS_CHIP[e.status]().tone}" data-testid="reference-status">{STATUS_CHIP[e.status]().text}</span>{/if}
  </button>
  {#if open[e.id]}
    {#each e.files as path (path)}
      <button class="row file" onclick={() => void pick(e, path)} data-testid="reference-file" data-path={path}>
        <span class="java">J</span>
        <span class="file-name">{path}</span>
      </button>
    {/each}
  {/if}
{/snippet}

<div class="overlay" data-testid="reference-dialog">
  <div class="dialog" role="dialog" aria-labelledby="ref-title" aria-describedby="ref-sub">
    <div class="head">
      <h1 id="ref-title">{t("ui.refpick.title")}</h1>
      <p id="ref-sub">{t("ui.refpick.sub")}</p>
    </div>
    <div class="list">
      {#if list !== undefined && list.length === 0}
        <p class="empty" data-testid="reference-empty">{t("ui.refpick.empty")}</p>
      {/if}
      {#if sections.tasks.length > 0}
        <div class="section first">{t("ui.refpick.exercises")}</div>
        {#each sections.tasks as e (e.id)}{@render group(e)}{/each}
      {/if}
      {#if sections.scratch.length > 0}
        <div class="section" class:first={sections.tasks.length === 0}>SCRATCH</div>
        {#each sections.scratch as e (e.id)}{@render group(e)}{/each}
      {/if}
    </div>
    {#if error}<p class="error" role="alert" data-testid="reference-error">{error}</p>{/if}
    <div class="foot">
      <span class="hint">{t("ui.refpick.hint")}</span>
      <button class="cancel" onclick={onCancel} data-testid="reference-cancel">{t("ui.dialog.cancel")}</button>
    </div>
  </div>
</div>

<style>
  .overlay {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: var(--overlay);
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .dialog {
    box-sizing: border-box;
    width: 500px;
    max-width: calc(100vw - 40px);
    max-height: calc(100vh - 40px);
    background: var(--bg-panel);
    border-radius: 12px;
    padding: 22px 24px 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  h1 {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
    color: var(--text);
  }
  .head p {
    margin: 0;
    font-size: 13px;
    color: var(--text-muted);
  }
  .list {
    box-sizing: border-box;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-height: 0;
    overflow-y: auto;
  }
  .section {
    font-size: 11px;
    font-weight: 600;
    color: var(--text-faint);
    padding: 10px 0 4px 8px;
  }
  .section.first {
    padding-top: 2px;
  }
  .row {
    font: inherit;
    font-size: 13px;
    text-align: left;
    border: none;
    background: none;
    display: flex;
    align-items: center;
    gap: 8px;
    border-radius: 6px;
    cursor: pointer;
    color: var(--text);
  }
  .row:hover {
    background: var(--bg-neutral);
  }
  .task {
    padding: 6px 8px;
  }
  .caret {
    color: var(--text-faint);
  }
  .name {
    flex: 1;
    min-width: 0;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pill {
    font-size: 11px;
    font-weight: 500;
    padding: 2px 8px;
    border-radius: 10px;
    white-space: nowrap;
  }
  .pill.abgegeben {
    background: var(--bg-selected);
    color: var(--text-link);
  }
  .pill.beurteilt {
    background: var(--bg-ok);
    color: var(--text-ok);
  }
  .pill.in-arbeit {
    background: var(--bg-warn);
    color: var(--text-warn);
  }
  .file {
    padding: 7px 10px 7px 34px;
    color: var(--text-2);
  }
  .file-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .java {
    flex: none;
    width: 16px;
    height: 16px;
    border-radius: 4px;
    background: var(--icon-grey);
    color: #fff;
    font-size: 9px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .error {
    margin: 0;
    font-size: 13px;
    color: var(--text-err);
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .empty {
    margin: 4px 8px;
    font-size: 13px;
    color: var(--text-muted);
  }
  .hint {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    color: var(--text-faint);
  }
  .cancel {
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    padding: 8px 14px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg-panel);
    color: var(--text);
    cursor: pointer;
  }
</style>
