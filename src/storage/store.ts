import type { DrillConfig, SessionRecord } from '../domain/drills';

const CUSTOM_DRILLS_KEY = 'pulsepod.customDrills.v1';
const SESSIONS_KEY = 'pulsepod.sessions.v1';
const THEME_KEY = 'pulsepod.theme.v1';

export type ThemeMode = 'dark' | 'light';

export function loadTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    // ignore
  }
  return 'dark';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function loadCustomDrills(): DrillConfig[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DRILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DrillConfig[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomDrill(drill: DrillConfig): DrillConfig[] {
  const existing = loadCustomDrills();
  const normalized: DrillConfig = { ...drill, isCustom: true };
  const idx = existing.findIndex((d) => d.id === normalized.id);
  const next =
    idx >= 0
      ? existing.map((d, i) => (i === idx ? normalized : d))
      : [normalized, ...existing];
  try {
    localStorage.setItem(CUSTOM_DRILLS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteCustomDrill(drillId: string): DrillConfig[] {
  const next = loadCustomDrills().filter((d) => d.id !== drillId);
  try {
    localStorage.setItem(CUSTOM_DRILLS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadSessions(): SessionRecord[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SessionRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveSession(session: SessionRecord): SessionRecord[] {
  const existing = loadSessions();
  const next = [session, ...existing].slice(0, 100);
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function deleteSession(sessionId: string): SessionRecord[] {
  const next = loadSessions().filter((s) => s.id !== sessionId);
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function sessionToCsv(session: SessionRecord): string {
  const header = [
    'session_id',
    'drill_name',
    'mode',
    'round',
    'pod_slot',
    'pod_name',
    'color',
    'outcome',
    'reaction_ms',
    'hardware_timed',
    'player',
    'elapsed_ms',
  ].join(',');

  const rows = session.hits.map((h) =>
    [
      session.id,
      `"${session.drillName.replace(/"/g, '""')}"`,
      session.mode,
      h.round,
      h.podSlot,
      `"${h.podName.replace(/"/g, '""')}"`,
      h.colorId,
      h.outcome,
      h.reactionMs ?? '',
      h.hardwareTimed ? 'true' : 'false',
      h.player ?? '',
      h.atElapsedMs,
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
