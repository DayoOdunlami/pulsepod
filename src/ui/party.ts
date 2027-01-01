import { podManager } from '../ble/PodManager';
import { POD_COLORS, type PodColorId } from '../ble/protocol';

let timers: ReturnType<typeof setTimeout>[] = [];
/** Call before anything else uses the pods, so a late flash can't land in the next game. */
export const stopParty = () => { timers.forEach(clearTimeout); timers = []; };
/** The ones nobody found light up, so they can be collected. Goes dark by itself, or as soon as anything else needs the pods. */
export function showRest(ids: string[]) {
  stopParty(); if (!ids.length) return;
  const all = (on: boolean) => ids.forEach((id) => void (on ? podManager.setColor(id, POD_COLORS.white.rgb, 'white', false) : podManager.turnOff(id)));
  timers.push(setTimeout(() => all(true), 300), setTimeout(() => all(false), 45000));
}
/** Every pod flashes in the winner's colour, so you can see who won from across the room. A tie takes turns. */
export function party(colours: PodColorId[]) {
  stopParty(); if (!colours.length) return;
  for (let i = 0; i < 4; i++) {
    timers.push(setTimeout(() => podManager.getPods().forEach((p) => { const c = colours[i % colours.length]; void podManager.setColor(p.id, POD_COLORS[c].rgb, c, false); }), 200 + i * 600));
    timers.push(setTimeout(() => void podManager.turnOffAll(), 200 + i * 600 + (i === 3 ? 1200 : 380)));
  }
}
