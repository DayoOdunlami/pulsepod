import type { PodColorId } from '../ble/protocol';
import type { AthleteProfile, SessionRecord } from './drills';

/** Ready-made players for visitors. They can play and win, but they are nobody in particular, so nothing is kept for them. */
export const GUESTS: AthleteProfile[] = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `guest-${n}`, name: `Player ${n}` }));
export const isGuest = (id: string) => id.startsWith('guest-');

/** Everyone in one game. Short of players, visitors make up the numbers. Too many, the first ones play. */
export function seated(here: AthleteProfile[], min: number, max: number): AthleteProfile[] {
  const all = [...here];
  // Player 2 sits second, so the name matches the seat where it can.
  while (all.length < min) { const free = GUESTS.filter((g) => !all.some((p) => p.id === g.id)); if (!free.length) break; all.push(free.find((g) => g.id === `guest-${all.length + 1}`) ?? free[0]); }
  return all.slice(0, max);
}

/** The run as it should be saved, or null when only visitors played. A family member's own numbers never come from a visitor. */
export function toKeep(s: SessionRecord, played: AthleteProfile[], together: boolean): SessionRecord | null {
  const real = played.filter((p) => !isGuest(p.id));
  if (!together) return isGuest(s.athleteId) ? null : s;
  if (!real.length) return null;
  const lead = isGuest(s.athleteId) ? real[0] : null;
  return { ...s, ...(lead && { athleteId: lead.id, athleteName: lead.name }), ...(s.with && { with: real.map((p) => p.id) }) };
}

/** Red is never a player: it means wrong, or burnt. */
export const PLAYER_COLOURS: PodColorId[] = ['blue', 'yellow', 'green', 'magenta', 'white', 'violet', 'cyan', 'amber'];
/** One colour each, never shared. People get their own if it is free, in playing order. `n` adds spares for pods nobody has. */
export function coloursFor(people: { colour?: PodColorId }[], n = people.length): PodColorId[] {
  const got: (PodColorId | undefined)[] = [];
  for (const p of people) got.push(p.colour && PLAYER_COLOURS.includes(p.colour) && !got.includes(p.colour) ? p.colour : undefined);
  const spare = PLAYER_COLOURS.filter((c) => !got.includes(c));
  return Array.from({ length: Math.max(n, people.length) }, (_, i) => got[i] ?? spare.shift() ?? 'white');
}

/** The last ten times exactly these people played this game: how many each has won. A tie between everyone is nobody's win. */
export function tally(all: SessionRecord[], s: SessionRecord, people: AthleteProfile[]): string {
  if (!s.match || s.match.who.length < 2 || s.match.who.some(isGuest)) return '';
  const key = (x: SessionRecord) => `${x.drillId.split('~')[0]}|${[...x.match!.who].sort().join()}`, same = all.filter((x) => x.match && key(x) === key(s)).sort((a, b) => b.finishedAt - a.finishedAt).slice(0, 10);
  if (same.length < 2) return '';
  const tied = (x: SessionRecord) => x.match!.won.length === x.match!.who.length, ties = same.filter(tied).length;
  const rows = s.match.who.map((id) => ({ name: people.find((p) => p.id === id)?.name ?? 'Someone', n: same.filter((x) => !tied(x) && x.match!.won.includes(id)).length })).sort((a, b) => b.n - a.n);
  return `Last ${same.length} games: ${rows.map((r) => `${r.name} ${r.n}`).join(', ')}${ties ? `, and ${ties} ${ties === 1 ? 'tie' : 'ties'}` : ''}`;
}
