import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { podManager } from '../ble/PodManager';
import { POD_COLORS, type RGB } from '../ble/protocol';
import type { PodState } from '../ble/types';
import { say } from '../ui/settings';
import {
  createMeasureSession,
  ensureMeasureReady,
  type MeasureSessionHandle,
  type TrackedTargetInput,
} from './bridge';
import { formatMetresHonest, layoutToWorld } from './geometry';
import { FLASH_STEPS_MS, PodFlashMatcher } from './pattern';
import type { CameraFrameEvent, Layout, ProjectedTarget, Vec3 } from './types';
import './measure.css';

export interface GuideRoomProps {
  layout: Layout;
  pods: PodState[];
  onDone: () => void;
  onCancel: () => void;
}

type GuidePhase = 'ready' | 'find-pod-1' | 'placing' | 'done' | 'error';

function dimCyanRgb(): RGB {
  const b = Math.max(0.25, podManager.getBrightness());
  const factor = Math.min(1, 0.42 / b);
  return {
    r: Math.round(POD_COLORS.cyan.rgb.r * factor),
    g: Math.round(POD_COLORS.cyan.rgb.g * factor),
    b: Math.round(POD_COLORS.cyan.rgb.b * factor),
  };
}

/**
 * Step 6: "Set up Tuesday gym".
 * Finds Pod 1 in today's room, projects flat floor rings at each saved pod's exact metres,
 * and talks the user in ("Closer", "That's it") as they drop the rest of the pods.
 */
