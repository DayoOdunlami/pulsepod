import type { SessionRecord } from './drills';

type Mark = (s: SessionRecord) => { v: number; big: string } | null;
export const NEEDS = 3;
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** This person's earlier runs of exactly this game. Pretend pods and real ones are never mixed. */
const before = (all: SessionRecord[], s: SessionRecord) => all.filter((x) => x.id !== s.id && x.drillId === s.drillId && x.athleteId === s.athleteId && !x.dropped && (x.transportKind === 'virtual') === (s.transportKind === 'virtual') && x.finishedAt <= s.finishedAt).sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 10);

/**
 * How a run compares with that person's own usual. 100 is their usual, 110 is a tenth better.
 * Usual is the middle of their last ten, so one lucky or lazy run can't move it much.
 */
export function fair(all: SessionRecord[], s: SessionRecord, mark: Mark): { score: number | null; need: number } {
  const past = before(all, s).map((x) => mark(x)?.v).filter((v): v is number => v != null), now = mark(s)?.v;
  if (now == null || s.dropped) return { score: null, need: 0 };
  if (past.length < NEEDS) return { score: null, need: NEEDS - past.length };
  const usual = middle(past);
  // Times are kept as minus numbers, so that bigger is always better. Counts get one added, so 1 against 2 isn't twice as good.
  const score = now < 0 ? (100 * usual) / now : (100 * (now + 1)) / (usual + 1);
  return { score: Math.round(Math.max(50, Math.min(200, score))), need: 0 };
}

export interface Row { id: string; name: string; big: string; score: number | null; need: number; place: number }
/** Everyone's go at the same game, best first. Fair play only decides it once everyone has a usual. */
export function table(all: SessionRecord[], runs: SessionRecord[], mark: Mark, on: boolean): { rows: Row[]; byFair: boolean } {
  const got = runs.map((s) => ({ s, m: mark(s), ...fair(all, s, mark) })), byFair = on && got.every((g) => g.score != null);
  const val = (g: (typeof got)[number]) => (g.s.dropped || !g.m ? -Infinity : byFair ? g.score! : g.m.v);
  const rows = got.map((g) => ({ id: g.s.athleteId, name: g.s.athleteName, big: g.m?.big ?? '', score: g.score, need: g.need, place: 1 + got.filter((o) => val(o) > val(g)).length }));
  return { rows: rows.sort((a, b) => a.place - b.place), byFair };
}
/** First place gets as many points as there are players, and ties share the higher place. */
export const points = (places: number[]) => places.map((p) => places.length - p + 1);
