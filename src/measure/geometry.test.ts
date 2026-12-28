import { describe, expect, it } from 'vitest';
import type { SessionRecord } from '../domain/drills';
import {
  averageSightings,
  buildLayout,
  formatMetresHonest,
  layoutSpanMetres,
  layoutToWorld,
  metres,
  travelled,
} from './geometry';
import type { Layout, Sighting } from './types';

function makeRun(
  hits: Array<{ podId: string; atElapsedMs: number; outcome?: 'hit' | 'miss' | 'false_tap' }>
): SessionRecord {
  return {
    id: 'run-1',
    drillId: 'reflex-run',
    drillName: 'Reflex Run',
    mode: 'speed_reflex',
    athleteId: 'dayo',
    athleteName: 'Dayo',
    startedAt: 1000,
    finishedAt: 11000,
    podCount: 3,
    transportKind: 'virtual',
    hits: hits.map((h, idx) => ({
      id: `hit-${idx}`,
      round: 1,
      podId: h.podId,
      podSlot: idx + 1,
      podName: `Pod ${idx + 1}`,
      colorId: 'cyan',
      reactionMs: 320,
      hardwareTimed: true,
      atElapsedMs: h.atElapsedMs,
      outcome: h.outcome ?? 'hit',
    })),
    stats: {
      totalHits: hits.length,
      totalMisses: 0,
      totalFalseTaps: 0,
      accuracyPct: 100,
      avgMs: 320,
      fastestMs: 300,
      medianMs: 320,
      stdDevMs: 15,
      firstHalfAvgMs: 320,
      secondHalfAvgMs: 320,
      fatigueDeltaMs: 0,
      leftAvgMs: null,
      rightAvgMs: null,
      p1Hits: hits.length,
      p2Hits: 0,
      p1AvgMs: 320,
      p2AvgMs: null,
      maxSequence: hits.length,
      perPod: [],
    },
  };
}

describe('measure/geometry', () => {
  it('computes 3D straight-line metres between floor and wall pods', () => {
    const floorPod = { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 4 };
    const wallPod = { id: 'p2', slot: 2, x: 3, y: 4, z: 0, sureCm: 5 };
    expect(metres(floorPod, wallPod)).toBeCloseTo(5, 5);
  });

  it('computes travelled distance and speed across valid hits', () => {
    const layout: Layout = {
      id: 'l1',
      name: 'Gym',
      at: 1,
      pods: [
        { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 4 },
        { id: 'p2', slot: 2, x: 4, y: 0, z: 0, sureCm: 4 },
        { id: 'p3', slot: 3, x: 4, y: 0, z: 3, sureCm: 4 },
      ],
    };

    // p1 -> p2 (4m) -> p3 (3m) -> p1 (5m) = 12m over 6 seconds = 2 m/s
    const run = makeRun([
      { podId: 'p1', atElapsedMs: 1000 },
      { podId: 'p2', atElapsedMs: 3000 },
      { podId: 'p3', atElapsedMs: 4500 },
      { podId: 'p2', atElapsedMs: 5000, outcome: 'miss' }, // ignored
      { podId: 'p1', atElapsedMs: 7000 },
    ]);

    const res = travelled(run, layout);
    expect(res).toEqual({ metres: 12, perSecond: 2 });
  });

  it('returns null from travelled() when a hit pod is missing from the layout', () => {
    const layout: Layout = {
      id: 'l1',
      name: 'Gym',
      at: 1,
      pods: [
        { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 4 },
        { id: 'p2', slot: 2, x: 2, y: 0, z: 0, sureCm: 4 },
      ],
    };
    const run = makeRun([
      { podId: 'p1', atElapsedMs: 500 },
      { podId: 'p99', atElapsedMs: 2000 },
    ]);
    expect(travelled(run, layout)).toBeNull();
  });

  it('drops wild outliers and weights depth over instant placement in averageSightings()', () => {
    const sightings: Sighting[] = [
      { x: 1.01, y: 0.0, z: -2.02, source: 'depth', distM: 2.2, tMs: 100 },
      { x: 0.99, y: 0.01, z: -1.99, source: 'depth', distM: 2.2, tMs: 200 },
      { x: 1.0, y: -0.01, z: -2.0, source: 'plane', distM: 2.2, tMs: 300 },
      { x: 1.02, y: 0.0, z: -2.01, source: 'depth', distM: 2.2, tMs: 400 },
      { x: 1.18, y: 0.0, z: -2.18, source: 'instant', distM: 2.3, tMs: 500 },
      // Extreme mirror / wall bounce outlier 3 metres away!
      { x: 4.5, y: 1.2, z: -5.8, source: 'point', distM: 7.0, tMs: 600 },
    ];

    const avg = averageSightings(sightings);
    expect(avg).not.toBeNull();
    expect(avg!.x).toBeCloseTo(1.01, 1);
    expect(avg!.z).toBeCloseTo(-2.01, 1);
    expect(avg!.inlierCount).toBeLessThan(sightings.length);
    expect(avg!.sureCm).toBeGreaterThanOrEqual(2);
    expect(avg!.sureCm).toBeLessThan(15);
  });

  it('places Pod 1 at origin and rotates frame by starter yaw in buildLayout()', () => {
    // Starter faced +X (yaw = +pi/2 in ARCore where 0 looks along -Z)
    // A pod 3m ahead of starter is at world (3, 0, 0) -> should become (0, 0, -3) in Layout frame!
    // A pod 2m to starter's right is at world (0, 0, 2) -> should become (2, 0, 0) in Layout frame!
    const layout = buildLayout({
      id: 'l2',
      name: 'Court',
      at: 123,
      startYawRad: Math.PI / 2,
      rawPods: [
        { id: 'p1', slot: 1, x: 0, y: 0, z: 0, sureCm: 4 },
        { id: 'p2', slot: 2, x: 3, y: 0, z: 0, sureCm: 4 },
        { id: 'p3', slot: 3, x: 0, y: 0, z: 2, sureCm: 4 },
      ],
    });

    expect(layout.pods[0]).toMatchObject({ id: 'p1', x: 0, y: 0, z: 0 });
    expect(layout.pods[1].x).toBeCloseTo(0, 3);
    expect(layout.pods[1].z).toBeCloseTo(-3, 3);
    expect(layout.pods[2].x).toBeCloseTo(2, 3);
    expect(layout.pods[2].z).toBeCloseTo(0, 3);
    expect(layoutSpanMetres(layout)).toBeCloseTo(Math.hypot(2, 3), 2);

    // Round-trip back to world coordinates for Step 6 floor rings
    const worldP2 = layoutToWorld(layout.pods[1], { x: 10, y: 0, z: 5 }, Math.PI / 2);
    expect(worldP2.x).toBeCloseTo(13, 2);
    expect(worldP2.z).toBeCloseTo(5, 2);
  });

  it('formats distances honestly based on uncertainty', () => {
    expect(formatMetresHonest(4.12, 4)).toBe('4.1 m');
    expect(formatMetresHonest(4.12, 18)).toBe('4.0 m');
    expect(formatMetresHonest(4.36, 18)).toBe('4.5 m');
  });
});
