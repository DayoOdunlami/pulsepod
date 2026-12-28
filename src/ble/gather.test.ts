import { beforeEach, expect, test, vi } from 'vitest';

// A pretend phone with Android's real habits: a sixth search in 30 seconds hears nothing, and pods only talk while awake.
const world = vi.hoisted(() => ({ awake: new Map<string, number>(), fails: new Map<string, number>(), starts: [] as number[], deaf: 0, scanning: null as null | ((r: unknown) => void), clash: 0, linked: new Map<string, 'us' | 'other'>() }));
vi.mock('@capacitor-community/bluetooth-le', () => ({
  ScanMode: { SCAN_MODE_LOW_LATENCY: 2 },
  BleClient: {
    initialize: async () => {}, read: async () => new DataView(new ArrayBuffer(1)), write: async () => {}, startNotifications: async () => {}, disconnect: async (id: string) => { if (world.linked.get(id) === 'us') world.linked.delete(id); },
    getConnectedDevices: async () => [...world.linked.keys()].map((deviceId) => ({ deviceId, name: 'BlazePod' })),
    requestLEScan: async (_: unknown, cb: (r: unknown) => void) => { const n = Date.now(); world.starts = world.starts.filter((t) => n - t < 30000); world.starts.push(n); if (world.starts.length > 5) { world.deaf++; world.scanning = () => {}; } else world.scanning = cb; },
    stopLEScan: async () => { world.scanning = null; },
    connect: async (id: string) => { if (world.scanning) world.clash++; await new Promise((r) => setTimeout(r, 600)); const f = world.fails.get(id) ?? 0; if (f) { world.fails.set(id, f - 1); throw new Error('Connection timeout.'); } },
  },
}));
import { CapacitorBleTransport } from './CapacitorBleTransport';

const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(1e6); Object.assign(world, { starts: [], deaf: 0, scanning: null, clash: 0 }); world.awake.clear(); world.fails.clear(); world.linked.clear();
  setInterval(() => { for (const [id, from] of world.awake) if (Date.now() >= from && !world.linked.has(id)) world.scanning?.({ device: { deviceId: id, name: 'BlazePod' }, manufacturerData: { 2519: new DataView(new ArrayBuffer(7)) }, rssi: -50 }); }, 250);
});
async function find(known: string[], want = known.length, stopAt = Infinity) {
  const t = new CapacitorBleTransport(), t0 = Date.now(); let done = 0; const told: number[] = [];
  void t.gather({ want, known, elsewhere: (n) => told.push(n), quietMs: 45000, progress: () => {}, stopped: () => Date.now() - t0 > stopAt }).then(() => { done = Date.now() - t0; });
  for (let i = 0; i < 1600 && !done; i++) await vi.advanceTimersByTimeAsync(100);
  return { n: t.getPods().length, s: done / 1000, told };
}
test('six awake pods all connect from one search', async () => { ids.forEach((i) => world.awake.set(i, 0)); const r = await find(ids); console.log('six awake', r); expect(r.n).toBe(6); expect(r.s).toBeLessThan(8); expect(world.starts.length).toBe(1); expect(world.clash).toBe(0); });
test('pods woken one by one all get in, without Android going deaf', async () => { ids.forEach((i, k) => world.awake.set(i, 1e6 + k * 4000)); const r = await find(ids); console.log('woken every 4 s', r); expect(r.n).toBe(6); expect(world.deaf).toBe(0); });
test('one that fails to connect is tried again', async () => { ids.forEach((i) => world.awake.set(i, 0)); world.fails.set('c', 2); const r = await find(ids); console.log('one stubborn', r); expect(r.n).toBe(6); expect(world.deaf).toBe(0); });
test('new pods: keeps listening until told that is all of them', async () => { ids.forEach((i, k) => world.awake.set(i, 1e6 + k * 9000)); const r = await find([], 0, 60000); expect(r.n).toBe(6); expect(world.deaf).toBe(0); });
test('gives up when nobody answers', async () => { const r = await find([]); expect(r.n).toBe(0); expect(r.s).toBeLessThan(47); });
test('four pods, but it has only met two before: still finds four', async () => { const four = ids.slice(0, 4); four.forEach((i, k) => world.awake.set(i, 1e6 + (k > 1 ? 6000 : 0))); const r = await find(['a', 'b'], 4); expect(r.n).toBe(4); });
test('after an update, pods the phone still holds are let go and found', async () => { ids.slice(0, 4).forEach((i) => world.awake.set(i, 0)); world.linked.set('a', 'us'); world.linked.set('b', 'us'); const r = await find(['a', 'b'], 4); expect(r.n).toBe(4); });
test('pods held by another app are reported, then found once it closes', async () => { ids.slice(0, 4).forEach((i) => world.awake.set(i, 0)); world.linked.set('c', 'other'); world.linked.set('d', 'other'); setTimeout(() => world.linked.clear(), 15000); const r = await find([], 4); expect(r.told[0]).toBe(2); expect(r.n).toBe(4); });
