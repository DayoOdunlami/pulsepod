import type { ReactNode } from 'react';
import type { DrillConfig, DrillMode, SessionRecord } from '../domain/drills';
import { huntMark } from '../domain/hunt';
import { bleepMark } from '../domain/bleep';
import { quizName } from '../domain/quiz';

export interface Cover { name: string; line: string; zone: 'Train' | 'Games'; bg: string; ink: string; tint: string; deep: string; pop: string; art: ReactNode; people: string; min: number; max: number }
const W = '#ffffff', K = '#121633', SUN = '#ffd91a';
const dot = (x: number, y: number, r = 26, f = 'var(--ink)', o = 1) => <circle key={`${x},${y},${r}`} cx={x} cy={y} r={r} fill={f} opacity={o} />;
const ring = (x: number, y: number, r: number, w = 10, o = 1) => <circle key={`r${x},${y},${r}`} cx={x} cy={y} r={r} fill="none" stroke="var(--ink)" strokeWidth={w} opacity={o} />;
const line = (d: string, w = 10, o = 1, c = 'var(--ink)') => <path key={d} d={d} fill="none" stroke={c} strokeWidth={w} opacity={o} strokeLinecap="round" strokeLinejoin="round" />;

// Each poster is a drawing of the game itself, on a 300 by 300 floor.
export const COVERS: Record<DrillMode | 'fresh', Cover> = {
  fresh: { name: 'Fresh, then tired', line: 'Chase lights. Work hard. Chase again. See what tired costs you.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#0b4f6c', ink: W, tint: '#6cc9ee', deep: '#0b4f6c', pop: '#ff8a3d',
    art: <>{[[40, 70], [95, 105], [150, 145], [205, 180], [260, 205]].map(([x, h], i) => <rect key={x} x={x - 20} y={270 - (i ? 270 - h : 0) - (i ? 0 : 200)} width="40" height={i ? 270 - h : 200} rx="6" fill={i ? 'var(--ink)' : 'var(--pop)'} opacity={i ? 0.9 - i * 0.14 : 1} />)}{line('M10 285h280', 10)}</> },
  speed_reflex: { name: 'Light chaser', line: 'One lights. Hit it. Find the next.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#1d3bd1', ink: W, tint: '#7f95ff', deep: '#1d3bd1', pop: '#5dffb0',
    art: <>{line('M50 220L120 90L200 210L255 80', 20, 0.35)}{dot(50, 220)}{dot(120, 90)}{dot(200, 210)}{dot(255, 80, 44, 'var(--pop)')}</> },
  go_no_go: { name: 'Red light', line: 'Hit green. Freeze on red.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#0b6e4a', ink: W, tint: '#4fdca2', deep: '#0b6e4a', pop: '#ff4b3a',
    art: <>{dot(95, 150, 82, 'var(--ink)')}{dot(222, 150, 62, 'var(--pop)')}{line('M196 150h52', 16, 1, W)}</> },
  color_hunt: { name: 'Colour call', line: 'Listen for the colour. Hit only that one.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#17181f', ink: W, tint: '#ffffff', deep: '#17181f', pop: '#ff5fae',
    art: <>{[['#22d3ee', 70, 80], ['#ffd91a', 150, 60], ['#ff4b3a', 235, 95], ['#2ee07a', 60, 190], ['#a06bff', 235, 205]].map(([c, x, y]) => dot(+x, +y, 30, String(c)))}{dot(148, 170, 54, 'var(--pop)')}{ring(148, 170, 76, 8)}</> },
  route: { name: 'Your route', line: 'Set the order once. Then race it.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#0f5d3f', ink: W, tint: '#6fe3ae', deep: '#0f5d3f', pop: '#c8ff3d',
    art: <>{line('M45 235V75H150V235H255V75', 16, 0.45)}{[[45, 235], [45, 75], [150, 75], [150, 235], [255, 235]].map(([x, y]) => dot(x, y, 26))}{dot(255, 75, 42, 'var(--pop)')}</> },
  bleep: { name: 'Bleep test', line: 'End to end before the beep. It keeps getting quicker.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#4b1a6b', ink: W, tint: '#c79af0', deep: '#4b1a6b', pop: '#5dffb0',
    art: <>{line('M50 70H250M250 125H50M50 180H250M250 235H50', 12, 0.4)}{dot(50, 70, 14)}{dot(250, 125, 18)}{dot(50, 180, 24)}{dot(250, 235, 44, 'var(--pop)')}</> },
  wavelight_bleep: { name: 'Wavelight bleep', line: 'Track light pacer, Yo-Yo IR1, box loops, VO₂max, and multi-runner.', zone: 'Train', people: 'One to four', min: 1, max: 4, bg: '#0c2340', ink: W, tint: '#6be5ff', deep: '#0c2340', pop: '#ffd91a',
    art: <>{line('M36 150H264', 14, 0.35)}{line('M36 150H192', 14, 0.95, '#5dffb0')}{dot(36, 150, 24, '#5dffb0')}{dot(112, 150, 18, '#38bdf8')}{dot(192, 150, 32, 'var(--pop)')}{dot(264, 150, 24, '#5dffb0')}{ring(192, 150, 52, 8, 0.55)}</> },
  home_base: { name: 'Home base', line: 'Out to a light. Back to the middle. Repeat.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#c93a1f', ink: W, tint: '#ff8a70', deep: '#c93a1f', pop: SUN,
    art: <>{[[50, 60], [250, 60], [40, 235], [260, 235]].map(([x, y]) => line(`M150 150L${x} ${y}`, 12, 0.45))}{[[50, 60], [250, 60], [40, 235], [260, 235]].map(([x, y]) => dot(x, y, 24))}{dot(150, 150, 50, 'var(--pop)')}</> },
  survival: { name: 'Last light', line: 'Every hit gives you less time. Three misses and out.', zone: 'Train', people: 'One player', min: 1, max: 1, bg: '#7a0f2b', ink: W, tint: '#ff7d9c', deep: '#7a0f2b', pop: '#ff9d2e',
    art: <>{ring(150, 150, 130, 10, 0.3)}{ring(150, 150, 98, 14, 0.5)}{ring(150, 150, 64, 18, 0.8)}{dot(150, 150, 30, 'var(--pop)')}</> },
  all_out: { name: 'Clear the floor', line: 'They all light. Put every one out.', zone: 'Train', people: 'One or more', min: 1, max: 9, bg: SUN, ink: K, tint: SUN, deep: '#8a6a00', pop: '#e8452c',
    art: <>{[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => dot(60 + c * 90, 60 + r * 90, 34, (r + c) % 4 === 1 ? 'var(--pop)' : 'var(--ink)')))}</> },
  hot_cold_radar: { name: 'Hotter, colder', line: 'Hide the pods. Hunt them by sound.', zone: 'Games', people: 'Everyone', min: 1, max: 9, bg: '#0a6c8f', ink: W, tint: '#5fd4f7', deep: '#0a6c8f', pop: '#ff5a2e',
    art: <>{ring(215, 85, 190, 12, 0.25)}{ring(215, 85, 140, 12, 0.45)}{ring(215, 85, 92, 12, 0.7)}{dot(215, 85, 44, 'var(--pop)')}{line('M40 270q30 -60 70 -50t60 -45', 12, 1)}</> },
  quiz_buzzer: { name: 'Buzzers', line: 'First to hit answers. You run the quiz.', zone: 'Games', people: 'Two or more', min: 2, max: 9, bg: '#c4185f', ink: W, tint: '#ff7fb2', deep: '#c4185f', pop: SUN,
    art: <>{dot(150, 160, 112)}{dot(150, 145, 84, 'var(--pop)')}{line('M150 20v-30M40 60l-22-22M260 60l22-22', 14)}</> },
  quiz_pods: { name: 'Quiz pods', line: 'Lumo asks. Every pod is an answer. Run to the right one.', zone: 'Games', people: 'One or more', min: 1, max: 9, bg: '#8a3a12', ink: W, tint: '#ffab7d', deep: '#8a3a12', pop: SUN,
    art: <>{dot(62, 92, 46, '#6f8bff')}{dot(238, 92, 46, '#2ee07a')}{dot(62, 232, 46, '#ff7fd0')}{dot(238, 232, 58, 'var(--pop)')}{line('M122 128q4 -40 34 -36t22 38q-6 16 -26 26v18', 14)}{dot(152, 206, 10)}</> },
  hot_potato: { name: 'Hot potato', line: 'Hit it to pass it on. Nobody knows when it blows.', zone: 'Games', people: 'Two or more', min: 2, max: 9, bg: '#ff8a1f', ink: K, tint: '#ffb066', deep: '#a84e00', pop: '#d61f1f',
    art: <>{dot(140, 180, 96)}{line('M205 108q30 -46 62 -22', 14)}{dot(272, 82, 24, 'var(--pop)')}{line('M272 40v-22M300 60l18-14M304 92h20', 10)}</> },
  tug_of_war: { name: 'Tug of war', line: 'Pods in a line. Pull the light to your end.', zone: 'Games', people: 'Two, or two teams', min: 2, max: 6, bg: '#4a2fbd', ink: W, tint: '#a796ff', deep: '#4a2fbd', pop: '#ffb21a',
    art: <>{line('M10 150h280', 14, 0.35)}{[30, 90, 150].map((x) => dot(x, 150, 26, '#4fe3ff'))}{[210, 270].map((x) => dot(x, 150, 26, 'var(--pop)'))}{line('M180 60v180', 10)}</> },
  versus_2p: { name: 'Head to head', line: 'Everyone has a colour. Chase your own.', zone: 'Games', people: 'Two or more, or teams', min: 2, max: 6, bg: '#0f7d78', ink: W, tint: '#5fe0d8', deep: '#0f7d78', pop: '#ffb21a',
    art: <>{line('M40 60L130 150L50 240', 22, 1, '#4fe3ff')}{line('M260 60L170 150L250 240', 22, 1, 'var(--pop)')}{dot(130, 150, 34, '#4fe3ff')}{dot(170, 150, 34, 'var(--pop)')}</> },
  memory_sequence: { name: 'Copycat', line: 'Watch the lights, then play them back.', zone: 'Games', people: 'One or more', min: 1, max: 9, bg: '#2a2f8f', ink: W, tint: '#9aa2ff', deep: '#2a2f8f', pop: '#ff9ddf',
    art: <>{line('M60 70L230 100L90 170L240 240', 12, 0.4)}{dot(60, 70, 20)}{dot(230, 100, 30)}{dot(90, 170, 40)}{dot(240, 240, 52, 'var(--pop)')}</> },
};
type Kind = { mode: DrillMode; work?: boolean };
export const coverFor = (k: Kind): Cover => COVERS[k.work ? 'fresh' : k.mode];
export const coverOf = (d: DrillConfig): Cover => (d.isCustom ? { ...coverFor(d), name: d.name } : coverFor(d));
export const ORDER: (DrillMode | 'fresh')[] = ['wavelight_bleep', 'bleep', 'speed_reflex', 'fresh', 'route', 'home_base', 'go_no_go', 'color_hunt', 'survival', 'all_out', 'hot_cold_radar', 'quiz_pods', 'quiz_buzzer', 'hot_potato', 'tug_of_war', 'versus_2p', 'memory_sequence'];

