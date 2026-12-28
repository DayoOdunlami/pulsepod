import { Bluetooth, Eye, EyeOff, Hand, Play, X } from 'lucide-react';
import type { PodState } from '../ble/types';
import {
  MODE_LABELS,
  type ArenaFormation,
  type DrillConfig,
} from '../domain/drills';
import type { StartMode } from '../engine/DrillRunner';
import { ActivityGraphic } from './ActivityGraphic';

interface ActivitySetupSheetProps {
  drill: DrillConfig;
  pods: PodState[];
  formation: ArenaFormation;
  onChangeFormation: (f: ArenaFormation) => void;
  startMode: StartMode;
  onChangeStartMode: (m: StartMode) => void;
  radarGlowHint: boolean;
  onChangeRadarGlowHint: (v: boolean) => void;
  personalBestMs: number | null;
  onStart: () => void;
  onOpenPods: () => void;
  onClose: () => void;
}

const FORMATIONS: Array<{ id: ArenaFormation; label: string }> = [
  { id: 'arc', label: 'Arc' },
  { id: 'grid', label: 'Grid' },
  { id: 'court', label: 'Court' },
  { id: 'star', label: 'Star' },
  { id: 'line', label: 'Line' },
];

export function ActivitySetupSheet({
  drill,
  pods,
  formation,
  onChangeFormation,
  startMode,
  onChangeStartMode,
  radarGlowHint,
  onChangeRadarGlowHint,
  personalBestMs,
  onStart,
  onOpenPods,
  onClose,
}: ActivitySetupSheetProps) {
  const isRadar = drill.mode === 'hot_cold_radar';
  const needsMorePods = pods.length < drill.minPods;

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Set up ${drill.name}`}
      onClick={onClose}
    >
      <div className="bottom-sheet setup-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />

        <div className="sheet-header">
          <div>
            <span className="sheet-kicker mono">{MODE_LABELS[drill.mode].label}</span>
            <h2 className="sheet-title">{drill.name}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close setup">
            <X size={18} />
          </button>
        </div>

        <div className="setup-hero-art">
          <ActivityGraphic mode={drill.mode} className="activity-svg-lg" />
        </div>

        <p className="setup-description">{drill.subtitle}</p>

        <div className="setup-meta-chips mono">
          <span className="meta-pill">
            {isRadar
              ? 'Live BLE Sonar'
              : drill.mode === 'quiz_buzzer'
                ? 'First-Tap Lockout'
                : drill.mode === 'hot_potato'
                  ? 'Random 8–17s Fuse'
                  : drill.mode === 'tug_of_war'
                    ? '2P Line Push'
                    : drill.endCondition === 'time'
                      ? `${drill.durationSec}s · ${drill.rounds} rd`
                      : `${drill.targetHits} hits`}
          </span>
          <span className="meta-pill">{drill.minPods}+ pods</span>
          {personalBestMs !== null && (
            <span className="meta-pill meta-pill-pb">PB {personalBestMs} ms</span>
          )}
        </div>

        {needsMorePods ? (
          <div className="notice notice-warn" style={{ marginTop: 14 }}>
            <div style={{ flex: 1 }}>
              <strong>
                Needs at least {drill.minPods} pod{drill.minPods > 1 ? 's' : ''}
              </strong>{' '}
              (currently {pods.length} connected).
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenPods}>
              <Bluetooth size={15} />
              Pods
            </button>
          </div>
        ) : isRadar ? (
          <div className="setup-option-block">
            <div className="setup-option-label">Hidden Pod Style</div>
            <div className="setup-toggle-pills">
              <button
                type="button"
                className={`setup-pill-btn ${!radarGlowHint ? 'active' : ''}`}
                onClick={() => onChangeRadarGlowHint(false)}
              >
                <EyeOff size={15} />
                Stealth (Pods Off)
              </button>
              <button
                type="button"
                className={`setup-pill-btn ${radarGlowHint ? 'active' : ''}`}
                onClick={() => onChangeRadarGlowHint(true)}
              >
                <Eye size={15} />
                Glow Hint (Blue→Red)
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="setup-option-block">
              <div className="setup-option-label">Pod Layout</div>
              <div className="formation-pills">
                {FORMATIONS.map((f) => (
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

            <div className="setup-option-block">
              <div className="setup-option-label">Start Trigger</div>
              <div className="setup-toggle-pills">
                <button
                  type="button"
                  className={`setup-pill-btn ${startMode === 'now' ? 'active' : ''}`}
                  onClick={() => onChangeStartMode('now')}
                >
                  <Play size={15} />
                  3-2-1 Countdown
                </button>
                <button
                  type="button"
                  className={`setup-pill-btn ${startMode === 'on_hit' ? 'active' : ''}`}
                  onClick={() => onChangeStartMode('on_hit')}
                >
                  <Hand size={15} />
                  Start on Hit
                </button>
              </div>
            </div>
          </>
        )}

        <div className="sheet-actions">
          <button
            type="button"
            className="btn btn-primary btn-cta-xl"
            onClick={onStart}
            disabled={needsMorePods}
          >
            <Play size={20} />
            {isRadar
              ? 'Start Radar Hunt'
              : startMode === 'on_hit'
                ? 'Arm Pods & Walk In'
                : `Start ${drill.name}`}
          </button>
        </div>
      </div>
    </div>
  );
}
