import type { DebugFrame, DebugNotYet, DebugVariable } from "../../../shared-types/debug";
import { childPath, frameKey, isChanged, isExpandable, newSnapshot, signature, type VarsSnapshot } from "./vars-state";

/** One row of the table; children are loaded when the row is opened. */
export class VarNode {
  expanded = $state(false);
  loading = $state(false);
  /** The last `expand` was refused (the run moved on): quiet, the row just stays closed. */
  failed = $state(false);
  children = $state.raw<VarNode[]>([]);
  /** Array elements after the loaded ones. */
  more = $state(0);
  loadingMore = $state(false);

  constructor(
    readonly v: DebugVariable,
    readonly path: string,
    readonly depth: number,
    readonly changed: boolean
  ) {}
}

/** Re-opening what was open before costs one call per row; a cap keeps a step in a deep structure fast. */
const RESTORE_BUDGET = 40;

/**
 * Variables of the paused frame (the Variablen tab): loads them from the agent on every pause, opens objects and
 * arrays lazily, remembers what was open and what each frame showed to highlight changes. Refs are valid only until
 * the next resume, so every answer is dropped when a newer load (or `reset`) happened meanwhile.
 */
export class VarsModel {
  status = $state<"idle" | "loading" | "ready" | "error">("idle");
  roots = $state.raw<VarNode[]>([]);
  notYet = $state.raw<DebugNotYet[]>([]);
  /** Some row is highlighted: the legend is shown. */
  anyChanged = $state(false);

  private token = 0;
  /** What was open per frame, kept across pauses. */
  private readonly open = new Map<string, Set<string>>();
  private readonly snaps = new Map<string, { seq: number; prev: VarsSnapshot | undefined; cur: VarsSnapshot }>();
  private cur: VarsSnapshot = newSnapshot();
  private prev: VarsSnapshot | undefined;
  private key = "";

  /** The program runs again (or ended): drop everything that holds refs. */
  reset(): void {
    this.token++;
    this.status = "idle";
    this.key = "";
    this.roots = [];
    this.notYet = [];
    this.anyChanged = false;
  }

  /** Forget the history (new run). */
  clearHistory(): void {
    this.reset();
    this.open.clear();
    this.snaps.clear();
  }

  async load(seq: number, frames: readonly DebugFrame[], index: number): Promise<void> {
    const f = frames[index];
    if (!f) return this.reset();
    const token = ++this.token;
    const key = frameKey(frames, index);
    if (this.key !== key) {
      // another frame: do not show the old rows under the new header (the same frame at the next pause keeps its rows until the new ones arrive)
      this.roots = [];
      this.notYet = [];
      this.status = "loading";
    }
    // history: what the same frame showed at the last pause that displayed it; reloading the same pause keeps that baseline
    const old = this.snaps.get(key);
    const prev = old && old.seq === seq ? old.prev : old?.cur;
    const cur = newSnapshot();
    this.snaps.set(key, { seq, prev, cur });
    this.key = key;
    this.prev = prev;
    this.cur = cur;
    this.anyChanged = false;

    let r;
    try {
      r = await window.jide.debug.variables(index);
    } catch {
      r = { ok: false as const, message: "" };
    }
    if (token !== this.token) return;
    if (!r.ok) {
      this.roots = [];
      this.notYet = [];
      this.status = "error";
      return;
    }
    const roots = r.vars.map((v) => this.make(v, v.name, "", 0));
    this.roots = roots;
    this.notYet = r.notYet;
    this.status = "ready";
    await this.restore(roots, token, { left: RESTORE_BUDGET });
  }

  private make(v: DebugVariable, path: string, parent: string, depth: number): VarNode {
    const sig = signature(v);
    const changed = isChanged(this.prev, path, parent, sig);
    this.cur.sigs.set(path, sig);
    if (changed) this.anyChanged = true;
    return new VarNode(v, path, depth, changed);
  }

  /** Opens again what was open at the previous pause. */
  private async restore(nodes: VarNode[], token: number, budget: { left: number }): Promise<void> {
    const wanted = this.open.get(this.key);
    if (!wanted) return;
    for (const n of nodes) {
      if (token !== this.token) return;
      if (!wanted.has(n.path) || !isExpandable(n.v) || budget.left <= 0) continue;
      budget.left--;
      await this.openNode(n, token);
      if (n.expanded) await this.restore(n.children, token, budget);
    }
  }

  async toggle(n: VarNode): Promise<void> {
    if (!isExpandable(n.v)) return;
    const wanted = this.open.get(this.key) ?? new Set<string>();
    this.open.set(this.key, wanted);
    if (n.expanded) {
      n.expanded = false;
      wanted.delete(n.path);
      this.cur.expanded.delete(n.path);
      return;
    }
    if (n.loading) return;
    wanted.add(n.path);
    await this.openNode(n, this.token);
  }

  private async openNode(n: VarNode, token: number): Promise<void> {
    if (n.v.ref === undefined) return;
    n.loading = true;
    n.failed = false;
    try {
      const r = await window.jide.debug.expand(n.v.ref, 0);
      if (token !== this.token) return;
      if (!r.ok) {
        n.failed = true;
        return;
      }
      this.cur.expanded.add(n.path);
      n.children = r.vars.map((c) => this.make(c, childPath(n.path, c.name), n.path, n.depth + 1));
      n.more = r.more;
      n.expanded = true;
    } catch {
      if (token === this.token) n.failed = true;
    } finally {
      if (token === this.token) n.loading = false;
    }
  }

  /** "… N weitere": appends the next page of an array. */
  async loadMore(n: VarNode): Promise<void> {
    if (n.v.ref === undefined || n.loadingMore || n.more <= 0) return;
    const token = this.token;
    n.loadingMore = true;
    try {
      const r = await window.jide.debug.expand(n.v.ref, n.children.length);
      if (token !== this.token) return;
      if (!r.ok) {
        n.failed = true;
        return;
      }
      n.children = [...n.children, ...r.vars.map((c) => this.make(c, childPath(n.path, c.name), n.path, n.depth + 1))];
      n.more = r.more;
    } catch {
      if (token === this.token) n.failed = true;
    } finally {
      if (token === this.token) n.loadingMore = false;
    }
  }
}
