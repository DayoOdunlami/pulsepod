import type { SessionRecord } from './drills';

// What a run says about you, in words. Everything here is worked out from the hits.
const s2 = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const good = (s: SessionRecord) => s.hits.filter((h) => h.outcome === 'hit' && h.reactionMs) as (SessionRecord['hits'][number] & { reactionMs: number })[];

/** Average speed in each round, for workouts that tire you between rounds. */
export function rounds(s: SessionRecord): { round: number; ms: number; hits: number }[] {
  const by = new Map<number, number[]>();
  for (const h of good(s)) by.set(h.round, [...(by.get(h.round) ?? []), h.reactionMs]);
  return [...by].sort((a, b) => a[0] - b[0]).map(([round, ms]) => ({ round, ms: mean(ms), hits: ms.length }));
}

export function freshAndTired(s: SessionRecord): { fresh: number; tired: number; cost: number } | null {
  const r = rounds(s);
  if (!s.work || r.length < 2 || r[0].round !== 1) return null;
  const tired = mean(r.slice(1).map((x) => x.ms));
  return { fresh: r[0].ms, tired, cost: tired - r[0].ms };
}

export function notes(s: SessionRecord): string[] {
  const t = s.stats, out: string[] = [], hits = good(s);
  if (hits.length < 4) return out;
  if (t.leftAvgMs != null && t.rightAvgMs != null && Math.abs(t.leftAvgMs - t.rightAvgMs) > 25) out.push(`Your ${t.leftAvgMs > t.rightAvgMs ? 'left' : 'right'} side was slower by ${s2(Math.abs(t.leftAvgMs - t.rightAvgMs))}`);
  if (!s.work && t.fatigueDeltaMs != null && Math.abs(t.fatigueDeltaMs) > 25) out.push(`You got ${t.fatigueDeltaMs > 0 ? 'slower' : 'faster'} by ${s2(Math.abs(t.fatigueDeltaMs))} in the second half`);
  const wrong = t.totalFalseTaps + t.totalMisses;
  if (wrong) out.push(`${wrong} missed or wrong`);
  return out;
}

/** Straight lines between pods, so he ran at least this far. */
export const distance = (c: { metres: number; perSecond: number }) => `At least ${c.metres < 10 ? c.metres.toFixed(1) : Math.round(c.metres)} metres, at ${c.perSecond.toFixed(1)} metres a second`;

export function deeper(s: SessionRecord): string[] {
  const hits = good(s), t = s.stats, out: string[] = [];
  if (s.covered) out.push(distance(s.covered));
  if (hits.length < 6) return out;
  if (t.fastestMs != null) out.push(`Quickest hit: ${s2(t.fastestMs)}`);
  const pods = new Map<number, number[]>();
  for (const h of hits) pods.set(h.podSlot, [...(pods.get(h.podSlot) ?? []), h.reactionMs]);
  const known = [...pods].filter(([, v]) => v.length >= 2).map(([n, v]) => [n, mean(v)] as const).sort((a, b) => b[1] - a[1]);
  if (known.length > 1 && known[0][1] - known.at(-1)![1] > 40) out.push(`Pod ${known[0][0]} was your slowest, at ${s2(known[0][1])}`);
  if (t.stdDevMs != null && t.avgMs) out.push(t.stdDevMs / t.avgMs < 0.2 ? 'Very steady from hit to hit' : t.stdDevMs / t.avgMs > 0.45 ? 'Your speed jumped about a lot' : 'Fairly steady from hit to hit');
  return out;
}

/** Oldest first: this person's runs of exactly this game, leaving out any that lost a pod. */
export function sameGame(all: SessionRecord[], s: SessionRecord): SessionRecord[] {
  return all.filter((x) => x.drillId === s.drillId && x.athleteId === s.athleteId && !x.dropped).sort((a, b) => a.finishedAt - b.finishedAt);
}

/** Compares the latest runs with the first ones. `values` are oldest first and higher is better. */
export function trend(values: number[]): { word: 'better' | 'worse' | 'same' | 'early'; pct: number; n: number } {
  if (values.length < 4) return { word: 'early', pct: 0, n: 0 };
  const n = Math.min(5, Math.floor(values.length / 2)), then = mean(values.slice(0, n)), now = mean(values.slice(-n));
  const pct = then ? Math.round(((now - then) / Math.abs(then)) * 100) : 0;
  return { word: Math.abs(pct) < 3 ? 'same' : pct > 0 ? 'better' : 'worse', pct: Math.abs(pct), n };
}

const list = (n: string[]) => (n.length < 2 ? n[0] ?? '' : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`);
/** How a game between people ended. Ties are ties. */
export function winnerOf(scores: [string, number][], how: 'most' | 'least'): { names: string[]; tie: boolean } {
  const best = (how === 'most' ? Math.max : Math.min)(...scores.map((s) => s[1]));
  const names = scores.filter((s) => s[1] === best).map((s) => s[0]);
  return { names, tie: names.length > 1 };
}
/** Who looks after which pod in Hot potato: pods are dealt out in order. */
export const guards = (people: string[], slots: number[]): [string, number[]][] => people.map((p, i) => [p, slots.filter((_, k) => k % people.length === i)]);

export interface Ending { head: string; lead: string }
export function ending(s: SessionRecord, live: { roster: { id: string; slot: number }[]; buzzerScores: Record<string, number>; caught: number[]; p1Score: number; p2Score: number }, names: string[]): Ending | null {
  const colours = ['Cyan', 'Amber', 'Green', 'Magenta', 'Violet', 'Blue'], who = (i: number) => names[i] ?? colours[i % 6];
  if (s.mode === 'versus_2p') {
    const { p1Hits: a, p2Hits: b } = s.stats;
    return { head: a === b ? 'A draw' : `${who(a > b ? 0 : 1)} wins`, lead: `${who(0)} ${a}, ${who(1)} ${b}` };
  }
  if (s.mode === 'tug_of_war') return { head: `${who(live.p1Score > live.p2Score ? 0 : 1)} wins`, lead: 'Pulled every light over' };
  if (s.mode === 'quiz_buzzer') {
    const scores = live.roster.map((r, i): [string, number] => [who(i), live.buzzerScores[r.id] ?? 0]).filter(([, n], i) => n > 0 || i < names.length).sort((a, b) => b[1] - a[1]);
    if (!scores.some((x) => x[1])) return { head: 'No points', lead: 'Nobody got one right' };
    const w = winnerOf(scores, 'most');
    return { head: w.tie ? 'A tie' : `${w.names[0]} wins`, lead: `${w.tie ? `${list(w.names)}. ` : ''}${scores.map(([n, v]) => `${n} ${v}`).join(', ')}` };
  }
  if (s.mode === 'hot_potato') {
    const passed = `Passed ${s.stats.totalHits} ${s.stats.totalHits === 1 ? 'time' : 'times'}`;
    if (names.length < 2) return { head: 'Boom!', lead: `${passed}. Pod ${live.caught.join(', then pod ')} blew.` };
    const g = guards(names, live.roster.map((r) => r.slot)), burnt = g.map(([n, pods]): [string, number] => [n, live.caught.filter((c) => pods.includes(c)).length]);
    const w = winnerOf(burnt, 'most');
    return { head: `${list(w.names)} got burnt`, lead: `${burnt.map(([n, v]) => `${n} ${v}`).join(', ')}. ${passed}.` };
  }
  return null;
}
