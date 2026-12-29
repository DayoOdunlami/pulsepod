import type { PodManager } from '../ble/PodManager';
import { POD_COLORS, type PodColorId, type RGB } from '../ble/protocol';
import type { PodState, PodTapEvent } from '../ble/types';
import type { AthleteProfile, DrillConfig, HitRecord, SessionRecord } from '../domain/drills';
import { computeSessionStats } from '../domain/drills';
import { coloursFor } from '../domain/people';
import type { Layout } from '../measure';
import { wavelightAudio } from './audio';
import {
  buildSchedule,
  computePodFractions,
  estimateVo2Max,
  isOfficialCourse,
  type LayoutMode,
  type RunnerStanding,
  type ShuttleStep,
  type SplitTelemetry,
  type WavelightConfig,
  type WavelightResult,
} from './protocol';

export type WavelightPhase =
  | 'idle'
  | 'assign'
  | 'ready'
  | 'countdown'
  | 'calibrating'
  | 'running'
  | 'recovering'
  | 'finished';

export type PodVisualRole = 'start' | 'pacer' | 'turn' | 'corner' | 'runner';

export interface LivePodNode {
  id: string;
  slot: number;
  name: string;
  fraction: number;
  role: PodVisualRole;
  connected: boolean;
  colorId: PodColorId | null;
  isRabbitHere: boolean;
  isTarget: boolean;
  runnerName?: string;
}

export interface TapFeedback {
  podId: string;
  slot: number;
  ok: boolean;
  message: string;
  at: number;
}

export interface WavelightLiveState {
  phase: WavelightPhase;
  config: WavelightConfig;
  countdown: number;
  /** Number of pods still left to tap during walk-to-assign. */
  assignLeft: number;
  assignPrompt: string;
  /** Current step info (null during assign/ready before first beep). */
  step: ShuttleStep | null;
  /** 0..1 position of the virtual Wavelight pace rabbit along the lane or loop. */
  rabbitPos: number;
  /** Current run direction for the HUD chevrons. */
  direction: 'out' | 'back' | 'loop';
  /** Ms remaining in current beep window or Yo-Yo recovery window. */
  remainingMs: number;
  /** Total duration of current window (for progress bar / ring). */
  windowMs: number;
  /** Total elapsed active time in ms. */
  elapsedMs: number;
  /** True when solo runner arrived early and must wait at the line for the beep. */
  holding: boolean;
  /** True when <1.5s remain before the beep and the runner has not arrived yet. */
  urgent: boolean;
  /** Solo consecutive strikes (0, 1, or 2 = out). */
  strikes: number;
  /** Last recorded margin to beep in ms (+ early, - late). */
  lastSpareMs: number | null;
  /** Total shuttles/bouts successfully beaten so far. */
  made: number;
  /** Calibration progress (0..4 runs) when roomMetres === 0. */
  calibrationRuns: number;
  /** Whether AR room coordinates were used for pacer positions. */
  usedMeasuredPositions: boolean;
  /** Ordered live nodes for the visual Wavelight track SVG. */
  nodes: LivePodNode[];
  /** Multi-runner standings (empty in solo mode). */
  standings: RunnerStanding[];
  /** Latest spoken/visual announcement banner. */
  cue: string;
  /** Live confirmation for every physical pod tap (target hit OR wrong pod). */
  lastTapFeedback: TapFeedback | null;
  /** Final result once phase === 'finished'. */
  result: WavelightResult | null;
  /** Standard Lumo SessionRecord built at finish for History persistence. */
  sessionRecord: SessionRecord | null;
}

type Listener = (state: WavelightLiveState) => void;
type VoiceFn = (text: string) => void;

const GRACE_MS = 300;
const DIM_BLUE: RGB = { r: 0, g: 35, b: 145 };

interface RunnerInternal {
  id: string;
  name: string;
  colour: PodColorId;
  podIds: string[];
  strikes: number;
  out: boolean;
  made: number;
  lastLevel: number;
  lastShuttle: number;
  cumMetres: number;
  runsDone: number;
  lastTapAt: number;
  holding: boolean;
  lastSpareMs: number | null;
  lastKmh: number;
}

export class WavelightRunner {
  private manager: PodManager;
  private listeners = new Set<Listener>();
  private unsubTap: (() => void) | null = null;
  private unsubPods: (() => void) | null = null;
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private tickHandle: ReturnType<typeof setInterval> | null = null;
  private say: VoiceFn;

  private config: WavelightConfig = {
    protocol: 'msft',
    layout: 'both_ends',
    roomMetres: 15,
    podCount: 2,
    startLevel: 1,
    pacerStyle: 'rabbit',
    preBeepCue: true,
    soundEnabled: true,
    voiceEnabled: true,
  };

  private athletes: AthleteProfile[] = [];
  private measuredRoom: Layout | null = null;
  private orderedPodIds: string[] = [];
  private savedWalkOrder: string[] = [];
  private fractions: number[] = [];
  private usedMeasuredPositions = false;
  private presentPods = new Set<string>();
  private droppedPods = 0;
  /** Per-pod BLE LED diff cache: prevents redundant GATT writes that reset tap arming on Android. */
  private podLedCache = new Map<string, string>();

  private scheduleSteps: ShuttleStep[] = [];
  private stepCursor = -1;
  private runOriginMs = 0;
  private windowStartMs = 0;
  private windowEndMs = 0;
  private startedAtWall = 0;

  // Solo state tracking
  private runsDone = 0;
  private lastTapAt = 0;
  private lastMadeStep: ShuttleStep | null = null;
  private lastMadeCount = 0;
  private lastMadeElapsedMs = 0;
  private splits: SplitTelemetry[] = [];
  private hits: HitRecord[] = [];
  private calibrationTimes: number[] = [];
  private lastRabbitPodIdx = -1;
  private lastPhaseLit = '';

  // Multi-runner state
  private runners: RunnerInternal[] = [];

  private state: WavelightLiveState;

  constructor(manager: PodManager, say: VoiceFn = () => {}) {
    this.manager = manager;
    this.say = say;
    this.state = this.initialState(this.config);
  }

  hasWalkedOrder(connectedIds: string[], count: number): boolean {
    return (
      this.savedWalkOrder.length === count &&
      this.savedWalkOrder.every((id) => connectedIds.includes(id))
    );
  }

  getSavedWalkOrder(): string[] {
    return [...this.savedWalkOrder];
  }

  private writePodLed(
    podId: string,
    colorId: PodColorId | null,
    rgb: RGB | null,
    autoOff: boolean
  ): void {
    if (!this.presentPods.has(podId)) return;
    const key = colorId && rgb ? `${colorId}:${rgb.r},${rgb.g},${rgb.b}:${autoOff ? 1 : 0}` : 'off';
    if (this.podLedCache.get(podId) === key) return;
    this.podLedCache.set(podId, key);
    if (colorId && rgb) {
      void this.manager.setColor(podId, rgb, colorId, autoOff);
    } else {
      void this.manager.turnOff(podId);
    }
  }

