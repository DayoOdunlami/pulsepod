import { describe, expect, it } from 'vitest';
import {
  FLASH_STEPS_MS,
  PodFlashMatcher,
  correlateWithBleLag,
  flashStateAt,
} from './pattern';
import type { CameraPeak } from './types';

function driveFlashSchedule(
  durationMs: number,
  frameStepMs: number,
  bleLagMs: number,
  buildPeaks: (tMs: number, podActuallyOn: boolean) => CameraPeak[]
) {
  const matcher = new PodFlashMatcher();
  let t = 0;
  let stepIdx = 0;
  let nextToggle = 0;
  let commandedOn = false;
  const history: Array<{ tMs: number; on: boolean }> = [];

  for (t = 0; t <= durationMs; t += frameStepMs) {
    while (nextToggle <= t) {
      commandedOn = stepIdx % 2 === 0;
      matcher.recordCommand(nextToggle, commandedOn);
      history.push({ tMs: nextToggle, on: commandedOn });
      nextToggle += FLASH_STEPS_MS[stepIdx % FLASH_STEPS_MS.length];
      stepIdx++;
    }

    // Determine physical pod LED state after BLE lag
    let physicalOn = false;
    for (const h of history) {
      if (h.tMs <= t - bleLagMs) physicalOn = h.on;
      else break;
    }

    const match = matcher.ingestFrame(t, buildPeaks(t, physicalOn));
    if (match) return { match, lockedAtMs: t };
  }
  return { match: null, lockedAtMs: -1 };
}

describe('measure/pattern', () => {
  it('locks onto a flashing cyan pod despite 140ms BLE lag, warm lamp, and bright window', () => {
    const podPos = { x: 1.4, y: 0.0, z: -2.6 };
    const lampPos = { x: -1.1, y: 2.2, z: -2.4 };
    const windowPos = { x: 0.4, y: 1.7, z: -3.4 };

    const { match, lockedAtMs } = driveFlashSchedule(2600, 65, 140, (tMs, podOn) => {
      const peaks: CameraPeak[] = [
        // Constant warm tungsten lamp (brighter than pod, zero cyan chroma)
        { u: 0.2, v: 0.15, luma: 252, chroma: 0.01, world: lampPos, source: 'point', distM: 2.9 },
        // Constant daylight window
        { u: 0.65, v: 0.25, luma: 255, chroma: 0.03, world: windowPos, source: 'plane', distM: 3.6 },
      ];
      if (podOn) {
        // Simulate phone sweeping across screen (u moves with tMs) while ARCore world pos stays stable!
        peaks.push({
          u: 0.3 + (tMs / 3000) * 0.4,
          v: 0.72,
          luma: 220,
          chroma: 0.85,
          world: {
            x: podPos.x + Math.sin(tMs * 0.01) * 0.015,
            y: podPos.y,
            z: podPos.z + Math.cos(tMs * 0.01) * 0.015,
          },
          source: 'depth',
          distM: 2.95,
        });
      }
      return peaks;
    });

    expect(match).not.toBeNull();
    expect(lockedAtMs).toBeLessThan(2000);
    expect(match!.x).toBeCloseTo(podPos.x, 1);
    expect(match!.z).toBeCloseTo(podPos.z, 1);
    expect(match!.correlation).toBeGreaterThan(0.75);
    expect(match!.lagMs).toBeGreaterThanOrEqual(100);
    expect(match!.lagMs).toBeLessThanOrEqual(200);
  });

  it('never locks onto static lights or an unrelated flickering LED when the pod is not visible', () => {
    const { match } = driveFlashSchedule(2800, 65, 100, (tMs) => {
      const peaks: CameraPeak[] = [
        // Steady bright lamp
        { u: 0.3, v: 0.2, luma: 250, chroma: 0.02, world: { x: 0, y: 2, z: -2 }, source: 'plane', distM: 2.8 },
      ];
      // Unrelated 50% duty-cycle 500ms cyan decoration blinking on a different cadence
      if (Math.floor(tMs / 250) % 2 === 0) {
        peaks.push({
          u: 0.7,
          v: 0.5,
          luma: 210,
          chroma: 0.7,
          world: { x: 2.0, y: 0.5, z: -3.0 },
          source: 'plane',
          distM: 3.6,
        });
      }
      return peaks;
    });

    expect(match).toBeNull();
  });

  it('picks the real pod over a dimmer, noisier mirror reflection flashing in sync', () => {
    const realPos = { x: -0.8, y: 0.0, z: -2.0 };
    const mirrorPos = { x: -0.2, y: 0.05, z: -3.5 };

    const { match } = driveFlashSchedule(2600, 65, 100, (tMs, podOn) => {
      if (!podOn) return [];
      return [
        {
          u: 0.4,
          v: 0.75,
          luma: 235,
          chroma: 0.9,
          world: {
            x: realPos.x + Math.sin(tMs) * 0.01,
            y: realPos.y,
            z: realPos.z + Math.cos(tMs) * 0.01,
          },
          source: 'depth',
          distM: 2.15,
        },
        // Mirror reflection: dimmer, weaker chroma, noisier depth/instant placement
        {
          u: 0.52,
          v: 0.62,
          luma: 145,
          chroma: 0.36,
          world: {
            x: mirrorPos.x + Math.sin(tMs * 1.7) * 0.14,
            y: mirrorPos.y,
            z: mirrorPos.z + Math.cos(tMs * 1.3) * 0.14,
          },
          source: 'instant',
          distM: 3.6,
        },
      ];
    });

    expect(match).not.toBeNull();
    expect(match!.x).toBeCloseTo(realPos.x, 1);
    expect(match!.z).toBeCloseTo(realPos.z, 1);
  });

  it('flashStateAt alternates on and off asymmetrically', () => {
    expect(flashStateAt(0)).toBe(true);
    expect(flashStateAt(210)).toBe(false);
    expect(flashStateAt(400)).toBe(true);
    expect(flashStateAt(680)).toBe(false);
  });

  it('correlateWithBleLag returns zero correlation for a flat constant signal', () => {
    const commands = [
      { tMs: 0, on: true },
      { tMs: 200, on: false },
      { tMs: 350, on: true },
      { tMs: 650, on: false },
    ];
    const samples = Array.from({ length: 12 }, (_, i) => ({
      tMs: i * 65,
      signal: 0.95,
      chroma: 0.02,
    }));
    const res = correlateWithBleLag(samples, commands);
    expect(res.ncc).toBe(0);
  });
});
