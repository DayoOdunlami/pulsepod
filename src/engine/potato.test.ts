import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { PRESET_DRILLS } from '../domain/drills';
import { DrillRunner } from './DrillRunner';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** One round, nobody passing: every colour the pod shows until it blows. With `pass`, someone keeps hitting it. */
async function round(potato: 'heat' | 'own' | 'blind' | undefined, pass = false) {
  const manager = new PodManager(); manager.setVirtualPodCount(4);
  const runner = new DrillRunner(manager), seen: string[] = [];
  await runner.start({ ...PRESET_DRILLS.find((d) => d.mode === 'hot_potato')!, rounds: 1, soundEnabled: false, potato }, { players: [{ name: 'Sam', colour: 'blue' }, { name: 'Alex', colour: 'yellow' }] });
  for (let i = 0; i < 700 && !runner.getState().caught.length; i++) {
    await vi.advanceTimersByTimeAsync(50);
    const lit = manager.getPods().filter((p) => p.activeColor), s = runner.getState();
    if (s.phase === 'running' && lit.length === 1 && !s.caught.length) { expect(s.cuePromptColor).toBe(lit[0].activeColorId); if (seen.at(-1) !== lit[0].activeColorId) seen.push(lit[0].activeColorId!); if (pass && i % 20 === 0) manager.simulateTap(lit[0].id); }
  }
  const s = runner.getState(); expect(s.caught.length).toBe(1);
  expect(manager.getPods().filter((p) => p.activeColorId).map((p) => [p.slot, p.activeColorId])).toEqual([[s.caught[0], 'red']]);
  expect(s.boom).toEqual({ slot: s.caught[0], name: s.caught[0] % 2 ? 'Sam' : 'Alex' });
  for (const h of s.hits) expect(h.reactionMs).toBeGreaterThan(0);
  await runner.stop(); return seen;
}
test('it heats up from blue to red, whether or not it is passed', async () => {
  for (const pass of [false, true]) for (let i = 0; i < 5; i++) expect(await round(undefined, pass)).toEqual(['blue', 'amber', 'red']);
});
test('with no warning it stays one colour until it blows', async () => { for (let i = 0; i < 5; i++) expect(await round('blind', true)).toEqual(['amber']); });
test('in your own colours, a pod always shows whose it is', async () => { const seen = new Set((await Promise.all([round('own', true)])).flat()); for (const c of seen) expect(['blue', 'yellow']).toContain(c); });
