import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PodState } from '../ble/types';
import type {
  CameraFrameEvent,
  CameraPeak,
  HitSource,
  MeasureSupport,
  ProjectedTarget,
  Vec3,
} from './types';

export interface StartSessionOptions {
  record?: boolean;
  playbackUri?: string;
}

export interface StartSessionResult {
  started: boolean;
  depthSupported: boolean;
  recordingPath?: string;
}

export interface StopSessionResult {
  stopped: boolean;
  recordingPath?: string;
}

export interface ManualHitResult {
  hit: boolean;
  x?: number;
  y?: number;
  z?: number;
  source?: HitSource;
  distM?: number;
}

export interface TrackedTargetInput {
  id: string;
  x: number;
  y: number;
  z: number;
}

interface RoomMeasureNativePlugin {
  canMeasure(): Promise<{ support: MeasureSupport }>;
  ensureReady(): Promise<{ ready: boolean; reason?: string }>;
  startSession(options?: StartSessionOptions): Promise<StartSessionResult>;
  stopSession(): Promise<StopSessionResult>;
  setTrackedTargets(options: { targets: TrackedTargetInput[] }): Promise<void>;
  hitTestScreen(options: { u: number; v: number }): Promise<ManualHitResult>;
  addListener(
    eventName: 'frame',
    listenerFunc: (event: CameraFrameEvent) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'interrupted',
    listenerFunc: (event: { reason: string }) => void
  ): Promise<PluginListenerHandle>;
}

const RoomMeasureNative = registerPlugin<RoomMeasureNativePlugin>('RoomMeasure');

export function isNativeMeasureAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/**
 * Brief contract: checks whether this device can measure a room.
 * - On Android: queries ARCore availability ('yes' | 'needs-install' | 'no').
 * - On web/browser (simulator mode): returns 'yes' if simulator mode is active so
 *   the flow can be tested without real hardware, otherwise 'no'.
 */
export async function canMeasure(): Promise<MeasureSupport> {
  if (!Capacitor.isNativePlatform()) {
    return 'yes';
  }
  if (Capacitor.getPlatform() !== 'android') {
    return 'no';
  }
  try {
    const res = await RoomMeasureNative.canMeasure();
    if (res?.support === 'yes' || res?.support === 'needs-install' || res?.support === 'no') {
      return res.support;
    }
    return 'no';
  } catch {
    return 'no';
  }
}

export async function ensureMeasureReady(): Promise<{ ready: boolean; reason?: string }> {
  if (!isNativeMeasureAvailable()) {
    return { ready: true };
  }
  try {
    return await RoomMeasureNative.ensureReady();
  } catch {
    return { ready: false, reason: 'error' };
  }
}

export interface MeasureSessionHandle {
  isSimulated: boolean;
  start(options?: StartSessionOptions): Promise<StartSessionResult>;
  stop(): Promise<StopSessionResult>;
  setTrackedTargets(targets: TrackedTargetInput[]): Promise<void>;
  hitTestScreen(u: number, v: number): Promise<ManualHitResult>;
  onFrame(cb: (ev: CameraFrameEvent) => void): () => void;
  onInterrupted(cb: (reason: string) => void): () => void;
  /** Simulator-only helper: pan virtual phone camera yaw in radians. */
  setSimYaw?(yawRad: number): void;
  /** Simulator-only helper: notify simulator which pod id is currently lit (with BLE delay). */
  setSimPodLit?(podId: string | null): void;
  /** Simulator-only helper: pods found already, kept steadily lit. */
  setSimStandBack?(): void;
  /** Pods kept alight, in the pretend camera. */
  setSimBeacons?(ids: string[]): void;
  /** Simulator-only helper: returns true world layout of simulated pods for test/UI rendering. */
  getSimWorldPods?(): Array<{ id: string; slot: number; pos: Vec3; onWall: boolean }>;
}

/**
 * Creates a live camera session handle — uses ARCore native plugin on Android,
 * or a realistic 3D simulated room (6 pods including a wall pod, plus a constant lamp,
 * daylight window, mirror reflection, and BLE lag) in desktop/web browsers.
 */
export function createMeasureSession(pods: PodState[]): MeasureSessionHandle {
  if (isNativeMeasureAvailable()) {
    return createNativeSession();
  }
  return createSimulatedSession(pods);
}

function createNativeSession(): MeasureSessionHandle {
  const frameCbs = new Set<(ev: CameraFrameEvent) => void>();
  const interruptCbs = new Set<(reason: string) => void>();
  let frameSub: PluginListenerHandle | null = null;
  let intSub: PluginListenerHandle | null = null;

  return {
    isSimulated: false,
    async start(options?: StartSessionOptions) {
      frameSub = await RoomMeasureNative.addListener('frame', (ev) => {
        for (const cb of frameCbs) cb(ev);
      });
      intSub = await RoomMeasureNative.addListener('interrupted', (ev) => {
        for (const cb of interruptCbs) cb(ev.reason || 'paused');
      });
      return RoomMeasureNative.startSession(options ?? {});
    },
    async stop() {
      await frameSub?.remove().catch(() => {});
      await intSub?.remove().catch(() => {});
      frameSub = null;
      intSub = null;
      return RoomMeasureNative.stopSession();
    },
    async setTrackedTargets(targets: TrackedTargetInput[]) {
      await RoomMeasureNative.setTrackedTargets({ targets }).catch(() => {});
    },
    async hitTestScreen(u: number, v: number) {
      return RoomMeasureNative.hitTestScreen({ u, v });
    },
    onFrame(cb) {
      frameCbs.add(cb);
      return () => frameCbs.delete(cb);
    },
    onInterrupted(cb) {
      interruptCbs.add(cb);
      return () => interruptCbs.delete(cb);
    },
  };
}

