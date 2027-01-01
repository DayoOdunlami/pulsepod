import type { DrillConfig, DrillMode, SessionRecord } from './drills';
import type { Side } from './sides';
import { guards } from './story';

/** Several games in a row. For a family it finds one overall winner, for training it runs itself. */
export interface Plan { id: string; name: string; line: string; zone: 'Train' | 'Games'; min: number; max: number; own?: boolean; steps: { drill: string; set?: Partial<DrillConfig>; rest?: number }[] }
export const PLANS: Plan[] = [
  { id: 'quick', name: 'Quick match', line: 'Three games, one winner.', zone: 'Games', min: 2, max: 9, steps: [{ drill: 'preset-speed-30' }, { drill: 'preset-memory' }, { drill: 'preset-hot-potato' }] },
  { id: 'family', name: 'Family night', line: 'A bit of everything. Speed, memory, luck and brains.', zone: 'Games', min: 2, max: 9, steps: [{ drill: 'preset-speed-30' }, { drill: 'preset-hot-potato' }, { drill: 'preset-quiz-pods' }, { drill: 'preset-all-out' }, { drill: 'preset-memory' }] },
  { id: 'two', name: 'Just us two', line: 'Side by side, then turn by turn.', zone: 'Games', min: 2, max: 2, steps: [{ drill: 'preset-versus' }, { drill: 'preset-speed-30' }, { drill: 'preset-tug-of-war' }] },
  { id: 'warm', name: 'Warm up', line: 'Easy feet, then quicker.', zone: 'Train', min: 1, max: 1, steps: [{ drill: 'preset-home-base' }, { drill: 'preset-route' }, { drill: 'preset-speed-30', set: { durationSec: 60 } }] },
  { id: 'workout', name: 'Full workout', line: 'Feet, engine, then chase it tired.', zone: 'Train', min: 1, max: 1, steps: [{ drill: 'preset-home-base', set: { rounds: 3 }, rest: 30 }, { drill: 'preset-fresh-tired', rest: 60 }, { drill: 'preset-all-out', rest: 30 }, { drill: 'preset-home-base', set: { rounds: 3 }, rest: 30 }, { drill: 'preset-speed-30', set: { durationSec: 60 } }] },
  { id: 'sharp', name: 'Sharp mind', line: 'Hold back, listen, remember.', zone: 'Train', min: 1, max: 1, steps: [{ drill: 'preset-go-nogo' }, { drill: 'preset-color-hunt' }, { drill: 'preset-memory' }] },
];
/** Games everyone plays at once. Everything else is taken in turns. */
export const TOGETHER: DrillMode[] = ['quiz_buzzer', 'hot_potato', 'tug_of_war', 'versus_2p', 'hot_cold_radar'];

/** Only the steps these pods and people can play. */
export function fit(p: Plan, find: (id: string) => DrillConfig | undefined, pods: number, people: number): DrillConfig[] {
  return p.steps.flatMap((s) => { const d = find(s.drill); if (!d || d.minPods > pods || (TOGETHER.includes(d.mode) && people < 2) || (d.mode === 'versus_2p' && people <= 4 && people > pods)) return []; return [{ ...d, ...s.set }]; });
}
/** Roughly how long one go takes, in seconds. */
export function lasts(d: DrillConfig): number {
  if (d.mode === 'survival' || d.mode === 'memory_sequence') return 45;
  if (d.mode === 'bleep' || d.mode === 'wavelight_bleep') return 420;
  if (d.mode === 'hot_potato') return d.rounds * 20;
  if (d.mode === 'tug_of_war') return 40;
  if (d.mode === 'quiz_pods') return d.targetHits * 7;
  if (d.mode === 'hot_cold_radar' && d.limit) return d.limit;
  if (d.mode === 'quiz_buzzer' || d.mode === 'hot_cold_radar') return 180;
  const one = d.mode === 'all_out' ? 10 : d.endCondition === 'time' ? d.durationSec : d.targetHits * 1.4;
  return d.rounds * (one + 3) + (d.rounds - 1) * d.restSec;
}
export const minutes = (steps: DrillConfig[], people: number) => Math.max(1, Math.round(steps.reduce((a, d) => a + (lasts(d) + 15) * (TOGETHER.includes(d.mode) ? 1 : people), 0) / 60));

/** Who did how well in a game everyone played at once, in seat order. Higher is better. */
export function seats(s: SessionRecord, live: { roster: { id: string; slot: number }[]; buzzerScores: Record<string, number>; caught: number[]; p1Score: number; p2Score: number; sides?: Side[] }, n: number): number[] | null {
  if (s.mode === 'versus_2p' || s.mode === 'tug_of_war') {
    const score = (i: number) => (s.mode === 'tug_of_war' ? [live.p1Score, live.p2Score][i] : s.hits.filter((h) => h.outcome === 'hit' && h.player === i + 1).length);
    return Array.from({ length: n }, (_, seat) => score(live.sides ? live.sides.findIndex((x) => x.seats.includes(seat)) : seat) ?? 0);
  }
  if (s.mode === 'quiz_buzzer') return Array.from({ length: n }, (_, i) => live.buzzerScores[live.roster[i]?.id] ?? 0);
  if (s.mode === 'hot_potato') return guards(Array.from({ length: n }, (_, i) => String(i)), live.roster.map((r) => r.slot)).map(([, mine]) => 0 - live.caught.filter((c) => mine.includes(c)).length);
  return null;
}
export const placesOf = (scores: number[]) => scores.map((v) => 1 + scores.filter((o) => o > v).length);
