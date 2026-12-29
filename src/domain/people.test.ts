import { expect, test } from 'vitest';
import type { SessionRecord } from './drills';
import { coloursFor, GUESTS, PLAYER_COLOURS, seated, tally, toKeep } from './people';
const A = { id: 'a', name: 'Dayo' }, B = { id: 'b', name: 'Kezia' }, C = { id: 'c', name: 'Bella' }, G = GUESTS[1];
const run = (who: { id: string; name: string }, x = {}) => ({ id: 's', athleteId: who.id, athleteName: who.name, ...x }) as SessionRecord;

test('visitors make up the numbers, and only when a game needs them', () => {
  expect(seated([A], 1, 9)).toEqual([A]);
  expect(seated([A], 2, 9).map((p) => p.name)).toEqual(['Dayo', 'Player 2']);
  expect(seated([G], 2, 9).map((p) => p.id)).toEqual(['guest-2', 'guest-1']);
  expect(seated([A, B, C], 2, 2)).toEqual([A, B]);
});
test('a visitor’s own run is never kept, and never lands on a family member', () => {
  expect(toKeep(run(G), [G], false)).toBeNull();
  expect(toKeep(run(G), [A, G], false)).toBeNull();
  expect(toKeep(run(A), [A, G], false)?.athleteId).toBe('a');
});
test('a game played together is kept for the family who were in it', () => {
  expect(toKeep(run(G, { with: ['guest-2', 'a'] }), [G, A], true)).toMatchObject({ athleteId: 'a', with: ['a'] });
  expect(toKeep(run(G, { with: ['guest-2', 'guest-1'] }), [G, GUESTS[0]], true)).toBeNull();
});

test('everyone gets a colour of their own, never red and never shared', () => {
  expect(coloursFor([{ colour: 'green' }, { colour: 'green' }, {}])).toEqual(['green', 'blue', 'yellow']);
  expect(coloursFor([{}, { colour: 'blue' }])).toEqual(['yellow', 'blue']);
  expect(coloursFor([{ colour: 'red' }])).toEqual(['blue']); expect(PLAYER_COLOURS).not.toContain('red');
  const six = coloursFor([{ colour: 'white' }], 6); expect(new Set(six).size).toBe(6);
});
test('the running score counts the same people at the same game, and leaves visitors out', () => {
  const m = (won: string[], at: number, who = ['a', 'b'], drillId = 'potato~1') => run(A, { drillId, finishedAt: at, match: { who, won } }), now = m(['a'], 9);
  expect(tally([now], now, [A, B])).toBe('');
  expect(tally([now, m(['b'], 1, ['b', 'a']), m(['a', 'b'], 2), m(['b'], 3, ['a', 'b', 'c']), m(['b'], 4, ['a', 'b'], 'tug~1')], now, [A, B])).toBe('Last 3 games: Dayo 1, Kezia 1, and 1 tie');
  const g = m(['a'], 5, ['a', 'guest-2']); expect(tally([g, g], g, [A])).toBe('');
});
