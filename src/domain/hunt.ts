import type { DrillConfig, SessionRecord } from './drills';

// Hotter, colder. Hide the pods, and hunt them by how strong their signal is.
/** What one pod is worth: three, less one for each hint, and always at least one. */
export const WORTH = 3;
export const worth = (hints: number) => Math.max(1, WORTH - hints);

export interface HuntResult {
  hidden: number;
  /** Seconds allowed, or 0 for as long as it takes. */
  limit: number;
  points: number;
  hints: number;
  ms: number;
}
/** Runs are only compared when the hunt was the same: as many pods, lit or dark, any order or one at a time, and as long to do it. A V means people took turns. */
export const huntKey = (d: DrillConfig, pods: number) => `${hiding(d, pods)}${d.glow ? 'g' : ''}${d.oneByOne ? 'o' : ''}t${d.limit ?? 0}${d.turns ? 'V' : ''}`;
export const hiding = (d: DrillConfig, pods: number) => Math.max(1, Math.min(d.use ?? 99, pods || 4));

/** Most points, and between equals the quicker. Fewer hints always means more points, so this is fewest hints and then fastest when all are found. */
export function huntMark(r: HuntResult, found: number): { big: string; unit: string; v: number } {
  return { big: String(r.points), unit: `${r.points === 1 ? 'point' : 'points'}, ${found} of ${r.hidden} found`, v: r.points - Math.min(0.99, r.ms / 1e7) };
}
const clock = (ms: number) => { const s = Math.round(ms / 1000); return s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60}s` : ''}`; };
export function huntNotes(s: SessionRecord): string[] {
  const r = s.hunt; if (!r) return [];
  const out: string[] = [], hits = s.hits.filter((h) => h.reactionMs);
  if (hits.length && hits.length === r.hidden) out.push(`Found them all in ${clock(r.ms)}`); else if (r.limit) out.push(`Time limit: ${clock(r.limit * 1000)}`);
  if (hits.length) out.push(r.hints ? `${r.hints} ${r.hints === 1 ? 'hint' : 'hints'}` : 'No hints');
  const worst = [...hits].sort((a, b) => b.reactionMs! - a.reactionMs!)[0];
  if (hits.length > 1) out.push(`Hardest to find: pod ${worst.podSlot}, ${clock(worst.reactionMs!)}`);
  return out;
}

/** How much stronger another pod must be, and for how many looks, before the phone leaves the one it is leading to. */
export const CLEARLY = 6, LOOKS = 3;
/** Any order: stay with one pod until another is clearly nearer, so two hidden close together don't fight over the phone. */
export class Nearest {
  private ahead = new Map<string, number>();
  now: string | null = null;
  /** Smoothed signal for each pod still hidden, in dBm. Call once for each fresh look at a pod that is not the one being followed. */
  choose(signal: Map<string, number>, left: string[], looked?: string): string | null {
    const known = left.filter((id) => signal.has(id)).sort((a, b) => signal.get(b)! - signal.get(a)!);
    if (!this.now || !left.includes(this.now)) { this.now = known[0] ?? null; this.ahead.clear(); return this.now; }
    if (looked && looked !== this.now && left.includes(looked)) {
      const n = (signal.get(looked) ?? -999) - (signal.get(this.now) ?? -999) >= CLEARLY ? (this.ahead.get(looked) ?? 0) + 1 : 0;
      this.ahead.set(looked, n);
      if (n >= LOOKS) { this.now = looked; this.ahead.clear(); }
    }
    return this.now;
  }
}
