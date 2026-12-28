import { expect, test } from 'vitest';
import { averageSightings } from './geometry';
import { RoomSolver } from './solve';
import type { CameraFrameEvent, Sighting } from './types';

let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
type V = [number, number, number];
let TOP = 0.035; // the light sits above the floor, so a floor reading lands behind it

/** A pretend walk with the faults a real phone has: drift, rough range, pod height, and now and then a wild reading. */
function walk(n: number, keepLit: boolean) {
  TOP = 0.02 + rnd() * 0.03;
  const pods = Array.from({ length: n }, (_, i): V => { const a = (i / n) * 2 * Math.PI + rnd() * 0.5, r = 1.4 + rnd() * 1.3; return [r * Math.cos(a), TOP, r * Math.sin(a)]; });
  const s = new RoomSolver(), old: Sighting[][] = pods.map(() => []), drift: V = [0, 0, 0]; let t = 0, cam: V = [0, 1.4, 3.6], rough = pods.map(() => 0), lit: number[] = [];
  const frame = (look: V, on: number[]) => {
    const step = 0.03, d = Math.hypot(look[0] - cam[0], look[2] - cam[2]); const was: V = [...cam];
    if (d > 1.7) cam = [cam[0] + ((look[0] - cam[0]) / d) * step, 1.4 + 0.05 * Math.sin(t / 300), cam[2] + ((look[2] - cam[2]) / d) * step];
    const moved = Math.hypot(cam[0] - was[0], cam[2] - was[2]); for (const k of [0, 2]) drift[k] += g() * 0.012 * Math.sqrt(moved * 1); drift[1] += g() * 0.004 * Math.sqrt(moved);
    if (t % 910 === 0) rough = pods.map(() => g());
    const yaw = Math.atan2(look[0] - cam[0], look[2] - cam[2]);
    const seen = on.filter((i) => { const a = Math.atan2(pods[i][0] - cam[0], pods[i][2] - cam[2]) - yaw; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.5; });
    const at = seen.map((i): V => { const p = pods[i], u = p.map((v, k) => v - cam[k]) as V, l = Math.hypot(...u), past = TOP / (cam[1] / l) + rough[i] * 0.02 * l + g() * 0.01 * l + (rnd() < 0.02 ? 0.3 : 0); return u.map((v, k) => cam[k] + v * (1 + past / l) + g() * 0.004 * l + drift[k]) as V; });
    const ev: CameraFrameEvent = { tMs: t, tracking: 'tracking', reason: 'none', camera: { x: cam[0] + drift[0], y: cam[1] + drift[1], z: cam[2] + drift[2], yaw }, peaks: at.map(([x, y, z]) => ({ u: 0.5, v: 0.5, luma: 230, chroma: 0.8, world: { x, y, z }, source: 'plane', distM: 2 })) };
    s.frame(ev); t += 65; return seen.map((i, k) => [i, at[k]] as const);
  };
  for (let i = 0; i < n; i++) {
    for (let f = 0; f < 30; f++) frame(pods[i], lit);
    for (let f = 0; f < 34; f++) for (const [k, [x, y, z]] of frame(pods[i], [...lit, i])) if (k === i) old[i].push({ x, y, z, source: 'plane', distM: 2, tMs: t });
    const a = averageSightings(old[i])!; s.pin(String(i), a);
    if (keepLit) { lit = [...new Set([0, i - 1, i])].filter((k) => k >= 0); s.setLit(lit.map(String)); }
  }
  if (keepLit) { lit = pods.map((_, i) => i).slice(0, 5); s.setLit(lit.map(String)); for (let f = 0; f < 120; f++) frame([Math.sin(f / 19) * 1.5, 0, 0], lit); }
  const was = old.map((o) => averageSightings(o)!), now = s.solve()!, off: number[] = [], offOld: number[] = [], within: number[] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    const true_ = Math.hypot(...pods[i].map((v, k) => v - pods[j][k])), b = now.between(String(i), String(j))!, e = 100 * Math.abs(b.metres - true_);
    off.push(e); within.push(e <= 2 * b.sureCm ? 1 : 0); offOld.push(100 * Math.abs(Math.hypot(was[i].x - was[j].x, was[i].y - was[j].y, was[i].z - was[j].z) - true_));
  }
  return { off, offOld, within };
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)];

test('crossing every look beats one look per pod, and says honestly how sure it is', () => {
  const r = Array.from({ length: 40 }, () => walk(6, true)), off = r.flatMap((x) => x.off), old = r.flatMap((x) => x.offOld), within = mean(r.flatMap((x) => x.within));
  console.log(`before: average ${mean(old).toFixed(1)} cm, worst 5% ${p95(old).toFixed(1)}. now: average ${mean(off).toFixed(1)} cm, worst 5% ${p95(off).toFixed(1)}. inside its own margin ${(within * 100).toFixed(0)}%`);
  expect(mean(off)).toBeLessThan(mean(old) * 0.65); expect(within).toBeGreaterThan(0.9);
});
test('it is quick enough to run while he walks', () => {
  const s = new RoomSolver(); let t = 0; const pods = Array.from({ length: 8 }, (_, i): V => [i % 4, 0, i >> 2]);
  const f = () => { s.frame({ tMs: (t += 65), tracking: 'tracking', reason: 'none', camera: { x: Math.sin(t / 5000), y: 1.4, z: 2, yaw: 0 }, peaks: pods.slice(0, 5).map(([x, y, z]) => ({ u: 0, v: 0, luma: 1, chroma: 1, world: { x: x + g() * 0.01, y, z }, source: 'plane' })) }); };
  f(); pods.forEach(([x, y, z], i) => s.pin(String(i), { x, y, z })); s.setLit(['0', '1', '2', '3', '4']); for (let i = 0; i < 2700; i++) f();
  const a = performance.now(); s.solve(); const ms = performance.now() - a; console.log('three minute walk solves in ms', Math.round(ms)); expect(ms).toBeLessThan(1200);
});
