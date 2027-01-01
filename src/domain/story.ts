import { bleepNotes } from './bleep';
import { huntNotes } from './hunt';
import type { Side } from './sides';
import type { HitRecord, SessionRecord } from './drills';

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
  if (s.bleep) return bleepNotes(s);
  if (s.hunt) return huntNotes(s);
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
  if (hits.length < 6 || s.bleep || s.hunt) return out;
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

export interface Ending { head: string; lead: string; /** Seats that won. */ won: number[]; board: { name: string; big: string; note?: string; place: number }[] }
export function ending(s: SessionRecord, live: { roster: { id: string; slot: number }[]; buzzerScores: Record<string, number>; caught: number[]; p1Score: number; p2Score: number; sides?: Side[]; drill?: { win?: string } | null; relay?: { players: { name: string; out: number; missed: number; best: number }[] } | null }, names: string[]): Ending | null {
  const who = (i: number) => names[i] ?? `Player ${i + 1}`, slots = live.roster.map((r) => r.slot);
  /** How quick one person was, whatever the game was really about. */
  const speed = (mine: (h: HitRecord) => boolean) => { const t = s.hits.filter((h) => h.outcome === 'hit' && h.reactionMs && mine(h)).map((h) => h.reactionMs!); return t.length ? `${(mean(t) / 1000).toFixed(2)}s a hit` : undefined; };
  const end = (scores: number[], show: (n: number) => string, note: (i: number) => string | undefined, lead: string, best = Math.max(...scores), called = scores.map((_, i) => who(i))): Ending => {
    const won = scores.flatMap((v, i) => (v === best ? [i] : [])), w = won.map((i) => called[i]);
    return { head: won.length === scores.length ? 'A tie' : w.length > 1 ? `${list(w)} win` : `${w[0]} wins`, lead, won, board: scores.map((v, i) => ({ name: called[i], big: show(v), note: note(i), place: 1 + scores.filter((o) => o > v).length })).sort((x, y) => x.place - y.place) };
  };
  if (s.mode === 'versus_2p' || s.mode === 'tug_of_war') {
    const sides = live.sides ?? [0, 1].map((i) => ({ name: who(i), seats: [i] })), tug = s.mode === 'tug_of_war', first = live.drill?.win === 'first';
    const crew = (i: number) => (sides[i].seats.length > 1 || sides.some((x) => x.seats.length > 1) ? list(sides[i].seats.map(who)) : undefined);
    const e = end(tug ? [live.p1Score, live.p2Score] : sides.map((_, i) => s.hits.filter((h) => h.outcome === 'hit' && h.player === i + 1).length), tug ? (n) => (n ? 'Won' : '') : String,
      (i) => [crew(i), tug ? undefined : speed((h) => h.player === i + 1)].filter(Boolean).join('. ') || undefined, tug ? 'Pulled every light over.' : first ? 'First to hit takes the point.' : 'Most hits wins.', undefined, sides.map((x) => x.name));
    return { ...e, won: e.won.flatMap((i) => sides[i].seats) };
  }
  if (s.knockout && live.relay) {
    // Still in beats out, and out later beats out sooner.
    const all = live.relay.players, e = end(all.map((p) => p.out || 1e6), () => '', (i) => (all[i].out ? `Missed at ${all[i].missed}` : 'Never out'), 'Last one in wins.');
    return { ...e, lead: e.won.length > 1 ? `Nobody could copy ${Math.max(...all.map((p) => p.missed))} in a row.` : e.lead, board: e.board.map((b) => { const p = all.find((x) => x.name === b.name); return { ...b, big: p?.best ? `${p.best} in a row` : 'None' }; }) };
  }
  if (s.mode === 'quiz_buzzer') {
    const n = Math.max(names.length, ...live.roster.map((r, i) => (live.buzzerScores[r.id] ? i + 1 : 0))), scores = Array.from({ length: n }, (_, i) => live.buzzerScores[live.roster[i]?.id] ?? 0);
    if (!scores.some(Boolean)) return { head: 'No points', lead: 'Nobody got one right.', won: [], board: [] };
    return end(scores, String, (i) => speed((h) => h.podSlot === slots[i]), 'Most right answers wins.');
  }
  if (s.mode === 'hot_potato') {
    const passed = `Passed ${s.stats.totalHits} ${s.stats.totalHits === 1 ? 'time' : 'times'}.`;
    if (names.length < 2) return { head: 'Boom!', lead: `${passed} Pod ${live.caught.join(', then pod ')} blew.`, won: [], board: [] };
    const g = guards(names, slots), burnt = g.map(([, pods]) => 0 - live.caught.filter((c) => pods.includes(c)).length), worst = winnerOf(g.map(([n], i) => [n, burnt[i]]), 'least');
    return end(burnt, (n) => (n ? `Burnt ${n === -1 ? 'once' : n === -2 ? 'twice' : `${-n} times`}` : 'Safe'), (i) => speed((h) => g[i][1].includes(h.podSlot)), worst.names.length === names.length ? `Everyone got burnt the same. ${passed}` : `${list(worst.names)} got burnt most. ${passed}`);
  }
  return null;
}
