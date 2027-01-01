import type { DrillConfig } from '../domain/drills';
import { runsPerBeep } from '../domain/bleep';
import { hiding } from '../domain/hunt';
import { laneOf, measuredLane, usingOf } from './room';
import { settings } from './settings';
import { isKnockout } from '../domain/sides';
import { AGES } from '../domain/questions';

/** One thing you can change about a game. The page and the More sheet both draw these, in this order. See docs/BLUEPRINT.md. */
export interface Dial { key: string; label: string; now: unknown; options: [unknown, string][]; set: (v: never) => Partial<DrillConfig>; note?: string }
const secs = (...n: number[]): [number, string][] => n.map((x) => [x, x < 120 ? `${x}s` : `${x / 60} min`]);
const nums = (...n: number[]): [number, string][] => n.map((x) => [x, String(x)]);

export function dials(d: DrillConfig, people: number, pods: number): Dial[] {
  const m = d.mode, out: Dial[] = [], add = <T,>(key: string, label: string, now: T, options: [T, string][], set: (v: T) => Partial<DrillConfig>, note?: string) => { out.push({ key, label, now, options, set: set as Dial['set'], note }); };
  const quiz = d.quiz ?? { kind: 'mix' as const };
  if (m === 'bleep') {
    const now = laneOf(d), using = usingOf(d, pods), found = using === 1 ? null : measuredLane(), runs = runsPerBeep(now || 20, !d.both), all = [...new Set([...(found ? [found] : []), 4, 5, 6, 8, 10, 12, 15, 20, now].filter(Boolean))].sort((a, b) => a - b);
    add('room', 'Your room', now, [[0, 'Just run'], ...all.map((n): [number, string] => [n, `${n} m${n === found ? ', measured' : ''}`])], (room) => ({ room }),
      !now ? 'No measuring. Do a few easy runs, and the beeps start at your pace, then speed up every minute.' : now === 20 ? 'The full test, just as it is meant to be: one run for each beep.' : now === 15 ? 'One run for each beep, at the same speeds as the full test. The level is an estimate.' : `${runs === 1 ? 'One run' : runs === 2 ? 'There and back' : `${runs} runs`} for each beep, at the same speeds as the full test. The level is an estimate.`);
    if (pods !== 1) add('use', 'Pods out', using, nums(...Array.from({ length: pods || settings.have || 4 }, (_, i) => i + 1)), (use) => ({ use }),
      `${using === 1 ? 'One pod at your start. Mark the turn yourself, with a cone, a line or a wall.' : using === 2 ? 'One at your start, and one where you turn.' : `One at your start, one where you turn, and ${using - 2 === 1 ? 'one halfway' : `${using - 2} evenly spaced`} between to pace you.`} Only your start needs a tap.${using > 1 ? ' All green means go. They turn blue as you should be passing, then go dark on the way home.' : ''}`);
  }
  if (m === 'versus_2p') {
    if (people > 2 && people < 5) add('teams', 'Play as', !!d.teams, [[false, 'Solo'], [true, 'Teams']], (teams) => ({ teams }), d.teams ? 'Tap a player to move them across.' : 'Everyone chases their own colour.');
    add<'most' | 'first'>('win', 'Win by', d.win ?? 'most', [['most', 'Most hits'], ['first', 'First hit']], (win) => (win === 'first' ? { win, endCondition: 'hits', targetHits: 10 } : { win, endCondition: 'time' }), d.win === 'first' ? 'All the colours light together. First to hit theirs gets the point, and the rest go dark.' : 'Your colour is always lit somewhere. Hit it, and find the next.');
    if (d.win === 'first') add('to', 'Play to', d.targetHits, nums(5, 10, 20), (targetHits) => ({ targetHits }));
  }
  if (m === 'memory_sequence') {
    const ko = isKnockout(d, people);
    if (people > 1) add('next', 'Next player', ko ? d.patterns ?? 3 : 0, [[1, 'After 1'], [2, 'After 2'], [3, 'After 3'], [0, 'On a mistake']], (v) => (v ? { knockout: true, patterns: v } : { knockout: false }), ko ? `Copy ${(d.patterns ?? 3) === 1 ? 'it once' : `it ${d.patterns ?? 3} times`} and it passes on. The pattern never stops growing. Last one in wins.` : 'Each person starts from one and plays until they miss. The longest pattern wins.');
    if (ko) add('miss', 'Out after', d.misses ?? 1, [[1, '1 miss'], [2, '2 misses'], [3, '3 misses']], (misses) => ({ misses }), 'Give small children a longer game with two or three.');
  }
  if (m === 'quiz_pods') {
    add<typeof quiz.kind>('ask', 'Ask about', quiz.kind, [['mix', 'A mix'], ['know', 'General knowledge'], ['times', 'Times tables'], ['sums', 'Adding'], ['spelling', 'Spelling'], ['own', 'Our own']], (kind) => ({ quiz: { ...quiz, kind } }), quiz.kind === 'own' ? 'Type your questions under More.' : quiz.kind === 'mix' ? 'Colours and animals for little ones, up to general knowledge for grown ups, with a bit of maths.' : ['times', 'sums', 'spelling'].includes(quiz.kind) ? 'Choose which ones under More.' : undefined);
    add('how', 'You play', !!quiz.together, [[false, 'In turns'], [true, 'All together']], (together) => ({ quiz: { ...quiz, together } }), quiz.together ? 'One go for the whole team, and one score.' : 'Everyone gets a go of their own, and the most right wins.');
    if (quiz.kind === 'mix' || quiz.kind === 'know') add('age', 'Level', quiz.age ?? '', [['', quiz.together ? 'Youngest' : 'Own age'], ...AGES], (age) => ({ quiz: { ...quiz, age: (age || undefined) as typeof quiz.age } }), 'Tap a player to set their age.');
    add('count', 'Questions', d.targetHits, nums(5, 10, 20), (targetHits) => ({ targetHits }));
  }
  if (m === 'hot_potato') add<NonNullable<DrillConfig['potato']>>('lights', 'Lights', d.potato ?? 'heat', [['heat', 'Heats up'], ['own', 'Your own colours'], ['blind', 'No warning']], (potato) => ({ potato }), d.potato === 'own' ? 'Each pod lights in the colour of whoever looks after it. Listen for the ticking to speed up.' : d.potato === 'blind' ? 'One colour and a steady tick. The first you know is the flash.' : 'Blue, then amber, then red as it gets close to blowing.');
  if (m === 'hot_cold_radar') {
    const n = hiding(d, pods || settings.have);
    if (pods !== 1) add('use', 'Hide', n, nums(...Array.from({ length: pods || settings.have || 4 }, (_, i) => i + 1)), (use) => ({ use }), 'How many pods to hide. The ones to hide light up when you press Go.');
    add('find', 'Find', !!d.oneByOne, [[false, 'Any'], [true, 'One by one']], (oneByOne) => ({ oneByOne }), d.oneByOne ? 'The phone picks one and leads you to it. No other pod counts until you find it.' : 'The phone leads you to the nearest one. Any pod you find counts.');
    add('limit', 'Time', d.limit ?? 0, [[0, 'No limit'], ...secs(60, 120, 180, 300)], (limit) => ({ limit }), d.limit ? 'Find as many as you can. Most points wins.' : 'Take as long as you like. Fewest hints, then fastest.');
    if (people > 1) add('how', 'You play', !!d.turns, [[false, 'All together'], [true, 'In turns']], (turns) => ({ turns }), d.turns ? 'One go each, and the most points wins. Hide them again between goes.' : 'One phone, one team, one score.');
    add('lights', 'Hidden pods', !!d.glow, [[false, 'Stay dark'], [true, 'Light up']], (glow) => ({ glow }), d.glow ? 'The pod you are near glows: dim blue when you are far, bright red when you are close. There are no hints, as you can see it.' : 'Stuck? Press Hint and it flashes. A pod is worth three points, and each hint takes one off, down to one.');
  }
  if (m === 'go_no_go') add('reds', 'Reds', d.distractorChance, [[0.2, 'Few'], [0.35, 'Some'], [0.55, 'Lots']], (distractorChance) => ({ distractorChance }));
  if (m === 'survival') add('pace', 'Starting pace', d.lightTimeoutMs, [[3000, 'Gentle'], [1900, 'Quick'], [1300, 'Brutal']], (lightTimeoutMs) => ({ lightTimeoutMs }));
  if (d.work) { add('work', 'Work for', d.restSec, secs(30, 60, 90, 120), (restSec) => ({ restSec }), 'Do whatever work you like between rounds: row, burpees, sled. The first round is you fresh.'); add('lit', 'Lights for', d.durationSec, secs(15, 20, 30), (durationSec) => ({ durationSec })); }
  if (['speed_reflex', 'go_no_go', 'home_base'].includes(m) && !d.work || (m === 'versus_2p' && d.win !== 'first')) add('time', 'Time', d.endCondition === 'time' ? d.durationSec : 0, secs(...[...new Set([15, 30, 45, 60, 120, ...(d.endCondition === 'time' ? [d.durationSec] : [])])].sort((a, b) => a - b)), (durationSec) => ({ durationSec, endCondition: 'time' }));
  if (m === 'color_hunt') add('count', 'How many', d.targetHits, nums(8, 15, 25), (targetHits) => ({ targetHits }));
  if (m === 'route') { const one = d.route?.length || pods || 6, now = Math.max(1, Math.round(d.targetHits / one)); add('laps', 'Laps', now, nums(...[...new Set([1, 3, 5, 10, now])].sort((a, b) => a - b)), (n) => ({ targetHits: n * one }), 'Make your own order under More.'); }
  if (d.work) add('rounds', 'Rounds', d.rounds, nums(3, 5, 8), (rounds) => ({ rounds }));
  else if (['speed_reflex', 'home_base', 'go_no_go', 'all_out', 'hot_potato', 'route'].includes(m)) add('rounds', 'Rounds', d.rounds, nums(1, 2, 3, 5), (rounds) => ({ rounds }));
  if (m === 'speed_reflex' && !d.work) add('atonce', 'Lit at once', d.simultaneousLights, nums(1, 2, 3), (simultaneousLights) => ({ simultaneousLights }));
  if (d.rounds > 1 && !d.work && m !== 'hot_potato') add('rest', 'Rest between', d.restSec, secs(8, 15, 30, 60), (restSec) => ({ restSec }));
  if (m === 'speed_reflex') add('out', 'Light goes out', d.transition === 'hit' ? 0 : d.lightTimeoutMs, [[0, 'When hit'], [1500, 'After 1.5s'], [3000, 'After 3s']], (v) => (v ? { transition: 'hit_or_timeout', lightTimeoutMs: v } : { transition: 'hit' }));
  if (['speed_reflex', 'route', 'go_no_go'].includes(m)) add('gap', 'Pause between', d.delayMaxMs, [[0, 'None'], [420, 'Short'], ...([0, 420, 2000].includes(d.delayMaxMs) ? [] : [[d.delayMaxMs, 'Usual'] as [number, string]]), [2000, 'Surprise me']], (v) => ({ delayMinMs: v ? 120 : 0, delayMaxMs: v }));
  return out;
}
export const shows = (x: Dial) => x.options.find(([v]) => v === x.now)?.[1] ?? 'Your own';
