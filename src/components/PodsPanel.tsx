import { useEffect, useState } from 'react';
import {
  Activity,
  Bluetooth,
  Cpu,
  Lightbulb,
  PowerOff,
  Smartphone,
  Sun,
  Trash2,
  Zap,
} from 'lucide-react';
import { POD_COLORS } from '../ble/protocol';
import type { PodManager } from '../ble/PodManager';
import type { DiagnosticLogEntry, PodState, TransportKind } from '../ble/types';
import { SensitivityProbeCard } from './SensitivityProbeCard';
import { UpdateCard } from './UpdateCard';
import type { UpdateStatus } from '../updater/appUpdater';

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
  { label: 'Night (35%)', value: 0.35 },
  { label: 'Indoor (70%)', value: 0.7 },
  { label: 'Sun (100%)', value: 1.0 },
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
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [manualHex, setManualHex] = useState('');
  const [acceptAll, setAcceptAll] = useState(false);
  const [showDiag, setShowDiag] = useState(false);
  const [brightness, setBrightness] = useState<number>(() => manager.getBrightness());

  useEffect(() => {
    return manager.onBrightnessChanged(setBrightness);
  }, [manager]);

  const caps = manager.getAllCapabilities();
  const activeCap = caps[transportKind];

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

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Pods & Bluetooth</h1>
          <p className="page-subtitle">
            Connect physical BlazePods directly via Native BLE (iOS/Android app) or Web
            Bluetooth (Chrome/Bluefy), or switch to the Virtual Simulator anytime.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => void manager.turnOffAll()}
          disabled={pods.length === 0}
        >
          <PowerOff size={18} />
          All Pods Off
        </button>
      </div>

      {/* Transport Mode Switcher */}
      <div className="panel">
        <div className="field">
          <label>Connection Engine</label>
          <div className="segmented" role="tablist" aria-label="BLE transport engine">
            <button
              type="button"
              role="tab"
              aria-selected={transportKind === 'virtual'}
              className={`segmented-btn ${transportKind === 'virtual' ? 'active' : ''}`}
              onClick={() => {
                setError(null);
                void manager.setTransportKind('virtual');
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Cpu size={15} />
                Simulator
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={transportKind === 'web-bluetooth'}
              className={`segmented-btn ${transportKind === 'web-bluetooth' ? 'active' : ''}`}
              onClick={() => {
                setError(null);
                void manager.setTransportKind('web-bluetooth');
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Bluetooth size={15} />
                Web BLE
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={transportKind === 'capacitor'}
              className={`segmented-btn ${transportKind === 'capacitor' ? 'active' : ''}`}
              onClick={() => {
                setError(null);
                void manager.setTransportKind('capacitor');
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Smartphone size={15} />
                Native App
              </span>
            </button>
          </div>
        </div>

        <div
          className={`notice ${
            !activeCap.supported
              ? 'notice-warn'
              : activeCap.canReadAdvertisements
                ? 'notice-success'
                : 'notice-warn'
          }`}
          style={{ marginTop: 14 }}
        >
          <div>
            <strong>
              {transportKind === 'virtual'
                ? 'Virtual Pod Simulator Active'
                : transportKind === 'web-bluetooth'
                  ? 'Web Bluetooth (Browser / PWA)'
                  : 'Native iOS / Android BLE (Capacitor)'}
            </strong>
            <div style={{ marginTop: 2 }}>{activeCap.reason}</div>
          </div>
        </div>

        {error && (
          <div className="notice notice-error" style={{ marginTop: 12 }}>
            <div>
              <strong>Connection failed:</strong> {error}
            </div>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            marginTop: 16,
          }}
        >
          {transportKind === 'virtual' ? (
            <>
              <label htmlFor="sim-count" style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                Virtual Pods:
              </label>
              {[2, 4, 6, 8, 12].map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`btn btn-sm ${pods.length === count ? 'btn-primary' : ''}`}
                  onClick={() => manager.setVirtualPodCount(count)}
                >
                  {count} Pods
                </button>
              ))}
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConnect}
                disabled={connecting || !activeCap.supported}
              >
                <Bluetooth size={18} />
                {connecting ? 'Scanning & Unlocking…' : 'Connect Next BlazePod'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={handleFlashAll}
                disabled={pods.length === 0}
              >
                <Zap size={16} />
                Test Tap-to-Off
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => void manager.disconnectAll()}
                disabled={pods.length === 0}
              >
                Disconnect All
              </button>
            </>
          )}
        </div>

        {/* Pod LED Brightness Selector */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border)',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontWeight: 600,
              fontSize: '0.88rem',
            }}
          >
            <Sun size={16} />
            Pod Brightness:
          </span>
          {BRIGHTNESS_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className={`btn btn-sm ${Math.abs(brightness - preset.value) < 0.05 ? 'btn-primary' : ''}`}
              onClick={() => manager.setBrightness(preset.value)}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {transportKind !== 'virtual' && (
          <p className="hint-text" style={{ marginTop: 12, marginBottom: 0 }}>
            Before pairing: force-close the official BlazePod app, lift your pods off the charger,
            and tap each pod once to wake it. Pods connect one by one; first connected becomes Pod 1.
          </p>
        )}
      </div>

      {/* Guided Auto Touch-Sensitivity Check */}
      <SensitivityProbeCard manager={manager} pods={pods} />

      {/* Connected Pods List */}
      <h2 className="section-heading">Connected Pods ({pods.length})</h2>
      {pods.length === 0 ? (
        <div className="panel">
          <p className="hint-text" style={{ margin: 0 }}>
            No pods connected in this mode yet. Click <strong>Connect Next BlazePod</strong> above,
            or switch to <strong>Simulator</strong> to test drills immediately.
          </p>
        </div>
      ) : (
        <div className="pod-list">
          {pods.map((pod) => (
            <div key={pod.id} className="pod-list-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span className="tag mono">#{pod.slot}</span>
                <input
                  className="pod-name-input"
                  value={pod.name}
                  aria-label={`Name for pod ${pod.slot}`}
                  onChange={(e) => manager.renamePod(pod.id, e.target.value)}
                />
                <span className="hint-text mono">
                  {pod.battery !== null ? `${pod.battery}% bat` : 'bat n/a'}
                  {pod.rssi !== null ? ` • ${pod.rssi} dBm` : ''}
                  {pod.authenticated ? ' • unlocked' : ''}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void manager.identifyPod(pod.id)}
                >
                  <Lightbulb size={15} />
                  Identify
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

      {/* Hardware BLE Diagnostics */}
      <div className="panel" style={{ marginTop: 20 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={18} />
            <strong>BLE Protocol Diagnostics & Manual Fallback</strong>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowDiag((v) => !v)}
          >
            {showDiag ? 'Hide' : 'Open Lab'}
          </button>
        </div>

        {showDiag && (
          <div style={{ marginTop: 16 }}>
            <div className="form-grid form-grid-2">
              <div className="field">
                <label htmlFor="manual-hex">
                  Manual Manufacturer Data Hex (Optional Fallback)
                </label>
                <input
                  id="manual-hex"
                  className="input mono"
                  value={manualHex}
                  onChange={(e) => setManualHex(e.target.value)}
                  placeholder="e.g. D7-09-5A-01-DE-AD-BE-EF"
                  spellCheck={false}
                />
                <span className="field-help">
                  Only needed if your browser blocks watchAdvertisements(). Grab 0x09D7 hex in nRF
                  Connect and paste here before clicking Connect.
                </span>
              </div>

              <div className="field" style={{ justifyContent: 'center' }}>
                <label className="toggle-row">
                  <span>
                    <strong>Show All BLE Devices in Picker</strong>
                    <span className="field-help" style={{ display: 'block' }}>
                      Disable name/company filter if a pod advertises differently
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

            {pods.length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="metric-label" style={{ marginBottom: 6 }}>
                  Active Unlock Handshakes
                </div>
                <div className="diag-log" style={{ maxHeight: 120 }}>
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
                marginTop: 14,
                marginBottom: 6,
              }}
            >
              <span className="metric-label">Live BLE Packet Log ({logs.length})</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => manager.clearLogs()}
              >
                Clear Log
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

      {/* App Updates & Rollback Safety */}
      <UpdateCard
        status={updateStatus}
        onCheck={onCheckUpdate}
        onApplyOta={onApplyOta}
        onReloadPwa={onReloadPwa}
        onResetBuiltIn={onResetBuiltIn}
      />
    </div>
  );
}
