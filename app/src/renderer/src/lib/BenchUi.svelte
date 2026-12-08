<!-- Everything of the object bench that is drawn in the Klassen tab: strip, dialogs, inspector, result popup (M15 T76). -->
<script lang="ts">
  import { t } from "./translate";
  import type { BenchArg, BenchObject } from "../../../shared-types/bench";
  import type { OutlineClass, OutlineMember } from "../../../shared-types/outline";
  import { callTitle } from "./bench-menu";
  import BenchDialog from "./BenchDialog.svelte";
  import BenchInspector from "./BenchInspector.svelte";
  import BenchResultPopup from "./BenchResultPopup.svelte";
  import BenchStrip from "./BenchStrip.svelte";
  import type { ActionResult, BenchController } from "./bench.svelte";
  import { constructorSignature, methodSignature } from "./class-state";
  import { defaultObjectName } from "../../../shared-types/bench-names";

  let {
    bench,
    classes,
    hidden = false
  }: {
    bench: BenchController;
    /** undefined: outline not known yet. */
    classes: OutlineClass[] | undefined;
    /** The Klassen tab is not in front. */
    hidden?: boolean;
  } = $props();

  type Request =
    | { kind: "new"; cls: OutlineClass; member: OutlineMember }
    | { kind: "static"; cls: OutlineClass; member: OutlineMember }
    | { kind: "method"; obj: BenchObject; member: OutlineMember };

  let dialog = $state.raw<Request | undefined>();
  let inspect = $state.raw<{ ref: number; className: string; key: number } | undefined>();
  let inspectKey = 0;

  const classList = $derived(classes ?? []);
  const projectClasses = $derived(new Set(classList.map((c) => c.name)));
  const names = $derived(bench.objects.map((o) => o.name));
  const inspected = $derived(inspect ? bench.objects.find((o) => o.ref === inspect!.ref)?.name : undefined);

  /** Class menu: a constructor or a static method was chosen (T73 hook). */
  export function start(cls: OutlineClass, kind: "constructor" | "static", member: OutlineMember): void {
    if (bench.disabledReason) return;
    if (kind === "constructor") dialog = { kind: "new", cls, member };
    else if (member.params.length === 0) void bench.call({ className: cls.name }, member, [], []);
    else dialog = { kind: "static", cls, member };
  }

  function callMethod(obj: BenchObject, member: OutlineMember): void {
    if (member.params.length === 0) void bench.call({ object: obj.name }, member, [], []);
    else dialog = { kind: "method", obj, member };
  }

  function openInspector(ref: number, className: string): void {
    bench.returned = undefined;
    inspect = { ref, className, key: ++inspectKey };
  }

  async function submit(req: Request, name: string | undefined, args: BenchArg[], texts: string[]): Promise<ActionResult> {
    if (req.kind === "new") return bench.create(req.cls.name, req.member, name ?? "", args, texts);
    if (req.kind === "static") return bench.call({ className: req.cls.name }, req.member, args, texts);
    return bench.call({ object: req.obj.name }, req.member, args, texts);
  }
</script>

<div class="bench" class:hidden data-testid="bench-ui">
  <div class="anchor">
    <BenchStrip
      objects={bench.objects}
      classes={classList}
      selected={bench.menuObject ?? inspected}
      disabledReason={bench.disabledReason}
      onMethod={callMethod}
      onInspect={(o) => openInspector(o.ref, o.className)}
      onRemove={(o) => void bench.remove(o.name)}
      onMenuOpen={(n) => (bench.menuObject = n)}
    />
    {#if bench.returned}
      <BenchResultPopup
        returned={bench.returned}
        taken={names}
        onInspect={() => bench.returned && openInspector(bench.returned.ref, bench.returned.className)}
        onKeep={(n) => bench.keep(bench.returned!.ref, n)}
        onClose={() => (bench.returned = undefined)}
      />
    {/if}
  </div>
  {#if inspect}
    {#key inspect.key}
      <BenchInspector {bench} start={inspect} {projectClasses} onClose={() => (inspect = undefined)} />
    {/key}
  {/if}
  {#if dialog}
    {@const req = dialog}
    <BenchDialog
      title={req.kind === "new" ? t("ui.benchUi.newObject", { name: req.cls.name }) : req.kind === "static" ? callTitle(req.cls.name, req.member.name) : callTitle(req.obj.name, req.member.name)}
      signature={req.kind === "new" ? constructorSignature(req.cls.name, req.member) : methodSignature(req.member)}
      nameField={req.kind === "new" ? { value: defaultObjectName(req.cls.name, names) } : undefined}
      params={req.member.params}
      objects={bench.objects}
      confirmLabel={req.kind === "new" ? t("ui.benchUi.create") : t("ui.benchUi.call")}
      onCancel={() => (dialog = undefined)}
      onSubmit={(n, a, texts) => submit(req, n, a, texts)}
    />
  {/if}
</div>

<style>
  .bench {
    display: contents;
  }
  .anchor {
    position: relative;
    flex: none;
    display: flex;
    flex-direction: column;
  }
  .bench.hidden {
    display: none;
  }
</style>
