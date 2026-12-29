import type { Layout } from '../measure';
import type { PodColorId } from '../ble/protocol';

export type ProtocolId = 'msft' | 'police15' | 'yoyo_ir1';
export type LayoutMode = 'both_ends' | 'start_only' | 'perimeter_loop' | 'single_wall' | 'multi_runner';
export type PacerStyle = 'rabbit' | 'wave' | 'gates';

export interface WavelightConfig {
  protocol: ProtocolId;
  layout: LayoutMode;
  /** 0 = auto-learn pace from 4 easy calibration runs. For perimeter_loop, this is one full lap in metres. */
  roomMetres: number;
  /** How many connected pods to use (1..N). */
  podCount: number;
  /** Starting level (MSFT/15m: 1, 4, 6, 8; Yo-Yo IR1: 5, 11, 13). */
  startLevel: number;
  /** Optional target score label/level for live ghost progress. */
  targetLevel?: number;
  /** Visual pacer choreography across intermediate pods. */
  pacerStyle: PacerStyle;
  /** Subtle warning tick 1.2s before the beep. */
  preBeepCue: boolean;
  soundEnabled: boolean;
  voiceEnabled: boolean;
}

export interface ShuttleStep {
  /** 1-based global index across the whole test (including levels before startLevel if skipped). */
  index: number;
  /** Display level number (1..21 for MSFT/15m; 5, 8, 11..23 for Yo-Yo IR1). */
  level: number;
  /** 1-based shuttle/bout within this level. */
  shuttle: number;
  /** Total shuttles/bouts in this level. */
  of: number;
  /** Target running speed in km/h. */
  kmh: number;
  /** Active running duration for this beep window in ms. */
  durationMs: number;
  /** Active recovery window after this bout in ms (10,000 ms for Yo-Yo IR1, 0 for MSFT/15m). */
  recoveryMs: number;
  /** Physical end-to-end runs (or loop laps) inside this single beep window. */
  runsInBeep: number;
  /** Real distance covered in this step (metres, 0 if uncalibrated). */
  metres: number;
  /** Cumulative distance up to and including this step. */
  cumMetres: number;
}

export interface SplitTelemetry {
  stepIndex: number;
  level: number;
  shuttle: number;
  /** Positive = early (time to spare in ms), negative = late, null = missed entirely. */
  spareMs: number | null;
  /** Total duration of that beep window (ms). */
  windowMs: number;
  /** Runner ID for multi-runner mode. */
  runnerId?: string;
}

export interface RunnerStanding {
  id: string;
  name: string;
  colour: PodColorId;
  podIds: string[];
  strikes: number;
  out: boolean;
  level: number;
  shuttle: number;
  made: number;
  cumMetres: number;
  lastSpareMs: number | null;
  vo2Max: number | null;
}

export interface WavelightResult {
  protocol: ProtocolId;
  layout: LayoutMode;
  roomMetres: number;
  official: boolean;
  startLevel: number;
  level: number;
  shuttle: number;
  made: number;
  totalMetres: number;
  elapsedMs: number;
  maxKmh: number;
  vo2Max: number | null;
  splits: SplitTelemetry[];
  standings?: RunnerStanding[];
  droppedPods: number;
}

export interface Benchmark {
  label: string;
  short: string;
  level: number;
  metres?: number;
}

export const MSFT_BENCHMARKS: Benchmark[] = [
  { label: 'UK Police', short: 'Police', level: 5.4 },
  { label: 'Active Fit', short: 'Active', level: 7.5 },
  { label: 'UK Firefighter', short: 'Fire', level: 8.8 },
  { label: 'HYROX Strong', short: 'HYROX', level: 10.5 },
  { label: 'Club Athlete', short: 'Club', level: 12.5 },
  { label: 'Elite', short: 'Elite', level: 15.0 },
];

export const YOYO_BENCHMARKS: Benchmark[] = [
  { label: 'Recreational', short: 'Rec', level: 14.5, metres: 640 },
  { label: 'Club Sport', short: 'Club', level: 16.3, metres: 1200 },
  { label: 'HYROX Strong', short: 'HYROX', level: 17.6, metres: 1640 },
  { label: 'Semi-Pro', short: 'Semi-Pro', level: 18.8, metres: 2040 },
  { label: 'Pro', short: 'Pro', level: 20.2, metres: 2440 },
];

