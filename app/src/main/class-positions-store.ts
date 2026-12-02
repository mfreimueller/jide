import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cleanPositions, type ClassPositions } from "../shared-types/class-positions";

/**
 * userData/class-positions.json: `{ "<account key>": { "<exercise id>": { "<class>": { "x": 0, "y": 0 } } } }`.
 * Positions of the class boxes of the diagram (T73), only on this laptop and per account like the hidden
 * exercises (hidden-store.ts). Written atomically.
 */
export class ClassPositionStore {
  private data: Record<string, Record<string, ClassPositions>> | undefined;

  constructor(
    private readonly file: string,
    /** Account key of the current session (see accountKey in hidden-store.ts). */
    private readonly account: () => string
  ) {}

  private load(): Record<string, Record<string, ClassPositions>> {
    if (!this.data) {
      this.data = {};
      try {
        const raw = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
        if (raw && typeof raw === "object") {
          for (const [acc, exercises] of Object.entries(raw as Record<string, unknown>)) {
            const mine: Record<string, ClassPositions> = {};
            if (exercises && typeof exercises === "object") {
              for (const [id, p] of Object.entries(exercises as Record<string, unknown>)) mine[id] = cleanPositions(p);
            }
            this.data[acc] = mine;
          }
        }
      } catch {
        /* missing or broken file: no stored positions */
      }
    }
    return this.data;
  }

  get(id: unknown): ClassPositions {
    if (typeof id !== "string" || !id) return {};
    return { ...(this.load()[this.account()]?.[id] ?? {}) };
  }

  /** Replaces the positions of one exercise. Returns what was stored, undefined for a bad id. */
  set(id: unknown, positions: unknown): ClassPositions | undefined {
    if (typeof id !== "string" || !id) return undefined;
    const clean = cleanPositions(positions);
    const all = this.load();
    const mine = { ...(all[this.account()] ?? {}) };
    if (Object.keys(clean).length === 0) delete mine[id];
    else mine[id] = clean;
    all[this.account()] = mine;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(all), "utf8");
    renameSync(tmp, this.file);
    return { ...clean };
  }
}
