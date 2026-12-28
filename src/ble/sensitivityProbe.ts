import type { ParsedTapPacket } from './protocol';

/**
 * Do the pods say how hard they were hit? Each hit carries three bytes nobody has worked out.
 * Soft and hard hits are mixed up on purpose. All the soft ones first would let a simple counter, a warming sensor
 * or chance pass for force. Mixed, six against six, chance alone would fool this about once in thirty checks.
 */
export type Force = 'soft' | 'hard';
export const ASK: Force[] = ['soft', 'hard', 'hard', 'soft', 'hard', 'soft', 'soft', 'hard', 'soft', 'hard', 'hard', 'soft'];
export interface ProbeHit { force: Force; packet: ParsedTapPacket }
export interface Channel { name: string; soft: number[]; hard: number[]; tells: boolean; changes: boolean }
export interface ProbeResult { force: 'yes' | 'unclear' | 'no'; channels: Channel[]; best: Channel | null }

const signed = (v: number) => (v > 127 ? v - 256 : v);
const READ: [string, number, (b: number[]) => number][] = [
  ['byte 5', 1, (b) => b[0]], ['byte 6', 2, (b) => b[1]], ['byte 7', 3, (b) => b[2]],
  // Three small numbers that go below zero look like a movement sensor's three directions, so try their size as well.
  ['size of 5', 1, (b) => Math.abs(signed(b[0]))], ['size of 6', 2, (b) => Math.abs(signed(b[1]))], ['size of 7', 3, (b) => Math.abs(signed(b[2]))],
  ['all three together', 3, (b) => Math.round(Math.hypot(...b.slice(0, 3).map(signed)))],
];
export function judge(hits: ProbeHit[]): ProbeResult {
  const channels = READ.filter(([, need]) => hits.length > 0 && hits.every((h) => h.packet.trailingBytes.length >= need)).map(([name, , get]): Channel => {
    const of = (f: Force) => hits.filter((h) => h.force === f).map((h) => get(h.packet.trailingBytes)), soft = of('soft'), hard = of('hard');
    let above = 0; for (const s of soft) for (const h of hard) above += h > s ? 1 : h === s ? 0.5 : 0;
    const pairs = soft.length * hard.length, wrong = Math.min(above, pairs - above);
    return { name, soft, hard, tells: soft.length >= 6 && hard.length >= 6 && wrong <= 1, changes: new Set([...soft, ...hard]).size > 1 };
  });
  const best = channels.find((c) => c.tells) ?? null;
  return { force: best ? 'yes' : channels.some((c) => c.changes) ? 'unclear' : 'no', channels, best };
}
