import type {
  ArenaFormation,
  AthleteProfile,
  DrillConfig,
  SessionRecord,
} from '../domain/drills';

const CUSTOM_DRILLS_KEY = 'pulsepod.customDrills.v1';
const SESSIONS_KEY = 'pulsepod.sessions.v1';
const THEME_KEY = 'pulsepod.theme.v1';
const ATHLETES_KEY = 'pulsepod.athletes.v1';
const ACTIVE_ATHLETE_KEY = 'pulsepod.activeAthlete.v1';
const FORMATION_KEY = 'pulsepod.formation.v1';

export type ThemeMode = 'dark' | 'light';

const DEFAULT_ATHLETE: AthleteProfile = { id: 'athlete-default', name: 'Me' };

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

export function loadFormation(): ArenaFormation {
  try {
    const stored = localStorage.getItem(FORMATION_KEY);
    if (
      stored === 'grid' ||
      stored === 'arc' ||
      stored === 'court' ||
      stored === 'line' ||
      stored === 'star'
    ) {
      return stored;
    }
  } catch {
    // ignore
  }
  return 'arc';
}

export function saveFormation(formation: ArenaFormation): void {
  try {
    localStorage.setItem(FORMATION_KEY, formation);
  } catch {
    // ignore
  }
}

export function loadAthletes(): AthleteProfile[] {
  try {
    const raw = localStorage.getItem(ATHLETES_KEY);
    if (!raw) return [DEFAULT_ATHLETE];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as AthleteProfile[];
    }
  } catch {
    // ignore
  }
  return [DEFAULT_ATHLETE];
}

export function addAthlete(name: string): { athletes: AthleteProfile[]; created: AthleteProfile } {
  const trimmed = name.trim().slice(0, 24) || 'Athlete';
  const created: AthleteProfile = {
    id: `athlete-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name: trimmed,
  };
  const next = [...loadAthletes(), created];
  try {
    localStorage.setItem(ATHLETES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return { athletes: next, created };
}

export function deleteAthlete(athleteId: string): AthleteProfile[] {
  const current = loadAthletes();
  if (current.length <= 1) return current;
  const next = current.filter((a) => a.id !== athleteId);
  try {
    localStorage.setItem(ATHLETES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function loadActiveAthleteId(): string {
  try {
    return localStorage.getItem(ACTIVE_ATHLETE_KEY) || DEFAULT_ATHLETE.id;
  } catch {
    return DEFAULT_ATHLETE.id;
  }
}

export function saveActiveAthleteId(id: string): void {
  try {
    localStorage.setItem(ACTIVE_ATHLETE_KEY, id);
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
    if (!Array.isArray(parsed)) return [];
    return (parsed as SessionRecord[]).map((s) => ({
      ...s,
      athleteId: s.athleteId ?? DEFAULT_ATHLETE.id,
      athleteName: s.athleteName ?? DEFAULT_ATHLETE.name,
      stats: {
        ...s.stats,
        firstHalfAvgMs: s.stats.firstHalfAvgMs ?? null,
        secondHalfAvgMs: s.stats.secondHalfAvgMs ?? null,
        fatigueDeltaMs: s.stats.fatigueDeltaMs ?? null,
        leftAvgMs: s.stats.leftAvgMs ?? null,
        rightAvgMs: s.stats.rightAvgMs ?? null,
      },
    }));
  } catch {
    return [];
  }
}

export function saveSession(session: SessionRecord): SessionRecord[] {
  const existing = loadSessions();
  const next = [session, ...existing].slice(0, 150);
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

export interface DrillPersonalBest {
  bestAvgMs: number | null;
  bestHits: number;
  sessionCount: number;
}

export function getDrillPersonalBest(
  sessions: SessionRecord[],
  drillId: string,
  athleteId: string,
  excludeSessionId?: string
): DrillPersonalBest | null {
  const matching = sessions.filter(
    (s) =>
      s.drillId === drillId &&
      s.athleteId === athleteId &&
      s.id !== excludeSessionId
  );
  if (matching.length === 0) return null;

  const avgs = matching
    .map((s) => s.stats.avgMs)
    .filter((ms): ms is number => typeof ms === 'number' && ms > 0);

  return {
    bestAvgMs: avgs.length > 0 ? Math.min(...avgs) : null,
    bestHits: Math.max(...matching.map((s) => s.stats.totalHits)),
    sessionCount: matching.length,
  };
}

export function sessionToCsv(session: SessionRecord): string {
  const header = [
    'session_id',
    'athlete',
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
      `"${session.athleteName.replace(/"/g, '""')}"`,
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
