import type { DrillConfig, SessionRecord } from './drills';

export type Sort = 'standard' | 'most' | 'rested';
export interface Seats { min: number; max: number }
const base = (id: string) => id.split('~')[0];

/** How often, and how lately, any of these people played each game. */
export function played(runs: SessionRecord[], who: string[]) {
  const m = new Map<string, { n: number; last: number }>();
  for (const r of runs) { if (!who.includes(r.athleteId) && !r.with?.some((i) => who.includes(i))) continue; const k = base(r.drillId), x = m.get(k) ?? { n: 0, last: 0 }; m.set(k, { n: x.n + 1, last: Math.max(x.last, r.finishedAt) }); }
  return m;
}
export function order(drills: DrillConfig[], sort: Sort, runs: SessionRecord[], who: string[]): DrillConfig[] {
  if (sort === 'standard') return drills;
  const p = played(runs, who), at = new Map(drills.map((d, i) => [d.id, i]));
  const key = (d: DrillConfig) => (sort === 'most' ? -(p.get(d.id)?.n ?? 0) : p.get(d.id)?.last ?? 0);
  return [...drills].sort((a, b) => key(a) - key(b) || at.get(a.id)! - at.get(b.id)!);
}
/** 3 stands for three or more. */
export const suits = (s: Seats, n: number) => n === 0 || (n >= 3 ? s.max >= 3 : s.min <= n && s.max >= n);

/** Something that fits who is playing and the pods they have, leaning towards what they have not played lately. */
export function pickFor(drills: DrillConfig[], seat: (d: DrillConfig) => Seats, people: number, pods: number, runs: SessionRecord[], who: string[], not: string[] = [], r: () => number = Math.random): DrillConfig | null {
  // Alone, anything for one. Together, games for everyone at once come first, and turn taking fills in if there are none.
  const can = drills.filter((d) => d.minPods <= pods), all = can.filter((d) => { const s = seat(d); return people > 1 ? s.max >= people && s.min <= people : s.min === 1; });
  const pool = all.length ? all : can.filter((d) => seat(d).min === 1), fresh = pool.filter((d) => !not.includes(d.id)), use = fresh.length ? fresh : pool;
  if (!use.length) return null;
  const rested = order(use, 'rested', runs, who), half = rested.slice(0, Math.max(1, Math.ceil(rested.length / 2)));
  return half[Math.floor(r() * half.length)];
}

const NUM: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', solo: '1', alone: '1', everyone: 'everyone' };
const SKIP = new Set(['for', 'the', 'a', 'an', 'of', 'with', 'and', 'to', 'my', 'game', 'games', 'player', 'players', 'people', 'person']);
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map((w) => NUM[w] ?? w);
export interface Entry<T> { name: string; words: string; seat?: Seats; go: T }
/** Every word typed must match the start of a word. A number means that many players. Names count for more. */
export function search<T>(entries: Entry<T>[], text: string): Entry<T>[] {
  const want = words(text).filter((w) => !SKIP.has(w)); if (!want.length) return [];
  return entries.map((e, i) => {
    const name = words(e.name), rest = words(e.words); let score = 0;
    for (const w of want) {
      if (/^\d$/.test(w)) { if (e.seat ? suits(e.seat, Math.min(3, +w)) : rest.includes(w)) { score += 1; continue; } return null; }
      if (name.some((x) => x.startsWith(w))) score += 3; else if (rest.some((x) => x.startsWith(w))) score += 1; else return null;
    }
    return { e, score, i };
  }).filter((x) => !!x).sort((a, b) => b.score - a.score || a.i - b.i).map((x) => x.e);
}
