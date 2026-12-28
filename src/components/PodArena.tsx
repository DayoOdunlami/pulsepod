import { POD_COLORS } from '../ble/protocol';
import type { PodState } from '../ble/types';

interface PodArenaProps {
  pods: PodState[];
  isVirtual: boolean;
  onTapVirtualPod: (podId: string) => void;
}

export function PodArena({ pods, isVirtual, onTapVirtualPod }: PodArenaProps) {
  if (pods.length === 0) {
    return (
      <div className="notice">
        <div>
          <strong>No pods connected yet.</strong> Switch to the <strong>Pods</strong> tab to
          connect physical BlazePods over Bluetooth, or enable the Virtual Simulator to test
          drills right now.
        </div>
      </div>
    );
  }

  return (
    <div className="pod-arena-grid" role="group" aria-label="Connected pods">
      {pods.map((pod) => {
        const isLit = pod.activeColor !== null;
        const hex =
          pod.activeColorId && POD_COLORS[pod.activeColorId]
            ? POD_COLORS[pod.activeColorId].hex
            : pod.activeColor
              ? `rgb(${pod.activeColor.r}, ${pod.activeColor.g}, ${pod.activeColor.b})`
              : undefined;

        const style = isLit
          ? {
              backgroundColor: hex,
              borderColor: '#ffffff',
            }
          : undefined;

        return (
          <button
            key={pod.id}
            type="button"
            className={`pod-unit ${isLit ? 'lit' : ''} ${isVirtual ? 'interactive' : ''}`}
            style={style}
            onClick={() => {
              if (isVirtual) onTapVirtualPod(pod.id);
            }}
            aria-label={`${pod.name}, slot ${pod.slot}, ${isLit ? `lit ${pod.activeColorId ?? ''}` : 'off'}`}
          >
            <span className="pod-slot-badge mono">
              {pod.slot <= 9 ? `[${pod.slot}]` : `#${pod.slot}`}
            </span>
            <span className="pod-unit-name">{pod.name}</span>
            <span className="pod-unit-meta mono">
              {pod.lastReactionMs !== null
                ? `${pod.lastReactionMs} ms`
                : pod.battery !== null
                  ? `${pod.battery}%`
                  : 'Ready'}
            </span>
          </button>
        );
      })}
    </div>
  );
}
