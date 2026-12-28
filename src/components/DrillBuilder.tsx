import { useState } from 'react';
import { Play, Plus, Save, Trash2 } from 'lucide-react';
import { POD_COLOR_LIST, type PodColorId } from '../ble/protocol';
import {
  createBlankCustomDrill,
  MODE_LABELS,
  type DrillConfig,
  type DrillMode,
  type EndCondition,
  type TransitionMode,
} from '../domain/drills';

interface DrillBuilderProps {
  customDrills: DrillConfig[];
  onSaveDrill: (drill: DrillConfig) => void;
  onDeleteDrill: (drillId: string) => void;
  onRunDrill: (drill: DrillConfig) => void;
}

const ALL_MODES: DrillMode[] = [
  'speed_reflex',
  'go_no_go',
  'color_hunt',
  'home_base',
  'survival',
  'quiz_buzzer',
  'hot_potato',
  'tug_of_war',
  'versus_2p',
  'memory_sequence',
  'all_out',
];

export function DrillBuilder({
  customDrills,
  onSaveDrill,
  onDeleteDrill,
  onRunDrill,
}: DrillBuilderProps) {
  const [draft, setDraft] = useState<DrillConfig>(() => createBlankCustomDrill());
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const toggleTargetColor = (colorId: PodColorId) => {
    setDraft((prev) => {
      const exists = prev.targetColors.includes(colorId);
      if (exists && prev.targetColors.length === 1) return prev;
      const next = exists
        ? prev.targetColors.filter((c) => c !== colorId)
        : [...prev.targetColors, colorId];
      return { ...prev, targetColors: next };
    });
  };

  const handleSave = () => {
    const clean: DrillConfig = {
      ...draft,
      name: draft.name.trim() || 'Untitled Drill',
      subtitle: draft.subtitle.trim() || MODE_LABELS[draft.mode].summary,
      isCustom: true,
    };
    onSaveDrill(clean);
    setDraft(clean);
    setSavedNotice(`Saved "${clean.name}" to your drill library.`);
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleSaveAndRun = () => {
    const clean: DrillConfig = {
      ...draft,
      name: draft.name.trim() || 'Untitled Drill',
      subtitle: draft.subtitle.trim() || MODE_LABELS[draft.mode].summary,
      isCustom: true,
    };
    onSaveDrill(clean);
    onRunDrill(clean);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Custom Drill Builder</h1>
          <p className="page-subtitle">
            Build unlimited drills with any pod count, colour logic, timeout window, and round
            structure. Saved offline on your device with zero subscription gates.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setDraft(createBlankCustomDrill());
            setSavedNotice(null);
          }}
        >
          <Plus size={18} />
          New Blank Drill
        </button>
      </div>

      {savedNotice && (
        <div className="notice notice-success" style={{ marginBottom: 16 }}>
          {savedNotice}
        </div>
      )}

      <div className="panel">
        <div className="form-grid form-grid-2">
          <div className="field">
            <label htmlFor="drill-name">Drill Name</label>
            <input
              id="drill-name"
              className="input"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g. Squash Ghosting 6-Pod"
            />
          </div>

          <div className="field">
            <label htmlFor="drill-mode">Logic Mode</label>
            <select
              id="drill-mode"
              className="select"
              value={draft.mode}
              onChange={(e) => {
                const mode = e.target.value as DrillMode;
                const minPods =
                  mode === 'color_hunt' || mode === 'home_base' || mode === 'memory_sequence'
                    ? 3
                    : mode === 'speed_reflex'
                      ? 1
                      : 2;
                setDraft({ ...draft, mode, minPods });
              }}
            >
              {ALL_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m].label}
                </option>
              ))}
            </select>
            <span className="field-help">{MODE_LABELS[draft.mode].summary}</span>
          </div>
        </div>

        <div className="field" style={{ marginTop: 16 }}>
          <label htmlFor="drill-subtitle">Short Note</label>
          <input
            id="drill-subtitle"
            className="input"
            value={draft.subtitle}
            onChange={(e) => setDraft({ ...draft, subtitle: e.target.value })}
            placeholder="Optional coaching cue or setup note"
          />
        </div>

        <div className="field" style={{ marginTop: 18 }}>
          <label>Target Light Colours</label>
          <div className="color-picker-row">
            {POD_COLOR_LIST.map((c) => {
              const active = draft.targetColors.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`color-chip ${active ? 'selected' : ''}`}
                  onClick={() => toggleTargetColor(c.id)}
                  aria-pressed={active}
                >
                  <span className="color-dot" style={{ backgroundColor: c.hex }} />
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        {draft.mode === 'go_no_go' && (
          <div className="form-grid form-grid-2" style={{ marginTop: 18 }}>
            <div className="field">
              <label htmlFor="distractor-color">Distractor (Do Not Tap) Colour</label>
              <select
                id="distractor-color"
                className="select"
                value={draft.distractorColor}
                onChange={(e) =>
                  setDraft({ ...draft, distractorColor: e.target.value as PodColorId })
                }
              >
                {POD_COLOR_LIST.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="distractor-chance">
                Distractor Frequency ({Math.round(draft.distractorChance * 100)}%)
              </label>
              <input
                id="distractor-chance"
                type="range"
                min={10}
                max={60}
                step={5}
                value={Math.round(draft.distractorChance * 100)}
                onChange={(e) =>
                  setDraft({ ...draft, distractorChance: Number(e.target.value) / 100 })
                }
              />
            </div>
          </div>
        )}

        {draft.mode === 'versus_2p' && (
          <div className="field" style={{ marginTop: 18 }}>
            <label htmlFor="p2-color">Player 2 Colour</label>
            <select
              id="p2-color"
              className="select"
              value={draft.player2Color}
              onChange={(e) =>
                setDraft({ ...draft, player2Color: e.target.value as PodColorId })
              }
            >
              {POD_COLOR_LIST.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="form-grid form-grid-3" style={{ marginTop: 18 }}>
          <div className="field">
            <label htmlFor="transition-mode">Light Transition</label>
            <select
              id="transition-mode"
              className="select"
              value={draft.transition}
              onChange={(e) =>
                setDraft({ ...draft, transition: e.target.value as TransitionMode })
              }
            >
              <option value="hit">Wait for Tap</option>
              <option value="hit_or_timeout">Tap or Timeout</option>
              <option value="fixed_tempo">Fixed Tempo</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="light-timeout">Light Timeout (ms)</label>
            <input
              id="light-timeout"
              type="number"
              className="input mono"
              min={350}
              max={10000}
              step={100}
              value={draft.lightTimeoutMs}
              onChange={(e) =>
                setDraft({ ...draft, lightTimeoutMs: Math.max(350, Number(e.target.value)) })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="sim-lights">Simultaneous Active Pods</label>
            <input
              id="sim-lights"
              type="number"
              className="input mono"
              min={1}
              max={6}
              value={draft.simultaneousLights}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  simultaneousLights: Math.max(1, Math.min(6, Number(e.target.value))),
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="delay-min">Min Delay Between Lights (ms)</label>
            <input
              id="delay-min"
              type="number"
              className="input mono"
              min={0}
              max={5000}
              step={50}
              value={draft.delayMinMs}
              onChange={(e) =>
                setDraft({ ...draft, delayMinMs: Math.max(0, Number(e.target.value)) })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="delay-max">Max Delay Between Lights (ms)</label>
            <input
              id="delay-max"
              type="number"
              className="input mono"
              min={0}
              max={5000}
              step={50}
              value={draft.delayMaxMs}
              onChange={(e) =>
                setDraft({ ...draft, delayMaxMs: Math.max(0, Number(e.target.value)) })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="end-cond">Round Ends By</label>
            <select
              id="end-cond"
              className="select"
              value={draft.endCondition}
              onChange={(e) =>
                setDraft({ ...draft, endCondition: e.target.value as EndCondition })
              }
            >
              <option value="time">Timer (Seconds)</option>
              <option value="hits">Hit Count</option>
            </select>
          </div>

          {draft.endCondition === 'time' ? (
            <div className="field">
              <label htmlFor="duration-sec">Round Duration (sec)</label>
              <input
                id="duration-sec"
                type="number"
                className="input mono"
                min={5}
                max={300}
                value={draft.durationSec}
                onChange={(e) =>
                  setDraft({ ...draft, durationSec: Math.max(5, Number(e.target.value)) })
                }
              />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="target-hits">Target Hits per Round</label>
              <input
                id="target-hits"
                type="number"
                className="input mono"
                min={3}
                max={200}
                value={draft.targetHits}
                onChange={(e) =>
                  setDraft({ ...draft, targetHits: Math.max(3, Number(e.target.value)) })
                }
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="rounds">Rounds</label>
            <input
              id="rounds"
              type="number"
              className="input mono"
              min={1}
              max={10}
              value={draft.rounds}
              onChange={(e) =>
                setDraft({ ...draft, rounds: Math.max(1, Math.min(10, Number(e.target.value))) })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="rest-sec">Rest Between Rounds (sec)</label>
            <input
              id="rest-sec"
              type="number"
              className="input mono"
              min={3}
              max={120}
              value={draft.restSec}
              onChange={(e) =>
                setDraft({ ...draft, restSec: Math.max(3, Number(e.target.value)) })
              }
            />
          </div>
        </div>

        <div className="form-grid form-grid-2" style={{ marginTop: 18 }}>
          <label className="toggle-row">
            <span>
              <strong>Audio Cues</strong>
              <span className="field-help" style={{ display: 'block' }}>
                Countdown ticks, hit chimes, and error tone
              </span>
            </span>
            <input
              type="checkbox"
              checked={draft.soundEnabled}
              onChange={(e) => setDraft({ ...draft, soundEnabled: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>
              <strong>Voice Colour Callouts</strong>
              <span className="field-help" style={{ display: 'block' }}>
                Speaks target colour aloud in Colour Hunt
              </span>
            </span>
            <input
              type="checkbox"
              checked={draft.voiceEnabled}
              onChange={(e) => setDraft({ ...draft, voiceEnabled: e.target.checked })}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 22 }}>
          <button type="button" className="btn btn-primary" onClick={handleSaveAndRun}>
            <Play size={18} />
            Save & Start Drill
          </button>
          <button type="button" className="btn" onClick={handleSave}>
            <Save size={18} />
            Save to Library
          </button>
        </div>
      </div>

      {customDrills.length > 0 && (
        <>
          <h2 className="section-heading">Your Saved Custom Drills ({customDrills.length})</h2>
          <div className="drill-list">
            {customDrills.map((d) => (
              <div key={d.id} className="drill-row">
                <div className="drill-row-main">
                  <div className="drill-row-title">
                    <span>{d.name}</span>
                    <span className="tag tag-accent">{MODE_LABELS[d.mode].label}</span>
                  </div>
                  <div className="drill-row-sub">{d.subtitle}</div>
                  <div className="drill-row-meta mono">
                    <span>
                      {d.endCondition === 'time' ? `${d.durationSec}s` : `${d.targetHits} hits`}
                    </span>
                    <span>•</span>
                    <span>
                      {d.rounds} round{d.rounds > 1 ? 's' : ''}
                    </span>
                    <span>•</span>
                    <span>{d.delayMinMs}–{d.delayMaxMs} ms delay</span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setDraft({ ...d })}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onRunDrill(d)}
                  >
                    <Play size={15} />
                    Run
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Delete ${d.name}`}
                    onClick={() => onDeleteDrill(d.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
