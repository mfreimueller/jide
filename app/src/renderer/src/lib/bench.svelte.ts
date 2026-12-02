import type { BenchArg, BenchFail, BenchObject, BenchState, BenchValue } from "../../../shared-types/bench";
import type { OutlineMember } from "../../../shared-types/outline";
import type { LiveCompiler } from "./problems.svelte";
import type { EditorSession } from "./session.svelte";

import { benchDisabledReason } from "./bench-menu";

/** What a dialog needs to know after an action: close, or stay open and show `error`. */
export type ActionResult = { close: true } | { close: false; error: string };

/** The student's code threw or the code did not compile: the Konsole / Probleme tell the story, the dialog can go. */
function shown(r: BenchFail): boolean {
  return r.exception !== undefined || (r.diagnostics?.length ?? 0) > 0;
}

/** An object that a call returned and that is not on the bench (yet). */
export interface ReturnedObject {
  /** `bank1.getKonto(0)` */
  call: string;
  ref: number;
  className: string;
}

/** Client side of the object bench for one exercise: state, actions and what the popups show. */
export class BenchController {
  state = $state.raw<BenchState>({ exerciseId: null, alive: false, busy: false, programRunning: false, objects: [] });
  /** Counts finished bench actions: the inspector re-reads its object when it changes. */
  revision = $state(0);
  returned = $state.raw<ReturnedObject | undefined>(undefined);
  /** Object whose menu is open (shown selected). */
  menuObject = $state<string | undefined>();

  private unsubscribe: () => void;
  private disposed = false;

  constructor(
    private readonly session: EditorSession,
    private readonly problems: LiveCompiler,
    private readonly exerciseId: string,
    private readonly showTab: (tab: "Konsole" | "Probleme") => void,
    /** A program started with Ausführen runs in this window. */
    private readonly programRunning: () => boolean
  ) {
    this.unsubscribe = window.jide.bench.onEvent((e) => {
      if (e.kind === "state") this.setState(e.state);
    });
    void window.jide.bench.getState().then((s) => !this.disposed && this.setState(s));
  }

  private setState(s: BenchState): void {
    this.state = s;
    if (!this.mine) this.returned = undefined;
  }

  /** A derived value: dependents (the inspector) only re-run when it flips, not on every state event. */
  private mineNow = $derived.by(() => this.state.exerciseId === this.exerciseId && this.state.alive);

  private get mine(): boolean {
    return this.mineNow;
  }

  /** The bench JVM of this exercise runs. */
  get alive(): boolean {
    return this.mine;
  }

  /** The objects of this exercise's bench. */
  get objects(): BenchObject[] {
    return this.mine ? this.state.objects : [];
  }

  /** Why bench actions are not possible right now (tooltip), or undefined. */
  get disabledReason(): string | undefined {
    return benchDisabledReason(this.programRunning() || this.state.programRunning, this.state.busy);
  }

  files() {
    return { exerciseId: this.exerciseId, files: this.session.fileContents().map((f) => ({ path: f.path, content: f.content })) };
  }

  private fail(r: BenchFail): ActionResult {
    if (r.diagnostics && r.diagnostics.length > 0) {
      this.problems.setFromRun(r.diagnostics);
      this.showTab("Probleme");
    } else if (r.exception) this.showTab("Konsole");
    return shown(r) ? { close: true } : { close: false, error: r.message };
  }

  private done(): void {
    this.revision++;
    this.showTab("Konsole");
  }

  async create(className: string, member: OutlineMember, name: string, args: BenchArg[], argTexts: string[]): Promise<ActionResult> {
    await this.session.flush();
    const r = await window.jide.bench.new({
      ...this.files(),
      className,
      paramTypes: member.params.map((p) => p.type),
      paramNames: member.params.map((p) => p.name),
      args,
      argTexts,
      name
    });
    if (!r.ok) return this.fail(r);
    this.done();
    return { close: true };
  }

  /** `target`: object name, or a class name for a static method. */
  async call(target: { object: string } | { className: string }, member: OutlineMember, args: BenchArg[], argTexts: string[]): Promise<ActionResult> {
    await this.session.flush();
    const r = await window.jide.bench.call({
      ...this.files(),
      target,
      method: member.name,
      paramTypes: member.params.map((p) => p.type),
      paramNames: member.params.map((p) => p.name),
      args,
      argTexts
    });
    if (!r.ok) return this.fail(r);
    this.done();
    const v: BenchValue | undefined = r.value;
    if (v?.kind === "ref") {
      const onBench = this.objects.find((o) => o.ref === v.ref);
      if (!onBench) {
        const who = "object" in target ? target.object : target.className;
        this.returned = { call: `${who}.${member.name}(${argTexts.join(", ")})`, ref: v.ref, className: v.className };
      }
    }
    return { close: true };
  }

  /** "Auf Objektbank legen". Returns an error text or undefined. */
  async keep(ref: number, name: string): Promise<string | undefined> {
    const r = await window.jide.bench.keep(ref, name);
    if (!r.ok) return r.message;
    this.returned = undefined;
    this.done();
    return undefined;
  }

  async remove(name: string): Promise<void> {
    await window.jide.bench.remove(name);
    this.revision++;
  }

  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
  }
}
