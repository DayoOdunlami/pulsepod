import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Gauge, Play, RotateCcw, Square } from 'lucide-react';
import { POD_COLORS } from '../ble/protocol';
import type { PodManager } from '../ble/PodManager';
import type { PodState } from '../ble/types';
import {
  analyzeSensitivityProbe,
  formatProbeReport,
  type ProbeSample,
  type SensitivityProbeResult,
} from '../ble/sensitivityProbe';
import { audioCues } from '../engine/audio';

interface SensitivityProbeCardProps {
  manager: PodManager;
  pods: PodState[];
}

type ProbePhase = 'idle' | 'soft' | 'hard' | 'done';

const TAPS_PER_STAGE = 3;

export function SensitivityProbeCard({ manager, pods }: SensitivityProbeCardProps) {
  const [phase, setPhase] = useState<ProbePhase>('idle');
  const [targetPodId, setTargetPodId] = useState<string>('');
  const [samples, setSamples] = useState<ProbeSample[]>([]);
  const [result, setResult] = useState<SensitivityProbeResult | null>(null);
  const [copied, setCopied] = useState(false);

  const phaseRef = useRef<ProbePhase>('idle');
  const samplesRef = useRef<ProbeSample[]>([]);
  const lastTapAtRef = useRef<number>(0);

  const selectedPod = pods.find((p) => p.id === targetPodId) ?? pods[0] ?? null;

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (phase !== 'soft' && phase !== 'hard') return;
    if (!selectedPod) return;

    const podId = selectedPod.id;
    const unsub = manager.onTap((ev) => {
      if (ev.podId !== podId) return;
      const now = Date.now();
      // Debounce double vibrations within 260ms
      if (now - lastTapAtRef.current < 260) return;
      lastTapAtRef.current = now;

      const currentPhase = phaseRef.current;
      if (currentPhase !== 'soft' && currentPhase !== 'hard') return;

      const stageCount = samplesRef.current.filter((s) => s.stage === currentPhase).length;
      const nextSample: ProbeSample = {
        stage: currentPhase,
        index: stageCount + 1,
        packet: ev.packet,
        at: now,
      };

      const updated = [...samplesRef.current, nextSample];
      samplesRef.current = updated;
      setSamples(updated);
      audioCues.hit(true, updated.length);

      const nextStageCount = stageCount + 1;
      if (currentPhase === 'soft' && nextStageCount >= TAPS_PER_STAGE) {
        phaseRef.current = 'hard';
        setPhase('hard');
        audioCues.goSignal(true);
        void manager.setColor(podId, POD_COLORS.amber.rgb, 'amber', false);
      } else if (currentPhase === 'hard' && nextStageCount >= TAPS_PER_STAGE) {
        phaseRef.current = 'done';
        setPhase('done');
        audioCues.finish(true);
        void manager.turnOff(podId);
        setResult(analyzeSensitivityProbe(updated));
      } else if (ev.packet.mode === 'lit_auto_off' || ev.packet.mode === 'off_tap') {
        // Keep the pod lit for the remaining taps in this stage
        const color = currentPhase === 'soft' ? POD_COLORS.cyan : POD_COLORS.amber;
        setTimeout(() => {
          if (phaseRef.current === currentPhase) {
            void manager.setColor(podId, color.rgb, color.id, false);
          }
        }, 120);
      }
    });

    return () => unsub();
  }, [manager, phase, selectedPod]);

  const startProbe = async () => {
    if (!selectedPod) return;
    samplesRef.current = [];
    lastTapAtRef.current = 0;
    setSamples([]);
    setResult(null);
    setCopied(false);
    phaseRef.current = 'soft';
    setPhase('soft');
    audioCues.arm(true);
    await manager.turnOffAll();
    await manager.setColor(selectedPod.id, POD_COLORS.cyan.rgb, 'cyan', false);
  };

  const stopProbe = async () => {
    phaseRef.current = 'idle';
    setPhase('idle');
    await manager.turnOffAll();
  };

  const copyReport = async () => {
    if (!selectedPod || !result) return;
    const text = formatProbeReport(selectedPod.name, selectedPod.isVirtual, samples, result);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback if clipboard blocked
      window.prompt('Copy your sensitivity report:', text);
    }
  };

  const softCount = samples.filter((s) => s.stage === 'soft').length;
  const hardCount = samples.filter((s) => s.stage === 'hard').length;

  return (
    <div className="panel" style={{ marginTop: 20 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Gauge size={18} />
          <strong>Auto Touch-Sensitivity Check</strong>
        </div>

        {phase === 'soft' || phase === 'hard' ? (
          <button type="button" className="btn btn-danger btn-sm" onClick={() => void stopProbe()}>
            <Square size={14} />
            Cancel
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!selectedPod}
            onClick={() => void startProbe()}
          >
            {phase === 'done' ? <RotateCcw size={14} /> : <Play size={14} />}
            {phase === 'done' ? 'Run Again' : 'Start 10s Auto Check'}
          </button>
        )}
      </div>

      <p className="hint-text" style={{ marginTop: 8, marginBottom: 12 }}>
        Tap one pod gently 3 times, then hit it hard 3 times. PulsePod automatically compares the
        hidden BLE bytes from your pod and tells you whether impact force / adjustable sensitivity is
        supported — no hex reading needed.
      </p>

      {pods.length > 1 && phase === 'idle' && (
        <div className="field" style={{ maxWidth: 240, marginBottom: 12 }}>
          <label htmlFor="probe-pod-select">Pod to Test</label>
          <select
            id="probe-pod-select"
            className="select"
            value={selectedPod?.id ?? ''}
            onChange={(e) => setTargetPodId(e.target.value)}
          >
            {pods.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.slot} — {p.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {selectedPod?.isVirtual && (
        <div className="notice notice-warn" style={{ marginBottom: 12 }}>
          <div>
            <strong>Simulator active:</strong> Connect a physical BlazePod above to test real
            hardware sensitivity (virtual pods always emit zeroed trailing bytes).
          </div>
        </div>
      )}

      {(phase === 'soft' || phase === 'hard') && selectedPod && (
        <div className={`notice ${phase === 'soft' ? 'notice-success' : 'notice-warn'}`}>
          <div style={{ width: '100%' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>
              {phase === 'soft'
                ? `Step 1 of 2: Tap ${selectedPod.name} GENTLY (${softCount} / ${TAPS_PER_STAGE})`
                : `Step 2 of 2: Strike ${selectedPod.name} HARD (${hardCount} / ${TAPS_PER_STAGE})`}
            </div>
            <div className="hint-text" style={{ marginTop: 4 }}>
              {phase === 'soft'
                ? 'Pod is lit Cyan — give it 3 light touches.'
                : 'Pod switched to Amber — give it 3 firm smacks.'}
            </div>
            {selectedPod.isVirtual && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ marginTop: 10 }}
                onClick={() => manager.simulateTap(selectedPod.id)}
              >
                Simulate Tap
              </button>
            )}
          </div>
        </div>
      )}

      {phase === 'done' && result && (
        <div
          className={`notice ${
            result.verdict === 'force_detected'
              ? 'notice-success'
              : result.verdict === 'varies_unclear'
                ? 'notice-warn'
                : ''
          }`}
          style={{ flexDirection: 'column', gap: 10 }}
        >
          <div>
            <strong style={{ fontSize: '1.02rem' }}>{result.headline}</strong>
            <div style={{ marginTop: 4 }}>{result.explanation}</div>
          </div>

          {result.channels.length > 0 && (
            <div className="diag-log" style={{ width: '100%', maxHeight: 150 }}>
              {result.channels.slice(0, 3).map((c) => (
                <div key={c.label} className="diag-line">
                  <strong>{c.label}</strong>
                  <span>Soft: [{c.softValues.join(', ')}]</span>
                  <span>Hard: [{c.hardValues.join(', ')}]</span>
                  <span className={c.separated ? 'diag-rx' : ''}>
                    {c.separated ? 'SEPARATED' : c.direction}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void copyReport()}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copied — Paste Back in Chat' : 'Copy Full Report'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
