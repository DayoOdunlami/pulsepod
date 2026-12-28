import { bodyOf, everything, onChange, takeIn, unusedMe, type Item, type Kind } from '../storage/store';

// Keeps a family's phones and tablets the same. Everything is saved on the device first and sent when
// there is signal, so a game never waits for the internet. The family code is the only key.
const URL = 'https://rzfjcmiyyvdluaaxohql.supabase.co/functions/v1/lumo-sync';
const KEY = 'lumo.sync.v1';
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U, which are easy to misread

interface State { code: string; seq: number; out: [Kind, string, number][]; last: number }
export type Status = { on: boolean; code: string; busy: boolean; waiting: number; last: number; problem: '' | 'offline' | 'unknown' | 'full' | 'server' };

let state: State | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } })();
let busy = false, again = false, problem: Status['problem'] = '', timer: ReturnType<typeof setTimeout> | undefined;
const watchers = new Set<(s: Status, arrived: boolean) => void>();

export const status = (): Status => ({ on: !!state, code: state?.code ?? '', busy, waiting: state?.out.length ?? 0, last: state?.last ?? 0, problem });
export function watch(f: (s: Status, arrived: boolean) => void) { watchers.add(f); return () => { watchers.delete(f); }; }
const tell = (arrived = false) => { for (const f of watchers) f(status(), arrived); };
const keep = () => { try { if (state) localStorage.setItem(KEY, JSON.stringify(state)); else localStorage.removeItem(KEY); } catch { /* tried again on the next change */ } };

export const pretty = (code: string) => code.match(/.{1,4}/g)?.join(' ') ?? '';
/** Forgives lower case, spaces, dashes, and the letters people mix up. */
export const tidy = (typed: string) => typed.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
export const newCode = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => LETTERS[b % 32]).join('');

async function ask(code: string, action: 'sync' | 'create' | 'erase', since: number, push: Item[]): Promise<{ items: Item[]; seq: number; more: boolean }> {
  let r: Response;
  try { r = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, action, since, push }), signal: AbortSignal.timeout(20000) }); } catch { throw 'offline'; }
  const b = await r.json().catch(() => ({ error: 'server' }));
  if (!r.ok) throw b.error === 'unknown' || b.error === 'full' ? b.error : 'server';
  return b;
}

onChange((kind, id) => {
  if (!state) return;
  state.out = [...state.out.filter(([k, i]) => k !== kind || i !== id), [kind, id, Date.now()]];
  keep(); tell(); soon();
});
const soon = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(() => void sync(), ms); };

export async function sync(): Promise<void> {
  if (!state) return;
  if (busy) { again = true; return; }
  busy = true; problem = ''; tell();
  let arrived = false;
  try {
    for (let more = true; more && state;) {
      const now: State = state, sending = now.out.slice(0, 100);
      const got = await ask(now.code, 'sync', now.seq, sending.map(([kind, id, at]) => ({ kind, id, at, body: bodyOf(kind, id) })));
      if (state !== now) return; // stopped or changed family while we were waiting
      // Anything changed again while it was being sent stays in the queue, and this device's newer copy is not overwritten.
      now.out = now.out.filter((o) => !sending.includes(o));
      const mine = new Set(now.out.map(([k, i]) => `${k}/${i}`)), news = got.items.filter((i) => !mine.has(`${i.kind}/${i.id}`));
      if (news.length && !takeIn(news)) { problem = 'full'; keep(); return; }
      arrived ||= news.length > 0;
      now.seq = got.seq; now.last = Date.now(); keep();
      more = got.more || now.out.length > 0;
    }
  } catch (e) { problem = (typeof e === 'string' ? e : 'server') as Status['problem']; }
  finally { busy = false; tell(arrived); if (again) { again = false; soon(200); } }
}

export async function startFamily(): Promise<string> {
  const code = newCode();
  await ask(code, 'create', 0, []);
  begin(code, null); return code;
}
export async function joinFamily(typed: string): Promise<void> {
  const code = tidy(typed);
  if (code.length !== 16) throw 'short';
  await ask(code, 'sync', 0, []); // says "unknown" to a mistyped code before anything is sent
  begin(code, unusedMe());
}
// Dated 1, so what is already here fills gaps but never overwrites something newer in the family.
function begin(code: string, not: string | null) { state = { code, seq: 0, last: 0, out: everything().filter(([, i]) => i !== not).map(([k, i]): [Kind, string, number] => [k, i, 1]) }; keep(); void sync(); }
/** Stops here only. Other devices, and everything on this one, stay as they are. */
export function leaveFamily() { state = null; problem = ''; keep(); tell(); }
export async function eraseFamily() { if (state) { await ask(state.code, 'erase', 0, []); leaveFamily(); } }

export function keepInStep() {
  void sync();
  addEventListener('online', () => soon(500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) soon(500); });
}
