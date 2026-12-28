import { podManager } from '../ble/PodManager';
import type { PodState } from '../ble/types';
import { place } from './floor';

const css = (c: PodState['activeColor']) => (c ? `rgb(${c.r},${c.g},${c.b})` : undefined);
export function Floor({ pods, onDrag, line }: { pods: PodState[]; line?: boolean; onDrag?: (id: string, x: number, y: number) => void }) {
  const move = (id: string) => (e: React.PointerEvent) => {
    if (!onDrag || !(e.buttons & 1)) return;
    const r = e.currentTarget.parentElement!.getBoundingClientRect(), k = (v: number) => Math.max(0.09, Math.min(0.91, v));
    onDrag(id, k((e.clientX - r.left) / r.width), k((e.clientY - r.top) / r.height));
  };
  const most = Math.max(pods.length, ...pods.map((p) => p.slot));
  return (
    <div className="floor" data-tight={(line && pods.length > 4) || pods.length > 8 || undefined}>
      {pods.map((p, i) => { const [x, y] = line ? [(i + 0.5) / pods.length, 0.5] : place(p, p.slot - 1, most); return (
        <button key={p.id} className="pod" data-lit={!!p.activeColor || undefined} aria-label={`Pod ${p.slot}${p.activeColor ? ', lit' : ''}`}
          style={{ left: `${x * 100}%`, top: `${y * 100}%`, background: css(p.activeColor) }}
          onPointerDown={(e) => { if (onDrag) e.currentTarget.setPointerCapture(e.pointerId); else podManager.simulateTap(p.id); }}
          onPointerMove={onDrag && move(p.id)} onKeyDown={(e) => { if (!onDrag && (e.key === 'Enter' || e.key === ' ')) podManager.simulateTap(p.id); }}>{p.slot}</button>); })}
    </div>
  );
}
