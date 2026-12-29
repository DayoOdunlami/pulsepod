import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { podManager } from '../ble/PodManager';
import { party, stopParty } from './party';
beforeEach(() => { vi.useFakeTimers(); podManager.setVirtualPodCount(4); }); afterEach(() => { vi.useRealTimers(); });
const lit = () => podManager.getPods().map((p) => p.activeColorId ?? '-').join();
test('every pod flashes in the winner’s colour, then goes dark', async () => {
  party(['green']); let on = 0; for (let i = 0; i < 40; i++) { await vi.advanceTimersByTimeAsync(100); const l = lit(); expect(['green,green,green,green', '-,-,-,-']).toContain(l); if (l[0] === 'g') on++; }
  expect(on).toBeGreaterThan(15); expect(lit()).toBe('-,-,-,-');
});
test('a new game stops it, so no late flash lands in play', async () => {
  party(['blue', 'yellow']); await vi.advanceTimersByTimeAsync(250); expect(lit()).toBe('blue,blue,blue,blue'); stopParty(); await podManager.turnOffAll(); await vi.advanceTimersByTimeAsync(5000); expect(lit()).toBe('-,-,-,-');
});
