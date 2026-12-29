import type { PodColorId } from '../ble/protocol';
import type { AthleteProfile, DrillConfig } from './drills';
import { coloursFor } from './people';
import { COLOUR } from './questions';

/** One colour in a race: a person, or a team. `seats` are places in the list of who is playing. */
export interface Side { name: string; colour: PodColorId; seats: number[] }
/** Tug of war only has two ends, and more than four colours is a muddle, so those are always teams. */
export const inTeams = (d: Pick<DrillConfig, 'mode' | 'teams'>, people: number) => people > 2 && (d.mode === 'tug_of_war' || (d.mode === 'versus_2p' && (!!d.teams || people > 4)));

/** `team` is anyone who has been put in a team by hand. Everyone else is dealt out, one each way. */
export function sidesFor(d: Pick<DrillConfig, 'mode' | 'teams'>, people: AthleteProfile[], team: Record<string, 0 | 1> = {}): Side[] {
  const cols = coloursFor(people);
  if (!inTeams(d, people.length)) return people.map((p, i) => ({ name: p.name, colour: cols[i], seats: [i] }));
  const deal = (pick: typeof team) => [0, 1].map((t) => people.flatMap((p, i) => ((pick[p.id] ?? i % 2) === t ? [i] : [])));
  let two = deal(team); if (two.some((t) => !t.length)) two = deal({});
  return two.map((seats) => ({ name: `${COLOUR[cols[seats[0]]]} team`, colour: cols[seats[0]], seats }));
}
export const podsFor = (d: DrillConfig, people: AthleteProfile[]) => (d.mode === 'versus_2p' ? Math.max(d.minPods, inTeams(d, people.length) ? 2 : people.length) : d.minPods);
