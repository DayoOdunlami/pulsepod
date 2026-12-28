import type { SessionRecord } from './drills';
import { sameGame, trend } from './story';

type Mark = (s: SessionRecord) => { v: number } | null;

/** This week, starting Monday, and how many runs there were the week before. */
export function week(runs: SessionRecord[], now = Date.now()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const from = d.getTime(), last = new Date(d); last.setDate(last.getDate() - 7);
  const these = runs.filter((r) => r.finishedAt >= from);
  return { runs: these.length, lights: these.reduce((a, r) => a + r.stats.totalHits, 0), metres: Math.round(these.reduce((a, r) => a + (r.covered?.metres ?? 0), 0)), before: runs.filter((r) => r.finishedAt >= last.getTime() && r.finishedAt < from).length };
}

/** Each game one person plays, newest first: which way they are going, and their best. */
export function gettingBetter(all: SessionRecord[], who: string, mark: Mark) {
  const last = new Map<string, SessionRecord>();
  for (const r of all) if (r.athleteId === who && !r.dropped && mark(r) && (last.get(r.drillId)?.finishedAt ?? 0) < r.finishedAt) last.set(r.drillId, r);
  return [...last.values()].sort((a, b) => b.finishedAt - a.finishedAt).map((r) => {
    const past = sameGame(all, r).filter((x) => mark(x)), t = trend(past.map((x) => mark(x)!.v));
    return { last: r, way: t.word, pct: t.pct, need: Math.max(1, 4 - past.length), best: past.reduce((a, b) => (mark(b)!.v > mark(a)!.v ? b : a), r) };
  });
}

/** The best run of each game by anyone. A game played with several sets of rules counts the set played most, so like is compared with like. */
export function records(all: SessionRecord[], mark: Mark): SessionRecord[] {
  const sets = new Map<string, SessionRecord[]>();
  for (const r of all) if (!r.dropped && mark(r)) sets.set(r.drillId, [...(sets.get(r.drillId) ?? []), r]);
  const games = new Map<string, SessionRecord[]>();
  for (const [id, runs] of sets) { const g = id.split('~')[0], was = games.get(g); if (!was || runs.length > was.length) games.set(g, runs); }
  return [...games.values()].sort((a, b) => b.length - a.length).map((runs) => runs.reduce((a, b) => (mark(b)!.v > mark(a)!.v ? b : a)));
}
