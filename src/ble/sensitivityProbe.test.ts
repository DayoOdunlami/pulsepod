import { expect, test } from 'vitest';
import { parseTapPacket } from './protocol';
import { ASK, judge, type Force } from './sensitivityProbe';

const run = (b: (f: Force, i: number) => [number, number, number]) => judge(ASK.map((force, i) => ({ force, packet: parseTapPacket(new Uint8Array([0x21, 9, 1, 0, 0, ...b(force, i)])) })));
test('finds force when a byte follows how hard the hit was', () => { const r = run((f, i) => [0, f === 'hard' ? 120 + i : 20 + i, 0]); expect(r.force).toBe('yes'); expect(r.best!.name).toBe('byte 6'); });
test('still finds it with one odd hit', () => expect(run((f, i) => [i === 0 ? 101 : f === 'hard' ? 100 + i : 20 + i, 0, 0]).force).toBe('yes'));
test('a counter is not force', () => expect(run((_, i) => [i, 0, 0]).force).toBe('unclear'));
test('bytes that never change mean no', () => expect(run(() => [3, 0, 7]).force).toBe('no'));
test('chance hardly ever fools it', () => { let s = 5; const r = () => (s = (s * 16807) % 2147483647) % 256; let n = 0; for (let k = 0; k < 2000; k++) if (run(() => [r(), r(), r()]).force === 'yes') n++; expect(n / 2000).toBeLessThan(0.04); });
test('finds force shared across three directions', () => { let k = 0; expect(run((f) => { const s = f === 'hard' ? 90 : 20, a = k++; return [(s * Math.cos(a)) & 255, (s * Math.sin(a)) & 255, 3]; }).channels.find((c) => c.name === 'all three together')!.tells).toBe(true); });
