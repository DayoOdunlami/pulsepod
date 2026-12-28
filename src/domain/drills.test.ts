import { describe, expect, it } from 'vitest';
import { computeSessionStats, type HitRecord } from './drills';

function makeHit(slot: number, reactionMs: number, idx: number): HitRecord {
  return {
    id: `h-${idx}`,
    round: 1,
    podId: `pod-${slot}`,
    podSlot: slot,
    podName: `Pod ${slot}`,
    colorId: 'cyan',
    outcome: 'hit',
    reactionMs,
    hardwareTimed: true,
    atElapsedMs: idx * 1000,
  };
}

describe('Session coaching analytics', () => {
  it('computes first-half vs second-half fatigue split and left vs right symmetry', () => {
    const hits: HitRecord[] = [
      makeHit(1, 250, 1), // Left, 1st half
      makeHit(2, 270, 2), // Left, 1st half
      makeHit(5, 330, 3), // Right, 2nd half
      makeHit(6, 350, 4), // Right, 2nd half
    ];

    const stats = computeSessionStats(hits);
    expect(stats.totalHits).toBe(4);
    expect(stats.avgMs).toBe(300);
    expect(stats.fastestMs).toBe(250);
    expect(stats.firstHalfAvgMs).toBe(260);
    expect(stats.secondHalfAvgMs).toBe(340);
    expect(stats.fatigueDeltaMs).toBe(80);
    expect(stats.leftAvgMs).toBe(260);
    expect(stats.rightAvgMs).toBe(340);
    expect(stats.accuracyPct).toBe(100);
  });
});
