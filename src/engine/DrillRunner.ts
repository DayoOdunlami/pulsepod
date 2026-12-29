import type { Side } from '../domain/sides';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import type { PodManager } from '../ble/PodManager';
import type { PodState, PodTapEvent } from '../ble/types';
import {
  computeSessionStats,
  type AthleteProfile,
  type DrillConfig,
  type HitRecord,
  type SessionRecord,
} from '../domain/drills';
import { at, gapMs, paceFor, paceFrom, total, type BleepResult, type Pace } from '../domain/bleep';
import { ask, shuffle } from '../domain/quiz';
import { audioCues } from './audio';

export type RunnerPhase = 'idle' | 'armed' | 'countdown' | 'running' | 'resting' | 'finished';
export type StartMode = 'now' | 'on_hit';

export interface StartDrillOptions {
  startMode?: StartMode;
  athlete?: AthleteProfile;
  /** Everyone in it, in seat order, for games that deal the pods out. */
  players?: { name: string; colour: PodColorId }[];
  /** The colours in a race, when that is people or teams. */
  sides?: Side[];
  /** Pass the game round these players until one is left. */
  relay?: boolean;
}

/** Copycat as a knockout. */
export interface Relay {
  /** Whose go it is, and whether we are waiting for them to hit a light and begin. */
  turn: number;
  handover: boolean;
  /** `out` is the order they went out in, or 0 while they are still in. `missed` is how long the pattern was. */
  players: { name: string; colour: PodColorId; misses: number; out: number; missed: number; best: number }[];
}

export interface TapFeedback {
  id: string;
  podId: string;
  label: string;
  tone: 'fast' | 'normal' | 'error';
  at: number;
}

export interface ActiveCue {
  podId: string;
  colorId: PodColorId;
  role: 'target' | 'distractor' | 'side' | 'sequence';
  /** Which side it belongs to, counting from one. */
  player?: number;
  litAtMs: number;
  /** A pod starts its own clock again when its colour changes. This is what went before. */
  earlierMs?: number;
  timeoutId?: ReturnType<typeof setTimeout>;
}

export interface BuzzerWinner {
  podId: string;
  podSlot: number;
  podName: string;
  colorId: PodColorId;
  reactionMs: number;
}

export interface LiveQuestion {
  n: number;
  text: string;
  say: string;
  silent?: boolean;
  options: { podId: string; slot: number; colorId: PodColorId; text: string; right: boolean; out: boolean }[];
  done: boolean;
}

export interface LiveBleep {
  level: number; shuttle: number; of: number;
  /** How long this beep gives, so the bar can run down. */
  gapMs: number;
  /** Beeps missed in a row. Two ends it. */
  late: number;
  /** Runs to do for each beep, and whether he has done them and is waiting for the next. */
  runs: number;
  rest: boolean;
  /** Pods still to hit before it can start. */
  left: number;
  /** Where he should be right now, from 0 at his start to 1 at the far end, and where the pacer pods stand. */
  pacer: number | null;
  marks: number[];
  /** Pod numbers in the order they stand, start first, once that is known. */
  order: number[];
  /** Before it starts: tap your start, tap the next one out, go home and tap to begin, or learning his pace. */
  step: 'first' | 'next' | 'home' | 'learn' | 'go';
}

export interface LiveSessionState {
  bleep: LiveBleep | null;
  /** Quiz pods: what is being asked, and which pod is which answer. */
  question: LiveQuestion | null;
  phase: RunnerPhase;
  drill: DrillConfig | null;
  countdownValue: number;
  currentRound: number;
  totalRounds: number;
  elapsedMs: number;
  remainingMs: number | null;
  restRemainingSec: number;
  cuePrompt: string;
  cuePromptColor: PodColorId | null;
  hits: HitRecord[];
  hitCount: number;
  missCount: number;
  falseTapCount: number;
  streak: number;
  lastReactionMs: number | null;
  runningAvgMs: number | null;
  lastTapFeedback: TapFeedback | null;
  p1Score: number;
  p2Score: number;
  survivalLives: number;
  survivalWindowMs: number;
  sequenceLength: number;
  sequenceProgress: number;
  watchingSequence: boolean;
  buzzerWinner: BuzzerWinner | null;
  buzzerScores: Record<string, number>;
  tugFrontier: number;
  tugTotal: number;
  finishedSession: SessionRecord | null;
  /** The pods this game started with. */
  roster: { id: string; slot: number; name: string }[];
  /** Numbers of pods that dropped out during this game. */
  dropped: number[];
  sides: Side[];
  relay: Relay | null;
  /** Hot potato: the pod that just blew, and whose it was, while it is showing. */
  boom: { slot: number; name?: string } | null;
  /** Hot potato: the pod that blew, one for each round. */
  caught: number[];
  /** The latest drop, for the caller to say. Outlives the game when the drop ended it. */
  dropNote: { at: number; text: string; ended: boolean } | null;
}

/** How many pods each game needs to still make sense. */
const FEWEST: Partial<Record<DrillConfig['mode'], number>> = {
  route: 2, color_hunt: 2, home_base: 2, memory_sequence: 2, versus_2p: 2, quiz_buzzer: 2, quiz_pods: 2, hot_potato: 2, tug_of_war: 2,
};

function makeHitId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomBetween(min: number, max: number): number {
  const lo = Math.max(0, Math.min(min, max));
  const hi = Math.max(lo, max);
  return Math.round(lo + Math.random() * (hi - lo));
}

export class DrillRunner {
  private readonly manager: PodManager;
  private listeners = new Set<(state: LiveSessionState) => void>();
  private state: LiveSessionState = this.emptyState();

  private activeCues = new Map<string, ActiveCue>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private unsubTap: (() => void) | null = null;
  private unsubPods: (() => void) | null = null;
  private present = new Map<string, number>();
  private routeAt = 0;
  /** Bleep test. The pods at each end; where there is none he turns at a wall. Runs are numbered from one, and run n finishes at end n % 2. */
  private ends: (string | null)[] = [];
  /** Every pod in the line, his start first. */
  private line: string[] = [];
  /** Where the pods stood last time, start first, so going again is one tap. The app keeps it, and empties it to be asked again. */
  laidOut: string[] = [];
  private pace: Pace | null = null;
  private runsDone = 0;
  private beep = 0;
  private beepDue = 0;
  private bleepFrom = 0;
  private lastRunAt = 0;
  private learnt: [run: number, at: number][] = [];
  private spare: [number, number | null][] = [];
  private lastMade = 0;
  private lastMadeAt = 0;

  private sessionStartedAt = 0;
  private roundStartedPerfMs = 0;
  private roundElapsedOffsetMs = 0;
  private lastLitPodId: string | null = null;
  private homeBaseExpectHome = true;
  private activeAthlete: AthleteProfile = { id: 'athlete-default', name: 'Me' };
  private timedSumMs = 0;
  private timedCount = 0;

  // Mode-specific internal state
  private memorySequence: string[] = [];
  private memoryInputIdx = 0;
  private memoryMaxCompleted = 0;
  private memoryLocked = false;
  private relayReady = false;
  private relayDone = 0;
  private relayGrow = true;
  private allOutRemaining = new Set<string>();
  private survivalWindowMs = 1900;
  private survivalLives = 3;
  private buzzerLocked = false;
  private hotPotatoEndPerfMs = 0;
  private hotPotatoFuseMs = 1;
  /** Sides with nowhere new to go yet, and the last pod each one hit. */
  private waiting: number[] = [];
  private lastOf = new Map<number, string>();
  private race: { pod: PodState; player: number; colorId: PodColorId; ms: number; timed: boolean }[] = [];
  private players: { name: string; colour: PodColorId }[] = [];
  private hotPotatoPodId: string | null = null;
  private tugFrontier = 0;
  private asked = new Set<string>();
  private askedCount = 0;
  private quizColour = new Map<string, PodColorId>();

  constructor(manager: PodManager) {
    this.manager = manager;
  }

  getState(): LiveSessionState {
    return { ...this.state };
  }

