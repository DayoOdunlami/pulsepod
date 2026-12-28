import { Download, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_APK_URL,
  NATIVE_SHELL_VERSION,
  type UpdateStatus,
} from '../updater/appUpdater';

interface UpdateCardProps {
  status: UpdateStatus;
  onCheck: () => void;
  onApplyOta: (bundleId: string) => void;
  onReloadPwa: () => void;
  onResetBuiltIn: () => void;
}

export function UpdateCard({
  status,
  onCheck,
  onApplyOta,
  onReloadPwa,
  onResetBuiltIn,
}: UpdateCardProps) {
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
          <ShieldCheck size={18} />
          <strong>App Updates & Rollback Safety</strong>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onCheck}
          disabled={status.state === 'checking' || status.state === 'downloading'}
        >
          <RefreshCw size={15} />
          {status.state === 'checking' ? 'Checking…' : 'Check for Updates'}
        </button>
      </div>

      <div className="hint-text mono" style={{ marginTop: 8 }}>
        Active UI: <strong>{status.activeVersion}</strong>
        {status.isOtaBundle ? ' (OTA)' : ' (Built-in)'} • Native Shell:{' '}
        <strong>v{NATIVE_SHELL_VERSION}</strong>
      </div>

      {status.state === 'up-to-date' && (
        <div className="notice notice-success" style={{ marginTop: 12 }}>
          <div>You are on the latest version of PulsePod.</div>
        </div>
      )}

      {status.state === 'offline' && (
        <div className="notice" style={{ marginTop: 12 }}>
          <div>{status.message}</div>
        </div>
      )}

      {status.state === 'error' && (
        <div className="notice notice-error" style={{ marginTop: 12 }}>
          <div>{status.message}</div>
        </div>
      )}

      {status.state === 'ota-ready' && (
        <div className="notice notice-success" style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>Update Ready ({status.remote.version})</strong>
            <div className="hint-text">
              Downloaded safely in background. Auto-rolls back if anything fails to load.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onApplyOta(status.bundleId)}
          >
            <RefreshCw size={15} />
            Restart & Apply Now
          </button>
        </div>
      )}

      {status.state === 'pwa-update' && (
        <div className="notice notice-success" style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>New Web Version Available ({status.remote.version})</strong>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onReloadPwa}>
            <RefreshCw size={15} />
            Refresh App
          </button>
        </div>
      )}

      {status.state === 'native-update' && (
        <div className="notice notice-warn" style={{ marginTop: 12, flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong>New Native APK Available (v{status.remote.nativeVersion})</strong>
            <div className="hint-text">
              Includes native Android/Bluetooth updates — tap to download the latest APK.
            </div>
          </div>
          <a
            href={status.remote.apkUrl || DEFAULT_APK_URL}
            target="_blank"
            rel="noreferrer"
            className="btn btn-primary btn-sm"
            style={{ textDecoration: 'none' }}
          >
            <Download size={15} />
            Download APK
          </a>
        </div>
      )}

      {status.isOtaBundle && (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onResetBuiltIn}>
            <RotateCcw size={14} />
            Revert to Built-In APK Version
          </button>
        </div>
      )}
    </div>
  );
}
