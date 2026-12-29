import type { CameraPeak, ProjectedTarget } from './types';

/** Where to draw a number, as a share of the whole camera picture. */
export type Shift = { u: number; v: number };

/**
 * Which light in the picture belongs to which spot. A moving hand and a small error shift every spot the same way, and with pods
 * close together that shift can be most of the way to the next pod. So first find the one shift that puts the most spots on lights,
 * preferring the one nearest to `last`, and only then pair them, nearest first and never shared.
 * The picture is taller than it is wide, so `aspect` lets it measure both ways in heights.
 */
export function pairUp(projected: ProjectedTarget[], peaks: CameraPeak[], lit: ReadonlySet<string>, aspect = 0.45, last: Shift = { u: 0, v: 0 }): Map<string, CameraPeak> {
  const far = (a: Shift, b: Shift) => Math.hypot((a.u - b.u) * aspect, a.v - b.v), seen = projected.filter((t) => t.inFront), mine = seen.filter((t) => lit.has(t.id)), lights = peaks.filter((p) => p.chroma >= 0.25);
  const reach = new Map(seen.map((t) => [t.id, Math.min(0.05, 0.4 * Math.min(1, ...seen.filter((o) => o.id !== t.id).map((o) => far(o, t))))]));
  const match = (s: Shift) => {
    const out = new Map<string, CameraPeak>(), used = new Set<number>(); let off = 0;
    const pairs = mine.flatMap((t) => lights.map((p, i) => ({ t, i, d: far({ u: t.u + s.u, v: t.v + s.v }, p) })).filter((x) => x.d < reach.get(t.id)!)).sort((a, b) => a.d - b.d);
    for (const { t, i, d } of pairs) if (!out.has(t.id) && !used.has(i)) { out.set(t.id, lights[i]); used.add(i); off += d; }
    return { out, cost: off + far(s, last) };
  };
  let best = match(last);
  for (const t of mine) for (const p of lights) {
    const s = { u: p.u - t.u, v: p.v - t.v };
    if (far(s, { u: 0, v: 0 }) > 0.08) continue;
    const m = match(s);
    if (m.out.size > best.out.size || (m.out.size === best.out.size && m.cost < best.cost)) best = m;
  }
  return best.out;
}
const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0;
/** The shift most spots share. */
export const common = (shifts: Shift[]): Shift => ({ u: middle(shifts.map((s) => s.u)), v: middle(shifts.map((s) => s.v)) });

/**
 * Puts each number on its light. The worked out position is a few centimetres off, and the light's own middle is right there in the
 * same picture. `shifts` remembers how far that moved it, so it stays put for the moments its light is missed.
 */
export function onLights(projected: ProjectedTarget[], peaks: CameraPeak[], lit: ReadonlySet<string>, shifts: Map<string, Shift>, aspect = 0.45): ProjectedTarget[] {
  const mine = pairUp(projected, peaks, lit, aspect, common([...shifts.values()]));
  return projected.map((t) => {
    const p = mine.get(t.id), was = shifts.get(t.id);
    if (p) { const u = p.u - t.u, v = p.v - t.v; shifts.set(t.id, was ? { u: (was.u + u) / 2, v: (was.v + v) / 2 } : { u, v }); }
    const s = shifts.get(t.id);
    return s && t.inFront ? { ...t, u: t.u + s.u, v: t.v + s.v } : t;
  });
}

/** The camera fills the whole screen behind everything, so a tap is a share of that, not of the gap between the bars. */
export function tapInPicture(e: { clientX: number; clientY: number; currentTarget: Element }): Shift {
  const r = (e.currentTarget.closest('.measure-shell') ?? e.currentTarget).getBoundingClientRect(), k = (n: number) => Math.max(0, Math.min(1, n));
  return { u: k((e.clientX - r.left) / r.width), v: k((e.clientY - r.top) / r.height) };
}
