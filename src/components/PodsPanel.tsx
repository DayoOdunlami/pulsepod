import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  Activity,
  Bluetooth,
  ChevronDown,
  ChevronUp,
  Cpu,
  Gauge,
  Lightbulb,
  PowerOff,
  Radio,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import { POD_COLORS } from '../ble/protocol';
import type { PodManager } from '../ble/PodManager';
import type { DiagnosticLogEntry, PodState, TransportKind } from '../ble/types';
import type { UpdateStatus } from '../updater/appUpdater';
import { FindPodSheet } from './FindPodSheet';
import { SensitivityProbeCard } from './SensitivityProbeCard';
import { UpdateCard } from './UpdateCard';

interface PodsPanelProps {
  manager: PodManager;
  pods: PodState[];
  transportKind: TransportKind;
  logs: DiagnosticLogEntry[];
  updateStatus: UpdateStatus;
  onCheckUpdate: () => void;
  onApplyOta: (bundleId: string) => void;
  onReloadPwa: () => void;
  onResetBuiltIn: () => void;
}

const BRIGHTNESS_PRESETS = [
  { label: 'Night 35%', value: 0.35 },
  { label: 'Indoor 70%', value: 0.7 },
  { label: 'Sun 100%', value: 1.0 },
];

export function PodsPanel({
  manager,
  pods,
  transportKind,
  logs,
  updateStatus,
  onCheckUpdate,
  onApplyOta,
  onReloadPwa,
  onResetBuiltIn,
}: PodsPanelProps) {
  const isNative = Capacitor.isNativePlatform();
  const hardwareTransport: TransportKind = isNative ? 'capacitor' : 'web-bluetooth';

  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualHex, setManualHex] = useState('');
  const [acceptAll, setAcceptAll] = useState(false);
  const [showProbe, setShowProbe] = useState(false);
  const [showDiag, setShowDiag] = useState(false);
  const [findingPodId, setFindingPodId] = useState<string | null>(null);
  const [brightness, setBrightness] = useState<number>(() => manager.getBrightness());

  useEffect(() => {
    return manager.onBrightnessChanged(setBrightness);
  }, [manager]);

  const caps = manager.getAllCapabilities();
  const activeCap = caps[transportKind];
  const findingPod = pods.find((p) => p.id === findingPodId) ?? null;

  const handleConnect = async () => {
    setError(null);
    setConnecting(true);
    try {
      await manager.connectPod({
        manualManufacturerHex: manualHex.trim() || undefined,
        acceptAllDevices: acceptAll,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setConnecting(false);
    }
  };

  const handleFlashAll = async () => {
    for (const p of pods) {
      await manager.setColor(p.id, POD_COLORS.green.rgb, 'green', true);
    }
  };

  const isHardwareMode = transportKind !== 'virtual';

  return (
    <div className="hub-stack">
      <div className="home-hero-head">
        <div>
          <h1 className="home-title">Pods</h1>
          <p className="home-subtitle">
            {isHardwareMode
              ? 'Pair physical BlazePods, check signal strength, or adjust LED brightness.'
              : 'Practising with virtual pods — switch to Real Pods anytime.'}
          </p>
        </div>
        {pods.length > 0 && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => void manager.turnOffAll()}
          >
            <PowerOff size={16} />
            All Off
          </button>
        )}
      </div>

      {/* Clean 2-Way Platform-Aware Mode Pill (never shows Web BLE in Android app or Native in browser!) */}
      <div className="mode-pill-switch" role="tablist" aria-label="Pod source">
        <button
          type="button"
          role="tab"
          aria-selected={isHardwareMode}
          className={`mode-pill-option ${isHardwareMode ? 'active' : ''}`}
          onClick={() => {
            setError(null);
            void manager.setTransportKind(hardwareTransport);
          }}
        >
          <Bluetooth size={16} />
          {isNative ? 'Real BlazePods' : 'Web Bluetooth'}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={!isHardwareMode}
          className={`mode-pill-option ${!isHardwareMode ? 'active' : ''}`}
          onClick={() => {
            setError(null);
            void manager.setTransportKind('virtual');
          }}
        >
          <Cpu size={16} />
          Virtual Simulator
        </button>
      </div>

      {/* Primary Connection Surface */}
      <section className="surface-card">
        {!activeCap.supported && (
          <div className="notice notice-warn" style={{ marginBottom: 14 }}>
            <div>{activeCap.reason}</div>
          </div>
        )}

        {error && (
          <div className="notice notice-error" style={{ marginBottom: 14 }}>
            <div>
              <strong>Connection failed:</strong> {error}
            </div>
          </div>
        )}

        {transportKind === 'virtual' ? (
          <div>
            <div className="setup-option-label">Simulated Pod Count</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {[2, 4, 6, 8, 12].map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`formation-pill ${pods.length === count ? 'active' : ''}`}
                  style={{ minHeight: 40, padding: '0 14px' }}
                  onClick={() => manager.setVirtualPodCount(count)}
                >
                  {count} Pods
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1, minWidth: 200 }}
                onClick={handleConnect}
                disabled={connecting || !activeCap.supported}
              >
                <Bluetooth size={18} />
                {connecting ? 'Scanning & Unlocking…' : 'Connect Next BlazePod'}
              </button>
              {pods.length > 0 && (
                <>
                  <button type="button" className="btn" onClick={handleFlashAll}>
                    <Zap size={16} />
                    Test Tap
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void manager.disconnectAll()}
                  >
                    Disconnect All
                  </button>
                </>
              )}
            </div>
            <p className="hint-text" style={{ marginTop: 10, marginBottom: 0 }}>
              Close the official BlazePod app first, lift pods off the charger, and tap each pod
              once to wake it.
            </p>
          </div>
        )}

        {/* LED Brightness Row */}
        <div className="pods-brightness-row">
          <span className="pods-brightness-label">
            <Sun size={16} />
            LED Brightness
          </span>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {BRIGHTNESS_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`formation-pill ${
                  Math.abs(brightness - preset.value) < 0.05 ? 'active' : ''
                }`}
                onClick={() => manager.setBrightness(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Connected Pods List */}
      <section>
        <div className="section-label-row">
          <h2 className="section-heading" style={{ margin: 0 }}>
            Connected Pods ({pods.length})
          </h2>
        </div>

        {pods.length === 0 ? (
          <div className="surface-card">
            <p className="hint-text" style={{ margin: 0 }}>
              No pods connected yet. Tap <strong>Connect Next BlazePod</strong> above, or switch to{' '}
              <strong>Virtual Simulator</strong> to try drills and games right away.
            </p>
          </div>
        ) : (
          <div className="pod-list">
            {pods.map((pod) => (
              <div key={pod.id} className="pod-list-row">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 160 }}>
                  <span className="tag mono">0{pod.slot}</span>
                  <input
                    className="pod-name-input"
                    value={pod.name}
                    aria-label={`Name for pod ${pod.slot}`}
                    onChange={(e) => manager.renamePod(pod.id, e.target.value)}
                  />
                  <span className="hint-text mono" style={{ fontSize: '0.78rem' }}>
                    {pod.battery !== null ? `${pod.battery}%` : '—'}
                    {pod.rssi !== null ? ` · ${pod.rssi} dBm` : ''}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setFindingPodId(pod.id)}
                    title={`Find ${pod.name} using live Bluetooth signal radar`}
                  >
                    <Radio size={15} />
                    Find
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void manager.identifyPod(pod.id)}
                    title={`Flash ${pod.name}`}
                  >
                    <Lightbulb size={15} />
                    Flash
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void manager.disconnectPod(pod.id)}
                    aria-label={`Disconnect ${pod.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Calm Collapsible Hardware Tools & Updates */}
      <section>
        <div className="section-label-row">
          <h2 className="section-heading" style={{ margin: 0 }}>
            Hardware Tools &amp; Updates
          </h2>
        </div>

        <div className="disclosure-stack">
          {/* Touch Sensitivity Auto-Check */}
          <div className="disclosure-card">
            <button
              type="button"
              className="disclosure-trigger"
              onClick={() => setShowProbe((v) => !v)}
              aria-expanded={showProbe}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <Gauge size={18} />
                <span>
                  <strong>Auto Touch-Sensitivity Check</strong>
                  <span className="hint-text" style={{ display: 'block', fontSize: '0.8rem' }}>
                    10s guided test to check if your pods report tap force
                  </span>
                </span>
              </span>
              {showProbe ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {showProbe && (
              <div className="disclosure-body">
                <SensitivityProbeCard manager={manager} pods={pods} />
              </div>
            )}
          </div>

          {/* BLE Diagnostics */}
          <div className="disclosure-card">
            <button
              type="button"
              className="disclosure-trigger"
              onClick={() => setShowDiag((v) => !v)}
              aria-expanded={showDiag}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <Activity size={18} />
                <span>
                  <strong>BLE Protocol Diagnostics</strong>
                  <span className="hint-text" style={{ display: 'block', fontSize: '0.8rem' }}>
                    Raw unlock handshakes, packet log &amp; manual hex fallback
                  </span>
                </span>
              </span>
              {showDiag ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
            {showDiag && (
              <div className="disclosure-body">
                {!isNative && (
                  <div className="form-grid form-grid-2" style={{ marginBottom: 14 }}>
                    <div className="field">
                      <label htmlFor="manual-hex">Manual Manufacturer Data Hex (Fallback)</label>
                      <input
                        id="manual-hex"
                        className="input mono"
                        value={manualHex}
                        onChange={(e) => setManualHex(e.target.value)}
                        placeholder="e.g. D7-09-5A-01-DE-AD-BE-EF"
                        spellCheck={false}
                      />
                    </div>
                    <div className="field" style={{ justifyContent: 'center' }}>
                      <label className="toggle-row">
                        <span>
                          <strong>Show All BLE Devices</strong>
                          <span className="field-help" style={{ display: 'block' }}>
                            Disable name filter in browser picker
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          checked={acceptAll}
                          onChange={(e) => setAcceptAll(e.target.checked)}
                        />
                      </label>
                    </div>
                  </div>
                )}

                {pods.length > 0 && (
                  <div style={{ marginBottom: 12 }}>
                    <div className="metric-label" style={{ marginBottom: 6 }}>
                      Active Unlock Handshakes
                    </div>
                    <div className="diag-log" style={{ maxHeight: 110 }}>
                      {pods.map((p) => (
                        <div key={p.id} className="diag-line">
                          <span>{p.name}</span>
                          <span>MFR: {p.manufacturerHex ?? 'n/a'}</span>
                          <span className="diag-tx">AUTH: {p.authHex ?? 'n/a'}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <span className="metric-label">Live BLE Packet Log ({logs.length})</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => manager.clearLogs()}
                  >
                    Clear
                  </button>
                </div>
                <div className="diag-log">
                  {logs.length === 0 ? (
                    <div className="hint-text">No BLE events recorded yet.</div>
                  ) : (
                    logs.map((entry) => (
                      <div key={entry.id} className="diag-line">
                        <span style={{ opacity: 0.6 }}>
                          {new Date(entry.at).toLocaleTimeString()}
                        </span>
                        <span className={`diag-${entry.level}`}>[{entry.level.toUpperCase()}]</span>
                        <span>{entry.message}</span>
                        {entry.hex && <span style={{ opacity: 0.75 }}>{entry.hex}</span>}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <UpdateCard
          status={updateStatus}
          onCheck={onCheckUpdate}
          onApplyOta={onApplyOta}
          onReloadPwa={onReloadPwa}
          onResetBuiltIn={onResetBuiltIn}
        />
      </section>

      {findingPod && (
        <FindPodSheet
          manager={manager}
          pod={findingPod}
          transportKind={transportKind}
          onClose={() => setFindingPodId(null)}
        />
      )}
    </div>
  );
}
