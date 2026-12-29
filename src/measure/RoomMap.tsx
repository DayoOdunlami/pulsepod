import { useState } from 'react';
import { gapText, metres } from './geometry';
import type { Layout, LayoutPod } from './types';

/** How far off a distance could be: how sure we are of both ends, plus 1% for the phone's own sense of scale. */
export const giveOrTake = (a: LayoutPod, b: LayoutPod) => Math.max(1, Math.round(Math.hypot(a.sureCm, b.sureCm, metres(a, b))));

/** The measured room from above. Tap a pod to see how far it is from every other one. */
export function RoomMap({ layout }: { layout: Layout }) {
  const pods = layout.pods, [pick, setPick] = useState(pods[0]?.id);
  if (!pods.length) return null;
  const xs = pods.map((p) => p.x), zs = pods.map((p) => p.z), mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2, wide = (a: number[]) => Math.max(0.8, Math.max(...a) - Math.min(...a));
  const k = Math.min(250 / wide(xs), 168 / wide(zs)), at = (p: LayoutPod) => [160 + (p.x - mid(xs)) * k, 120 + (p.z - mid(zs)) * k];
  const from = pods.find((p) => p.id === pick) ?? pods[0], rest = pods.filter((p) => p !== from).sort((a, b) => metres(from, a) - metres(from, b)), [fx, fy] = at(from);
  return (
    <div className="room-map">
      <svg className="measure-map" viewBox="0 0 320 240" role="img" aria-label={`Pod ${from.slot}. ${rest.map((p) => `${gapText(metres(from, p))} from pod ${p.slot}`).join(', ')}`}>
        {rest.map((p) => { const [x, y] = at(p); return <line key={p.id} x1={fx} y1={fy} x2={x} y2={y} stroke="var(--s-map-ink)" strokeWidth="2.5" />; })}
        {pods.map((p) => { const [x, y] = at(p), on = p === from, wall = Math.abs(p.y - pods[0].y) > 0.35; return (
          <g key={p.id} onClick={() => setPick(p.id)} style={{ cursor: 'pointer' }}><circle cx={x} cy={y} r="26" fill="transparent" />
            <rect x={x - 18} y={y - 18} width="36" height="36" rx={wall ? 5 : 18} fill={on ? 'var(--s-map-ink)' : 'var(--s-map-node)'} stroke="var(--s-map-ink)" strokeWidth="3.5" />
            <text x={x} y={y + 8} textAnchor="middle" fill={on ? 'var(--s-map-node)' : 'var(--s-map-ink)'} fontFamily="var(--font-display)" fontWeight="900" fontSize="23">{p.slot}</text></g>); })}
      </svg>
      {rest.length > 0 && <><p>From pod {from.slot}. Tap another pod to change.{pods.some((p) => Math.abs(p.y - pods[0].y) > 0.35) && ' Square ones are up on a wall.'}</p>
        <ul>{rest.map((p) => <li key={p.id}>to {p.slot}<b>{gapText(metres(from, p))}</b><small>give or take {giveOrTake(from, p)} cm</small></li>)}</ul></>}
    </div>);
}
