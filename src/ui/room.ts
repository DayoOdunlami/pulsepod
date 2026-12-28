import { travelled, type Layout } from '../measure';
import type { DrillMode, SessionRecord } from '../domain/drills';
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

// Games where one person runs from light to light. In the others the distance would belong to nobody.
const CHASES: DrillMode[] = ['speed_reflex', 'route', 'home_base', 'go_no_go', 'color_hunt', 'survival'];
export function howFar(s: SessionRecord) {
  const c = now && CHASES.includes(s.mode) ? travelled(s, now) : null;
  if (now && c && c.metres > 0 && c.perSecond > 0) { s.covered = c; s.podLayoutId = now.id; }
}
