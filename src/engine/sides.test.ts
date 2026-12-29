import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { PRESET_DRILLS, type DrillConfig } from '../domain/drills';
import { inTeams, podsFor, sidesFor } from '../domain/sides';
import { ending } from '../domain/story';
import { seats } from '../domain/plan';
import { dials, shows } from '../ui/dials';
import { DrillRunner } from './DrillRunner';

const P = ['Dayo', 'Claire', 'Kezia', 'Bella', 'Flo', 'Sam'].map((name, i) => ({ id: `p${i}`, name })), base = PRESET_DRILLS.find((d) => d.mode === 'versus_2p')!;
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
async function game(people: number, pods: number, x: Partial<DrillConfig> = {}) {
  const manager = new PodManager(); manager.setVirtualPodCount(pods); const runner = new DrillRunner(manager), d = { ...base, soundEnabled: false, ...x };
  await runner.start(d, { sides: sidesFor(d, P.slice(0, people)) }); await wait(2700);
  return { manager, runner, s: () => runner.getState(), lit: () => manager.getPods().filter((p) => p.activeColorId) };
}
const colours = (g: Awaited<ReturnType<typeof game>>) => g.lit().map((p) => p.activeColorId).sort();

test('teams: dealt out by turns, moved by hand, never empty, and big groups always team up', () => {
  const t = { mode: 'versus_2p' as const, teams: true };
  expect(sidesFor(t, P.slice(0, 4)).map((x) => [x.name, x.seats])).toEqual([['Blue team', [0, 2]], ['Yellow team', [1, 3]]]);
  expect(sidesFor(t, P.slice(0, 3), { p1: 0 }).map((x) => x.seats)).toEqual([[0, 2], [1]]);
  expect(sidesFor(t, P.slice(0, 4), { p1: 0, p2: 1 }).map((x) => x.seats)).toEqual([[0, 1], [2, 3]]);
  expect(inTeams(t, 2)).toBe(false); expect(inTeams({ mode: 'versus_2p' }, 4)).toBe(false); expect(inTeams({ mode: 'versus_2p' }, 5)).toBe(true); expect(inTeams({ mode: 'tug_of_war' }, 3)).toBe(true);
  expect(podsFor(base, P.slice(0, 4))).toBe(4); expect(podsFor({ ...base, teams: true }, P.slice(0, 4))).toBe(2);
});
test.each([[2, 4], [3, 4], [4, 6]])('most hits, %i people on %i pods: everyone always has one lit, and never the one they just hit', async (n, pods) => {
  const g = await game(n, pods); expect(colours(g).length).toBe(n);
  for (let i = 0; i < 20; i++) { const p = g.lit()[i % n], c = p.activeColorId; g.manager.simulateTap(p.id); await wait(300); expect(new Set(colours(g)).size).toBe(n); if (pods > n) expect(g.lit().find((x) => x.activeColorId === c)!.id).not.toBe(p.id); }
  expect(g.s().hitCount).toBe(20); await g.runner.stop();
});
test('as many people as pods: they trade places, and nobody is stuck waiting', async () => {
  for (const n of [2, 4]) {
    const g = await game(n, n), a = g.lit()[0], b = g.lit()[1], was = a.activeColorId;
    g.manager.simulateTap(a.id); await wait(300); expect(g.lit().length).toBe(n - 1);
    g.manager.simulateTap(b.id); await wait(300); expect(g.lit().find((p) => p.activeColorId === was)!.id).toBe(b.id); expect(g.lit().length).toBe(n);
    g.manager.simulateTap(g.lit()[0].id); await wait(1500); expect(g.lit().length).toBe(n); await g.runner.stop();
  }
});
test.each([[2, 4], [3, 3], [4, 4]])('first to hit, %i people on %i pods: one point a light, then all go dark', async (n, pods) => {
  const g = await game(n, pods, { win: 'first', endCondition: 'hits', targetHits: 5 });
  for (let i = 0; i < 5; i++) {
    expect(new Set(colours(g)).size).toBe(n); const mine = g.lit().find((p) => p.activeColorId === 'blue')!, other = g.lit().find((p) => p.activeColorId === 'yellow')!;
    g.manager.simulateTap(mine.id); await wait(200); expect(colours(g)).toEqual(['blue']); g.manager.simulateTap(other.id); await wait(300); expect(g.s().hitCount).toBe(i + 1); await wait(2300);
  }
  const s = g.s().finishedSession!; expect(s).toBeTruthy(); const e = ending(s, g.s(), P.slice(0, n).map((p) => p.name))!; expect(e).toMatchObject({ head: 'Dayo wins', won: [0] }); expect(e.board[0].big).toBe('5');
});
test('a close call goes by the pods’ own clocks, not by who was heard first', async () => {
  const g = await game(2, 4, { win: 'first', endCondition: 'hits', targetHits: 5 }), r = g.runner as unknown as { handleTap: (e: object) => void };
  const tap = (c: string, reactionMs: number) => r.handleTap({ podId: g.lit().find((p) => p.activeColorId === c)!.id, receivedAtMs: performance.now(), packet: { reactionMs, mode: 'lit_auto_off', trailingBytes: [] } });
  tap('yellow', 512); await wait(40); tap('blue', 498); await wait(200); expect(g.s().hits.map((h) => [h.player, h.reactionMs])).toEqual([[1, 498]]); await g.runner.stop();
});
test('a team wins together, and each of them gets the points in a session', async () => {
  const g = await game(4, 4, { teams: true }); for (let i = 0; i < 6; i++) { g.manager.simulateTap(g.lit().find((p) => p.activeColorId === 'yellow')!.id); await wait(1500); }
  await wait(30000); const s = g.s().finishedSession!, e = ending(s, g.s(), P.slice(0, 4).map((p) => p.name))!; expect(e).toMatchObject({ head: 'Yellow team wins', won: [1, 3] }); expect(e.board[0].note).toMatch(/^Claire and Bella\. /); expect(seats(s, g.s(), 4)).toEqual([0, 6, 0, 6]);
});
test('a pod dropping mid race never leaves anyone without a light', async () => {
  const g = await game(3, 4, { win: 'first', endCondition: 'hits', targetHits: 5 }); await g.manager.disconnectPod(g.lit()[0].id); await wait(500); expect(new Set(colours(g)).size).toBe(3);
  await g.manager.disconnectPod(g.lit()[0].id); await wait(100); expect(g.s().dropNote?.ended).toBe(true);
});
test('every game’s defaults are one of its own choices, and every choice sticks', () => {
  for (const d of PRESET_DRILLS) for (const n of [1, 2, 3, 4]) for (const x of dials(d, n, 4)) {
    expect(shows(x), `${d.name} ${x.label}`).not.toBe('Your own'); expect(new Set(x.options.map((o) => o[1])).size).toBe(x.options.length);
    for (const [v] of x.options) { const next = { ...d, ...x.set(v as never) }; expect(dials(next, n, 4).find((y) => y.key === x.key)?.now, `${d.name} ${x.label}`).toBe(v); }
  }
});
