// Checks the real sync server with a throwaway family, then deletes it. Run by GitHub on every release.
import assert from 'node:assert/strict';
const URL = 'https://rzfjcmiyyvdluaaxohql.supabase.co/functions/v1/lumo-sync', L = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => L[b % 32]).join('');
const ask = async (body) => { const r = await fetch(URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, since: 0, push: [], ...body }) }); return [r.status, await r.json(), r]; };
const person = (at, name) => ({ kind: 'person', id: 'p1', at, body: name && { id: 'p1', name } });
let s, b, r;
[s, b] = await ask({ action: 'sync' }); assert.equal(s, 404, 'an unknown family is refused'); assert.equal(b.error, 'unknown');
[s, b, r] = await ask({ action: 'create' }); assert.equal(s, 200); assert.equal(r.headers.get('access-control-allow-origin'), '*');
try {
  [s, b] = await ask({ action: 'sync', push: [person(1000, 'Sam'), { kind: 'run', id: 'r1', at: 1, body: { id: 'r1' } }] }); assert.deepEqual(b.items.map((i) => i.id), ['p1', 'r1']);
  const seen = b.seq;
  [, b] = await ask({ action: 'sync', since: seen }); assert.deepEqual(b.items, [], 'nothing new'); assert.equal(b.seq, seen);
  [, b] = await ask({ action: 'sync', since: seen, push: [person(900, 'Old')] }); assert.deepEqual(b.items, [], 'an older change loses');
  [, b] = await ask({ action: 'sync', since: seen, push: [person(2000, null)] }); assert.equal(b.items[0].body, null, 'deleting travels'); assert.equal(b.more, false);
  [, b] = await ask({ action: 'sync', push: [person(9e15, 'Future')] }); assert.ok(b.items.find((i) => i.id === 'p1').at < Date.now() + 120000, 'a wrong clock cannot win forever');
  for (const bad of [{ action: 'drop' }, { action: 'sync', since: 'x' }, { action: 'sync', push: [{ kind: 'nope', id: '1', at: 1, body: {} }] }, { action: 'sync', push: Array(201).fill(person(1, 'x')) }]) assert.equal((await ask(bad))[0], 400);
  assert.equal((await ask({ action: 'sync', code: "' or 1=1" }))[0], 404);
  const big = Array.from({ length: 200 }, (_, i) => ({ kind: 'run', id: `b${i}`, at: 1, body: { i } })); await ask({ action: 'sync', push: big }); await ask({ action: 'sync', push: big.map((x) => ({ ...x, id: `c${x.id}` })) });
  [, b] = await ask({ action: 'sync' }); assert.equal(b.items.length, 300); assert.equal(b.more, true); [, b] = await ask({ action: 'sync', since: b.seq }); assert.equal(b.items.length, 102); assert.equal(b.more, false);
} finally { [s] = await ask({ action: 'erase' }); assert.equal(s, 200); }
assert.equal((await ask({ action: 'sync' }))[0], 404, 'erased means gone');
console.log('live sync works');
