import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { podManager } from '../ble/PodManager';
import { POD_COLORS, type RGB } from '../ble/protocol';
import type { PodState } from '../ble/types';
import { say } from '../ui/settings';
import {
  canMeasure,
  createMeasureSession,
  ensureMeasureReady,
  isNativeMeasureAvailable,
  type MeasureSessionHandle,
} from './bridge';
import { sendRecording, type SweepLog } from './recording';
import { onLights, tapInPicture, type Shift } from './place';
import { MOST, StillSweep, sureFromOneSpot } from './still';
import { buildLayout, formatMetresHonest, gapText, layoutSpanMetres } from './geometry';
import { RoomMap } from './RoomMap';
import { RoomSolver } from './solve';
import { FLASH_STEPS_MS, PodFlashMatcher } from './pattern';
import type {
  CameraFrameEvent,
  Layout,
  MeasureRoomProps,
  MeasureSupport,
  ProjectedTarget,
  Vec3,
} from './types';
import './measure.css';

type Phase = 'checking' | 'unsupported' | 'needs-install' | 'denied' | 'ready' | 'sweeping' | 'review';

interface PinnedRawPod {
  id: string;
  slot: number;
  x: number;
  y: number;
  z: number;
  sureCm: number;
}

const SLOT_WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight'];

function slotWord(slot: number): string {
  return SLOT_WORDS[slot] || String(slot);
}

/**
 * Scales cyan to ~40% effective output without mutating podManager.getBrightness()
 * so a mid-sweep crash or phone call never leaves user brightness dimmed.
 */
function dimCyanRgb(): RGB {
  const b = Math.max(0.25, podManager.getBrightness());
  const factor = Math.min(1, 0.42 / b);
  return {
    r: Math.round(POD_COLORS.cyan.rgb.r * factor),
    g: Math.round(POD_COLORS.cyan.rgb.g * factor),
    b: Math.round(POD_COLORS.cyan.rgb.b * factor),
  };
}

function trackingMessage(ev: CameraFrameEvent | null): { text: string; warn: boolean } | null {
  if (!ev || ev.tracking === 'tracking') return null;
  if (ev.reason === 'dark') return { text: 'A bit dark here. Turn a light on if you can.', warn: true };
  if (ev.reason === 'fast') return { text: 'Move a little slower.', warn: true };
  if (ev.reason === 'features') return { text: 'Point at the floor and take a step.', warn: false };
  return { text: 'Point at the floor to start.', warn: false };
}

function defaultRoomName(): string {
  const day = new Date().toLocaleDateString('en-GB', { weekday: 'long' });
  return `${day} room`;
}

/** The camera picture is the whole screen. This is its width as a share of its height. */
const wide = () => window.innerWidth / Math.max(1, window.innerHeight);