export function GuideRoom({ layout, pods, onDone, onCancel: cancelled }: GuideRoomProps): React.JSX.Element {
  // The parent draws again on every flash. A new onCancel each time must not restart the camera.
  const cancelRef = useRef(cancelled);
  cancelRef.current = cancelled;
  const onCancel = useCallback(() => cancelRef.current(), []);
  const steadyRef = useRef(0);
  const connected = useMemo(
    () => [...pods].filter((p) => p.connected).sort((a, b) => a.slot - b.slot),
    [pods]
  );

  const [phase, setPhase] = useState<GuidePhase>('ready');
  const [placedSlots, setPlacedSlots] = useState<number[]>([]);
  const [projected, setProjected] = useState<ProjectedTarget[]>([]);
  const [lastFrame, setLastFrame] = useState<CameraFrameEvent | null>(null);
  const [activeSlotIndex, setActiveSlotIndex] = useState(1);
  const [distanceNote, setDistanceNote] = useState('');
  const [simYawDeg, setSimYawDeg] = useState(0);

  const sessionRef = useRef<MeasureSessionHandle | null>(null);
  const matcherRef = useRef(new PodFlashMatcher());
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<GuidePhase>('ready');
  const worldTargetsRef = useRef<Array<{ slot: number; id: string; pos: Vec3 }>>([]);
  const activeIdxRef = useRef(1);
  const lastCueRef = useRef<'none' | 'closer' | 'done'>('none');
  const placedRef = useRef<number[]>([]);

  phaseRef.current = phase;
  activeIdxRef.current = activeSlotIndex;
  placedRef.current = placedSlots;

  const stopFlashing = useCallback(() => {
    if (flashTimerRef.current) {
      clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    sessionRef.current?.setSimPodLit?.(null);
  }, []);

  const cleanup = useCallback(async () => {
    stopFlashing();
    document.documentElement.classList.remove('lumo-measure-live');
    await podManager.turnOffAll().catch(() => {});
    const sess = sessionRef.current;
    sessionRef.current = null;
    if (sess) {
      await sess.stop().catch(() => {});
    }
  }, [stopFlashing]);

  useEffect(() => {
    let alive = true;
    let backSub: { remove: () => Promise<void> } | null = null;
    if (Capacitor.isNativePlatform()) {
      void CapApp.addListener('backButton', () => {
        void cleanup().then(() => onCancel());
      }).then((h) => {
        if (!alive) void h.remove();
        else backSub = h;
      });
    }
    return () => {
      alive = false;
      void backSub?.remove().catch(() => {});
      void cleanup();
    };
  }, [cleanup, onCancel]);

  const startFlashingId = useCallback(
    (podId: string) => {
      stopFlashing();
      matcherRef.current.reset();
      let stepIdx = 0;
      const cyan = dimCyanRgb();
      const tick = () => {
        if (phaseRef.current !== 'find-pod-1' && phaseRef.current !== 'placing') return;
        const on = stepIdx % 2 === 0;
        const duration = FLASH_STEPS_MS[stepIdx % FLASH_STEPS_MS.length];
        stepIdx = (stepIdx + 1) % FLASH_STEPS_MS.length;
        matcherRef.current.recordCommand(Date.now(), on);
        if (on) {
          sessionRef.current?.setSimPodLit?.(podId);
          void podManager.setColor(podId, cyan, 'cyan', false).catch(() => {});
        } else {
          sessionRef.current?.setSimPodLit?.(null);
          void podManager.turnOff(podId).catch(() => {});
        }
        flashTimerRef.current = setTimeout(tick, duration);
      };
      void podManager.turnOffAll().catch(() => {}).finally(() => tick());
    },
    [stopFlashing]
  );

  const lockOriginPod1 = useCallback(
    (originWorld: Vec3, roomYawRad: number) => {
      stopFlashing();
      const sortedLayout = [...layout.pods].sort((a, b) => a.slot - b.slot);
      const mapped = sortedLayout.map((lp) => ({
        slot: lp.slot,
        id: lp.id,
        pos: layoutToWorld(lp, originWorld, roomYawRad),
      }));
      worldTargetsRef.current = mapped;

      const tracked: TrackedTargetInput[] = mapped.map((m) => ({
        id: String(m.slot),
        x: m.pos.x,
        y: m.pos.y,
        z: m.pos.z,
      }));
      void sessionRef.current?.setTrackedTargets(tracked);

      const firstSlot = sortedLayout[0]?.slot ?? 1;
      setPlacedSlots([firstSlot]);
      placedRef.current = [firstSlot];

      if (mapped.length <= 1) {
        say("That's it. All pods set.");
        void cleanup().then(() => setPhase('done'));
        return;
      }

      phaseRef.current = 'placing';
      setPhase('placing');
      setActiveSlotIndex(1);
      activeIdxRef.current = 1;
      lastCueRef.current = 'none';
      const nextTarget = mapped[1];
      const livePod = connected.find((p) => p.slot === nextTarget.slot);
      if (livePod) {
        startFlashingId(livePod.id);
      }
      say(`Pod one set. Now drop pod ${nextTarget.slot} in the ring.`);
    },
    [cleanup, connected, layout.pods, startFlashingId, stopFlashing]
  );

  const markCurrentPlaced = useCallback(() => {
    const targets = worldTargetsRef.current;
    const curr = targets[activeIdxRef.current];
    if (!curr) return;

    const nextPlaced = [...placedRef.current, curr.slot];
    placedRef.current = nextPlaced;
    setPlacedSlots(nextPlaced);
    lastCueRef.current = 'none';
    setDistanceNote('');

    const nextIdx = activeIdxRef.current + 1;
    if (nextIdx >= targets.length) {
      say("That's it. All pods ready.");
      void cleanup().then(() => setPhase('done'));
      return;
    }

    activeIdxRef.current = nextIdx;
    setActiveSlotIndex(nextIdx);
    const nextTarget = targets[nextIdx];
    const livePod = connected.find((p) => p.slot === nextTarget.slot);
    if (livePod) {
      startFlashingId(livePod.id);
    }
    say(`That's it. Now pod ${nextTarget.slot}.`);
  }, [cleanup, connected, startFlashingId]);

  const handleStart = async () => {
    const ready = await ensureMeasureReady();
    if (!ready.ready) {
      setPhase('error');
      return;
    }

    const sess = createMeasureSession(connected);
    sessionRef.current = sess;

    sess.onInterrupted(() => {
      void cleanup().then(() => onCancel());
    });

    sess.onFrame((ev) => {
      setLastFrame(ev);
      if (ev.projected) setProjected(ev.projected);
      if (ev.tracking !== 'tracking') return;

      if (phaseRef.current === 'find-pod-1') {
        const match = matcherRef.current.ingestFrame(ev.tMs, ev.peaks);
        if (match) {
          lockOriginPod1({ x: match.x, y: match.y, z: match.z }, ev.camera?.yaw ?? 0);
        }
        return;
      }

      if (phaseRef.current === 'placing') {
        const currTarget = worldTargetsRef.current[activeIdxRef.current];
        if (!currTarget) return;
        // Check if any bright cyan peak is close to the target ring in 3D space
        const cyanPeak = ev.peaks.find((pk) => pk.chroma > 0.45 && pk.world);
        if (cyanPeak?.world) {
          const errM = Math.hypot(
            cyanPeak.world.x - currTarget.pos.x,
            cyanPeak.world.y - currTarget.pos.y,
            cyanPeak.world.z - currTarget.pos.z
          );
          setDistanceNote(`${formatMetresHonest(errM)} from spot`);
          // Close, and staying there: a pod carried past the ring is not a pod put down.
          steadyRef.current = errM <= 0.12 ? steadyRef.current + 1 : 0;
          if (steadyRef.current >= 6 && lastCueRef.current !== 'done') {
            steadyRef.current = 0;
            lastCueRef.current = 'done';
            markCurrentPlaced();
          } else if (errM <= 0.9 && lastCueRef.current === 'none') {
            lastCueRef.current = 'closer';
            say('Closer');
          }
        }
      }
    });

    try {
      await sess.start({});
      if (!sess.isSimulated) {
        document.documentElement.classList.add('lumo-measure-live');
      }
      phaseRef.current = 'find-pod-1';
      setPhase('find-pod-1');
      const pod1 = connected.find((p) => p.slot === 1) ?? connected[0];
      if (pod1) {
        startFlashingId(pod1.id);
      }
      say('Put pod one down and look at it.');
    } catch {
      await cleanup();
      setPhase('error');
    }
  };

  const handleTapStage = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== 'find-pod-1') return;
    const sess = sessionRef.current;
    if (!sess) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const hit = await sess.hitTestScreen(u, v).catch(() => ({ hit: false as const }));
    if (hit.hit && hit.x != null && hit.y != null && hit.z != null) {
      lockOriginPod1({ x: hit.x, y: hit.y, z: hit.z }, lastFrame?.camera?.yaw ?? 0);
    }
  };

  const handleCancel = () => {
    void cleanup().then(() => onCancel());
  };

  if (phase === 'ready') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>SET UP {layout.name.toUpperCase()}</h1>
          <p>
            Put pod one down, then stand facing the way you will play. Lumo will show rings on the floor for the other{' '}
            {Math.max(0, layout.pods.length - 1)} pods.
          </p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={() => void handleStart()}>
            START
          </button>
          <button className="measure-secondary" type="button" onClick={handleCancel}>
            Back
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'done') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>ALL SET</h1>
          <p>{layout.name} is ready to play.</p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={onDone}>
            PLAY
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'error') {
    return (
      <div className="measure-shell" data-solid="true">
        <div className="measure-poster">
          <h1>CAN&apos;T GUIDE HERE</h1>
          <p>Camera setup isn&apos;t available right now. Place your pods by eye and play.</p>
          <div className="measure-spacer" />
          <button className="measure-primary" type="button" onClick={handleCancel}>
            BACK
          </button>
        </div>
      </div>
    );
  }

  const isSim = Boolean(sessionRef.current?.isSimulated);
  const currentTarget = worldTargetsRef.current[activeSlotIndex];

  return (
    <div className="measure-shell" data-solid="false">
      <header className="measure-head">
        <div>
          <div className="measure-count">
            {phase === 'find-pod-1'
              ? 'FIND POD 1'
              : `DROP POD ${currentTarget?.slot ?? ''}`}
          </div>
          <div className="measure-status-line">
            {phase === 'find-pod-1'
              ? 'Point at pod 1, or tap it on screen'
              : distanceNote || `${placedSlots.length} of ${layout.pods.length} placed`}
          </div>
        </div>
        <button className="measure-cancel" type="button" onClick={handleCancel}>
          Stop
        </button>
      </header>

      <div className="measure-stage" onPointerDown={handleTapStage}>
        {isSim && (
          <>
            <div className="measure-sim-backdrop" />
            <div className="measure-sim-grid" />
          </>
        )}

        {projected
          .filter((pt) => pt.inFront)
          .map((pt) => {
            const slotNum = Number(pt.id);
            const placed = placedSlots.includes(slotNum);
            return (
              <div
                key={pt.id}
                className="measure-ring"
                data-placed={placed ? 'true' : 'false'}
                style={{ left: `${pt.u * 100}%`, top: `${pt.v * 100}%` }}
              >
                <strong>{slotNum}</strong>
                <small>{placed ? 'SET' : formatMetresHonest(pt.distM)}</small>
              </div>
            );
          })}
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
              onChange={(e) => {
                const deg = Number(e.target.value);
                setSimYawDeg(deg);
                sessionRef.current?.setSimYaw?.((deg * Math.PI) / 180);
              }}
            />
          </label>
        )}
        {phase === 'placing' && (
          <button className="measure-primary" type="button" onClick={markCurrentPlaced}>
            POD {currentTarget?.slot ?? ''} PLACED
          </button>
        )}
      </footer>
    </div>
  );
}
