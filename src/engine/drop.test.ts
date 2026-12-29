import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { PRESET_DRILLS, type DrillMode } from '../domain/drills';
import { DrillRunner } from './DrillRunner';

const drill = (m: DrillMode) => PRESET_DRILLS.find((d) => d.mode === m)!;
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

async function game(m: DrillMode, pods = 6, extra = {}) {
  const manager = new PodManager(); manager.setVirtualPodCount(pods);
  const runner = new DrillRunner(manager);
  await runner.start({ ...drill(m), soundEnabled: false, voiceEnabled: false, ...extra });
  await wait(2700);
  return { manager, runner, lit: () => manager.getPods().filter((p) => p.activeColor) };
}

const chase: DrillMode[] = ['speed_reflex', 'route', 'go_no_go', 'color_hunt', 'home_base', 'survival', 'versus_2p', 'hot_potato', 'tug_of_war'];
test.each(chase)('%s keeps going when every lit pod drops out', async (m) => {
  const { manager, runner, lit } = await game(m);
  expect(runner.getState().phase).toBe('running');
  const first = lit()[0]; expect(first).toBeTruthy();
  await manager.disconnectPod(first.id);
  await wait(700);
  const s = runner.getState();
  expect(s.phase).toBe('running');
  expect(s.dropped).toEqual([first.slot]);
  expect(lit().length).toBeGreaterThan(0);
  // Long enough to outlast a run of reds, which come up by chance.
  const before = s.hitCount;
  for (let i = 0; i < 12 && runner.getState().hitCount === before; i++) {
    const want = m === 'color_hunt' ? lit().find((p) => p.activeColorId === runner.getState().cuePromptColor) : m === 'go_no_go' ? lit().find((p) => p.activeColorId === 'green') : lit()[0];
    if (m === 'tug_of_war') for (const p of lit()) manager.simulateTap(p.id); else if (want) manager.simulateTap(want.id);
    await wait(500);
  }
  expect(runner.getState().hitCount).toBeGreaterThan(before);
  await runner.stop();
});

test('clearing the floor finishes without the pod that dropped', async () => {
  const { manager, runner, lit } = await game('all_out', 4, { rounds: 1 });
  await manager.disconnectPod(lit()[0].id);
  for (const p of lit()) manager.simulateTap(p.id);
  await wait(100);
  expect(runner.getState().phase).toBe('finished');
  expect(runner.getState().finishedSession!.dropped).toBe(1);
});

test('copycat swaps in another pod and plays the pattern again at the same length', async () => {
  const { manager, runner, lit } = await game('memory_sequence', 4);
  let on: string[] = []; for (let i = 0; i < 20 && !on.length; i++) { await wait(50); on = lit().map((p) => p.id); }
  await manager.disconnectPod(on[0]);
  let next = ''; for (let i = 0; i < 40 && !next; i++) { await wait(50); next = lit()[0]?.id ?? ''; }
  expect(next).toBeTruthy(); await wait(1200);
  expect(runner.getState().sequenceLength).toBe(1); expect(runner.getState().watchingSequence).toBe(false);
  manager.simulateTap(next); expect(runner.getState().hitCount).toBe(1);
  await runner.stop();
});

test('numbers do not move when a pod drops, so buzzers keep their owners', async () => {
  const { manager, runner } = await game('quiz_buzzer', 4);
  await manager.disconnectPod(manager.getPods()[1].id);
  const third = manager.getPods().find((p) => p.slot === 3)!;
  manager.simulateTap(third.id);
  expect(runner.getState().buzzerWinner!.podSlot).toBe(3);
  await runner.stop(); expect(manager.getPods().map((p) => p.slot)).toEqual([1, 2, 3]);
});

test('ends the game, and says so, when too few pods are left', async () => {
  const { manager, runner, lit } = await game('versus_2p', 2);
  await manager.disconnectPod(lit()[0].id);
  await wait(100);
  expect(runner.getState().phase).toBe('idle');
  expect(runner.getState().dropNote?.ended).toBe(true);
});

test('a pod dropping in the countdown does not stop the start', async () => {
  const manager = new PodManager(); manager.setVirtualPodCount(4); const runner = new DrillRunner(manager);
  await runner.start({ ...drill('speed_reflex'), soundEnabled: false });
  await wait(900); await manager.disconnectPod(manager.getPods()[0].id); await wait(2500);
  expect(runner.getState().phase).toBe('running'); expect(manager.getPods().some((p) => p.activeColor)).toBe(true);
  await runner.stop();
});

test('survival takes no life for a dropped pod', async () => {
  const { manager, runner, lit } = await game('survival');
  await manager.disconnectPod(lit()[0].id); await wait(300);
  expect(runner.getState().survivalLives).toBe(3); expect(runner.getState().missCount).toBe(0);
  await runner.stop();
});

test('order set by hitting pods is kept in one place', async () => {
  const manager = new PodManager(); manager.setVirtualPodCount(3);
  const ids = manager.getPods().map((p) => p.id); manager.reorderPods([ids[2], ids[0], ids[1]]);
  expect(manager.getPods().map((p) => [p.id, p.slot, p.name])).toEqual([[ids[2], 1, 'Pod 1'], [ids[0], 2, 'Pod 2'], [ids[1], 3, 'Pod 3']]);
});

test('quiz pods: a wrong pod goes out, only right first time scores, and it ends after ten', async () => {
  const { manager, runner } = await game('quiz_pods', 4);
  for (let i = 1; i <= 10; i++) {
    const q = runner.getState().question!; expect(q.n).toBe(i); expect(q.options.filter((o) => o.right)).toHaveLength(1); expect(new Set(q.options.map((o) => o.colorId)).size).toBe(4);
    if (i % 2) { manager.simulateTap(q.options.find((o) => !o.right)!.podId); await wait(600); }
    manager.simulateTap(q.options.find((o) => o.right)!.podId); manager.simulateTap(q.options.find((o) => o.right)!.podId); await wait(1400);
  }
  const s = runner.getState().finishedSession!; expect(s.stats.totalHits).toBe(5); expect(s.stats.totalFalseTaps).toBe(5);
});
test('quiz pods: six pods still give four colours, and a dropped answer brings a new question', async () => {
  const { manager, runner } = await game('quiz_pods', 6);
  const q = runner.getState().question!; expect(new Set(q.options.map((o) => o.colorId)).size).toBe(q.options.length);
  await manager.disconnectPod(q.options[1].podId); await wait(100);
  const now = runner.getState().question!; expect(now.n).toBe(1); expect(now.options.every((o) => o.podId !== q.options[1].podId)).toBe(true); expect(new Set(now.options.map((o) => o.colorId)).size).toBe(now.options.length); await runner.stop();
});
