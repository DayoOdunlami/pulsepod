import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { MODE_LABELS, type SessionRecord } from '../domain/drills';
import { downloadTextFile, sessionToCsv } from '../storage/store';
import { ReactionChart } from './ReactionChart';

interface HistoryPanelProps {
  sessions: SessionRecord[];
  onDeleteSession: (sessionId: string) => void;
}

export function HistoryPanel({ sessions, onDeleteSession }: HistoryPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(sessions[0]?.id ?? null);
  const selected = sessions.find((s) => s.id === selectedId) ?? sessions[0] ?? null;

  if (sessions.length === 0) {
    return (
      <div>
        <div className="page-header">
          <div>
            <h1 className="page-title">History & Analytics</h1>
            <p className="page-subtitle">
              Every completed session is saved locally with per-pod splits, reaction consistency,
              and CSV export.
            </p>
          </div>
        </div>
        <div className="panel">
          <p className="hint-text" style={{ margin: 0 }}>
            No sessions recorded yet. Run any drill from the <strong>Train</strong> tab to see your
            reaction curve, per-pod breakdown, and exportable CSV data here.
          </p>
        </div>
      </div>
    );
  }

  const maxPodAvg = Math.max(
    1,
    ...(selected?.stats.perPod.map((p) => p.avgMs ?? 0) ?? [1])
  );

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">History & Analytics</h1>
          <p className="page-subtitle">
            {sessions.length} saved session{sessions.length > 1 ? 's' : ''} — full reaction
            analytics and raw hit CSV export, completely free.
          </p>
        </div>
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
              <h2 style={{ margin: 0, fontSize: '1.2rem' }}>{selected.drillName}</h2>
              <div className="hint-text" style={{ marginTop: 2 }}>
                {MODE_LABELS[selected.mode].label} • {new Date(selected.startedAt).toLocaleString()} •{' '}
                {selected.podCount} pods ({selected.transportKind})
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

          {selected.mode === 'versus_2p' && (
            <div className="versus-strip">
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
        {sessions.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`drill-row ${selected?.id === s.id ? 'selected' : ''}`}
            onClick={() => setSelectedId(s.id)}
          >
            <div className="drill-row-main">
              <div className="drill-row-title">
                <span>{s.drillName}</span>
                <span className="tag">{MODE_LABELS[s.mode].label}</span>
              </div>
              <div className="drill-row-sub">{new Date(s.startedAt).toLocaleString()}</div>
            </div>
            <div className="mono" style={{ textAlign: 'right', fontWeight: 700 }}>
              <div>{s.stats.avgMs !== null ? `${s.stats.avgMs} ms avg` : `${s.stats.totalHits} hits`}</div>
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
