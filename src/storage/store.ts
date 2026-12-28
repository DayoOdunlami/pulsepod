import type {
  ArenaFormation,
  AthleteProfile,
  DrillConfig,
  SessionRecord,
} from '../domain/drills';
import { pack, unpack, type Packed } from './pack';

const CUSTOM_DRILLS_KEY = 'lumo.customDrills.v1';
const SESSIONS_KEY = 'lumo.sessions.v1';
const THEME_KEY = 'lumo.theme.v1';
const ATHLETES_KEY = 'lumo.athletes.v1';
const ACTIVE_ATHLETE_KEY = 'lumo.activeAthlete.v1';
const FORMATION_KEY = 'lumo.formation.v1';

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

let runs: SessionRecord[] | null = null;

export function loadSessions(): SessionRecord[] {
  if (runs) return runs;
  try {
    const raw = JSON.parse(localStorage.getItem(SESSIONS_KEY) || '[]');
    runs = Array.isArray(raw) ? (raw as Packed[]).map(unpack) : [];
  } catch {
    runs = [];
  }
  return runs;
}

/** Returns false when the phone would not store it. The runs stay on screen until the app closes. */
function keepSessions(next: SessionRecord[]): boolean {
  runs = next;
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(next.map(pack)));
    return true;
  } catch {
    return false;
  }
}

export function saveSession(session: SessionRecord): { sessions: SessionRecord[]; saved: boolean } {
  const saved = keepSessions([session, ...loadSessions()]);
  return { sessions: loadSessions(), saved };
}

export function deleteSession(sessionId: string): SessionRecord[] {
  keepSessions(loadSessions().filter((s) => s.id !== sessionId));
  return loadSessions();
}

// ---------------- Backup ----------------

export function makeBackup(): string {
  return JSON.stringify({ app: 'lumo', v: 1, at: new Date().toISOString(), people: loadAthletes(), games: loadCustomDrills(), runs: loadSessions().map(pack) });
}

/** Adds what the backup has and this phone does not. Never removes or replaces anything. */
export function restoreBackup(text: string): { runs: number; people: number; games: number } {
  let b: { app?: string; v?: number; people?: AthleteProfile[]; games?: DrillConfig[]; runs?: Packed[] };
  try {
    b = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Lumo backup.');
  }
  if (b?.app !== 'lumo' || !Array.isArray(b.runs) || !Array.isArray(b.people) || !Array.isArray(b.games)) throw new Error('That file is not a Lumo backup.');
  if (b.v !== 1) throw new Error('That backup is from a newer Lumo. Update this one first.');
  const missing = <T extends { id: string }>(theirs: T[], ours: { id: string }[]) => theirs.filter((x) => !ours.some((o) => o.id === x.id));
  let fresh: SessionRecord[];
  try {
    fresh = missing(b.runs, loadSessions()).map(unpack);
  } catch {
    throw new Error('That backup is damaged, so nothing was changed.');
  }
  const people = missing(b.people, loadAthletes()), games = missing(b.games, loadCustomDrills());
  const before = loadSessions();
  if (fresh.length && !keepSessions([...fresh, ...before].sort((x, y) => y.finishedAt - x.finishedAt))) {
    runs = before;
    throw new Error('There is not enough room on this phone for that backup.');
  }
  if (people.length) localStorage.setItem(ATHLETES_KEY, JSON.stringify([...loadAthletes(), ...people]));
  if (games.length) localStorage.setItem(CUSTOM_DRILLS_KEY, JSON.stringify([...loadCustomDrills(), ...games]));
  return { runs: fresh.length, people: people.length, games: games.length };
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
