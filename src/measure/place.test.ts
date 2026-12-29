import { expect, test } from 'vitest';
import { formatMetresHonest, gapText } from './geometry';
import { onLights, tapInPicture, type Shift } from './place';
import type { CameraPeak, ProjectedTarget } from './types';

const W = 1080, H = 2404, HEAD = 362, FOOT = 2068;
// Dayo's photo, 29 December: the middle of each light, and where its number was drawn, in pixels.
const LIGHT = [[494, 747], [528, 1100], [542, 1505], [550, 1834]], DRAWN = [[487, 851], [518, 1096], [533, 1385], [546, 1628]];
const target = (i: number, u: number, v: number): ProjectedTarget => ({ id: `p${i + 1}`, u, v, inFront: true, distM: 1 });
const peak = ([x, y]: number[], chroma = 0.8): CameraPeak => ({ u: x / W, v: y / H, luma: 250, chroma });
// What the phone had worked out, before the old layout squashed it.
const worked = DRAWN.map(([x, y], i) => target(i, x / W, (y - HEAD) / (FOOT - HEAD)));
const all = new Set(worked.map((t) => t.id));

test('measured against the whole picture, his numbers land within half a pod of their lights', () => { worked.forEach((t, i) => expect(Math.abs(t.v * H - LIGHT[i][1])).toBeLessThan(75)); });
test('and then each one sits on the middle of its own light', () => {
  onLights(worked, LIGHT.map((l) => peak(l)), all, new Map(), W / H).forEach((t, i) => { expect(t.u * W).toBeCloseTo(LIGHT[i][0], 3); expect(t.v * H).toBeCloseTo(LIGHT[i][1], 3); });
});
test('a missed light keeps its place, and a dark pod is never pulled to someone else’s light', () => {
  const s = new Map<string, Shift>(); onLights(worked, LIGHT.map((l) => peak(l)), all, s, W / H);
  expect(onLights(worked, [], all, s, W / H)[3].v * H).toBeCloseTo(LIGHT[3][1], 3);
  expect(onLights(worked, [peak(LIGHT[0])], new Set(['p2']), new Map(), W / H)[0]).toEqual(worked[0]);
});
test('white lamps and far lights move nothing, and two pods never share a light', () => {
  expect(onLights(worked, [peak(LIGHT[0], 0.05), peak([900, 300])], all, new Map(), W / H)).toEqual(worked);
  const close = [target(0, 0.5, 0.5), target(1, 0.5, 0.54)], out = onLights(close, [{ u: 0.5, v: 0.512, luma: 250, chroma: 0.9 }], new Set(['p1', 'p2']), new Map(), W / H);
  expect(out[0].v).toBeCloseTo(0.512); expect(out[1]).toEqual(close[1]);
});
test('a tap counts from the corner of the picture, not from under the bar', () => {
  const shell = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 432, height: 962 }) }, el = { closest: () => shell } as unknown as Element;
  expect(tapInPicture({ clientX: 216, clientY: 299, currentTarget: el })).toEqual({ u: 0.5, v: 299 / 962 });
});
test('close pods read in centimetres', () => { expect([0.187, 0.999, 1.42, 12.34].map(gapText)).toEqual(['19 cm', '1.00 m', '1.42 m', '12.3 m']); expect(formatMetresHonest(0.58, 3)).toBe('58 cm'); });
test('close pods with everything shifted: no number lands on its neighbour', () => {
  const at = [0, 1, 2, 3].map((i) => target(i, 0.5, 0.4 + 0.045 * i)), lights = at.map((t) => ({ u: t.u + 0.01, v: t.v - 0.03, luma: 240, chroma: 0.8 }));
  onLights(at, lights, all, new Map(), W / H).forEach((t, i) => expect(t.v).toBeCloseTo(at[i].v - 0.03, 5));
  // And with one of them dark, the rest still hold.
  const s = new Map<string, Shift>(); onLights(at, lights, all, s, W / H); onLights(at, lights.filter((_, i) => i !== 1), all, s, W / H).forEach((t, i) => expect(t.v).toBeCloseTo(at[i].v - 0.03, 5));
});