/** Official Bangsbo Yo-Yo Intermittent Recovery Level 1 stages (40m per bout + 10s active recovery). */
const YOYO_IR1_STAGES: readonly [level: number, kmh: number, bouts: number][] = [
  [5, 10.0, 1],
  [8, 11.5, 1],
  [11, 13.0, 2],
  [12, 13.5, 3],
  [13, 14.0, 4],
  [14, 14.5, 8],
  [15, 15.0, 8],
  [16, 15.5, 8],
  [17, 16.0, 8],
  [18, 16.5, 8],
  [19, 17.0, 8],
  [20, 17.5, 8],
  [21, 18.0, 8],
  [22, 18.5, 8],
  [23, 19.0, 8],
];

export const MSFT_MAX_LEVEL = 21;
export const msftKmh = (level: number): number => 8.0 + level * 0.5;

/**
 * Computes how many end-to-end runs fit into one beep window so the beep cadence stays near ~20m
 * (or 15m for Police 15m) while preserving exact target running speed.
 * If only one end is tapped (single_wall or start_only) and runs > 1, we round to an even count
 * so the beep always lands when the runner arrives back at their tapped pod.
 */
export function computeRunsPerBeep(
  roomMetres: number,
  protocol: ProtocolId,
  layout: LayoutMode
): number {
  if (layout === 'perimeter_loop') return 1;
  if (protocol === 'yoyo_ir1') {
    // Standard Yo-Yo IR1 bout is 40m (out and back = 2 x 20m).
    // In a smaller room, keep an even number of runs so every bout finishes back at Start.
    const raw = Math.max(2, Math.round(40 / Math.max(4, roomMetres)));
    return raw % 2 === 0 ? raw : raw + 1;
  }
  const reference = protocol === 'police15' ? 15 : 20;
  const raw = Math.max(1, Math.round(reference / Math.max(3, roomMetres)));
  const startEndOnly = layout === 'single_wall' || layout === 'start_only' || layout === 'multi_runner';
  if (startEndOnly && raw > 1 && raw % 2 === 1) {
    // Pick nearest even integer (prefer 2 over 3, 4 over 5, etc.)
    const lower = Math.max(2, raw - 1);
    const upper = raw + 1;
    const errLow = Math.abs(lower * roomMetres - reference);
    const errHigh = Math.abs(upper * roomMetres - reference);
    return errLow <= errHigh ? lower : upper;
  }
  return raw;
}

/**
 * Generates the complete deterministic shuttle/bout schedule for any protocol, room size, and layout.
 * For Auto-Learn (`roomMetres === 0`), pass `calibratedRunMs` (time for one easy run).
 */
