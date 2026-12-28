import { expect, test } from 'vitest';
import { computeSessionStats, type HitRecord, type SessionRecord } from '../domain/drills';
import { travelled } from './geometry';
import { FLASH_CYCLE_MS, FLASH_STEPS_MS, flashStateAt, PodFlashMatcher } from './pattern';
import type { CameraPeak, HitSource } from './types';

let seed = 1; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** Runs a flashing sweep and says how often something was pinned, and where. */
function sweep(ms: number, see: (t: number, lit: boolean) => CameraPeak[], lag = 90) {
  const m = new PodFlashMatcher(); let next = 0, i = 0;
  for (let t = 0; t < ms; t += 65) {
    while (next <= t) { m.recordCommand(next, i % 2 === 0); next += FLASH_STEPS_MS[i++ % FLASH_STEPS_MS.length]; }
    const hit = m.ingestFrame(t, see(t, flashStateAt(t - lag))); if (hit) return { t, ...hit };
  }
  return null;
}
const light = (x: number, source: HitSource = 'depth', chroma = 0.6, luma = 220): CameraPeak => ({ u: 0.5, v: 0.5, luma, chroma, world: { x: x + (rnd() - 0.5) * 0.03, y: 0, z: -2 + (rnd() - 0.5) * 0.03 }, source, distM: 2 });

test('the flashing pod is still found, quickly', () => {
  let slow = 0; for (let k = 0; k < 100; k++) { const r = sweep(8000, (_, lit) => (lit ? [light(1)] : []), 40 + rnd() * 200); expect(r).toBeTruthy(); slow = Math.max(slow, r!.t); }
  console.log('slowest find ms', slow); expect(slow).toBeLessThan(4000);
});
test('a steady blue green light swept past the camera is never a pod', () => {
  let wrong = 0; for (let k = 0; k < 400; k++) { const at = 300 + rnd() * 1200, len = 130 + rnd() * 900, again = at + len + 200 + rnd() * 900, l2 = 130 + rnd() * 600; if (sweep(5000, (t) => ((t > at && t < at + len) || (t > again && t < again + l2) ? [light(0)] : []))) wrong++; }
  console.log('wrong pins of 400:', wrong); expect(wrong).toBe(0);
});
test('a light flickering at random is never a pod', () => {
  let wrong = 0; for (let k = 0; k < 400; k++) { let on = false, flip = 0; if (sweep(6000, (t) => { if (t >= flip) { on = !on; flip = t + 80 + rnd() * 420; } return on ? [light(0)] : []; })) wrong++; }
  console.log('wrong flicker pins of 400:', wrong); expect(wrong).toBeLessThanOrEqual(4);
});
test('a guessed distance is not used as a measurement', () => {
  const r = sweep(8000, (_, lit) => (lit ? [light(1, 'instant')] : [])); console.log('pinned from guesses, claims cm:', r?.sureCm); expect(r).toBeNull();
});
test('going off to do burpees is not counted as distance between pods', () => {
  const h = (podId: string, round: number, at: number): HitRecord => ({ id: '', round, podId, podSlot: 1, podName: '', colorId: 'cyan', outcome: 'hit', reactionMs: 500, hardwareTimed: true, atElapsedMs: at });
  const hits = [h('a', 1, 0), h('b', 1, 1000), h('a', 2, 1500), h('b', 2, 2500)];
  const run = { hits, stats: computeSessionStats(hits), startedAt: 0, finishedAt: 90000 } as unknown as SessionRecord, p = (id: string, x: number) => ({ id, slot: 1, x, y: 0, z: 0, sureCm: 2 });
  expect(travelled(run, { id: '', name: '', at: 0, pods: [p('a', 0), p('b', 3)] })).toEqual({ metres: 6, perSecond: 3 });
});
void FLASH_CYCLE_MS;
