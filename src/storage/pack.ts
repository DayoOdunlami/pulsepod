import { computeSessionStats, type HitRecord, type SessionRecord } from '../domain/drills';
import type { PodColorId } from '../ble/protocol';

// A run is mostly hits, and written out in full they fill the phone's storage in a few hundred runs.
// Packed, the same space holds thousands, so nothing ever has to be thrown away.
const COLOURS: PodColorId[] = ['cyan', 'green', 'red', 'amber', 'blue', 'magenta', 'violet', 'white', 'yellow'];
const OUTCOMES: HitRecord['outcome'][] = ['hit', 'miss', 'false_tap'];
type Hit = [pod: number, colour: number, outcome: number, ms: number | null, atMs: number, timed: 0 | 1, round: number, player: number];
export type Packed = Omit<SessionRecord, 'hits' | 'stats'> & { p: [string, number, string][]; h: Hit[]; seq: number };

export function pack({ hits, stats, ...run }: SessionRecord): Packed {
  const p: Packed['p'] = [];
  const pod = (h: HitRecord) => {
    let i = p.findIndex((x) => x[0] === h.podId && x[1] === h.podSlot && x[2] === h.podName);
    if (i < 0) i = p.push([h.podId, h.podSlot, h.podName]) - 1;
    return i;
  };
  return { ...run, seq: stats.maxSequence, h: hits.map((h) => [pod(h), COLOURS.indexOf(h.colorId), OUTCOMES.indexOf(h.outcome), h.reactionMs, h.atElapsedMs, h.hardwareTimed ? 1 : 0, h.round, h.player ?? 0]), p };
}

export function unpack({ p, h, seq, ...run }: Packed): SessionRecord {
  const hits = h.map(([i, c, o, ms, at, timed, round, player], n): HitRecord => ({
    id: `${run.id}-${n}`, round, podId: p[i][0], podSlot: p[i][1], podName: p[i][2], colorId: COLOURS[c], outcome: OUTCOMES[o],
    reactionMs: ms, hardwareTimed: !!timed, ...(player ? { player: player as 1 | 2 } : {}), atElapsedMs: at,
  }));
  return { ...run, hits, stats: computeSessionStats(hits, seq) };
}
