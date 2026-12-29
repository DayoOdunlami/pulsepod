import { expect, test } from 'vitest';
import type { SessionRecord } from './drills';
import { GUESTS, seated, toKeep } from './people';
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
