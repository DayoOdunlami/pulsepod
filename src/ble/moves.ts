/** What else can a pod feel? Each try is one move on a dark pod, and we write down every hit it reports. */
export type Move = 'double' | 'hold' | 'lift' | 'stamp';
export const MOVES: { move: Move; ask: string; how: string }[] = [
  { move: 'double', ask: 'Tap twice', how: 'Two quick taps, like knocking on a door.' }, { move: 'hold', ask: 'Press and hold', how: 'Flat hand down, count to three, then lift.' }, { move: 'lift', ask: 'Pick it up', how: 'Lift it off the floor, then put it down gently.' }, { move: 'stamp', ask: 'Stamp beside it', how: 'One stamp on the floor, a hand away from it.' },
  { move: 'double', ask: 'Tap twice', how: 'As quickly as you can.' }, { move: 'hold', ask: 'Press and hold', how: 'Again. Press down without tapping.' }, { move: 'lift', ask: 'Pick it up', how: 'Quicker this time.' }, { move: 'stamp', ask: 'Stamp beside it', how: 'Harder this time.' },
  { move: 'double', ask: 'Tap twice', how: 'Once more, slowly.' },
];
export interface Try { move: Move; at: number[]; hex: string[] }
export function verdict(tries: Try[]) {
  const of = (m: Move) => tries.filter((t) => t.move === m), some = (m: Move) => of(m).filter((t) => t.at.length > 0).length, d = of('double'), two = d.filter((t) => t.at.length === 2);
  const gaps = two.map((t) => Math.round(t.at[1] - t.at[0]));
  return { double: two.length === d.length && d.length > 0 ? 'yes' as const : two.length ? 'sometimes' as const : 'no' as const, gap: gaps.length ? Math.min(...gaps) : null, hold: some('hold'), lift: some('lift'), stamp: some('stamp'), of: (m: Move) => of(m).length };
}