export function MeasureRoom({ pods, onDone, onCancel: cancelled }: MeasureRoomProps): React.JSX.Element {
  // The parent draws again on every flash. A new onCancel each time must not restart the camera.
  const cancelRef = useRef(cancelled);
  cancelRef.current = cancelled;
  const onCancel = useCallback(() => cancelRef.current(), []);
  const connectedPods = useMemo(
    () => [...pods].filter((p) => p.connected).sort((a, b) => a.slot - b.slot),
    [pods]
  );

  const [phase, setPhase] = useState<Phase>('checking');
  const [recordSweep, setRecordSweep] = useState(false);
  const [recordingPath, setRecordingPath] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [pinned, setPinned] = useState<PinnedRawPod[]>([]);
  const [lastFrame, setLastFrame] = useState<CameraFrameEvent | null>(null);
  const [projectedPins, setProjectedPins] = useState<ProjectedTarget[]>([]);
  const [showTapHint, setShowTapHint] = useState(false);
  const [statusNote, setStatusNote] = useState('');
  const [simYawDeg, setSimYawDeg] = useState(0);
  const [layout, setLayout] = useState<Layout | null>(null);
  const [roomName, setRoomName] = useState('');

  const sessionRef = useRef<MeasureSessionHandle | null>(null);
  const matcherRef = useRef<PodFlashMatcher>(new PodFlashMatcher());
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tapHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startYawRef = useRef<number | null>(null);
  const sweepPodsRef = useRef<PodState[]>([]);
  const activeIndexRef = useRef(0);
  const pinnedRef = useRef<PinnedRawPod[]>([]);
  const phaseRef = useRef<Phase>('checking');
  const podsRef = useRef<PodState[]>(connectedPods);
  const lockingRef = useRef(false);
  const solverRef = useRef(new RoomSolver());
  const solvedAtRef = useRef(0);
  const shiftsRef = useRef(new Map<string, Shift>());
  /** Holding still, with every pod in one picture. Null while walking round. */
  const stillRef = useRef<StillSweep | null>(null);
  const darkRef = useRef<string | null>(null);
  const camRef = useRef<Vec3 | null>(null);
  const [still, setStill] = useState<{ stage: string; seen: number; steady: boolean; missed: number | null } | null>(null);
  /** Rings on the lights while it works out which is which. */
  const [marks, setMarks] = useState<{ key: string; u: number; v: number; slot?: number }[]>([]);
  /** The last lap: every pod alight at once, so each is checked against the others. */
  const [over, setOver] = useState(false);
  const overRef = useRef<{ since: number; seen: Map<string, number>; turn: number } | null>(null);
  /** What the camera saw and when each pod was told to flash. The film alone can't be matched without it. */
  const logRef = useRef<SweepLog | null>(null);
  const [sent, setSent] = useState('');

  podsRef.current = connectedPods;
  phaseRef.current = phase;
  pinnedRef.current = pinned;
  activeIndexRef.current = activeIndex;

  const stopFlashing = useCallback(() => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    if (tapHintTimerRef.current) {
      clearTimeout(tapHintTimerRef.current);
      tapHintTimerRef.current = null;
    }
    sessionRef.current?.setSimPodLit?.(null);
  }, []);

  const cleanupHardware = useCallback(async () => {
    stopFlashing();
    document.documentElement.classList.remove('lumo-measure-live');
    await podManager.turnOffAll().catch(() => {});
    const sess = sessionRef.current;
    sessionRef.current = null;
    if (sess) {
      const res = await sess.stop().catch(() => ({ stopped: true as const }));
      if ('recordingPath' in res && res.recordingPath) {
        setRecordingPath(res.recordingPath);
      }
    }
  }, [stopFlashing]);

  // Initial device capability check + Android hardware back button cleanup
  useEffect(() => {
    let alive = true;
    void canMeasure().then((support: MeasureSupport) => {
      if (!alive) return;
      if (support === 'no') setPhase('unsupported');
      else if (support === 'needs-install') setPhase('needs-install');
      else setPhase('ready');
    });

    let backSub: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('backButton', () => {
        void cleanupHardware().then(() => onCancel());
      }).then((h) => {
        if (!alive) void h.remove();
        else backSub = h;
      });
    }

    return () => {
      alive = false;
      void backSub?.remove().catch(() => {});
      void cleanupHardware();
    };
  }, [cleanupHardware, onCancel]);

  /** Move the pins to where every look so far says they are. */
  const settle = useCallback((from: PinnedRawPod[]) => {
    const now = solverRef.current.solve();
    return now ? from.map((p) => ({ ...p, ...now.pods.get(p.id) })) : from;
  }, []);

  const finishSweep = useCallback(
    async (found: PinnedRawPod[]) => {
      const cam = camRef.current, oneSpot = !!stillRef.current;
      const finalPinned = settle(found).map((p) => (oneSpot && cam ? { ...p, sureCm: sureFromOneSpot(p.sureCm, Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z)) } : p));
      stillRef.current = null;
      setStill(null);
      setMarks([]);
      overRef.current = null;
      setOver(false);
      await cleanupHardware();
      if (finalPinned.length === 0) {
        setPhase('ready');
        return;
      }
      const built = buildLayout({
        id: `layout-${Date.now()}`,
        name: defaultRoomName(),
        at: Date.now(),
        startYawRad: startYawRef.current ?? 0,
        rawPods: finalPinned,
      });
      setLayout(built);
      setRoomName('');
      setPhase('review');

      const span = layoutSpanMetres(built);
      const countWord = built.pods.length === 1 ? 'One pod' : `${built.pods.length} pods`;
      const spanPhrase =
        built.pods.length >= 2 ? `. ${span < 0.995 ? `${Math.round(span * 100)} centimetres` : `${span.toFixed(1)} metres`} across.` : '.';
      say(`${countWord}${spanPhrase}`);
    },
    [cleanupHardware, settle]
  );

  /** Pods already found stay softly lit, so the camera keeps checking them while he looks for the next. */
  const light = useCallback((ids: string[]) => {
    solverRef.current.setLit(ids);
    sessionRef.current?.setSimBeacons?.(ids);
    for (const p of pinnedRef.current) {
      if (ids.includes(p.id)) void podManager.setColor(p.id, dimCyanRgb(), 'cyan', false).catch(() => {});
      else void podManager.turnOff(p.id).catch(() => {});
    }
  }, []);

  const startFlashingPod = useCallback(
    (pod: PodState) => {
      stopFlashing();
      matcherRef.current.reset();
      setShowTapHint(false);
      lockingRef.current = false;

      tapHintTimerRef.current = setTimeout(() => {
        if (phaseRef.current === 'sweeping') {
          setShowTapHint(true);
        }
      }, 5500);

      let stepIdx = 0;
      const cyan = dimCyanRgb();

      const tick = () => {
        if (phaseRef.current !== 'sweeping') return;
        const on = stepIdx % 2 === 0;
        const duration = FLASH_STEPS_MS[stepIdx % FLASH_STEPS_MS.length];
        stepIdx = (stepIdx + 1) % FLASH_STEPS_MS.length;

        matcherRef.current.recordCommand(Date.now(), on);
        logRef.current?.commands.push({ tMs: Date.now(), id: pod.id, slot: pod.slot, on });
        if (on) {
          sessionRef.current?.setSimPodLit?.(pod.id);
          void podManager.setColor(pod.id, cyan, 'cyan', false).catch(() => {});
        } else {
          sessionRef.current?.setSimPodLit?.(null);
          void podManager.turnOff(pod.id).catch(() => {});
        }
        flashTimerRef.current = setTimeout(tick, duration);
      };

      tick();
    },
    [stopFlashing]
  );

  const advanceToIndex = useCallback(
    (nextIdx: number, currentPinned: PinnedRawPod[]) => {
      const queue = sweepPodsRef.current;
      let idx = nextIdx;
      while (idx < queue.length) {
        const candidate = queue[idx];
        const stillLive = podsRef.current.some((p) => p.id === candidate.id && p.connected);
        if (stillLive) {
          setActiveIndex(idx);
          activeIndexRef.current = idx;
          setStatusNote(`Looking for pod ${candidate.slot}`);
          startFlashingPod(candidate);
          return;
        }
        say(`Pod ${candidate.slot} dropped out. Skipping it.`);
        idx++;
      }
      if (currentPinned.length < 2) return void finishSweep(currentPinned);
      // One last look across all of them. The camera follows at most five lights at once, so more take turns.
      setActiveIndex(queue.length);
      activeIndexRef.current = queue.length;
      lockingRef.current = false;
      setShowTapHint(false);
      overRef.current = { since: Date.now(), seen: new Map(), turn: 0 };
      setOver(true);
      light(currentPinned.slice(0, 5).map((p) => p.id));
      say('Now step back and look across them all');
    },
    [finishSweep, light, startFlashingPod]
  );

  const lockActivePod = useCallback(
    (pos: Vec3, sureCm: number, byHand = false) => {
      if (lockingRef.current || phaseRef.current !== 'sweeping') return;
      const activePod = sweepPodsRef.current[activeIndexRef.current];
      if (!activePod) return;
      lockingRef.current = true;
      stopFlashing();
      solverRef.current.pin(activePod.id, pos, byHand);

      const nextPinned: PinnedRawPod[] = [
        ...pinnedRef.current.filter((p) => p.id !== activePod.id),
        {
          id: activePod.id,
          slot: activePod.slot,
          x: pos.x,
          y: pos.y,
          z: pos.z,
          sureCm,
        },
      ];
      pinnedRef.current = nextPinned;
      setPinned(nextPinned);
      const n = nextPinned.length;
      light([...new Set([nextPinned[0].id, nextPinned[Math.max(0, n - 2)].id, activePod.id])]);
      void sessionRef.current?.setTrackedTargets(
        nextPinned.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z }))
      );

      say(slotWord(activePod.slot));

      setTimeout(() => {
        if (phaseRef.current === 'sweeping') {
          advanceToIndex(activeIndexRef.current + 1, nextPinned);
        }
      }, 280);
    },
    [advanceToIndex, light, stopFlashing]
  );

  /** One picture while holding still: switch the right pod off, and once each is known, settle where they are. */
  const stillFrame = (st: StillSweep, ev: CameraFrameEvent) => {
    const was = st.stage, named = st.lights.filter((l) => l.pod).length;
    st.frame(ev, wide());
    const all = sweepPodsRef.current, slotOf = (id?: string | null) => all.find((p) => p.id === id)?.slot;
    if (st.dark !== darkRef.current) {
      const lit = (id: string, on: boolean) => { logRef.current?.commands.push({ tMs: Date.now(), id, slot: slotOf(id) ?? 0, on }); void (on ? podManager.setColor(id, dimCyanRgb(), 'cyan', false) : podManager.turnOff(id)).catch(() => {}); };
      if (darkRef.current) lit(darkRef.current, true);
      if (st.dark) lit(st.dark, false);
      darkRef.current = st.dark;
      sessionRef.current?.setSimBeacons?.(all.map((p) => p.id).filter((id) => id !== st.dark));
    }
    if (st.stage !== was && st.stage === 'blinking') { shiftsRef.current.clear(); void sessionRef.current?.setTrackedTargets(st.lights.map((l) => ({ id: l.id, ...l.at }))); say('Hold still'); }
    if (st.stage !== was && st.stage === 'looking') say(st.missed ? `Couldn't see pod ${slotOf(st.missed)} blink. Try from a bit higher up` : 'Lost some lights. Get them all in the picture');
    const now = st.lights.filter((l) => l.pod);
    if (now.length > named) say(slotWord(slotOf(now.at(-1)!.pod) ?? 0));
    setMarks(st.stage === 'looking' ? ev.peaks.filter((p) => p.chroma >= 0.25).map((p, i) => ({ key: `seen-${i}`, u: p.u, v: p.v })) : onLights((ev.projected ?? []).filter((t) => t.inFront && t.id.startsWith('light-')), ev.peaks, new Set(st.lights.map((l) => l.id)), shiftsRef.current, wide()).map((t) => ({ key: t.id, u: t.u, v: t.v, slot: slotOf(st.lights.find((l) => l.id === t.id)?.pod) })));
    setStill({ stage: st.stage, seen: st.stage === 'looking' ? st.seen : now.length, steady: st.steady, missed: slotOf(st.missed) ?? null });
    if (st.stage !== 'done') return;
    const found = now.map((l) => ({ id: l.pod!, slot: slotOf(l.pod)!, ...l.at, sureCm: 3 })).sort((a, b) => a.slot - b.slot);
    if (!found.length) return void finishSweep([]);
    for (const p of found) solverRef.current.pin(p.id, p);
    pinnedRef.current = found;
    setPinned(found);
    setMarks([]);
    shiftsRef.current.clear();
    solverRef.current.setLit(found.map((p) => p.id));
    void sessionRef.current?.setTrackedTargets(found.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z })));
    overRef.current = { since: Date.now(), seen: new Map(), turn: 0 };
    setOver(true);
  };

  // Handle pod dropout while actively searching for it
  useEffect(() => {
    if (phase !== 'sweeping') return;
    const unsub = podManager.onPodsChanged((latest) => {
      podsRef.current = latest.filter((p) => p.connected);
      if (phaseRef.current !== 'sweeping' || lockingRef.current) return;
      if (stillRef.current) {
        for (const p of sweepPodsRef.current) if (!latest.some((x) => x.id === p.id && x.connected)) { sweepPodsRef.current = sweepPodsRef.current.filter((x) => x.id !== p.id); stillRef.current.drop(p.id); say(`Pod ${p.slot} dropped out. Leaving it out.`); }
        return;
      }
      const activePod = sweepPodsRef.current[activeIndexRef.current];
      if (!activePod) return;
      const stillConnected = latest.some((p) => p.id === activePod.id && p.connected);
      if (!stillConnected) {
        stopFlashing();
        setStatusNote(`Pod ${activePod.slot} dropped out.`);
        say(`Pod ${activePod.slot} dropped out. Skipping it.`);
        advanceToIndex(activeIndexRef.current + 1, pinnedRef.current);
      }
    });
    return unsub;
  }, [advanceToIndex, phase, stopFlashing]);

  const handleStartSweep = async (how: 'still' | 'walk' = connectedPods.length <= MOST ? 'still' : 'walk') => {
    if (connectedPods.length === 0) return;

    const readiness = await ensureMeasureReady();
    if (!readiness.ready) {
      if (readiness.reason === 'camera-denied') setPhase('denied');
      else if (readiness.reason === 'install-requested' || readiness.reason === 'install-declined') {
        setPhase('needs-install');
      } else {
        setPhase('unsupported');
      }
      return;
    }

    sweepPodsRef.current = [...connectedPods];
    pinnedRef.current = [];
    setPinned([]);
    setProjectedPins([]);
    setRecordingPath(null);
    startYawRef.current = null;
    solverRef.current = new RoomSolver();
    solvedAtRef.current = 0;
    shiftsRef.current.clear();
    darkRef.current = null;
    stillRef.current = how === 'still' ? new StillSweep(connectedPods.map((p) => p.id)) : null;
    setStill(how === 'still' ? { stage: 'looking', seen: 0, steady: false, missed: null } : null);
    setMarks([]);
    overRef.current = null;
    setOver(false);
    await podManager.turnOffAll().catch(() => {});
    setSimYawDeg(0);
    setActiveIndex(0);
    activeIndexRef.current = 0;

    const sess = createMeasureSession(connectedPods);
    sessionRef.current = sess;

    sess.onInterrupted(() => {
      void cleanupHardware().then(() => {
        onCancel();
      });
    });

    logRef.current = recordSweep ? { app: 'lumo', at: new Date().toISOString(), pods: connectedPods.map(({ id, slot }) => ({ id, slot })), commands: [], frames: [] } : null;
    sess.onFrame((ev) => {
      logRef.current?.frames.push(ev);
      setLastFrame(ev);
      if (ev.projected) {
        setProjectedPins(onLights(ev.projected, ev.peaks, solverRef.current.litNow, shiftsRef.current, wide()));
      }
      if (ev.tracking === 'tracking' && ev.camera && startYawRef.current === null) {
        startYawRef.current = ev.camera.yaw;
      }
      if (phaseRef.current !== 'sweeping' || lockingRef.current) return;
      if (ev.tracking !== 'tracking') return;

      solverRef.current.frame(ev);
      if (ev.camera) camRef.current = ev.camera;
      if (stillRef.current && !overRef.current) return stillFrame(stillRef.current, ev);
      if (pinnedRef.current.length > 1 && ev.tMs - solvedAtRef.current > 900) {
        solvedAtRef.current = ev.tMs;
        const better = settle(pinnedRef.current);
        pinnedRef.current = better;
        setPinned(better);
        void sessionRef.current?.setTrackedTargets(better.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z })));
      }
      const o = overRef.current;
      if (o) {
        const all = pinnedRef.current;
        for (const id of solverRef.current.seenIn(ev.tMs)) o.seen.set(id, (o.seen.get(id) ?? 0) + 1);
        const turn = Math.floor((Date.now() - o.since) / 3500);
        if (all.length > 5 && turn !== o.turn) {
          o.turn = turn;
          light(Array.from({ length: 5 }, (_, i) => all[(turn * 3 + i) % all.length].id));
        }
        const waited = Date.now() - o.since;
        if (waited > 30000 || (waited > (stillRef.current ? 2000 : 4000) && all.every((p) => (o.seen.get(p.id) ?? 0) >= 15))) void finishSweep(all);
        return;
      }

      const match = matcherRef.current.ingestFrame(ev.tMs, ev.peaks);
      if (match) {
        lockActivePod({ x: match.x, y: match.y, z: match.z }, match.sureCm);
      }
    });

    try {
      const started = await sess.start({ record: recordSweep && !sess.isSimulated });
      if (started.recordingPath) {
        setRecordingPath(started.recordingPath);
      }
      if (!sess.isSimulated) {
        document.documentElement.classList.add('lumo-measure-live');
      }
      phaseRef.current = 'sweeping';
      setPhase('sweeping');
      if (how === 'still') {
        sess.setSimStandBack?.();
        sess.setSimBeacons?.(connectedPods.map((p) => p.id));
        for (const p of connectedPods) void podManager.setColor(p.id, dimCyanRgb(), 'cyan', false).catch(() => {});
        say('Get every light in the picture, then hold still');
      } else {
        say('Walk round and look at each light');
        advanceToIndex(0, []);
      }
    } catch {
      await cleanupHardware();
      setPhase('unsupported');
    }
  };

  const handleStageTap = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'sweeping' || lockingRef.current || stillRef.current) return;
    const sess = sessionRef.current;
    if (!sess) return;
    const { u, v } = tapInPicture(e);
    const hit = await sess.hitTestScreen(u, v).catch(() => ({ hit: false as const }));
    if (hit.hit && hit.x != null && hit.y != null && hit.z != null) {
      const sureCm = Math.max(8, Math.round(8 + (hit.distM ?? 2) * 2.5));
      lockActivePod({ x: hit.x, y: hit.y, z: hit.z }, sureCm, true);
    }
  };

  const handleSkipPod = () => {
    if (phase !== 'sweeping' || lockingRef.current) return;
    const activePod = sweepPodsRef.current[activeIndexRef.current];
    if (activePod) {
      void podManager.turnOff(activePod.id).catch(() => {});
    }
    advanceToIndex(activeIndexRef.current + 1, pinnedRef.current);
  };

  const handleCancel = () => {
    void cleanupHardware().then(() => onCancel());
  };

  const handleSaveLayout = (skipName = false) => {
    if (!layout) return;
    const finalName = skipName ? defaultRoomName() : roomName.trim() || defaultRoomName();
    onDone({ ...layout, name: finalName });
  };

  const handleSimYawChange = (deg: number) => {
    setSimYawDeg(deg);
    sessionRef.current?.setSimYaw?.((deg * Math.PI) / 180);
  };

  // ---- Render states ----

  if (phase === 'checking') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>MEASURE THE ROOM</h1>
          <p>Checking camera...</p>
          <div className="measure-spacer" />
          <button className="measure-secondary" type="button" onClick={handleCancel}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'unsupported') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>CAN&apos;T MEASURE HERE</h1>
          <p>
            This phone doesn&apos;t support room measuring. Every game and drill still works as
            normal.
          </p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={handleCancel}>
            BACK
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'denied') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>CAMERA NEEDED</h1>
          <p>
            Lumo needs the camera to spot your lights on the floor. Allow camera access in your
            phone settings, then try again.
          </p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={() => void handleStartSweep()}>
            TRY AGAIN
          </button>
          <button className="measure-secondary" type="button" onClick={handleCancel}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'needs-install') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>ONE QUICK INSTALL</h1>
          <p>
            Your phone needs Google&apos;s camera depth service before it can measure the floor.
          </p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={() => void handleStartSweep()}>
            INSTALL
          </button>
          <button className="measure-secondary" type="button" onClick={handleCancel}>
            Not now
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'ready') {
    const enoughPods = connectedPods.length >= 1, canHold = connectedPods.length <= MOST;
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>MEASURE THE ROOM</h1>
          <p>
            {enoughPods
              ? canHold ? 'Put your pods out, stand back until every light is in the picture, then hold still while they blink.' : 'Put your pods out, then walk round slowly and point the phone at each flashing light.'
              : 'Connect your pods first, then come back to measure the room.'}
          </p>
          {enoughPods && (
            <p className="measure-status-line">
              {connectedPods.length} {connectedPods.length === 1 ? 'pod' : 'pods'} ready.
            </p>
          )}
          {isNativeMeasureAvailable() && enoughPods && (
            <label className="measure-check">
              <input
                type="checkbox"
                checked={recordSweep}
                onChange={(e) => setRecordSweep(e.target.checked)}
              />
              <span>Save a room recording for testing</span>
            </label>
          )}
          <div className="measure-spacer" />
          {enoughPods && (
            <button className="measure-primary" type="button" onClick={() => void handleStartSweep()}>
              START
            </button>
          )}
          {enoughPods && canHold && (
            <button className="measure-secondary" type="button" onClick={() => void handleStartSweep('walk')}>
              Big room? Walk round instead
            </button>
          )}
          <button className="measure-secondary" type="button" onClick={handleCancel}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'review' && layout) {
    const span = layoutSpanMetres(layout);
    const maxSure = layout.pods.reduce((m, p) => Math.max(m, p.sureCm), 0);
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>
            {layout.pods.length} {layout.pods.length === 1 ? 'POD' : 'PODS'}
          </h1>
          <p>
            {layout.pods.length >= 2
              ? `${formatMetresHonest(span, maxSure)} across.`
              : 'One pod pinned.'}
          </p>
          <RoomMap layout={layout} />
          <input
            className="measure-name-input"
            type="text"
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
            placeholder="Tuesday gym"
            aria-label="Room name"
            maxLength={32}
          />
          {recordingPath && (
            <button className="measure-secondary" type="button" onClick={() => void sendRecording(recordingPath, logRef.current, layout).then(setSent)}>
              Send the recording
            </button>
          )}
          {sent && <p className="measure-rec-note">{sent}</p>}
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={() => handleSaveLayout(false)}>
            SAVE
          </button>
          <div className="measure-foot-row">
            <button
              className="measure-secondary"
              type="button"
              onClick={() => handleSaveLayout(true)}
            >
              Skip name
            </button>
            <button className="measure-secondary" type="button" onClick={() => setPhase('ready')}>
              Measure again
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---- Live sweeping camera view ----
  const activePod = sweepPodsRef.current[activeIndex];
  const totalCount = sweepPodsRef.current.length;
  const banner = trackingMessage(lastFrame);
  const isSim = Boolean(sessionRef.current?.isSimulated);

  return (
    <div className="measure-shell" data-solid="false">
      <header className="measure-head">
        <div>
          <div className="measure-count">
            {still ? (over ? totalCount : still.seen) : pinned.length} OF {totalCount}
          </div>
          <div className="measure-status-line">
            {still ? (over ? 'Got them. Hold still a moment' : still.stage === 'blinking' ? 'Hold still while each one blinks' : still.missed ? `Missed pod ${still.missed}. Try from higher up` : still.seen < totalCount ? 'Get every light in the picture' : still.steady ? 'Hold still' : 'Now hold still') : over ? 'Step back and look across them all' : activePod ? `Pod ${activePod.slot} is flashing` : statusNote || 'Finishing...'}
          </div>
        </div>
        <button className="measure-cancel" type="button" onClick={handleCancel}>
          Stop
        </button>
      </header>

      {banner && (
        <div className="measure-banner" data-tone={banner.warn ? 'warn' : 'info'}>
          {banner.text}
        </div>
      )}

      {/* The camera fills the screen behind the bars, so everything drawn on it is measured against the whole screen. */}
      <div className="measure-view">
        {isSim && (
          <>
            <div className="measure-sim-backdrop" />
            <div className="measure-sim-grid" />
          </>
        )}
        {marks.map((k) => <div key={k.key} className="measure-pin" data-kind={k.slot ? undefined : 'ring'} style={{ left: `${k.u * 100}%`, top: `${k.v * 100}%` }}>{k.slot && <strong>{k.slot}</strong>}</div>)}

        {/* Live camera peaks in simulator view so testers can see flashing pod vs lamp */}
        {isSim && !still &&
          lastFrame?.peaks.map((pk, idx) => (
            <div
              key={`pk-${idx}`}
              className="measure-pin"
              data-kind={pk.chroma > 0.4 ? 'flash' : 'lamp'}
              style={{ left: `${pk.u * 100}%`, top: `${pk.v * 100}%` }}
            >
              {pk.chroma > 0.4 && <strong>{activePod?.slot ?? ''}</strong>}
            </div>
          ))}

        {/* The gap from each pod to the next, laid on the floor like a tape */}
        {pinned.slice(1).map((b, i) => {
          const a = pinned[i];
          const from = projectedPins.find((t) => t.id === a.id && t.inFront);
          const to = projectedPins.find((t) => t.id === b.id && t.inFront);
          if (!from || !to) return null;
          return (
            <React.Fragment key={`gap-${b.id}`}>
              <svg className="measure-tape" viewBox="0 0 100 100" preserveAspectRatio="none">
                <line x1={from.u * 100} y1={from.v * 100} x2={to.u * 100} y2={to.v * 100} vectorEffect="non-scaling-stroke" />
              </svg>
              <b className="measure-gap" style={{ left: `${(from.u + to.u) * 50}%`, top: `${(from.v + to.v) * 50}%` }}>
                {gapText(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))}
              </b>
            </React.Fragment>
          );
        })}

        {/* Pinned pod markers projected onto live 3D camera */}
        {projectedPins
          .filter((pt) => pt.inFront)
          .map((pt) => {
            const p = pinned.find((item) => item.id === pt.id);
            if (!p) return null;
            return (
              <div
                key={pt.id}
                className="measure-pin"
                style={{ left: `${pt.u * 100}%`, top: `${pt.v * 100}%` }}
              >
                <strong>{p.slot}</strong>
              </div>
            );
          })}

      </div>

      <div className="measure-stage" onPointerDown={handleStageTap}>
        {showTapHint && (
          <div className="measure-tap-hint">Can&apos;t lock? Tap the flashing pod on screen</div>
        )}
      </div>

      <footer className="measure-foot">
        {isSim && (
          <label className="measure-sim-pan">
            <span>Turn phone</span>
            <input
              type="range"
              min={-75}
              max={75}
              value={simYawDeg}
              onChange={(e) => handleSimYawChange(Number(e.target.value))}
            />
          </label>
        )}
        <div className="measure-foot-row">
          {still && !over && (
            <button className="measure-secondary" type="button" onClick={() => void cleanupHardware().then(() => handleStartSweep('walk'))}>
              Walk round instead
            </button>
          )}
          {!over && !still && (
            <button className="measure-secondary" type="button" onClick={handleSkipPod}>
              Skip pod
            </button>
          )}
          {pinned.length >= 2 && !still && (
            <button
              className="measure-primary"
              type="button"
              onClick={() => void finishSweep(pinnedRef.current)}
            >
              DONE ({pinned.length})
            </button>
          )}
        </div>
      </footer>
    </div>
  );
}
