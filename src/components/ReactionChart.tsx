import type { HitRecord } from '../domain/drills';

interface ReactionChartProps {
  hits: HitRecord[];
  avgMs: number | null;
}

export function ReactionChart({ hits, avgMs }: ReactionChartProps) {
  const timed = hits.filter(
    (h): h is HitRecord & { reactionMs: number } =>
      h.outcome === 'hit' && typeof h.reactionMs === 'number' && h.reactionMs > 0
  );

  if (timed.length < 2) {
    return (
      <p className="hint-text" style={{ margin: '8px 0 0' }}>
        Complete at least 2 timed hits to chart your reaction curve.
      </p>
    );
  }

  const width = 560;
  const height = 184;
  const pad = { top: 24, right: 16, bottom: 28, left: 46 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = timed.map((t) => t.reactionMs);
  const maxVal = Math.max(...values, avgMs ?? 0) * 1.12;
  const minVal = Math.max(0, Math.min(...values) * 0.85);
  const span = Math.max(50, maxVal - minVal);

  const xFor = (i: number) =>
    pad.left + (i / Math.max(1, timed.length - 1)) * plotW;
  const yFor = (v: number) => pad.top + plotH - ((v - minVal) / span) * plotH;

  const points = timed.map((t, i) => `${xFor(i).toFixed(1)},${yFor(t.reactionMs).toFixed(1)}`).join(' ');
  const fastest = Math.min(...values);
  const yTicks = [Math.round(minVal), Math.round((minVal + maxVal) / 2), Math.round(maxVal)];

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label="Hit by hit reaction time in milliseconds"
      >
        {yTicks.map((tick) => {
          const y = yFor(tick);
          return (
            <g key={tick}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 4"
              />
              <text
                x={pad.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--text-muted)"
                className="mono"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {avgMs !== null && (
          <g>
            <line
              x1={pad.left}
              x2={width - pad.right}
              y1={yFor(avgMs)}
              y2={yFor(avgMs)}
              stroke="var(--warn)"
              strokeWidth="1.5"
              strokeDasharray="6 4"
            />
            <text
              x={width - pad.right}
              y={13}
              textAnchor="end"
              fontSize="11"
              fill="var(--warn)"
              className="mono"
            >
              Avg {avgMs} ms · Best {fastest} ms
            </text>
          </g>
        )}

        <polyline
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />

        {timed.map((t, i) => {
          const isBest = t.reactionMs === fastest;
          return (
            <circle
              key={t.id}
              cx={xFor(i)}
              cy={yFor(t.reactionMs)}
              r={isBest ? 4.5 : 3}
              fill={isBest ? 'var(--success)' : 'var(--accent)'}
            >
              <title>{`Hit ${i + 1}: ${t.reactionMs} ms (${t.podName})`}</title>
            </circle>
          );
        })}

        <text
          x={pad.left}
          y={height - 6}
          fontSize="11"
          fill="var(--text-muted)"
          className="mono"
        >
          Hit 1
        </text>
        <text
          x={width - pad.right}
          y={height - 6}
          textAnchor="end"
          fontSize="11"
          fill="var(--text-muted)"
          className="mono"
        >
          Hit {timed.length}
        </text>
      </svg>
    </div>
  );
}
