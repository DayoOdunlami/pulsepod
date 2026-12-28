import { useMemo, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { MODE_LABELS, type AthleteProfile, type SessionRecord } from '../domain/drills';
import { downloadTextFile, sessionToCsv } from '../storage/store';
import { ReactionChart } from './ReactionChart';

interface HistoryPanelProps {
  sessions: SessionRecord[];
  athletes: AthleteProfile[];
  onDeleteSession: (sessionId: string) => void;
}

export function HistoryPanel({
  sessions,
  athletes,
  onDeleteSession,
}: HistoryPanelProps) {
  const [athleteFilter, setAthleteFilter] = useState<string>('all');
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);

  const filteredSessions = useMemo(
    () =>
      athleteFilter === 'all'
        ? sessions
        : sessions.filter((s) => s.athleteId === athleteFilter),
    [sessions, athleteFilter]
  );

  const selected =
    filteredSessions.find((s) => s.id === selectedId) ?? filteredSessions[0] ?? null;

  if (sessions.length === 0) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">History & Coaching Analytics</h1>
            <p className="page-subtitle">
              Every completed session is saved locally with Personal Bests, fatigue splits,
              left/right side balance, per-pod breakdown, and raw CSV export.
            </p>
          </div>
        </div>
        <div className="panel">
          <p className="hint-text" style={{ margin: 0 }}>
            No sessions recorded yet. Run any drill from the <strong>Train</strong> tab to see your
            reaction curve, fatigue split, left/right balance, and CSV export here.
          </p>
        </div>
      </div>
    );
  }

  const maxPodAvg = Math.max(
    1,
    ...(selected?.stats.perPod.map((p) => p.avgMs ?? 0) ?? [1])
  );

  const fatigueLabel = (() => {
    const d = selected?.stats.fatigueDeltaMs;
    if (d === null || d === undefined) return null;
    if (d <= -10) return { text: `Negative split (${d} ms faster in 2nd half)`, tone: 'good' };
    if (d >= 15) return { text: `Endurance fade (+${d} ms slower in 2nd half)`, tone: 'warn' };
    return { text: `Steady pace (${d >= 0 ? `+${d}` : d} ms split)`, tone: 'neutral' };
  })();

  const balanceLabel = (() => {
    const l = selected?.stats.leftAvgMs;
    const r = selected?.stats.rightAvgMs;
    if (!l || !r) return null;
    const diff = r - l;
    if (Math.abs(diff) < 12) return { text: `Balanced (±${Math.abs(diff)} ms)`, tone: 'good' };
    return diff > 0
      ? { text: `Right side +${diff} ms slower`, tone: 'warn' }
      : { text: `Left side +${Math.abs(diff)} ms slower`, tone: 'warn' };
  })();

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">History & Coaching Analytics</h1>
          <p className="page-subtitle">
            {filteredSessions.length} saved session{filteredSessions.length !== 1 ? 's' : ''} —
            fatigue splits, left/right symmetry, and raw hit CSV export.
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {athletes.length > 1 && (
            <select
              className="select"
              style={{ minHeight: 44 }}
              aria-label="Filter history by athlete"
              value={athleteFilter}
              onChange={(e) => setAthleteFilter(e.target.value)}
            >
              <option value="all">All Athletes</option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          {selected && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const csv = sessionToCsv(selected);
                const safeName = selected.drillName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                downloadTextFile(`pulsepod-${safeName}-${selected.id}.csv`, csv);
              }}
            >
              <Download size={17} />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {selected && (
        <div className="panel" style={{ marginBottom: 20 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 16,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{selected.drillName}</h2>
              <div className="hint-text" style={{ marginTop: 2 }}>
                <strong>{selected.athleteName}</strong> • {MODE_LABELS[selected.mode].label} •{' '}
                {new Date(selected.startedAt).toLocaleString()} • {selected.podCount} pods (
                {selected.transportKind})
              </div>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onDeleteSession(selected.id)}
            >
              <Trash2 size={15} />
              Delete
            </button>
          </div>

          <div className="live-metrics-row">
            <div className="metric-cell">
              <div className="metric-label">Avg Reaction</div>
              <div className="metric-value mono">
                {selected.stats.avgMs !== null ? `${selected.stats.avgMs} ms` : '—'}
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-label">Fastest</div>
              <div className="metric-value mono">
                {selected.stats.fastestMs !== null ? `${selected.stats.fastestMs} ms` : '—'}
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-label">Consistency (σ)</div>
              <div className="metric-value mono">
                {selected.stats.stdDevMs !== null ? `±${selected.stats.stdDevMs} ms` : '—'}
              </div>
            </div>
            <div className="metric-cell">
              <div className="metric-label">Accuracy</div>
              <div className="metric-value mono">{selected.stats.accuracyPct}%</div>
            </div>
          </div>

          {/* Coaching Insights: Fatigue Split + Left/Right Symmetry */}
          {(fatigueLabel || balanceLabel) && (
            <div className="insight-grid">
              <div className="insight-cell">
                <div className="metric-label">Fatigue Split (1st vs 2nd Half)</div>
                {fatigueLabel ? (
                  <>
                    <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
                      {selected.stats.firstHalfAvgMs} ms → {selected.stats.secondHalfAvgMs} ms
                    </div>
                    <div className={`insight-note tone-${fatigueLabel.tone}`}>
                      {fatigueLabel.text}
                    </div>
                  </>
                ) : (
                  <div className="hint-text" style={{ marginTop: 4 }}>
                    Needs 4+ timed hits
                  </div>
                )}
              </div>

              <div className="insight-cell">
                <div className="metric-label">Left vs Right Side Symmetry</div>
                {balanceLabel ? (
                  <>
                    <div className="mono" style={{ fontWeight: 700, marginTop: 4 }}>
                      L {selected.stats.leftAvgMs} ms · R {selected.stats.rightAvgMs} ms
                    </div>
                    <div className={`insight-note tone-${balanceLabel.tone}`}>
                      {balanceLabel.text}
                    </div>
                  </>
                ) : (
                  <div className="hint-text" style={{ marginTop: 4 }}>
                    Hit pods on both sides to compare
                  </div>
                )}
              </div>
            </div>
          )}

          {selected.mode === 'versus_2p' && (
            <div className="versus-strip" style={{ marginTop: 14 }}>
              <div className="versus-side">
                <span>Player 1</span>
                <strong className="mono">
                  {selected.stats.p1Hits} hits
                  {selected.stats.p1AvgMs ? ` (${selected.stats.p1AvgMs} ms)` : ''}
                </strong>
              </div>
              <div className="versus-side">
                <span>Player 2</span>
                <strong className="mono">
                  {selected.stats.p2Hits} hits
                  {selected.stats.p2AvgMs ? ` (${selected.stats.p2AvgMs} ms)` : ''}
                </strong>
              </div>
            </div>
          )}

          <h3 className="section-heading" style={{ marginTop: 18 }}>
            Hit-by-Hit Reaction Curve
          </h3>
          <ReactionChart hits={selected.hits} avgMs={selected.stats.avgMs} />

          {selected.stats.perPod.length > 0 && (
            <>
              <h3 className="section-heading">Per-Pod Speed Breakdown</h3>
              <div className="bar-list">
                {selected.stats.perPod.map((p) => {
                  const pct = p.avgMs ? Math.max(8, Math.round((p.avgMs / maxPodAvg) * 100)) : 0;
                  return (
                    <div key={p.podId} className="bar-row">
                      <span style={{ fontWeight: 600 }}>{p.podName}</span>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="mono" style={{ textAlign: 'right' }}>
                        {p.avgMs !== null ? `${p.avgMs} ms` : `${p.hits} hits`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      <h2 className="section-heading">All Sessions</h2>
      <div className="drill-list">
        {filteredSessions.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`drill-row ${selected?.id === s.id ? 'selected' : ''}`}
            onClick={() => setSelectedId(s.id)}
          >
            <div className="drill-row-main">
              <div className="drill-row-title">
                <span>{s.drillName}</span>
                <span className="tag">{s.athleteName}</span>
                <span className="tag">{MODE_LABELS[s.mode].label}</span>
              </div>
              <div className="drill-row-sub">{new Date(s.startedAt).toLocaleString()}</div>
            </div>
            <div className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
              <div>
                {s.stats.avgMs !== null ? `${s.stats.avgMs} ms avg` : `${s.stats.totalHits} hits`}
              </div>
              <div className="hint-text" style={{ fontWeight: 500 }}>
                {s.stats.totalHits} hits • {s.stats.accuracyPct}%
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
