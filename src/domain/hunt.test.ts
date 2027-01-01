import { expect, test } from 'vitest';
import { PRESET_DRILLS, type SessionRecord } from './drills';
import { huntKey, huntMark, huntNotes, hiding, Nearest, worth } from './hunt';
import { shared } from './quiz';

const d = PRESET_DRILLS.find((x) => x.mode === 'hot_cold_radar')!;
test('three points, one less for each hint, never below one', () => expect([0, 1, 2, 3, 9].map(worth)).toEqual([3, 2, 1, 1, 1]));
test('most points wins, and a tie goes to the quicker', () => {
  const r = (points: number, ms: number) => huntMark({ hidden: 4, limit: 0, points, hints: 0, ms }, 4).v;
  expect(r(12, 600000)).toBeGreaterThan(r(11, 20000)); expect(r(11, 20000)).toBeGreaterThan(r(11, 30000)); expect(huntMark({ hidden: 4, limit: 60, points: 1, hints: 2, ms: 9 }, 1)).toMatchObject({ big: '1', unit: 'point, 1 of 4 found' });
});
test('different hunts keep different records, and turns have a winner', () => {
  const keys = [{}, { glow: true }, { oneByOne: true }, { limit: 60 }, { use: 2 }, { turns: true }].map((x) => huntKey({ ...d, ...x }, 4)); expect(new Set(keys).size).toBe(6);
  expect(hiding(d, 4)).toBe(4); expect(hiding({ ...d, use: 6 }, 4)).toBe(4);
  expect(shared({ mode: d.mode, drillId: `x~${keys[0]}` })).toBe(true); expect(shared({ mode: d.mode, drillId: `x~${keys[5]}` })).toBe(false);
});
test('starts with the nearest, and two pods close together do not fight over the phone', () => {
  const n = new Nearest(), s = new Map([['a', -80], ['b', -60], ['c', -90]]), left = ['a', 'b', 'c']; expect(n.choose(s, left)).toBe('b');
  for (let i = 0; i < 40; i++) { s.set('a', -60 + (i % 2 ? 5 : -5)); expect(n.choose(s, left, 'a')).toBe('b'); }
  s.set('a', -50); expect(n.choose(s, left, 'a')).toBe('b'); expect(n.choose(s, left, 'b')).toBe('b'); expect(n.choose(s, left, 'a')).toBe('b'); expect(n.choose(s, left, 'a')).toBe('a');
});
test('a found pod, or one that has gone, hands over to the nearest left', () => {
  const n = new Nearest(), s = new Map([['a', -80], ['b', -60]]); n.choose(s, ['a', 'b']); expect(n.choose(s, ['a'])).toBe('a'); expect(n.choose(s, [])).toBe(null); expect(n.choose(new Map(), ['c'])).toBe(null);
});
test('says what happened', () => {
  const hit = (podSlot: number, reactionMs: number) => ({ podSlot, reactionMs });
  const run = { hunt: { hidden: 2, limit: 0, points: 5, hints: 1, ms: 95000 }, hits: [hit(1, 20000), hit(3, 75000)] } as unknown as SessionRecord;
  expect(huntNotes(run)).toEqual(['Found them all in 1 min 35s', '1 hint', 'Hardest to find: pod 3, 1 min 15s']);
  expect(huntNotes({ ...run, hunt: { hidden: 4, limit: 120, points: 0, hints: 0, ms: 120000 }, hits: [] })).toEqual(['Time limit: 2 min']);
});