export function buildSchedule(
  protocol: ProtocolId,
  roomMetres: number,
  layout: LayoutMode,
  calibratedRunMs?: number
): ShuttleStep[] {
  const steps: ShuttleStep[] = [];
  let cumMetres = 0;
  let idx = 0;

  if (protocol === 'yoyo_ir1') {
    const runs = roomMetres > 0 ? computeRunsPerBeep(roomMetres, 'yoyo_ir1', layout) : 2;
    const boutMetres = roomMetres > 0 ? (layout === 'perimeter_loop' ? roomMetres : runs * roomMetres) : 0;
    const baseRunMs = calibratedRunMs ?? ((roomMetres > 0 ? roomMetres : 20) / 10.0) * 3600;

    for (const [level, kmh, bouts] of YOYO_IR1_STAGES) {
      const durationMs =
        roomMetres > 0
          ? (boutMetres / kmh) * 3600
          : (runs * baseRunMs * 10.0) / kmh;
      for (let shuttle = 1; shuttle <= bouts; shuttle++) {
        idx++;
        cumMetres += boutMetres;
        steps.push({
          index: idx,
          level,
          shuttle,
          of: bouts,
          kmh,
          durationMs,
          recoveryMs: 10000,
          runsInBeep: runs,
          metres: boutMetres,
          cumMetres: Math.round(cumMetres * 10) / 10,
        });
      }
    }
    return steps;
  }

  // Standard MSFT (Léger 1988) or UK Police 15m
  const nominalDistance = protocol === 'police15' ? 15 : 20;
  const runs = roomMetres > 0
    ? computeRunsPerBeep(roomMetres, protocol, layout)
    : calibratedRunMs
      ? Math.max(1, Math.round(8471 / calibratedRunMs))
      : 1;
  const stepMetres = roomMetres > 0 ? (layout === 'perimeter_loop' ? roomMetres : runs * roomMetres) : 0;
  const startEndOnly = layout === 'single_wall' || layout === 'start_only' || layout === 'multi_runner';
  const effectiveRuns =
    roomMetres === 0 && startEndOnly && runs > 1 && runs % 2 === 1 ? runs + 1 : runs;

  for (let level = 1; level <= MSFT_MAX_LEVEL; level++) {
    const kmh = msftKmh(level);
    const durationMs =
      roomMetres > 0
        ? (stepMetres / kmh) * 3600
        : calibratedRunMs
          ? (effectiveRuns * calibratedRunMs * msftKmh(1)) / kmh
          : (nominalDistance / kmh) * 3600;
    // Léger 1-minute stage rule: closest integer number of beeps to 60,000 ms
    const count = Math.max(1, Math.round(60000 / durationMs + 1e-6));
    for (let shuttle = 1; shuttle <= count; shuttle++) {
      idx++;
      cumMetres += stepMetres;
      steps.push({
        index: idx,
        level,
        shuttle,
        of: count,
        kmh,
        durationMs,
        recoveryMs: 0,
        runsInBeep: roomMetres > 0 ? runs : effectiveRuns,
        metres: stepMetres,
        cumMetres: Math.round(cumMetres * 10) / 10,
      });
    }
  }
  return steps;
}

/**
 * Projects pods onto their true physical [0..1] positions along the lane or perimeter loop
 * when Measure the room (`Layout`) has their coordinates; falls back to even spacing otherwise.
 */
export function computePodFractions(
  orderedPodIds: string[],
  layoutMode: LayoutMode,
  measuredRoom: Layout | null
): { fractions: number[]; measuredDistanceM: number | null; usedTruePositions: boolean } {
  const n = orderedPodIds.length;
  if (n <= 1) return { fractions: [0], measuredDistanceM: null, usedTruePositions: false };

  const coords = measuredRoom
    ? orderedPodIds.map((id) => measuredRoom.pods.find((p) => p.id === id) ?? null)
    : [];
  const allMeasured = coords.length === n && coords.every((c): c is NonNullable<typeof c> => c != null);

  if (layoutMode === 'perimeter_loop') {
    if (allMeasured) {
      const segs: number[] = [];
      let total = 0;
      for (let i = 0; i < n; i++) {
        const a = coords[i];
        const b = coords[(i + 1) % n];
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        segs.push(d);
        total += d;
      }
      if (total >= 3) {
        const fractions: number[] = [0];
        let acc = 0;
        for (let i = 0; i < n - 1; i++) {
          acc += segs[i];
          fractions.push(Math.min(0.98, Math.max(0.02, acc / total)));
        }
        return {
          fractions,
          measuredDistanceM: Math.round(total * 10) / 10,
          usedTruePositions: true,
        };
      }
    }
    return {
      fractions: orderedPodIds.map((_, i) => i / n),
      measuredDistanceM: null,
      usedTruePositions: false,
    };
  }

  // Linear lane: project every pod onto the vector from Start (0) to Far Turn (n-1)
  if (allMeasured) {
    const start = coords[0];
    const end = coords[n - 1];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const len = Math.hypot(dx, dz);
    if (len >= 2.5) {
      const fractions = coords.map((p, i) => {
        if (i === 0) return 0;
        if (i === n - 1) return 1;
        const proj = ((p.x - start.x) * dx + (p.z - start.z) * dz) / (len * len);
        return Math.min(0.95, Math.max(0.05, proj));
      });
      return {
        fractions,
        measuredDistanceM: Math.round(len * 10) / 10,
        usedTruePositions: true,
      };
    }
  }

  return {
    fractions: orderedPodIds.map((_, i) => i / (n - 1)),
    measuredDistanceM: null,
    usedTruePositions: false,
  };
}