  private clearAllPodLeds(): void {
    this.podLedCache.clear();
    void this.manager.turnOffAll();
  }

  private initialState(config: WavelightConfig): WavelightLiveState {
    return {
      phase: 'idle',
      config,
      countdown: 3,
      assignLeft: 0,
      assignPrompt: '',
      step: null,
      rabbitPos: 0,
      direction: config.layout === 'perimeter_loop' ? 'loop' : 'out',
      remainingMs: 0,
      windowMs: 0,
      elapsedMs: 0,
      holding: false,
      urgent: false,
      strikes: 0,
      lastSpareMs: null,
      made: 0,
      calibrationRuns: 0,
      usedMeasuredPositions: false,
      nodes: [],
      standings: [],
      cue: '',
      lastTapFeedback: null,
      result: null,
      sessionRecord: null,
    };
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  getState(): WavelightLiveState {
    return this.state;
  }

  private emit(): void {
    this.state = {
      ...this.state,
      nodes: this.buildNodes(),
      standings: this.runners.map((r) => ({
        id: r.id,
        name: r.name,
        colour: r.colour,
        podIds: [...r.podIds],
        strikes: r.strikes,
        out: r.out,
        level: r.lastLevel,
        shuttle: r.lastShuttle,
        made: r.made,
        cumMetres: r.cumMetres,
        lastSpareMs: r.lastSpareMs,
        vo2Max: estimateVo2Max(this.config.protocol, r.lastKmh, r.cumMetres, this.config.roomMetres),
      })),
    };
    for (const l of this.listeners) l(this.state);
  }

  private after(ms: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, Math.max(0, ms));
    this.timers.add(id);
  }

  private clearAllTimers(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
  }

  private speak(text: string): void {
    if (this.config.voiceEnabled && text) this.say(text);
  }

  /**
   * Begins a Wavelight Bleep session.
   * - If `quickOrder` is true, immediately assigns pods in current slot order and enters `'ready'` (or starts countdown if `autoStart`).
   * - Otherwise enters `'assign'` so the runner can walk the room and tap Start -> Pacers -> Far Turn.
   */
  async prepare(
    config: WavelightConfig,
    opts: {
      athletes: AthleteProfile[];
      measuredRoom?: Layout | null;
      quickOrder?: boolean;
      autoStart?: boolean;
    }
  ): Promise<void> {
    this.cleanup(false);
    const connected = this.manager.getPods().filter((p) => p.connected);
    if (connected.length === 0) throw new Error('Connect at least one pod first.');

    const podCount = Math.max(1, Math.min(config.podCount, connected.length));
    let layout: LayoutMode = config.layout;
    if (podCount === 1) layout = 'single_wall';
    else if (layout === 'perimeter_loop' && podCount < 3) layout = 'both_ends';
    else if (layout === 'multi_runner' && opts.athletes.length < 2) layout = 'both_ends';

    this.config = { ...config, podCount, layout };
    this.athletes = opts.athletes.length ? opts.athletes : [{ id: 'solo', name: 'Runner' }];
    this.measuredRoom = opts.measuredRoom ?? null;
    this.presentPods = new Set(connected.map((p) => p.id));
    this.droppedPods = 0;
    this.orderedPodIds = [];
    this.fractions = [];
    this.usedMeasuredPositions = false;
    this.scheduleSteps = [];
    this.stepCursor = -1;
    this.runsDone = 0;
    this.lastTapAt = 0;
    this.lastMadeStep = null;
    this.lastMadeCount = 0;
    this.lastMadeElapsedMs = 0;
    this.splits = [];
    this.hits = [];
    this.calibrationTimes = [];
    this.runners = [];
    this.lastRabbitPodIdx = -1;
    this.lastPhaseLit = '';

    this.state = this.initialState(this.config);
    this.unsubTap = this.manager.onTap((ev) => this.handleTap(ev));
    this.unsubPods = this.manager.onPodsChanged((pods) => this.handlePodsChanged(pods));

    if (layout === 'multi_runner') {
      this.setupMultiRunner(connected);
      if (opts.autoStart) {
        this.launchCountdown();
      } else {
        this.enterReady();
      }
      return;
    }

    if (podCount === 1 || opts.quickOrder) {
      const connectedIds = connected.map((p) => p.id);
      this.orderedPodIds = this.hasWalkedOrder(connectedIds, podCount)
        ? [...this.savedWalkOrder]
        : connected.slice(0, podCount).map((p) => p.id);
      this.finaliseGeometry();
      if (opts.autoStart) {
        this.launchCountdown();
      } else {
        this.enterReady();
      }
      return;
    }

    // Walk-to-assign: light all connected pods white and invite taps in spatial order
    this.podLedCache.clear();
    this.state.phase = 'assign';
    this.state.assignLeft = podCount;
    this.state.assignPrompt = 'Tap your Start pod';
    this.state.cue = 'Tap Start pod first, then along the lane';
    for (const p of connected) {
      this.writePodLed(p.id, 'white', POD_COLORS.white.rgb, true);
    }
    this.speak('Tap your start pod');
    this.emit();
  }

  private setupMultiRunner(connected: PodState[]): void {
    const activeCount = Math.min(this.athletes.length, connected.length, 4);
    const chosenAthletes = this.athletes.slice(0, activeCount);
    const cols = coloursFor(chosenAthletes, activeCount);
    const podsPerRunner = connected.length >= activeCount * 2 ? 2 : 1;

    this.orderedPodIds = connected.slice(0, activeCount * podsPerRunner).map((p) => p.id);
    this.fractions = this.orderedPodIds.map((_, i) => (this.orderedPodIds.length > 1 ? i / (this.orderedPodIds.length - 1) : 0));

    this.runners = chosenAthletes.map((a, i) => ({
      id: a.id,
      name: a.name,
      colour: cols[i],
      podIds: connected.slice(i * podsPerRunner, i * podsPerRunner + podsPerRunner).map((p) => p.id),
      strikes: 0,
      out: false,
      made: 0,
      lastLevel: this.config.startLevel,
      lastShuttle: 0,
      cumMetres: 0,
      runsDone: 0,
      lastTapAt: 0,
      holding: false,
      lastSpareMs: null,
      lastKmh: 0,
    }));
  }

  /** Allows skipping walk-to-assign at any moment using remaining pods in slot order. */
  useCurrentOrder(): void {
    if (this.state.phase !== 'assign') return;
    const connected = this.manager.getPods().filter((p) => p.connected);
    for (const p of connected) {
      if (this.orderedPodIds.length >= this.config.podCount) break;
      if (!this.orderedPodIds.includes(p.id)) this.orderedPodIds.push(p.id);
    }
    this.finaliseGeometry();
    this.enterReady();
  }

