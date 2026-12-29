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
