import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  Download,
  Moon,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Sun,
  Zap,
} from 'lucide-react';
import { podManager } from './ble/PodManager';
import { POD_COLORS } from './ble/protocol';
import type { DiagnosticLogEntry, PodState, TransportKind } from './ble/types';
import {
  MODE_LABELS,
  PRESET_DRILLS,
  type DrillConfig,
  type SessionRecord,
} from './domain/drills';
import { DrillRunner, type LiveSessionState } from './engine/DrillRunner';
import {
  deleteCustomDrill,
  deleteSession,
  downloadTextFile,
  loadCustomDrills,
  loadSessions,
  loadTheme,
  saveCustomDrill,
  saveSession,
  saveTheme,
  sessionToCsv,
  type ThemeMode,
} from './storage/store';
import { PodArena } from './components/PodArena';
import { DrillBuilder } from './components/DrillBuilder';
import { PodsPanel } from './components/PodsPanel';
import { HistoryPanel } from './components/HistoryPanel';
import { ReactionChart } from './components/ReactionChart';

type TabId = 'train' | 'builder' | 'pods' | 'history';

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = safe / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function App() {
  const runnerRef = useRef<DrillRunner | null>(null);
  if (!runnerRef.current) {
    runnerRef.current = new DrillRunner(podManager);
  }
  const runner = runnerRef.current;

  const [tab, setTab] = useState<TabId>('train');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [pods, setPods] = useState<PodState[]>(() => podManager.getPods());
  const [transportKind, setTransportKind] = useState<TransportKind>(() =>
    podManager.getTransportKind()
  );
  const [logs, setLogs] = useState<DiagnosticLogEntry[]>(() => podManager.getLogs());
  const [live, setLive] = useState<LiveSessionState>(() => runner.getState());

  const [customDrills, setCustomDrills] = useState<DrillConfig[]>(() => loadCustomDrills());
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [selectedDrillId, setSelectedDrillId] = useState<string>(PRESET_DRILLS[0].id);
  const [runError, setRunError] = useState<string | null>(null);
  const lastSavedSessionId = useRef<string | null>(null);

  const allDrills = useMemo(
    () => [...customDrills, ...PRESET_DRILLS],
    [customDrills]
  );

  const selectedDrill = useMemo(
    () => allDrills.find((d) => d.id === selectedDrillId) ?? PRESET_DRILLS[0],
    [allDrills, selectedDrillId]
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const unsubs = [
      podManager.onPodsChanged(setPods),
      podManager.onModeChanged(setTransportKind),
      podManager.onLogsChanged(setLogs),
      runner.subscribe(setLive),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [runner]);

  // Persist completed sessions once
  useEffect(() => {
    const finished = live.finishedSession;
    if (finished && finished.id !== lastSavedSessionId.current) {
      lastSavedSessionId.current = finished.id;
      setSessions(saveSession(finished));
    }
  }, [live.finishedSession]);

  // Keyboard shortcuts: 1-9 tap virtual pods, Escape stops active drill
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.key === 'Escape' && live.phase !== 'idle') {
        void runner.stop(true);
        return;
      }
      if (transportKind === 'virtual' && e.key >= '1' && e.key <= '9') {
        const slot = Number(e.key);
        const pod = pods.find((p) => p.slot === slot);
        if (pod) podManager.simulateTap(pod.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [live.phase, pods, runner, transportKind]);

  const handleStartDrill = async (drill: DrillConfig) => {
    setRunError(null);
    setSelectedDrillId(drill.id);
    setTab('train');
    try {
      await runner.start(drill);
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    }
  };

  const isRunning =
    live.phase === 'countdown' || live.phase === 'running' || live.phase === 'resting';

  const clockValue =
    live.phase === 'resting'
      ? `00:${String(live.restRemainingSec).padStart(2, '0')}.0`
      : live.remainingMs !== null
        ? formatClock(live.remainingMs)
        : formatClock(live.elapsedMs);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Zap }> = [
    { id: 'train', label: 'Train', icon: Zap },
    { id: 'builder', label: 'Builder', icon: Sliders },
    { id: 'pods', label: 'Pods', icon: Bluetooth },
    { id: 'history', label: 'History', icon: BarChart3 },
  ];

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img src="./icon.svg" alt="" className="brand-mark" />
            <span>PulsePod</span>
          </div>

          <nav className="nav-desktop" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-btn ${tab === item.id ? 'active' : ''}`}
                  onClick={() => setTab(item.id)}
                >
                  <Icon size={17} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="topbar-actions">
            <button
              type="button"
              className="status-chip"
              onClick={() => setTab('pods')}
              title="Manage BlazePods & connection mode"
            >
              <span
                className={`status-dot ${
                  pods.length > 0
                    ? transportKind === 'virtual'
                      ? 'virtual'
                      : 'ready'
                    : ''
                }`}
              />
              <span className="mono">{pods.length}</span>
              <span>
                {transportKind === 'virtual'
                  ? 'Sim'
                  : transportKind === 'capacitor'
                    ? 'Native BLE'
                    : 'Web BLE'}
              </span>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={`Switch to ${theme === 'dark' ? 'daylight' : 'dark'} mode`}
              title={`Switch to ${theme === 'dark' ? 'daylight' : 'dark'} mode`}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </div>
      </header>

      <main className="main-content">
        {tab === 'train' && (
          <div>
            <div className="page-header">
              <div>
                <h1 className="page-title">Reflex Training Arena</h1>
                <p className="page-subtitle">
                  All 8 modes and custom drills unlocked. Hardware-timed in milliseconds on real
                  BlazePods or testable right now in Virtual Simulator mode.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {isRunning ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => void runner.stop(true)}
                  >
                    <Square size={17} />
                    Stop & All Off
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleStartDrill(selectedDrill)}
                  >
                    <Play size={17} />
                    Start {selectedDrill.name}
                  </button>
                )}
              </div>
            </div>

            {runError && (
              <div className="notice notice-error" style={{ marginBottom: 16 }}>
                <div>{runError}</div>
              </div>
            )}

            <div className="train-layout">
              {/* Left: Live Telemetry & Pod Arena */}
              <div className="panel">
                <div className="telemetry-bar">
                  <div>
                    <div className="cue-banner">
                      {live.cuePromptColor && (
                        <span
                          className="cue-swatch"
                          style={{ backgroundColor: POD_COLORS[live.cuePromptColor].hex }}
                        />
                      )}
                      <span>
                        {live.phase === 'idle' ? selectedDrill.name : live.cuePrompt}
                      </span>
                    </div>
                    <div className="hint-text" style={{ marginTop: 2 }}>
                      {live.phase === 'idle'
                        ? selectedDrill.subtitle
                        : `Round ${live.currentRound} of ${live.totalRounds}${
                            live.drill?.mode === 'survival'
                              ? ` • ${live.survivalLives} lives left`
                              : ''
                          }`}
                    </div>
                  </div>
                  <div className="clock-readout mono">{clockValue}</div>
                </div>

                {live.drill?.mode === 'versus_2p' && live.phase !== 'idle' && (
                  <div className="versus-strip">
                    <div className="versus-side">
                      <span>Player 1</span>
                      <strong className="mono" style={{ fontSize: '1.3rem' }}>
                        {live.p1Score}
                      </strong>
                    </div>
                    <div className="versus-side">
                      <span>Player 2</span>
                      <strong className="mono" style={{ fontSize: '1.3rem' }}>
                        {live.p2Score}
                      </strong>
                    </div>
                  </div>
                )}

                <div className="live-metrics-row">
                  <div className="metric-cell">
                    <div className="metric-label">Hits</div>
                    <div className="metric-value mono">{live.hitCount}</div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-label">Last Tap</div>
                    <div className="metric-value mono">
                      {live.lastReactionMs !== null ? `${live.lastReactionMs} ms` : '—'}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-label">Miss / Err</div>
                    <div className="metric-value mono">
                      {live.missCount + live.falseTapCount}
                    </div>
                  </div>
                  <div className="metric-cell">
                    <div className="metric-label">Streak</div>
                    <div className="metric-value mono">{live.streak}</div>
                  </div>
                </div>

                <PodArena
                  pods={pods}
                  isVirtual={transportKind === 'virtual'}
                  onTapVirtualPod={(podId) => podManager.simulateTap(podId)}
                />

                <div className="arena-footer">
                  <span className="hint-text">
                    {transportKind === 'virtual'
                      ? 'Simulator active: tap lit pods above or press keys 1–9. Press Esc to stop.'
                      : 'Live BLE active: physical pods mirror above. Tap real pods to score.'}
                  </span>
                  {transportKind === 'virtual' && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setTab('pods')}
                    >
                      Switch to Real BLE
                    </button>
                  )}
                </div>

                {/* Instant Post-Session Summary */}
                {live.phase === 'finished' && live.finishedSession && (
                  <div
                    style={{
                      marginTop: 20,
                      paddingTop: 18,
                      borderTop: '1px solid var(--border-strong)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        marginBottom: 14,
                      }}
                    >
                      <div>
                        <strong style={{ fontSize: '1.08rem' }}>
                          Run Summary — {live.finishedSession.drillName}
                        </strong>
                        <div className="hint-text">
                          Avg{' '}
                          <span className="mono">
                            {live.finishedSession.stats.avgMs ?? '—'} ms
                          </span>{' '}
                          • Fastest{' '}
                          <span className="mono">
                            {live.finishedSession.stats.fastestMs ?? '—'} ms
                          </span>{' '}
                          • Accuracy{' '}
                          <span className="mono">
                            {live.finishedSession.stats.accuracyPct}%
                          </span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            const s = live.finishedSession!;
                            downloadTextFile(
                              `pulsepod-${s.id}.csv`,
                              sessionToCsv(s)
                            );
                          }}
                        >
                          <Download size={15} />
                          CSV
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => void handleStartDrill(selectedDrill)}
                        >
                          <RotateCcw size={15} />
                          Run Again
                        </button>
                      </div>
                    </div>

                    <ReactionChart
                      hits={live.finishedSession.hits}
                      avgMs={live.finishedSession.stats.avgMs}
                    />
                  </div>
                )}
              </div>

              {/* Right: Drill Library */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 10,
                  }}
                >
                  <h2 className="section-heading" style={{ margin: 0 }}>
                    Drills ({allDrills.length})
                  </h2>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTab('builder')}
                  >
                    <Sliders size={15} />
                    Create Custom
                  </button>
                </div>

                <div className="drill-list">
                  {allDrills.map((d) => {
                    const isSelected = d.id === selectedDrill.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        className={`drill-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => {
                          setSelectedDrillId(d.id);
                          setRunError(null);
                          if (live.phase === 'finished') runner.dismissFinished();
                        }}
                        disabled={isRunning}
                      >
                        <div className="drill-row-main">
                          <div className="drill-row-title">
                            <span>{d.name}</span>
                            {d.isCustom && <span className="tag tag-accent">Custom</span>}
                          </div>
                          <div className="drill-row-sub">{d.subtitle}</div>
                          <div className="drill-row-meta mono">
                            <span>{MODE_LABELS[d.mode].label}</span>
                            <span>•</span>
                            <span>
                              {d.endCondition === 'time'
                                ? `${d.durationSec}s`
                                : `${d.targetHits} hits`}
                            </span>
                            <span>•</span>
                            <span>{d.minPods}+ pods</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'builder' && (
          <DrillBuilder
            customDrills={customDrills}
            onSaveDrill={(drill) => setCustomDrills(saveCustomDrill(drill))}
            onDeleteDrill={(id) => setCustomDrills(deleteCustomDrill(id))}
            onRunDrill={(drill) => void handleStartDrill(drill)}
          />
        )}

        {tab === 'pods' && (
          <PodsPanel
            manager={podManager}
            pods={pods}
            transportKind={transportKind}
            logs={logs}
          />
        )}

        {tab === 'history' && (
          <HistoryPanel
            sessions={sessions}
            onDeleteSession={(id) => setSessions(deleteSession(id))}
          />
        )}
      </main>

      <nav className="nav-mobile" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-mobile-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
export default App;