/**
 * Validated sports-science VO2max estimation (ml/kg/min):
 * - MSFT / 15m: Léger et al. (1988) adult equation: VO2max = -24.4 + 6.0 * MAS
 * - Yo-Yo IR1: Bangsbo et al. (2008) equation: VO2max = Distance(m) * 0.0084 + 36.4
 * Returns null if distance was uncalibrated (roomMetres === 0) or no shuttles were completed.
 */
export function estimateVo2Max(
  protocol: ProtocolId,
  maxKmh: number,
  totalMetres: number,
  roomMetres: number
): number | null {
  if (roomMetres <= 0 || maxKmh <= 0) return null;
  if (protocol === 'yoyo_ir1') {
    if (totalMetres <= 0) return null;
    return Math.round((totalMetres * 0.0084 + 36.4) * 10) / 10;
  }
  const raw = -24.4 + 6.0 * maxKmh;
  return raw > 15 ? Math.round(raw * 10) / 10 : null;
}

export function formatPaceMinPerKm(kmh: number): string {
  if (!kmh || kmh <= 0) return '—';
  const totalSec = Math.round(3600 / kmh);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')} /km`;
}

export function formatScore(level: number, shuttle: number, made: number): string {
  if (made <= 0) return '0.0';
  return `${level}.${shuttle}`;
}

export function isOfficialCourse(protocol: ProtocolId, roomMetres: number, layout: LayoutMode): boolean {
  if (layout === 'perimeter_loop') return false;
  if (protocol === 'police15') return Math.abs(roomMetres - 15) < 0.25;
  return Math.abs(roomMetres - 20) < 0.25;
}

export interface LevelMargin {
  level: number;
  avgSpareMs: number;
  avgSparePct: number;
  lateCount: number;
  shuttleCount: number;
}

export interface RunAnalysis {
  byLevel: LevelMargin[];
  inflectionLevel: number | null;
  recoveredStrikes: number;
  bestBenchmark: Benchmark | null;
  nextBenchmark: Benchmark | null;
  caveats: string[];
  headline: string;
}

export function analyseRun(result: WavelightResult): RunAnalysis {
  const grouped = new Map<number, { spareMs: number[]; pct: number[]; late: number }>();
  let recoveredStrikes = 0;

  for (const s of result.splits) {
    const g = grouped.get(s.level) ?? { spareMs: [], pct: [], late: 0 };
    const effectiveMs = s.spareMs == null ? -Math.round(s.windowMs * 0.2) : s.spareMs;
    const pct = Math.max(-0.25, Math.min(0.6, effectiveMs / Math.max(1, s.windowMs)));
    g.spareMs.push(effectiveMs);
    g.pct.push(pct);
    if (s.spareMs == null || s.spareMs < 0) {
      g.late++;
      if (s.spareMs != null && s.spareMs < 0) recoveredStrikes++;
    }
    grouped.set(s.level, g);
  }

  const byLevel: LevelMargin[] = [...grouped.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([level, g]) => ({
      level,
      avgSpareMs: Math.round(g.spareMs.reduce((a, b) => a + b, 0) / g.spareMs.length),
      avgSparePct: g.pct.reduce((a, b) => a + b, 0) / g.pct.length,
      lateCount: g.late,
      shuttleCount: g.spareMs.length,
    }));

  // Inflection level: first level where buffer falls below 12% of the shuttle window
  const tight = byLevel.find((l) => l.avgSparePct < 0.12);
  const inflectionLevel = tight && byLevel.length > 1 ? tight.level : null;

  const scoreVal = result.made > 0 ? result.level + result.shuttle / 20 : 0;
  const list = result.protocol === 'yoyo_ir1' ? YOYO_BENCHMARKS : MSFT_BENCHMARKS;
  const bestBenchmark =
    result.protocol === 'yoyo_ir1'
      ? [...list].reverse().find((b) => result.totalMetres >= (b.metres ?? 0)) ?? null
      : [...list].reverse().find((b) => scoreVal >= b.level) ?? null;
  const nextBenchmark =
    result.protocol === 'yoyo_ir1'
      ? list.find((b) => result.totalMetres < (b.metres ?? 0)) ?? null
      : list.find((b) => scoreVal < b.level) ?? null;

  const caveats: string[] = [];
  if (result.roomMetres === 0) {
    caveats.push('Uncalibrated room: paced from your own easy jog, speeding up at standard bleep increments.');
  } else if (result.layout === 'perimeter_loop') {
    caveats.push(`${result.roomMetres} m perimeter loop eliminates 180° stops — great for small rooms, score is an estimate.`);
  } else if (!result.official) {
    caveats.push(
      result.roomMetres < 15
        ? `${result.roomMetres} m lane adds extra 180° turns per minute, so holding this pace is tougher than a 20 m test.`
        : `${result.roomMetres} m lane matches official speeds; level and VO₂max are estimates.`
    );
  }
  if (result.startLevel > (result.protocol === 'yoyo_ir1' ? 5 : 1)) {
    caveats.push(`Started at Level ${result.startLevel} (threshold entry).`);
  }
  if (result.droppedPods > 0) {
    caveats.push(`${result.droppedPods} pod dropped mid-run and the test carried on seamlessly.`);
  }

  let headline = 'Good benchmark on the board.';
  if (result.made <= 0) {
    headline = 'Warm up and tap before the beep to lock your first shuttle.';
  } else if (inflectionLevel && inflectionLevel < result.level) {
    headline = `Cruised until Level ${inflectionLevel}, then fought hard to ${result.level}.${result.shuttle}.`;
  } else if (bestBenchmark) {
    headline = `Cleared ${bestBenchmark.label} standard (${result.maxKmh.toFixed(1)} km/h peak).`;
  } else {
    headline = `Held ${result.maxKmh.toFixed(1)} km/h (${formatPaceMinPerKm(result.maxKmh)}).`;
  }

  return { byLevel, inflectionLevel, recoveredStrikes, bestBenchmark, nextBenchmark, caveats, headline };
}

