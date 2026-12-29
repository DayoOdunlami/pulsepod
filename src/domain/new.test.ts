import { expect, test } from 'vitest';
import { verdict, type Try } from '../ble/moves';
import { PRESET_DRILLS, type SessionRecord } from './drills';
import { fair, points, table } from './fair';
import { order, pickFor, search, suits } from './find';
import { fit, minutes, placesOf, PLANS, seats } from './plan';
import { ask, quizName, readOwn, usable, WORDS, type Quiz } from './quiz';

let n = 0;
const run = (who: string, ms: number, x: Partial<SessionRecord> = {}) => ({ id: `r${n++}`, drillId: 'g~1', mode: 'speed_reflex', athleteId: who, athleteName: who, startedAt: n, finishedAt: n, hits: [], podCount: 4, transportKind: 'capacitor', stats: { avgMs: ms, totalHits: 5 }, ...x }) as unknown as SessionRecord;
const mark = (s: SessionRecord) => ({ v: -s.stats.avgMs!, big: `${s.stats.avgMs}` });

test('a slow child who beats their usual beats a quick dad who does not', () => {
  const past = [...[600, 590, 610].map((m) => run('Dad', m)), ...[1500, 1450, 1550].map((m) => run('Kid', m))], dad = run('Dad', 610), kid = run('Kid', 1300), all = [...past, dad, kid];
  expect(table(all, [dad, kid], mark, true)).toMatchObject({ byFair: true, rows: [{ name: 'Kid', score: 115, place: 1 }, { name: 'Dad', score: 98, place: 2 }] });
  expect(table(all, [dad, kid], mark, false).rows[0].name).toBe('Dad');
});
test('fair play waits until everyone has a usual, and says how many more', () => {
  const past = [600, 600, 600].map((m) => run('Dad', m)), dad = run('Dad', 600), kid = run('Kid', 1500), t = table([...past, dad, kid], [dad, kid], mark, true);
  expect(t.byFair).toBe(false); expect(t.rows[0].name).toBe('Dad'); expect(t.rows[1].need).toBe(3);
});
test('one lazy run hardly moves the usual, and pretend runs never count', () => {
  const past = [600, 600, 600, 600].map((m) => run('A', m)), now = run('A', 600);
  expect(fair([...past, run('A', 5000), now], { ...now, finishedAt: 1e9 }, mark).score).toBe(100);
  expect(fair([...past.map((p) => ({ ...p, transportKind: 'virtual' as const })), now], now, mark).score).toBeNull();
});
test('points reward place and share ties', () => { expect(points([1, 2, 3])).toEqual([3, 2, 1]); expect(points([1, 1, 3])).toEqual([3, 3, 1]); expect(placesOf([0, -2, 0])).toEqual([1, 3, 1]); });

const kinds: Quiz[] = [{ kind: 'times', tables: [1, 2, 7, 12] }, { kind: 'sums', top: 20 }, { kind: 'sums', top: 100 }, { kind: 'spelling' }, { kind: 'spelling', hard: true }, { kind: 'own', own: readOwn('capital of France = Paris\ncapital of Spain = Madrid\n2+2=4\nnot a question') }];
test.each(kinds.map((k) => [quizName(k), k] as const))('%s: one right answer, no repeats, no nonsense', (_, k) => {
  for (let i = 0; i < 500; i++) {
    const q = ask(k, new Set()), all = [q.right, ...q.wrong]; expect(new Set(all).size).toBe(all.length); expect(q.wrong.length).toBeGreaterThanOrEqual(k.kind === 'own' ? 2 : 3);
    if (k.kind === 'times' || k.kind === 'sums') { const [, a, op, b] = q.text.match(/^(\d+) (.) (\d+)$/)!; expect(+q.right).toBe(op === '×' ? +a * +b : op === '+' ? +a + +b : +a - +b); for (const x of all) expect(+x).toBeGreaterThan(0); if (k.kind === 'sums') expect(+q.right).toBeLessThanOrEqual(k.top!); }
    if (k.kind === 'spelling') expect(q.text).not.toContain(q.right);
  }
});
test('it does not ask the same thing twice while there is something new', () => { const seen = new Set<string>(); for (let i = 0; i < 10; i++) { const q = ask({ kind: 'spelling' }, seen, () => ((i * 0.083 + 0.01) % 1)); seen.add(q.say); } expect(seen.size).toBeGreaterThan(8); });
test('spelling lists have no doubles', () => { for (const w of [...WORDS.easy, ...WORDS.hard]) expect(new Set(w).size).toBe(4); });
test('your own questions need two different answers', () => { expect(usable(readOwn('a = 1\nb = 1'))).toBe(false); expect(usable(readOwn('a = 1\nb = 2'))).toBe(true); expect(readOwn('x = y = z')).toEqual([{ q: 'x = y', a: 'z' }]); });

