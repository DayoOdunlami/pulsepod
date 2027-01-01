import type { DrillConfig } from '../domain/drills';

// How each game plays, as a handful of moments. The poster acts them out with pretend pods.
export interface Moment {
  /** What is happening, short enough to say aloud. Left out when the picture says it. */
  cap?: string;
  /** Lit pods and their colours. Anything not here is off. */
  lit?: Record<number, string>;
  /** Where each player's hand is: a pod number, or a place on the 300 by 300 floor. */
  hands?: (number | [number, number])[];
  /** Pods being hit right now. */
  hit?: number[];
  /** Big word over the floor. */
  word?: string;
  ms?: number;
}
export interface Lesson { pods: [number, number][]; moments: Moment[]; hidden?: boolean }

const AMB = '#ffb21a', G = '#5dffb0', C = '#4fe3ff', A = '#ffb21a', R = '#ff4b3a', W = '#ffffff';

const four: [number, number][] = [[50, 210], [115, 80], [200, 200], [255, 70]];
const from: [number, number] = [150, 285];

export function lesson(d: DrillConfig): Lesson {
  if (d.work) return { pods: four, moments: [
    { cap: 'Chase the lights while you are fresh.', lit: { 1: G }, hands: [from] }, { lit: { 1: G }, hands: [1], hit: [1], ms: 600 }, { lit: { 2: G }, hands: [2], hit: [2], ms: 700 },
    { cap: 'Then work hard. Row, burpees, sled.', hands: [from], word: `${d.restSec}s`, ms: 1900 },
    { cap: 'Now chase them tired.', lit: { 0: G }, hands: [from], ms: 1300 }, { lit: { 0: G }, hands: [0], hit: [0], ms: 900 }, { cap: 'See what tired costs you.', hands: [0], ms: 1500 }] };
  switch (d.mode) {
    case 'speed_reflex': return { pods: four, moments: [
      { cap: 'One lights up.', lit: { 1: G }, hands: [from], ms: 1300 }, { cap: 'Hit it.', lit: { 1: G }, hands: [1], hit: [1], ms: 900 },
      { cap: 'Find the next one.', lit: { 2: G }, hands: [1], ms: 900 }, { lit: { 2: G }, hands: [2], hit: [2], ms: 700 }, { lit: { 0: G }, hands: [2], ms: 500 }, { lit: { 0: G }, hands: [0], hit: [0], ms: 700 }, { cap: 'Keep going until time runs out.', lit: { 3: G }, hands: [0], ms: 700 }, { lit: { 3: G }, hands: [3], hit: [3], ms: 1100 }] };
    case 'route': {
      const pods: [number, number][] = [[45, 225], [45, 75], [150, 75], [150, 225], [255, 225], [255, 75]], own = (d.route ?? []).filter((n) => n <= 6), order = (own.length > 1 ? own : [1, 2, 3, 4, 5, 6]).slice(0, 7).map((n) => n - 1);
      return { pods, moments: [{ cap: 'The lights always come in your order.', hands: [from], ms: 1500 }, ...order.map((p, i): Moment => ({ ...(i === 2 ? { cap: 'So learn it, and race it.' } : {}), lit: { [p]: G }, hands: [p], hit: [p], ms: 650 })), { cap: 'Beat your best time.', ms: 1300, hands: [order.at(-1)!] }] };
    }
    case 'wavelight_bleep':
    case 'bleep': { const one = d.use === 1, B = '#6f8bff', A: [number, number] = [40, 150], mid: [number, number][] = one ? [] : [[113, 150], [187, 150], [260, 150]], all = (...c: string[]) => Object.fromEntries((one ? c.slice(0, 1) : c).flatMap((x, i) => (x ? [[i, x]] : []))), by = (x: number): [number, number][] => [[x, 112]]; return { pods: [A, ...mid], moments: [
      { cap: one ? 'Green, and a beep, means go.' : 'All green, and a beep, means go.', word: 'Beep', lit: all(G, G, G, G), hands: by(45), ms: 1400 },
      { ...(one ? { cap: 'Run to the far end.' } : { cap: 'They turn blue as you should pass.' }), lit: all(G, B, G, G), hands: by(113), ms: 700 }, { lit: all(G, B, B, G), hands: by(187), ms: 700 }, { cap: 'Turn there. No need to tap.', lit: all(G, B, B, B), hands: by(262), ms: 1300 },
      { ...(one ? { cap: 'Then run home.' } : { cap: 'Coming home, they go dark.' }), lit: all(G, B, B), hands: by(187), ms: 700 }, { lit: all(G, B), hands: by(113), ms: 700 },
      { cap: 'Tap your own pod when you get home.', lit: { 0: G }, hands: [0], hit: [0], ms: 1300 }, { cap: 'Early? Rest until the beep.', hands: [0], ms: 1300 },
      { cap: 'Amber is late. Late twice running ends it.', lit: { 0: AMB }, hands: [[150, 112]], word: 'Late', ms: 1900 }] }; }
    case 'home_base': return { pods: [[150, 150], [50, 60], [250, 60], [255, 235], [45, 235]], moments: [
      { cap: 'Start in the middle.', lit: { 0: C }, hands: [from] }, { lit: { 0: C }, hands: [0], hit: [0], ms: 700 }, { cap: 'Out to a light.', lit: { 2: A }, hands: [0], ms: 700 }, { lit: { 2: A }, hands: [2], hit: [2], ms: 700 },
      { cap: 'Back to the middle, every time.', lit: { 0: C }, hands: [2], ms: 700 }, { lit: { 0: C }, hands: [0], hit: [0], ms: 700 }, { lit: { 4: A }, hands: [0], ms: 500 }, { lit: { 4: A }, hands: [4], hit: [4], ms: 700 }, { lit: { 0: C }, hands: [0], hit: [0], ms: 1000 }] };
    case 'go_no_go': return { pods: four, moments: [
      { cap: 'Green means go.', lit: { 1: G }, hands: [from] }, { lit: { 1: G }, hands: [1], hit: [1], ms: 900 }, { cap: 'Red means freeze.', lit: { 2: R }, hands: [1], word: 'Freeze', ms: 1900 },
      { cap: 'Wait for the next green.', hands: [1], ms: 700 }, { lit: { 3: G }, hands: [1], ms: 500 }, { lit: { 3: G }, hands: [3], hit: [3], ms: 1100 }] };
    case 'color_hunt': return { pods: [[60, 75], [150, 55], [240, 90], [65, 215], [235, 215]], moments: [
      { cap: 'They all light. Listen for a colour.', lit: { 0: C, 1: A, 2: R, 3: G, 4: '#c08bff' }, hands: [from], ms: 1600 }, { cap: 'It says green.', word: 'Green', lit: { 0: C, 1: A, 2: R, 3: G, 4: '#c08bff' }, hands: [from], ms: 1300 },
      { cap: 'Hit only that one.', lit: { 0: C, 1: A, 2: R, 3: G, 4: '#c08bff' }, hands: [3], hit: [3], ms: 1000 }, { cap: 'Then they all change.', lit: { 0: R, 1: G, 2: '#c08bff', 3: A, 4: C }, hands: [3], ms: 1500 }] };
    case 'survival': return { pods: four, moments: [
      { cap: 'Hit it before it goes out.', lit: { 1: G }, hands: [from], ms: 1500 }, { lit: { 1: G }, hands: [1], hit: [1], ms: 800 }, { cap: 'Every hit gives you less time.', lit: { 2: G }, hands: [1], ms: 900 }, { lit: { 2: G }, hands: [2], hit: [2], ms: 600 },
      { lit: { 0: G }, hands: [2], ms: 400 }, { lit: { 0: G }, hands: [0], hit: [0], ms: 450 }, { lit: { 3: G }, hands: [0], ms: 350 }, { cap: 'Too slow. Three misses and you are out.', hands: [[180, 120]], word: 'Miss', ms: 1900 }] };
    case 'all_out': { const on = (n: number[]) => Object.fromEntries(n.map((i) => [i, G])); return { pods: [[50, 75], [150, 60], [250, 75], [50, 215], [150, 230], [250, 215]], moments: [
      { cap: 'They all light at once.', lit: on([0, 1, 2, 3, 4, 5]), hands: [[150, 150]], ms: 1500 }, ...[3, 0, 1, 2, 5, 4].map((p, i, a): Moment => ({ ...(i === 0 ? { cap: 'Put every one out.' } : {}), lit: on(a.slice(i)), hands: [p], hit: [p], ms: 480 })), { cap: 'Fastest time wins.', hands: [4], word: 'Clear', ms: 1500 }] }; }
    case 'hot_cold_radar': return { hidden: true, pods: [[240, 70]], moments: [
      { cap: 'Someone hides the pods.', hands: [[40, 260]], ms: 1700 }, { cap: 'Walk about with the phone.', word: 'Cold', hands: [[80, 170]], ms: 1500 }, { cap: 'It tells you when you are close.', word: 'Warm', hands: [[160, 170]], ms: 1500 }, { cap: 'Stuck? A hint makes it flash, for a point.', word: 'Hot', lit: { 0: W }, hands: [[200, 110]], ms: 1500 }, { cap: 'Hit it when you find it.', lit: { 0: G }, hands: [0], hit: [0], ms: 1700 }] };
    case 'quiz_buzzer': return { pods: [[60, 175], [150, 175], [240, 175]], moments: [
      { cap: 'Everyone gets a pod.', lit: { 0: C, 1: A, 2: G }, hands: [[60, 265], [150, 265], [240, 265]], ms: 1500 }, { cap: 'You ask a question out loud.', word: '7 x 8?', lit: { 0: C, 1: A, 2: G }, hands: [[60, 265], [150, 265], [240, 265]], ms: 1700 },
      { cap: 'First to hit answers.', lit: { 1: A }, hands: [[60, 215], 1, [240, 225]], hit: [1], ms: 1500 }, { cap: 'Press Right or Wrong, and ask again.', lit: { 1: A }, hands: [[60, 265], [150, 265], [240, 265]], word: '56!', ms: 1900 }] };
    case 'quiz_pods': { const P = { 0: '#6f8bff', 1: G, 2: A, 3: '#ff7fd0' }; return { pods: four, moments: [
      { cap: 'It asks a question.', word: '7 x 8?', lit: P, hands: [from], ms: 1500 }, { cap: 'Each colour is an answer.', word: '7 x 8?', lit: P, hands: [from], ms: 1400 },
      { cap: 'Run to the right one.', word: 'Green 56', lit: P, hands: [1], hit: [1], ms: 1300 }, { cap: 'Only right first time counts.', lit: { 1: G }, hands: [1], ms: 1500 }, { cap: 'The answers move every time.', word: '6 x 5?', lit: P, hands: [1], ms: 1500 }] }; }
    case 'hot_potato': return { pods: [[60, 100], [240, 100], [60, 215], [240, 215]], moments: [
      { cap: 'Share out the pods.', hands: [[25, 160], [275, 160]], ms: 1400 }, { cap: 'If yours lights, hit it to pass it on.', lit: { 0: A }, hands: [[25, 160], [275, 160]], ms: 1200 }, { lit: { 0: A }, hands: [0, [275, 160]], hit: [0], ms: 600 }, { lit: { 3: A }, hands: [[25, 160], 3], hit: [3], ms: 700 }, { cap: 'It ticks faster and faster.', lit: { 2: R }, hands: [2, [275, 160]], hit: [2], ms: 600 }, { lit: { 1: R }, hands: [[25, 160], [275, 160]], ms: 500 },
      { cap: 'Do not be holding it when it blows.', lit: { 0: R, 1: R, 2: R, 3: R }, hands: [[25, 160], [275, 160]], word: 'Boom!', ms: 2000 }] };
    case 'tug_of_war': { const line = (n: number) => Object.fromEntries([0, 1, 2, 3, 4, 5].map((i) => [i, i < n ? C : A])); return { pods: [30, 78, 126, 174, 222, 270].map((x) => [x, 150]), moments: [
      { cap: 'Half the line is yours.', lit: line(3), hands: [[60, 230], [240, 230]], ms: 1500 }, { cap: 'Hit your end light to take one of theirs.', lit: line(3), hands: [2, [240, 230]], hit: [2], ms: 900 }, { lit: line(4), hands: [[126, 215], [222, 215]], ms: 700 }, { lit: line(4), hands: [[126, 215], 4], hit: [4], ms: 600 }, { lit: line(3), hands: [2, [240, 230]], hit: [2], ms: 500 }, { lit: line(4), hands: [3, [240, 230]], hit: [3], ms: 500 }, { lit: line(5), hands: [4, [250, 230]], hit: [4], ms: 500 },
      { cap: 'Take the whole line to win.', lit: line(6), hands: [[150, 225], [250, 235]], word: 'Won', ms: 1700 }] }; }
    case 'versus_2p': return { pods: [[50, 75], [150, 60], [250, 75], [50, 215], [150, 230], [250, 215]], moments: [
      { cap: 'You chase blue. They chase amber.', lit: { 0: C, 5: A }, hands: [[110, 150], [190, 150]], ms: 1600 }, { lit: { 0: C, 5: A }, hands: [0, 5], hit: [0, 5], ms: 700 }, { cap: 'Both at once, on the same floor.', lit: { 2: C, 3: A }, hands: [0, 5], ms: 600 }, { lit: { 2: C, 3: A }, hands: [2, 3], hit: [2, 3], ms: 800 }, { lit: { 4: C, 1: A }, hands: [4, 1], hit: [4, 1], ms: 800 }, { cap: 'Most hits wins.', lit: { 0: C }, hands: [0, [190, 100]], hit: [0], ms: 1400 }] };
    case 'memory_sequence': return { pods: four, moments: [
      { cap: 'Watch the lights.', hands: [from], ms: 900 }, { lit: { 1: W }, hands: [from], ms: 550 }, { hands: [from], ms: 200 }, { lit: { 3: W }, hands: [from], ms: 550 }, { hands: [from], ms: 300 }, { cap: 'Play them back.', hands: [from], ms: 600 }, { lit: { 1: G }, hands: [1], hit: [1], ms: 650 }, { lit: { 3: G }, hands: [3], hit: [3], ms: 650 },
      { cap: 'It adds one more each time.', hands: [from], ms: 800 }, ...[1, 3, 0].flatMap((p): Moment[] => [{ lit: { [p]: W }, hands: [from], ms: 480 }, { hands: [from], ms: 160 }]), { hands: [from], ms: 700 }] };
  }
}
