import { describe, expect, it } from 'vitest';
import type { PodState } from '../ble/types';
import { canMeasure, createMeasureSession } from './bridge';
import { buildLayout, metres } from './geometry';
import { FLASH_STEPS_MS, PodFlashMatcher } from './pattern';

function makeSimPods(count: number): PodState[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `sim-pod-${i + 1}`,
    slot: i + 1,
    name: `Pod ${i + 1}`,
    connected: true,
    authenticated: true,
    battery: 92,
    rssi: -55,
    activeColor: null,
    activeColorId: null,
    autoOffOnTap: false,
    litAtMs: null,
    lastTapAtMs: null,
    lastReactionMs: null,
    manufacturerHex: null,
    authHex: null,
    isVirtual: true,
  }));
}

describe('measure/bridge simulated 6-pod sweep', () => {
  it('canMeasure resolves cleanly in non-native simulator environment', async () => {
    const res = await canMeasure();
    expect(['yes', 'needs-install', 'no']).toContain(res);
  });

  it('finds all 6 simulated pods (including wall pod) within 5 cm of ground truth despite lamp, window & mirror', async () => {
    const pods = makeSimPods(6);
    const session = createMeasureSession(pods);
    expect(session.isSimulated).toBe(true);
    const truth = session.getSimWorldPods!();

    const pinned: Array<{ id: string; slot: number; x: number; y: number; z: number; sureCm: number }> = [];

    await session.start();
    try {
      for (const pod of pods) {
        const matcher = new PodFlashMatcher();
        // Aim phone loosely toward each pod's quadrant
        const tp = truth.find((t) => t.id === pod.id)!;
        let aimYaw = 0; // turning also steps the pretend phone sideways, so settle on the angle
        for (let k = 0; k < 40; k++) aimYaw = (aimYaw + Math.atan2(tp.pos.x - Math.sin(aimYaw) * 1.1, -(tp.pos.z - 1.1))) / 2;
        session.setSimYaw!(aimYaw);

        const match = await new Promise<{ x: number; y: number; z: number; sureCm: number }>((resolve, reject) => {
          let stepIdx = 0;
          let timer: ReturnType<typeof setTimeout> | null = null;
          const timeout = setTimeout(() => {
            if (timer) clearTimeout(timer);
            unsub();
            reject(new Error(`Timed out locking ${pod.id}`));
          }, 4000);

          const unsub = session.onFrame((ev) => {
            const locked = matcher.ingestFrame(ev.tMs, ev.peaks);
            if (locked) {
              clearTimeout(timeout);
              if (timer) clearTimeout(timer);
              session.setSimPodLit!(null);
              unsub();
              resolve(locked);
            }
          });

          const tick = () => {
            const on = stepIdx % 2 === 0;
            const dur = FLASH_STEPS_MS[stepIdx % FLASH_STEPS_MS.length];
            stepIdx = (stepIdx + 1) % FLASH_STEPS_MS.length;
            matcher.recordCommand(Date.now(), on);
            session.setSimPodLit!(on ? pod.id : null);
            timer = setTimeout(tick, dur);
          };
          tick();
        });

        pinned.push({ id: pod.id, slot: pod.slot, ...match });
      }
    } finally {
      await session.stop();
    }

    expect(pinned).toHaveLength(6);
    const layout = buildLayout({
      id: 'sim-layout',
      name: 'Living room',
      at: Date.now(),
      startYawRad: 0,
      rawPods: pinned,
    });

    // Verify pairwise distances match ground truth within 5 cm (brief pass criterion!)
    for (let i = 0; i < truth.length; i++) {
      for (let j = i + 1; j < truth.length; j++) {
        const trueDist = Math.hypot(
          truth[i].pos.x - truth[j].pos.x,
          truth[i].pos.y - truth[j].pos.y,
          truth[i].pos.z - truth[j].pos.z
        );
        const measuredDist = metres(layout.pods[i], layout.pods[j]);
        expect(Math.abs(measuredDist - trueDist)).toBeLessThan(0.05);
      }
    }
  }, 20000);

  it('supports 1-tap manual fallback hitTestScreen on floor and pod', async () => {
    const pods = makeSimPods(2);
    const session = createMeasureSession(pods);
    await session.start();
    try {
      const hit = await session.hitTestScreen(0.5, 0.72);
      expect(hit.hit).toBe(true);
      expect(hit.source).toBe('manual');
      expect(typeof hit.x).toBe('number');
      expect(typeof hit.z).toBe('number');
    } finally {
      await session.stop();
    }
  });
});
