import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

export const NATIVE_SHELL_VERSION = '1.2.2';
export const APP_BUILD_VERSION: string =
  (import.meta.env.VITE_APP_VERSION as string | undefined) || 'local-dev';

export const UPDATE_MANIFEST_URL =
  'https://dayoodunlami.github.io/pulsepod/update.json';
export const DEFAULT_APK_URL =
  'https://github.com/DayoOdunlami/pulsepod/releases/download/latest-apk/PulsePod-android.apk';

export interface RemoteUpdateManifest {
  version: string;
  nativeVersion: string;
  builtAt: string;
  bundleUrl: string;
  checksum?: string;
  apkUrl: string;
  notes?: string;
}

export type UpdateStatus =
  | { state: 'idle'; activeVersion: string; isOtaBundle: boolean }
  | { state: 'checking'; activeVersion: string; isOtaBundle: boolean }
  | { state: 'up-to-date'; activeVersion: string; isOtaBundle: boolean; checkedAt: number }
  | { state: 'offline'; activeVersion: string; isOtaBundle: boolean; message: string }
  | { state: 'downloading'; activeVersion: string; isOtaBundle: boolean; remote: RemoteUpdateManifest }
  | {
      state: 'ota-ready';
      activeVersion: string;
      isOtaBundle: boolean;
      bundleId: string;
      remote: RemoteUpdateManifest;
    }
  | {
      state: 'pwa-update';
      activeVersion: string;
      isOtaBundle: boolean;
      remote: RemoteUpdateManifest;
    }
  | {
      state: 'native-update';
      activeVersion: string;
      isOtaBundle: boolean;
      remote: RemoteUpdateManifest;
    }
  | { state: 'error'; activeVersion: string; isOtaBundle: boolean; message: string };

/**
 * Compares dot-separated semver strings (e.g. "1.2.0" vs "1.3.0").
 * Returns > 0 if `a` is newer than `b`, 0 if equal, < 0 if older.
 */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Must be called immediately on app boot so @capgo/capacitor-updater confirms
 * the active bundle loaded cleanly (and won't auto-rollback).
 */
export async function notifyBootSuccess(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch {
    // Never block boot if native updater call fails
  }
}

export async function getActiveBundleInfo(): Promise<{
  activeVersion: string;
  isOtaBundle: boolean;
}> {
  if (!Capacitor.isNativePlatform()) {
    return { activeVersion: APP_BUILD_VERSION, isOtaBundle: false };
  }
  try {
    const curr = await CapacitorUpdater.current();
    const isOta = curr.bundle.id !== 'builtin' && Boolean(curr.bundle.version);
    return {
      activeVersion: isOta ? curr.bundle.version : APP_BUILD_VERSION,
      isOtaBundle: isOta,
    };
  } catch {
    return { activeVersion: APP_BUILD_VERSION, isOtaBundle: false };
  }
}

export async function checkAndStageUpdate(): Promise<UpdateStatus> {
  const { activeVersion, isOtaBundle } = await getActiveBundleInfo();

  let remote: RemoteUpdateManifest;
  try {
    const resp = await fetch(`${UPDATE_MANIFEST_URL}?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!resp.ok) {
      return {
        state: 'offline',
        activeVersion,
        isOtaBundle,
        message: `Update check skipped (HTTP ${resp.status}). Offline mode unaffected.`,
      };
    }
    remote = (await resp.json()) as RemoteUpdateManifest;
  } catch {
    return {
      state: 'offline',
      activeVersion,
      isOtaBundle,
      message: 'Offline — skipped update check. Your app continues working normally.',
    };
  }

  if (!remote || !remote.version) {
    return {
      state: 'up-to-date',
      activeVersion,
      isOtaBundle,
      checkedAt: Date.now(),
    };
  }

  // 1. Check if a newer native APK shell is required (native Capacitor/BLE plugin change)
  if (
    Capacitor.isNativePlatform() &&
    remote.nativeVersion &&
    compareSemver(remote.nativeVersion, NATIVE_SHELL_VERSION) > 0
  ) {
    return {
      state: 'native-update',
      activeVersion,
      isOtaBundle,
      remote,
    };
  }

  // 2. Compare web bundle versions
  if (remote.version === activeVersion) {
    return {
      state: 'up-to-date',
      activeVersion,
      isOtaBundle,
      checkedAt: Date.now(),
    };
  }

  // 3. On web/PWA, offer a quick reload to pick up the newest Service Worker bundle
  if (!Capacitor.isNativePlatform()) {
    if (activeVersion === 'local-dev') {
      return {
        state: 'up-to-date',
        activeVersion,
        isOtaBundle,
        checkedAt: Date.now(),
      };
    }
    return {
      state: 'pwa-update',
      activeVersion,
      isOtaBundle,
      remote,
    };
  }

  // 4. On native iOS/Android, safely download and stage the new web bundle in the background
  if (!remote.bundleUrl) {
    return {
      state: 'up-to-date',
      activeVersion,
      isOtaBundle,
      checkedAt: Date.now(),
    };
  }

  if (!remote.checksum) {
    return {
      state: 'error',
      activeVersion,
      isOtaBundle,
      message: 'Update manifest is missing its SHA-256 checksum. Please try again shortly.',
    };
  }

  try {
    const bundle = await CapacitorUpdater.download({
      url: remote.bundleUrl,
      version: remote.version,
      checksum: remote.checksum,
    });
    return {
      state: 'ota-ready',
      activeVersion,
      isOtaBundle,
      bundleId: bundle.id,
      remote,
    };
  } catch (err) {
    return {
      state: 'error',
      activeVersion,
      isOtaBundle,
      message: `Update download failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function applyStagedUpdate(bundleId: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    window.location.reload();
    return;
  }
  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // Ignore cleanup errors before swap
  }
  await CapacitorUpdater.set({ id: bundleId });
}

export async function resetToBuiltInBundle(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await CapacitorUpdater.reset();
}
