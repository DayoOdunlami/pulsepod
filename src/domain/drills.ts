import type { BleepResult } from './bleep';
import type { HuntResult } from './hunt';
import type { PodColorId } from '../ble/protocol';
import type { Age } from './questions';
import type { Quiz } from './quiz';

export type DrillWorld = 'train' | 'play';

export type DrillMode =
  | 'speed_reflex'
  | 'go_no_go'
  | 'color_hunt'
  | 'home_base'
  | 'memory_sequence'
  | 'versus_2p'
  | 'survival'
  | 'all_out'
  | 'quiz_buzzer'
  | 'quiz_pods'
  | 'hot_potato'
  | 'tug_of_war'
  | 'hot_cold_radar'
  | 'route'
  | 'bleep'
  | 'wavelight_bleep';

export type TransitionMode = 'hit' | 'hit_or_timeout' | 'fixed_tempo';
export type EndCondition = 'time' | 'hits';

export interface DrillConfig {
  id: string;
  /** route mode: pod slots in the order they light */
  route?: number[];
  /** Bleep test: metres from end to end, or 0 to just run. Left out, it is whatever the room is known to be. */
  room?: number;
  /** Hotter, colder: how many pods to hide. Bleep test: how many pods are out. The first is his start, the last is where he turns, and any between are pacers. */
  use?: number;
  /** Bleep test: the far end is his to tap too. Nothing offers this now, because the tap costs time the real test doesn't. */
  both?: boolean;
  /** Head to head: most hits when time runs out, or a point to whoever hits theirs first. */
  win?: 'most' | 'first';
  /** Head to head with three or four: two teams, not everyone alone. */
  teams?: boolean;
  /** Copycat with two or more is a knockout unless this is false: one growing pattern, passed on after so many are copied, and so many misses before you are out. */
  knockout?: boolean;
  patterns?: number;
  misses?: number;
  /** Hotter, colder: a hidden pod lights up as you get close. */
  glow?: boolean;
  /** Hotter, colder: the phone picks which pod to find. Left out, any of them counts and it leads to the nearest. */
  oneByOne?: boolean;
  /** Hotter, colder: seconds to find as many as you can, or 0 for as long as it takes. */
  limit?: number;
  /** Hotter, colder: one go each, and the most points wins. Left out, everyone hunts together. */
  turns?: boolean;
  /** Hot potato's lights: blue to red as the fuse burns, the colour of whoever's pod it is, or one colour with no warning at all. */
  potato?: 'heat' | 'own' | 'blind';
  /** What quiz pods ask about. */
  quiz?: Quiz;
  /** The gap between rounds is hard work, not rest. */
  work?: boolean;
  name: string;
  subtitle: string;
  world?: DrillWorld;
  mode: DrillMode;
  isCustom: boolean;
  minPods: number;
  targetColors: PodColorId[];
  distractorColor: PodColorId;
  distractorChance: number;
  player2Color: PodColorId;
  simultaneousLights: number;
  transition: TransitionMode;
  lightTimeoutMs: number;
  delayMinMs: number;
  delayMaxMs: number;
  endCondition: EndCondition;
  durationSec: number;
  targetHits: number;
  rounds: number;
  restSec: number;
  soundEnabled: boolean;
  voiceEnabled: boolean;
}

export interface HitRecord {
  id: string;
  round: number;
  podId: string;
  podSlot: number;
  podName: string;
  colorId: PodColorId;
  outcome: 'hit' | 'miss' | 'false_tap';
  reactionMs: number | null;
  hardwareTimed: boolean;
  /** Which side hit it, counting from one. */
  player?: number;
  atElapsedMs: number;
}

export interface PerPodStats {
  podId: string;
  podSlot: number;
  podName: string;
  hits: number;
  misses: number;
  falseTaps: number;
  avgMs: number | null;
  fastestMs: number | null;
}

export type ArenaFormation = 'grid' | 'arc' | 'court' | 'line' | 'star';

export interface AthleteProfile {
  id: string;
  name: string;
  /** So the quiz asks the right questions. */
  age?: Age;
  /** Their colour on the pods, when nobody ahead of them has it. */
  colour?: PodColorId;
}