export const PROTOCOL_INFO: Record<ProtocolId, { name: string; short: string; desc: string; defaultRoom: number; startOptions: number[] }> = {
  msft: {
    name: '20m Léger Bleep',
    short: 'Léger MSFT',
    desc: 'Classic multi-stage test: 8.5 km/h start, +0.5 km/h every minute across 21 levels.',
    defaultRoom: 20,
    startOptions: [1, 4, 6, 8],
  },
  police15: {
    name: 'UK 15m Standard',
    short: 'UK 15m',
    desc: 'Official 15 m Police & Fire shuttle run with service pass benchmarks.',
    defaultRoom: 15,
    startOptions: [1, 4, 6, 8],
  },
  yoyo_ir1: {
    name: 'Yo-Yo IR1',
    short: 'Yo-Yo IR1',
    desc: 'HYROX & team-sport gold standard: fast out-and-back shuttles with 10 s active recovery.',
    defaultRoom: 20,
    startOptions: [5, 11, 13],
  },
};

export const LAYOUT_INFO: Record<LayoutMode, { name: string; short: string; minPods: number; desc: string }> = {
  both_ends: {
    name: 'Tap both ends + pacers',
    short: 'Both ends',
    minPods: 2,
    desc: 'Tap Start AND Far Turn so every single shuttle is timed. Middle pods become Wavelight pacers.',
  },
  start_only: {
    name: 'Start tap + pacer strip',
    short: 'Start only',
    minPods: 2,
    desc: 'Foot-turn at the far pod without bending down. Only Start needs a tap; all others pace you.',
  },
  perimeter_loop: {
    name: 'Perimeter loop (box)',
    short: 'Box loop',
    minPods: 3,
    desc: 'Put pods in a triangle or rectangle to run smooth laps in small rooms without 180° braking.',
  },
  single_wall: {
    name: '1 pod + wall / cone',
    short: '1 pod',
    minPods: 1,
    desc: 'One pod at your start line, any wall or cone at the far end. Wobble-proof bounce filter built in.',
  },
  multi_runner: {
    name: 'Head-to-head (2–4)',
    short: 'Multi-runner',
    minPods: 2,
    desc: 'One colour per runner. Miss two beeps and your pod drops out — last runner standing wins.',
  },
};