  private finaliseGeometry(): void {
    const geom = computePodFractions(this.orderedPodIds, this.config.layout, this.measuredRoom);
    this.fractions = geom.fractions;
    this.usedMeasuredPositions = geom.usedTruePositions;
    if (geom.measuredDistanceM && this.config.roomMetres > 0) {
      // Keep user's chosen roomMetres unless it wasn't explicitly changed; expose true positions regardless
      this.usedMeasuredPositions = true;
    }
  }

  private enterReady(): void {
    this.state.phase = 'ready';
    this.state.assignLeft = 0;
    this.clearAllPodLeds();

    if (this.config.layout === 'multi_runner') {
      for (const r of this.runners) {
        const rgb = POD_COLORS[r.colour].rgb;
        for (const pid of r.podIds) this.writePodLed(pid, r.colour, rgb, true);
      }
      this.state.cue = 'Everyone on your colour. Tap any pod or press Go';
      this.speak('Line up on your colours. Tap any pod to begin');
    } else {
      const startId = this.orderedPodIds[0];
      if (startId) this.writePodLed(startId, 'green', POD_COLORS.green.rgb, true);
      this.state.cue = 'Stand at Start. Tap green pod or press Go';
      this.speak('Tap your start pod when ready');
    }
    this.emit();
  }

  /** Start countdown immediately from phone button (or automatically on start-pod tap). */
  launchCountdown(): void {
    if (this.state.phase !== 'ready' && this.state.phase !== 'assign' && this.state.phase !== 'idle') return;
    if (this.orderedPodIds.length === 0) return;
    if (this.state.phase === 'assign') this.useCurrentOrder();
    this.clearAllPodLeds();
    this.startedAtWall = Date.now();
    this.state.phase = 'countdown';
    this.state.countdown = 3;
    this.state.cue = 'Get set';
    this.emit();

    const tick = (n: number) => {
      if (this.state.phase !== 'countdown') return;
      this.state.countdown = n;
      wavelightAudio.countdown(this.config.soundEnabled, false);
      this.speak(String(n));
      this.emit();
      if (n <= 1) {
        this.after(950, () => {
          if (this.state.phase !== 'countdown') return;
          this.beginActiveRun();
        });
      } else {
        this.after(950, () => tick(n - 1));
      }
    };
    tick(3);
  }

  private beginActiveRun(): void {
    const now = performance.now();
    this.lastTapAt = now;

    if (this.config.roomMetres === 0) {
      // Auto-learn pace calibration
      this.state.phase = 'calibrating';
      this.state.calibrationRuns = 0;
      this.calibrationTimes = [];
      this.state.cue = 'Jog 4 easy lengths so Lumo learns your room';
      wavelightAudio.countdown(this.config.soundEnabled, true);
      this.speak('Jog four easy lengths. I am learning your pace');
      this.lightCalibrationTarget();
      this.startUiTicker();
      this.emit();
      return;
    }

    this.scheduleSteps = buildSchedule(this.config.protocol, this.config.roomMetres, this.config.layout);
    this.startScheduledBeeping(now);
  }

  private startScheduledBeeping(now: number): void {
    const startIdx = Math.max(
      0,
      this.scheduleSteps.findIndex((s) => s.level >= this.config.startLevel)
    );
    this.stepCursor = startIdx - 1;
    this.runOriginMs = now;
    this.runsDone = 0;
    this.lastMadeStep = null;
    this.lastMadeCount = 0;
    this.lastMadeElapsedMs = 0;
    for (const r of this.runners) {
      r.runsDone = 0;
      r.holding = false;
      r.lastTapAt = now;
    }
    this.state.phase = 'running';
    this.startUiTicker();
    this.advanceStep(now);
  }

  private startUiTicker(): void {
    if (this.tickHandle) clearInterval(this.tickHandle);
    this.tickHandle = setInterval(() => this.onUiTick(), 50);
  }

  private onUiTick(): void {
    const phase = this.state.phase;
    if (phase !== 'running' && phase !== 'recovering' && phase !== 'calibrating') return;
    const now = performance.now();

    if (phase === 'calibrating') {
      this.state.elapsedMs = Math.max(0, now - this.lastTapAt);
      this.emit();
      return;
    }

    this.state.elapsedMs = Math.max(0, now - this.runOriginMs);
    this.state.remainingMs = Math.max(0, this.windowEndMs - now);

    if (phase === 'recovering') {
      this.state.rabbitPos = 0;
      this.emit();
      return;
    }

    const step = this.state.step;
    if (!step) return;
    const frac = Math.min(1, Math.max(0, (now - this.windowStartMs) / Math.max(1, step.durationMs)));

    // Compute exact rabbit position (0..1) and direction
    const runs = step.runsInBeep;
    const totalProgress = frac * runs;
    const subRunIdx = Math.min(runs - 1, Math.floor(totalProgress));
    const subFrac = Math.min(1, totalProgress - subRunIdx);

    if (this.config.layout === 'perimeter_loop') {
      this.state.direction = 'loop';
      this.state.rabbitPos = frac;
    } else {
      const globalRun = this.completedRunsBeforeStep() + subRunIdx;
      const outbound = globalRun % 2 === 0;
      this.state.direction = outbound ? 'out' : 'back';
      this.state.rabbitPos = outbound ? subFrac : 1 - subFrac;
    }

    const wasUrgent = this.state.urgent;
    const urgent =
      !this.state.holding &&
      this.state.remainingMs <= 1500 &&
      this.state.remainingMs > 0 &&
      this.config.layout !== 'multi_runner';
    this.state.urgent = urgent;

    if (this.config.layout !== 'multi_runner') {
      this.syncWavelightLeds(this.state.rabbitPos, this.state.direction, urgent, wasUrgent);
    }

    this.emit();
  }

  private completedRunsBeforeStep(): number {
    let total = 0;
    const startIdx = Math.max(0, this.scheduleSteps.findIndex((s) => s.level >= this.config.startLevel));
    for (let i = startIdx; i < this.stepCursor; i++) {
      total += this.scheduleSteps[i]?.runsInBeep ?? 1;
    }
    return total;
  }

  private runsOwedThrough(cursor: number): number {
    const startIdx = Math.max(0, this.scheduleSteps.findIndex((s) => s.level >= this.config.startLevel));
    let total = 0;
    for (let i = startIdx; i <= cursor; i++) {
      total += this.scheduleSteps[i]?.runsInBeep ?? 1;
    }
    return total;
  }

