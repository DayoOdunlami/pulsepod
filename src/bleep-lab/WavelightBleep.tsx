import { useEffect, useMemo, useRef, useState } from 'react';
import { podManager } from '../ble/PodManager';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import type { PodState } from '../ble/types';
import type { AthleteProfile, SessionRecord } from '../domain/drills';
import { coloursFor } from '../domain/people';
import { measuredLane, roomNow } from '../ui/room';
import { say, settings } from '../ui/settings';
import { SoundButton } from '../ui/Quick';
import {
  analyseRun,
  computeRunsPerBeep,
  formatPaceMinPerKm,
  formatScore,
  LAYOUT_INFO,
  MSFT_BENCHMARKS,
  PROTOCOL_INFO,
  YOYO_BENCHMARKS,
  type LayoutMode,
  type PacerStyle,
  type ProtocolId,
  type WavelightConfig,
} from './protocol';
import { WavelightRunner, type LivePodNode, type WavelightLiveState } from './WavelightRunner';
import { wavelightAudio } from './audio';
import './wavelight.css';

const POD_HEX: Record<PodColorId, string> = {
  cyan: '#22d3ee',
  green: '#22c55e',
  red: '#ef4444',
  amber: '#f59e0b',
  blue: '#3b82f6',
  magenta: '#ec4899',
  violet: '#a855f7',
  yellow: '#ffe600',
  white: '#f8fafc',
};