  subscribe(listener: (state: LiveSessionState) => void): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  async start(drill: DrillConfig, options: StartDrillOptions = {}): Promise<void> {
    await this.stop(false);

    this.manager.holdNumbers(true);
    const pods = this.manager.getPods();
    if (pods.length < drill.minPods) {
      this.manager.holdNumbers(false);
      throw new Error(
        `"${drill.name}" needs at least ${drill.minPods} connected pod${drill.minPods > 1 ? 's' : ''} (currently ${pods.length}).`
      );
    }

    this.players = options.players ?? [];
    this.waiting = []; this.race = []; this.lastOf.clear();
    // In a bleep test the hit says which end he is starting from, so it always begins that way.
    const startMode = drill.mode === 'bleep' ? 'on_hit' : options.startMode ?? 'now';
    this.ends = []; this.line = []; this.pace = null; this.runsDone = this.beep = this.lastRunAt = this.lastMade = this.lastMadeAt = 0; this.learnt = []; this.spare = [];
    this.activeAthlete = options.athlete ?? { id: 'athlete-default', name: 'Me' };
    this.sessionStartedAt = Date.now();
    this.roundElapsedOffsetMs = 0;
    this.lastLitPodId = null;
    this.homeBaseExpectHome = true;
    this.timedSumMs = 0;
    this.timedCount = 0;
    this.routeAt = 0;
    this.asked.clear();
    this.quizColour.clear();
    this.askedCount = 0;
    this.memorySequence = [];
    this.memoryInputIdx = 0;
    this.memoryMaxCompleted = 0;
    this.memoryLocked = false;
    this.allOutRemaining.clear();
    this.survivalWindowMs = Math.max(450, drill.lightTimeoutMs);
    this.survivalLives = 3;

    const out = Math.max(1, Math.min(drill.use ?? 99, pods.length)), known = out > 1 && this.laidOut.length === out && this.laidOut.every((id) => pods.some((p) => p.id === id));
    this.state = {
      ...this.emptyState(),
      phase: startMode === 'on_hit' ? 'armed' : 'countdown',
      drill,
      countdownValue: 3,
      currentRound: 1,
      totalRounds: Math.max(1, drill.rounds),
      remainingMs: drill.endCondition === 'time' ? drill.durationSec * 1000 : null,
      cuePrompt: startMode === 'on_hit' ? 'TAP ANY POD TO START' : 'GET READY',
      cuePromptColor: startMode === 'on_hit' ? 'white' : null,
      survivalLives: this.survivalLives,
      survivalWindowMs: this.survivalWindowMs,
      roster: pods.map(({ id, slot, name }) => ({ id, slot, name })),
      bleep: drill.mode === 'bleep' ? { level: 1, shuttle: 1, of: 1, gapMs: 0, late: 0, runs: 1, rest: false, left: 0, pacer: null, marks: [], order: [], step: known ? 'home' : 'first' } : null,
      relay: options.relay && this.players.length > 1 ? { turn: 0, handover: false, players: this.players.map((p) => ({ ...p, misses: 0, out: 0, missed: 0, best: 0 })) } : null,
      sides: options.sides ?? [drill.targetColors[0] ?? 'cyan', drill.player2Color].map((colour, i) => ({ name: `Player ${i + 1}`, colour, seats: [i] })),
    };
    this.present = new Map(pods.map((p) => [p.id, p.slot]));
    this.unsubPods = this.manager.onPodsChanged((now) => this.watchPods(now));
    this.emit();

    await this.manager.turnOffAll();
    if (this.state.drill !== drill) return;
    this.unsubTap = this.manager.onTap((ev) => this.handleTap(ev));

    if (startMode === 'on_hit') {
      audioCues.arm(drill.soundEnabled);
      if (drill.mode === 'bleep') {
        if (known) { this.line = [...this.laidOut]; return this.goHome(); }
        return this.layOut();
      }
      for (const pod of pods) {
        void this.manager.setColor(pod.id, POD_COLORS.white.rgb, 'white', true);
      }
      return;
    }

    this.runCountdown(3, () => this.beginRound());
  }

  async stop(saveIfHasData = false): Promise<void> {
    const hadDrill = this.state.drill;
    const hadHits = this.state.hits.length > 0;
    const wasActive =
      this.state.phase === 'armed' ||
      this.state.phase === 'running' ||
      this.state.phase === 'resting' ||
      this.state.phase === 'countdown';

    this.clearAllTimers();
    this.activeCues.clear();
    this.unlisten();

    await this.manager.turnOffAll().catch(() => {});

    if (saveIfHasData && wasActive && hadDrill && hadHits && (hadDrill.mode !== 'bleep' || this.lastMade)) {
      this.finalizeSession();
      return;
    }

    this.manager.holdNumbers(false);
    this.state = { ...this.emptyState(), dropNote: this.state.dropNote?.ended ? this.state.dropNote : null };
    this.emit();
  }

  private unlisten(): void {
    this.unsubTap?.();
    this.unsubPods?.();
    this.unsubTap = this.unsubPods = null;
  }

  // ---------------- Pods dropping out ----------------

  private watchPods(now: PodState[]): void {
    const here = new Set(now.filter((p) => p.connected).map((p) => p.id));
    const gone = [...this.present].filter(([id]) => !here.has(id));
    for (const p of now) if (here.has(p.id)) this.present.set(p.id, p.slot);
    for (const [id] of gone) this.present.delete(id);
    for (const [id, slot] of gone) this.podDropped(id, slot);
  }

  /** A pod has gone. Say so, then hand its job to a pod that is still here. */
  private podDropped(id: string, slot: number): void {
    const drill = this.state.drill;
    if (!drill || !['armed', 'countdown', 'running', 'resting'].includes(this.state.phase)) return;
    const left = this.present.size;
    const first = drill.mode === 'versus_2p' && drill.win === 'first', ended = left < Math.max(FEWEST[drill.mode] ?? 1, first ? this.state.sides.length : 0);
    this.state.dropped = [...this.state.dropped, slot];
    this.state.dropNote = { at: Date.now(), ended, text: `Pod ${slot} has dropped${ended ? '. Not enough pods to carry on' : ''}` };
    if (ended) {
      void this.stop(drill.mode === 'quiz_buzzer' || drill.mode === 'bleep');
      return;
    }

    const cue = this.activeCues.get(id);
    if (cue?.timeoutId) {
      clearTimeout(cue.timeoutId);
      this.timers.delete(cue.timeoutId);
    }
    this.activeCues.delete(id);
    // An end with no pod becomes a wall, and he carries on. With neither, it stops there and keeps what he did.
    if (drill.mode === 'bleep' && this.ends.includes(id) && !this.ends.some((e) => e && this.present.has(e))) {
      this.state.dropNote = { at: Date.now(), ended: true, text: `Pod ${slot} has dropped. Not enough pods to carry on` };
      void this.stop(this.lastMade > 0);
      return;
    }
    if (drill.mode === 'bleep' && this.state.phase === 'armed') {
      const home = this.line[0];
      this.line = this.line.filter((x) => x !== id);
      if (home === id) return this.layOut();
      if (this.line.length > 1 && this.line.length >= this.using) return this.goHome();
    }
    if (this.state.phase !== 'running') return this.emit();

    switch (drill.mode) {
      case 'speed_reflex':
        if (cue) this.scheduleNext(() => this.spawnSpeedReflexCues());
        break;
      case 'route':
        if (cue) this.scheduleNext(() => this.spawnRouteCue());
        break;
      case 'bleep':
        if (this.ends.includes(id)) this.lightEnd();
        break;
      case 'go_no_go':
        if (cue) this.scheduleNext(() => this.spawnGoNoGoCue());
        break;
      case 'home_base':
        if (cue) this.scheduleNext(() => this.spawnHomeBaseCue());
        break;
      case 'survival':
        if (cue) this.scheduleNext(() => this.spawnSurvivalCue());
        break;
      case 'hot_potato':
        if (cue) this.passHotPotato();
        break;
      case 'versus_2p':
        if (first) { if (cue && !this.race.length) this.spawnRace(); }
        else if (cue?.player) { const n = cue.player; this.scheduleNext(() => this.spawnSide(n)); }
        break;
      case 'color_hunt':
        if (cue?.role === 'target') {
          this.clearActiveCuesOnly();
          void this.manager.turnOffAll();
          this.scheduleNext(() => this.spawnColorHuntWave());
        }
        break;
      case 'quiz_pods':
        // Its answer went with it, so ask something else. The number asked stays the same.
        if (this.state.question && !this.state.question.done && this.state.question.options.some((o) => o.podId === id)) { this.askedCount--; return this.askQuestion(); }
        break;
      case 'all_out':
        this.allOutRemaining.delete(id);
        if (this.allOutRemaining.size === 0) return this.completeRound();
        break;
      case 'tug_of_war': {
        // Won already, and only waiting for the lights to finish.
        if (this.tugFrontier <= 0 || this.tugFrontier >= this.state.tugTotal) break;
        const wasP1 = this.manager.getPods().filter((p) => p.connected && p.slot < slot).length < this.tugFrontier;
        // Losing a pod never wins or loses the game for anyone.
        this.tugFrontier = Math.max(1, Math.min(left - 1, this.tugFrontier - (wasP1 ? 1 : 0)));
        return this.renderTugOfWarBoard();
      }
      case 'memory_sequence':
        if (!this.memorySequence.includes(id)) break;
        if (this.state.relay?.handover) { this.memorySequence = this.memorySequence.map((p) => (p === id ? pickRandom([...this.present.keys()]) : p)); break; }
        for (const t of this.timers) clearTimeout(t);
        this.timers.clear();
        this.memorySequence = this.memorySequence.map((p) => (p === id ? pickRandom([...this.present.keys()]) : p));
        return this.playMemorySequence();
    }
    this.emit();
  }

  dismissFinished(): void {
    if (this.state.phase === 'finished') {
      this.manager.holdNumbers(false);
      this.state = this.emptyState();
      this.emit();
    }
  }

  private runCountdown(seconds: number, onDone: () => void): void {
    const drill = this.state.drill;
    if (!drill) return;

    let left = seconds;
    this.state.countdownValue = left;
    this.state.cuePrompt = `STARTING IN ${left}`;
    audioCues.countdownTick(drill.soundEnabled);
    this.emit();

    const step = () => {
      left--;
      if (left <= 0) {
        audioCues.goSignal(drill.soundEnabled);
        onDone();
        return;
      }
      this.state.countdownValue = left;
      this.state.cuePrompt = `STARTING IN ${left}`;
      audioCues.countdownTick(drill.soundEnabled);
      this.emit();
      this.schedule(step, 850);
    };

    this.schedule(step, 850);
  }

