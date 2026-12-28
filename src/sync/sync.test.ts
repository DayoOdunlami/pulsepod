import { beforeEach, expect, test, vi } from 'vitest';
import { computeSessionStats, type SessionRecord } from '../domain/drills';

// A pretend server with the same rules as lumo_sync, and phones that each have their own storage.
type Row = { kind: string; id: string; at: number; body: unknown; seq: number };
let families: Map<string, { seq: number; rows: Map<string, Row> }>, down: boolean, clock: number;
beforeEach(() => { families = new Map(); down = false; clock = 1e12; vi.spyOn(Date, 'now').mockImplementation(() => ++clock); });
const server = async (_: string, o: { body: string }) => {
  if (down) throw new TypeError('no signal');
  const { code, action, since, push } = JSON.parse(o.body), say = (b: unknown, ok = true) => ({ ok, json: async () => JSON.parse(JSON.stringify(b)) });
  if (action === 'create' && !families.has(code)) families.set(code, { seq: 0, rows: new Map() });
  const f = families.get(code); if (!f) return say({ error: 'unknown' }, false);
  if (action === 'erase') { families.delete(code); return say({ erased: true }); }
  for (const i of push) { f.seq++; const k = `${i.kind}/${i.id}`, old = f.rows.get(k); if (!old || (i.at > old.at && JSON.stringify(i.body) !== JSON.stringify(old.body))) f.rows.set(k, { ...i, seq: f.seq }); }
  const news = [...f.rows.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq), items = news.slice(0, 300);
  return say({ items, seq: items.at(-1)?.seq ?? since, more: news.length > 300 });
};
async function phone() {
  const box: Record<string, string> = {}; let full = false;
  const use = () => { vi.stubGlobal('localStorage', { getItem: (k: string) => box[k] ?? null, setItem: (k: string, v: string) => { if (full && k.includes('sessions')) throw new Error('full'); box[k] = v; }, removeItem: (k: string) => { delete box[k]; } }); vi.stubGlobal('fetch', server); };
  const open = async () => { use(); vi.resetModules(); const store = await import('../storage/store'), sync = await import('./sync'); return { store, sync }; };
  let app = await open();
  const p = { get store() { use(); return app.store; }, get sync() { use(); return app.sync; }, restart: async () => { app = await open(); }, fill: (v: boolean) => { full = v; },
    run: async () => { use(); for (let i = 0; i < 40; i++) { await app.sync.sync(); await Promise.resolve(); } } };
  return p;
}
const run = (id: string, who = 'x'): SessionRecord => ({ id, drillId: 'd', drillName: 'n', mode: 'speed_reflex', athleteId: who, athleteName: 'A', startedAt: clock, finishedAt: clock, podCount: 1, transportKind: 'virtual', hits: [], stats: computeSessionStats([]) });
const ids = (p: Awaited<ReturnType<typeof phone>>) => p.store.loadSessions().map((r) => r.id).sort();

test('two phones end up the same, including runs from before they were joined', async () => {
  const a = await phone(), b = await phone();
  const me = a.store.loadAthletes()[0].id; a.store.saveSession(run('a1', me)); a.store.addAthlete('Sam');
  const code = await a.sync.startFamily(); await a.run();
  await b.sync.joinFamily(code.toLowerCase().replace(/(.{4})/g, '$1-')); await b.run();
  expect(ids(b)).toEqual(['a1']); expect(b.store.loadAthletes().map((p) => p.name)).toEqual(['Me', 'Sam']);
  b.store.saveSession(run('b1', me)); await b.run(); await a.run(); expect(ids(a)).toEqual(['a1', 'b1']);
});
test('a new device takes the family as it is, and does not add another Me', async () => {
  const a = await phone(), b = await phone(); const me = a.store.loadAthletes()[0].id; b.store.loadAthletes(); const code = await a.sync.startFamily(); await a.run();
  await b.sync.joinFamily(code); await b.run(); await a.run();
  for (const p of [a, b]) expect(p.store.loadAthletes()).toEqual([{ id: me, name: 'Me' }]);
});
test('playing with no signal loses nothing, even if the app is closed', async () => {
  const a = await phone(), b = await phone(), code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  down = true; a.store.saveSession(run('off')); await a.run(); expect(a.sync.status().problem).toBe('offline'); expect(a.sync.status().waiting).toBe(1);
  await a.restart(); down = false; await a.run(); await b.run(); expect(ids(b)).toEqual(['off']); expect(a.sync.status().waiting).toBe(0);
});
test('deleting travels, and does not come back', async () => {
  const a = await phone(), b = await phone(); a.store.saveSession(run('x')); const code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  b.store.deleteSession('x'); await b.run(); await a.run(); expect(ids(a)).toEqual([]); await a.run(); await b.run(); expect(ids(b)).toEqual([]);
});
test('the latest rename wins on both', async () => {
  const a = await phone(), b = await phone(); const sam = a.store.addAthlete('Sam').created.id, code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  a.store.renameAthlete(sam, 'Sammy'); b.store.renameAthlete(sam, 'Samuel'); await b.run(); await a.run(); await b.run();
  for (const p of [a, b]) expect(p.store.loadAthletes().find((x) => x.id === sam)!.name).toBe('Samuel');
});
test('coming back after a while does not undo what the family changed', async () => {
  const a = await phone(), b = await phone(); const sam = a.store.addAthlete('Sam').created.id, code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  b.sync.leaveFamily(); a.store.renameAthlete(sam, 'Samuel'); await a.run(); await b.sync.joinFamily(code); await b.run(); await a.run();
  for (const p of [a, b]) expect(p.store.loadAthletes().find((x) => x.id === sam)!.name).toBe('Samuel');
});
test('measured rooms follow the family too', async () => {
  const a = await phone(), b = await phone(); const code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  const room = { id: 'layout-1', name: 'Gym', at: 1, pods: [{ id: 'p', slot: 1, x: 0, y: 0, z: 0, sureCm: 2 }] };
  a.store.saveLayout(room); await a.run(); await b.run(); expect(b.store.loadLayouts()).toEqual([room]);
  b.store.deleteLayout(room.id); await b.run(); await a.run(); expect(a.store.loadLayouts()).toEqual([]);
});
test('a wrong code is refused before anything is sent', async () => {
  const a = await phone(); await expect(a.sync.joinFamily('ABCD')).rejects.toBe('short'); await expect(a.sync.joinFamily('A'.repeat(16))).rejects.toBe('unknown'); expect(a.sync.status().on).toBe(false);
});
test('a big history arrives in pieces', async () => {
  const a = await phone(), b = await phone(); for (let i = 0; i < 720; i++) a.store.saveSession(run(`r${i}`)); const code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  expect(ids(b)).toHaveLength(720);
});
test('a full phone says so and picks up where it left off', async () => {
  const a = await phone(), b = await phone(); const code = await a.sync.startFamily(); await a.run(); await b.sync.joinFamily(code); await b.run();
  a.store.saveSession(run('x')); await a.run(); b.fill(true); await b.run(); expect(b.sync.status().problem).toBe('full'); b.fill(false); await b.run(); expect(ids(b)).toEqual(['x']);
});
test('leaving keeps this phone as it is, erasing empties the server', async () => {
  const a = await phone(); a.store.saveSession(run('x')); await a.sync.startFamily(); await a.run(); expect(families.size).toBe(1);
  await a.sync.eraseFamily(); expect(families.size).toBe(0); expect(ids(a)).toEqual(['x']); expect(a.sync.status().on).toBe(false);
});