const seat = (d: { mode: string }) => (['versus_2p', 'tug_of_war'].includes(d.mode) ? { min: 2, max: 2 } : ['hot_potato', 'quiz_buzzer'].includes(d.mode) ? { min: 2, max: 9 } : { min: 1, max: 1 });
test('sorting never loses a game, and goes by who is playing', () => {
  const [a, b, c] = PRESET_DRILLS, runs = [run('A', 1, { drillId: `${c.id}~x` }), run('A', 1, { drillId: `${c.id}~y` }), run('A', 1, { drillId: `${b.id}~x` }), run('B', 1, { drillId: `${a.id}~x` })];
  expect(order([a, b, c], 'most', runs, ['A']).map((d) => d.id)).toEqual([c.id, b.id, a.id]); expect(order([a, b, c], 'most', runs, ['B'])[0].id).toBe(a.id); expect(order([a, b, c], 'rested', runs, ['A'])[0].id).toBe(a.id);
});
test('the pick always fits the people and the pods', () => {
  for (let i = 0; i < 300; i++) for (const [people, pods] of [[1, 4], [2, 2], [3, 4], [5, 6]]) { const d = pickFor(PRESET_DRILLS, seat, people, pods, [], [])!; expect(d.minPods).toBeLessThanOrEqual(pods); if (people > 2) expect(['hot_potato', 'quiz_buzzer']).toContain(d.mode); if (people === 1) expect(seat(d).min).toBe(1); }
  expect(pickFor(PRESET_DRILLS, seat, 1, 0, [], [])).toBeNull();
});
test('search understands plain words', () => {
  const e = [{ name: 'Copycat', words: 'memory watch lights', seat: { min: 1, max: 9 }, go: 1 }, { name: 'Tug of war', words: 'pull line', seat: { min: 2, max: 2 }, go: 2 }, { name: 'Sound', words: 'volume mute quiet caller', go: 3 }];
  const got = (t: string) => search(e, t).map((x) => x.go);
  expect(got('two players')).toEqual([1, 2]); expect(got('memory')).toEqual([1]); expect(got('vol')).toEqual([3]); expect(got('games for 3')).toEqual([1]); expect(got('tug')).toEqual([2]); expect(got('zebra')).toEqual([]); expect(got('  ')).toEqual([]);
  expect(suits({ min: 2, max: 2 }, 3)).toBe(false);
});
const find = (id: string) => PRESET_DRILLS.find((d) => d.id === id);
test('every session is real, and only offers what can be played', () => {
  for (const p of PLANS) { for (const s of p.steps) expect(find(s.drill), s.drill).toBeTruthy(); const steps = fit(p, find, 4, p.min); expect(steps.length).toBeGreaterThan(1); expect(minutes(steps, p.min)).toBeLessThan(40); }
  expect(fit(PLANS[0], find, 2, 2).map((d) => d.mode)).not.toContain('memory_sequence');
});
test('hot potato: fewest burns is best', () => expect(seats({ mode: 'hot_potato' } as SessionRecord, { roster: [1, 2, 3, 4].map((slot) => ({ id: `${slot}`, slot })), caught: [1, 3, 2], buzzerScores: {}, p1Score: 0, p2Score: 0 }, 2)).toEqual([-2, -1]));
test('pod moves are judged on what was heard', () => {
  const t = (move: Try['move'], ...at: number[]): Try => ({ move, at, hex: [] });
  expect(verdict([t('double', 0, 210), t('double', 0, 150), t('double', 0, 400), t('hold'), t('lift', 5), t('stamp')])).toMatchObject({ double: 'yes', gap: 150, hold: 0, lift: 1, stamp: 0 });
  expect(verdict([t('double', 0), t('double', 0, 300)]).double).toBe('sometimes');
});
