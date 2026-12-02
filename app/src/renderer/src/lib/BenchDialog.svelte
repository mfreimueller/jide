<!-- Constructor / method dialog of the object bench: one field per parameter, errors inline (Figma 39 / 39d). -->
<script lang="ts">
  import { onMount } from "svelte";
  import type { BenchArg, BenchObject } from "../../../shared-types/bench";
  import { objectNameError } from "../../../shared-types/bench-names";
  import type { OutlineParam } from "../../../shared-types/outline";
  import { parseArg } from "./bench-args";
  import type { ActionResult } from "./bench.svelte";

  let {
    title,
    signature,
    nameField,
    params,
    objects,
    confirmLabel,
    onCancel,
    onSubmit
  }: {
    title: string;
    /** Monospace line under the title. */
    signature: string;
    /** Constructor dialog: the name of the new object (default value). */
    nameField?: { value: string };
    params: OutlineParam[];
    /** The bench: names usable as arguments, names already taken. */
    objects: BenchObject[];
    confirmLabel: string;
    onCancel: () => void;
    onSubmit: (name: string | undefined, args: BenchArg[], texts: string[]) => Promise<ActionResult>;
  } = $props();

  // svelte-ignore state_referenced_locally
  let name = $state(nameField?.value ?? "");
  // svelte-ignore state_referenced_locally
  let values = $state<string[]>(params.map(() => ""));
  // svelte-ignore state_referenced_locally
  let errors = $state<(string | undefined)[]>(params.map(() => undefined));
  let nameError = $state<string | undefined>();
  let general = $state("");
  let busy = $state(false);
  let root = $state<HTMLDivElement>();

  const example = $derived(objects[0]?.name ?? "bank1");

  onMount(() => {
    const first = root?.querySelector<HTMLInputElement>("input");
    first?.focus();
    // the name is preselected only when it is the first field and nothing else is to be typed
    if (nameField && params.length > 0) root?.querySelectorAll<HTMLInputElement>("input")[1]?.focus();
    else first?.select();
  });

  async function submit(): Promise<void> {
    if (busy) return;
    general = "";
    nameError = nameField ? objectNameError(name, objects.map((o) => o.name)) : undefined;
    const args: BenchArg[] = [];
    const texts: string[] = [];
    errors = params.map((p, i) => {
      const r = parseArg(values[i] ?? "", p.type, objects);
      if (r.ok) {
        args.push(r.arg);
        texts.push((values[i] ?? "").trim());
        return undefined;
      }
      return r.error;
    });
    if (nameError || errors.some((e) => e)) {
      await Promise.resolve();
      root?.querySelector<HTMLInputElement>("input[aria-invalid='true']")?.focus();
      return;
    }
    busy = true;
    try {
      const r = await onSubmit(nameField ? name.trim() : undefined, args, texts);
      if (r.close) onCancel();
      else general = r.error;
    } catch {
      general = "Das hat leider nicht geklappt.";
    } finally {
      busy = false;
    }
  }

  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "Enter" && (e.target as Element | null)?.tagName === "INPUT") {
      e.preventDefault();
      void submit();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="overlay" data-testid="bench-dialog">
  <div class="dialog" role="dialog" aria-labelledby="bd-title" bind:this={root}>
    <div class="head">
      <h1 id="bd-title" data-testid="bench-dialog-title">{title}</h1>
      <div class="sig" data-testid="bench-dialog-signature">{signature}</div>
    </div>
    {#if nameField}
      <div class="field">
        <label for="bd-name">Name des Objekts</label>
        <input id="bd-name" bind:value={name} class:bad={nameError} aria-invalid={nameError ? "true" : "false"} oninput={() => (nameError = undefined)} autocomplete="off" spellcheck="false" data-testid="bench-name" />
        {#if nameError}<p class="field-error" data-testid="bench-name-error">{nameError}</p>{/if}
      </div>
    {/if}
    {#each params as p, i (i)}
      <div class="field">
        <label for="bd-p{i}"><span class="pname">{p.name}</span> <span class="ptype">{p.type}</span></label>
        <input
          id="bd-p{i}"
          bind:value={values[i]}
          class:bad={errors[i]}
          aria-invalid={errors[i] ? "true" : "false"}
          oninput={() => (errors[i] = undefined)}
          autocomplete="off"
          spellcheck="false"
          data-testid="bench-param"
        />
        {#if errors[i]}<p class="field-error" data-testid="bench-param-error">{errors[i]}</p>{/if}
      </div>
    {/each}
    {#if params.length > 0}
      <p class="hint">Kommazahlen mit Komma oder Punkt. Für ein Objekt von der Objektbank gib seinen Namen ein, z. B. {example}.</p>
    {/if}
    {#if general}<p class="error" role="alert" data-testid="bench-dialog-error">{general}</p>{/if}
    <div class="actions">
      <button class="btn" onclick={onCancel} data-testid="bench-dialog-cancel">Abbrechen</button>
      <button class="btn primary" onclick={() => void submit()} disabled={busy} data-testid="bench-dialog-confirm">{confirmLabel}</button>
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
    width: 460px;
    max-height: calc(100vh - 40px);
    overflow-y: auto;
    box-sizing: border-box;
    background: var(--bg-panel);
    border-radius: 14px;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  }
  .head {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h1 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
    color: var(--text);
  }
  .sig {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  .ptype {
    margin-left: 4px;
    font-family: var(--jide-code-font);
    font-size: 12px;
    font-weight: 400;
    color: var(--text-faint);
  }
  input {
    height: 38px;
    padding: 0 12px;
    font-family: var(--jide-code-font);
    font-size: 13px;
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
  input.bad:focus {
    box-shadow: 0 0 0 3px var(--bg-err);
  }
  .field-error {
    margin: 0;
    font-size: 12px;
    line-height: 17px;
    color: var(--text-err);
  }
  .hint {
    margin: 0;
    font-size: 12px;
    line-height: 18px;
    color: var(--text-muted);
  }
  .error {
    margin: 0;
    padding: 10px 14px;
    border-radius: 8px;
    font-size: 13px;
    line-height: 19px;
    background: var(--bg-err);
    border: 1px solid var(--border-err);
    color: var(--text-err);
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }
  .btn.primary:disabled {
    background: var(--primary-off);
    border-color: var(--primary-off);
    cursor: default;
  }
</style>
