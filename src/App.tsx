import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Bluetooth,
  Check,
  Download,
  Gamepad2,
  Hand,
  Maximize2,
  Minimize2,
  Moon,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sliders,
  Square,
  Sun,
  User,
  Zap,
} from 'lucide-react';
import { podManager } from './ble/PodManager';
import { POD_COLORS } from './ble/protocol';
import type { DiagnosticLogEntry, PodState, TransportKind } from './ble/types';
import {
  getDrillWorld,
  MODE_LABELS,
  PRESET_DRILLS,
  type ArenaFormation,
  type AthleteProfile,
  type DrillConfig,
  type DrillWorld,
  type SessionRecord,
} from './domain/drills';
import { DrillRunner, type LiveSessionState, type StartMode } from './engine/DrillRunner';
import {
  addAthlete,
  deleteCustomDrill,
  deleteSession,
  downloadTextFile,
  getDrillPersonalBest,
  loadActiveAthleteId,
  loadAthletes,
  loadCustomDrills,
  loadFormation,
  loadSessions,
  loadTheme,
  saveActiveAthleteId,
  saveCustomDrill,
  saveFormation,
  saveSession,
  saveTheme,
  sessionToCsv,
  type ThemeMode,
} from './storage/store';
import {
  APP_BUILD_VERSION,
  applyStagedUpdate,
  checkAndStageUpdate,
  DEFAULT_APK_URL,
  getActiveBundleInfo,
  resetToBuiltInBundle,
  type UpdateStatus,
} from './updater/appUpdater';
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
  const [world, setWorld] = useState<DrillWorld>('train');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [formation, setFormation] = useState<ArenaFormation>(() => loadFormation());
  const [courtMode, setCourtMode] = useState(false);
  const [startMode, setStartMode] = useState<StartMode>('now');

  const [athletes, setAthletes] = useState<AthleteProfile[]>(() => loadAthletes());
  const [activeAthleteId, setActiveAthleteId] = useState<string>(() => loadActiveAthleteId());
  const [addingAthlete, setAddingAthlete] = useState(false);
  const [newAthleteName, setNewAthleteName] = useState('');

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
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({
    state: 'idle',
    activeVersion: APP_BUILD_VERSION,
    isOtaBundle: false,
  });
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const lastSavedSessionId = useRef<string | null>(null);

  const handleCheckUpdate = async () => {
    const info = await getActiveBundleInfo();
    setUpdateStatus({ state: 'checking', ...info });
    const next = await checkAndStageUpdate();
    setUpdateStatus(next);
    if (next.state === 'ota-ready' || next.state === 'pwa-update' || next.state === 'native-update') {
      setUpdateBannerDismissed(false);
    }
  };

  useEffect(() => {
    void getActiveBundleInfo().then((info) =>
      setUpdateStatus((prev) => ({ ...prev, ...info }))
    );
    const timer = setTimeout(() => {
      void checkAndStageUpdate().then((next) => {
        if (next.state !== 'offline') {
          setUpdateStatus(next);
        }
      });
    }, 1800);
    return () => clearTimeout(timer);
  }, []);

  const activeAthlete = useMemo(
    () => athletes.find((a) => a.id === activeAthleteId) ?? athletes[0],
    [athletes, activeAthleteId]
  );

  const allDrills = useMemo(
    () => [...customDrills, ...PRESET_DRILLS],
    [customDrills]
  );

  const worldDrills = useMemo(
    () => allDrills.filter((d) => getDrillWorld(d) === world),
    [allDrills, world]
  );

  const selectedDrill = useMemo(
    () => allDrills.find((d) => d.id === selectedDrillId) ?? worldDrills[0] ?? PRESET_DRILLS[0],
    [allDrills, selectedDrillId, worldDrills]
  );

  // Personal Best for the currently selected (or active) drill + athlete
  const activeDrillId = live.drill?.id ?? selectedDrill.id;
  const currentPb = useMemo(
    () => getDrillPersonalBest(sessions, activeDrillId, activeAthlete.id),
    [sessions, activeDrillId, activeAthlete.id]
  );
  const priorPb = useMemo(
    () =>
      getDrillPersonalBest(
        sessions,
        activeDrillId,
        activeAthlete.id,
        live.finishedSession?.id
      ),
    [sessions, activeDrillId, activeAthlete.id, live.finishedSession?.id]
  );

  const isNewPb = useMemo(() => {
    const fin = live.finishedSession;
    if (!fin || fin.stats.avgMs === null) return false;
    if (!priorPb || priorPb.bestAvgMs === null) return fin.stats.totalHits >= 3;
    return fin.stats.avgMs < priorPb.bestAvgMs;
  }, [live.finishedSession, priorPb]);

  const livePbDeltaMs = useMemo(() => {
    if (live.runningAvgMs === null || !priorPb?.bestAvgMs) return null;
    return live.runningAvgMs - priorPb.bestAvgMs;
  }, [live.runningAvgMs, priorPb]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveFormation(formation);
  }, [formation]);

  useEffect(() => {
    saveActiveAthleteId(activeAthlete.id);
  }, [activeAthlete.id]);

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
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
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

  const handleSelectDrill = (drill: DrillConfig) => {
    setSelectedDrillId(drill.id);
    setWorld(getDrillWorld(drill));
    setRunError(null);
    if (drill.mode === 'tug_of_war') {
      setFormation('line');
    } else if (drill.mode === 'home_base') {
      setFormation('star');
    }
    if (live.phase === 'finished') runner.dismissFinished();
  };

  const handleSwitchWorld = (nextWorld: DrillWorld) => {
    setWorld(nextWorld);
    setRunError(null);
    const matching = allDrills.filter((d) => getDrillWorld(d) === nextWorld);
    if (matching.length > 0 && getDrillWorld(selectedDrill) !== nextWorld) {
      const first = matching[0];
      setSelectedDrillId(first.id);
      if (first.mode === 'tug_of_war') {
        setFormation('line');
      }
    }
    if (live.phase === 'finished') runner.dismissFinished();
  };

  const handleStartDrill = async (drill: DrillConfig, overrideMode?: StartMode) => {
    setRunError(null);
    setSelectedDrillId(drill.id);
    setWorld(getDrillWorld(drill));
    if (drill.mode === 'tug_of_war') {
      setFormation('line');
    }
    setTab('train');
    try {
      await runner.start(drill, {
        startMode: overrideMode ?? startMode,
        athlete: activeAthlete,
      });
    } catch (err) {
      setRunError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateAthlete = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAthleteName.trim()) return;
    const { athletes: next, created } = addAthlete(newAthleteName);
    setAthletes(next);
    setActiveAthleteId(created.id);
    setNewAthleteName('');
    setAddingAthlete(false);
  };

  const isRunning =
    live.phase === 'armed' ||
    live.phase === 'countdown' ||
    live.phase === 'running' ||
    live.phase === 'resting';

  const clockValue =
    live.phase === 'armed'
      ? 'READY'
      : live.phase === 'resting'
        ? `00:${String(live.restRemainingSec).padStart(2, '0')}.0`
        : live.remainingMs !== null
          ? formatClock(live.remainingMs)
          : formatClock(live.elapsedMs);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Zap }> = [
    { id: 'train', label: 'Arena', icon: Zap },
    { id: 'builder', label: 'Builder', icon: Sliders },
    { id: 'pods', label: 'Pods', icon: Bluetooth },
    { id: 'history', label: 'History', icon: BarChart3 },
  ];

  return (
    <div
      className={`app-shell ${courtMode ? 'court-view-active' : ''} ${
        isRunning ? 'focus-active' : ''
      }`}
    >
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
            {/* Free Athlete Switcher */}
            {addingAthlete ? (
              <form onSubmit={handleCreateAthlete} className="athlete-add-form">
                <input
                  className="athlete-inline-input"
                  value={newAthleteName}
                  onChange={(e) => setNewAthleteName(e.target.value)}
                  placeholder="Athlete name"
                  autoFocus
                  aria-label="New athlete name"
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  Add
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setAddingAthlete(false)}
                >
                  Cancel
                </button>
              </form>
            ) : (
              <div className="athlete-picker">
                <User size={15} className="athlete-icon" aria-hidden="true" />
                <select
                  className="athlete-select"
                  value={activeAthlete.id}
                  aria-label="Active athlete profile"
                  onChange={(e) => {
                    if (e.target.value === '__add__') {
                      setAddingAthlete(true);
                    } else {
                      setActiveAthleteId(e.target.value);
                    }
                  }}
                >
                  {athletes.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                  <option value="__add__">+ Add Athlete…</option>
                </select>
              </div>
            )}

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
              <span className="hide-xs">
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
        {!isRunning && !updateBannerDismissed && updateStatus.state === 'ota-ready' && (
          <div
            className="notice notice-success"
            style={{
              marginBottom: 16,
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>Update Ready ({updateStatus.remote.version})</strong> — downloaded safely in
              the background.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void applyStagedUpdate(updateStatus.bundleId)}
              >
                <RefreshCw size={15} />
                Apply Now
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setUpdateBannerDismissed(true)}
              >
                Later
              </button>
            </div>
          </div>
        )}

        {!isRunning && !updateBannerDismissed && updateStatus.state === 'pwa-update' && (
          <div
            className="notice notice-success"
            style={{
              marginBottom: 16,
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>New Version Ready ({updateStatus.remote.version})</strong>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => window.location.reload()}
              >
                <RefreshCw size={15} />
                Refresh
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setUpdateBannerDismissed(true)}
              >
                Later
              </button>
            </div>
          </div>
        )}

        {!isRunning && !updateBannerDismissed && updateStatus.state === 'native-update' && (
          <div
            className="notice notice-warn"
            style={{
              marginBottom: 16,
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>Native Android Update (v{updateStatus.remote.nativeVersion})</strong> —
              includes native Bluetooth/OS improvements.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <a
                href={updateStatus.remote.apkUrl || DEFAULT_APK_URL}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Download size={15} />
                Download APK
              </a>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setUpdateBannerDismissed(true)}
              >
                Later
              </button>
            </div>
          </div>
        )}

        {tab === 'train' && (
          <div className="arena-shell">
            {!isRunning && (
              <div className="world-bar">
                <div className="world-switcher" role="tablist" aria-label="Activity world">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={world === 'train'}
                    className={`world-tab ${world === 'train' ? 'active' : ''}`}
                    onClick={() => handleSwitchWorld('train')}
                  >
                    <Zap size={16} />
                    TRAIN
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={world === 'play'}
                    className={`world-tab ${world === 'play' ? 'active' : ''}`}
                    onClick={() => handleSwitchWorld('play')}
                  >
                    <Gamepad2 size={16} />
                    PLAY
                  </button>
                </div>

                <div className="hint-text">
                  <strong>{activeAthlete.name}</strong>
                  {currentPb?.bestAvgMs ? (
                    <>
                      {' '}
                      · Drill PB:{' '}
                      <span className="mono" style={{ fontWeight: 700, color: 'var(--text)' }}>
                        {currentPb.bestAvgMs} ms
                      </span>
                    </>
                  ) : world === 'train' ? (
                    ' · Hardware ms timing, zero paywalls'
                  ) : (
                    ' · Party buzzers, kids games & 2P duels'
                  )}
                </div>
              </div>
            )}

            {runError && (
              <div className="notice notice-error">
                <div>{runError}</div>
              </div>
            )}

            {/* Dominant Field Instrument Stage */}
            <section
              className={`instrument-stage ${courtMode ? 'court-panel' : ''}`}
              aria-label="Active pod instrument stage"
            >
              <div className="telemetry-bar">
                <div>
                  <div className={`cue-banner ${courtMode ? 'court-cue' : ''}`}>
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
                  <div className="hint-text" style={{ marginTop: 3 }}>
                    {live.phase === 'idle'
                      ? selectedDrill.subtitle
                      : live.phase === 'armed'
                        ? 'Walk into position — tap any white pod to start hands-free'
                        : live.drill?.mode === 'quiz_buzzer'
                          ? live.buzzerWinner
                            ? 'All other pods locked out — award a point or reset for the next question'
                            : 'Every connected pod is armed — first smack locks out the rest'
                          : live.drill?.mode === 'tug_of_war'
                            ? 'Tap your glowing frontier pod to push territory across the line'
                            : live.drill?.mode === 'hot_potato'
                              ? 'Hidden fuse burning — smack the lit pod before it explodes!'
                              : `Round ${live.currentRound} of ${live.totalRounds}${
                                  live.drill?.mode === 'survival'
                                    ? ` · ${live.survivalLives} lives left`
                                    : ''
                                }`}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className={`clock-readout mono ${courtMode ? 'court-clock' : ''}`}>
                    {clockValue}
                  </div>
                  {livePbDeltaMs !== null && live.phase === 'running' && (
                    <div
                      className={`pb-delta mono ${
                        livePbDeltaMs <= 0 ? 'pb-faster' : 'pb-slower'
                      }`}
                    >
                      {livePbDeltaMs <= 0 ? `${livePbDeltaMs}` : `+${livePbDeltaMs}`} ms vs PB
                    </div>
                  )}
                </div>
              </div>

              {/* Quiz Show Buzzer Lockout Card & Live Scores */}
              {live.drill?.mode === 'quiz_buzzer' && live.phase !== 'idle' && (
                <>
                  {live.buzzerWinner && (
                    <div
                      className="buzzer-winner-card"
                      style={
                        {
                          '--winner-color': POD_COLORS[live.buzzerWinner.colorId].hex,
                        } as React.CSSProperties
                      }
                    >
                      <div>
                        <div className="metric-label">Buzzed First</div>
                        <div className="buzzer-winner-name">{live.buzzerWinner.podName}</div>
                        <div className="hint-text mono" style={{ marginTop: 2 }}>
                          {live.buzzerWinner.reactionMs} ms · Pod{' '}
                          {live.buzzerWinner.podSlot <= 9
                            ? `0${live.buzzerWinner.podSlot}`
                            : live.buzzerWinner.podSlot}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => runner.resetBuzzerRound(true)}
                        >
                          <Check size={17} />
                          +1 Pt &amp; Next Question
                        </button>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => runner.resetBuzzerRound(false)}
                        >
                          <RotateCcw size={16} />
                          Reset Buzzer
                        </button>
                      </div>
                    </div>
                  )}

                  {pods.length > 0 && (
                    <div className="buzzer-score-row" aria-label="Buzzer scoreboard">
                      {pods.map((p) => (
                        <span key={p.id} className="buzzer-score-pill">
                          <span>{p.name}</span>
                          <strong className="mono">{live.buzzerScores[p.id] ?? 0}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Tug-of-War Frontier Bar */}
              {live.drill?.mode === 'tug_of_war' && live.phase !== 'idle' && live.tugTotal > 0 && (
                <div className="tug-bar-wrap" aria-label="Tug-of-War territory">
                  <div className="tug-bar-labels">
                    <span className="mono" style={{ color: POD_COLORS[live.drill.targetColors[0] ?? 'cyan'].hex }}>
                      P1 · {live.tugFrontier} pods
                    </span>
                    <span className="hint-text">FRONTIER</span>
                    <span className="mono" style={{ color: POD_COLORS[live.drill.player2Color ?? 'amber'].hex }}>
                      {Math.max(0, live.tugTotal - live.tugFrontier)} pods · P2
                    </span>
                  </div>
                  <div className="tug-bar-track">
                    <div
                      style={{
                        width: `${(live.tugFrontier / live.tugTotal) * 100}%`,
                        backgroundColor: POD_COLORS[live.drill.targetColors[0] ?? 'cyan'].hex,
                        transition: 'width 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }}
                    />
                    <div
                      style={{
                        flex: 1,
                        backgroundColor: POD_COLORS[live.drill.player2Color ?? 'amber'].hex,
                      }}
                    />
                  </div>
                </div>
              )}

              {/* 2P Head-to-Head Scoreboard */}
              {live.drill?.mode === 'versus_2p' && live.phase !== 'idle' && (
                <div className="versus-strip">
                  <div className="versus-side">
                    <span>Player 1</span>
                    <strong className="mono" style={{ fontSize: '1.35rem' }}>
                      {live.p1Score}
                    </strong>
                  </div>
                  <div className="versus-side">
                    <span>Player 2</span>
                    <strong className="mono" style={{ fontSize: '1.35rem' }}>
                      {live.p2Score}
                    </strong>
                  </div>
                </div>
              )}

              <div className="live-metrics-row">
                <div className="metric-cell">
                  <div className="metric-label">Hits</div>
                  <div className={`metric-value mono ${courtMode ? 'court-metric' : ''}`}>
                    {live.hitCount}
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Last</div>
                  <div className={`metric-value mono ${courtMode ? 'court-metric' : ''}`}>
                    {live.lastReactionMs !== null ? `${live.lastReactionMs} ms` : '—'}
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Miss</div>
                  <div className={`metric-value mono ${courtMode ? 'court-metric' : ''}`}>
                    {live.missCount + live.falseTapCount}
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">Streak</div>
                  <div className={`metric-value mono ${courtMode ? 'court-metric' : ''}`}>
                    {live.streak}
                  </div>
                </div>
              </div>

              <PodArena
                pods={pods}
                isVirtual={transportKind === 'virtual'}
                formation={formation}
                onChangeFormation={setFormation}
                lastFeedback={live.lastTapFeedback}
                courtMode={courtMode}
                hideFormationControls={isRunning}
                showLiveReaction={live.phase !== 'idle'}
                onTapVirtualPod={(podId) => podManager.simulateTap(podId)}
              />

              {/* Dominant Thumb-First Action Dock */}
              <div className="action-dock">
                <div className="action-dock-primary">
                  {isRunning ? (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void runner.stop(true)}
                    >
                      <Square size={17} />
                      Stop &amp; All Pods Off
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleStartDrill(selectedDrill)}
                    >
                      <Play size={17} />
                      {startMode === 'on_hit'
                        ? `Arm ${selectedDrill.name}`
                        : `Start ${selectedDrill.name}`}
                    </button>
                  )}

                  {!isRunning && (
                    <button
                      type="button"
                      className={`btn ${startMode === 'on_hit' ? 'btn-primary' : ''}`}
                      onClick={() =>
                        setStartMode((m) => (m === 'now' ? 'on_hit' : 'now'))
                      }
                      title="Start on Hit lights pods white so you can walk into stance and tap any pod to start hands-free"
                    >
                      <Hand size={16} />
                      {startMode === 'on_hit' ? 'Start on Hit: ON' : 'Start on Hit'}
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  className={`btn ${courtMode ? 'btn-primary' : ''}`}
                  onClick={() => setCourtMode((v) => !v)}
                  title="Expand giant 3-metre readable display for gym or court walls"
                >
                  {courtMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  {courtMode ? 'Exit Court View' : 'Court View'}
                </button>
              </div>

              {!isRunning && (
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
              )}

              {/* Oversized Court-Readable Post-Session Scoreboard */}
              {live.phase === 'finished' && live.finishedSession && (
                <div className="finish-scoreboard">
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.15rem' }}>
                        {live.finishedSession.drillName} — Complete
                      </strong>
                      {isNewPb && (
                        <span className="pb-badge mono">
                          <Award size={14} />
                          NEW PB
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const s = live.finishedSession!;
                          downloadTextFile(`pulsepod-${s.id}.csv`, sessionToCsv(s));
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

                  <div className="finish-big-row">
                    <div>
                      <div className="metric-label">Avg Reaction</div>
                      <div className="finish-big-num mono">
                        {live.finishedSession.stats.avgMs !== null
                          ? `${live.finishedSession.stats.avgMs} ms`
                          : `${live.finishedSession.stats.totalHits} hits`}
                      </div>
                    </div>
                    <div>
                      <div className="metric-label">Fastest</div>
                      <div className="finish-big-num mono">
                        {live.finishedSession.stats.fastestMs !== null
                          ? `${live.finishedSession.stats.fastestMs} ms`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <div className="metric-label">Accuracy</div>
                      <div className="finish-big-num mono">
                        {live.finishedSession.stats.accuracyPct}%
                      </div>
                    </div>
                  </div>

                  {(live.finishedSession.stats.fatigueDeltaMs !== null ||
                    (live.finishedSession.stats.leftAvgMs &&
                      live.finishedSession.stats.rightAvgMs)) && (
                    <div className="hint-text mono" style={{ marginBottom: 12 }}>
                      {live.finishedSession.stats.fatigueDeltaMs !== null && (
                        <span>
                          Split: {live.finishedSession.stats.firstHalfAvgMs}→
                          {live.finishedSession.stats.secondHalfAvgMs} ms (
                          {live.finishedSession.stats.fatigueDeltaMs >= 0 ? '+' : ''}
                          {live.finishedSession.stats.fatigueDeltaMs} ms)
                        </span>
                      )}
                      {live.finishedSession.stats.leftAvgMs &&
                        live.finishedSession.stats.rightAvgMs && (
                          <span>
                            {' '}
                            · L {live.finishedSession.stats.leftAvgMs} ms / R{' '}
                            {live.finishedSession.stats.rightAvgMs} ms
                          </span>
                        )}
                    </div>
                  )}

                  <ReactionChart
                    hits={live.finishedSession.hits}
                    avgMs={live.finishedSession.stats.avgMs}
                  />
                </div>
              )}
            </section>

            {/* Idle Mode Quick-Picker Rail (Recedes completely during active runs or Court View) */}
            {!isRunning && !courtMode && (
              <section aria-label={world === 'train' ? 'Training drills' : 'Interactive games'}>
                <div className="mode-rail-header">
                  <h2 className="section-heading" style={{ margin: 0 }}>
                    {world === 'train'
                      ? `Training Drills (${worldDrills.length})`
                      : `Interactive Games (${worldDrills.length})`}
                  </h2>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setTab('builder')}
                  >
                    <Plus size={15} />
                    Create Custom
                  </button>
                </div>

                <div className="mode-rail">
                  {worldDrills.map((d) => {
                    const isSelected = d.id === selectedDrill.id;
                    const drillPb = getDrillPersonalBest(sessions, d.id, activeAthlete.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        className={`drill-row ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSelectDrill(d)}
                      >
                        <div className="drill-row-main">
                          <div className="drill-row-title">
                            <span>{d.name}</span>
                            {d.isCustom && <span className="tag tag-accent">Custom</span>}
                            {drillPb?.bestAvgMs && (
                              <span className="tag mono">PB {drillPb.bestAvgMs}ms</span>
                            )}
                          </div>
                          <div className="drill-row-sub">{d.subtitle}</div>
                          <div className="drill-row-meta mono">
                            <span>{MODE_LABELS[d.mode].label}</span>
                            <span>·</span>
                            <span>
                              {d.mode === 'quiz_buzzer'
                                ? 'Lockout'
                                : d.mode === 'hot_potato'
                                  ? 'Random fuse'
                                  : d.mode === 'tug_of_war'
                                    ? '2P push'
                                    : d.endCondition === 'time'
                                      ? `${d.durationSec}s`
                                      : `${d.targetHits} hits`}
                            </span>
                            <span>·</span>
                            <span>{d.minPods}+ pods</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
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
            updateStatus={updateStatus}
            onCheckUpdate={() => void handleCheckUpdate()}
            onApplyOta={(bundleId) => void applyStagedUpdate(bundleId)}
            onReloadPwa={() => window.location.reload()}
            onResetBuiltIn={() => void resetToBuiltInBundle()}
          />
        )}

        {tab === 'history' && (
          <HistoryPanel
            sessions={sessions}
            athletes={athletes}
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
