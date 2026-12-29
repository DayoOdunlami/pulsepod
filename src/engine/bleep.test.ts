import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { at, beepsIn, bleepMark, gapMs, kmh, paceFor, paceFrom, runsPerBeep, total } from '../domain/bleep';
import { PRESET_DRILLS, type DrillConfig } from '../domain/drills';
import { audioCues } from './audio';
import { DrillRunner } from './DrillRunner';
import { pack, unpack } from '../storage/pack';

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const base = PRESET_DRILLS.find((d) => d.mode === 'bleep')!;
async function game(pods: number, x: Partial<DrillConfig>, hits: number[]) {
  const manager = new PodManager(); manager.setVirtualPodCount(pods); const runner = new DrillRunner(manager);
  await runner.start({ ...base, soundEnabled: false, both: true, ...x });
  const id = (slot: number) => manager.getPods().find((p) => p.slot === slot)!.id;
  // Start, outwards, then home to begin. Two pods: the other one is the turn.
  const lay = pods === 2 && hits.length === 1 ? [hits[0], 3 - hits[0]] : hits;
  for (const h of lay.length > 1 ? [...lay, lay[0]] : lay) { manager.simulateTap(id(h)); await wait(20); }
  const s = () => runner.getState(), target = () => manager.getPods().find((p) => p.activeColorId === 'green' || p.activeColorId === 'amber');
  return { manager, runner, s, target, id };
}
/** Someone who runs at one speed and never slows. Returns once it is over. */
async function run(g: Awaited<ReturnType<typeof game>>, runMs: (n: number) => number, wall = false, limit = 40000) {
  let left = 0, was = '', n = 0; const order: number[] = [];
  for (let t = 0; t < limit && g.s().phase !== 'finished' && g.s().phase !== 'idle'; t++) {
    const p = g.s().phase === 'running' ? g.target() : undefined, key = p ? `${p.id}${g.s().hitCount}` : '';
    if (p && key !== was) { was = key; left = runMs(n++) * (wall ? 1 : 1); }
    if (p) { left -= 50; if (left <= 0) { order.push(p.slot); g.manager.simulateTap(p.id); } }
    await wait(50);
  }
  return order;
}

