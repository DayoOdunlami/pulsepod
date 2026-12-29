import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { PRESET_DRILLS, type DrillConfig } from '../domain/drills';
import { howTheyPlay } from '../domain/sides';
import { ending } from '../domain/story';
import { DrillRunner } from './DrillRunner';

const base = PRESET_DRILLS.find((d) => d.mode === 'memory_sequence')!, P = [{ name: 'Dayo', colour: 'blue' as const }, { name: 'Kezia', colour: 'yellow' as const }, { name: 'Bella', colour: 'green' as const }];
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function game(n: number, x: Partial<DrillConfig> = {}) {
  const manager = new PodManager(); manager.setVirtualPodCount(4); const runner = new DrillRunner(manager);
  await runner.start({ ...base, soundEnabled: false, ...x }, { players: P.slice(0, n), relay: true }); await wait(2700);
  const s = () => runner.getState(), seq = () => (runner as unknown as { memorySequence: string[] }).memorySequence;
  /** Waits for the pattern to finish showing, then copies it, or gets the last one wrong. */
  const copy = async (right = true) => { while (s().watchingSequence) await wait(50); const all = [...seq()]; for (const [i, id] of all.entries()) { const last = i === all.length - 1; manager.simulateTap(!right && last ? manager.getPods().find((p) => p.id !== id)!.id : id); await wait(20); } await wait(600); return all.length; };
  /** The next player hits a light. */
  const take = async () => { expect(s().relay!.handover).toBe(true); manager.simulateTap(manager.getPods()[0].id); await wait(100); expect(s().relay!.handover).toBe(true); await wait(1300); const c = P[s().relay!.turn].colour; expect(manager.getPods().every((p) => p.activeColorId === c)).toBe(true); manager.simulateTap(manager.getPods()[0].id); await wait(600); expect(s().relay!.handover).toBe(false); };
  return { runner, manager, s, seq, copy, take };
}
test('one pattern that keeps growing: three copies, then the next player carries it on', async () => {
  const g = await game(2), got: number[] = []; let before: string[] = [];
  for (let i = 0; i < 14; i++) { if (g.s().relay!.handover) await g.take(); expect(g.s().relay!.turn).toBe(Math.floor(i / 3) % 2); const now = g.seq(); expect(now.slice(0, -1)).toEqual(before); before = [...now]; got.push(await g.copy()); }
  expect(got).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]); await g.runner.stop();
});
test('after a miss the next player gets the same pattern, and copying it when alone wins', async () => {
  const g = await game(3, { patterns: 1 }); await g.copy(); await g.take(); expect(await g.copy(false)).toBe(2); const missed = [...g.seq()]; await g.take(); expect(g.s().relay!.turn).toBe(2); expect(g.seq()).toEqual(missed); await g.copy();
  await g.take(); expect(g.s().relay!.turn).toBe(0); expect(await g.copy(false)).toBe(3); await g.take(); expect(g.s().relay!.turn).toBe(2); await g.copy(); await wait(1000);
  const s = g.s().finishedSession!; expect(s.knockout).toBe(true); expect(ending(s, g.s(), P.map((p) => p.name))).toMatchObject({ head: 'Bella wins', won: [2], board: [{ name: 'Bella', big: '3 in a row', note: 'Never out' }, { name: 'Dayo', big: '1 in a row', note: 'Missed at 3' }, { name: 'Kezia', big: 'None', note: 'Missed at 2' }] });
});
test('nobody wins without playing: miss the same one and it is a tie', async () => {
  const g = await game(2); await g.copy(false); expect(g.s().finishedSession).toBeNull(); await g.take(); await g.copy(false); await wait(1000);
  expect(ending(g.s().finishedSession!, g.s(), ['Dayo', 'Kezia'])).toMatchObject({ head: 'A tie', won: [0, 1], lead: 'Nobody could copy 1 in a row.' });
  const t = await game(3); await t.copy(false); await t.take(); await t.copy(); await t.copy(false); await t.take(); await t.copy(false); await wait(1000); expect(ending(t.s().finishedSession!, t.s(), P.map((p) => p.name))).toMatchObject({ head: 'Kezia and Bella win', won: [1, 2] });
});
test('with two misses allowed, the first only ends your turn', async () => {
  const g = await game(2, { patterns: 1, misses: 2 }); await g.copy(false); expect(g.s().relay!.players[0]).toMatchObject({ misses: 1, out: 0 }); await g.take(); await g.copy(); await g.take(); expect(g.s().relay!.turn).toBe(0); await g.copy(false); expect(g.s().relay!.players[0].out).toBe(1);
  // Alone, with a miss to spare, Kezia gets a second try at it.
  await g.take(); await g.copy(false); expect(g.s().finishedSession).toBeNull(); await g.take(); expect(g.s().relay!.turn).toBe(1); await g.copy(); await wait(1000); expect(ending(g.s().finishedSession!, g.s(), ['Dayo', 'Kezia'])!.head).toBe('Kezia wins');
});
test('a pod dropping during a handover leaves a pattern that can still be copied', async () => {
  const g = await game(2, { patterns: 2 }); await g.copy(); await g.copy(); await g.manager.disconnectPod(g.seq()[0]); await g.take(); expect(await g.copy()).toBe(3); expect(g.s().relay!.players[1].best).toBe(3); await g.runner.stop();
});
test('on your own it never stops at a number either', async () => {
  const manager = new PodManager(); manager.setVirtualPodCount(4); const runner = new DrillRunner(manager); await runner.start({ ...base, soundEnabled: false }); await wait(2700);
  for (let n = 1; n <= 20; n++) { while (runner.getState().watchingSequence) await wait(50); const q = [...(runner as unknown as { memorySequence: string[] }).memorySequence]; expect(q.length).toBe(n); for (const id of q) { manager.simulateTap(id); await wait(20); } await wait(600); }
  expect(runner.getState().phase).toBe('running'); await runner.stop();
});
test('every game says how its players take part', () => {
  const who = P.map((p, i) => ({ id: `${i}`, name: p.name }));
  for (const d of PRESET_DRILLS) { expect(howTheyPlay(d, who.slice(0, 1))).toBe(''); expect(howTheyPlay(d, who), d.name).toMatch(/^(Knockout|One go each|All together|Everyone plays)/); }
  expect(howTheyPlay(base, who)).toBe('Knockout. Dayo starts, then Kezia and Bella'); expect(howTheyPlay({ ...base, knockout: false }, who.slice(0, 2))).toBe('One go each. Dayo first, then Kezia');
});
