import { expect, test } from 'vitest';
import { RoomSolver } from './solve';
import { StillSweep } from './still';
import type { CameraFrameEvent, CameraPeak, Vec3 } from './types';

let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const g = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
interface Faults { lag?: number; miss?: number; shine?: boolean; hand?: number; hidden?: string; tilt?: number }
/** Looks down at the pods from in front. Lights change late, some frames miss one, the hand wobbles, a shiny floor mirrors one. */
function room(pods: Vec3[], f: Faults = {}, secs = 60) {
  const ids = pods.map((_, i) => `pod-${i + 1}`), st = new StillSweep(ids), solver = new RoomSolver(), eye = { x: 0, y: 1.5, z: 1.6 }, hot = new Map(ids.map((id) => [id, [{ t: -1e9, on: true }]])), stuck = pods.map(() => g()), order: string[] = [], missed = new Set<string>();
  let was: string | null = null, t = 0;
  const seeAt = (p: Vec3, cam: Vec3) => { const a = 0.75, x = p.x - cam.x, y = p.y - cam.y, z = cam.z - p.z, d = z * Math.cos(a) - y * Math.sin(a), up = y * Math.cos(a) + z * Math.sin(a); return { u: 0.5 + (x / d) * 1.35, v: 0.5 - (up / d) * 0.61 }; };
  for (; t < secs * 1000 && st.stage !== 'done'; t += 60 + Math.floor(rnd() * 15)) {
    const h = f.hand ?? 0.004, cam = { x: eye.x + g() * h, y: eye.y + g() * h, z: eye.z + g() * h }, peaks: CameraPeak[] = [{ u: 0.9, v: 0.1, luma: 250, chroma: 0.02, world: { x: 1, y: 2, z: -3 }, source: 'plane' }];
    pods.forEach((p, i) => {
      const on = hot.get(ids[i])!.filter((x) => x.t <= t).at(-1)!.on; if (!on && f.hidden !== ids[i]) return; if (rnd() < (f.miss ?? 0.03)) return;
      const d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), k = 1 + (0.03 * stuck[i] * 0.4 * d + g() * 0.008 * d) / d;
      peaks.push({ ...seeAt(p, cam), luma: 235, chroma: 0.8, source: 'depth', world: { x: cam.x + (p.x - cam.x) * k, y: cam.y + (p.y - cam.y) * k, z: cam.z + (p.z - cam.z) * k } });
      if (f.shine && i === 0) { const m = { ...p, x: p.x + 0.22, z: p.z - 0.2 }; peaks.push({ ...seeAt(m, cam), luma: 160, chroma: 0.4, source: 'depth', world: m }); }
    });
    const ev: CameraFrameEvent = { tMs: t, tracking: 'tracking', reason: 'none', camera: { ...eye, yaw: 0 }, peaks: peaks.sort(() => rnd() - 0.5), projected: st.lights.map((l) => { const s = seeAt(l.at, cam); return { id: l.id, u: s.u + 0.01, v: s.v - 0.02, inFront: true, distM: 2 }; }) };
    solver.frame(ev); st.frame(ev); if (st.missed) missed.add(st.missed);
    if (st.dark !== was) { const late = (f.lag ?? 90) * (0.7 + rnd() * 0.6); if (was) hot.get(was)!.push({ t: t + late, on: true }); if (st.dark) { hot.get(st.dark)!.push({ t: t + late, on: false }); order.push(st.dark); } was = st.dark; }
  }
  const right = st.lights.filter((l) => l.pod).every((l) => { const p = pods[ids.indexOf(l.pod!)]; return Math.hypot(l.at.x - p.x, l.at.z - p.z) < 0.09; });
  for (const l of st.lights) if (l.pod) solver.pin(l.pod, l.at);
  const now = st.stage === 'done' ? solver.solve() : null, off: number[] = [];
  if (now) for (let i = 0; i < pods.length; i++) for (let j = 0; j < i; j++) off.push(100 * Math.abs(now.between(ids[i], ids[j])!.metres - Math.hypot(pods[i].x - pods[j].x, pods[i].y - pods[j].y, pods[i].z - pods[j].z)));
  return { st, missed, right, secs: t / 1000, off, order, named: st.lights.filter((l) => l.pod).length };
}
const row: Vec3[] = [0, 1, 2, 3].map((i) => ({ x: 0.02 * i, y: 0.035, z: 0.3 - 0.19 * i })), spread = (n: number): Vec3[] => Array.from({ length: n }, (_, i) => ({ x: -0.6 + (i % 3) * 0.6 + rnd() * 0.15, y: 0.035, z: 0.3 - Math.floor(i / 3) * 0.9 - rnd() * 0.2 }));

test('four pods in a row 19 cm apart, like his: each blink finds the right one', () => {
  let slow = 0; const off: number[] = [];
  for (let i = 0; i < 60; i++) { const r = room(row); expect(r.st.stage).toBe('done'); expect(r.right).toBe(true); slow = Math.max(slow, r.secs); off.push(...r.off); }
  console.log('slowest', slow.toFixed(1), 's, average gap error', (off.reduce((a, b) => a + b) / off.length).toFixed(1), 'cm'); expect(slow).toBeLessThan(16);
});
test('never names the wrong pod: slow Bluetooth, missed frames, a wobbly hand and a shiny floor', () => {
  let done = 0, wrong = 0; const all: Faults[] = [{ lag: 250 }, { miss: 0.12 }, { hand: 0.009 }, { shine: true }, { lag: 200, miss: 0.08, hand: 0.007, shine: true }];
  for (const f of all) for (let i = 0; i < 40; i++) { const r = room(spread(2 + (i % 4)), f); if (r.st.stage === 'done') done++; if (!r.right) wrong++; }
  console.log('finished', done, 'of', all.length * 40, 'wrong', wrong); expect(wrong).toBe(0); expect(done).toBeGreaterThan(all.length * 40 * 0.95);
});
test('a pod that never seems to blink is reported, not guessed', () => { const r = room(row, { hidden: 'pod-3' }, 14); expect(r.st.stage).not.toBe('done'); expect([...r.missed]).toEqual(['pod-3']); });
test('it waits until every pod is in the picture', () => { const st = new StillSweep(['a', 'b']); for (let t = 0; t < 5000; t += 65) st.frame({ tMs: t, tracking: 'tracking', reason: 'none', camera: { x: 0, y: 1, z: 0, yaw: 0 }, peaks: [{ u: 0.5, v: 0.5, luma: 240, chroma: 0.8, source: 'depth', world: { x: 0, y: 0, z: -1 } }] }); expect(st.stage).toBe('looking'); expect(st.seen).toBe(1); });
test('a pod that drops out is left out, and the rest still finish', () => { const st = new StillSweep(['a', 'b']); st.drop('a'); expect(st.stage).toBe('looking'); st.drop('b'); expect(st.stage).toBe('done'); });
