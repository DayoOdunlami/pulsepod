import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { PodManager } from '../ble/PodManager';
import { DrillRunner } from '../engine/DrillRunner';
import { PRESET_DRILLS } from './drills';
import { AGES, alike, COLOUR, FACTS, youngest } from './questions';
import { ask, quizKey, shared, type Quiz } from './quiz';

test.each(AGES)('%s (%s): every question is sound', (age) => {
  const f = FACTS[age]; expect(f.length).toBeGreaterThanOrEqual(40); expect(new Set(f.map((x) => x.q)).size).toBe(f.length);
  for (const x of f) {
    expect(x.right, x.q).toBeTruthy(); expect(x.wrong.length, x.q).toBeGreaterThanOrEqual(2); expect(new Set([x.right, ...x.wrong].map((a) => a.toLowerCase())).size, x.q).toBe(x.wrong.length + 1);
    // A pod glowing blue that stands for "Green" would be a mean trick.
    for (const a of [x.right, ...x.wrong]) expect(Object.values(COLOUR), x.q).not.toContain(a);
  }
});
test('colour answers are the pods’ own colours, never two that look alike', () => {
  let n = 0;
  for (let i = 0; i < 3000; i++) { const q = ask({ kind: 'mix', age: 'tots' }, new Set()); if (!q.colours) { expect(q.wrong.length).toBeLessThanOrEqual(2); continue; } n++;
    expect(COLOUR[q.colours[0]]).toBe(q.right); expect(q.colours.slice(1).map((c) => COLOUR[c])).toEqual(q.wrong); expect(q.wrong.length).toBeGreaterThanOrEqual(2);
    q.colours.forEach((a, x) => q.colours!.forEach((b, y) => x !== y && expect(alike(a, b), `${a} ${b}`).toBe(false))); }
  expect(n).toBeGreaterThan(1000);
});
test('general knowledge has no maths, little ones get none either, and a game never repeats', () => {
  for (const [age] of AGES) { const seen = new Set<string>(); for (let i = 0; i < 20; i++) { const q = ask({ kind: 'know', age }, seen); expect(q.text).not.toMatch(/^\d+ . \d+$/); expect(seen.has(q.say), q.say).toBe(false); seen.add(q.say); } }
  for (let i = 0; i < 300; i++) expect(ask({ kind: 'mix', age: 'tots' }, new Set()).text).not.toMatch(/^\d/);
});
test('all together goes by the youngest, and is one score', () => {
  expect(youngest([{ age: 'adult' }, {}, { age: 'tots' }])).toBe('tots'); expect(youngest([{}, {}])).toBe('kids');
  expect(shared({ mode: 'quiz_pods', drillId: `x~${quizKey({ kind: 'mix', together: true })}` })).toBe(true); expect(shared({ mode: 'quiz_pods', drillId: `x~${quizKey({ kind: 'mix', age: 'tots' })}` })).toBe(false);
});

beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); });
test.each([2, 3, 4, 6])('with %i pods, every pod glows in the colour it is said to be', async (pods) => {
  const manager = new PodManager(); manager.setVirtualPodCount(pods); const runner = new DrillRunner(manager), quiz: Quiz = { kind: 'mix', age: 'tots' };
  await runner.start({ ...PRESET_DRILLS.find((d) => d.mode === 'quiz_pods')!, soundEnabled: false, quiz, targetHits: 20 }); await vi.advanceTimersByTimeAsync(2700);
  let asked = 0;
  while (runner.getState().phase === 'running' && asked < 40) {
    const q = runner.getState().question!; asked++; expect(q.options.filter((o) => o.right).length).toBe(1);
    for (const o of q.options) { expect(manager.getPods().find((p) => p.id === o.podId)!.activeColorId).toBe(o.colorId); if (q.silent) expect(COLOUR[o.colorId]).toBe(o.text); }
    expect(new Set(q.options.map((o) => o.colorId)).size).toBe(q.options.length);
    manager.simulateTap(q.options.find((o) => o.right)!.podId); await vi.advanceTimersByTimeAsync(1500);
  }
  expect(asked).toBe(20); expect(runner.getState().hitCount).toBe(20); await runner.stop();
});