  /** Returns which pod ID should be tapped for a given 1-based physical run number. */
  private targetPodForRun(runNumber: number): string | null {
    if (this.orderedPodIds.length === 0) return null;
    if (this.config.layout === 'perimeter_loop' || this.config.layout === 'single_wall' || this.config.layout === 'start_only') {
      return this.presentPods.has(this.orderedPodIds[0]) ? this.orderedPodIds[0] : null;
    }
    // both_ends: odd run ends at Far pod (last), even run ends at Start pod (0)
    const farId = this.orderedPodIds[this.orderedPodIds.length - 1];
    const startId = this.orderedPodIds[0];
    const want = runNumber % 2 === 1 ? farId : startId;
    if (this.presentPods.has(want)) return want;
    // Graceful degradation: if one end dropped, accept the surviving end
    const fallback = want === farId ? startId : farId;
    return this.presentPods.has(fallback) ? fallback : null;
  }

  /**
   * Advances to the next shuttle/bout at exact drift-free `dueAt`.
   */
  private advanceStep(dueAt: number): void {
    if (this.state.phase !== 'running' && this.state.phase !== 'recovering') return;

    const prevCursor = this.stepCursor;
    const prevStep = prevCursor >= 0 ? this.scheduleSteps[prevCursor] : null;
    const nextCursor = prevCursor + 1;

    if (nextCursor >= this.scheduleSteps.length) {
      if (prevStep) this.judgeStep(prevCursor);
      if (this.state.phase === 'running') {
        wavelightAudio.finish(this.config.soundEnabled);
        this.finishRun('All levels completed! Incredible.');
      }
      return;
    }

    this.stepCursor = nextCursor;
    const step = this.scheduleSteps[nextCursor];
    this.state.phase = 'running';
    this.state.step = step;
    this.state.windowMs = step.durationMs;
    this.state.remainingMs = step.durationMs;
    this.state.holding = false;
    this.state.urgent = false;
    this.windowStartMs = dueAt;
    this.windowEndMs = dueAt + step.durationMs;
    this.lastRabbitPodIdx = -1;
    this.lastPhaseLit = '';

    for (const r of this.runners) r.holding = false;

    const levelChanged = prevStep != null && step.level > prevStep.level;
    if (levelChanged) {
      wavelightAudio.levelUp(this.config.soundEnabled);
      this.state.cue = `Level ${step.level} · ${step.kmh.toFixed(1)} km/h`;
      this.after(650, () => {
        if (this.state.phase === 'running') {
          this.speak(`Level ${step.level}. ${step.kmh.toFixed(1)} kilometres an hour`);
        }
      });
    } else {
      wavelightAudio.shuttleBeep(this.config.soundEnabled);
      if (!prevStep) {
        this.state.cue = `Go! Level ${step.level} · ${step.kmh.toFixed(1)} km/h`;
        this.speak(`Go. Level ${step.level}`);
      } else if (step.shuttle === Math.ceil(step.of / 2) && step.of >= 6) {
        this.state.cue = `Halfway through Level ${step.level}`;
      }
    }

    // Light pods for the new window
    if (this.config.layout === 'multi_runner') {
      this.lightMultiRunnerPods();
    } else {
      this.syncWavelightLeds(this.state.direction === 'back' ? 1 : 0, this.state.direction, false, false);
    }

    // Optional pre-beep warning tick 1.2s before deadline
    if (this.config.preBeepCue && step.durationMs > 2800) {
      const preWait = this.windowEndMs - 1200 - performance.now();
      if (preWait > 100) {
        this.after(preWait, () => {
          if (this.state.phase === 'running' && this.stepCursor === nextCursor && !this.state.holding) {
            wavelightAudio.preBeep(this.config.soundEnabled);
          }
        });
      }
    }

    // Judge previous step after short BLE/hand grace period (only for continuous protocols; Yo-Yo judges right before recovery)
    if (prevStep && prevStep.recoveryMs === 0) {
      this.after(GRACE_MS, () => this.judgeStep(prevCursor));
    }

    // Schedule end of this active window
    const waitMs = Math.max(0, this.windowEndMs - performance.now());
    if (step.recoveryMs > 0) {
      // Yo-Yo IR1: end of active bout -> judge -> 10s recovery -> next bout
      this.after(waitMs, () => {
        if (this.state.phase !== 'running' || this.stepCursor !== nextCursor) return;
        this.after(GRACE_MS, () => this.judgeStep(nextCursor));
        this.enterRecovery(this.windowEndMs, step.recoveryMs);
      });
    } else {
      this.after(waitMs, () => {
        if (this.state.phase !== 'running' || this.stepCursor !== nextCursor) return;
        this.advanceStep(this.windowEndMs);
      });
    }

    this.emit();
  }

  private enterRecovery(fromMs: number, recoveryMs: number): void {
    if (this.state.phase !== 'running') return;
    this.state.phase = 'recovering';
    this.state.windowMs = recoveryMs;
    this.state.remainingMs = recoveryMs;
    this.windowStartMs = fromMs;
    this.windowEndMs = fromMs + recoveryMs;
    this.state.holding = false;
    this.state.urgent = false;
    this.state.cue = 'Active recovery · Walk & breathe (10s)';
    wavelightAudio.recoveryStart(this.config.soundEnabled);
    this.speak('Recover. Ten seconds');

    // All pods breathe calm blue during Yo-Yo recovery
    for (const pid of this.orderedPodIds) {
      this.writePodLed(pid, 'blue', DIM_BLUE, false);
    }

    // 3-2-1 lead-in before next Yo-Yo bout
    this.after(Math.max(0, recoveryMs - 3000), () => {
      if (this.state.phase !== 'recovering') return;
      this.state.cue = 'Line up · Next bout in 3';
      wavelightAudio.countdown(this.config.soundEnabled, false);
      this.speak('Ready. Three');
      this.emit();
    });
    this.after(Math.max(0, recoveryMs - 2000), () => {
      if (this.state.phase !== 'recovering') return;
      this.state.cue = 'Next bout in 2';
      wavelightAudio.countdown(this.config.soundEnabled, false);
      this.emit();
    });
    this.after(Math.max(0, recoveryMs - 1000), () => {
      if (this.state.phase !== 'recovering') return;
      this.state.cue = 'Next bout in 1';
      wavelightAudio.countdown(this.config.soundEnabled, false);
      this.emit();
    });

    this.after(Math.max(0, this.windowEndMs - performance.now()), () => {
      if (this.state.phase !== 'recovering') return;
      this.advanceStep(this.windowEndMs);
    });

    this.emit();
  }

