import { beforeEach, expect, test, vi } from 'vitest';
import { computeSessionStats, type HitRecord, type SessionRecord } from '../domain/drills';

let box: Record<string, string>, full: boolean;
beforeEach(() => { box = {}; full = false; vi.resetModules();
  vi.stubGlobal('localStorage', { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); box[k] = v; } }); });
const run = (n: number, hits = 60): SessionRecord => {
  const h = Array.from({ length: hits }, (_, i): HitRecord => ({ id: `r${n}-${i}`, round: 1, podId: `AA:BB:CC:DD:EE:0${i % 6}`, podSlot: (i % 6) + 1, podName: `Pod ${(i % 6) + 1}`, colorId: 'cyan', outcome: i % 9 ? 'hit' : 'miss', reactionMs: i % 9 ? 300 + i : null, hardwareTimed: true, ...(i % 2 ? { player: 1 as const } : {}), atElapsedMs: i * 500 }));
  return { id: `r${n}`, drillId: 'd', drillName: 'Light chaser', mode: 'speed_reflex', athleteId: 'athlete-default', athleteName: 'Me', startedAt: n, finishedAt: n, podCount: 6, transportKind: 'capacitor', hits: h, stats: computeSessionStats(h, 0) };
};

test('a run comes back exactly as it was saved', async () => {
  const a = await import('./store'); expect(a.saveSession(run(1)).saved).toBe(true);
  vi.resetModules(); const b = await import('./store');
  expect(b.loadSessions()).toEqual([run(1)]);
});
test('nothing is dropped after 150 runs, and 2,000 fit on a phone', async () => {
  const { pack } = await import('./pack'), runs = Array.from({ length: 2000 }, (_, i) => pack(run(i)));
  expect(JSON.stringify(runs).length).toBeLessThan(5_000_000);
  const s = await import('./store'); for (let i = 0; i < 151; i++) s.saveSession(run(i, 4));
  expect(s.loadSessions()).toHaveLength(151);
});
test('says so when the phone is full', async () => {
  const s = await import('./store'); full = true; expect(s.saveSession(run(1)).saved).toBe(false);
});
test('a backup adds what is missing and never doubles up', async () => {
  const a = await import('./store'); a.saveSession(run(1)); a.addAthlete('Sam'); const copy = a.makeBackup();
  expect(a.restoreBackup(copy)).toEqual({ runs: 0, people: 0, games: 0 });
  box = {}; vi.resetModules(); const b = await import('./store'); b.saveSession(run(2));
  expect(b.restoreBackup(copy)).toEqual({ runs: 1, people: 2, games: 0 });
  expect(b.loadSessions().map((r) => r.id)).toEqual(['r2', 'r1']); expect(b.loadAthletes().map((p) => p.name)).toEqual(['Me', 'Sam']);
});
test('a wrong or broken file changes nothing', async () => {
  const s = await import('./store'); s.saveSession(run(1));
  for (const bad of ['hello', '{}', '[]', 'null', '{"app":"lumo","v":1,"people":[],"games":[],"runs":[{"id":"x"}]}']) expect(() => s.restoreBackup(bad)).toThrow();
  expect(s.loadSessions()).toHaveLength(1);
});