export interface SessionStats {
  totalHits: number;
  totalMisses: number;
  totalFalseTaps: number;
  accuracyPct: number;
  avgMs: number | null;
  fastestMs: number | null;
  medianMs: number | null;
  stdDevMs: number | null;
  firstHalfAvgMs: number | null;
  secondHalfAvgMs: number | null;
  fatigueDeltaMs: number | null;
  leftAvgMs: number | null;
  rightAvgMs: number | null;
  p1Hits: number;
  p2Hits: number;
  p1AvgMs: number | null;
  p2AvgMs: number | null;
  maxSequence: number;
  perPod: PerPodStats[];
}

export interface SessionRecord {
  id: string;
  drillId: string;
  drillName: string;
  mode: DrillMode;
  athleteId: string;
  athleteName: string;
  startedAt: number;
  finishedAt: number;
  podCount: number;
  /** How many pods dropped out mid game. Such a run is kept but never counts as a best. */
  dropped?: number;
  /** There was hard work between the rounds, so round one is fresh and the rest are tired. */
  work?: boolean;
  /** The measured room it was played in, and how far he went in it, in straight lines between pods. */
  podLayoutId?: string;
  covered?: { metres: number; perSecond: number };
  /** Everyone who played, when it was more than one person. */
  with?: string[];
  /** How a game between people ended. */
  ending?: { head: string; lead: string; board?: { name: string; big: string; note?: string; place: number }[] };
  /** Players passed it round until one was left, so there is no single score. */
  knockout?: boolean;
  bleep?: BleepResult;
  hunt?: HuntResult;
  /** Who was in this game together and who won it, so there can be a running score. */
  match?: { who: string[]; won: string[] };
  transportKind: 'capacitor' | 'web-bluetooth' | 'virtual';
  hits: HitRecord[];
  stats: SessionStats;
}

export function getDrillWorld(drill: Pick<DrillConfig, 'world' | 'mode'>): DrillWorld {
  if (drill.world) return drill.world;
  if (
    drill.mode === 'hot_cold_radar' ||
    drill.mode === 'quiz_buzzer' ||
    drill.mode === 'quiz_pods' ||
    drill.mode === 'hot_potato' ||
    drill.mode === 'tug_of_war' ||
    drill.mode === 'versus_2p' ||
    drill.mode === 'memory_sequence' ||
    drill.mode === 'all_out'
  ) {
    return 'play';
  }
  return 'train';
}

export const MODE_LABELS: Record<DrillMode, { label: string; summary: string; world: DrillWorld }> = {
  speed_reflex: {
    label: 'Speed Reflex',
    summary: 'Random pod lights up. Tap fast for pure simple reaction speed.',
    world: 'train',
  },
  go_no_go: {
    label: 'Go / No-Go',
    summary: 'Tap target colours immediately, hold back on red distractors.',
    world: 'train',
  },
  color_hunt: {
    label: 'Colour Hunt',
    summary: 'Choice reaction: every pod lights differently, tap only the called colour.',
    world: 'train',
  },
  home_base: {
    label: 'Home Base',
    summary: 'Return to Pod 1 between outer strikes for footwork and agility.',
    world: 'train',
  },
  survival: {
    label: 'Survival',
    summary: 'Progressive overload: window shrinks 7% every hit. 3 strikes out.',
    world: 'train',
  },
  bleep: { label: 'Bleep test', summary: 'Beat the beep, end to end, as it gets quicker.', world: 'train' },
  route: { label: 'Your route', summary: 'Pods light in the order you set.', world: 'train' },
  hot_cold_radar: {
    label: 'Hotter & Colder',
    summary: 'Hide pods with lights off. Follow the live Bluetooth radar & sonar ping to find and smack each one!',
    world: 'play',
  },
  quiz_buzzer: {
    label: 'Quiz Buzzers',
    summary: 'Every player gets a coloured pod. First smack locks out everyone else!',
    world: 'play',
  },
  quiz_pods: { label: 'Quiz pods', summary: 'Lumo asks. Each pod is an answer.', world: 'play' },
  hot_potato: {
    label: 'Hot Potato',
    summary: 'Hidden fuse ticks faster and faster — tap to pass before it blows!',
    world: 'play',
  },
  tug_of_war: {
    label: 'Tug-of-War',
    summary: 'Lay pods in a line — race to pull the glowing rope to your side!',
    world: 'play',
  },
  versus_2p: {
    label: '2-Player Versus',
    summary: 'Simultaneous Cyan vs Amber targets. Head-to-head live score and speed.',
    world: 'play',
  },
  memory_sequence: {
    label: 'Memory Sequence',
    summary: 'Simon-style growing flash pattern across your pods. Repeat in order.',
    world: 'play',
  },
  all_out: {
    label: 'All-Out Sprint',
    summary: 'Every pod lights up at once. Clear the entire board as fast as you can.',
    world: 'play',
  },
  wavelight_bleep: {
    label: 'Wavelight Bleep',
    summary: 'Track-style Wavelight pacer, Yo-Yo IR1, box loops, VO₂max, and multi-runner.',
    world: 'train',
  },
};