const formatClock = (ms: number): string => {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

/** Computes polygon coordinates for a 3-to-6 pod perimeter loop inside a 320x136 SVG. */
function loopPoint(fraction: number): [number, number] {
  // Smooth rounded rectangle stadium path around (160, 68)
  const angle = -Math.PI / 2 + fraction * Math.PI * 2;
  const rx = 122;
  const ry = 46;
  return [160 + Math.cos(angle) * rx, 68 + Math.sin(angle) * ry];
}

function TrackCanvas({
  layout,
  nodes,
  rabbitPos,
  direction,
  roomMetres,
  runsPerBeep,
  live,
  holding,
  usedMeasured,
  flashedPodId,
  footerNote,
  footerTone,
  onTapPod,
}: {
  layout: LayoutMode;
  nodes: LivePodNode[];
  rabbitPos: number;
  direction: 'out' | 'back' | 'loop';
  roomMetres: number;
  runsPerBeep: number;
  live: boolean;
  holding: boolean;
  usedMeasured: boolean;
  flashedPodId?: string | null;
  footerNote?: string | null;
  footerTone?: 'ok' | 'warn';
  onTapPod?: (id: string) => void;
}) {
  const isLoop = layout === 'perimeter_loop';
  const isMulti = layout === 'multi_runner';

  return (
    <div className="wl-track-card">
      <div className="wl-track-top">
        <span>
          {isLoop
            ? `Perimeter loop · ${roomMetres > 0 ? `${roomMetres}m lap` : 'auto-pace'}`
            : isMulti
              ? `Head-to-head · ${roomMetres > 0 ? `${roomMetres}m lane` : 'auto-pace'}`
              : `${roomMetres > 0 ? `${roomMetres}m lane` : 'Auto-learn room'} · ${runsPerBeep === 1 ? '1 run/beep' : `${runsPerBeep} runs/beep`}`}
        </span>
        <span>
          {live
            ? holding
              ? 'HOLD · WAIT'
              : direction === 'loop'
                ? 'LOOP ↻'
                : direction === 'out'
                  ? 'OUT →'
                  : '← HOME'
            : usedMeasured
              ? 'AR MEASURED'
              : `${nodes.length} ${nodes.length === 1 ? 'POD' : 'PODS'}`}
        </span>
      </div>

      {isLoop ? (
        <svg className="wl-track-svg" viewBox="0 0 320 136" role="img" aria-label="Perimeter loop Wavelight track">
          <ellipse cx="160" cy="68" rx="122" ry="46" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="6" />
          <ellipse cx="160" cy="68" rx="122" ry="46" fill="none" stroke="rgba(93,255,176,0.35)" strokeWidth="2" strokeDasharray="6 6" />
          {nodes.map((node, i) => {
            const [cx, cy] = loopPoint(node.fraction);
            const flashed = flashedPodId === node.id;
            const fill = flashed ? '#ffffff' : node.colorId ? POD_HEX[node.colorId] : node.isTarget ? '#22c55e' : '#334155';
            return (
              <g
                key={node.id}
                onClick={() => onTapPod?.(node.id)}
                style={{ cursor: onTapPod ? 'pointer' : 'default' }}
              >
                {(node.isTarget || flashed) && (
                  <circle cx={cx} cy={cy} r={flashed ? 23 : 20} fill="none" stroke={flashed ? '#ffffff' : fill} strokeWidth={flashed ? 3 : 2} opacity={flashed ? 0.95 : 0.55} />
                )}
                <circle cx={cx} cy={cy} r="13" fill={fill} stroke="#ffffff" strokeWidth={node.isTarget || flashed ? 2.5 : 1.5} />
                <text x={cx} y={cy + 4} textAnchor="middle" fontSize="11" fontWeight="800" fill="#0b0e17">
                  {i === 0 ? 'H' : node.slot}
                </text>
              </g>
            );
          })}
          {live && (
            (() => {
              const [rx, ry] = loopPoint(rabbitPos);
              return (
                <g>
                  <circle cx={rx} cy={ry} r="11" fill="#ffd91a" opacity="0.32" />
                  <circle cx={rx} cy={ry} r="6.5" fill="#ffd91a" stroke="#0b0e17" strokeWidth="2" />
                </g>
              );
            })()
          )}
          <text x="160" y="72" textAnchor="middle" fontSize="12" fontWeight="700" fill="rgba(255,255,255,0.75)">
            {live ? (holding ? 'WAIT FOR BEEP' : 'TAP HOME (H)') : 'CLOCKWISE LAP'}
          </text>
        </svg>
      ) : isMulti ? (
        <svg className="wl-track-svg" viewBox="0 0 320 120" role="img" aria-label="Multi-runner parallel lanes">
          {nodes.slice(0, 4).map((node, i, arr) => {
            const y = 20 + (i * 80) / Math.max(1, arr.length - 1 || 1);
            const flashed = flashedPodId === node.id;
            const fill = flashed ? '#ffffff' : node.colorId ? POD_HEX[node.colorId] : '#475569';
            const rx = 44 + rabbitPos * 232;
            return (
              <g key={node.id} onClick={() => onTapPod?.(node.id)} style={{ cursor: onTapPod ? 'pointer' : 'default' }}>
                <line x1="44" y1={y} x2="276" y2={y} stroke="rgba(255,255,255,0.22)" strokeWidth="4" strokeLinecap="round" />
                {flashed && <circle cx="44" cy={y} r="17" fill="none" stroke="#ffffff" strokeWidth="2.5" />}
                <circle cx="44" cy={y} r="11" fill={fill} stroke="#fff" strokeWidth="2" />
                <text x="14" y={y + 4} fontSize="10" fontWeight="700" fill="#fff">
                  {(node.runnerName ?? `P${node.slot}`).slice(0, 5)}
                </text>
                {live && <circle cx={rx} cy={y} r="5" fill="#ffd91a" />}
                <rect x="274" y={y - 8} width="4" height="16" rx="2" fill="rgba(255,255,255,0.5)" />
              </g>
            );
          })}
        </svg>
      ) : (
        <svg className="wl-track-svg" viewBox="0 0 320 104" role="img" aria-label="Linear Wavelight lane">
          <line x1="34" y1="48" x2="286" y2="48" stroke="rgba(255,255,255,0.22)" strokeWidth="8" strokeLinecap="round" />
          {/* Active progress beam */}
          {live && (
            <line
              x1={direction === 'back' ? 286 : 34}
              y1="48"
              x2={34 + rabbitPos * 252}
              y2="48"
              stroke={holding ? '#22d3ee' : '#5dffb0'}
              strokeWidth="8"
              strokeLinecap="round"
              opacity="0.7"
            />
          )}
          {/* Single wall end marker when only 1 pod */}
          {layout === 'single_wall' && (
            <g>
              <rect x="282" y="28" width="8" height="40" rx="3" fill="rgba(255,255,255,0.55)" />
              <text x="286" y="88" textAnchor="middle" fontSize="11" fontWeight="700" fill="rgba(255,255,255,0.75)">
                WALL
              </text>
            </g>
          )}
          {nodes.map((node, i) => {
            const cx = 34 + node.fraction * 252;
            const flashed = flashedPodId === node.id;
            const fill = flashed
              ? '#ffffff'
              : node.colorId
                ? POD_HEX[node.colorId]
                : node.isTarget
                  ? '#22c55e'
                  : node.role === 'pacer'
                    ? '#334155'
                    : '#475569';
            const tag =
              node.role === 'start'
                ? 'START'
                : node.role === 'turn'
                  ? layout === 'both_ends'
                    ? 'TURN*'
                    : 'TURN'
                  : `P${node.slot}`;
            return (
              <g
                key={node.id}
                onClick={() => onTapPod?.(node.id)}
                style={{ cursor: onTapPod ? 'pointer' : 'default' }}
              >
                {(node.isTarget || flashed) && (
                  <circle cx={cx} cy="48" r={flashed ? 24 : 21} fill="none" stroke={flashed ? '#ffffff' : fill} strokeWidth={flashed ? 3 : 2.5} opacity={flashed ? 0.95 : 0.55} />
                )}
                <circle cx={cx} cy="48" r="14" fill={fill} stroke="#ffffff" strokeWidth={node.isTarget || flashed ? 2.5 : 1.5} />
                <text x={cx} y="52" textAnchor="middle" fontSize="11" fontWeight="800" fill={fill === '#334155' || fill === '#475569' ? '#f8fafc' : '#0b0e17'}>
                  {node.slot}
                </text>
                <text
                  x={cx}
                  y="88"
                  textAnchor="middle"
                  fontSize="10.5"
                  fontWeight="700"
                  fill={i === 0 || node.role === 'turn' ? '#ffffff' : 'rgba(255,255,255,0.68)'}
                >
                  {tag}
                </text>
              </g>
            );
          })}
          {/* Live Wavelight Rabbit Beacon */}
          {live && (
            <g>
              <circle cx={34 + rabbitPos * 252} cy="48" r="13" fill="#ffd91a" opacity="0.32" />
              <circle
                cx={34 + rabbitPos * 252}
                cy="48"
                r="7.5"
                fill="#ffd91a"
                stroke="#0b0e17"
                strokeWidth="2.5"
              />
            </g>
          )}
        </svg>
      )}
      {footerNote && (
        <div className="wl-track-foot" data-tone={footerTone}>
          {footerNote}
        </div>
      )}
    </div>
  );
}

export function WavelightBleep({
  pods,
  here,
  virtual,
  sessions,
  onSaveSession,
  onClose,
  onOpenPods,
}: {
  pods: PodState[];
  here: AthleteProfile[];
  virtual: boolean;
  sessions: SessionRecord[];
  onSaveSession: (s: SessionRecord) => void;
  onClose: () => void;
  onOpenPods: () => void;
}) {
  const runnerRef = useRef<WavelightRunner | null>(null);
  if (!runnerRef.current) {
    runnerRef.current = new WavelightRunner(podManager, (t) => say(t));
  }
  const runner = runnerRef.current;

  const [live, setLive] = useState<WavelightLiveState>(() => runner.getState());
  const savedRef = useRef<string>('');

  const measured = measuredLane();
  const connectedCount = pods.filter((p) => p.connected).length;

  const [protocol, setProtocol] = useState<ProtocolId>('msft');
  const [roomMetres, setRoomMetres] = useState<number>(() => measured ?? settings.lane ?? 15);
  const [layout, setLayout] = useState<LayoutMode>(() =>
    connectedCount === 1 ? 'single_wall' : here.length >= 2 && connectedCount >= 2 ? 'both_ends' : 'both_ends'
  );
  const [podCount, setPodCount] = useState<number>(() => Math.max(1, connectedCount || 4));
  const [startLevel, setStartLevel] = useState<number>(1);
  const [pacerStyle, setPacerStyle] = useState<PacerStyle>('rabbit');
  const [preBeepCue, setPreBeepCue] = useState<boolean>(true);
  const [err, setErr] = useState<string>('');
  const [tapCheck, setTapCheck] = useState<{ podId: string; slot: number; tested: string[] } | null>(null);
  const [liveFlashId, setLiveFlashId] = useState<string | null>(null);

  useEffect(() => {
    const unsub = runner.subscribe((next) => setLive(next));
    return () => {
      unsub();
      runner.stop(false);
    };
  }, [runner]);

  // Live Setup Studio Tap Check: tap any physical pod before starting to confirm it registers!
  useEffect(() => {
    if (live.phase !== 'idle') return;
    let clearFlash: ReturnType<typeof setTimeout> | null = null;
    const unsub = podManager.onTap((ev) => {
      const pod = podManager.getPods().find((p) => p.id === ev.podId);
      const slot = pod?.slot ?? 1;
      wavelightAudio.tapConfirm(settings.sound && !settings.mute);
      void podManager.setColor(ev.podId, POD_COLORS.green.rgb, 'green', false);
      setTimeout(() => {
        if (runner.getState().phase === 'idle') void podManager.turnOff(ev.podId);
      }, 320);
      setTapCheck((prev) => {
        const tested = prev?.tested.includes(ev.podId)
          ? prev.tested
          : [...(prev?.tested ?? []), ev.podId];
        return { podId: ev.podId, slot, tested };
      });
      if (clearFlash) clearTimeout(clearFlash);
      clearFlash = setTimeout(() => {
        setTapCheck((prev) => (prev ? { ...prev, podId: '' } : null));
      }, 450);
    });
    return () => {
      unsub();
      if (clearFlash) clearTimeout(clearFlash);
    };
  }, [live.phase, runner]);

  // Brief white pulse on the tapped pod during a live run
  useEffect(() => {
    const fb = live.lastTapFeedback;
    if (!fb) return;
    setLiveFlashId(fb.podId);
    const id = setTimeout(() => setLiveFlashId(null), 320);
    return () => clearTimeout(id);
  }, [live.lastTapFeedback]);

  // Keep podCount synced when pods connect/disconnect in idle
  useEffect(() => {
    if (live.phase !== 'idle' || connectedCount === 0) return;
    setPodCount((prev) => Math.max(1, Math.min(prev, connectedCount)));
    if (connectedCount === 1 && layout !== 'single_wall') setLayout('single_wall');
  }, [connectedCount, live.phase, layout]);

  // Persist completed session once into Lumo history
  useEffect(() => {
    const rec = live.sessionRecord;
    if (live.phase === 'finished' && rec && rec.id !== savedRef.current) {
      savedRef.current = rec.id;
      onSaveSession(rec);
    }
  }, [live.phase, live.sessionRecord, onSaveSession]);

  // Find personal best for current protocol & athlete
  const previousBest = useMemo(() => {
    const athleteId = here[0]?.id;
    const prefix = `preset-wavelight~${protocol}-`;
    let bestVal = 0;
    let bestLabel = '';
    for (const s of sessions) {
      if (s.athleteId !== athleteId || !s.drillId.startsWith(prefix) || !s.bleep?.made) continue;
      if (s.bleep.made > bestVal) {
        bestVal = s.bleep.made;
        bestLabel = `${s.bleep.level}.${s.bleep.shuttle}`;
      }
    }
    return bestVal > 0 ? { made: bestVal, label: bestLabel } : null;
  }, [sessions, here, protocol]);

  const effectivePods = Math.max(1, Math.min(podCount, connectedCount || 4));
  const runsPerBeep = computeRunsPerBeep(roomMetres || 20, protocol, layout);

  // Preview nodes in idle setup
  const previewNodes: LivePodNode[] = useMemo(() => {
    const count = layout === 'single_wall' ? 1 : effectivePods;
    const cols = coloursFor(here, Math.max(2, count));
    return Array.from({ length: count }, (_, i) => {
      const p = pods[i];
      const role =
        layout === 'multi_runner'
          ? 'runner'
          : layout === 'perimeter_loop'
            ? i === 0
              ? 'start'
              : 'corner'
            : i === 0
              ? 'start'
              : i === count - 1
                ? 'turn'
                : 'pacer';
      const fraction =
        layout === 'perimeter_loop' ? i / count : count > 1 ? i / (count - 1) : 0;
      return {
        id: p?.id ?? `preview-${i}`,
        slot: p?.slot ?? i + 1,
        name: p?.name ?? `Pod ${i + 1}`,
        fraction,
        role,
        connected: p?.connected ?? true,
        colorId: layout === 'multi_runner' ? cols[i % cols.length] : i === 0 ? 'green' : role === 'turn' && layout === 'both_ends' ? 'green' : 'cyan',
        isRabbitHere: false,
        isTarget: i === 0 || (layout === 'both_ends' && i === count - 1),
        runnerName: layout === 'multi_runner' ? here[i]?.name ?? `P${i + 1}` : undefined,
      };
    });
  }, [pods, effectivePods, layout, here]);

  const currentConfig: WavelightConfig = {
    protocol,
    layout,
    roomMetres,
    podCount: layout === 'single_wall' ? 1 : effectivePods,
    startLevel,
    pacerStyle,
    preBeepCue,
    soundEnabled: settings.sound && !settings.mute,
    voiceEnabled: settings.voice && !settings.mute,
  };

  const handleProtocolChange = (p: ProtocolId) => {
    setProtocol(p);
    setStartLevel(PROTOCOL_INFO[p].startOptions[0]);
    if (p === 'police15' && roomMetres === 20) setRoomMetres(15);
    if (p === 'msft' && roomMetres === 15 && !measured) setRoomMetres(20);
  };

  const startTest = async (quickOrder: boolean) => {
    setErr('');
    if (connectedCount < LAYOUT_INFO[layout].minPods) {
      onOpenPods();
      return;
    }
    try {
      await runner.prepare(currentConfig, {
        athletes: here,
        measuredRoom: roomNow(),
        quickOrder,
        autoStart: quickOrder,
      });
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  // =========================================================================
  // 1. FINISHED TELEMETRY CARD
  // =========================================================================
  if (live.phase === 'finished' && live.result) {
    const res = live.result;
    const analysis = analyseRun(res);
    const benchmarks = res.protocol === 'yoyo_ir1' ? YOYO_BENCHMARKS : MSFT_BENCHMARKS;
    const maxBench = res.protocol === 'yoyo_ir1' ? 2440 : 15;
    const myMark = res.protocol === 'yoyo_ir1' ? res.totalMetres : res.made > 0 ? res.level + res.shuttle / 15 : 0;
    const ladderPct = Math.min(100, Math.max(2, (myMark / maxBench) * 100));

    return (
      <div className="wl-screen">
        <div className="wl-head">
          <button className="wl-back" onClick={() => { runner.stop(false); onClose(); }}>
            ‹ Train
          </button>
          <div className="wl-head-meta">
            <span className="wl-pill" data-tone={res.official ? 'ok' : undefined}>
              {res.official ? `OFFICIAL ${res.roomMetres}m` : res.roomMetres > 0 ? `SCALED ${res.roomMetres}m` : 'AUTO-PACED'}
            </span>
          </div>
        </div>

        <div className="wl-finish-hero">
          <div className="wl-finish-top">
            <div>
              <span className="wl-pill">{PROTOCOL_INFO[res.protocol].short}</span>
              <div className="wl-finish-score">{formatScore(res.level, res.shuttle, res.made)}</div>
            </div>
            {previousBest && res.made > previousBest.made && (
              <span className="wl-pill" data-tone="ok">NEW BEST!</span>
            )}
          </div>
          <p className="wl-finish-headline">{analysis.headline}</p>
        </div>

        {/* 3 Sports-Science Metrics */}
        <div className="wl-metrics-grid">
          <div className="wl-metric-card">
            <small>Est. VO₂max</small>
            <strong>{res.vo2Max != null ? res.vo2Max.toFixed(1) : '—'}</strong>
            <span>ml/kg/min</span>
          </div>
          <div className="wl-metric-card">
            <small>Peak MAS</small>
            <strong>{res.maxKmh > 0 ? res.maxKmh.toFixed(1) : '—'}</strong>
            <span>{res.maxKmh > 0 ? formatPaceMinPerKm(res.maxKmh) : 'km/h'}</span>
          </div>
          <div className="wl-metric-card">
            <small>Distance</small>
            <strong>{res.totalMetres > 0 ? `${Math.round(res.totalMetres)}m` : `${res.made}`}</strong>
            <span>{formatClock(res.elapsedMs)}</span>
          </div>
        </div>

        {/* Multi-Runner Podium */}
        {res.standings && res.standings.length > 0 && (
          <div className="wl-card">
            <div className="wl-group-head">
              <label>Head-to-head standings</label>
              <span>Last runner standing</span>
            </div>
            {res.standings.map((r, idx) => (
              <div key={r.id} className="wl-runner-tile">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong>#{idx + 1}</strong>
                  <span className="wl-runner-dot" style={{ background: POD_HEX[r.colour] }} />
                  <strong>{r.name}</strong>
                </div>
                <div style={{ textAlign: 'right', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                  <strong>{formatScore(r.level, r.shuttle, r.made)}</strong>
                  {r.vo2Max ? <span style={{ color: 'var(--s-muted)', marginLeft: 8 }}>VO₂ {r.vo2Max}</span> : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Benchmark Ladder */}
        {res.roomMetres > 0 && (
          <div className="wl-card wl-ladder">
            <div className="wl-group-head">
              <label>Fitness benchmark ladder</label>
              <span>
                {analysis.nextBenchmark
                  ? `Next: ${analysis.nextBenchmark.label} (${res.protocol === 'yoyo_ir1' ? `${analysis.nextBenchmark.metres}m` : analysis.nextBenchmark.level})`
                  : 'Top tier cleared'}
              </span>
            </div>
            <div className="wl-ladder-track">
              <div className="wl-ladder-fill" style={{ width: `${ladderPct}%` }} />
              <div className="wl-ladder-pin" style={{ left: `${ladderPct}%` }} />
            </div>
            <div className="wl-ladder-marks">
              {benchmarks.map((b) => {
                const hit = res.protocol === 'yoyo_ir1' ? res.totalMetres >= (b.metres ?? 0) : myMark >= b.level;
                return (
                  <span key={b.short} data-hit={hit || undefined}>
                    {b.short}
                    <br />
                    {res.protocol === 'yoyo_ir1' ? `${b.metres}m` : b.level}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {/* Margin-to-Beep Chart */}
        {analysis.byLevel.length > 0 && (
          <div className="wl-card">
            <div className="wl-group-head">
              <label>Margin to beep by level</label>
              <span>
                {analysis.inflectionLevel
                  ? `Tight from L${analysis.inflectionLevel}`
                  : 'Steady buffer'}
              </span>
            </div>
            <svg viewBox="0 0 320 126" style={{ width: '100%', height: 'auto' }} role="img" aria-label="Time to spare by level">
              <line x1="8" y1="78" x2="312" y2="78" stroke="var(--s-line-strong)" strokeWidth="1.5" opacity="0.6" />
              {analysis.byLevel.map((row, idx, arr) => {
                const slotW = 300 / Math.max(3, arr.length);
                const cx = 10 + idx * slotW + slotW / 2;
                const barW = Math.min(34, slotW * 0.72);
                const pct = row.avgSparePct;
                const h = Math.max(4, Math.min(64, Math.abs(pct) * 140));
                const color = pct < 0 ? '#ef4444' : pct < 0.12 ? '#f59e0b' : '#22c55e';
                return (
                  <g key={row.level}>
                    <rect
                      x={cx - barW / 2}
                      y={pct < 0 ? 78 : 78 - h}
                      width={barW}
                      height={pct < 0 ? Math.min(20, h) : h}
                      rx="4"
                      fill={color}
                    />
                    <text x={cx} y="118" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--s-muted)">
                      L{row.level}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {analysis.caveats.length > 0 && (
          <ul className="wl-caveats">
            {analysis.caveats.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        )}

        <div className="wl-actions">
          <button className="wl-btn-go" onClick={() => void startTest(true)}>
            Run again
          </button>
          <button className="wl-btn-line" onClick={() => { runner.stop(false); onClose(); }}>
            Done
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 2. LIVE ARENA (Assign / Ready / Countdown / Calibrating / Running / Recovery)
  // =========================================================================
  if (live.phase !== 'idle') {
    const step = live.step;
    const progressRatio = live.windowMs > 0 ? Math.max(0, Math.min(1, live.remainingMs / live.windowMs)) : 1;
    const bigText =
      live.phase === 'countdown'
        ? String(live.countdown)
        : live.phase === 'assign'
          ? `POD ${live.config.podCount - live.assignLeft + 1}`
          : live.phase === 'ready'
            ? 'READY'
            : live.phase === 'calibrating'
              ? `${live.calibrationRuns} / 4`
              : live.phase === 'recovering'
                ? `${Math.ceil(live.remainingMs / 1000)}s`
                : step
                  ? `${step.level}.${step.shuttle}`
                  : '0.0';

    const kicker =
      live.phase === 'assign'
        ? 'WALK & TAP ORDER'
        : live.phase === 'ready'
          ? 'START ON HIT'
          : live.phase === 'countdown'
            ? 'STARTING IN'
            : live.phase === 'calibrating'
              ? 'LEARNING YOUR PACE'
              : live.phase === 'recovering'
                ? 'YO-YO ACTIVE RECOVERY'
                : step
                  ? `LEVEL ${step.level} · SHUTTLE ${step.shuttle} OF ${step.of}`
                  : PROTOCOL_INFO[live.config.protocol].short;

    return (
      <div
        className="wl-screen wl-live"
        data-phase={live.phase}
        data-urgent={live.urgent ? 'true' : undefined}
        data-strike={live.strikes > 0 ? String(live.strikes) : undefined}
      >
        <div className="wl-head">
          <span className="wl-pill">{PROTOCOL_INFO[live.config.protocol].short}</span>
          <div className="wl-head-meta">
            {previousBest && <span className="wl-pill">PB {previousBest.label}</span>}
            <SoundButton />
          </div>
        </div>

        {/* Live Telemetry Bar */}
        <div className="wl-live-bar">
          <div className="wl-stat">
            <small>Speed</small>
            <strong>{step ? `${step.kmh.toFixed(1)}` : '—'}<span style={{ fontSize: 12, opacity: 0.7 }}> km/h</span></strong>
          </div>
          <div className="wl-stat">
            <small>Distance</small>
            <strong>{step && live.config.roomMetres > 0 ? `${Math.round(live.made * step.metres)}m` : `${live.made}x`}</strong>
          </div>
          <div className="wl-stat">
            <small>Clock</small>
            <strong>{formatClock(live.elapsedMs)}</strong>
          </div>
        </div>

        {/* Hero Distant Scoreboard */}
        <div className="wl-hero">
          <div className="wl-progress-strip">
            <div className="wl-progress-fill" style={{ transform: `scaleX(${progressRatio})` }} />
          </div>
          <div className="wl-hero-kicker">{kicker}</div>
          <div className="wl-hero-num">{bigText}</div>
          <div className="wl-hero-cue">
            {live.phase === 'assign' ? live.assignPrompt : live.cue}
          </div>

          {live.config.layout !== 'multi_runner' && (live.phase === 'running' || live.phase === 'recovering') && (
            <div className="wl-strikes-row">
              <span className="wl-life" data-warn={live.strikes > 0 ? 'true' : undefined}>
                {live.strikes === 0 ? '● ● ON PACE' : '● ○ 1 WARNING'}
              </span>
              {live.holding && <span className="wl-hold-badge">HOLD · WAIT FOR BEEP</span>}
              {live.lastSpareMs != null && (
                <span className="wl-spare-badge" data-good={live.lastSpareMs >= 200 ? 'true' : undefined}>
                  {live.lastSpareMs >= 0 ? `+${(live.lastSpareMs / 1000).toFixed(1)}s` : `${(live.lastSpareMs / 1000).toFixed(1)}s`}
                </span>
              )}
            </div>
          )}
          {live.lastTapFeedback && (
            <div className="wl-tap-chip" data-ok={live.lastTapFeedback.ok ? 'true' : 'false'}>
              {live.lastTapFeedback.message}
            </div>
          )}
        </div>

        {/* Live 60fps Wavelight Track Visualizer */}
        <TrackCanvas
          layout={live.config.layout}
          nodes={live.nodes}
          rabbitPos={live.rabbitPos}
          direction={live.direction}
          roomMetres={live.config.roomMetres}
          runsPerBeep={step?.runsInBeep ?? runsPerBeep}
          live={live.phase === 'running' || live.phase === 'recovering'}
          holding={live.holding}
          usedMeasured={live.usedMeasuredPositions}
          flashedPodId={liveFlashId}
          footerNote={
            live.phase === 'running'
              ? live.holding
                ? 'Blue = wait at line for next beep'
                : 'Green = tap target · Cyan = moving pace rabbit'
              : null
          }
          onTapPod={virtual ? (id) => podManager.simulateTap(id) : undefined}
        />

        {/* Multi-Runner Live Standings */}
        {live.config.layout === 'multi_runner' && live.standings.length > 0 && (
          <div className="wl-runners">
            {live.standings.map((r) => (
              <div
                key={r.id}
                className="wl-runner-tile"
                data-out={r.out ? 'true' : undefined}
                onClick={() => virtual && !r.out && r.podIds[0] && podManager.simulateTap(r.podIds[0])}
                style={{ cursor: virtual && !r.out ? 'pointer' : 'default' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span className="wl-runner-dot" style={{ background: POD_HEX[r.colour] }} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14 }}>{r.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--s-muted)', fontFamily: 'var(--font-mono)' }}>
                      {r.out ? `OUT ${r.level}.${r.shuttle}` : r.strikes > 0 ? '1 WARNING' : 'IN'}
                    </div>
                  </div>
                </div>
                <strong style={{ fontFamily: 'var(--font-mono)', fontSize: 15 }}>
                  {r.made > 0 ? `${r.level}.${r.shuttle}` : '—'}
                </strong>
              </div>
            ))}
          </div>
        )}

        {/* Interactive Pod Deck (Simulator testing OR hardware drop fallback) */}
        {(virtual || live.phase === 'assign' || live.phase === 'ready' || live.nodes.some((n) => !n.connected)) && (
          <div className="wl-pod-deck">
            {live.nodes.map((node) => {
              const bg = node.colorId ? POD_HEX[node.colorId] : '#171d2e';
              const lightBg = node.colorId === 'white' || node.colorId === 'amber' || node.colorId === 'yellow' || node.colorId === 'cyan' || node.colorId === 'green';
              return (
                <button
                  key={node.id}
                  className="wl-pod-btn"
                  data-target={node.isTarget ? 'true' : undefined}
                  style={{
                    background: bg,
                    color: lightBg ? '#0b0e17' : '#ffffff',
                  }}
                  onClick={() =>
                    virtual ? podManager.simulateTap(node.id) : runner.manualTap(node.id)
                  }
                >
                  <strong>{node.runnerName ? node.runnerName.slice(0, 6) : `P${node.slot}`}</strong>
                  <small>{node.role === 'start' ? 'Start' : node.role === 'turn' ? 'Turn' : node.role}</small>
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom Controls */}
        <div className="wl-actions">
          {live.phase === 'assign' && (
            <button className="wl-btn-go" onClick={() => runner.useCurrentOrder()}>
              Use current order
            </button>
          )}
          {live.phase === 'ready' && (
            <button className="wl-btn-go" onClick={() => runner.launchCountdown()}>
              Go now
            </button>
          )}
          {(live.phase === 'running' || live.phase === 'recovering') &&
            !virtual &&
            live.nodes.some((n) => !n.connected) && (
              <button className="wl-btn-line" onClick={() => runner.manualTap()}>
                Fallback tap
              </button>
            )}
          <button
            className={live.phase === 'running' || live.phase === 'recovering' ? 'wl-btn-go' : 'wl-btn-line'}
            onClick={() => runner.stop(live.phase === 'running' || live.phase === 'recovering')}
          >
            {live.phase === 'running' || live.phase === 'recovering' ? 'Finish & save' : 'Cancel'}
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 3. SETUP STUDIO (Idle)
  // =========================================================================
  const roomOptions = Array.from(
    new Set([0, 5, 8, 10, 12.5, 15, 20, ...(measured ? [measured] : [])])
  ).sort((a, b) => a - b);
  const connectedIds = pods.filter((p) => p.connected).map((p) => p.id);
  const walked = runner.hasWalkedOrder(connectedIds, effectivePods);
  const needsWalkFirst =
    !virtual &&
    !walked &&
    connectedCount >= 2 &&
    layout !== 'single_wall' &&
    layout !== 'multi_runner';

  return (
    <div className="wl-screen">
      <div className="wl-head">
        <button className="wl-back" onClick={onClose}>
          ‹ All training
        </button>
        <div className="wl-head-meta">
          <button className="wl-pill" onClick={onOpenPods}>
            {connectedCount} {connectedCount === 1 ? 'pod' : 'pods'}
          </button>
          <SoundButton />
        </div>
      </div>

      <div className="wl-title">
        <h1>Wavelight bleep</h1>
        <p>{PROTOCOL_INFO[protocol].desc}</p>
      </div>

      {/* Live Blueprint Preview + Real-Pod Tap Check */}
      <TrackCanvas
        layout={layout}
        nodes={previewNodes}
        rabbitPos={0.35}
        direction={layout === 'perimeter_loop' ? 'loop' : 'out'}
        roomMetres={roomMetres}
        runsPerBeep={runsPerBeep}
        live={false}
        holding={false}
        usedMeasured={!!measured}
        flashedPodId={tapCheck?.podId || null}
        footerTone={tapCheck ? 'ok' : undefined}
        footerNote={
          tapCheck
            ? `✓ Pod ${tapCheck.slot} tap OK · ${tapCheck.tested.length} of ${effectivePods} tested`
            : 'Tap any pod now to test · Green = target · Cyan = pacer'
        }
        onTapPod={virtual ? (id) => podManager.simulateTap(id) : undefined}
      />

      {/* Protocol Selector */}
      <div className="wl-card">
        <div className="wl-group">
          <div className="wl-group-head">
            <label>Protocol</label>
            <span>{previousBest ? `PB ${previousBest.label}` : 'Validated speeds'}</span>
          </div>
          <div className="wl-chips">
            {(['msft', 'police15', 'yoyo_ir1'] as ProtocolId[]).map((p) => (
              <button
                key={p}
                className="wl-chip"
                aria-pressed={protocol === p}
                onClick={() => handleProtocolChange(p)}
              >
                {PROTOCOL_INFO[p].short}
              </button>
            ))}
          </div>
        </div>

        {/* Room Distance Selector */}
        <div className="wl-group">
          <div className="wl-group-head">
            <label>{layout === 'perimeter_loop' ? 'Loop lap length' : 'Room length'}</label>
            <span>
              {roomMetres === 0
                ? 'Learns your easy jog'
                : layout === 'perimeter_loop'
                  ? '1 full lap per beep'
                  : `${runsPerBeep} ${runsPerBeep === 1 ? 'run' : 'runs'} per beep`}
            </span>
          </div>
          <div className="wl-chips">
            {roomOptions.map((m) => (
              <button
                key={m}
                className="wl-chip"
                aria-pressed={roomMetres === m}
                onClick={() => setRoomMetres(m)}
              >
                {m === 0 ? 'Auto-learn' : m === measured ? `${m}m · AR` : `${m}m`}
              </button>
            ))}
          </div>
        </div>

        {/* Layout & Pod Geometry */}
        <div className="wl-group">
          <div className="wl-group-head">
            <label>Pod setup ({effectivePods} {effectivePods === 1 ? 'pod' : 'pods'})</label>
            <span>{LAYOUT_INFO[layout].short}</span>
          </div>
          <div className="wl-chips">
            {(['both_ends', 'start_only', 'perimeter_loop', 'single_wall', 'multi_runner'] as LayoutMode[]).map(
              (mode) => {
                const disabled =
                  connectedCount < LAYOUT_INFO[mode].minPods ||
                  (mode === 'multi_runner' && here.length < 2);
                return (
                  <button
                    key={mode}
                    className="wl-chip"
                    aria-pressed={layout === mode}
                    disabled={disabled}
                    onClick={() => setLayout(mode)}
                  >
                    {LAYOUT_INFO[mode].short}
                  </button>
                );
              }
            )}
          </div>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--s-muted)' }}>
            {LAYOUT_INFO[layout].desc}
            {layout === 'multi_runner' && here.length < 2 ? ' (Add a 2nd player in Train to unlock.)' : ''}
          </p>
        </div>
      </div>

      {/* Collapsible Pacer & Start Level */}
      <details className="wl-fold">
        <summary>
          <span>Pacer lights &amp; start level</span>
          <small>
            {pacerStyle === 'rabbit' ? 'Rabbit' : pacerStyle === 'wave' ? 'Wave' : 'Gates'} · L{startLevel}
          </small>
        </summary>
        <div className="wl-fold-body">
          {connectedCount > 1 && layout !== 'single_wall' && (
            <div className="wl-group">
              <div className="wl-group-head">
                <label>Pods to use</label>
                <span>{effectivePods} of {connectedCount}</span>
              </div>
              <div className="wl-chips">
                {Array.from({ length: connectedCount }, (_, i) => i + 1)
                  .filter((n) => n >= LAYOUT_INFO[layout].minPods)
                  .map((n) => (
                    <button
                      key={n}
                      className="wl-chip"
                      aria-pressed={effectivePods === n}
                      onClick={() => setPodCount(n)}
                    >
                      {n === connectedCount ? `All (${n})` : n}
                    </button>
                  ))}
              </div>
            </div>
          )}

          <div className="wl-group">
            <div className="wl-group-head">
              <label>Light pacer style</label>
              <span>Bidirectional on all pods</span>
            </div>
            <div className="wl-chips">
              {([
                ['rabbit', 'Wavelight Rabbit'],
                ['wave', 'Fill Wave'],
                ['gates', 'Gates only'],
              ] as [PacerStyle, string][]).map(([id, text]) => (
                <button
                  key={id}
                  className="wl-chip"
                  aria-pressed={pacerStyle === id}
                  onClick={() => setPacerStyle(id)}
                >
                  {text}
                </button>
              ))}
            </div>
          </div>

          <div className="wl-group">
            <div className="wl-group-head">
              <label>Start at level</label>
              <span>Skip slow warm-up stages</span>
            </div>
            <div className="wl-chips">
              {PROTOCOL_INFO[protocol].startOptions.map((lvl) => (
                <button
                  key={lvl}
                  className="wl-chip"
                  aria-pressed={startLevel === lvl}
                  onClick={() => setStartLevel(lvl)}
                >
                  Level {lvl}
                </button>
              ))}
            </div>
          </div>

          <div className="wl-group">
            <div className="wl-group-head">
              <label>Pre-beep warning tick (1.2s)</label>
              <span>{preBeepCue ? 'On' : 'Off'}</span>
            </div>
            <div className="wl-chips">
              <button className="wl-chip" aria-pressed={preBeepCue} onClick={() => setPreBeepCue(true)}>
                On
              </button>
              <button className="wl-chip" aria-pressed={!preBeepCue} onClick={() => setPreBeepCue(false)}>
                Off
              </button>
            </div>
          </div>
        </div>
      </details>

      {err && (
        <p className="toast" role="alert">
          {err}
        </p>
      )}

      <div className="wl-actions">
        {needsWalkFirst ? (
          <>
            <button className="wl-btn-go" onClick={() => void startTest(false)}>
              Walk &amp; tap order
            </button>
            <button className="wl-btn-line" onClick={() => void startTest(true)}>
              Quick start
            </button>
          </>
        ) : (
          <>
            <button className="wl-btn-go" onClick={() => void startTest(true)}>
              Start now
            </button>
            {layout !== 'single_wall' && layout !== 'multi_runner' && connectedCount >= 2 && (
              <button className="wl-btn-line" onClick={() => void startTest(false)}>
                {walked ? 'Re-order pods' : 'Walk & tap order'}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
