import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  ChevronRight,
  Download,
  Gamepad2,
  Moon,
  Play,
  Plus,
  RefreshCw,
  Sun,
  User,
  X,
  Zap,
} from 'lucide-react';
import { podManager } from './ble/PodManager';
import type { DiagnosticLogEntry, PodState, TransportKind } from './ble/types';
import {
  getDrillWorld,
  MODE_LABELS,
  PRESET_DRILLS,
  type ArenaFormation,
  type AthleteProfile,
  type DrillConfig,
  type SessionRecord,
} from './domain/drills';
import { DrillRunner, type LiveSessionState, type StartMode } from './engine/DrillRunner';
import {
  addAthlete,
  deleteCustomDrill,
  deleteSession,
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
import { ActivityGraphic } from './components/ActivityGraphic';
import { ActivitySetupSheet } from './components/ActivitySetupSheet';
import { DrillBuilder } from './components/DrillBuilder';
import { HistoryPanel } from './components/HistoryPanel';
import { HotColdRadarView } from './components/HotColdRadarView';
import { LiveArenaOverlay } from './components/LiveArenaOverlay';
import { PodsPanel } from './components/PodsPanel';

type TabId = 'train' | 'play' | 'pods' | 'history';

function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = safe / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function getShortMeta(d: DrillConfig): string {
  if (d.mode === 'hot_cold_radar') return `BLE Radar · ${d.minPods}+ pods`;
  if (d.mode === 'quiz_buzzer') return `Lockout · ${d.minPods}+ pods`;
  if (d.mode === 'hot_potato') return `Fuse · ${d.minPods}+ pods`;
  if (d.mode === 'tug_of_war') return `2P Line · ${d.minPods}+ pods`;
  const dur = d.endCondition === 'time' ? `${d.durationSec}s` : `${d.targetHits} hits`;
  return `${dur} · ${d.minPods}+ pods`;
}

export function App() {
  const runnerRef = useRef<DrillRunner | null>(null);
  if (!runnerRef.current) {
    runnerRef.current = new DrillRunner(podManager);
  }
  const runner = runnerRef.current;

  const [tab, setTab] = useState<TabId>('train');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [formation, setFormation] = useState<ArenaFormation>(() => loadFormation());
  const [courtMode, setCourtMode] = useState(false);
  const [startMode, setStartMode] = useState<StartMode>('now');
  const [radarGlowHint, setRadarGlowHint] = useState(false);

  const [setupDrill, setSetupDrill] = useState<DrillConfig | null>(null);
  const [radarActive, setRadarActive] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);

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
    if (
      next.state === 'ota-ready' ||
      next.state === 'pwa-update' ||
      next.state === 'native-update'
    ) {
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

  const trainDrills = useMemo(
    () => allDrills.filter((d) => getDrillWorld(d) === 'train'),
    [allDrills]
  );

  const playDrills = useMemo(() => {
    const order = [
      'hot_cold_radar',
      'quiz_buzzer',
      'hot_potato',
      'tug_of_war',
      'versus_2p',
      'memory_sequence',
      'all_out',
    ];
    return allDrills
      .filter((d) => getDrillWorld(d) === 'play')
      .sort((a, b) => {
        const ai = order.indexOf(a.mode);
        const bi = order.indexOf(b.mode);
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
  }, [allDrills]);

  const activeDrillId = live.drill?.id ?? setupDrill?.id ?? trainDrills[0]?.id ?? '';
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

  useEffect(() => {
    const finished = live.finishedSession;
    if (finished && finished.id !== lastSavedSessionId.current) {
      lastSavedSessionId.current = finished.id;
      setSessions(saveSession(finished));
    }
  }, [live.finishedSession]);

  // Keyboard shortcuts: 1-9 tap virtual pods, Escape closes modal or stops active drill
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
      if (e.key === 'Escape') {
        if (radarActive) {
          setRadarActive(false);
          return;
        }
        if (live.phase !== 'idle') {
          void runner.stop(true);
          return;
        }
        if (setupDrill) {
          setSetupDrill(null);
          return;
        }
        if (builderOpen) {
          setBuilderOpen(false);
          return;
        }
      }
      if (transportKind === 'virtual' && e.key >= '1' && e.key <= '9') {
        const slot = Number(e.key);
        const pod = pods.find((p) => p.slot === slot);
        if (pod) podManager.simulateTap(pod.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [live.phase, pods, runner, transportKind, radarActive, setupDrill, builderOpen]);

  const handleOpenSetup = (drill: DrillConfig) => {
    setRunError(null);
    if (drill.mode === 'tug_of_war') setFormation('line');
    else if (drill.mode === 'home_base') setFormation('star');
    setSetupDrill(drill);
  };

  const handleLaunchDrill = async (drill: DrillConfig, overrideMode?: StartMode) => {
    setRunError(null);
    setSetupDrill(null);
    setBuilderOpen(false);

    if (drill.mode === 'hot_cold_radar') {
      if (pods.length < 1) {
        setRunError('Connect at least 1 pod (or switch to Simulator) to play Hotter & Colder.');
        return;
      }
      setRadarActive(true);
      return;
    }

    if (drill.mode === 'tug_of_war') setFormation('line');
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

  const isLiveOverlayOpen = live.phase !== 'idle';

  const clockValue =
    live.phase === 'armed'
      ? 'READY'
      : live.phase === 'resting'
        ? `00:${String(live.restRemainingSec).padStart(2, '0')}.0`
        : live.remainingMs !== null
          ? formatClock(live.remainingMs)
          : formatClock(live.elapsedMs);

  const navItems: Array<{ id: TabId; label: string; icon: typeof Zap }> = [
    { id: 'train', label: 'Train', icon: Zap },
    { id: 'play', label: 'Play', icon: Gamepad2 },
    { id: 'pods', label: 'Pods', icon: Bluetooth },
    { id: 'history', label: 'History', icon: BarChart3 },
  ];

  const renderPodStrip = () => (
    <button
      type="button"
      className="pod-status-strip"
      onClick={() => setTab('pods')}
      aria-label="Manage connected pods"
    >
      <div className="pod-mini-dots" aria-hidden="true">
        {pods.length === 0 ? (
          <span className="pod-mini-dot offline" />
        ) : (
          pods.slice(0, 6).map((p) => (
            <span
              key={p.id}
              className={`pod-mini-dot ${transportKind === 'virtual' ? 'virtual' : 'ready'}`}
            />
          ))
        )}
      </div>
      <span className="pod-strip-text">
        {pods.length === 0
          ? 'No pods connected — tap to pair'
          : transportKind === 'virtual'
            ? `${pods.length} Virtual Pods ready`
            : `${pods.length} BlazePod${pods.length > 1 ? 's' : ''} connected`}
      </span>
      <ChevronRight size={16} className="pod-strip-arrow" />
    </button>
  );

  const renderActivityHome = (
    title: string,
    subtitle: string,
    list: DrillConfig[],
    showCreateButton: boolean
  ) => {
    const hero = list[0];
    const rest = list.slice(1);
    const heroPb = hero ? getDrillPersonalBest(sessions, hero.id, activeAthlete.id) : null;

    return (
      <div className="hub-stack">
        <div className="home-hero-head">
          <div>
            <h1 className="home-title">{title}</h1>
            <p className="home-subtitle">{subtitle}</p>
          </div>
          {showCreateButton && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setBuilderOpen(true)}
            >
              <Plus size={16} />
              Custom
            </button>
          )}
        </div>

        {renderPodStrip()}

        {runError && (
          <div className="notice notice-error">
            <div>{runError}</div>
          </div>
        )}

        {/* Expressive Hero Featured Card */}
        {hero && (
          <div
            className="hero-activity-card"
            role="button"
            tabIndex={0}
            onClick={() => handleOpenSetup(hero)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenSetup(hero);
              }
            }}
          >
            <div className="hero-activity-art">
              <ActivityGraphic mode={hero.mode} className="activity-svg-hero" />
            </div>
            <div className="hero-activity-body">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="sheet-kicker mono">FEATURED · {MODE_LABELS[hero.mode].label}</span>
                {heroPb?.bestAvgMs && (
                  <span className="meta-pill meta-pill-pb mono">PB {heroPb.bestAvgMs} ms</span>
                )}
              </div>
              <h2 className="hero-activity-title">{hero.name}</h2>
              <p className="hero-activity-sub">{hero.subtitle}</p>
              <div className="hero-activity-footer">
                <span className="meta-pill mono">{getShortMeta(hero)}</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleLaunchDrill(hero);
                  }}
                >
                  <Play size={15} />
                  Quick Start
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2-Column Visual Activity Grid */}
        <div className="activity-grid">
          {rest.map((d) => {
            const pb = getDrillPersonalBest(sessions, d.id, activeAthlete.id);
            return (
              <button
                key={d.id}
                type="button"
                className="activity-tile"
                onClick={() => handleOpenSetup(d)}
              >
                <div className="activity-tile-art">
                  <ActivityGraphic mode={d.mode} />
                  {d.isCustom && <span className="tile-badge mono">CUSTOM</span>}
                  {pb?.bestAvgMs && !d.isCustom && (
                    <span className="tile-badge tile-badge-pb mono">{pb.bestAvgMs} ms</span>
                  )}
                </div>
                <div className="activity-tile-body">
                  <div className="activity-tile-title">{d.name}</div>
                  <div className="activity-tile-meta mono">{getShortMeta(d)}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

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
              title="Manage BlazePods"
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
        {/* Safe Idle OTA Update Banners */}
        {!isLiveOverlayOpen && !radarActive && !updateBannerDismissed && updateStatus.state === 'ota-ready' && (
          <div className="update-banner notice notice-success">
            <div>
              <strong>Update Ready ({updateStatus.remote.version})</strong> — downloaded safely.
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

        {!isLiveOverlayOpen && !radarActive && !updateBannerDismissed && updateStatus.state === 'pwa-update' && (
          <div className="update-banner notice notice-success">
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

        {!isLiveOverlayOpen && !radarActive && !updateBannerDismissed && updateStatus.state === 'native-update' && (
          <div className="update-banner notice notice-warn">
            <div>
              <strong>Android Update Ready (v{updateStatus.remote.nativeVersion})</strong>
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

        {tab === 'train' &&
          renderActivityHome(
            'Train',
            `Reflex & agility drills for ${activeAthlete.name}`,
            trainDrills,
            true
          )}

        {tab === 'play' &&
          renderActivityHome(
            'Play',
            'Bluetooth radar hunts, quiz buzzers & interactive light games',
            playDrills,
            false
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

      {/* Clean 4-Tab Material 3 Expressive Bottom Navigation */}
      <nav className="nav-mobile" aria-label="Mobile navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-mobile-btn ${active ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span className="nav-mobile-pill">
                <Icon size={20} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Stage 2: Sliding Setup Bottom Sheet */}
      {setupDrill && (
        <ActivitySetupSheet
          drill={setupDrill}
          pods={pods}
          formation={formation}
          onChangeFormation={setFormation}
          startMode={startMode}
          onChangeStartMode={setStartMode}
          radarGlowHint={radarGlowHint}
          onChangeRadarGlowHint={setRadarGlowHint}
          personalBestMs={
            getDrillPersonalBest(sessions, setupDrill.id, activeAthlete.id)?.bestAvgMs ?? null
          }
          onStart={() => void handleLaunchDrill(setupDrill)}
          onOpenPods={() => {
            setSetupDrill(null);
            setTab('pods');
          }}
          onClose={() => setSetupDrill(null)}
        />
      )}

      {/* Custom Drill Studio Sliding Sheet */}
      {builderOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Custom Drill Builder"
          onClick={() => setBuilderOpen(false)}
        >
          <div className="bottom-sheet builder-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" aria-hidden="true" />
            <div className="sheet-header" style={{ marginBottom: 12 }}>
              <h2 className="sheet-title">Custom Drill Studio</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBuilderOpen(false)}
                aria-label="Close builder"
              >
                <X size={18} />
              </button>
            </div>
            <div className="builder-sheet-scroll">
              <DrillBuilder
                customDrills={customDrills}
                onSaveDrill={(drill) => setCustomDrills(saveCustomDrill(drill))}
                onDeleteDrill={(id) => setCustomDrills(deleteCustomDrill(id))}
                onRunDrill={(drill) => void handleLaunchDrill(drill)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Stage 3a: Full-Bleed Hotter & Colder Radar Game */}
      {radarActive && (
        <HotColdRadarView
          manager={podManager}
          pods={pods}
          transportKind={transportKind}
          initialGlowHint={radarGlowHint}
          onExit={() => setRadarActive(false)}
        />
      )}

      {/* Stage 3b: Full-Bleed Live Arena & Post-Run Celebration */}
      {isLiveOverlayOpen && !radarActive && (
        <LiveArenaOverlay
          live={live}
          pods={pods}
          transportKind={transportKind}
          formation={formation}
          courtMode={courtMode}
          isNewPb={isNewPb}
          livePbDeltaMs={livePbDeltaMs}
          clockValue={clockValue}
          onToggleCourtMode={() => setCourtMode((v) => !v)}
          onStop={() => void runner.stop(true)}
          onResetBuzzer={(award) => runner.resetBuzzerRound(award)}
          onTapVirtualPod={(podId) => podManager.simulateTap(podId)}
          onRunAgain={(d) => void handleLaunchDrill(d)}
          onExit={() => {
            setCourtMode(false);
            runner.dismissFinished();
          }}
        />
      )}
    </div>
  );
}

export default App;