  private judgeStep(cursor: number): void {
    if (this.state.phase !== 'running' && this.state.phase !== 'recovering') return;
    const step = this.scheduleSteps[cursor];
    if (!step) return;
    const owed = this.runsOwedThrough(cursor);

    if (this.config.layout === 'multi_runner') {
      this.judgeMultiRunnerStep(step, owed);
      return;
    }

    // Solo check
    const checked = this.isStepChecked(step, owed);
    if (!checked || this.runsDone >= owed) {
      this.lastMadeStep = step;
      this.lastMadeCount++;
      this.lastMadeElapsedMs = Math.max(0, performance.now() - this.runOriginMs);
      this.state.made = this.lastMadeCount;
      if (this.state.strikes > 0) {
        this.state.strikes = 0;
        this.state.cue = 'Back on pace! Nice recovery';
        this.speak('Back on pace');
      }
      this.emit();
      return;
    }

    // Missed this beep
    if (!this.splits.some((s) => s.stepIndex === step.index)) {
      this.splits.push({
        stepIndex: step.index,
        level: step.level,
        shuttle: step.shuttle,
        spareMs: null,
        windowMs: step.durationMs,
      });
    }
    this.state.strikes++;
    if (this.state.strikes >= 2) {
      wavelightAudio.finish(this.config.soundEnabled);
      this.speak(
        this.lastMadeStep
          ? `Test complete. Level ${this.lastMadeStep.level} point ${this.lastMadeStep.shuttle}`
          : 'Test complete'
      );
      this.finishRun('Two consecutive misses.');
      return;
    }

    wavelightAudio.strike(this.config.soundEnabled);
    this.state.cue = 'Warning! 1 strike — catch the next beep';
    this.speak('Warning. One strike. Catch the next beep');
    this.emit();
  }

  private isStepChecked(_step: ShuttleStep, owed: number): boolean {
    if (this.config.layout === 'both_ends' || this.config.layout === 'perimeter_loop') return true;
    // Start-only or single-wall: only even runs end at Start pod
    return owed % 2 === 0;
  }

  private judgeMultiRunnerStep(step: ShuttleStep, owed: number): void {
    const startOnly = this.runners.every((r) => r.podIds.length === 1);
    const mustCheck = !startOnly || owed % 2 === 0;
    let newlyOut: RunnerInternal[] = [];
    let newlyWarned: RunnerInternal[] = [];

    for (const r of this.runners) {
      if (r.out) continue;
      if (!mustCheck || r.runsDone >= owed) {
        r.made++;
        r.lastLevel = step.level;
        r.lastShuttle = step.shuttle;
        r.cumMetres = Math.round((r.cumMetres + step.metres) * 10) / 10;
        r.lastKmh = step.kmh;
        r.strikes = 0;
        continue;
      }

      r.strikes++;
      this.splits.push({
        stepIndex: step.index,
        level: step.level,
        shuttle: step.shuttle,
        spareMs: null,
        windowMs: step.durationMs,
        runnerId: r.id,
      });

      if (r.strikes >= 2) {
        r.out = true;
        newlyOut.push(r);
        for (const pid of r.podIds) {
          void this.manager.setColor(pid, POD_COLORS.red.rgb, 'red', false);
          this.after(800, () => void this.manager.turnOff(pid));
        }
      } else {
        newlyWarned.push(r);
      }
    }

    const alive = this.runners.filter((r) => !r.out);
    if (newlyOut.length > 0) {
      const names = newlyOut.map((r) => r.name).join(' and ');
      this.state.cue = `${names} out at ${step.level}.${step.shuttle}`;
      if (alive.length === 0) {
        wavelightAudio.finish(this.config.soundEnabled);
        this.speak(`All runners finished`);
        this.finishRun('All runners finished.');
        return;
      } else {
        wavelightAudio.strike(this.config.soundEnabled);
        this.speak(`${names} out`);
      }
    } else if (newlyWarned.length > 0) {
      wavelightAudio.strike(this.config.soundEnabled);
      this.state.cue = `Warning: ${newlyWarned.map((r) => r.name).join(', ')}`;
      this.speak(`${newlyWarned[0].name}, warning`);
    }

    // Track leader progress for main HUD
    const leader = [...this.runners].sort((a, b) => b.made - a.made)[0];
    if (leader && leader.made > 0) {
      this.lastMadeStep = step;
      this.lastMadeCount = leader.made;
      this.lastMadeElapsedMs = Math.max(0, performance.now() - this.runOriginMs);
      this.state.made = leader.made;
    }

    this.emit();
  }

  private lightMultiRunnerPods(): void {
    for (const r of this.runners) {
      if (r.out) {
        for (const pid of r.podIds) void this.manager.turnOff(pid);
        continue;
      }
      if (r.holding) {
        for (const pid of r.podIds) this.writePodLed(pid, 'blue', DIM_BLUE, false);
        continue;
      }
      const targetId = r.podIds.length > 1 ? r.podIds[(r.runsDone + 1) % 2 === 1 ? 1 : 0] : r.podIds[0];
      for (const pid of r.podIds) {
        if (pid === targetId) {
          const col: PodColorId = r.strikes > 0 ? 'red' : r.colour;
          this.writePodLed(pid, col, POD_COLORS[col].rgb, true);
        } else {
          this.writePodLed(pid, 'blue', DIM_BLUE, false);
        }
      }
    }
  }

  /**
   * Crystal-clear 2-colour Runway Wavelight choreography with per-pod BLE diff caching.
   * - Your destination pod is ALWAYS unmistakable bright GREEN (AMBER last 1.5s, RED on Strike 1),
   *   written ONCE when armed so Android BLE never floods or resets its hardware tap window.
   * - In 'rabbit' mode, ONLY the 1 active pace pod glows bright CYAN moving toward your destination,
   *   while other middle pods stay OFF so you never confuse pacer pods with your destination.
   */
  private syncWavelightLeds(
    rabbitPos: number,
    direction: 'out' | 'back' | 'loop',
    urgent: boolean,
    wasUrgent: boolean
  ): void {
    const n = this.orderedPodIds.length;
    if (n === 0) return;

    if (this.state.holding) {
      if (this.lastPhaseLit !== 'hold') {
        this.lastPhaseLit = 'hold';
        for (const pid of this.orderedPodIds) {
          this.writePodLed(pid, 'blue', DIM_BLUE, false);
        }
      }
      return;
    }

    const nextRun = this.runsDone + 1;
    const targetId = this.targetPodForRun(nextRun);
    const gateColor: PodColorId = this.state.strikes > 0 ? 'red' : urgent ? 'amber' : 'green';

    // Find closest pod to the virtual Wavelight rabbit
    let closestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < n; i++) {
      const dist = Math.abs((this.fractions[i] ?? 0) - rabbitPos);
      if (dist < bestDist) {
        bestDist = dist;
        closestIdx = i;
      }
    }

    const sig = `${closestIdx}:${direction}:${gateColor}:${targetId}:${this.config.pacerStyle}`;
    if (sig === this.lastPhaseLit && urgent === wasUrgent) return;
    this.lastPhaseLit = sig;
    this.lastRabbitPodIdx = closestIdx;

