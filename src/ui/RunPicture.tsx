import type { SessionRecord } from '../domain/drills';
import { byLevel } from '../domain/bleep';
import { rounds } from '../domain/story';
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

// How much time he had left at the beep in each level. Short bars are where it got hard, and below the line is late.
export function Spare({ run, small }: { run: SessionRecord; small?: boolean }) {
  const l = byLevel(run.bleep!); if (!l.length) return null;
  const w = 300 / Math.max(3, l.length), base = small ? 210 : 190, top = Math.max(0.3, ...l.map((x) => x.left));
  return (
    <svg className="picture" viewBox="0 0 300 250" role="img" aria-label={`Time to spare at each level: ${l.map((x) => `level ${x.level}, ${Math.round(x.left * 100)}%`).join('; ')}`}>
      {l.map((x, i) => { const h = Math.max(4, (Math.abs(x.left) / top) * (x.left < 0 ? 40 : 165)), cx = i * w + w / 2; return <g key={x.level} textAnchor="middle" fill="var(--ink)" fontWeight="700">
        <rect x={cx - w * 0.38} y={x.left < 0 ? base : base - h} width={w * 0.76} height={Math.min(h, 165)} rx={Math.min(5, w / 5)} fill={x.left < 0.1 ? 'var(--pop)' : 'var(--ink)'} />{!small && (l.length < 11 || !(i % 3)) && <text x={cx} y="245" fontSize="15">{x.level}</text>}</g>; })}
      <line x1="0" x2="300" y1={base} y2={base} stroke="var(--ink)" strokeWidth="2" opacity=".5" />
    </svg>);
}

// Each round as a bar, taller is slower. The first is you fresh.
export function Rounds({ run }: { run: SessionRecord }) {
  const r = rounds(run), top = Math.max(...r.map((x) => x.ms)), w = 300 / r.length;
  return (
    <svg className="picture" viewBox="0 0 300 250" role="img" aria-label={`Average in each round: ${r.map((x) => `round ${x.round}, ${(x.ms / 1000).toFixed(2)} seconds`).join('; ')}`}>
      {r.map((x, i) => { const h = (x.ms / top) * 180, cx = i * w + w / 2; return <g key={x.round} textAnchor="middle" fill="var(--ink)" fontWeight="700">
        <rect x={cx - w * 0.38} y={215 - h} width={w * 0.76} height={h} rx="5" fill={i ? 'var(--ink)' : 'var(--pop)'} /><text x={cx} y={205 - h} fontSize={r.length > 6 ? 13 : 17}>{(x.ms / 1000).toFixed(2)}</text><text x={cx} y="240" fontSize="15">{i ? x.round : 'Fresh'}</text></g>; })}
    </svg>);
}