/**
 * 3D simulated room for testing the full flash-pattern matcher, projection, and UI in browsers.
 * Includes floor pods, a wall-mounted pod, a steady warm lamp, a bright window, and a mirror reflection.
 */
function createSimulatedSession(pods: PodState[]): MeasureSessionHandle {
  // Default 4.2m x 3.0m gym setup; pod 6 is mounted on a wall at y = 1.35m
  const presetPositions: Array<{ pos: Vec3; onWall: boolean }> = [
    { pos: { x: -1.4, y: 0.0, z: -2.2 }, onWall: false },
    { pos: { x: 0.1, y: 0.0, z: -2.6 }, onWall: false },
    { pos: { x: 1.6, y: 0.0, z: -2.1 }, onWall: false },
    { pos: { x: 1.9, y: 0.0, z: -0.4 }, onWall: false },
    { pos: { x: -1.6, y: 0.0, z: -0.5 }, onWall: false },
    { pos: { x: 0.0, y: 1.35, z: -3.2 }, onWall: true },
  ];

  const simPods = pods.map((p, idx) => {
    const preset = presetPositions[idx % presetPositions.length];
    return { id: p.id, slot: p.slot, pos: { ...preset.pos }, onWall: preset.onWall };
  });

  // Distractors: constant warm lamp + daylight window
  const lampPos: Vec3 = { x: -0.9, y: 2.1, z: -2.5 };
  const windowPos: Vec3 = { x: 1.2, y: 1.8, z: -3.1 };

  const frameCbs = new Set<(ev: CameraFrameEvent) => void>();
  const interruptCbs = new Set<(reason: string) => void>();
  let timer: ReturnType<typeof setInterval> | null = null;
  let targets: TrackedTargetInput[] = [];
  let beacons: string[] = [];
  let yaw = 0; // camera looking down -Z at 0 rad
  let litPodId: string | null = null;
  let delayedLitPodId: string | null = null;
  let lagTimeout: ReturnType<typeof setTimeout> | null = null;
  const camPos: Vec3 = { x: 0, y: 1.45, z: 1.1 };

  const project = (pt: Vec3): { u: number; v: number; inFront: boolean; distM: number } => {
    const dx = pt.x - camPos.x;
    const dy = pt.y - camPos.y;
    const dz = pt.z - camPos.z;
    // Rotate world point into camera local space (camera forward = -Z at yaw=0)
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const cx = dx * cos + dz * sin;
    const cz = -dx * sin + dz * cos;
    const cy = dy;
    const depth = -cz;
    const distM = Math.hypot(dx, dy, dz);
    if (depth <= 0.25) {
      return { u: 0.5, v: 0.5, inFront: false, distM };
    }
    // ~62 deg horizontal FOV, ~78 deg vertical FOV (portrait phone)
    const u = 0.5 + (cx / depth) * 0.82;
    const v = 0.5 - (cy / depth) * 0.62;
    return { u, v, inFront: u >= 0.02 && u <= 0.98 && v >= 0.02 && v <= 0.98, distM };
  };

  const jitter = (scale: number) => (Math.random() - 0.5) * 2 * scale;

  return {
    isSimulated: true,
    async start() {
      if (timer) clearInterval(timer);
      timer = setInterval(() => {
        const tMs = Date.now();
        const peaks: CameraPeak[] = [];

        // Steady warm lamp (high luma, near-zero cyan chroma)
        const lampP = project(lampPos);
        if (lampP.inFront) {
          peaks.push({
            u: lampP.u,
            v: lampP.v,
            luma: 245,
            chroma: 0.02,
            world: { ...lampPos },
            source: 'point',
            distM: lampP.distM,
          });
        }

        // Steady daylight window (high luma, neutral chroma)
        const winP = project(windowPos);
        if (winP.inFront) {
          peaks.push({
            u: winP.u,
            v: winP.v,
            luma: 250,
            chroma: 0.04,
            world: { ...windowPos },
            source: 'plane',
            distM: winP.distM,
          });
        }

        // Currently lit cyan pod + realistic depth noise (~2cm)
        if (delayedLitPodId) {
          const pod = simPods.find((s) => s.id === delayedLitPodId);
          if (pod) {
            const pp = project(pod.pos);
            if (pp.inFront) {
              peaks.push({
                u: pp.u,
                v: pp.v,
                luma: 230,
                chroma: 0.88,
                world: {
                  x: pod.pos.x + jitter(0.018),
                  y: pod.pos.y + jitter(0.012),
                  z: pod.pos.z + jitter(0.02),
                },
                source: 'depth',
                distM: pp.distM,
              });

              // Dimmer mirror bounce 0.9m behind the real pod with weaker chroma & higher noise
              const mirrorPos: Vec3 = { x: pod.pos.x + 0.55, y: pod.pos.y + 0.05, z: pod.pos.z - 0.9 };
              const mp = project(mirrorPos);
              if (mp.inFront) {
                peaks.push({
                  u: mp.u,
                  v: mp.v,
                  luma: 150,
                  chroma: 0.34,
                  world: {
                    x: mirrorPos.x + jitter(0.12),
                    y: mirrorPos.y + jitter(0.08),
                    z: mirrorPos.z + jitter(0.14),
                  },
                  source: 'instant',
                  distM: mp.distM,
                });
              }
            }
          }
        }

        for (const pod of simPods) {
          const pp = project(pod.pos);
          if (!beacons.includes(pod.id) || pod.id === delayedLitPodId || !pp.inFront) continue;
          peaks.push({ u: pp.u, v: pp.v, luma: 225, chroma: 0.85, source: 'depth', distM: pp.distM, world: { x: pod.pos.x + jitter(0.018), y: pod.pos.y + jitter(0.012), z: pod.pos.z + jitter(0.02) } });
        }

        const projected: ProjectedTarget[] = targets.map((t) => {
          const p = project(t);
          return { id: t.id, u: p.u, v: p.v, inFront: p.inFront, distM: p.distM };
        });

        const ev: CameraFrameEvent = {
          tMs,
          tracking: 'tracking',
          reason: 'none',
          camera: { x: camPos.x, y: camPos.y, z: camPos.z, yaw },
          // Like the real one: the bluest and brightest first, and six at most.
          peaks: peaks.sort((a, b) => b.luma * (0.25 + 0.75 * b.chroma) - a.luma * (0.25 + 0.75 * a.chroma)).slice(0, 6),
          projected,
        };
        for (const cb of frameCbs) cb(ev);
      }, 65);
      return { started: true, depthSupported: true };
    },
    async stop() {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (lagTimeout) {
        clearTimeout(lagTimeout);
        lagTimeout = null;
      }
      return { stopped: true };
    },
    async setTrackedTargets(next) {
      targets = next;
    },
    async hitTestScreen(u, v) {
      // Find closest simulated pod to tap or project onto floor y=0
      let closest: { pos: Vec3; distM: number; screenD: number } | null = null;
      for (const sp of simPods) {
        const p = project(sp.pos);
        if (!p.inFront) continue;
        const sd = Math.hypot(p.u - u, p.v - v);
        if (sd < 0.14 && (!closest || sd < closest.screenD)) {
          closest = { pos: sp.pos, distM: p.distM, screenD: sd };
        }
      }
      if (closest) {
        return {
          hit: true,
          x: closest.pos.x,
          y: closest.pos.y,
          z: closest.pos.z,
          source: 'manual',
          distM: closest.distM,
        };
      }
      // Otherwise intersect ray with floor plane y=0
      const ndcX = (u - 0.5) / 0.82;
      const ndcY = (0.5 - v) / 0.62;
      if (ndcY >= -0.05) {
        return { hit: false };
      }
      const depth = -camPos.y / ndcY;
      const clampedDepth = Math.min(8, Math.max(0.6, depth));
      const localX = ndcX * clampedDepth;
      const localZ = -clampedDepth;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const wx = camPos.x + (localX * cos - localZ * sin);
      const wz = camPos.z + (localX * sin + localZ * cos);
      return {
        hit: true,
        x: Math.round(wx * 1000) / 1000,
        y: 0,
        z: Math.round(wz * 1000) / 1000,
        source: 'manual',
        distM: Math.hypot(wx - camPos.x, camPos.y, wz - camPos.z),
      };
    },
    onFrame(cb) {
      frameCbs.add(cb);
      return () => frameCbs.delete(cb);
    },
    onInterrupted(cb) {
      interruptCbs.add(cb);
      return () => interruptCbs.delete(cb);
    },
    setSimYaw(nextYaw) {
      yaw = nextYaw;
      camPos.x = Math.sin(nextYaw) * 1.1; // turning also takes a step, as it does in a real room
    },
    setSimStandBack() {
      Object.assign(camPos, { x: 0, y: 1.45, z: 4.6 });
      yaw = 0;
    },
    setSimPodLit(podId) {
      if (litPodId === podId) return;
      litPodId = podId;
      if (lagTimeout) clearTimeout(lagTimeout);
      // Simulate realistic 60-120ms Android BLE write lag
      const lagMs = 60 + Math.floor(Math.random() * 60);
      const target = podId;
      lagTimeout = setTimeout(() => {
        delayedLitPodId = target;
      }, lagMs);
    },
    setSimBeacons(ids) {
      beacons = ids;
    },
    getSimWorldPods() {
      return simPods;
    },
  };
}