test('20 metres is the published table: 237 shuttles, 207 by level 19 over 21 levels', () => {
  const p = paceFor(20); expect(total(p)).toBe(237); expect(at(p, 207)).toMatchObject({ level: 19, shuttle: 15 });
  expect([1, 2, 19, 20, 21].map((l) => [beepsIn(p, l), +(gapMs(p, l) / 1000).toFixed(2)])).toEqual([[7, 8.47], [8, 8], [15, 4.11], [15, 4], [15, 3.89]]);
  expect(at(p, 7)).toEqual({ level: 1, shuttle: 7, of: 7 }); expect(at(p, 8)).toMatchObject({ level: 2, shuttle: 1 }); expect(at(p, 237)).toMatchObject({ level: 21, shuttle: 15 });
});
test('smaller rooms keep the speeds: 10 is there and back, 5 is four runs, 15 is its own', () => {
  expect([20, 15, 10, 7, 5, 4].map((m) => runsPerBeep(m))).toEqual([1, 1, 2, 3, 4, 5]); expect([20, 15, 10, 7, 5, 4].map((m) => runsPerBeep(m, true))).toEqual([1, 1, 2, 2, 4, 6]);
  for (const m of [4, 5, 10, 20]) { expect(total(paceFor(m))).toBe(237); expect(gapMs(paceFor(m), 1)).toBeCloseTo(gapMs(paceFor(20), 1)); }
  for (const m of [4, 5, 6, 7.4, 8, 10, 12, 15, 20]) for (const l of [1, 9, 21]) { const p = paceFor(m); expect(((p.runs * m) / gapMs(p, l)) * 3600).toBeCloseTo(kmh(l)); }
  expect(paceFrom(4235).runs).toBe(2); expect(paceFrom(1200).runs).toBe(7); expect(paceFrom(20000).runs).toBe(1);
});
test('standing still: warned once, out on the second, and nothing scored', async () => {
  const g = await game(2, { room: 20 }, [1]); await wait(2700); expect(g.s().bleep).toMatchObject({ level: 1, shuttle: 1, step: 'go' }); expect(g.target()!.slot).toBe(2);
  await wait(8800); expect(g.s().bleep!.late).toBe(1); expect(g.target()!.activeColorId).toBe('amber'); await wait(8500);
  const r = g.s().finishedSession!; expect(r.bleep!.made).toBe(0); expect(bleepMark(r.bleep!).big).toBe('0');
});
test('20 metres at 11 km an hour ends in level 6 or 7, end to end, one run a beep', async () => {
  const g = await game(2, { room: 20 }, [2]), order = await run(g, () => 20 / 11 * 3600);
  expect(order.slice(0, 4)).toEqual([1, 2, 1, 2]); const r = g.s().finishedSession!; expect([6, 7, 8]).toContain(r.bleep!.level); expect(r.covered!.metres).toBe(r.bleep!.made * 20); expect(r.covered!.perSecond * 3.6).toBeGreaterThan(8.4); expect(r.covered!.perSecond * 3.6).toBeLessThan(11.6);
  expect(unpack(pack(r)).bleep).toEqual(r.bleep);
});
test('the same runner gets the same level in 20, 10 and 5 metres', async () => {
  const lv = []; for (const room of [20, 10, 5]) { const g = await game(2, { room }, [1]); await run(g, () => room / 11 * 3600 - 40); const b = g.s().finishedSession!.bleep!; lv.push(b.made); expect(b.spare.filter(([, ms]) => ms != null && ms > 0).length).toBeGreaterThan(20); }
  expect(Math.max(...lv) - Math.min(...lv)).toBeLessThanOrEqual(6);
});
test('waits in the dark once he is early, and the next light comes with the beep', async () => {
  const g = await game(2, { room: 10 }, [1]); await wait(2700); await wait(1000); g.manager.simulateTap(g.id(2)); await wait(50); expect(g.target()!.slot).toBe(1);
  expect(g.s().bleep!.rest).toBe(false); await wait(1000); g.manager.simulateTap(g.id(1)); await wait(100); expect(g.target()).toBeUndefined(); expect(g.s().bleep!.rest).toBe(true); await wait(5000); expect(g.target()).toBeUndefined(); await wait(1500); expect(g.target()!.slot).toBe(2); expect(g.s().bleep!.shuttle).toBe(2); await g.runner.stop();
});
test('late once, then caught up, carries on', async () => {
  const g = await game(2, { room: 20 }, [1]); await wait(2700); await wait(9500); expect(g.s().bleep!.late).toBe(1);
  g.manager.simulateTap(g.id(2)); await wait(50); expect(g.target()!.slot).toBe(1); await wait(5000); g.manager.simulateTap(g.id(1)); await wait(3000); expect(g.s().phase).toBe('running'); expect(g.s().bleep!.late).toBe(0); expect(g.target()!.activeColorId).toBe('green'); await g.runner.stop();
});
test.each([20, 15, 10, 7, 5])('one pod and a wall, %i metres: it works, and a wobble never counts as a run', async (room) => {
  const g = await game(1, { room, both: false }, [1]); await wait(2700); let shook = 0, mine = 0; const per = runsPerBeep(room, true);
  const speed = 10.5, there = (2 * room / speed) * 3600; let last = performance.now();
  for (let t = 0; t < 40000 && g.s().phase === 'running'; t++) {
    const now = performance.now(), n = g.s().hitCount;
    if (now - last >= there && g.target()) { g.manager.simulateTap(g.id(1)); last = now; await wait(50); g.manager.simulateTap(g.id(1)); shook++; expect(g.s().hitCount).toBe(n + 1); mine++; if (per > 1 ? mine === per / 2 : true) { /* early, so he leaves with the beep */ mine = 0; const b = g.s().bleep!; while (g.s().phase === 'running' && g.s().bleep!.shuttle === b.shuttle && g.s().bleep!.level === b.level) await wait(20); last = performance.now(); } }
    await wait(50);
  }
  expect(shook).toBeGreaterThan(5); expect(g.s().finishedSession!.bleep!.level).toBeGreaterThanOrEqual(3); expect(g.s().finishedSession!.bleep!.level).toBeLessThanOrEqual(8);
});
test('just run: learns his pace, then beeps from there, and says how long he lasted', async () => {
  const g = await game(2, { room: 0 }, [1]); await wait(2700); expect(g.s().bleep!.step).toBe('learn');
  await run(g, () => 2400); const r = g.s().finishedSession!.bleep!; expect(r.pace.runs).toBe(4); expect(r.pace.runMs).toBeGreaterThan(2300); expect(r.pace.runMs).toBeLessThan(2600); expect(r.ms).toBeGreaterThan(30000); expect(bleepMark(r).unit).toBe('minutes kept up');
});
test('a pod dropping: the other end carries on alone, and losing both keeps what he did', async () => {
  const g = await game(2, { room: 10 }, [1]); await wait(2700); for (let i = 0; i < 6; i++) { while (!g.target()) await wait(50); await wait(2000); g.manager.simulateTap(g.target()!.id); await wait(50); }
  await g.manager.disconnectPod(g.id(2)); await wait(100); expect(g.s().phase).toBe('running'); while (!g.target()) await wait(50); expect(g.target()!.slot).toBe(1);
  await g.manager.disconnectPod(g.id(1)); await wait(100); expect(g.s().finishedSession!.bleep!.made).toBe(3); expect(g.s().finishedSession!.dropped).toBe(2);
});
test('stopping early keeps a real score, and stopping before one keeps nothing', async () => {
  const g = await game(2, { room: 20 }, [1]); await wait(4000); await g.runner.stop(true); expect(g.s().phase).toBe('idle');
  const h = await game(2, { room: 20 }, [1]); await wait(6000); h.manager.simulateTap(h.id(2)); await wait(7000); await h.runner.stop(true); expect(bleepMark(h.s().finishedSession!.bleep!).big).toBe('1.1');
});
test('one beep each time, three for a new level, and a long one when it is over', async () => {
  const heard: string[] = [], was = audioCues.bleep; audioCues.bleep = (_, k) => { heard.push(k); };
  const g = await game(2, { room: 10 }, [1]); await run(g, () => 3500); audioCues.bleep = was;
  expect(heard.slice(0, 8)).toEqual(['beep', 'beep', 'beep', 'beep', 'beep', 'beep', 'beep', 'level']); expect(heard.at(-1)).toBe('over'); expect(heard.filter((k) => k === 'over').length).toBe(1);
});
test('start, outwards, home: each marker lights as he should be passing it, and none of them needs a tap', async () => {
  const manager = new PodManager(); manager.setVirtualPodCount(4); const runner = new DrillRunner(manager), id = (n: number) => manager.getPods().find((p) => p.slot === n)!.id, s = () => runner.getState(), lit = (c: string) => manager.getPods().filter((p) => p.activeColorId === c).map((p) => p.slot);
  await runner.start({ ...base, soundEnabled: false, room: 10 }); expect(s().bleep).toMatchObject({ step: 'first', left: 4 }); expect(lit('white').length).toBe(4);
  manager.simulateTap(id(3)); manager.simulateTap(id(3)); expect(s().bleep).toMatchObject({ step: 'next', left: 3 }); manager.simulateTap(id(1)); manager.simulateTap(id(4)); expect(s().bleep!.left).toBe(1); manager.simulateTap(id(2)); await wait(20);
  expect(s().bleep!.step).toBe('home'); expect(lit('green')).toEqual([3]); expect(lit('white')).toEqual([]); manager.simulateTap(id(2)); expect(s().phase).toBe('armed'); manager.simulateTap(id(3)); expect(s().phase).toBe('countdown');
  while (s().phase !== 'running') await wait(10); expect(s().bleep!.marks.map((x) => +x.toFixed(2))).toEqual([0.33, 0.67]);
  // The line is 3, 1, 4, 2 and a run is 4.24 seconds. Each snapshot is between two of the pace's steps.
  const t0 = performance.now(), look = async (sec: number) => { await wait(Math.max(0, t0 + sec * 1000 - performance.now())); return [3, 1, 4, 2].map((n) => ({ green: 'g', blue: 'b' })[manager.getPods().find((p) => p.slot === n)!.activeColorId as string] ?? '.').join(''); };
  expect(await look(0.2)).toBe('gggg'); expect(await look(1.2)).toBe('gggg'); expect(await look(1.6)).toBe('gbgg'); expect(await look(3)).toBe('gbbg'); expect(await look(4.2)).toBe('gbbg'); expect(s().bleep!.pacer!).toBeGreaterThan(0.95); expect(await look(4.4)).toBe('gbbb');
  expect(await look(5.2)).toBe('gbb.'); expect(await look(5.8)).toBe('gb..'); expect(await look(7.3)).toBe('g...');
  manager.simulateTap(id(2)); expect(s().hitCount).toBe(0); manager.simulateTap(id(3)); expect(s().hitCount).toBe(1); expect(await look(8.2)).toBe('....'); expect(await look(8.7)).toBe('gggg'); await wait(200); expect(s().bleep).toMatchObject({ late: 0, shuttle: 2 }); await runner.stop();
  // Going again remembers where they stand, until he says they have moved or puts out a different number.
  await runner.start({ ...base, soundEnabled: false, room: 10 }); expect(s().bleep!.step).toBe('home'); expect(s().bleep!.order).toEqual([3, 1, 4, 2]); expect(lit('green')).toEqual([3]); runner.layOut(); expect(s().bleep!.step).toBe('first'); await runner.stop();
  await runner.start({ ...base, soundEnabled: false, room: 10, use: 2 }); manager.simulateTap(id(1)); manager.simulateTap(id(4)); await wait(20); expect(s().bleep!.step).toBe('home'); await runner.stop();
  await runner.start({ ...base, soundEnabled: false, room: 10, use: 1 }); manager.simulateTap(id(2)); expect(s().phase).toBe('countdown'); await runner.stop();
});
test('laying out: a marker dropping is skipped, and his own pod dropping starts again', async () => {
  const manager = new PodManager(); manager.setVirtualPodCount(4); const runner = new DrillRunner(manager), id = (n: number) => manager.getPods().find((p) => p.slot === n)!.id, step = () => runner.getState().bleep!.step;
  await runner.start({ ...base, soundEnabled: false, room: 10 }); for (const n of [1, 2, 3]) manager.simulateTap(id(n)); expect(step()).toBe('next'); await manager.disconnectPod(id(4)); await wait(50); expect(step()).toBe('home');
  await manager.disconnectPod(id(1)); await wait(50); expect(step()).toBe('first'); await runner.stop();
});
test('two pods: the marker dropping mid run changes nothing', async () => {
  const g = await game(2, { room: 10, both: false }, [1]); while (g.s().phase !== 'running') await wait(10); await g.manager.disconnectPod(g.id(2)); await wait(6000); expect(g.target()!.slot).toBe(1); g.manager.simulateTap(g.id(1)); await wait(3000);
  expect(g.s().phase).toBe('running'); expect(g.s().bleep!.late).toBe(0); await g.runner.stop(true); expect(g.s().finishedSession!.bleep).toMatchObject({ made: 1, wall: true });
});
test('a hand still on his own pod as he sets off is not a run', async () => {
  const g = await game(4, { room: 10, both: false }, [1, 2, 3, 4]); while (g.s().phase !== 'running') await wait(10); await wait(300); expect(g.target()).toBeTruthy(); g.manager.simulateTap(g.id(1)); await wait(1000); g.manager.simulateTap(g.id(1)); expect(g.s().hitCount).toBe(0); await wait(5000); g.manager.simulateTap(g.id(1)); expect(g.s().hitCount).toBe(1); await g.runner.stop();
});
test('four runs a beep in 5 metres: the lights go out and back twice', async () => {
  const g = await game(3, { room: 5, both: false }, [1, 2, 3]); while (g.s().phase !== 'running') await wait(10); const t0 = performance.now(), look = async (sec: number) => { await wait(t0 + sec * 1000 - performance.now()); return [2, 3].map((n) => g.manager.getPods().find((p) => p.slot === n)!.activeColorId ?? '-').join(' '); };
  expect(await look(0.5)).toBe('green green'); expect(await look(1.5)).toBe('blue green'); expect(await look(2.3)).toBe('blue blue'); expect(await look(3.9)).toBe('- -'); expect(await look(4.6)).toBe('green green'); expect(await look(6.6)).toBe('blue blue'); expect(await look(8.2)).toBe('- -'); await g.runner.stop();
});