    for (let i = 0; i < n; i++) {
      const pid = this.orderedPodIds[i];
      if (!this.presentPods.has(pid)) continue;
      const isTarget = pid === targetId;

      if (this.config.pacerStyle === 'gates') {
        if (isTarget) {
          this.writePodLed(pid, gateColor, POD_COLORS[gateColor].rgb, true);
        } else {
          this.writePodLed(pid, null, null, false);
        }
        continue;
      }

      if (isTarget) {
        // Target gate pod stays unmistakably bright GREEN (or AMBER/RED) and is written ONCE via podLedCache
        this.writePodLed(pid, gateColor, POD_COLORS[gateColor].rgb, true);
        continue;
      }

      if (this.config.pacerStyle === 'rabbit') {
        if (i === closestIdx) {
          // Single unmistakable CYAN pace rabbit moving toward the green destination
          this.writePodLed(pid, 'cyan', POD_COLORS.cyan.rgb, false);
        } else {
          // Keep other non-target pods OFF so the green destination & cyan rabbit pop unmistakably
          this.writePodLed(pid, null, null, false);
        }
      } else {
        // 'wave' style: passed pods hold calm blue, active rabbit cyan, ahead stay off
        if (i === closestIdx) {
          this.writePodLed(pid, 'cyan', POD_COLORS.cyan.rgb, false);
        } else {
          const passed =
            direction === 'back'
              ? (this.fractions[i] ?? 0) > rabbitPos
              : (this.fractions[i] ?? 0) < rabbitPos;
          if (passed) {
            this.writePodLed(pid, 'blue', DIM_BLUE, false);
          } else {
            this.writePodLed(pid, null, null, false);
          }
        }
      }
    }
  }

  private lightCalibrationTarget(): void {
    const nextRun = this.calibrationTimes.length + 1;
    const targetId = this.targetPodForRun(nextRun);
    for (const pid of this.orderedPodIds) {
      if (!this.presentPods.has(pid)) continue;
      if (pid === targetId) this.writePodLed(pid, 'cyan', POD_COLORS.cyan.rgb, true);
      else this.writePodLed(pid, null, null, false);
    }
  }

  /** Manual tap fallback from screen (if a pod loses BLE or user tests on screen). */
  manualTap(podId?: string): void {
    const id = podId ?? this.targetPodForRun(this.runsDone + 1) ?? this.orderedPodIds[0];
    if (!id) return;
    this.handleTap({
      podId: id,
      receivedAtMs: performance.now(),
      packet: {
        modeByte: 0,
        mode: 'unknown',
        reactionMs: 0,
        trailingBytes: [],
        byteLength: 0,
        rawHex: '',
      },
    });
  }

  private handleTap(ev: PodTapEvent): void {
    const now = performance.now();
    // Hardware autoOff turns a lit target pod dark on tap, so invalidate its LED cache entry immediately.
    this.podLedCache.delete(ev.podId);
    const tappedPod = this.manager.getPods().find((p) => p.id === ev.podId);
    const tappedSlot = tappedPod?.slot ?? Math.max(1, this.orderedPodIds.indexOf(ev.podId) + 1);

    // 1. Walk-to-assign phase
    if (this.state.phase === 'assign') {
      if (this.orderedPodIds.includes(ev.podId)) return;
      this.orderedPodIds.push(ev.podId);
      wavelightAudio.tapConfirm(this.config.soundEnabled);
      this.writePodLed(ev.podId, 'green', POD_COLORS.green.rgb, false);
      this.state.lastTapFeedback = {
        podId: ev.podId,
        slot: tappedSlot,
        ok: true,
        message: `Pod ${tappedSlot} locked (#${this.orderedPodIds.length})`,
        at: now,
      };
      const left = this.config.podCount - this.orderedPodIds.length;
      if (left <= 0) {
        this.savedWalkOrder = [...this.orderedPodIds];
        this.finaliseGeometry();
        this.enterReady();
      } else {
        this.state.assignLeft = left;
        this.state.assignPrompt =
          left === 1
            ? this.config.layout === 'perimeter_loop'
              ? 'Tap the final corner'
              : 'Tap your Far Turn pod'
            : `Tap next pod along (${left} left)`;
        this.speak(left === 1 ? 'Now tap your far turn pod' : 'Next pod along');
        this.emit();
      }
      return;
    }

    // 2. Ready phase -> start on tap!
    if (this.state.phase === 'ready') {
      if (
        this.config.layout === 'multi_runner' ||
        ev.podId === this.orderedPodIds[0]
      ) {
        wavelightAudio.tapConfirm(this.config.soundEnabled);
        this.state.lastTapFeedback = {
          podId: ev.podId,
          slot: tappedSlot,
          ok: true,
          message: `Pod ${tappedSlot} hit · Starting!`,
          at: now,
        };
        this.launchCountdown();
      } else {
        const startPod = this.manager.getPods().find((p) => p.id === this.orderedPodIds[0]);
        this.state.lastTapFeedback = {
          podId: ev.podId,
          slot: tappedSlot,
          ok: false,
          message: `Tapped P${tappedSlot} · Tap green Start pod P${startPod?.slot ?? 1}`,
          at: now,
        };
        this.emit();
      }
      return;
    }

    // 3. Auto-learn calibration phase
    if (this.state.phase === 'calibrating') {
      const expected = this.targetPodForRun(this.calibrationTimes.length + 1);
      if (ev.podId !== expected) {
        const expPod = this.manager.getPods().find((p) => p.id === expected);
        this.state.lastTapFeedback = {
          podId: ev.podId,
          slot: tappedSlot,
          ok: false,
          message: `Tapped P${tappedSlot} · Tap cyan pod P${expPod?.slot ?? 1}`,
          at: now,
        };
        this.emit();
        return;
      }
      // Wobble filter: at least 900ms between calibration runs
      if (now - this.lastTapAt < 900) return;
      this.calibrationTimes.push(now);
      this.lastTapAt = now;
      wavelightAudio.tapConfirm(this.config.soundEnabled);
      this.state.calibrationRuns = this.calibrationTimes.length;
      this.state.lastTapFeedback = {
        podId: ev.podId,
        slot: tappedSlot,
        ok: true,
        message: `Pod ${tappedSlot} registered (${this.calibrationTimes.length}/4)`,
        at: now,
      };
      if (this.calibrationTimes.length >= 4) {
        // Drop first standing-start run, average runs 2..4
        const avgRunMs = (this.calibrationTimes[3] - this.calibrationTimes[0]) / 3;
        const singleRunMs =
          this.config.layout === 'single_wall' || this.config.layout === 'start_only'
            ? avgRunMs / 2
            : avgRunMs;
        this.scheduleSteps = buildSchedule(
          this.config.protocol,
          0,
          this.config.layout,
          Math.max(1000, singleRunMs)
        );
        this.state.cue = 'Pace locked! Beeps starting...';
        this.speak('Pace locked. Beat the beep');
        this.emit();
        this.after(1800, () => {
          if (this.state.phase === 'calibrating') this.startScheduledBeeping(performance.now());
        });
      } else {
        this.lightCalibrationTarget();
        this.emit();
      }
      return;
    }

    if (this.state.phase !== 'running') return;
    const step = this.state.step;
    if (!step) return;

    // 4. Multi-runner tap handling
    if (this.config.layout === 'multi_runner') {
      const r = this.runners.find((x) => !x.out && x.podIds.includes(ev.podId));
      if (!r || r.holding) return;
      const minGap = r.podIds.length === 1 ? Math.max(900, step.durationMs * 0.42) : 350;
      if (now - r.lastTapAt < minGap) return;
      const owed = this.runsOwedThrough(this.stepCursor);
      const stepIncrement = r.podIds.length === 1 ? 2 : 1;
      r.runsDone = Math.min(owed, r.runsDone + stepIncrement);
      r.lastTapAt = now;
      wavelightAudio.tapConfirm(this.config.soundEnabled);
      this.state.lastTapFeedback = {
        podId: ev.podId,
        slot: tappedSlot,
        ok: true,
        message: `${r.name} tapped P${tappedSlot}`,
        at: now,
      };
      if (r.runsDone >= owed) {
        r.holding = true;
        r.lastSpareMs = Math.round(this.windowEndMs - now);
        this.splits.push({
          stepIndex: step.index,
          level: step.level,
          shuttle: step.shuttle,
          spareMs: r.lastSpareMs,
          windowMs: step.durationMs,
          runnerId: r.id,
        });
      }
      this.lightMultiRunnerPods();
      this.emit();
      return;
    }

    // 5. Solo tap handling
    const owed = this.runsOwedThrough(this.stepCursor);
    if (this.state.holding) {
      this.state.lastTapFeedback = {
        podId: ev.podId,
        slot: tappedSlot,
        ok: true,
        message: `P${tappedSlot} ready · Wait for beep`,
        at: now,
      };
      this.emit();
      return;
    }

    const expectedId = this.targetPodForRun(this.runsDone + 1);
    const currentEndId = this.targetPodForRun(owed);
    // Phase self-healing: if carrying a warning strike after missing a far-end tap, tapping the current shuttle's true destination pod resyncs cleanly.
    const selfHeal =
      this.config.layout === 'both_ends' &&
      this.state.strikes > 0 &&
      ev.podId === currentEndId &&
      ev.podId !== expectedId;

    if (ev.podId !== expectedId && !selfHeal) {
      const wantPod = this.manager.getPods().find((p) => p.id === expectedId);
      const wantSlot = wantPod?.slot ?? Math.max(1, this.orderedPodIds.indexOf(expectedId ?? '') + 1);
      this.state.lastTapFeedback = {
        podId: ev.podId,
        slot: tappedSlot,
        ok: false,
        message: `Hit P${tappedSlot} · Tap glowing green P${wantSlot}`,
        at: now,
      };
      this.emit();
      return;
    }

    // Smart refractory wobble filter: prevents hand resting on pod or wall vibration double-count
    const singlePodTap =
      this.config.layout === 'single_wall' ||
      this.config.layout === 'start_only' ||
      this.config.layout === 'perimeter_loop';
    const minGap = singlePodTap
      ? Math.max(800, (step.durationMs / Math.max(1, step.runsInBeep)) * 0.4)
      : 280;
    if (now - this.lastTapAt < minGap) return;

    const tookMs = Math.max(1, Math.round(now - this.lastTapAt));
    this.lastTapAt = now;

    if (selfHeal) {
      this.runsDone = owed;
    } else {
      // Advance run counter (2 runs for single-end out-and-back; 1 for both-ends or loop)
      const increment =
        this.config.layout === 'single_wall' || this.config.layout === 'start_only'
          ? Math.min(2, Math.max(1, owed - this.runsDone))
          : 1;
      this.runsDone += increment;
    }

    // Crisp confirmation flash & visual feedback
    wavelightAudio.tapConfirm(this.config.soundEnabled);
    this.state.lastTapFeedback = {
      podId: ev.podId,
      slot: tappedSlot,
      ok: true,
      message: `✓ Pod ${tappedSlot} registered`,
      at: now,
    };
    if (tappedPod) {
      this.hits.push({
        id: `wl-${Date.now()}-${this.hits.length}`,
        round: step.level,
        podId: tappedPod.id,
        podSlot: tappedPod.slot,
        podName: tappedPod.name,
        colorId: 'green',
        outcome: 'hit',
        reactionMs: tookMs,
        hardwareTimed: ev.packet.reactionMs > 0,
        atElapsedMs: Math.round(now - this.runOriginMs),
      });
    }

    // Check if runner caught up a late previous beep or finished current beep early
    if (this.runsDone >= owed) {
      const spareMs = Math.round(this.windowEndMs - now);
      this.state.lastSpareMs = spareMs;
      this.state.holding = true;
      this.state.urgent = false;
      this.state.cue =
        spareMs >= 200
          ? `+${(spareMs / 1000).toFixed(1)}s early · Hold for beep`
          : 'Just made it! Ready for beep';
      if (!this.splits.some((s) => s.stepIndex === step.index)) {
        this.splits.push({
          stepIndex: step.index,
          level: step.level,
          shuttle: step.shuttle,
          spareMs,
          windowMs: step.durationMs,
        });
      }
      // Flash white confirmation briefly, then settle into calm blue hold
      this.writePodLed(ev.podId, 'white', POD_COLORS.white.rgb, false);
      this.after(160, () => {
        if (this.state.phase === 'running' && this.state.holding) {
          this.lastPhaseLit = '';
          this.syncWavelightLeds(this.state.rabbitPos, this.state.direction, false, false);
        }
      });
    } else {
      // Mid-shuttle turnaround in a short room (e.g. 10m = 2 runs per beep)
      this.lastPhaseLit = '';
      this.syncWavelightLeds(this.state.rabbitPos, this.state.direction, this.state.urgent, false);
    }

    this.emit();
  }

  private handlePodsChanged(pods: PodState[]): void {
    const connectedIds = new Set(pods.filter((p) => p.connected).map((p) => p.id));
    for (const id of [...this.presentPods]) {
      if (!connectedIds.has(id)) {
        this.presentPods.delete(id);
        if (this.orderedPodIds.includes(id)) {
          this.droppedPods++;
          if (this.state.phase === 'running') {
            this.state.cue = 'A pod dropped — carrying on automatically';
            this.speak('A pod dropped. Carrying on');
          }
        }
      }
    }
    for (const id of connectedIds) this.presentPods.add(id);
    this.emit();
  }

  /** Stops the test cleanly. If `keepScore` is true and at least 1 shuttle was earned, transitions to `'finished'`. */
  stop(keepScore = false): void {
    if (keepScore && (this.lastMadeCount > 0 || this.runners.some((r) => r.made > 0))) {
      this.finishRun('Stopped early — earned score saved.');
      return;
    }
    this.cleanup(true);
    this.state = this.initialState(this.config);
    this.emit();
  }

  private finishRun(reason: string): void {
    this.cleanup(true);
    const step = this.lastMadeStep;
    const made = this.lastMadeCount;
    const level = step?.level ?? this.config.startLevel;
    const shuttle = step?.shuttle ?? 0;
    const totalMetres =
      this.config.roomMetres > 0 && step
        ? Math.round(made * step.metres * 10) / 10
        : 0;
    const maxKmh = step?.kmh ?? 0;
    const vo2Max = estimateVo2Max(this.config.protocol, maxKmh, totalMetres, this.config.roomMetres);
    const official = isOfficialCourse(this.config.protocol, this.config.roomMetres, this.config.layout);

    const standings =
      this.config.layout === 'multi_runner'
        ? [...this.runners]
            .sort((a, b) => b.made - a.made || (b.lastSpareMs ?? -9999) - (a.lastSpareMs ?? -9999))
            .map((r) => ({
              id: r.id,
              name: r.name,
              colour: r.colour,
              podIds: [...r.podIds],
              strikes: r.strikes,
              out: r.out,
              level: r.lastLevel,
              shuttle: r.lastShuttle,
              made: r.made,
              cumMetres: r.cumMetres,
              lastSpareMs: r.lastSpareMs,
              vo2Max: estimateVo2Max(this.config.protocol, r.lastKmh, r.cumMetres, this.config.roomMetres),
            }))
        : undefined;

    const result: WavelightResult = {
      protocol: this.config.protocol,
      layout: this.config.layout,
      roomMetres: this.config.roomMetres,
      official,
      startLevel: this.config.startLevel,
      level,
      shuttle,
      made,
      totalMetres,
      elapsedMs: Math.round(this.lastMadeElapsedMs || this.state.elapsedMs),
      maxKmh,
      vo2Max,
      splits: [...this.splits],
      standings,
      droppedPods: this.droppedPods,
    };

    const athlete = this.athletes[0] ?? { id: 'solo', name: 'Runner' };
    const now = Date.now();
    const drillId = `preset-wavelight~${this.config.protocol}-${this.config.layout}-${Math.round(this.config.roomMetres * 2) / 2}m`;
    const sessionRecord: SessionRecord = {
      id: `wl-${now.toString(36)}`,
      drillId,
      drillName: 'Wavelight bleep',
      mode: 'bleep',
      athleteId: athlete.id,
      athleteName: athlete.name,
      startedAt: this.startedAtWall || now - result.elapsedMs,
      finishedAt: now,
      podCount: this.orderedPodIds.length,
      dropped: this.droppedPods || undefined,
      covered:
        totalMetres > 0 && result.elapsedMs > 0
          ? { metres: totalMetres, perSecond: totalMetres / (result.elapsedMs / 1000) }
          : undefined,
      bleep: {
        room: this.config.roomMetres,
        wall: this.config.layout === 'single_wall' || this.config.layout === 'start_only',
        level,
        shuttle,
        made,
        ms: result.elapsedMs,
        pace: {
          runs: step?.runsInBeep ?? 1,
          runMs: step ? step.durationMs / Math.max(1, step.runsInBeep) : 8471,
        },
        spare: this.splits.map((s) => [s.stepIndex, s.spareMs]),
      },
      with: standings ? standings.map((s) => s.id) : undefined,
      ending: standings
        ? {
            head: `${standings[0].name} wins`,
            lead: `Last runner standing at Level ${standings[0].level}.${standings[0].shuttle}`,
            board: standings.map((s, idx) => ({
              name: s.name,
              big: s.made > 0 ? `${s.level}.${s.shuttle}` : '0',
              note: s.vo2Max ? `VO₂ ${s.vo2Max}` : undefined,
              place: idx + 1,
            })),
          }
        : undefined,
      transportKind: this.manager.getTransportKind(),
      hits: this.hits,
      stats: computeSessionStats(this.hits),
    };

    this.state.phase = 'finished';
    this.state.cue = reason;
    this.state.result = result;
    this.state.sessionRecord = sessionRecord;
    this.emit();
  }

  private buildNodes(): LivePodNode[] {
    const pods = this.manager.getPods();
    const targetId =
      this.state.phase === 'running' && !this.state.holding
        ? this.targetPodForRun(this.runsDone + 1)
        : this.state.phase === 'calibrating'
          ? this.targetPodForRun(this.calibrationTimes.length + 1)
          : this.state.phase === 'ready'
            ? this.orderedPodIds[0] ?? null
            : null;

    const list = this.orderedPodIds.length > 0 ? this.orderedPodIds : pods.slice(0, this.config.podCount).map((p) => p.id);
    const n = list.length;

    return list.map((id, i) => {
      const pod = pods.find((p) => p.id === id);
      const runner = this.runners.find((r) => r.podIds.includes(id));
      let role: PodVisualRole = 'pacer';
      if (this.config.layout === 'multi_runner') role = 'runner';
      else if (this.config.layout === 'perimeter_loop') role = i === 0 ? 'start' : 'corner';
      else if (i === 0) role = 'start';
      else if (i === n - 1) role = 'turn';

      return {
        id,
        slot: pod?.slot ?? i + 1,
        name: pod?.name ?? `Pod ${i + 1}`,
        fraction: this.fractions[i] ?? (n > 1 ? i / (n - 1) : 0),
        role,
        connected: pod?.connected ?? false,
        colorId: pod?.activeColorId ?? null,
        isRabbitHere: this.state.phase === 'running' && !this.state.holding && i === this.lastRabbitPodIdx,
        isTarget: id === targetId || (this.config.layout === 'multi_runner' && !!runner && !runner.out && !runner.holding),
        runnerName: runner?.name,
      };
    });
  }

  private cleanup(turnOffPods: boolean): void {
    this.clearAllTimers();
    this.unsubTap?.();
    this.unsubTap = null;
    this.unsubPods?.();
    this.unsubPods = null;
    this.podLedCache.clear();
    if (turnOffPods) void this.manager.turnOffAll();
  }
}

export const WAVELIGHT_DRILL_ID = 'preset-wavelight';
export const WAVELIGHT_PRESET: DrillConfig = {
  id: WAVELIGHT_DRILL_ID,
  name: 'Wavelight bleep',
  subtitle: 'Track-style light pacer, Yo-Yo IR1, box loops, and multi-runner',
  world: 'train',
  mode: 'bleep',
  isCustom: false,
  minPods: 1,
  targetColors: ['cyan', 'green'],
  distractorColor: 'red',
  distractorChance: 0,
  player2Color: 'amber',
  simultaneousLights: 1,
  transition: 'hit',
  lightTimeoutMs: 9000,
  delayMinMs: 0,
  delayMaxMs: 0,
  endCondition: 'hits',
  durationSec: 600,
  targetHits: 237,
  rounds: 1,
  restSec: 0,
  soundEnabled: true,
  voiceEnabled: true,
};
