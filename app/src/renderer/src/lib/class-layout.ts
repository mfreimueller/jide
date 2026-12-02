// Layout and arrows of the class diagram (M15 T73). Pure functions; the SVG is drawn by ClassDiagram.svelte.
import type { BoxPos, ClassPositions } from "../../../shared-types/class-positions";
import type { OutlineClass } from "../../../shared-types/outline";

export const BOX_W = 150;
export const BOX_H = 64;
export const GAP_X = 48;
export const GAP_Y = 72;
export const MARGIN = 32;

type Layout = Pick<OutlineClass, "name" | "extends" | "implements">;

/** Names of the superclass and the interfaces that exist in the diagram. */
function parentsOf(c: Layout, names: Set<string>): string[] {
  const all = [...(c.extends ? [c.extends] : []), ...c.implements];
  return [...new Set(all)].filter((p) => p !== c.name && names.has(p));
}

/** 0 for classes without a project superclass/interface, otherwise one below the lowest parent. Cycles cannot loop. */
export function layers(classes: Layout[]): Map<string, number> {
  const names = new Set(classes.map((c) => c.name));
  const parents = new Map(classes.map((c) => [c.name, parentsOf(c, names)]));
  const result = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (n: string): number => {
    const known = result.get(n);
    if (known !== undefined) return known;
    if (visiting.has(n)) return 0; // inheritance cycle (invalid code): cut it here
    visiting.add(n);
    let d = 0;
    for (const p of parents.get(n) ?? []) d = Math.max(d, depth(p) + 1);
    visiting.delete(n);
    result.set(n, d);
    return d;
  };
  for (const c of classes) depth(c.name);
  return result;
}

function overlaps(a: BoxPos, placed: Iterable<BoxPos>): boolean {
  for (const b of placed) {
    if (Math.abs(a.x - b.x) < BOX_W + GAP_X / 2 && Math.abs(a.y - b.y) < BOX_H + GAP_Y / 4) return true;
  }
  return false;
}

/**
 * Positions for every class. Classes in `fixed` (stored or placed earlier) keep their position; the others are
 * placed in rows by inheritance depth (superclasses above), starting below their parents and sliding right
 * to the first free spot, so boxes never overlap. Same input = same output.
 */
export function layoutClasses(classes: OutlineClass[], fixed: ClassPositions = {}): ClassPositions {
  const layer = layers(classes);
  const names = new Set(classes.map((c) => c.name));
  const result: ClassPositions = {};
  for (const c of classes) {
    const f = fixed[c.name];
    if (f) result[c.name] = { x: f.x, y: f.y };
  }
  const order = classes
    .filter((c) => !result[c.name])
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (layer.get(a.c.name) ?? 0) - (layer.get(b.c.name) ?? 0) || a.i - b.i);
  for (const { c } of order) {
    const row = layer.get(c.name) ?? 0;
    const y = MARGIN + row * (BOX_H + GAP_Y);
    const placedParents = parentsOf(c, names)
      .map((p) => result[p])
      .filter((p): p is BoxPos => !!p);
    let x =
      placedParents.length > 0
        ? Math.round(placedParents.reduce((s, p) => s + p.x, 0) / placedParents.length)
        : MARGIN;
    x = Math.max(MARGIN, x);
    const spot = { x, y };
    for (let guard = 0; guard < 1000 && overlaps(spot, Object.values(result)); guard++) spot.x += BOX_W + GAP_X;
    result[c.name] = spot;
  }
  return result;
}

/** Size of the area that holds all boxes (with a margin), at least the given minimum. */
export function diagramSize(positions: ClassPositions, minW = 0, minH = 0): { width: number; height: number } {
  let w = 0;
  let h = 0;
  for (const p of Object.values(positions)) {
    w = Math.max(w, p.x + BOX_W + MARGIN);
    h = Math.max(h, p.y + BOX_H + MARGIN);
  }
  return { width: Math.max(w, minW), height: Math.max(h, minH) };
}

export type ArrowKind = "uses" | "extends";
export interface Arrow {
  key: string;
  from: string;
  to: string;
  kind: ArrowKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Where the line from the centre of a box towards (tx, ty) leaves the box. */
function edgePoint(box: BoxPos, tx: number, ty: number): { x: number; y: number } {
  const cx = box.x + BOX_W / 2;
  const cy = box.y + BOX_H / 2;
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const s = Math.min(dx === 0 ? Infinity : BOX_W / 2 / Math.abs(dx), dy === 0 ? Infinity : BOX_H / 2 / Math.abs(dy));
  return { x: cx + dx * s, y: cy + dy * s };
}

/**
 * One arrow per relation: "erbt von" (extends and implements look the same) and "benutzt". A class that
 * inherits from another is not also drawn as using it. Two classes that use each other get arrows side by side.
 */
export function arrows(classes: OutlineClass[], positions: ClassPositions): Arrow[] {
  const names = new Set(classes.map((c) => c.name));
  const rels: { from: string; to: string; kind: ArrowKind }[] = [];
  const inherits = new Set<string>();
  for (const c of classes) {
    for (const p of parentsOf(c, names)) {
      rels.push({ from: c.name, to: p, kind: "extends" });
      inherits.add(`${c.name}>${p}`);
    }
  }
  for (const c of classes) {
    for (const u of new Set(c.uses)) {
      if (u === c.name || !names.has(u) || inherits.has(`${c.name}>${u}`)) continue;
      rels.push({ from: c.name, to: u, kind: "uses" });
    }
  }
  const pairs = new Set(rels.map((r) => `${r.from}>${r.to}`));
  const out: Arrow[] = [];
  for (const r of rels) {
    const a = positions[r.from];
    const b = positions[r.to];
    if (!a || !b) continue;
    const acx = a.x + BOX_W / 2;
    const acy = a.y + BOX_H / 2;
    const bcx = b.x + BOX_W / 2;
    const bcy = b.y + BOX_H / 2;
    // opposite arrows between the same two boxes are moved apart by 6 px
    let ox = 0;
    let oy = 0;
    if (pairs.has(`${r.to}>${r.from}`)) {
      const len = Math.hypot(bcx - acx, bcy - acy) || 1;
      ox = (-(bcy - acy) / len) * 6;
      oy = ((bcx - acx) / len) * 6;
    }
    const p1 = edgePoint(a, bcx, bcy);
    const p2 = edgePoint(b, acx, acy);
    out.push({
      key: `${r.kind}:${r.from}>${r.to}`,
      from: r.from,
      to: r.to,
      kind: r.kind,
      x1: p1.x + ox,
      y1: p1.y + oy,
      x2: p2.x + ox,
      y2: p2.y + oy
    });
  }
  return out;
}