export const s2 = (ms: number | null | undefined) => (ms == null ? null : `${(ms / 1000).toFixed(2)}s`);
// The one number that sums up a run, and whether bigger is better.
export function mark(s: SessionRecord): { big: string; unit: string; v: number } | null {
  const t = s.stats;
  switch (s.mode) {
    case 'survival': return { big: String(t.totalHits), unit: t.totalHits === 1 ? 'light survived' : 'lights survived', v: t.totalHits };
    case 'memory_sequence': return s.knockout ? null : { big: String(t.maxSequence), unit: 'in a row', v: t.maxSequence };
    case 'bleep':
    case 'wavelight_bleep': return s.bleep ? bleepMark(s.bleep) : null;
    case 'quiz_pods': return { big: String(t.totalHits), unit: 'right first time', v: t.totalHits };
    case 'quiz_buzzer': case 'hot_potato': case 'tug_of_war': case 'versus_2p': return null;
    case 'hot_cold_radar': { if (s.hunt) return huntMark(s.hunt, s.hits.length); const ms = s.hits.reduce((a, h) => a + (h.reactionMs ?? 0), 0); return ms ? { big: `${Math.round(ms / 1000)}s`, unit: `to find ${s.hits.length === 1 ? 'it' : `all ${s.hits.length}`}`, v: -ms } : null; }
    default: return t.avgMs == null ? null : { big: s2(t.avgMs)!, unit: 'average per light', v: -t.avgMs };
  }
}
export function best(all: SessionRecord[], drillId: string, who: string, not?: string) {
  // A run that lost a pod is kept, but it was not the same game, so it cannot be the best.
  let b: SessionRecord | null = null;
  for (const s of all) { const m = s.drillId === drillId && s.athleteId === who && s.id !== not && !s.dropped ? mark(s) : null; if (m && (!b || m.v > mark(b)!.v)) b = s; }
  return b;
}
export function facts(d: DrillConfig) {
  if (d.work) return `${d.rounds} rounds, ${d.restSec}s of work between`;
  if (d.mode === 'hot_cold_radar') return `${d.oneByOne ? 'Find them one by one' : 'Find any'}${d.limit ? `, ${d.limit < 120 ? `${d.limit} seconds` : `${d.limit / 60} minutes`}` : ', no time limit'}`;
  if (d.mode === 'quiz_pods') return `${d.targetHits} questions. ${quizName(d.quiz ?? { kind: 'times' })}`;
  if (d.mode === 'quiz_buzzer') return 'As long as you like';
  if (d.mode === 'hot_potato') return `${d.rounds} ${d.rounds === 1 ? 'round' : 'rounds'}. ${d.potato === 'blind' ? 'No warning' : d.potato === 'own' ? 'Your own colours' : 'Heats up'}`;
  if (d.mode === 'versus_2p') return d.win === 'first' ? `First hit, up to ${d.targetHits}` : `Most hits in ${d.durationSec} seconds`;
  if (d.mode === 'tug_of_war') return 'First to win';
  if (d.mode === 'bleep') return 'Until you miss two beeps';
  if (d.mode === 'wavelight_bleep') return 'Léger MSFT, UK 15m & Yo-Yo IR1';
  if (d.mode === 'survival') return 'Three misses';
  if (d.mode === 'memory_sequence') return 'Until you miss';
  if (d.mode === 'all_out') return `${d.rounds} ${d.rounds === 1 ? 'round' : 'rounds'}`;
  const one = d.endCondition === 'time' ? `${d.durationSec} seconds` : `${d.targetHits} lights`;
  return d.rounds > 1 ? `${d.rounds} rounds of ${one}` : one;
}
