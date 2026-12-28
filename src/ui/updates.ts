import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

// Where new versions are published. Set in release.json once the site exists; empty means updates are off.
const SITE: string = __UPDATE_SITE__;
export const NATIVE_VERSION = 1; // raise together with release.json when the Android shell itself changes
export const VERSION = __VERSION__;
export type Update = { kind: 'none' | 'offline' | 'native' | 'off' } | { kind: 'ready'; version: string; notes: string; file: string; checksum: string };

// Tells the updater this version started properly. If it never gets here, the phone goes back to the last good one.
export async function bootOk() { if (Capacitor.isNativePlatform()) await CapacitorUpdater.notifyAppReady().catch(() => {}); }

export async function check(): Promise<Update> {
  if (!Capacitor.isNativePlatform()) return { kind: 'none' };
  if (!SITE) return { kind: 'off' };
  try {
    const r = await fetch(`${SITE}/update.json?${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return { kind: 'offline' };
    const u = await r.json();
    if (u.nativeVersion > NATIVE_VERSION) return { kind: 'native' };
    return u.version === VERSION ? { kind: 'none' } : { kind: 'ready', ...u };
  } catch { return { kind: 'offline' }; }
}
export async function install(u: Extract<Update, { kind: 'ready' }>, progress: (pct: number) => void) {
  const sub = await CapacitorUpdater.addListener('download', (e) => progress(e.percent));
  try {
    const b = await CapacitorUpdater.download({ url: `${SITE}/${u.file}`, version: u.version, checksum: u.checksum });
    await CapacitorUpdater.set({ id: b.id }); // restarts the app on the new version
  } finally { void sub.remove(); }
}