  resetBuzzerRound(awardPoint = false): void {
    const drill = this.state.drill;
    if (!drill || drill.mode !== 'quiz_buzzer' || this.state.phase !== 'running') return;
    if (awardPoint && this.state.buzzerWinner) {
      const id = this.state.buzzerWinner.podId;
      this.state.buzzerScores = {
        ...this.state.buzzerScores,
        [id]: (this.state.buzzerScores[id] ?? 0) + 1,
      };
    }
    this.spawnQuizBuzzerRound();
  }

  private beginRound(): void {
    const drill = this.state.drill;
    if (!drill) return;

    this.roundStartedPerfMs = performance.now();
    this.state.phase = 'running';
    this.state.cuePrompt = 'GO';
    this.state.cuePromptColor = null;
    this.emit();

    if (this.tickInterval) clearInterval(this.tickInterval);
    this.tickInterval = setInterval(() => this.onTick(), 50);

    switch (drill.mode) {
      case 'speed_reflex':
        this.spawnSpeedReflexCues();
        break;
      case 'route':
        this.spawnRouteCue();
        break;
      case 'bleep':
        this.beginBleep();
        break;
      case 'go_no_go':
        this.spawnGoNoGoCue();
        break;
      case 'color_hunt':
        this.spawnColorHuntWave();
        break;
      case 'home_base':
        this.homeBaseExpectHome = true;
        this.spawnHomeBaseCue();
        break;
      case 'memory_sequence':
        if (this.state.relay) { this.memorySequence = []; this.relayTurn(true); break; }
        this.memorySequence = [];
        this.advanceMemorySequence();
        break;
      case 'versus_2p':
        if (drill.win === 'first') this.spawnRace(); else this.state.sides.forEach((_, i) => this.spawnSide(i + 1));
        break;
      case 'survival':
        this.spawnSurvivalCue();
        break;
      case 'all_out':
        this.spawnAllOutBoard();
        break;
      case 'quiz_buzzer':
        this.spawnQuizBuzzerRound();
        break;
      case 'quiz_pods':
        this.askQuestion();
        break;
      case 'hot_potato':
        this.startHotPotatoFuse();
        break;
      case 'tug_of_war':
        this.startTugOfWar();
        break;
    }
  }

  private onTick(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const roundElapsed = performance.now() - this.roundStartedPerfMs;
    this.state.elapsedMs = this.roundElapsedOffsetMs + roundElapsed;
    if (drill.mode === 'bleep' && this.beep) {
      const b = this.state.bleep!, left = Math.max(0, this.beepDue - performance.now()), gone = (this.beep - 1) * b.runs + (1 - left / b.gapMs) * b.runs, leg = gone % 2;
      this.state.remainingMs = left;
      this.state.bleep = { ...b, pacer: leg <= 1 ? leg : 2 - leg };
    }

    if (
      drill.endCondition === 'time' &&
      drill.mode !== 'memory_sequence' &&
      drill.mode !== 'survival' &&
      drill.mode !== 'all_out' &&
      drill.mode !== 'quiz_buzzer' &&
      drill.mode !== 'quiz_pods' &&
      drill.mode !== 'hot_potato' &&
      drill.mode !== 'tug_of_war'
    ) {
      const rem = Math.max(0, drill.durationSec * 1000 - roundElapsed);
      this.state.remainingMs = rem;
      if (rem <= 0) {
        this.completeRound();
        return;
      }
    }
    this.emit();
  }

  private completeRound(): void {
    const drill = this.state.drill;
    if (!drill) return;

    this.clearAllTimers();
    this.activeCues.clear();
    void this.manager.turnOffAll();
    this.roundElapsedOffsetMs = this.state.elapsedMs;

    if (this.state.currentRound >= this.state.totalRounds) {
      audioCues.finish(drill.soundEnabled);
      this.finalizeSession();
      return;
    }

    audioCues.roundEnd(drill.soundEnabled);
    this.state.phase = 'resting';
    this.state.restRemainingSec = Math.max(3, drill.restSec);
    this.state.cuePrompt = `REST — ROUND ${this.state.currentRound + 1} NEXT`;
    this.state.cuePromptColor = null;
    this.emit();

    const restTick = () => {
      this.state.restRemainingSec--;
      if (this.state.restRemainingSec <= 0) {
        this.state.currentRound++;
        this.state.phase = 'countdown';
        this.runCountdown(3, () => this.beginRound());
        return;
      }
      if (this.state.restRemainingSec <= 3) {
        audioCues.countdownTick(drill.soundEnabled);
      }
      this.emit();
      this.schedule(restTick, 1000);
    };

    this.schedule(restTick, 1000);
  }

