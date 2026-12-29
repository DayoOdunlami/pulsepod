import { travelled, type Layout } from '../measure';
import type { DrillConfig, DrillMode, SessionRecord } from '../domain/drills';
import { keep, settings } from './settings';

// The room the pods are standing in now. Forgotten when the app closes, because by then they may have moved.
let now: Layout | null = null;
export const roomNow = () => now;
export function standIn(l: Layout | null) {
  now = l;
  if (!l || l.pods.length < 2) return;
  // The floor map and every run picture take the true shape of the room.
  const xs = l.pods.map((p) => p.x), zs = l.pods.map((p) => p.z), mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
  const wide = Math.max(0.5, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
  keep({ spots: { ...settings.spots, ...Object.fromEntries(l.pods.map((p): [string, [number, number]] => [p.id, [0.5 + ((p.x - mid(xs)) / wide) * 0.76, 0.5 + ((p.z - mid(zs)) / wide) * 0.76]])) } });
}

/** How long the bleep test's room is: what he chose for it, or the measured gap between the two pods furthest apart, or what he said last time. */
export function measuredLane(): number | null {
  const p = now?.pods ?? [], far = Math.max(0, ...p.flatMap((a) => p.map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
  return far >= 2.5 ? Math.round(far * 10) / 10 : null;
}
export const laneOf = (d: DrillConfig) => d.room ?? (d.use === 1 ? null : measuredLane()) ?? settings.lane ?? 10;

/** How many pods he puts out for a bleep test: this time, or as he had it last, or all of them. */
export const usingOf = (d: DrillConfig, pods: number) => { const all = pods || settings.have || 4; return Math.max(1, Math.min(d.use ?? settings.using ?? all, all)); };

/** Lumo knows where these pods stand, so a bleep test can go again without asking. */
export const knowsLayout = (d: DrillConfig, ids: string[]) => { const n = usingOf(d, ids.length), laid = settings.laid ?? []; return d.mode === 'bleep' && n > 1 && laid.length === n && laid.every((id) => ids.includes(id)); };

// Games where one person runs from light to light. In the others the distance would belong to nobody.
const CHASES: DrillMode[] = ['speed_reflex', 'route', 'home_base', 'go_no_go', 'color_hunt', 'survival'];
export function howFar(s: SessionRecord) {
  const c = now && CHASES.includes(s.mode) ? travelled(s, now) : null;
  if (now && c && c.metres > 0 && c.perSecond > 0) { s.covered = c; s.podLayoutId = now.id; }
}
