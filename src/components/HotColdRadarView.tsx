import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Lightbulb,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { PodManager } from '../ble/PodManager';
import { POD_COLORS } from '../ble/protocol';
import { PodProximityTracker, type HeatReading } from '../ble/rssiKalman';
import type { PodState, TransportKind } from '../ble/types';
import { audioCues } from '../engine/audio';

interface HotColdRadarViewProps {
  manager: PodManager;
  pods: PodState[];
  transportKind: TransportKind;
  initialGlowHint?: boolean;
  onExit: () => void;
}

function formatSec(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function HotColdRadarView({
  manager,
  pods,
  transportKind,
  initialGlowHint = false,
  onExit,
}: HotColdRadarViewProps) {
  const [queue, setQueue] = useState<string[]>(() => {
    const ids = pods.map((p) => p.id);
    // Shuffle pods for a surprise hunt order
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return ids;
  });
  const [foundIds, setFoundIds] = useState<string[]>([]);
  const [reading, setReading] = useState<HeatReading | null>(null);
  const [soundOn, setSoundOn] = useState(true);
  const [glowHint, setGlowHint] = useState(initialGlowHint);
  const [startedAt] = useState(() => Date.now());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [justFoundName, setJustFoundName] = useState<string | null>(null);
  const [simRssi, setSimRssi] = useState(-82);

  const trackerRef = useRef(new PodProximityTracker());
  const readingRef = useRef<HeatReading | null>(null);
  const soundOnRef = useRef(soundOn);
  const glowHintRef = useRef(glowHint);
  const lastPodColorRef = useRef<string | null>(null);

  soundOnRef.current = soundOn;
  glowHintRef.current = glowHint;

  const targetId = queue[foundIds.length] ?? null;
  const targetPod = useMemo(
    () => pods.find((p) => p.id === targetId) ?? null,
    [pods, targetId]
  );
  const isComplete = queue.length > 0 && foundIds.length >= queue.length;

  // Turn all pods off on hunt start and clean up on unmount
  useEffect(() => {
    void manager.turnOffAll();
    return () => {
      void manager.turnOffAll();
    };
  }, [manager]);

  // Reset Kalman tracker & randomise simulator distance whenever target changes
  useEffect(() => {
    trackerRef.current.reset();
    readingRef.current = null;
    lastPodColorRef.current = null;
    setReading(null);
    if (targetId && transportKind === 'virtual') {
      const startRssi = -84;
      setSimRssi(startRssi);
      manager.setVirtualPodRssi(targetId, startRssi);
    }
  }, [targetId, transportKind, manager]);

  // Elapsed timer
  useEffect(() => {
    if (isComplete) return;
    const id = setInterval(() => setElapsedMs(Date.now() - startedAt), 250);
    return () => clearInterval(id);
  }, [startedAt, isComplete]);

  // Poll BLE RSSI every 320ms and feed Kalman filter
  useEffect(() => {
    if (!targetId || isComplete) return;
    let cancelled = false;

    const poll = async () => {
      const raw = await manager.readRssi(targetId);
      if (cancelled || raw === null) return;
      const next = trackerRef.current.push(raw);
      readingRef.current = next;
      setReading(next);

      if (glowHintRef.current) {
        if (lastPodColorRef.current !== next.podColorId) {
          lastPodColorRef.current = next.podColorId;
          void manager.setColor(targetId, POD_COLORS[next.podColorId].rgb, next.podColorId, false);
        }
      } else if (lastPodColorRef.current !== null) {
        lastPodColorRef.current = null;
        void manager.turnOff(targetId);
      }
    };

    void poll();
    const timer = setInterval(() => void poll(), 320);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [manager, targetId, isComplete]);

  // Accelerating sonar audio ping driven by filtered proximity
  useEffect(() => {
    if (!targetId || isComplete) return;
    let active = true;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const tick = () => {
      if (!active) return;
      const curr = readingRef.current;
      if (curr && soundOnRef.current) {
        audioCues.sonarPing(true, curr.proximityPct);
      }
      const gap = curr ? curr.pingIntervalMs : 1100;
      timeoutId = setTimeout(tick, gap);
    };

    timeoutId = setTimeout(tick, 450);
    return () => {
      active = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [targetId, isComplete]);

  // Listen for physical tap on the hidden target pod to claim it!
  useEffect(() => {
    if (!targetId || isComplete) return;
    return manager.onTap((ev) => {
      if (ev.podId !== targetId) return;
      const claimed = pods.find((p) => p.id === targetId);
      audioCues.finish(soundOnRef.current);
      setJustFoundName(claimed?.name ?? 'Pod');
      void manager.setColor(targetId, POD_COLORS.green.rgb, 'green', false);
      setTimeout(() => {
        void manager.turnOff(targetId);
        setJustFoundName(null);
      }, 900);
      setFoundIds((prev) => (prev.includes(targetId) ? prev : [...prev, targetId]));
    });
  }, [manager, targetId, isComplete, pods]);

  const handleRescuePing = () => {
    if (!targetId) return;
    void manager.setColor(targetId, POD_COLORS.white.rgb, 'white', false);
    setTimeout(() => {
      if (!glowHintRef.current) void manager.turnOff(targetId);
      else lastPodColorRef.current = null;
    }, 1000);
  };

  const handleRestart = () => {
    const ids = pods.map((p) => p.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setQueue(ids);
    setFoundIds([]);
    setJustFoundName(null);
    void manager.turnOffAll();
  };

  const heatColor = reading?.colorHex ?? '#38bdf8';
  const pct = reading?.proximityPct ?? 0;

  return (
    <div
      className="live-fullscreen radar-fullscreen"
      style={{ '--heat-color': heatColor } as React.CSSProperties}
    >
      {/* Top immersive bar */}
      <header className="live-topbar">
        <div>
          <div className="live-title">Hotter &amp; Colder</div>
          <div className="hint-text mono">
            {foundIds.length} / {queue.length} found · {formatSec(elapsedMs)}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`icon-btn ${glowHint ? 'active-chip' : ''}`}
            onClick={() => setGlowHint((g) => !g)}
            aria-label={glowHint ? 'Switch to stealth hidden pods' : 'Turn on pod colour hints'}
            title={glowHint ? 'Pod Glow Hint: ON' : 'Stealth Mode (pods off until found)'}
          >
            {glowHint ? <Eye size={18} /> : <EyeOff size={18} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setSoundOn((s) => !s)}
            aria-label={soundOn ? 'Mute sonar' : 'Unmute sonar'}
          >
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
        </div>
      </header>

      {/* Main Radar Canvas */}
      <div className="radar-stage-body">
        {isComplete ? (
          <div className="radar-complete">
            <CheckCircle2 size={56} style={{ color: 'var(--success)' }} />
            <h2 className="display" style={{ fontSize: '2rem', margin: '10px 0 4px' }}>
              All {queue.length} Pods Found!
            </h2>
            <p className="hint-text mono" style={{ margin: 0, fontSize: '1.05rem' }}>
              Hunt time: {formatSec(elapsedMs)}
            </p>
            <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
              <button type="button" className="btn btn-primary" onClick={handleRestart}>
                <RotateCcw size={17} />
                Hide &amp; Play Again
              </button>
              <button type="button" className="btn" onClick={onExit}>
                Done
              </button>
            </div>
          </div>
        ) : transportKind === 'web-bluetooth' ? (
          <div className="notice notice-warn" style={{ maxWidth: 460 }}>
            <div>
              <strong>Live RSSI Radar requires the Android/iOS app (or Simulator).</strong> Browser
              Web Bluetooth does not expose live signal strength on connected pods yet. Switch to
              Simulator to test, or open PulsePod on your Pixel!
            </div>
          </div>
        ) : (
          <>
            {justFoundName && (
              <div className="radar-found-toast mono">FOUND {justFoundName.toUpperCase()}!</div>
            )}

            <div className="radar-dial" aria-live="polite">
              <span className="radar-ring ring-3" />
              <span className="radar-ring ring-2" />
              <span className="radar-ring ring-1" />
              <div
                className="radar-core"
                style={{
                  transform: `scale(${0.76 + (pct / 100) * 0.34})`,
                }}
              >
                <span className="radar-heat-label display">{reading?.label ?? 'SCANNING'}</span>
                <span className="radar-pct mono">{pct}%</span>
              </div>
            </div>

            <div className="radar-readout-row">
              <div className="radar-target-name">
                Hunting <strong>{targetPod?.name ?? 'Pod'}</strong>
              </div>
              <div className="radar-trend-row mono">
                {reading?.trend === 'warmer' && (
                  <span className="trend-pill warmer">
                    <ArrowUp size={14} /> Getting Warmer
                  </span>
                )}
                {reading?.trend === 'colder' && (
                  <span className="trend-pill colder">
                    <ArrowDown size={14} /> Getting Colder
                  </span>
                )}
                {reading && (
                  <span className="hint-text">{reading.filteredDbm} dBm</span>
                )}
              </div>
              <p className="hint-text" style={{ margin: '4px 0 0', textAlign: 'center' }}>
                Smack the physical pod when you find it to lock onto the next one.
              </p>
            </div>

            {/* Simulator walk slider so you can test the full Kalman radar without real pods */}
            {transportKind === 'virtual' && targetId && (
              <div className="radar-sim-controls">
                <div className="radar-sim-header mono">
                  <span>SIMULATOR WALK DISTANCE</span>
                  <span>{simRssi} dBm</span>
                </div>
                <input
                  type="range"
                  min={-94}
                  max={-40}
                  value={simRssi}
                  aria-label="Simulated distance to hidden pod"
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSimRssi(val);
                    manager.setVirtualPodRssi(targetId, val);
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => manager.simulateTap(targetId)}
                >
                  Found! Smack {targetPod?.name}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Immersive Controls */}
      {!isComplete && (
        <footer className="live-bottom-dock">
          <button type="button" className="btn" onClick={handleRescuePing} disabled={!targetId}>
            <Lightbulb size={17} />
            Flash Hint (1s)
          </button>
          <button
            type="button"
            className="btn btn-danger"
            style={{ flex: 1, whiteSpace: 'nowrap' }}
            onClick={onExit}
          >
            <Square size={17} />
            End Hunt
          </button>
        </footer>
      )}
    </div>
  );
}
