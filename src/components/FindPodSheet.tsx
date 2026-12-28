import { useEffect, useRef, useState } from 'react';
import { Lightbulb, Radio, X } from 'lucide-react';
import type { PodManager } from '../ble/PodManager';
import { POD_COLORS } from '../ble/protocol';
import { PodProximityTracker, type HeatReading } from '../ble/rssiKalman';
import type { PodState, TransportKind } from '../ble/types';

interface FindPodSheetProps {
  manager: PodManager;
  pod: PodState;
  transportKind: TransportKind;
  onClose: () => void;
}

export function FindPodSheet({ manager, pod, transportKind, onClose }: FindPodSheetProps) {
  const [reading, setReading] = useState<HeatReading | null>(null);
  const [flashing, setFlashing] = useState(false);
  const trackerRef = useRef(new PodProximityTracker());

  useEffect(() => {
    trackerRef.current.reset();
    let cancelled = false;

    const poll = async () => {
      const raw = await manager.readRssi(pod.id);
      if (cancelled || raw === null) return;
      setReading(trackerRef.current.push(raw));
    };

    void poll();
    const timer = setInterval(() => void poll(), 350);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [manager, pod.id]);

  const handleFlash = async () => {
    setFlashing(true);
    try {
      await manager.setColor(pod.id, POD_COLORS.white.rgb, 'white', false);
      setTimeout(() => {
        void manager.turnOff(pod.id);
        setFlashing(false);
      }, 1500);
    } catch {
      setFlashing(false);
    }
  };

  const color = reading?.colorHex ?? '#22d3ee';
  const pct = reading?.proximityPct ?? 0;

  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-label={`Find ${pod.name}`} onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="sheet-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Radio size={20} style={{ color }} />
            <div>
              <h2 className="sheet-title">Find {pod.name}</h2>
              <div className="hint-text">Live Bluetooth signal strength &amp; flash beacon</div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {transportKind === 'web-bluetooth' ? (
          <div className="notice notice-warn" style={{ marginTop: 12 }}>
            <div>
              Live RSSI radar isn&apos;t available in Web Bluetooth browsers — tap{' '}
              <strong>Flash Bright White</strong> below to spot your pod visually.
            </div>
          </div>
        ) : (
          <div className="find-meter-card" style={{ '--heat-color': color } as React.CSSProperties}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span className="display" style={{ fontSize: '1.5rem', fontWeight: 700, color }}>
                {reading?.label ?? 'READING…'}
              </span>
              <span className="mono" style={{ fontSize: '1rem', fontWeight: 700 }}>
                {pct}% · {reading ? `${reading.filteredDbm} dBm` : '—'}
              </span>
            </div>
            <div className="find-meter-track">
              <div className="find-meter-fill" style={{ width: `${pct}%`, backgroundColor: color }} />
            </div>
            <div className="hint-text" style={{ marginTop: 8 }}>
              Walk slowly around the room — signal rises as you get closer to {pod.name}.
            </div>
          </div>
        )}

        <div className="sheet-actions">
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => void handleFlash()}
            disabled={flashing}
          >
            <Lightbulb size={18} />
            {flashing ? 'Flashing White…' : 'Flash Bright White'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
