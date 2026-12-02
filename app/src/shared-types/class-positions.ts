// Positions of the class boxes in the diagram (M15 T73). Only on this laptop (userData), never in a hand-in.

export interface BoxPos {
  x: number;
  y: number;
}
/** Class name -> top-left corner of its box. */
export type ClassPositions = Record<string, BoxPos>;

const MAX_COORD = 100_000;
const MAX_CLASSES = 500;

/** Only keeps well-formed entries (the store is plain JSON on disk, the IPC argument comes from the page). */
export function cleanPositions(raw: unknown): ClassPositions {
  const out: ClassPositions = {};
  if (!raw || typeof raw !== "object") return out;
  let n = 0;
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= MAX_CLASSES) break;
    const p = v as { x?: unknown; y?: unknown } | null;
    if (!p || typeof p.x !== "number" || typeof p.y !== "number") continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > MAX_COORD || Math.abs(p.y) > MAX_COORD) continue;
    out[name] = { x: Math.round(p.x), y: Math.round(p.y) };
    n++;
  }
  return out;
}

/** Positions of classes that no longer exist are dropped. */
export function prunePositions(positions: ClassPositions, existing: Iterable<string>): ClassPositions {
  const keep = new Set(existing);
  const out: ClassPositions = {};
  for (const [name, p] of Object.entries(positions)) if (keep.has(name)) out[name] = p;
  return out;
}
