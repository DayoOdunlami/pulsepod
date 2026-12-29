import type { SessionRecord } from './drills';

// The bleep test. The standard one is 20 metres: 8.5 km/h, then half a km/h quicker about every minute.
// A smaller room keeps the same speeds. The beep still comes every 20 metres or so, you just turn more often in between.
export const TOP = 21;
export const kmh = (level: number) => 8 + level * 0.5;
/** Runs between beeps: one in a 20 metre room, two in 10, four in 5. */
export const runsPerBeep = (metres: number, wall = false) => evened(Math.max(1, Math.round(20 / metres)), wall && metres * 10);
/** With one pod, there and back is the smallest thing we can check, so the beep has to find him at the pod. In a long room it is one run a beep, wall then pod. */
const evened = (runs: number, tenths: number | false) => (tenths && runs > 1 ? 2 * Math.max(1, Math.round(100 / tenths)) : runs);

export interface Pace {
  /** Runs from end to end between two beeps. */
  runs: number;
  /** How long one run takes at level 1. */
  runMs: number;
}
export const paceFor = (metres: number, wall = false): Pace => ({ runs: runsPerBeep(metres, wall), runMs: (metres / kmh(1)) * 3600 });
/** No distance: his own easy pace is level 1, and it quickens just as the real one does. */
export const paceFrom = (runMs: number, wall = false): Pace => { const runs = Math.max(1, Math.round(8471 / runMs)); return { runs: wall && runs > 1 ? 2 * Math.max(1, Math.round(4236 / runMs)) : runs, runMs }; };
export const gapMs = (p: Pace, level: number) => (p.runs * p.runMs * kmh(1)) / kmh(level);
/** Beeps in a level: as many as fit closest to a minute. */
export const beepsIn = (p: Pace, level: number) => Math.max(1, Math.round(60000 / gapMs(p, level) + 1e-6));
export const total = (p: Pace) => { let n = 0; for (let l = 1; l <= TOP; l++) n += beepsIn(p, l); return n; };
/** Which level and shuttle the nth beep belongs to, counting from one. */
export function at(p: Pace, n: number): { level: number; shuttle: number; of: number } {
  let left = n;
  for (let level = 1; ; level++) { const of = beepsIn(p, level); if (left <= of || level === TOP) return { level, shuttle: Math.min(left, of), of }; left -= of; }
}

export interface BleepResult {
  /** 0 when nobody said how long the room is. */
  room: number;
  /** One pod and a wall, so only every other end is checked. */
  wall?: boolean;
  level: number; shuttle: number;
  /** Beeps beaten. */
  made: number;
  ms: number;
  pace: Pace;
  /** For each beep that was checked: how early he was, in ms. Less than nothing is late, null never got there. */
  spare: [beep: number, ms: number | null][];
}
export const official = (r: BleepResult) => r.room === 20 && !r.wall;
const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export function bleepMark(r: BleepResult): { big: string; unit: string; v: number } {
  if (!r.room) return { big: clock(r.ms), unit: 'minutes kept up', v: Math.round(r.ms / 1000) };
  return { big: r.made ? `${r.level}.${r.shuttle}` : '0', unit: official(r) ? 'level reached' : 'level reached, by estimate', v: r.made };
}
/** How much time was left at the beep in each level, as a share of the gap. That is the honest picture of tiring. */
export function byLevel(r: BleepResult): { level: number; left: number }[] {
  const m = new Map<number, number[]>();
  for (const [n, ms] of r.spare) { const { level } = at(r.pace, n); m.set(level, [...(m.get(level) ?? []), ms == null ? -0.25 : Math.max(-0.25, ms / gapMs(r.pace, level))]); }
  return [...m].map(([level, v]) => ({ level, left: v.reduce((a, b) => a + b, 0) / v.length }));
}
export function bleepNotes(s: SessionRecord): string[] {
  const r = s.bleep; if (!r?.made) return [];
  const out: string[] = [], ls = byLevel(r), easy = ls.filter((l, i) => ls.slice(0, i + 1).every((x) => x.left >= 0.15)).at(-1);
  if (r.room) out.push(`Fastest pace held: ${kmh(r.level).toFixed(1)} km an hour`);
  else if (r.level > 1) out.push(`You finished ${Math.round((kmh(r.level) / kmh(1) - 1) * 100)}% quicker than you started`);
  if (easy && easy.level < r.level) out.push(`It got tight after level ${easy.level}`);
  const late = r.spare.filter(([, ms]) => ms == null || ms < 0).length;
  if (late > 2) out.push(`Late ${late} times, and you caught up`);
  if (r.room && !official(r)) out.push(r.room < 20 ? 'More turns than a 20 metre test, so the level is an estimate' : 'Not the standard 20 metres, so the level is an estimate');
  return out;
}
