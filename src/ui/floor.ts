import { settings } from './settings';

// Where pods sit, as shares of the floor. Until someone maps the room, spread them left to right.
export function spot(i: number, n: number): [number, number] {
  if (n === 1) return [0.5, 0.5];
  const t = i / (n - 1), up = Math.sin(Math.PI * t);
  if (n < 5) return [0.15 + 0.7 * t, 0.62 - 0.34 * up];
  return [0.13 + 0.74 * t, i % 2 ? 0.36 - 0.2 * up : 0.56 + 0.26 * up];
}
export const place = (p: { id: string }, i: number, n: number): [number, number] => settings.spots[p.id] ?? spot(i, n);
