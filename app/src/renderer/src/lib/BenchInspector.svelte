<!-- Inspector of an object: floating panel with fields and static fields; an object in a field opens in the same panel (back button). Figma 40 / 40d. -->
<script lang="ts">
  import { t } from "./translate";
  import type { BenchField, BenchValue } from "../../../shared-types/bench";
  import BenchKeep from "./BenchKeep.svelte";
  import type { BenchController } from "./bench.svelte";

  let {
    bench,
    start,
    projectClasses,
    onClose
  }: {
    bench: BenchController;
    /** The object the inspector was opened for. */
    start: { ref: number; className: string };
    /** Names of the classes of the exercise (only these have static fields to show). */
    projectClasses: ReadonlySet<string>;
    onClose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let trail = $state.raw<{ ref: number; className: string }[]>([start]);
  const top = $derived(trail[trail.length - 1]!);
  let fields = $state.raw<BenchField[]>([]);
  let statics = $state.raw<BenchField[]>([]);
  let loaded = $state(false);
  let naming = $state(false);

  const named = $derived(bench.objects.find((o) => o.ref === top.ref));
  const taken = $derived(bench.objects.map((o) => o.name));

  // Reads the object again after every bench action (a call can change values); closes when the object is gone.
  // Loads run one after the other: the agent refuses a request while another one is running.
  let chain: Promise<void> = Promise.resolve();
  let retry = $state(0);
  $effect(() => {
    void bench.revision;
    void retry;
    const cur = top;
    if (!bench.alive) return onClose();
    let cancelled = false;
    chain = chain.then(async () => {
      if (cancelled) return;
      try {
        const r = await window.jide.bench.inspect(cur.ref);
        if (cancelled) return;
        if (!r.ok) {
          // the agent is busy (e.g. with a call of the student): ask again shortly
          if (r.message === t("msg.benchBusy")) setTimeout(() => (retry += 1), 250);
          else onClose();
          return;
        }
        let st: BenchField[] = [];
        if (projectClasses.has(r.className)) {
          const s = await window.jide.bench.statics({ ...bench.files(), className: r.className });
          if (cancelled) return;
          if (s.ok) st = s.fields;
        }
        fields = r.fields;
        statics = st;
        loaded = true;
      } catch {
        if (!cancelled) onClose();
      }
    });
    return () => {
      cancelled = true;
    };
  });

  function open(v: Extract<BenchValue, { kind: "ref" }>): void {
    naming = false;
    trail = [...trail, { ref: v.ref, className: v.className }];
  }
  function back(): void {
    naming = false;
    trail = trail.slice(0, -1);
  }
  function pillText(v: Extract<BenchValue, { kind: "ref" }>): string {
    return `${bench.objects.find((o) => o.ref === v.ref)?.name ?? v.className} ›`;
  }
  function onKey(e: KeyboardEvent): void {
    if (e.key === "Escape" && !naming) onClose();
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="panel" role="dialog" aria-label={t("ui.inspector.title")} data-testid="bench-inspector">
  <div class="head">
    {#if trail.length > 1}
      <button class="icon" onclick={back} aria-label={t("ui.inspector.back")} title={t("ui.inspector.back")} data-testid="bench-inspector-back">‹</button>
    {/if}
    <div class="title" data-testid="bench-inspector-title">
      {#if named}<span class="oname">{named.name}</span>{/if}
      <span class="oclass">: {top.className}</span>
    </div>
    <button class="icon" onclick={onClose} aria-label={t("ui.inspector.close")} title={t("ui.inspector.close")} data-testid="bench-inspector-close">✕</button>
  </div>

  {#snippet rows(list: BenchField[], testid: string)}
    <div class="rows" data-testid={testid}>
      {#each list as f (f.declaringClass + "." + f.name)}
        <div class="row" data-testid="bench-field" data-name={f.name}>
          <span class="ftype">{f.type}</span>
          <span class="fname">{f.name}</span>
          <span class="fvalue">
            {#if f.value.kind === "ref"}
              {@const v = f.value}
              <button class="pill" onclick={() => open(v)} data-testid="bench-field-object">{pillText(v)}</button>
            {:else if f.value.kind === "null"}
              <span class="null">null</span>
            {:else}
              <span class="val">{f.value.text}</span>
            {/if}
          </span>
        </div>
      {/each}
    </div>
  {/snippet}

  {#if loaded}
    <div class="section">{t("ui.inspector.fields")}</div>
    {#if fields.length > 0}
      {@render rows(fields, "bench-fields")}
    {:else}
      <p class="empty">{t("ui.inspector.noFields")}</p>
    {/if}
    {#if statics.length > 0}
      <div class="section">{t("ui.inspector.staticFields")}</div>
      {@render rows(statics, "bench-statics")}
    {/if}
  {/if}

  {#if !named}
    {#if naming}
      <BenchKeep className={top.className} {taken} onKeep={(n) => bench.keep(top.ref, n)} onCancel={() => (naming = false)} />
    {:else}
      <button class="btn keepbtn" onclick={() => (naming = true)} data-testid="bench-inspector-keep">{t("ui.inspector.keep")}</button>
    {/if}
  {/if}
  <p class="foot">{t("ui.inspector.foot")}</p>
</div>

<style>
  .panel {
    position: absolute;
    z-index: 34;
    left: 20px;
    top: 56px;
    width: 400px;
    max-height: calc(100% - 140px);
    overflow-y: auto;
    box-sizing: border-box;
    padding: 16px 20px 14px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 14px;
    box-shadow: 0 12px 32px rgba(28, 32, 36, 0.2);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .title {
    flex: 1;
    min-width: 0;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
  .oname {
    font-size: 16px;
    font-weight: 600;
    color: var(--obj-name);
  }
  .oclass {
    color: var(--text-muted);
  }
  .icon {
    width: 28px;
    height: 28px;
    flex: none;
    border: none;
    background: none;
    border-radius: 6px;
    font-size: 15px;
    color: var(--text-muted);
    cursor: pointer;
  }
  .icon:hover {
    background: var(--bg-subtle);
  }
  .section {
    margin-top: 6px;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    color: var(--text-faint);
  }
  .rows {
    background: var(--bg-subtle);
    border-radius: 8px;
    padding: 6px 12px;
    display: flex;
    flex-direction: column;
  }
  .row {
    display: grid;
    grid-template-columns: 76px 1fr auto;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    font-size: 13px;
  }
  .ftype {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text-faint);
    overflow-wrap: anywhere;
  }
  .fname {
    color: var(--text);
    overflow-wrap: anywhere;
  }
  .fvalue {
    justify-self: end;
    text-align: right;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .val {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text);
  }
  .null {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text-muted);
  }
  .pill {
    font: inherit;
    font-size: 12px;
    padding: 1px 10px;
    border-radius: 999px;
    background: var(--obj-bg);
    border: 1px solid var(--obj-border);
    color: var(--obj-name);
    cursor: pointer;
  }
  .pill:hover {
    border-color: var(--primary);
  }
  .empty {
    margin: 0;
    font-size: 13px;
    color: var(--text-muted);
  }
  .keepbtn {
    align-self: flex-start;
  }
  .foot {
    margin: 4px 0 0;
    font-size: 12px;
    line-height: 17px;
    color: var(--text-faint);
  }
</style>