export const PRESET_DRILLS: DrillConfig[] = [
  {
    id: 'preset-quiz-pods', name: 'Quiz pods', subtitle: 'Lumo asks, each pod is an answer', world: 'play', mode: 'quiz_pods', isCustom: false, quiz: { kind: 'mix' },
    minPods: 2, targetColors: ['blue', 'green', 'amber', 'magenta'], distractorColor: 'red', distractorChance: 0, player2Color: 'amber',
    simultaneousLights: 4, transition: 'hit', lightTimeoutMs: 60000, delayMinMs: 0, delayMaxMs: 0,
    endCondition: 'hits', durationSec: 120, targetHits: 10, rounds: 1, restSec: 10, soundEnabled: true, voiceEnabled: false,
  },
  {
    id: 'preset-fresh-tired', name: 'Fresh, then tired', subtitle: 'Lights, hard work, lights again', mode: 'speed_reflex', work: true, isCustom: false,
    minPods: 1, targetColors: ['green'], distractorColor: 'red', distractorChance: 0, player2Color: 'amber',
    simultaneousLights: 1, transition: 'hit', lightTimeoutMs: 3000, delayMinMs: 120, delayMaxMs: 420,
    endCondition: 'time', durationSec: 20, targetHits: 25, rounds: 5, restSec: 60, soundEnabled: true, voiceEnabled: false,
  },
  {
    id: 'preset-bleep', name: 'Bleep test', subtitle: 'Beat the beep, end to end', mode: 'bleep', isCustom: false,
    minPods: 1, targetColors: ['green'], distractorColor: 'red', distractorChance: 0, player2Color: 'amber',
    simultaneousLights: 1, transition: 'hit', lightTimeoutMs: 3000, delayMinMs: 0, delayMaxMs: 0,
    endCondition: 'hits', durationSec: 0, targetHits: 1, rounds: 1, restSec: 10, soundEnabled: true, voiceEnabled: false,
  },
  {
    id: 'preset-wavelight', name: 'Wavelight bleep', subtitle: 'Track pacer, Yo-Yo IR1, box loop & VO₂max', world: 'train', mode: 'wavelight_bleep', isCustom: false,
    minPods: 1, targetColors: ['cyan', 'green'], distractorColor: 'red', distractorChance: 0, player2Color: 'amber',
    simultaneousLights: 1, transition: 'hit', lightTimeoutMs: 9000, delayMinMs: 0, delayMaxMs: 0,
    endCondition: 'hits', durationSec: 0, targetHits: 237, rounds: 1, restSec: 10, soundEnabled: true, voiceEnabled: true,
  },
  {
    id: 'preset-route', name: 'Your route', subtitle: 'Pods light in the order you set', mode: 'route', isCustom: false,
    minPods: 2, targetColors: ['green'], distractorColor: 'red', distractorChance: 0, player2Color: 'amber',
    simultaneousLights: 1, transition: 'hit', lightTimeoutMs: 3000, delayMinMs: 0, delayMaxMs: 0,
    endCondition: 'hits', durationSec: 60, targetHits: 18, rounds: 1, restSec: 10, soundEnabled: true, voiceEnabled: false,
  },
  {
    id: 'preset-speed-30',
    name: '30s Speed Reflex',
    subtitle: 'Pure reaction sprint across all connected pods',
    mode: 'speed_reflex',
    isCustom: false,
    minPods: 1,
    targetColors: ['cyan'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit',
    lightTimeoutMs: 2500,
    delayMinMs: 120,
    delayMaxMs: 420,
    endCondition: 'time',
    durationSec: 30,
    targetHits: 25,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-go-nogo',
    name: 'Go / No-Go Filter',
    subtitle: 'Tap Green fast — hold back on Red distractors',
    mode: 'go_no_go',
    isCustom: false,
    minPods: 2,
    targetColors: ['green'],
    distractorColor: 'red',
    distractorChance: 0.35,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit_or_timeout',
    lightTimeoutMs: 1400,
    delayMinMs: 250,
    delayMaxMs: 650,
    endCondition: 'time',
    durationSec: 40,
    targetHits: 20,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-color-hunt',
    name: 'Cognitive Colour Hunt',
    subtitle: 'All pods light up — tap only the called colour',
    mode: 'color_hunt',
    isCustom: false,
    minPods: 3,
    targetColors: ['cyan', 'green', 'red', 'amber', 'magenta', 'violet'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit_or_timeout',
    lightTimeoutMs: 3000,
    delayMinMs: 200,
    delayMaxMs: 350,
    endCondition: 'hits',
    durationSec: 45,
    targetHits: 15,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: true,
  },
  {
    id: 'preset-home-base',
    name: 'Home Base Footwork',
    subtitle: 'Return to Pod 1 between every outer strike',
    mode: 'home_base',
    isCustom: false,
    minPods: 3,
    targetColors: ['cyan', 'amber'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit',
    lightTimeoutMs: 3000,
    delayMinMs: 80,
    delayMaxMs: 180,
    endCondition: 'time',
    durationSec: 45,
    targetHits: 30,
    rounds: 2,
    restSec: 15,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-memory',
    name: 'Memory Sequence',
    subtitle: 'Simon-style growing pattern across your pods',
    mode: 'memory_sequence',
    isCustom: false,
    minPods: 3,
    targetColors: ['violet'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit',
    lightTimeoutMs: 4000,
    delayMinMs: 150,
    delayMaxMs: 150,
    endCondition: 'hits',
    durationSec: 90,
    targetHits: 12,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-versus',
    name: 'Head to head',
    subtitle: 'Everyone has a colour. Chase your own.',
    mode: 'versus_2p',
    isCustom: false,
    minPods: 2,
    targetColors: ['cyan'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 2,
    transition: 'hit',
    lightTimeoutMs: 3000,
    delayMinMs: 80,
    delayMaxMs: 220,
    endCondition: 'time',
    durationSec: 30,
    targetHits: 10,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-survival',
    name: 'Survival Gauntlet',
    subtitle: 'Window tightens 7% every hit — 3 strikes and out',
    mode: 'survival',
    isCustom: false,
    minPods: 2,
    targetColors: ['green', 'cyan', 'amber'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit_or_timeout',
    lightTimeoutMs: 1900,
    delayMinMs: 140,
    delayMaxMs: 360,
    endCondition: 'hits',
    durationSec: 120,
    targetHits: 60,
    rounds: 1,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-all-out',
    name: 'All-Out Board Clear',
    subtitle: 'All pods light together — extinguish every pod across 3 rounds',
    world: 'play',
    mode: 'all_out',
    isCustom: false,
    minPods: 2,
    targetColors: ['cyan'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 6,
    transition: 'hit',
    lightTimeoutMs: 5000,
    delayMinMs: 250,
    delayMaxMs: 250,
    endCondition: 'hits',
    durationSec: 60,
    targetHits: 18,
    rounds: 3,
    restSec: 8,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-hot-cold-radar',
    name: 'Hotter & Colder Radar',
    subtitle: 'Hide pods around the room — follow the Bluetooth sonar signal to find and smack each one',
    world: 'play',
    mode: 'hot_cold_radar',
    isCustom: false,
    minPods: 1,
    targetColors: ['cyan', 'amber', 'red'],
    distractorColor: 'blue',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit',
    lightTimeoutMs: 60000,
    delayMinMs: 0,
    delayMaxMs: 0,
    endCondition: 'hits',
    durationSec: 300,
    targetHits: 6,
    rounds: 1,
    restSec: 5,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-quiz-buzzer',
    name: 'Quiz Show Buzzers',
    subtitle: 'Each pod is a player buzzer — first smack locks out everyone else',
    world: 'play',
    mode: 'quiz_buzzer',
    isCustom: false,
    minPods: 2,
    targetColors: ['cyan', 'amber', 'green', 'magenta', 'violet', 'blue'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 6,
    transition: 'hit',
    lightTimeoutMs: 60000,
    delayMinMs: 0,
    delayMaxMs: 0,
    endCondition: 'hits',
    durationSec: 180,
    targetHits: 20,
    rounds: 1,
    restSec: 5,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-hot-potato',
    name: 'Hot Potato',
    subtitle: 'Tap the glowing bomb fast to pass it before the hidden fuse blows',
    world: 'play',
    mode: 'hot_potato',
    isCustom: false,
    minPods: 2,
    targetColors: ['amber'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'red',
    simultaneousLights: 1,
    transition: 'hit',
    lightTimeoutMs: 12000,
    delayMinMs: 60,
    delayMaxMs: 140,
    endCondition: 'hits',
    durationSec: 90,
    targetHits: 50,
    rounds: 3,
    restSec: 5,
    soundEnabled: true,
    voiceEnabled: false,
  },
  {
    id: 'preset-tug-of-war',
    name: 'Pod Tug-of-War',
    subtitle: 'Line up your pods — P1 (Cyan) vs P2 (Amber) pull the glowing frontier',
    world: 'play',
    mode: 'tug_of_war',
    isCustom: false,
    minPods: 3,
    targetColors: ['cyan'],
    distractorColor: 'red',
    distractorChance: 0,
    player2Color: 'amber',
    simultaneousLights: 2,
    transition: 'hit',
    lightTimeoutMs: 60000,
    delayMinMs: 0,
    delayMaxMs: 0,
    endCondition: 'hits',
    durationSec: 120,
    targetHits: 100,
    rounds: 1,
    restSec: 5,
    soundEnabled: true,
    voiceEnabled: false,
  },
];

export function createBlankCustomDrill(): DrillConfig {
  return {
    id: `custom-${Date.now().toString(36)}`,
    name: 'My Custom Drill',
    subtitle: 'Custom reflex drill',
    mode: 'speed_reflex',
    isCustom: true,
    minPods: 1,
    targetColors: ['cyan', 'green'],
    distractorColor: 'red',
    distractorChance: 0.3,
    player2Color: 'amber',
    simultaneousLights: 1,
    transition: 'hit_or_timeout',
    lightTimeoutMs: 2000,
    delayMinMs: 150,
    delayMaxMs: 500,
    endCondition: 'time',
    durationSec: 30,
    targetHits: 20,
    rounds: 2,
    restSec: 10,
    soundEnabled: true,
    voiceEnabled: false,
  };
}

export function computeSessionStats(
  hits: HitRecord[],
  maxSequence = 0
): SessionStats {
  const validHits = hits.filter((h) => h.outcome === 'hit');
  const misses = hits.filter((h) => h.outcome === 'miss');
  const falseTaps = hits.filter((h) => h.outcome === 'false_tap');

  const times = validHits
    .map((h) => h.reactionMs)
    .filter((ms): ms is number => typeof ms === 'number' && ms > 0);

  const avgMs =
    times.length > 0 ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null;
  const fastestMs = times.length > 0 ? Math.min(...times) : null;

  let medianMs: number | null = null;
  if (times.length > 0) {
    const sorted = [...times].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    medianMs =
      sorted.length % 2 === 1
        ? sorted[mid]
        : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }

  let stdDevMs: number | null = null;
  if (times.length > 1 && avgMs !== null) {
    const variance =
      times.reduce((acc, t) => acc + (t - avgMs) ** 2, 0) / times.length;
    stdDevMs = Math.round(Math.sqrt(variance));
  }

  const attempts = validHits.length + misses.length + falseTaps.length;
  const accuracyPct = attempts > 0 ? Math.round((validHits.length / attempts) * 100) : 100;

  const p1 = validHits.filter((h) => h.player === 1);
  const p2 = validHits.filter((h) => h.player === 2);
  const p1Times = p1.map((h) => h.reactionMs).filter((x): x is number => x !== null && x > 0);
  const p2Times = p2.map((h) => h.reactionMs).filter((x): x is number => x !== null && x > 0);

  // First-half vs second-half fatigue split (requires >= 4 timed hits)
  let firstHalfAvgMs: number | null = null;
  let secondHalfAvgMs: number | null = null;
  let fatigueDeltaMs: number | null = null;
  if (times.length >= 4) {
    const split = Math.floor(times.length / 2);
    const first = times.slice(0, split);
    const second = times.slice(split);
    firstHalfAvgMs = Math.round(first.reduce((a, b) => a + b, 0) / first.length);
    secondHalfAvgMs = Math.round(second.reduce((a, b) => a + b, 0) / second.length);
    fatigueDeltaMs = secondHalfAvgMs - firstHalfAvgMs;
  }

  // Left vs Right asymmetry: lower half of pod slots = Left, upper half = Right
  const maxSlot = Math.max(2, ...hits.map((h) => h.podSlot));
  const midSlot = maxSlot / 2;
  const leftTimes = validHits
    .filter((h) => h.podSlot <= midSlot && h.reactionMs !== null && h.reactionMs > 0)
    .map((h) => h.reactionMs as number);
  const rightTimes = validHits
    .filter((h) => h.podSlot > midSlot && h.reactionMs !== null && h.reactionMs > 0)
    .map((h) => h.reactionMs as number);
  const leftAvgMs =
    leftTimes.length > 0
      ? Math.round(leftTimes.reduce((a, b) => a + b, 0) / leftTimes.length)
      : null;
  const rightAvgMs =
    rightTimes.length > 0
      ? Math.round(rightTimes.reduce((a, b) => a + b, 0) / rightTimes.length)
      : null;

  const podMap = new Map<string, PerPodStats & { sumMs: number; timedCount: number }>();
  for (const h of hits) {
    let entry = podMap.get(h.podId);
    if (!entry) {
      entry = {
        podId: h.podId,
        podSlot: h.podSlot,
        podName: h.podName,
        hits: 0,
        misses: 0,
        falseTaps: 0,
        avgMs: null,
        fastestMs: null,
        sumMs: 0,
        timedCount: 0,
      };
      podMap.set(h.podId, entry);
    }
    if (h.outcome === 'hit') {
      entry.hits++;
      if (h.reactionMs !== null && h.reactionMs > 0) {
        entry.sumMs += h.reactionMs;
        entry.timedCount++;
        entry.fastestMs =
          entry.fastestMs === null ? h.reactionMs : Math.min(entry.fastestMs, h.reactionMs);
      }
    } else if (h.outcome === 'miss') {
      entry.misses++;
    } else {
      entry.falseTaps++;
    }
  }

  const perPod: PerPodStats[] = Array.from(podMap.values())
    .sort((a, b) => a.podSlot - b.podSlot)
    .map(({ sumMs, timedCount, ...rest }) => ({
      ...rest,
      avgMs: timedCount > 0 ? Math.round(sumMs / timedCount) : null,
    }));

  return {
    totalHits: validHits.length,
    totalMisses: misses.length,
    totalFalseTaps: falseTaps.length,
    accuracyPct,
    avgMs,
    fastestMs,
    medianMs,
    stdDevMs,
    firstHalfAvgMs,
    secondHalfAvgMs,
    fatigueDeltaMs,
    leftAvgMs,
    rightAvgMs,
    p1Hits: p1.length,
    p2Hits: p2.length,
    p1AvgMs:
      p1Times.length > 0
        ? Math.round(p1Times.reduce((a, b) => a + b, 0) / p1Times.length)
        : null,
    p2AvgMs:
      p2Times.length > 0
        ? Math.round(p2Times.reduce((a, b) => a + b, 0) / p2Times.length)
        : null,
    maxSequence,
    perPod,
  };
}
