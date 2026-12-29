import { expect, test } from 'vitest';
import { computeSessionStats, type HitRecord, type SessionRecord } from './drills';
import { deeper, ending, freshAndTired, guards, notes, sameGame, trend } from './story';

const hit = (podSlot: number, reactionMs: number, round = 1, player?: 1 | 2): HitRecord => ({ id: '', round, podId: `p${podSlot}`, podSlot, podName: '', colorId: 'cyan', outcome: 'hit', reactionMs, hardwareTimed: true, player, atElapsedMs: 0 });
const run = (hits: HitRecord[], x: Partial<SessionRecord> = {}): SessionRecord => ({ id: 'a', drillId: 'd', drillName: '', mode: 'speed_reflex', athleteId: 'me', athleteName: 'Me', startedAt: 0, finishedAt: 0, podCount: 4, transportKind: 'virtual', hits, stats: computeSessionStats(hits), ...x });
const live = { roster: [1, 2, 3, 4].map((slot) => ({ id: `p${slot}`, slot })), buzzerScores: {}, caught: [] as number[], p1Score: 0, p2Score: 0 };

test('trend waits for four runs, then says which way it is going', () => {
  expect(trend([-500, -400, -300]).word).toBe('early');
  expect(trend([-500, -500, -400, -400])).toEqual({ word: 'better', pct: 20, n: 2 });
  expect(trend([-400, -400, -500, -500]).word).toBe('worse');
  expect(trend([-400, -401, -399, -400]).word).toBe('same');
  expect(trend([5, 5, 10, 10])).toMatchObject({ word: 'better', pct: 100 });
});
test('compares only the same game, by the same person, with every pod present', () => {
  const s = run([]), all = [s, run([], { athleteId: 'sam' }), run([], { drillId: 'x' }), run([], { dropped: 1 }), run([], { id: 'b', finishedAt: -1 })];
  expect(sameGame(all, s).map((r) => r.id)).toEqual(['b', 'a']);
});
test('fresh is round one, tired is everything after work', () => {
  const s = run([hit(1, 400), hit(2, 400), hit(1, 500, 2), hit(2, 500, 2), hit(1, 600, 3)], { work: true });
  expect(freshAndTired(s)).toEqual({ fresh: 400, tired: 550, cost: 150 });
  expect(freshAndTired(run([hit(1, 400), hit(1, 500, 2)]))).toBeNull();
  expect(freshAndTired(run([hit(1, 400, 2), hit(1, 500, 3)], { work: true }))).toBeNull();
});
test('notes name the slower side and stay quiet on tiny runs', () => {
  expect(notes(run([hit(1, 700), hit(2, 700), hit(3, 400), hit(4, 400)]))[0]).toBe('Your left side was slower by 0.30s');
  expect(notes(run([hit(1, 700)]))).toEqual([]); expect(deeper(run([hit(1, 1)]))).toEqual([]);
});
test('buzzers: a tie is a tie, and people with no points are still named', () => {
  const s = run([], { mode: 'quiz_buzzer' });
  expect(ending(s, { ...live, buzzerScores: { p1: 1, p2: 1 } }, ['Sam', 'Alex', 'Mia'])).toMatchObject({ head: 'Sam and Alex win', won: [0, 1], board: [{ name: 'Sam', big: '1', place: 1 }, { name: 'Alex', place: 1 }, { name: 'Mia', big: '0', place: 3 }] });
  expect(ending(s, { ...live, buzzerScores: { p3: 2 } }, ['Sam', 'Alex', 'Mia'])!.head).toBe('Mia wins');
  expect(ending(s, live, ['Sam', 'Alex'])!.head).toBe('No points');
});
test('hot potato names the winner, who got burnt, and how quick each person was', () => {
  expect(guards(['Sam', 'Alex'], [1, 2, 3, 4])).toEqual([['Sam', [1, 3]], ['Alex', [2, 4]]]);
  const s = run([hit(1, 400), hit(3, 600), hit(2, 900)], { mode: 'hot_potato' });
  expect(ending(s, { ...live, caught: [2, 4, 1] }, ['Sam', 'Alex'])).toMatchObject({ head: 'Sam wins', won: [0], lead: expect.stringMatching(/^Alex got burnt most/), board: [{ name: 'Sam', big: 'Burnt once', note: '0.50s a hit' }, { name: 'Alex', big: 'Burnt twice', note: '0.90s a hit' }] });
  expect(ending(s, { ...live, caught: [1] }, ['Sam', 'Alex', 'Mia'])).toMatchObject({ head: 'Alex and Mia win', won: [1, 2] });
  expect(ending(s, { ...live, caught: [1, 2] }, ['Sam', 'Alex'])).toMatchObject({ head: 'A tie', won: [0, 1] });
  expect(ending(s, { ...live, caught: [3] }, ['Me'])!.head).toBe('Boom!');
});
test('tug of war goes to whoever pulled the last light, whatever the hit count', () => {
  const s = run([hit(1, 1, 1, 1), hit(1, 1, 1, 1), hit(1, 1, 1, 2)], { mode: 'tug_of_war' });
  expect(ending(s, { ...live, p2Score: 1 }, ['Sam', 'Alex'])!.head).toBe('Alex wins');
});
