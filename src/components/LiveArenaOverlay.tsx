import {
  Award,
  Check,
  Download,
  Maximize2,
  Minimize2,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { POD_COLORS } from '../ble/protocol';
import type { PodState, TransportKind } from '../ble/types';
import type { ArenaFormation, DrillConfig } from '../domain/drills';
import type { LiveSessionState } from '../engine/DrillRunner';
import { downloadTextFile, sessionToCsv } from '../storage/store';
import { PodArena } from './PodArena';
import { ReactionChart } from './ReactionChart';

interface LiveArenaOverlayProps {
  live: LiveSessionState;
  pods: PodState[];
  transportKind: TransportKind;
  formation: ArenaFormation;
  courtMode: boolean;
  isNewPb: boolean;
  livePbDeltaMs: number | null;
  clockValue: string;
  onToggleCourtMode: () => void;
  onStop: () => void;
  onResetBuzzer: (awardPoint: boolean) => void;
  onTapVirtualPod: (podId: string) => void;
  onRunAgain: (drill: DrillConfig) => void;
  onExit: () => void;
}

export function LiveArenaOverlay({
  live,
  pods,
  transportKind,
  formation,
  courtMode,
  isNewPb,
  livePbDeltaMs,
  clockValue,
  onToggleCourtMode,
  onStop,
  onResetBuzzer,
  onTapVirtualPod,
  onRunAgain,
  onExit,
}: LiveArenaOverlayProps) {
  const drill = live.drill;
  const isFinished = live.phase === 'finished' && Boolean(live.finishedSession);

  return (
    <div className={`live-fullscreen ${courtMode ? 'live-court-mode' : ''}`}>
      {/* Minimal Top Bar */}
      <header className="live-topbar">
        <div style={{ minWidth: 0 }}>
          <div className="live-title">{drill?.name ?? 'Live Session'}</div>
          <div className="hint-text mono">
            {isFinished
              ? 'Session Complete'
              : live.phase === 'armed'
                ? 'Tap any white pod to begin'
                : drill?.mode === 'quiz_buzzer'
                  ? live.buzzerWinner
                    ? 'Other pods locked out'
                    : 'All buzzers armed'
                  : drill?.mode === 'tug_of_war'
                    ? 'Pull your frontier pod'
                    : drill?.mode === 'hot_potato'
                      ? 'Smack lit pod to pass!'
                      : `Round ${live.currentRound}/${live.totalRounds}${
                          drill?.mode === 'survival' ? ` · ${live.survivalLives} lives` : ''
                        }`}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {!isFinished && (
            <button
              type="button"
              className={`icon-btn ${courtMode ? 'active-chip' : ''}`}
              onClick={onToggleCourtMode}
              aria-label={courtMode ? 'Exit 3m court view' : 'Expand 3m court view'}
              title={courtMode ? 'Exit Court View' : '3m Court View'}
            >
              {courtMode ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={isFinished ? onExit : onStop}
            aria-label={isFinished ? 'Close summary' : 'Stop session'}
          >
            <X size={18} />
          </button>
        </div>
      </header>

      {isFinished && live.finishedSession ? (
        /* Clean Full-Bleed Post-Session Celebration Summary */
        <div className="live-summary-body">
          <div className="summary-hero-head">
            <span className="sheet-kicker mono">COMPLETE</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 className="display" style={{ margin: 0, fontSize: 'clamp(1.6rem, 5vw, 2.3rem)' }}>
                {live.finishedSession.drillName}
              </h2>
              {isNewPb && (
                <span className="pb-badge mono">
                  <Award size={14} />
                  NEW PB
                </span>
              )}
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
            (live.finishedSession.stats.leftAvgMs && live.finishedSession.stats.rightAvgMs)) && (
            <div className="summary-insight-pill mono">
              {live.finishedSession.stats.fatigueDeltaMs !== null && (
                <span>
                  Split: {live.finishedSession.stats.firstHalfAvgMs}→
                  {live.finishedSession.stats.secondHalfAvgMs} ms (
                  {live.finishedSession.stats.fatigueDeltaMs >= 0 ? '+' : ''}
                  {live.finishedSession.stats.fatigueDeltaMs} ms)
                </span>
              )}
              {live.finishedSession.stats.leftAvgMs && live.finishedSession.stats.rightAvgMs && (
                <span>
                  {' '}
                  · L {live.finishedSession.stats.leftAvgMs} ms / R{' '}
                  {live.finishedSession.stats.rightAvgMs} ms
                </span>
              )}
            </div>
          )}

          <div className="summary-chart-wrap">
            <ReactionChart
              hits={live.finishedSession.hits}
              avgMs={live.finishedSession.stats.avgMs}
            />
          </div>

          <div className="live-bottom-dock">
            <button
              type="button"
              className="btn"
              onClick={() => {
                const s = live.finishedSession!;
                downloadTextFile(`pulsepod-${s.id}.csv`, sessionToCsv(s));
              }}
            >
              <Download size={16} />
              CSV
            </button>
            {drill && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => onRunAgain(drill)}
              >
                <RotateCcw size={17} />
                Run Again
              </button>
            )}
            <button type="button" className="btn" onClick={onExit}>
              Done
            </button>
          </div>
        </div>
      ) : (
        /* Full-Bleed Live Telemetry & Pod Canvas */
        <>
          <div className="live-arena-body">
            {/* Hero Clock & Cue */}
            <div className="live-hero-clock-row">
              <div style={{ minWidth: 0 }}>
                <div className={`cue-banner ${courtMode ? 'court-cue' : ''}`}>
                  {live.cuePromptColor && (
                    <span
                      className="cue-swatch"
                      style={{ backgroundColor: POD_COLORS[live.cuePromptColor].hex }}
                    />
                  )}
                  <span>{live.cuePrompt}</span>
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
              <div className={`clock-readout mono ${courtMode ? 'court-clock' : ''}`}>
                {clockValue}
              </div>
            </div>

            {/* Clean Inline Telemetry Strip (no boxed cards!) */}
            <div className="live-inline-strip">
              <div className="inline-stat">
                <span className="metric-label">Hits</span>
                <strong className="mono">{live.hitCount}</strong>
              </div>
              <div className="inline-stat">
                <span className="metric-label">Last</span>
                <strong className="mono">
                  {live.lastReactionMs !== null ? `${live.lastReactionMs} ms` : '—'}
                </strong>
              </div>
              <div className="inline-stat">
                <span className="metric-label">Miss</span>
                <strong className="mono">{live.missCount + live.falseTapCount}</strong>
              </div>
              <div className="inline-stat">
                <span className="metric-label">Streak</span>
                <strong className="mono">{live.streak}</strong>
              </div>
            </div>

            {/* Quiz Show Buzzer Winner Lockout Banner */}
            {drill?.mode === 'quiz_buzzer' && (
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
                      <div className="hint-text mono">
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
                        onClick={() => onResetBuzzer(true)}
                      >
                        <Check size={17} />
                        +1 Pt &amp; Next Question
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => onResetBuzzer(false)}
                      >
                        <RotateCcw size={16} />
                        Reset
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
            {drill?.mode === 'tug_of_war' && live.tugTotal > 0 && (
              <div className="tug-bar-wrap" aria-label="Tug-of-War territory">
                <div className="tug-bar-labels">
                  <span
                    className="mono"
                    style={{ color: POD_COLORS[drill.targetColors[0] ?? 'cyan'].hex }}
                  >
                    P1 · {live.tugFrontier} pods
                  </span>
                  <span className="hint-text">FRONTIER</span>
                  <span
                    className="mono"
                    style={{ color: POD_COLORS[drill.player2Color ?? 'amber'].hex }}
                  >
                    {Math.max(0, live.tugTotal - live.tugFrontier)} pods · P2
                  </span>
                </div>
                <div className="tug-bar-track">
                  <div
                    style={{
                      width: `${(live.tugFrontier / live.tugTotal) * 100}%`,
                      backgroundColor: POD_COLORS[drill.targetColors[0] ?? 'cyan'].hex,
                      transition: 'width 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                  <div
                    style={{
                      flex: 1,
                      backgroundColor: POD_COLORS[drill.player2Color ?? 'amber'].hex,
                    }}
                  />
                </div>
              </div>
            )}

            {/* 2P Head-to-Head Score Strip */}
            {drill?.mode === 'versus_2p' && (
              <div className="versus-strip">
                <div className="versus-side">
                  <span>Player 1</span>
                  <strong className="mono" style={{ fontSize: '1.4rem' }}>
                    {live.p1Score}
                  </strong>
                </div>
                <div className="versus-side">
                  <span>Player 2</span>
                  <strong className="mono" style={{ fontSize: '1.4rem' }}>
                    {live.p2Score}
                  </strong>
                </div>
              </div>
            )}

            {/* Physical Pod Canvas */}
            <div className="live-pod-canvas">
              <PodArena
                pods={pods}
                isVirtual={transportKind === 'virtual'}
                formation={formation}
                onChangeFormation={() => {}}
                lastFeedback={live.lastTapFeedback}
                courtMode={courtMode}
                hideFormationControls
                showLiveReaction
                onTapVirtualPod={onTapVirtualPod}
              />
            </div>
          </div>

          <footer className="live-bottom-dock">
            <button
              type="button"
              className="btn btn-danger btn-cta-xl"
              style={{ flex: 1 }}
              onClick={onStop}
            >
              <Square size={18} />
              Stop &amp; All Pods Off
            </button>
          </footer>
        </>
      )}
    </div>
  );
}
