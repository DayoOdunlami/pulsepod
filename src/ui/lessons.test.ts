import { expect, test } from 'vitest';
import { PRESET_DRILLS } from '../domain/drills';
import { lesson } from './lessons';

test.each(PRESET_DRILLS.map((d) => [d.name, d] as const))('%s can be explained, briefly and without pointing at pods that are not there', (_, d) => {
  const l = lesson(d), secs = l.moments.reduce((a, m) => a + (m.ms ?? 1200), 0) / 1000;
  expect(secs).toBeGreaterThan(4); expect(secs).toBeLessThan(11);
  expect(l.moments[0].cap).toBeTruthy();
  for (const m of l.moments) {
    for (const p of [...Object.keys(m.lit ?? {}).map(Number), ...(m.hit ?? []), ...(m.hands ?? []).filter((h) => typeof h === 'number')]) expect(l.pods[p as number]).toBeTruthy();
    if (m.cap) expect(m.cap.length).toBeLessThan(44);
    for (const h of m.hit ?? []) { expect(m.lit?.[h]).toBeTruthy(); expect(m.hands).toContain(h); }
  }
});
test('your own route is the one shown', () => {
  const d = { ...PRESET_DRILLS.find((x) => x.mode === 'route')!, route: [3, 1, 5] };
  expect(lesson(d).moments.flatMap((m) => m.hit ?? [])).toEqual([2, 0, 4]);
});
