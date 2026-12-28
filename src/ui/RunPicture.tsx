import type { SessionRecord } from '../domain/drills';
import { place } from './floor';

// The run as a drawing: the route between pods, thick where you were quick, thin where you were slow.
export function RunPicture({ run, small }: { run: SessionRecord; small?: boolean }) {
  const hits = run.hits.filter((h) => h.outcome === 'hit' && h.reactionMs);
  if (hits.length < 2) return null;
  const at = (h: (typeof hits)[number]) => { const [x, y] = place({ id: h.podId }, h.podSlot - 1, Math.max(run.podCount, h.podSlot)); return [x * 300, y * 300]; };
  const ms = hits.map((h) => h.reactionMs!), lo = Math.min(...ms), hi = Math.max(...ms), slow = hits[ms.indexOf(hi)];
  const shown = hits.slice(-24), [sx, sy] = at(slow);
  return (
    <svg className="picture" viewBox="0 0 300 300" role="img" aria-label={`Route through ${hits.length} lights. Slowest was pod ${slow.podSlot}, ${(hi / 1000).toFixed(2)} seconds`}>
      {shown.slice(1).map((h, i) => { const [a, b] = at(shown[i]), [c, d] = at(h); return <line key={h.id} x1={a} y1={b} x2={c} y2={d} stroke="var(--pop)" strokeOpacity=".72" strokeLinecap="round" strokeWidth={3 + 17 * (1 - (h.reactionMs! - lo) / (hi - lo || 1))} />; })}
      {[...new Map(hits.map((h) => [h.podId, h])).values()].map((h) => { const [x, y] = at(h); return <circle key={h.podId} cx={x} cy={y} r={small ? 12 : 9} fill="var(--ink)" />; })}
      {!small && <><circle cx={sx} cy={sy} r="24" fill="var(--ink)" /><text x={sx} y={sy + 6} textAnchor="middle" fontSize="17" fontWeight="700" fill="var(--ground)">{(hi / 1000).toFixed(1)}</text></>}
    </svg>
  );
}
