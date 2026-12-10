import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { cleanBreakpointLines, type BreakpointMap } from "../shared-types/debug";
import { isPreviewId } from "./preview";

const MAX_FILES = 100;
const MAX_PATH_LENGTH = 300;

/** Keeps well-formed entries only (the store is plain JSON on disk, the IPC arguments come from the page). */
export function cleanBreakpointMap(raw: unknown): BreakpointMap {
  const out: BreakpointMap = {};
  if (!raw || typeof raw !== "object") return out;
  let n = 0;
  for (const [file, lines] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_FILES) break;
    if (!file || file.length > MAX_PATH_LENGTH) continue;
    const clean = cleanBreakpointLines(lines);
    if (clean.length === 0) continue;
    out[file] = clean;
    n++;
  }
  return out;
}

/**
 * userData/breakpoints.json: `{ "<account key>": { "<exercise id>": { "<file path>": [7, 13] } } }`.
 * Breakpoints of the debugger (M23), only on this laptop and per account like the hidden exercises (hidden-store.ts);
 * never part of a hand-in. `file` null (exam mode: userData is a temporary folder): kept in memory only.
 * Written atomically.
 */
export class BreakpointStore {
  private data: Record<string, Record<string, BreakpointMap>> | undefined;
  /** Breakpoints of the teacher preview (`preview_<random>`): in memory only, never written to the file. */
  private readonly preview = new Map<string, BreakpointMap>();

  constructor(
    private readonly file: string | null,
    /** Account key of the current session (see accountKey in hidden-store.ts). */
    private readonly account: () => string
  ) {}

  private load(): Record<string, Record<string, BreakpointMap>> {
    if (!this.data) {
      this.data = {};
      if (this.file) {
        try {
          const raw = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
          if (raw && typeof raw === "object") {
            for (const [acc, exercises] of Object.entries(raw as Record<string, unknown>)) {
              const mine: Record<string, BreakpointMap> = {};
              if (exercises && typeof exercises === "object") {
                for (const [id, m] of Object.entries(exercises as Record<string, unknown>)) {
                  const clean = cleanBreakpointMap(m);
                  if (Object.keys(clean).length > 0) mine[id] = clean;
                }
              }
              this.data[acc] = mine;
            }
          }
        } catch {
          /* missing or broken file: no stored breakpoints */
        }
      }
    }
    return this.data;
  }

  /** All breakpoints of one exercise (a copy). */
  get(id: unknown): BreakpointMap {
    if (typeof id !== "string" || !id) return {};
    const m = (isPreviewId(id) ? this.preview.get(id) : this.load()[this.account()]?.[id]) ?? {};
    return Object.fromEntries(Object.entries(m).map(([f, lines]) => [f, [...lines]]));
  }

  /** Replaces the lines of one file (empty: removes it). Returns all breakpoints of the exercise; undefined for a bad id or file. */
  setFile(id: unknown, file: unknown, lines: unknown): BreakpointMap | undefined {
    if (typeof id !== "string" || !id) return undefined;
    if (typeof file !== "string" || !file || file.length > MAX_PATH_LENGTH) return undefined;
    const clean = cleanBreakpointLines(lines);
    if (isPreviewId(id)) {
      const exercise = { ...(this.preview.get(id) ?? {}) };
      if (clean.length === 0) delete exercise[file];
      else if (file in exercise || Object.keys(exercise).length < MAX_FILES) exercise[file] = clean;
      if (Object.keys(exercise).length === 0) this.preview.delete(id);
      else this.preview.set(id, exercise);
      return this.get(id);
    }
    const all = this.load();
    const account = this.account();
    const mine = { ...(all[account] ?? {}) };
    const exercise = { ...(mine[id] ?? {}) };
    if (clean.length === 0) delete exercise[file];
    else if (file in exercise || Object.keys(exercise).length < MAX_FILES) exercise[file] = clean;
    if (Object.keys(exercise).length === 0) delete mine[id];
    else mine[id] = exercise;
    all[account] = mine;
    this.save(all);
    return this.get(id);
  }

  private save(all: Record<string, Record<string, BreakpointMap>>): void {
    if (!this.file) return;
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(all), "utf8");
    renameSync(tmp, this.file);
  }
}
