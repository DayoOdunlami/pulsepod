import type { Age } from '../domain/questions';
import type {
  ArenaFormation,
  AthleteProfile,
  DrillConfig,
  SessionRecord,
} from '../domain/drills';
import type { Layout } from '../measure/types';
import { pack, unpack, type Packed } from './pack';

const CUSTOM_DRILLS_KEY = 'lumo.customDrills.v1';
const SESSIONS_KEY = 'lumo.sessions.v1';
const THEME_KEY = 'lumo.theme.v1';
const ATHLETES_KEY = 'lumo.athletes.v1';
const LAYOUTS_KEY = 'lumo.layouts.v1';
const ME_KEY = 'lumo.me.v1';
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

/** Told about every change to a run, a person or a saved game, so sync can send it on. */
export type Kind = 'run' | 'person' | 'game' | 'layout';
let changed: (kind: Kind, id: string) => void = () => {};
export function onChange(f: typeof changed): void {
  changed = f;
}

function put(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const newId = (what: string) => `${what}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function loadAthletes(): AthleteProfile[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(ATHLETES_KEY) || 'null');
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as AthleteProfile[];
  } catch {
    // fall through to a new person
  }
  // Each device's first "Me" is its own person, so two phones never mix two people up.
  const me = [{ id: newId('me'), name: 'Me' }];
  if (!put(ATHLETES_KEY, me)) return [DEFAULT_ATHLETE];
  put(ME_KEY, me[0].id);
  return me;
}

export function addAthlete(name: string): { athletes: AthleteProfile[]; created: AthleteProfile } {
  const created: AthleteProfile = { id: newId('athlete'), name: name.trim().slice(0, 24) || 'Someone' };
  const athletes = [...loadAthletes(), created];
  put(ATHLETES_KEY, athletes);
  changed('person', created.id);
  return { athletes, created };
}

export function renameAthlete(id: string, name: string): AthleteProfile[] {
  const to = name.trim().slice(0, 24), next = loadAthletes().map((a) => (a.id === id && to ? { ...a, name: to } : a));
  put(ATHLETES_KEY, next);
  changed('person', id);
  return next;
}

export function setAthleteAge(id: string, age?: Age): AthleteProfile[] {
  const next = loadAthletes().map((a) => (a.id === id ? { ...a, age } : a));
  put(ATHLETES_KEY, next);
  changed('person', id);
  return next;
}

export function deleteAthlete(athleteId: string): AthleteProfile[] {
  const current = loadAthletes();
  if (current.length <= 1) return current;
  const next = current.filter((a) => a.id !== athleteId);
  put(ATHLETES_KEY, next);
  changed('person', athleteId);
  return next;
}

/** The "Me" this device made for itself, if nobody has used it. */
export function unusedMe(): string | null {
  let mine: string | null = null;
  try {
    mine = JSON.parse(localStorage.getItem(ME_KEY) || 'null');
  } catch {
    return null;
  }
  const me = loadAthletes().find((a) => a.id === mine);
  return me?.name === 'Me' && !loadSessions().some((s) => s.athleteId === mine || s.with?.includes(me.id)) ? me.id : null;
}

/** It steps aside when the real people arrive. Only ever this device's own, never one that came from elsewhere. */
function dropUnusedMe(): void {
  const all = loadAthletes(), id = unusedMe();
  if (id && all.length > 1) put(ATHLETES_KEY, all.filter((a) => a.id !== id));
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
  put(CUSTOM_DRILLS_KEY, next);
  changed('game', normalized.id);
  return next;
}

export function deleteCustomDrill(drillId: string): DrillConfig[] {
  const next = loadCustomDrills().filter((d) => d.id !== drillId);
  put(CUSTOM_DRILLS_KEY, next);
  changed('game', drillId);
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
  changed('run', session.id);
  return { sessions: loadSessions(), saved };
}

export function deleteSession(sessionId: string): SessionRecord[] {
  keepSessions(loadSessions().filter((s) => s.id !== sessionId));
  changed('run', sessionId);
  return loadSessions();
}

// ---------------- Measured rooms ----------------

export function loadLayouts(): Layout[] {
  try {
    const l = JSON.parse(localStorage.getItem(LAYOUTS_KEY) || '[]');
    return Array.isArray(l) ? l : [];
  } catch {
    return [];
  }
}

export function saveLayout(layout: Layout): boolean {
  const ok = put(LAYOUTS_KEY, [layout, ...loadLayouts().filter((l) => l.id !== layout.id)]);
  changed('layout', layout.id);
  return ok;
}

export function deleteLayout(id: string): void {
  put(LAYOUTS_KEY, loadLayouts().filter((l) => l.id !== id));
  changed('layout', id);
}

// ---------------- Backup ----------------

export function makeBackup(): string {
  return JSON.stringify({ app: 'lumo', v: 1, at: new Date().toISOString(), people: loadAthletes(), games: loadCustomDrills(), rooms: loadLayouts(), runs: loadSessions().map(pack) });
}

/** Adds what the backup has and this phone does not. Never removes or replaces anything. */
export function restoreBackup(text: string): { runs: number; people: number; games: number } {
  let b: { app?: string; v?: number; people?: AthleteProfile[]; games?: DrillConfig[]; rooms?: Layout[]; runs?: Packed[] };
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
  if (people.length) put(ATHLETES_KEY, [...loadAthletes(), ...people]);
  if (games.length) put(CUSTOM_DRILLS_KEY, [...loadCustomDrills(), ...games]);
  if (Array.isArray(b.rooms)) for (const l of missing(b.rooms, loadLayouts())) saveLayout(l);
  if (people.length) dropUnusedMe();
  for (const x of fresh) changed('run', x.id);
  for (const x of people) changed('person', x.id);
  for (const x of games) changed('game', x.id);
  return { runs: fresh.length, people: people.length, games: games.length };
}

// ---------------- Sync ----------------

export interface Item { kind: Kind; id: string; at: number; body: unknown }

/** Everything on this phone, for the first time it joins a family. */
export const everything = (): [Kind, string][] => [...loadAthletes().map((p): [Kind, string] => ['person', p.id]), ...loadCustomDrills().map((g): [Kind, string] => ['game', g.id]), ...loadLayouts().map((l): [Kind, string] => ['layout', l.id]), ...loadSessions().map((r): [Kind, string] => ['run', r.id])];

/** What to send for one thing. Null means it has been deleted. */
export function bodyOf(kind: Kind, id: string): unknown {
  if (kind === 'run') {
    const run = loadSessions().find((r) => r.id === id);
    return run ? pack(run) : null;
  }
  const all: { id: string }[] = kind === 'person' ? loadAthletes() : kind === 'layout' ? loadLayouts() : loadCustomDrills();
  return all.find((x) => x.id === id) ?? null;
}

/** Puts changes from other devices on this one. Returns false if the phone had no room, so they are asked for again. */
export function takeIn(items: Item[]): boolean {
  const of = (k: Kind) => items.filter((i) => i.kind === k), runsIn = of('run');
  const merge = <T extends { id: string }>(ours: T[], theirs: Item[]): T[] => {
    const by = new Map(ours.map((x) => [x.id, x]));
    for (const i of theirs) if (i.body) by.set(i.id, i.body as T); else by.delete(i.id);
    return [...by.values()];
  };
  let ok = true;
  if (runsIn.length) {
    const before = loadSessions(), gone = new Set(runsIn.filter((i) => !i.body).map((i) => i.id)), have = new Set(before.map((r) => r.id));
    const fresh = runsIn.filter((i) => i.body && !have.has(i.id)).flatMap((i) => { try { return [unpack(i.body as Packed)]; } catch { return []; } });
    ok = keepSessions([...before.filter((r) => !gone.has(r.id)), ...fresh].sort((a, b) => b.finishedAt - a.finishedAt));
    if (!ok) runs = before;
  }
  const people = merge(loadAthletes(), of('person'));
  if (of('person').length && people.length) ok = put(ATHLETES_KEY, people) && ok;
  if (of('game').length) ok = put(CUSTOM_DRILLS_KEY, merge(loadCustomDrills(), of('game'))) && ok;
  if (of('layout').length) ok = put(LAYOUTS_KEY, merge(loadLayouts(), of('layout'))) && ok;
  if (of('person').length) dropUnusedMe();
  return ok;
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