  private finalizeSession(): void {
    const drill = this.state.drill;
    if (!drill) return;

    this.clearAllTimers();
    this.activeCues.clear();
    this.unlisten();
    void this.manager.turnOffAll();

    const stats = computeSessionStats(this.state.hits, this.memoryMaxCompleted);
    const session: SessionRecord = {
      id: `sess-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      drillId: drill.id,
      drillName: drill.name,
      mode: drill.mode,
      athleteId: this.activeAthlete.id,
      athleteName: this.activeAthlete.name,
      startedAt: this.sessionStartedAt,
      finishedAt: Date.now(),
      podCount: this.state.roster.length,
      dropped: this.state.dropped.length || undefined,
      work: drill.work,
      knockout: this.state.relay ? true : undefined,
      ...this.bleepResult(),
      transportKind: this.manager.getTransportKind(),
      hits: [...this.state.hits],
      stats,
    };

    this.state.phase = 'finished';
    this.state.cuePrompt = 'SESSION COMPLETE';
    this.state.cuePromptColor = null;
    this.state.finishedSession = session;
    this.emit();
  }

  // ---------------- Mode spawners ----------------

  private pickAvailablePod(avoidLast = true): PodState | null {
    const pods = this.manager.getPods().filter((p) => p.connected && !this.activeCues.has(p.id));
    if (pods.length === 0) return null;
    if (avoidLast && pods.length > 1 && this.lastLitPodId) {
      const filtered = pods.filter((p) => p.id !== this.lastLitPodId);
      if (filtered.length > 0) return pickRandom(filtered);
    }
    return pickRandom(pods);
  }

  private lightPod(
    pod: PodState,
    colorId: PodColorId,
    role: ActiveCue['role'],
    autoOffOnTap: boolean,
    timeoutMs?: number,
    onTimeout?: () => void
  ): void {
    const existing = this.activeCues.get(pod.id);
    if (existing?.timeoutId) clearTimeout(existing.timeoutId);

    const cue: ActiveCue = {
      podId: pod.id,
      colorId,
      role,
      litAtMs: performance.now(),
    };

    if (timeoutMs && timeoutMs > 0 && onTimeout) {
      cue.timeoutId = this.schedule(() => {
        if (this.activeCues.get(pod.id) !== cue) return;
        this.activeCues.delete(pod.id);
        void this.manager.turnOff(pod.id);
        onTimeout();
      }, timeoutMs);
    }

    this.activeCues.set(pod.id, cue);
    this.lastLitPodId = pod.id;
    void this.manager.setColor(pod.id, POD_COLORS[colorId].rgb, colorId, autoOffOnTap);
  }

  private spawnSpeedReflexCues(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const desired = Math.min(
      Math.max(1, drill.simultaneousLights),
      this.manager.getPods().length
    );

    while (this.activeCues.size < desired) {
      const pod = this.pickAvailablePod(true);
      if (!pod) break;
      const colorId: PodColorId = pickRandom(
        drill.targetColors.length ? drill.targetColors : (['cyan'] as PodColorId[])
      );
      const useTimeout = drill.transition === 'hit_or_timeout' || drill.transition === 'fixed_tempo';
      const autoOff = drill.transition !== 'fixed_tempo';

      this.lightPod(
        pod,
        colorId,
        'target',
        autoOff,
        useTimeout ? drill.lightTimeoutMs : undefined,
        () => {
          this.recordOutcome(pod, colorId, 'miss', null, false);
          this.scheduleNext(() => this.spawnSpeedReflexCues());
        }
      );
    }

    this.state.cuePrompt = desired > 1 ? `TAP ${desired} ACTIVE PODS` : 'TAP THE LIT POD';
    this.emit();
  }

  // ---------------- Bleep test ----------------

  /** How many pods are out: what he said, or as many as there are. */
  private get using(): number { return Math.max(1, Math.min(this.state.drill?.use ?? 99, this.present.size)); }

  /** His start first, then each pod further out. The last is where he turns. Then home again, and a tap to begin. */
  private pickEnd(id: string): void {
    const drill = this.state.drill!, step = this.state.bleep!.step;
    if (step === 'home') { if (id === this.line[0]) this.begin(); return; }
    if (this.line.includes(id)) return;
    this.line.push(id);
    if (this.using === 1) return this.begin();
    audioCues.arm(drill.soundEnabled);
    void this.manager.setColor(id, POD_COLORS.green.rgb, 'green', false);
    const left = this.using - this.line.length;
    if (left <= 0) return this.goHome();
    this.state.bleep = { ...this.state.bleep!, step: 'next', left };
    this.emit();
  }

  /** The line is known. Only his own pod is lit, and it waits for him. */
  private goHome(): void {
    this.laidOut = [...this.line];
    for (const p of this.manager.getPods()) if (p.id === this.line[0]) void this.manager.setColor(p.id, POD_COLORS.green.rgb, 'green', true); else void this.manager.turnOff(p.id);
    this.state.bleep = { ...this.state.bleep!, step: 'home', left: 0, order: this.line.map((id) => this.present.get(id) ?? 0) };
    this.emit();
  }

  /** The pods have moved, so ask for them again. */
  layOut(): void {
    if (this.state.phase !== 'armed' || !this.state.bleep) return;
    this.line = []; this.laidOut = [];
    for (const p of this.manager.getPods()) void this.manager.setColor(p.id, POD_COLORS.white.rgb, 'white', true);
    this.state.bleep = { ...this.state.bleep, step: 'first', left: this.using, order: [] };
    this.emit();
  }

  private begin(): void {
    const n = this.line.length;
    this.ends = [this.line[0], this.state.drill!.both && n > 1 ? this.line[n - 1] : null];
    void this.manager.turnOffAll();
    this.sessionStartedAt = Date.now();
    this.state.phase = 'countdown';
    this.state.bleep = { ...this.state.bleep!, marks: this.line.slice(1, -1).map((_, i) => (i + 1) / (n - 1)) };
    this.runCountdown(3, () => this.beginRound());
  }

  /**
   * All green means go. Going out, each pod turns blue as he should be passing it, so at the turn they are all blue. Coming
   * home, each goes dark as he should be passing it. So dark is rest, and a pod that changes before he gets there says he is behind.
   */
  private pacers(beep: number, from: number, runMs: number): void {
    if (this.ends[1]) return;
    const p = this.pace!, gaps = this.line.length - 1, home = this.line[0];
    const at = (ms: number, fn: () => void) => { const wait = from + ms - performance.now(); if (wait <= 5) fn(); else this.schedule(() => { if (this.state.phase === 'running') fn(); }, wait); };
    const show = (id: string, c: PodColorId | null) => { if (!this.present.has(id)) return; if (c) void this.manager.setColor(id, POD_COLORS[c].rgb, c, false); else void this.manager.turnOff(id); };
    for (let r = 0; r < p.runs; r++) {
      const start = r * runMs, step = runMs / Math.max(1, gaps);
      if (((beep - 1) * p.runs + r) % 2 === 0) {
        // His own pod joins in, unless it is already lit and waiting for him because he is behind.
        at(start, () => { for (const id of this.line) if (id !== home || !this.activeCues.has(id)) show(id, 'green'); });
        for (let k = 1; k <= gaps; k++) at(start + k * step, () => show(this.line[k], 'blue'));
      } else {
        if (gaps > 0) at(start + step / 2, () => show(this.line[gaps], null));
        for (let k = gaps - 1; k > 0; k--) at(start + (gaps - k) * step, () => show(this.line[k], null));
      }
    }
  }

  private beginBleep(): void {
    const drill = this.state.drill!, now = performance.now();
    this.lastRunAt = now;
    if (drill.room) { this.pace = paceFor(drill.room, !this.ends[1]); this.state.bleep = { ...this.state.bleep!, runs: this.pace.runs }; return this.nextBeep(now); }
    this.state.bleep = { ...this.state.bleep!, step: 'learn' };
    this.lightEnd();
  }

  private endPod(run: number): PodState | undefined {
    const id = this.ends[run % 2];
    return id && this.present.has(id) ? this.manager.getPods().find((p) => p.id === id && p.connected) : undefined;
  }

  /** Runs that should be finished by the nth beep, counting only those that end at a pod. */
  private owed(beep: number): number {
    for (let run = beep * this.pace!.runs; run > 0; run--) if (this.endPod(run)) return run;
    return 0;
  }

  /** Light the end he is running to. Once he is done for this beep the pods stay dark, so he waits for it. */
  private lightEnd(): void {
    const drill = this.state.drill, b = this.state.bleep;
    if (!drill || !b || this.state.phase !== 'running') return;
    let run = this.runsDone + 1;
    while (run < this.runsDone + 3 && !this.endPod(run)) run++;
    const pod = this.endPod(run);
    this.state.bleep = { ...b, rest: !!this.pace && this.beep > 0 && run > this.owed(this.beep) && this.owed(this.beep) > 0 };
    if (!pod || this.activeCues.has(pod.id) || (this.pace && run > this.owed(this.beep))) return this.emit();
    // One pod and a wall: it can't be hit again until he could have been there and back, or the wobble from the last hit would count.
    // In a long room the beep finds him at the far end, so there it only has to outlast the wobble, not the run.
    const long = this.pace?.runs === 1, soonest = run - this.runsDone < 2 ? 0 : this.pace ? ((long ? 0.4 : 0.7) * gapMs(this.pace, b.level)) / this.pace.runs : 900;
    // If he was early he is standing at the pod with a hand on it, so count from the beep he leaves on.
    const left = this.pace && !long && this.runsDone >= this.owed(this.beep - 1) ? Math.max(this.lastRunAt, this.dueAt(this.beep - 1)) : this.lastRunAt;
    const wait = left + soonest - performance.now();
    if (soonest && wait > 0) { this.schedule(() => this.lightEnd(), wait + 5); return this.emit(); }
    this.lightPod(pod, b.late ? 'amber' : 'green', 'target', true);
    this.emit();
  }

  private reachEnd(pod: PodState, heardAt: number): void {
    const cue = this.activeCues.get(pod.id), drill = this.state.drill!;
    if (!cue) return;
    this.activeCues.delete(pod.id);
    void this.manager.turnOff(pod.id);
    const now = Math.min(heardAt, performance.now()), took = Math.max(1, Math.round(now - this.lastRunAt));
    let run = this.runsDone + 1;
    while (this.ends[run % 2] !== pod.id) run++;
    this.runsDone = run; this.lastRunAt = now;
    audioCues.hit(drill.soundEnabled, 1);
    this.recordOutcome(pod, cue.colorId, 'hit', took, false);
    if (!this.pace) return this.learn(run, now);
    // Behind, and now caught up: write down how late he was for the beeps he owed.
    this.spare = this.spare.map(([n, ms]) => (ms == null && run >= this.owed(n) ? [n, Math.min(-1, Math.round(this.dueAt(n) - now))] : [n, ms]));
    for (const n of [this.beep - 1, this.beep]) if (n > 0 && run >= this.owed(n) && this.owed(n) > this.owed(n - 1) && !this.spare.some(([m]) => m === n)) this.spare.push([n, Math.round(this.dueAt(n) - now)]);
    this.lightEnd();
  }

  private dueAt(beep: number): number {
    let t = this.bleepFrom;
    for (let n = 1; n <= beep; n++) t += gapMs(this.pace!, at(this.pace!, n).level);
    return t;
  }

  /** Just run: a few easy runs tell it his pace. The first is left out, because that one starts from standing. */
  private learn(run: number, now: number): void {
    this.learnt.push([run, now]);
    const [r0, t0] = this.learnt[0];
    if (run - r0 < 4) return this.lightEnd();
    this.pace = paceFrom((now - t0) / (run - r0), !this.ends[1]);
    // Start counting again from this end.
    if (run % 2) this.ends.reverse();
    this.runsDone = 0;
    this.state.bleep = { ...this.state.bleep!, runs: this.pace.runs };
    this.state.hits = []; this.state.hitCount = 0;
    this.state.cuePrompt = 'BEEPS NEXT';
    this.emit();
    this.schedule(() => { this.lastRunAt = performance.now(); this.nextBeep(performance.now()); }, 2500);
  }

  /** The beep: time is up for the last one, and the next begins. Timed from the start, so it never drifts. */
  private nextBeep(due: number): void {
    const drill = this.state.drill, p = this.pace;
    if (!drill || !p || this.state.phase !== 'running') return;
    if (!this.beep) this.bleepFrom = due;
    const last = this.beep, was = this.state.bleep!.level;
    if (last >= total(p)) { this.judge(last); if (this.state.phase === 'running') { audioCues.bleep(drill.soundEnabled, 'over'); this.finalizeSession(); } return; }
    this.beep++;
    const now = at(p, this.beep), gap = gapMs(p, now.level);
    this.beepDue = due + gap;
    this.state.currentRound = now.level;
    this.state.bleep = { ...this.state.bleep!, ...now, gapMs: gap, step: 'go' };
    this.state.remainingMs = gap;
    audioCues.bleep(drill.soundEnabled, last && now.level > was ? 'level' : 'beep');
    this.pacers(this.beep, due, gap / p.runs);
    this.lightEnd();
    if (last) this.schedule(() => this.judge(last), 300);
    this.schedule(() => this.nextBeep(this.beepDue), Math.max(0, this.beepDue - performance.now()));
  }

  /** A moment's grace, for the hand to land and the message to reach the phone. Late twice in a row and it is over. */
  private judge(beep: number): void {
    if (this.state.phase !== 'running' || this.owed(beep) <= this.owed(beep - 1)) return;
    const drill = this.state.drill!, b = this.state.bleep!;
    if (this.runsDone >= this.owed(beep)) {
      this.lastMade = beep; this.lastMadeAt = this.dueAt(beep) - this.bleepFrom;
      if (b.late) { this.state.bleep = { ...b, late: 0 }; this.recolour('green'); this.emit(); }
      return;
    }
    if (!this.spare.some(([n]) => n === beep)) this.spare.push([beep, null]);
    this.state.bleep = { ...b, late: b.late + 1 };
    if (b.late + 1 >= 2) { audioCues.bleep(drill.soundEnabled, 'over'); this.finalizeSession(); return; }
    audioCues.error(drill.soundEnabled);
    this.recolour('amber');
    this.emit();
  }

  private recolour(c: PodColorId): void {
    for (const [id, cue] of this.activeCues) { cue.colorId = c; void this.manager.setColor(id, POD_COLORS[c].rgb, c, true); }
  }

  private bleepResult(): { bleep?: BleepResult; covered?: SessionRecord['covered'] } {
    const d = this.state.drill, p = this.pace;
    if (d?.mode !== 'bleep') return {};
    const pace = p ?? paceFor(d.room || 20, !this.ends[1]), made = this.lastMade, { level, shuttle } = at(pace, Math.max(1, made)), metres = made * pace.runs * (d.room ?? 0);
    return {
      bleep: { room: d.room ?? 0, wall: !this.ends[1], level, shuttle, made, ms: Math.round(this.lastMadeAt), pace, spare: this.spare.filter(([n]) => n <= made + 2) },
      covered: metres ? { metres, perSecond: metres / (this.lastMadeAt / 1000) } : undefined,
    };
  }

  /** Lights pods in a fixed order, round and round, until the target number of hits. */
  private spawnRouteCue(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;
    const pods = this.manager.getPods().filter((p) => p.connected);
    const own = (drill.route ?? []).filter((n) => this.state.roster.some((r) => r.slot === n));
    const order = own.length > 1 ? own : this.state.roster.map((r) => r.slot);
    let pod: PodState | undefined;
    for (let i = 0; i < order.length && !pod; i++) {
      pod = pods.find((p) => p.slot === order[this.routeAt % order.length]);
      if (!pod) this.routeAt++;
    }
    pod ??= pods[0];
    if (!pod) return;
    this.lightPod(pod, drill.targetColors[0] ?? 'green', 'target', true);
    this.emit();
  }

  private spawnGoNoGoCue(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pod = this.pickAvailablePod(true);
    if (!pod) return;

    const isDistractor = Math.random() < drill.distractorChance;
    const colorId: PodColorId = isDistractor
      ? drill.distractorColor
      : pickRandom(drill.targetColors.length ? drill.targetColors : (['green'] as PodColorId[]));

    this.state.cuePrompt = isDistractor
      ? `HOLD! IGNORE ${POD_COLORS[colorId].name.toUpperCase()}`
      : `TAP ${POD_COLORS[colorId].name.toUpperCase()}`;
    this.state.cuePromptColor = colorId;
    this.emit();

    this.lightPod(
      pod,
      colorId,
      isDistractor ? 'distractor' : 'target',
      true,
      drill.lightTimeoutMs,
      () => {
        if (!isDistractor) {
          this.recordOutcome(pod, colorId, 'miss', null, false);
        }
        this.scheduleNext(() => this.spawnGoNoGoCue());
      }
    );
  }

  private spawnColorHuntWave(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    if (pods.length === 0) return;

    this.clearActiveCuesOnly();
    const palette: PodColorId[] =
      drill.targetColors.length >= 2
        ? [...drill.targetColors]
        : ['cyan', 'green', 'red', 'amber', 'magenta', 'violet'];

    // Shuffle palette and assign distinct colours
    const shuffled = [...palette].sort(() => Math.random() - 0.5);
    const chosenPods = pods.slice(0, Math.min(pods.length, shuffled.length));
    const targetIdx = Math.floor(Math.random() * chosenPods.length);
    const targetColor = shuffled[targetIdx];

    this.state.cuePrompt = `FIND ${POD_COLORS[targetColor].name.toUpperCase()}`;
    this.state.cuePromptColor = targetColor;
    audioCues.speak(POD_COLORS[targetColor].name, drill.voiceEnabled);
    this.emit();

    chosenPods.forEach((pod, idx) => {
      const c = shuffled[idx];
      const isTarget = c === targetColor;
      this.lightPod(
        pod,
        c,
        isTarget ? 'target' : 'distractor',
        isTarget,
        isTarget && drill.transition !== 'hit' ? drill.lightTimeoutMs : undefined,
        isTarget
          ? () => {
              this.clearActiveCuesOnly();
              void this.manager.turnOffAll();
              this.recordOutcome(pod, c, 'miss', null, false);
              this.scheduleNext(() => this.spawnColorHuntWave());
            }
          : undefined
      );
    });
  }

  private spawnHomeBaseCue(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    if (pods.length < 2) return;

    const homePod = pods[0];
    const outerPods = pods.slice(1);
    const pod = this.homeBaseExpectHome ? homePod : pickRandom(outerPods);
    const homeColor = drill.targetColors[0] ?? 'cyan';
    const outerColor = drill.targetColors[1] ?? 'amber';
    const colorId = this.homeBaseExpectHome ? homeColor : outerColor;

    this.state.cuePrompt = this.homeBaseExpectHome
      ? `HOME BASE (${homePod.name.toUpperCase()})`
      : `STRIKE OUTER POD`;
    this.state.cuePromptColor = colorId;
    this.emit();

    this.lightPod(pod, colorId, 'target', true);
  }

  private advanceMemorySequence(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    if (pods.length === 0) return;

    this.memorySequence.push(pickRandom(pods).id);
    this.playMemorySequence();
  }

  // ---- Copycat passed round a group ----

  /** One pattern for everyone, and it only ever grows. After a miss the next player gets the same one. */
  private relayTurn(grow: boolean): void {
    const r = this.state.relay;
    if (!r || this.state.phase !== 'running') return;
    this.relayReady = false;
    this.relayDone = 0;
    this.state.relay = { ...r, handover: false };
    if (grow) this.advanceMemorySequence(); else this.playMemorySequence();
  }

  /** The pattern was copied, or missed. Carries on, or hands over to whoever is next. */
  private relayPattern(right: boolean): void {
    const r = this.state.relay!, drill = this.state.drill!, long = this.memorySequence.length, others = r.players.filter((p, i) => i !== r.turn && !p.out).length;
    const order = Math.max(...r.players.map((p) => p.out));
    const players = r.players.map((p, i) => {
      if (i !== r.turn) return p;
      if (right) return { ...p, best: long };
      const misses = p.misses + 1;
      // The last one in misses the very pattern that put the other out, so neither beat the other.
      return { ...p, misses, missed: long, out: misses < (drill.misses ?? 1) ? 0 : others ? order + 1 : order };
    });
    this.memoryLocked = true;
    this.state.relay = { ...r, players };
    // Last one in: copying the pattern the others missed wins it.
    const over = right ? !others : players.every((p) => p.out);
    if (over) {
      this.emit();
      this.schedule(() => this.completeRound(), 700);
      return;
    }
    if (right && ++this.relayDone < Math.max(1, drill.patterns ?? 3)) {
      this.emit();
      this.schedule(() => this.advanceMemorySequence(), 480);
      return;
    }
    const n = players.length, turn = Array.from({ length: n }, (_, k) => (r.turn + 1 + k) % n).find((i) => !players[i].out)!;
    this.relayReady = false;
    this.relayGrow = right;
    this.state.relay = { turn, handover: true, players };
    this.state.watchingSequence = false;
    this.state.cuePrompt = 'NEXT PLAYER';
    this.emit();
    // A moment to step away first, so the last player's hands don't start it.
    this.schedule(() => {
      const next = players[turn];
      for (const p of this.manager.getPods().filter((x) => x.connected)) void this.manager.setColor(p.id, POD_COLORS[next.colour].rgb, next.colour, true);
      this.relayReady = true;
    }, 1200);
  }

  private playMemorySequence(): void {
    const drill = this.state.drill;
    if (!drill) return;
    this.memoryInputIdx = 0;
    this.memoryLocked = true;

    this.state.sequenceLength = this.memorySequence.length;
    this.state.sequenceProgress = 0;
    this.state.watchingSequence = true;
    this.state.cuePrompt = `WATCH PATTERN (${this.memorySequence.length})`;
    const mine = this.state.relay?.players[this.state.relay.turn].colour, colorId = mine ?? drill.targetColors[0] ?? 'violet';
    this.state.cuePromptColor = colorId;
    this.emit();

    void this.manager.turnOffAll();
    // Long patterns play a little faster, so nobody waits half a minute.
    const pace = Math.max(0.55, 1 - Math.max(0, this.memorySequence.length - 5) * 0.04), flashMs = Math.round(460 * pace), gapMs = Math.round(240 * pace);

    this.memorySequence.forEach((podId, idx) => {
      this.schedule(() => {
        if (this.state.phase !== 'running') return;
        audioCues.countdownTick(drill.soundEnabled);
        void this.manager.setColor(podId, POD_COLORS[colorId].rgb, colorId, false);
        this.schedule(() => {
          void this.manager.turnOff(podId);
        }, flashMs);
      }, 350 + idx * (flashMs + gapMs));
    });

    const totalWatchMs = 420 + this.memorySequence.length * (flashMs + gapMs);
    this.schedule(() => {
      if (this.state.phase !== 'running') return;
      this.memoryLocked = false;
      this.state.watchingSequence = false;
      this.state.cuePrompt = `REPEAT PATTERN (0 / ${this.memorySequence.length})`;
      this.emit();
    }, totalWatchMs);
  }

  /** Lights one side's colour on a pod they have not just hit. With as many sides as pods there may be nowhere new, so they wait for someone else to free one. */
  private spawnSide(player: number): void {
    const side = this.state.sides[player - 1];
    if (!side || this.state.phase !== 'running' || [...this.activeCues.values()].some((c) => c.player === player)) return;
    const free = this.manager.getPods().filter((p) => p.connected && !this.activeCues.has(p.id)), fresh = free.filter((p) => p.id !== this.lastOf.get(player));
    if (fresh.length) return this.lightSide(pickRandom(fresh), player);
    if (this.waiting.includes(player)) return;
    this.waiting.push(player);
    // Nobody freed one in time, so any pod will do.
    this.schedule(() => {
      if (!this.waiting.includes(player) || this.state.phase !== 'running') return;
      const any = this.manager.getPods().filter((p) => p.connected && !this.activeCues.has(p.id));
      if (any.length) this.lightSide(pickRandom(any), player); else this.waiting = this.waiting.filter((w) => w !== player);
    }, 1200);
  }

  private lightSide(pod: PodState, player: number): void {
    this.waiting = this.waiting.filter((w) => w !== player);
    this.lightPod(pod, this.state.sides[player - 1].colour, 'side', true);
    this.activeCues.get(pod.id)!.player = player;
  }

  /** First to hit: every side lights at once. */
  private spawnRace(): void {
    if (this.state.phase !== 'running') return;
    this.clearActiveCuesOnly();
    void this.manager.turnOffAll();
    this.race = [];
    const pods = shuffle(this.manager.getPods().filter((p) => p.connected));
    this.state.sides.forEach((_, i) => pods[i] && this.lightSide(pods[i], i + 1));
    this.emit();
  }

  /** Messages can arrive out of order, so wait a moment, then go by each pod's own clock. */
  private settleRace(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running' || !this.race.length) return;
    const won = this.race.every((x) => x.timed) ? [...this.race].sort((a, b) => a.ms - b.ms)[0] : this.race[0];
    this.race = [];
    this.clearActiveCuesOnly();
    void this.manager.turnOffAll();
    void this.manager.setColor(won.pod.id, POD_COLORS[won.colorId].rgb, won.colorId, false);
    audioCues.hit(drill.soundEnabled, 1);
    this.recordOutcome(won.pod, won.colorId, 'hit', won.ms, won.timed, won.player);
    const points = this.state.hits.filter((h) => h.outcome === 'hit' && h.player === won.player).length;
    this.schedule(() => void this.manager.turnOff(won.pod.id), 450);
    this.schedule(() => (points >= drill.targetHits ? this.completeRound() : this.spawnRace()), points >= drill.targetHits ? 600 : randomBetween(900, 2400));
  }

  private spawnSurvivalCue(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pod = this.pickAvailablePod(true);
    if (!pod) return;

    const colorId: PodColorId = pickRandom(
      drill.targetColors.length ? drill.targetColors : (['green'] as PodColorId[])
    );
    this.state.survivalWindowMs = Math.round(this.survivalWindowMs);
    this.state.cuePrompt = `SURVIVE — ${this.state.survivalWindowMs} ms WINDOW`;
    this.state.cuePromptColor = colorId;
    this.emit();

    this.lightPod(pod, colorId, 'target', true, this.survivalWindowMs, () => {
      this.recordOutcome(pod, colorId, 'miss', null, false);
      this.survivalLives--;
      this.state.survivalLives = this.survivalLives;
      audioCues.error(drill.soundEnabled);
      if (this.survivalLives <= 0) {
        this.finalizeSession();
        return;
      }
      this.emit();
      this.scheduleNext(() => this.spawnSurvivalCue());
    });
  }

  private spawnAllOutBoard(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    this.allOutRemaining.clear();
    const colorId = drill.targetColors[0] ?? 'cyan';

    for (const pod of pods) {
      this.allOutRemaining.add(pod.id);
      this.lightPod(pod, colorId, 'target', true);
    }

    this.state.cuePrompt = `CLEAR ALL ${pods.length} PODS`;
    this.state.cuePromptColor = colorId;
    this.emit();
  }

  private spawnQuizBuzzerRound(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    const palette: PodColorId[] =
      drill.targetColors.length >= 2
        ? drill.targetColors
        : ['cyan', 'amber', 'green', 'magenta', 'violet', 'blue'];

    this.clearActiveCuesOnly();
    this.buzzerLocked = false;
    this.state.buzzerWinner = null;
    this.state.cuePrompt = 'BUZZERS ARMED — FIRST SMACK WINS';
    this.state.cuePromptColor = null;

    pods.forEach((pod, idx) => {
      const c = palette[idx % palette.length];
      this.lightPod(pod, c, 'target', false);
    });

    audioCues.arm(drill.soundEnabled);
    this.emit();
  }

  // Each pod keeps its colour for the whole game, so people learn where blue is. Only the answers move.
  private askQuestion(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;
    if (this.askedCount >= drill.targetHits) return this.completeRound();
    this.askedCount++;
    this.clearActiveCuesOnly();
    void this.manager.turnOffAll();
    const pods = this.manager.getPods().filter((p) => p.connected).slice(0, 4);
    const q = ask(drill.quiz ?? { kind: 'times' }, this.asked);
    this.asked.add(q.say);
    const answers = shuffle([q.right, ...q.wrong.slice(0, pods.length - 1)]), seat = shuffle(pods).slice(0, answers.length).sort((a, b) => a.slot - b.slot);
    for (const id of this.quizColour.keys()) if (!pods.some((p) => p.id === id)) this.quizColour.delete(id);
    for (const p of pods) if (!this.quizColour.has(p.id)) this.quizColour.set(p.id, drill.targetColors.find((c) => ![...this.quizColour.values()].includes(c)) ?? 'white');
    // When the answer is a colour, each pod lights in the colour it stands for.
    const paint = (p: PodState, i: number): PodColorId => (q.colours ? q.colours[[q.right, ...q.wrong].indexOf(answers[i])] : this.quizColour.get(p.id)!);
    this.state.question = { n: this.askedCount, text: q.text, say: q.say, silent: q.silent, done: false, options: seat.map((p, i) => ({ podId: p.id, slot: p.slot, colorId: paint(p, i), text: answers[i], right: answers[i] === q.right, out: false })) };
    seat.forEach((p, i) => this.lightPod(p, paint(p, i), 'target', false));
    this.emit();
  }

  private answer(pod: PodState, reactionMs: number, hardwareTimed: boolean): void {
    const drill = this.state.drill, q = this.state.question;
    if (!drill || !q || q.done) return;
    const o = q.options.find((x) => x.podId === pod.id);
    if (!o || o.out) return;
    this.activeCues.delete(pod.id);
    if (!o.right) {
      this.state.question = { ...q, options: q.options.map((x) => (x === o ? { ...x, out: true } : x)) };
      audioCues.error(drill.soundEnabled);
      void this.manager.setColor(pod.id, POD_COLORS.red.rgb, 'red', false);
      this.schedule(() => { if (this.state.question?.n === q.n && !this.state.question.done) void this.manager.turnOff(pod.id); }, 500);
      return this.recordOutcome(pod, o.colorId, 'false_tap', reactionMs, hardwareTimed);
    }
    this.state.question = { ...q, done: true };
    this.clearActiveCuesOnly();
    for (const x of q.options) if (x !== o) void this.manager.turnOff(x.podId);
    void this.manager.setColor(pod.id, POD_COLORS.green.rgb, 'green', false);
    audioCues.hit(drill.soundEnabled, this.state.streak + 1);
    this.schedule(() => this.askQuestion(), 1300);
    // Only right first time scores.
    if (q.options.some((x) => x.out)) this.emit(); else this.recordOutcome(pod, o.colorId, 'hit', reactionMs, hardwareTimed);
  }

  skipQuestion(): void {
    if (this.state.drill?.mode === 'quiz_pods' && this.state.phase === 'running' && !this.state.question?.done) this.askQuestion();
  }

  private startHotPotatoFuse(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const fuseMs = randomBetween(8000, 17000);
    this.hotPotatoFuseMs = fuseMs;
    this.hotPotatoEndPerfMs = performance.now() + fuseMs;
    this.hotPotatoPodId = null;

    this.passHotPotato();

    // Accelerating fuse heartbeat ticks
    const schedulePulse = () => {
      if (this.state.phase !== 'running' || this.state.drill?.mode !== 'hot_potato') return;
      const left = this.hotPotatoEndPerfMs - performance.now();
      if (left <= 0) {
        this.explodeHotPotato();
        return;
      }
      audioCues.countdownTick(drill.soundEnabled);
      // With no warning, the ticking must not give it away either.
      const nextGap = drill.potato === 'blind' ? 700 : Math.max(140, Math.min(700, Math.round(left * 0.08)));
      const cue = this.hotPotatoPodId ? this.activeCues.get(this.hotPotatoPodId) : null, heat = this.potatoHeat(this.hotPotatoPodId);
      if (cue && this.hotPotatoPodId && cue.colorId !== heat) {
        cue.colorId = heat;
        cue.earlierMs = performance.now() - cue.litAtMs;
        this.sayHeat(heat);
        void this.manager.setColor(this.hotPotatoPodId, POD_COLORS[heat].rgb, heat, true);
      }
      this.schedule(schedulePulse, nextGap);
    };

    this.schedule(schedulePulse, 550);
  }

  private passHotPotato(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pod = this.pickAvailablePod(true);
    if (!pod) return;

    this.hotPotatoPodId = pod.id;
    const colorId = this.potatoHeat(pod.id);
    this.sayHeat(colorId);
    this.lightPod(pod, colorId, 'target', true);
  }

  /** Whose pod is it? Pods are dealt out in order, one player after another. */
  private owner(podId: string | null) {
    const i = this.state.roster.findIndex((r) => r.id === podId);
    return i < 0 || !this.players.length ? undefined : this.players[i % this.players.length];
  }

  /** Cool blue, then amber, then red as the fuse burns. How long the fuse is stays a secret. */
  private potatoHeat(podId: string | null): PodColorId {
    const how = this.state.drill?.potato;
    if (how === 'own') return this.owner(podId)?.colour ?? 'amber';
    if (how === 'blind') return 'amber';
    const left = (this.hotPotatoEndPerfMs - performance.now()) / this.hotPotatoFuseMs;
    return left > 0.6 ? 'blue' : left > 0.25 ? 'amber' : 'red';
  }

  private sayHeat(heat: PodColorId): void {
    this.state.cuePrompt = heat === 'red' ? 'HURRY! PASS THE BOMB!' : 'PASS IT ON!';
    this.state.cuePromptColor = heat;
    this.emit();
  }

  private explodeHotPotato(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    this.clearAllTimers();
    this.activeCues.clear();
    const pods = this.manager.getPods().filter((p) => p.connected);
    const caughtPod = pods.find((p) => p.id === this.hotPotatoPodId);

    if (caughtPod) this.state.caught = [...this.state.caught, caughtPod.slot];
    // Only the pod that was caught goes red, and it keeps flashing, so everyone can see whose it was.
    for (const p of pods) if (p.id !== caughtPod?.id) void this.manager.turnOff(p.id);
    const red = () => { if (caughtPod) void this.manager.setColor(caughtPod.id, POD_COLORS.red.rgb, 'red', false); };
    red();
    for (let i = 1; i <= 3; i++) {
      this.schedule(() => { if (caughtPod) void this.manager.turnOff(caughtPod.id); }, i * 500 - 180);
      this.schedule(red, i * 500);
    }
    this.state.boom = caughtPod ? { slot: caughtPod.slot, name: this.owner(caughtPod.id)?.name } : null;
    audioCues.error(drill.soundEnabled);
    this.state.cuePrompt = caughtPod
      ? `BOOM! ${caughtPod.name.toUpperCase()} CAUGHT!`
      : 'BOOM!';
    this.state.cuePromptColor = 'red';
    this.emit();

    this.schedule(() => {
      void this.manager.turnOffAll();
      this.state.boom = null;
      this.completeRound();
    }, 3200);
  }

  private startTugOfWar(): void {
    const pods = this.manager.getPods().filter((p) => p.connected);
    this.tugFrontier = Math.floor(pods.length / 2);
    this.state.tugTotal = pods.length;
    this.renderTugOfWarBoard();
  }

  private renderTugOfWarBoard(): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;

    const pods = this.manager.getPods().filter((p) => p.connected);
    const total = pods.length;
    this.clearActiveCuesOnly();
    this.state.tugFrontier = this.tugFrontier;
    this.state.tugTotal = total;

    const [p1Color, p2Color] = this.state.sides.map((x) => x.colour);

    if (this.tugFrontier >= total) {
      this.state.p1Score++;
      for (const p of pods) {
        void this.manager.setColor(p.id, POD_COLORS[p1Color].rgb, p1Color, false);
      }
      this.state.cuePrompt = 'PLAYER 1 WINS TUG-OF-WAR!';
      this.state.cuePromptColor = p1Color;
      audioCues.finish(drill.soundEnabled);
      this.emit();
      this.schedule(() => this.finalizeSession(), 900);
      return;
    }

    if (this.tugFrontier <= 0) {
      this.state.p2Score++;
      for (const p of pods) {
        void this.manager.setColor(p.id, POD_COLORS[p2Color].rgb, p2Color, false);
      }
      this.state.cuePrompt = 'PLAYER 2 WINS TUG-OF-WAR!';
      this.state.cuePromptColor = p2Color;
      audioCues.finish(drill.soundEnabled);
      this.emit();
      this.schedule(() => this.finalizeSession(), 900);
      return;
    }

    // Pods 0..tugFrontier-1 belong to P1 (Cyan); pods tugFrontier..total-1 belong to P2 (Amber)
    // Frontier pods (tugFrontier-1 for P1, tugFrontier for P2) are the active tug targets!
    pods.forEach((pod, idx) => {
      const isP1Territory = idx < this.tugFrontier;
      const color = isP1Territory ? p1Color : p2Color;
      const isP1Active = idx === this.tugFrontier - 1;
      const isP2Active = idx === this.tugFrontier;
      if (isP1Active) {
        this.lightPod(pod, color, 'side', false); this.activeCues.get(pod.id)!.player = 1;
      } else if (isP2Active) {
        this.lightPod(pod, color, 'side', false); this.activeCues.get(pod.id)!.player = 2;
      } else {
        void this.manager.setColor(pod.id, POD_COLORS[color].rgb, color, false);
      }
    });

    this.state.cuePrompt = `P1 ${this.tugFrontier} — ${total - this.tugFrontier} P2 · PULL THE FRONTIER!`;
    this.state.cuePromptColor = null;
    this.emit();
  }

  // ---------------- Tap handler ----------------

  private handleTap(ev: PodTapEvent): void {
    const drill = this.state.drill;
    if (!drill) return;

    // Hands-free Start-on-Hit trigger
    if (this.state.phase === 'armed') {
      if (drill.mode === 'bleep') return this.pickEnd(ev.podId);
      void this.manager.turnOffAll();
      this.sessionStartedAt = Date.now();
      audioCues.goSignal(drill.soundEnabled);
      this.state.lastTapFeedback = {
        id: makeHitId(),
        podId: ev.podId,
        label: 'GO!',
        tone: 'fast',
        at: Date.now(),
      };
      this.schedule(() => this.beginRound(), 180);
      return;
    }

    if (this.state.phase !== 'running') return;

    const pod = this.manager.getPods().find((p) => p.id === ev.podId);
    if (!pod) return;

    // Quiz Show Buzzer lockout
    if (drill.mode === 'quiz_buzzer') {
      if (this.buzzerLocked) return;
      const cue = this.activeCues.get(ev.podId);
      if (!cue) return;
      this.buzzerLocked = true;

      const hwMs = ev.packet.reactionMs;
      const hardwareTimed = hwMs > 0 && hwMs < 60000;
      const reactionMs = hardwareTimed
        ? hwMs
        : Math.max(1, Math.round(ev.receivedAtMs - cue.litAtMs));

      // Lock out all other pods — keep only the winning pod lit bright!
      const pods = this.manager.getPods();
      for (const p of pods) {
        if (p.id !== pod.id) {
          void this.manager.turnOff(p.id);
        } else {
          void this.manager.setColor(p.id, POD_COLORS[cue.colorId].rgb, cue.colorId, false);
        }
      }
      this.clearActiveCuesOnly();
      audioCues.finish(drill.soundEnabled);

      this.state.buzzerWinner = {
        podId: pod.id,
        podSlot: pod.slot,
        podName: pod.name,
        colorId: cue.colorId,
        reactionMs,
      };
      this.state.cuePrompt = `${pod.name.toUpperCase()} BUZZED FIRST! (${reactionMs} ms)`;
      this.state.cuePromptColor = cue.colorId;
      this.recordOutcome(pod, cue.colorId, 'hit', reactionMs, hardwareTimed);
      return;
    }

    // Memory sequence mode handles taps across unlit pods
    if (drill.mode === 'memory_sequence') {
      const relay = this.state.relay;
      if (relay?.handover) {
        if (!this.relayReady) return;
        this.relayReady = false;
        audioCues.goSignal(drill.soundEnabled);
        void this.manager.turnOffAll();
        this.schedule(() => this.relayTurn(this.relayGrow), 500);
        return;
      }
      if (this.memoryLocked) return;
      const expectedPodId = this.memorySequence[this.memoryInputIdx];
      const colorId = drill.targetColors[0] ?? 'violet';

      // Brief confirmation flash on tapped pod
      const flashColor = ev.podId === expectedPodId ? POD_COLORS.green.rgb : POD_COLORS.red.rgb;
      void this.manager.setColor(ev.podId, flashColor, ev.podId === expectedPodId ? 'green' : 'red', false);
      this.schedule(() => void this.manager.turnOff(ev.podId), 180);

      if (ev.podId === expectedPodId) {
        audioCues.hit(drill.soundEnabled, this.state.streak + 1);
        this.memoryInputIdx++;
        this.state.sequenceProgress = this.memoryInputIdx;
        this.recordOutcome(pod, colorId, 'hit', null, false, relay ? relay.turn + 1 : undefined);

        if (this.memoryInputIdx >= this.memorySequence.length) {
          this.memoryMaxCompleted = Math.max(
            this.memoryMaxCompleted,
            this.memorySequence.length
          );
          if (relay) return this.relayPattern(true);
          this.schedule(() => this.advanceMemorySequence(), 480);
        } else {
          this.state.cuePrompt = `REPEAT PATTERN (${this.memoryInputIdx} / ${this.memorySequence.length})`;
          this.emit();
        }
      } else {
        audioCues.error(drill.soundEnabled);
        this.recordOutcome(pod, 'red', 'false_tap', null, false, relay ? relay.turn + 1 : undefined);
        if (relay) return this.relayPattern(false);
        this.finalizeSession();
      }
      return;
    }

    if (drill.mode === 'bleep') return this.reachEnd(pod, ev.receivedAtMs);

    const cue = this.activeCues.get(ev.podId);
    if (!cue) {
      // Ignore stray taps on unlit pods
      return;
    }

    const hwMs = ev.packet.reactionMs;
    const hardwareTimed = hwMs > 0 && hwMs < 60000;
    const reactionMs = hardwareTimed
      ? Math.round(hwMs + (cue.earlierMs ?? 0))
      : Math.max(1, Math.round(ev.receivedAtMs - cue.litAtMs));

    if (drill.mode === 'quiz_pods') return this.answer(pod, reactionMs, hardwareTimed);

    if (drill.mode === 'versus_2p' && drill.win === 'first') {
      this.activeCues.delete(ev.podId);
      this.race.push({ pod, player: cue.player ?? 1, colorId: cue.colorId, ms: reactionMs, timed: hardwareTimed });
      if (this.race.length === 1) this.schedule(() => this.settleRace(), 150);
      return;
    }

    if (cue.role === 'distractor') {
      if (cue.timeoutId) clearTimeout(cue.timeoutId);
      this.activeCues.delete(ev.podId);
      void this.manager.turnOff(ev.podId);
      audioCues.error(drill.soundEnabled);
      this.recordOutcome(pod, cue.colorId, 'false_tap', reactionMs, hardwareTimed);

      if (drill.mode === 'color_hunt') {
        this.clearActiveCuesOnly();
        void this.manager.turnOffAll();
        this.scheduleNext(() => this.spawnColorHuntWave());
      } else if (drill.mode === 'go_no_go') {
        this.scheduleNext(() => this.spawnGoNoGoCue());
      }
      return;
    }

    // Valid target hit!
    if (cue.timeoutId) clearTimeout(cue.timeoutId);
    this.activeCues.delete(ev.podId);
    if (ev.packet.mode !== 'lit_auto_off' && drill.mode !== 'tug_of_war') {
      void this.manager.turnOff(ev.podId);
    }

    const player = cue.player;

    audioCues.hit(drill.soundEnabled, this.state.streak + 1);
    this.recordOutcome(pod, cue.colorId, 'hit', reactionMs, hardwareTimed, player);

    // Check hit-count end condition
    if (
      drill.endCondition === 'hits' &&
      drill.mode !== 'all_out' &&
      drill.mode !== 'survival' &&
      drill.mode !== 'hot_potato' &&
      drill.mode !== 'tug_of_war' &&
      this.state.hitCount >= drill.targetHits * this.state.currentRound
    ) {
      this.completeRound();
      return;
    }

    switch (drill.mode) {
      case 'speed_reflex':
        this.scheduleNext(() => this.spawnSpeedReflexCues());
        break;
      case 'route':
        this.routeAt++;
        this.scheduleNext(() => this.spawnRouteCue());
        break;
      case 'go_no_go':
        this.scheduleNext(() => this.spawnGoNoGoCue());
        break;
      case 'color_hunt':
        this.clearActiveCuesOnly();
        void this.manager.turnOffAll();
        this.scheduleNext(() => this.spawnColorHuntWave());
        break;
      case 'home_base':
        this.homeBaseExpectHome = !this.homeBaseExpectHome;
        this.scheduleNext(() => this.spawnHomeBaseCue());
        break;
      case 'versus_2p':
        if (player) {
          this.lastOf.set(player, ev.podId);
          this.scheduleNext(() => { for (const w of [...this.waiting]) this.spawnSide(w); this.spawnSide(player); });
        }
        break;
      case 'survival':
        this.survivalWindowMs = Math.max(320, Math.round(this.survivalWindowMs * 0.93));
        this.state.survivalWindowMs = this.survivalWindowMs;
        this.scheduleNext(() => this.spawnSurvivalCue());
        break;
      case 'all_out':
        this.allOutRemaining.delete(ev.podId);
        if (this.allOutRemaining.size === 0) {
          this.completeRound();
        } else {
          this.state.cuePrompt = `${this.allOutRemaining.size} POD${this.allOutRemaining.size > 1 ? 'S' : ''} LEFT`;
          this.emit();
        }
        break;
      case 'hot_potato':
        this.scheduleNext(() => this.passHotPotato());
        break;
      case 'tug_of_war':
        if (player === 1) this.tugFrontier++;
        if (player === 2) this.tugFrontier--;
        this.renderTugOfWarBoard();
        break;
    }
  }

  private recordOutcome(
    pod: PodState,
    colorId: PodColorId,
    outcome: HitRecord['outcome'],
    reactionMs: number | null,
    hardwareTimed: boolean,
    player?: number
  ): void {
    const rec: HitRecord = {
      id: makeHitId(),
      round: this.state.currentRound,
      podId: pod.id,
      podSlot: pod.slot,
      podName: pod.name,
      colorId,
      outcome,
      reactionMs,
      hardwareTimed,
      player,
      atElapsedMs: Math.round(this.state.elapsedMs),
    };

    this.state.hits = [...this.state.hits, rec];
    if (outcome === 'hit') {
      const prevAvg = this.state.runningAvgMs;
      this.state.hitCount++;
      this.state.streak++;
      if (reactionMs !== null && reactionMs > 0) {
        this.state.lastReactionMs = reactionMs;
        this.timedSumMs += reactionMs;
        this.timedCount++;
        this.state.runningAvgMs = Math.round(this.timedSumMs / this.timedCount);
      }
      this.state.lastTapFeedback = {
        id: rec.id,
        podId: pod.id,
        label:
          this.state.drill?.mode === 'quiz_buzzer'
            ? `${pod.name.toUpperCase()}!`
            : reactionMs !== null
              ? `${reactionMs} ms`
              : 'HIT',
        tone:
          this.state.drill?.mode === 'quiz_buzzer' ||
          (reactionMs !== null && prevAvg !== null && reactionMs < prevAvg)
            ? 'fast'
            : 'normal',
        at: Date.now(),
      };
      if (player === 1 && this.state.drill?.mode !== 'tug_of_war') this.state.p1Score++;
      if (player === 2 && this.state.drill?.mode !== 'tug_of_war') this.state.p2Score++;
    } else if (outcome === 'miss') {
      this.state.missCount++;
      this.state.streak = 0;
      this.state.lastTapFeedback = {
        id: rec.id,
        podId: pod.id,
        label: 'MISS',
        tone: 'error',
        at: Date.now(),
      };
    } else {
      this.state.falseTapCount++;
      this.state.streak = 0;
      this.state.lastTapFeedback = {
        id: rec.id,
        podId: pod.id,
        label: 'HOLD!',
        tone: 'error',
        at: Date.now(),
      };
    }
    this.emit();
  }

  private scheduleNext(fn: () => void): void {
    const drill = this.state.drill;
    if (!drill || this.state.phase !== 'running') return;
    const delay = randomBetween(drill.delayMinMs, drill.delayMaxMs);
    this.schedule(() => {
      if (this.state.phase === 'running') fn();
    }, delay);
  }

  private schedule(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const id = setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private clearActiveCuesOnly(): void {
    for (const cue of this.activeCues.values()) {
      if (cue.timeoutId) {
        clearTimeout(cue.timeoutId);
        this.timers.delete(cue.timeoutId);
      }
    }
    this.activeCues.clear();
  }

  private clearAllTimers(): void {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    for (const id of this.timers) {
      clearTimeout(id);
    }
    this.timers.clear();
  }

  private emptyState(): LiveSessionState {
    return {
      question: null,
      phase: 'idle',
      drill: null,
      countdownValue: 3,
      currentRound: 1,
      totalRounds: 1,
      elapsedMs: 0,
      remainingMs: null,
      restRemainingSec: 0,
      cuePrompt: 'SELECT A DRILL TO BEGIN',
      cuePromptColor: null,
      hits: [],
      hitCount: 0,
      missCount: 0,
      falseTapCount: 0,
      streak: 0,
      lastReactionMs: null,
      runningAvgMs: null,
      lastTapFeedback: null,
      p1Score: 0,
      p2Score: 0,
      survivalLives: 3,
      survivalWindowMs: 1900,
      sequenceLength: 0,
      sequenceProgress: 0,
      watchingSequence: false,
      buzzerWinner: null,
      buzzerScores: {},
      tugFrontier: 0,
      tugTotal: 0,
      finishedSession: null,
      roster: [],
      dropped: [],
      caught: [],
      boom: null,
      sides: [],
      relay: null,
      bleep: null,
      dropNote: null,
    };
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
