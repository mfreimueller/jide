<script lang="ts">
  import { t } from "./translate";
  import { onMount, untrack } from "svelte";
  import type { ClassPositions } from "../../../shared-types/class-positions";
  import { prunePositions } from "../../../shared-types/class-positions";
  import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
  import { arrows, BOX_H, BOX_W, diagramSize, layoutClasses } from "./class-layout";
  import { classMenu, NOT_COMPILED_LABEL } from "./class-state";

  let {
    hidden = false,
    exerciseId,
    classes,
    uncompiled,
    onOpen,
    onMember,
    memberDisabled,
    compiled = false
  }: {
    /** A compile has finished since the exercise opened (from then on "nicht übersetzt" is told); a test hook. */
    compiled?: boolean;
    /** Another tab is shown; the diagram stays mounted so positions and selection survive tab switches. */
    hidden?: boolean;
    exerciseId: string;
    /** undefined: not known yet. */
    classes: OutlineClass[] | undefined;
    /** Files changed since the last successful compile: their classes are "nicht übersetzt". */
    uncompiled: ReadonlySet<string>;
    /** "Im Editor öffnen" and double click: the class's file at its line. */
    onOpen: (file: string, line: number) => void;
    /**
     * T76 hooks in here: a constructor ("Objekt erzeugen") or a static method of a class was chosen in the menu.
     * Without it the entries are shown disabled.
     */
    onMember?: (cls: OutlineClass, kind: "constructor" | "static", member: OutlineMember) => void;
    /** The bench cannot be used right now (a program runs, a call is busy): entries are disabled with this tooltip. */
    memberDisabled?: string;
  } = $props();

  /** Positions the student gave by dragging (persisted on this laptop). */
  let stored = $state.raw<ClassPositions>({});
  /** Position of every box: stored ones plus the automatic ones, which stay where they were put. */
  let placed = $state.raw<ClassPositions>({});
  let loaded = $state(false);

  onMount(() => {
    let cancelled = false;
    window.jide
      .classPositionsGet(exerciseId)
      .then((p) => {
        if (cancelled) return;
        stored = p;
        loaded = true;
      })
      .catch(() => {
        if (!cancelled) loaded = true;
      });
    return () => {
      cancelled = true;
    };
  });

  // New classes get a free spot, deleted ones drop their position.
  $effect(() => {
    if (!loaded || !classes) return;
    const names = classes.map((c) => c.name);
    const keptStored = prunePositions(stored, names);
    const changed = Object.keys(keptStored).length !== Object.keys(stored).length;
    const before = untrack(() => placed);
    placed = layoutClasses(classes, { ...prunePositions(before, names), ...keptStored });
    if (changed) {
      stored = keptStored;
      save();
    }
  });

  function save(): void {
    void window.jide.classPositionsSet(exerciseId, $state.snapshot(stored)).catch(() => undefined);
  }

  const list = $derived(classes ?? []);
  const arrowList = $derived(arrows(list, placed));
  let viewW = $state(0);
  let viewH = $state(0);
  const size = $derived(diagramSize(placed, viewW, viewH));

  // Dragging a box. A move of less than 4 px counts as a click.
  let drag: { name: string; startX: number; startY: number; origin: { x: number; y: number }; moved: boolean } | undefined;

  function onPointerDown(e: PointerEvent, name: string): void {
    if (e.button !== 0) return;
    const p = placed[name];
    if (!p) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag = { name, startX: e.clientX, startY: e.clientY, origin: { ...p }, moved: false };
    menu = undefined;
  }
  function onPointerMove(e: PointerEvent): void {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    placed = { ...placed, [drag.name]: { x: Math.max(0, Math.round(drag.origin.x + dx)), y: Math.max(0, Math.round(drag.origin.y + dy)) } };
  }
  function onPointerUp(): void {
    if (!drag) return;
    const d = drag;
    drag = undefined;
    if (!d.moved) return;
    const p = placed[d.name];
    if (!p) return;
    stored = { ...stored, [d.name]: p };
    save();
  }

  // Selection and context menu: the class that was right-clicked has the accent border.
  let selected = $state<string | undefined>();
  let menu = $state.raw<{ cls: OutlineClass; x: number; y: number } | undefined>();
  let menuEl = $state<HTMLDivElement>();
  const menuData = $derived(menu ? classMenu(menu.cls) : undefined);

  function onContext(e: MouseEvent, cls: OutlineClass): void {
    e.preventDefault();
    selected = cls.name;
    menu = { cls, x: e.clientX, y: e.clientY };
  }

  // Keep the menu inside the window.
  $effect(() => {
    if (!menu || !menuEl) return;
    const r = menuEl.getBoundingClientRect();
    const x = Math.max(4, Math.min(menu.x, window.innerWidth - r.width - 4));
    const y = Math.max(4, Math.min(menu.y, window.innerHeight - r.height - 4));
    menuEl.style.left = `${x}px`;
    menuEl.style.top = `${y}px`;
  });

  function closeMenu(): void {
    menu = undefined;
  }
  function openInEditor(c: OutlineClass): void {
    closeMenu();
    onOpen(c.file, c.line);
  }
  function choose(c: OutlineClass, kind: "constructor" | "static", m: OutlineMember): void {
    closeMenu();
    onMember?.(c, kind, m);
  }

  function onKey(e: KeyboardEvent, c: OutlineClass): void {
    if (e.key === "Enter") onOpen(c.file, c.line);
  }

  onMount(() => {
    const onWindowKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("keydown", onWindowKey);
    window.addEventListener("blur", closeMenu);
    return () => {
      window.removeEventListener("keydown", onWindowKey);
      window.removeEventListener("blur", closeMenu);
    };
  });
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="diagram" class:hidden data-testid="class-diagram" data-compiled={compiled ? "true" : "false"}>
<div
  class="scroll"
  bind:clientWidth={viewW}
  bind:clientHeight={viewH}
  onpointerdown={(e) => {
    if (e.target === e.currentTarget || (e.target as Element).tagName === "svg") {
      selected = undefined;
      closeMenu();
    }
  }}
  onscroll={closeMenu}
