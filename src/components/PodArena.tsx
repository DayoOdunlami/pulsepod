import { useEffect, useState } from 'react';
import { POD_COLORS } from '../ble/protocol';
import type { PodState } from '../ble/types';
import type { ArenaFormation } from '../domain/drills';
import type { TapFeedback } from '../engine/DrillRunner';

interface PodArenaProps {
  pods: PodState[];
  isVirtual: boolean;
  formation: ArenaFormation;
  onChangeFormation: (formation: ArenaFormation) => void;
  lastFeedback: TapFeedback | null;
  courtMode?: boolean;
  onTapVirtualPod: (podId: string) => void;
}

const FORMATION_LABELS: Array<{ id: ArenaFormation; label: string }> = [
  { id: 'arc', label: 'Arc' },
  { id: 'grid', label: 'Wall Grid' },
  { id: 'court', label: 'Court' },
  { id: 'star', label: 'Home Star' },
  { id: 'line', label: 'Line' },
];

/**
 * Computes normalized (x%, y%) coordinates for spatial pod formations so on-screen pods
 * mirror how the athlete physically placed them on a floor, court, or wall.
 */
function getSpatialPosition(
  index: number,
  total: number,
  formation: ArenaFormation
): { left: number; top: number } | null {
  if (formation === 'grid' || formation === 'line') return null;

  if (formation === 'arc') {
    if (total === 1) return { left: 50, top: 50 };
    const startDeg = 195;
    const endDeg = -15;
    const deg = startDeg + ((endDeg - startDeg) * index) / (total - 1);
    const rad = (deg * Math.PI) / 180;
    return {
      left: 50 + Math.cos(rad) * 38,
      top: 66 - Math.sin(rad) * 44,
    };
  }

  if (formation === 'star') {
    if (index === 0) return { left: 50, top: 76 }; // Pod 1 = Home Base
    const outerCount = total - 1;
    if (outerCount === 1) return { left: 50, top: 24 };
    const startDeg = 190;
    const endDeg = -10;
    const deg = startDeg + ((endDeg - startDeg) * (index - 1)) / (outerCount - 1);
    const rad = (deg * Math.PI) / 180;
    return {
      left: 50 + Math.cos(rad) * 38,
      top: 56 - Math.sin(rad) * 38,
    };
  }

  // Court / Box perimeter layout (splits left column and right column cleanly)
  const half = Math.ceil(total / 2);
  const isLeft = index < half;
  const sideIdx = isLeft ? index : index - half;
  const sideTotal = isLeft ? half : total - half;
  const y =
    sideTotal <= 1 ? 54 : 25 + (sideIdx / (sideTotal - 1)) * 60;
  return {
    left: isLeft ? 24 : 76,
    top: y,
  };
}

export function PodArena({
  pods,
  isVirtual,
  formation,
  onChangeFormation,
  lastFeedback,
  courtMode = false,
  onTapVirtualPod,
}: PodArenaProps) {
  const [visiblePop, setVisiblePop] = useState<TapFeedback | null>(null);

  useEffect(() => {
    if (!lastFeedback) return;
    setVisiblePop(lastFeedback);
    const timer = setTimeout(() => {
      setVisiblePop((curr) => (curr?.id === lastFeedback.id ? null : curr));
    }, 680);
    return () => clearTimeout(timer);
  }, [lastFeedback]);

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

  const isSpatial =
    (formation === 'arc' || formation === 'star' || formation === 'court') &&
    pods.length <= 8;

  const renderPod = (pod: PodState, idx: number) => {
    const isLit = pod.activeColor !== null;
    const hex =
      pod.activeColorId && POD_COLORS[pod.activeColorId]
        ? POD_COLORS[pod.activeColorId].hex
        : pod.activeColor
          ? `rgb(${pod.activeColor.r}, ${pod.activeColor.g}, ${pod.activeColor.b})`
          : undefined;

    const popForPod = visiblePop?.podId === pod.id ? visiblePop : null;
    const pos = isSpatial ? getSpatialPosition(idx, pods.length, formation) : null;

    const style: React.CSSProperties = {
      ...(isLit
        ? {
            backgroundColor: hex,
            borderColor: '#ffffff',
          }
        : {}),
      ...(pos
        ? {
            position: 'absolute',
            left: `${pos.left}%`,
            top: `${pos.top}%`,
            transform: 'translate(-50%, -50%)',
          }
        : {}),
    };

    return (
      <button
        key={pod.id}
        type="button"
        className={`pod-unit ${isLit ? 'lit' : ''} ${isVirtual ? 'interactive' : ''} ${
          popForPod ? 'impact' : ''
        } ${isSpatial ? 'spatial-pod' : ''} ${courtMode ? 'court-pod' : ''}`}
        style={style}
        onClick={() => {
          if (isVirtual) onTapVirtualPod(pod.id);
        }}
        aria-label={`${pod.name}, slot ${pod.slot}, ${isLit ? `lit ${pod.activeColorId ?? ''}` : 'off'}`}
      >
        {popForPod && (
          <span className={`hit-pop mono tone-${popForPod.tone}`} aria-hidden="true">
            {popForPod.label}
          </span>
        )}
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
  };

  return (
    <div>
      <div className="formation-bar" role="group" aria-label="Physical pod layout">
        <span className="hint-text" style={{ fontWeight: 600 }}>
          Layout:
        </span>
        <div className="formation-pills">
          {FORMATION_LABELS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`formation-pill ${formation === f.id ? 'active' : ''}`}
              onClick={() => onChangeFormation(f.id)}
              aria-pressed={formation === f.id}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isSpatial ? (
        <div
          className={`pod-spatial-stage formation-${formation} ${courtMode ? 'court-stage' : ''}`}
          role="group"
          aria-label="Connected pods spatial layout"
        >
          {formation === 'star' && (
            <span className="stage-marker mono" style={{ left: '50%', bottom: 6 }}>
              HOME BASE
            </span>
          )}
          {formation === 'court' && (
            <>
              <span className="stage-marker mono" style={{ left: '24%', top: 8 }}>
                LEFT SIDE
              </span>
              <span className="stage-marker mono" style={{ left: '76%', top: 8 }}>
                RIGHT SIDE
              </span>
            </>
          )}
          {pods.map((pod, idx) => renderPod(pod, idx))}
        </div>
      ) : (
        <div
          className={`pod-arena-grid ${formation === 'line' ? 'line-layout' : ''}`}
          role="group"
          aria-label="Connected pods"
        >
          {pods.map((pod, idx) => renderPod(pod, idx))}
        </div>
      )}
    </div>
  );
}
