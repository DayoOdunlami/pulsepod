import { expect, test } from 'vitest';
import type { SessionRecord } from './drills';
import { gettingBetter, records, week } from './history';

const mark = (s: SessionRecord) => (s.stats.avgMs == null ? null : { v: -s.stats.avgMs });
let n = 0;
const run = (who: string, drillId: string, avgMs: number | null, at: number, x: Partial<SessionRecord> = {}) => ({ id: `${n++}`, athleteId: who, athleteName: who, drillId, mode: 'speed_reflex', finishedAt: at, startedAt: at, hits: [], stats: { totalHits: 10, avgMs }, ...x }) as unknown as SessionRecord;
const MON = new Date(2026, 11, 28, 9).getTime(), DAY = 86400000;

test('the week starts on Monday', () => { const w = week([run('a', 'g', 500, MON), run('a', 'g', 500, MON - DAY), run('a', 'g', 500, MON - 8 * DAY)], MON + 3600e3); expect(w).toMatchObject({ runs: 1, lights: 10, before: 1 }); });
test('a Sunday still belongs to the week before', () => expect(week([run('a', 'g', 500, MON - 6 * DAY)], MON - DAY).runs).toBe(1));
test('says which way someone is going, and how many runs are still needed', () => {
  const a = [900, 880, 700, 690, 600, 590].map((v, i) => run('a', 'g~30', v, i + 1)), g = gettingBetter([...a, run('a', 'h~30', 800, 99), run('b', 'g~30', 100, 50)], 'a', mark);
  expect(g[0]).toMatchObject({ way: 'early', need: 3 }); expect(g[1].way).toBe('better'); expect(g[1].best.stats.avgMs).toBe(590);
});
test('a record compares like with like, and a run that lost a pod cannot hold one', () => {
  const r = records([run('a', 'g~30', 600, 1), run('b', 'g~30', 500, 2), run('b', 'g~60', 200, 3), run('a', 'g~30', 100, 4, { dropped: 1 }), run('a', 'q', null, 5)], mark);
  expect(r).toHaveLength(1); expect(r[0].athleteName).toBe('b'); expect(r[0].stats.avgMs).toBe(500);
});