>
  <svg width={size.width} height={size.height} role="group" aria-label={t("ui.classDiagram.label")}>
    <defs>
      <marker id="head-uses" class="head" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="10" refY="6" orient="auto">
        <path class="head-open" d="M1.5 1.5 L10 6 L1.5 10.5" />
      </marker>
      <marker id="head-extends" class="head" markerUnits="userSpaceOnUse" markerWidth="16" markerHeight="16" refX="13" refY="8" orient="auto">
        <path class="head-tri" d="M1.5 1.5 L13 8 L1.5 14.5 Z" />
      </marker>
    </defs>
    {#each arrowList as a (a.key)}
      <line
        class="arrow"
        class:uses={a.kind === "uses"}
        x1={a.x1}
        y1={a.y1}
        x2={a.x2}
        y2={a.y2}
        marker-end={a.kind === "uses" ? "url(#head-uses)" : "url(#head-extends)"}
        data-testid="class-arrow"
        data-kind={a.kind}
        data-from={a.from}
        data-to={a.to}
      />
    {/each}
    {#each list as c (c.name)}
      {@const p = placed[c.name]}
      {#if p}
        {@const stale = uncompiled.has(c.file)}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <g
          class="box"
          class:stale
          class:selected={selected === c.name}
          transform="translate({p.x} {p.y})"
          role="button"
          tabindex="0"
          aria-label={stale ? `${c.name}, ${NOT_COMPILED_LABEL()}` : c.name}
          onpointerdown={(e) => onPointerDown(e, c.name)}
          onpointermove={onPointerMove}
          onpointerup={onPointerUp}
          onpointercancel={onPointerUp}
          oncontextmenu={(e) => onContext(e, c)}
          ondblclick={() => onOpen(c.file, c.line)}
          onkeydown={(e) => onKey(e, c)}
          data-testid="class-box"
          data-class={c.name}
          data-uncompiled={stale ? "true" : "false"}
          data-x={p.x}
          data-y={p.y}
        >
          <rect width={BOX_W} height={BOX_H} rx="6" />
          <text class="name" x={BOX_W / 2} y={stale ? BOX_H / 2 - 4 : BOX_H / 2 + 5} text-anchor="middle">{c.name}</text>
          {#if stale}
            <text class="sub" x={BOX_W / 2} y={BOX_H / 2 + 15} text-anchor="middle">{NOT_COMPILED_LABEL()}</text>
          {/if}
        </g>
      {/if}
    {/each}
  </svg>
</div>
  <div class="legend" data-testid="class-legend">{t("ui.classDiagram.legend")}</div>
</div>

{#if menu && menuData}
  {@const c = menu.cls}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="menu-backdrop" onpointerdown={closeMenu} oncontextmenu={(e) => (e.preventDefault(), closeMenu())}></div>
  <div class="menu" bind:this={menuEl} style:left="{menu.x}px" style:top="{menu.y}px" role="menu" data-testid="class-menu">
    {#if menuData.constructors.length > 0}
      <div class="section" role="presentation">{t("ui.classDiagram.createObject")}</div>
      {#each menuData.constructors as e (e.label)}
        <button class="item mono" role="menuitem" disabled={!onMember || !!memberDisabled} title={memberDisabled} onclick={() => choose(c, "constructor", e.member)} data-testid="class-menu-constructor">{e.label}</button>
      {/each}
    {/if}
    {#if menuData.statics.length > 0}
      <div class="section" role="presentation">{t("ui.classDiagram.statics")}</div>
      {#each menuData.statics as e (e.label)}
        <button class="item mono" role="menuitem" disabled={!onMember || !!memberDisabled} title={memberDisabled} onclick={() => choose(c, "static", e.member)} data-testid="class-menu-static">{e.label}</button>
      {/each}
    {/if}
    {#if menuData.constructors.length > 0 || menuData.statics.length > 0}
      <div class="sep" role="separator"></div>
    {/if}
    <button class="item" role="menuitem" onclick={() => openInEditor(c)} data-testid="class-menu-open">{t("ui.classDiagram.openInEditor")}</button>
  </div>
{/if}

<style>
  .diagram {
    position: relative;
    flex: 1;
    min-height: 0;
    background: var(--diagram-bg);
  }
  .diagram.hidden {
    display: none;
  }
  .scroll {
    position: absolute;
    inset: 0;
    overflow: auto;
  }
  svg {
    display: block;
    user-select: none;
  }
  .arrow {
    stroke: var(--diagram-arrow);
    stroke-width: 1.5;
    fill: none;
  }
  .arrow.uses {
    stroke-dasharray: 6 4;
  }
  .head-open {
    stroke: var(--diagram-arrow);
    stroke-width: 1.5;
    fill: none;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .head-tri {
    stroke: var(--diagram-arrow);
    stroke-width: 1.5;
    fill: var(--diagram-bg);
    stroke-linejoin: round;
  }
  .box {
    cursor: grab;
    outline: none;
  }
  .box:active {
    cursor: grabbing;
  }
  .box rect {
    fill: var(--diagram-box);
    stroke: var(--diagram-box-border);
    stroke-width: 1;
  }
  .box.stale rect {
    fill: var(--bg-subtle);
    stroke-dasharray: 5 4;
  }
  .box.selected rect,
  .box:focus-visible rect {
    stroke: var(--primary);
    stroke-width: 2;
  }
  .name {
    font-family: "Inter Variable", Inter, sans-serif;
    font-size: 14px;
    font-weight: 600;
    fill: var(--text);
  }
  .sub {
    font-family: "Inter Variable", Inter, sans-serif;
    font-size: 11px;
    font-weight: 400;
    fill: var(--text-faint);
  }
  .legend {
    position: absolute;
    right: 16px;
    bottom: 12px;
    font-size: 12px;
    color: var(--text-faint);
    white-space: pre;
    pointer-events: none;
  }
  .menu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 40;
  }
  .menu {
    position: fixed;
    z-index: 41;
    min-width: 220px;
    max-width: 480px;
    padding: 6px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(28, 32, 36, 0.16);
    display: flex;
    flex-direction: column;
  }
  .section {
    padding: 6px 10px 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--text-faint);
  }
  .item {
    font: inherit;
    font-size: 13px;
    text-align: left;
    border: none;
    background: none;
    color: var(--text);
    padding: 6px 10px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
  }
  .item.mono {
    font-family: var(--jide-code-font);
    font-size: 12px;
  }
  .item:hover:not(:disabled),
  .item:focus-visible {
    background: var(--bg-selected);
    color: var(--text-link);
    outline: none;
  }
  .item:disabled {
    color: var(--text-disabled);
    cursor: default;
  }
  .sep {
    height: 1px;
    margin: 6px 4px;
    background: var(--border);
  }
</style>
