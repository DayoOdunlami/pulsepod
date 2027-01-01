import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { podManager } from '../ble/PodManager';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import { PodProximityTracker, type HeatReading } from '../ble/rssiKalman';
import type { PodState } from '../ble/types';
import type { AthleteProfile, DrillConfig } from '../domain/drills';
import type { DrillRunner, LiveSessionState } from '../engine/DrillRunner';
import { audioCues } from '../engine/audio';
import { COLOUR } from '../domain/questions';
import { hiding, Nearest, WORTH, worth } from '../domain/hunt';
import { coloursFor } from '../domain/people';
import { guards } from '../domain/story';
import { coverOf } from './covers';
import { Floor } from './Floor';
import { SoundButton } from './Quick';
import { showRest, stopParty } from './party';
import { say, settings } from './settings';

const POD_VAR: Record<PodColorId, string> = { cyan: 'var(--pod-cyan)', green: 'var(--pod-green)', red: 'var(--pod-red)', amber: 'var(--pod-amber)', blue: 'var(--pod-blue)', yellow: 'var(--pod-yellow)', magenta: 'var(--pod-magenta)', violet: 'var(--pod-violet)', white: 'var(--pod-white)' };
export const SAYS = COLOUR;
const dark = (c: PodColorId) => c === 'amber' || c === 'white' || c === 'yellow';

export const whose = (here: AthleteProfile[], slots: number[]) => guards(here.map((p) => p.name), slots).filter(([, s]) => s.length).map(([n, s]) => `${n} has ${s.length > 2 ? `${s.slice(0, -1).join(', ')} and ${s.at(-1)}` : s.join(' and ')}`).join('. ');

/** Laying the pods out for a bleep test: start, then outwards, then home again. */
const layOut = (l: LiveSessionState, name: string): { big: string; under: string; say: string } | null => {
  const b = l.bleep; if (!b || l.phase !== 'armed') return null;
  if (b.step === 'first') return { big: 'Your start', under: 'Tap the pod where you start', say: `${name}, tap your start pod` };
  if (b.step === 'next') return b.left > 1 ? { big: 'Next pod', under: 'Tap the next one along', say: 'Now the next one along' } : { big: 'Far end', under: 'Tap the pod where you turn round', say: 'Now the pod where you turn' };
  const [home, ...out] = b.order, far = out.pop();
  return { big: 'Go home', under: home ? `Tap pod ${home} when you are ready. ${out.length ? `Then ${out.join(', ')}, and turn at ${far}` : `Turn at ${far}`}` : 'Tap your start pod when you are ready', say: `${name}, tap your start pod when you are ready` };
};

// The caller. Speaks only at moments worth hearing, so nobody has to look at the phone.
export function useCaller(live: LiveSessionState, names: string[]) {
  const was = useRef<LiveSessionState>({ ...live, phase: 'idle' }), told = useRef('');
  useEffect(() => {
    const a = was.current, d = live.drill; was.current = live;
    if (!d) { told.current = ''; return; }
    const once = (k: string, t: string) => { if (told.current !== k) { told.current = k; say(t); } };
    if (live.phase === 'armed' && a.phase !== 'armed') say(layOut(live, names[0])?.say ?? `${names[0]}, hit any light to start`);
    const t = live.bleep, u = a.bleep;
    if (t && u && live.phase === 'armed' && a.phase === 'armed' && (t.step !== u.step || (t.step === 'next' && t.left !== u.left))) say(layOut(live, names[0])!.say);
    if (t && u && live.phase === 'running') {
      if (t.step === 'learn' && u.step !== 'learn') say('Run easy. I am learning your pace');
      else if (live.cuePrompt === 'BEEPS NEXT' && a.cuePrompt !== 'BEEPS NEXT') say('Got it. Now beat the beep');
      else if (t.late > u.late) say('Late. Catch up');
      else if (t.step === 'go' && t.level > u.level) setTimeout(() => say(`Level ${t.level}`), 1000);
    }
    if (live.phase === 'countdown' && (a.phase !== 'countdown' || a.countdownValue !== live.countdownValue)) say(String(live.countdownValue));
    if (live.phase === 'running' && a.phase !== 'running' && d.mode !== 'color_hunt' && d.mode !== 'quiz_pods' && (d.mode !== 'bleep' || d.room)) say(d.mode === 'quiz_buzzer' ? 'Buzzers ready' : 'Go');
    if (live.phase === 'resting' && a.phase !== 'resting') say(`${d.work ? 'Work hard' : 'Rest'}. ${live.restRemainingSec} seconds`);
    if (live.phase === 'resting' && d.work && live.restRemainingSec === 10 && d.restSec > 15) once(`near${live.currentRound}`, 'Ten seconds. Get to your pods');
    if (live.phase !== 'running') return;
    if (live.remainingMs != null && live.remainingMs < 10000 && d.durationSec > 15) once(`ten${live.currentRound}`, 'Ten seconds');
    const q = live.question, b = a.question;
    if (q && (q.n !== b?.n || q.say !== b.say)) say(`${q.say}? ${q.silent ? '' : q.options.map((o) => `${SAYS[o.colorId]}, ${o.text}`).join('. ')}`);
    else if (q && !q.done && q.options.filter((o) => o.out).length > (b?.options.filter((o) => o.out).length ?? 0)) say('No. Try another');
    else if (q?.done && !b?.done) say('Yes');
    if (d.win === 'first' && d.mode === 'versus_2p' && live.hits.length > a.hits.length) { const p = live.hits.at(-1)!.player; if (p) say(live.sides[p - 1].name); }
    if (d.mode === 'survival' && live.survivalLives < a.survivalLives) say(live.survivalLives === 1 ? 'Last life' : `${live.survivalLives} left`);
    const now = live.relay, then = a.relay;
    if (now && then && now.players !== then.players) {
      const gone = now.players.find((p, i) => p.out && !then.players[i].out), missed = now.players.some((p, i) => p.misses > then.players[i].misses);
      const next = now.handover ? `${now.players[now.turn].name}, hit a light when you are ready` : '';
      if (gone || missed || next) say(`${gone ? `${gone.name} is out. ` : missed ? 'Missed. ' : ''}${next}`);
    } else if (d.mode === 'memory_sequence' && a.watchingSequence && !live.watchingSequence) say('Your turn');
    if (live.buzzerWinner && !a.buzzerWinner) say(names[live.buzzerWinner.podSlot - 1] ?? POD_COLORS[live.buzzerWinner.colorId].name);
    if (live.cuePrompt.startsWith('BOOM') && !a.cuePrompt.startsWith('BOOM')) say(live.boom ? `Boom! ${live.boom.name ? `${live.boom.name}, ` : ''}pod ${live.boom.slot}` : 'Boom!');
  }, [live, names]);
}

export function Play({ live, runner, pods, virtual, here }: { live: LiveSessionState; runner: DrillRunner; pods: PodState[]; virtual: boolean; here: AthleteProfile[] }) {
  const d = live.drill!, c = coverOf(d), m = d.mode;
  const name = (i: number, col: PodColorId) => here[i]?.name ?? POD_COLORS[col].name;
  useCaller(live, here.map((p) => p.name));
  const seat = coloursFor(here, 8);
  const sides = live.sides, duel = m === 'versus_2p' || m === 'tug_of_war', run = live.phase === 'running';
  const flood: PodColorId | null = !run ? null : live.buzzerWinner?.colorId ?? (['color_hunt', 'go_no_go', 'hot_potato'].includes(m) ? live.cuePromptColor : null);
  const relay = live.relay, turn = relay && ['running'].includes(live.phase) ? relay.players[relay.turn] : null;
  const floodColor = turn ? turn.colour : flood && !(m === 'hot_potato' && flood === 'amber') ? flood : null;
  const inkDark = floodColor ? dark(floodColor) : false;
  const style = floodColor ? ({ background: POD_VAR[floodColor] } as React.CSSProperties) : undefined;

  let big = String(live.hitCount), under = '';
  if (live.phase === 'countdown') { big = String(live.countdownValue); under = m === 'hot_potato' && here.length > 1 ? whose(here, live.roster.map((r) => r.slot)) : duel ? sides.map((x) => `${x.name} is ${COLOUR[x.colour].toLowerCase()}`).filter((t) => !/team is/.test(t)).join('. ') || sides.map((x) => `${x.name}: ${x.seats.map((i) => here[i]?.name).join(' and ')}`).join('. ') : c.line; }
  else if (live.phase === 'armed' && live.bleep) { ({ big, under } = layOut(live, here[0].name)!); if (settings.mute || !settings.sound) under = `${under}. Sound is off, so there will be no beeps`; }
  else if (live.phase === 'armed') { big = 'Hit'; under = 'any light to start'; }
  else if (live.phase === 'resting') { big = String(live.restRemainingSec); under = d.work ? `Work. Lights next, round ${live.currentRound + 1} of ${live.totalRounds}` : `Rest. Round ${live.currentRound + 1} of ${live.totalRounds} next`; }
  else if (m === 'color_hunt' && live.cuePromptColor) big = POD_COLORS[live.cuePromptColor].name;
  else if (m === 'go_no_go' && live.cuePrompt.startsWith('HOLD')) big = 'Freeze';
  else if (relay?.handover && turn) { big = turn.name; under = 'Your go. Hit any light when you are ready'; }
  else if (m === 'memory_sequence') { big = String(live.sequenceLength); under = live.watchingSequence ? (turn ? `Watch, ${turn.name}` : 'Watch') : `Your turn, ${live.sequenceLength - live.sequenceProgress} to go`; }
  else if (m === 'hot_potato') { big = live.cuePrompt.startsWith('BOOM') ? 'Boom!' : flood === 'red' ? 'Quick!' : 'Pass it'; under = live.boom ? `${live.boom.name ? `${live.boom.name} was left holding` : 'It was'} pod ${live.boom.slot}` : d.rounds > 1 ? `Round ${live.currentRound} of ${live.totalRounds}` : ''; }
  else if (m === 'quiz_buzzer') { const w = live.buzzerWinner; big = w ? name(w.podSlot - 1, w.colorId) : 'Ask away'; under = w ? `First, in ${(w.reactionMs / 1000).toFixed(2)}s` : 'First to hit their pod answers'; }
  else if (m === 'quiz_pods' && live.question) { big = live.question.text; under = `Question ${live.question.n} of ${d.targetHits}`; }
  else if (live.bleep) { const b = live.bleep; big = b.step === 'go' ? `${b.level}.${b.shuttle}` : 'Easy'; under = b.step !== 'go' ? (live.cuePrompt === 'BEEPS NEXT' ? 'Got your pace. Now beat the beep' : 'Run end to end while it learns your pace') : b.late ? 'Late. Catch up by the next beep' : b.rest ? 'Early. Rest until the beep' : `Level ${b.level}, ${b.shuttle} of ${b.of}`; }
  else if (m === 'route') under = `of ${d.targetHits}`;
  else if (d.rounds > 1) under = `Round ${live.currentRound} of ${live.totalRounds}`;

  const total = live.bleep?.gapMs || d.durationSec * 1000, left = live.remainingMs;
  const tug = m === 'tug_of_war' && run ? (live.tugFrontier / Math.max(1, live.tugTotal)) * 100 : 50;
  return (
    <div className="play" style={style} data-flood={floodColor || undefined} data-ink-dark={inkDark ? 'true' : undefined} data-virtual={virtual || undefined}>
      {duel && live.phase !== 'countdown' && live.phase !== 'armed' && (
        <div className="halves" data-n={sides.length} style={sides.length > 2 ? { gridTemplateColumns: `repeat(${sides.length === 4 ? 2 : sides.length}, 1fr)` } : { gridTemplateColumns: `${Math.max(18, Math.min(82, tug))}fr ${Math.max(18, Math.min(82, 100 - tug))}fr` }}>
          {sides.map(({ colour: k, name: called }, i) => <div key={k} style={{ background: POD_VAR[k], color: dark(k) ? '#121633' : '#fff' }}><b>{m === 'tug_of_war' ? '' : live.hits.filter((h) => h.outcome === 'hit' && h.player === i + 1).length}</b><span>{called}</span></div>)}
        </div>)}
      {run && left != null && !['survival', 'all_out', 'route'].includes(m) && <div className="time" style={{ transform: `scaleX(${left / total})` }} />}
      <header><span>{duel ? '' : here.length > 1 && (['hot_potato', 'quiz_buzzer'].includes(m) || d.quiz?.together) ? c.name : turn ? 'Last one in wins' : here[0].name}</span>{m === 'survival' && run && <span className="lives" aria-label={`${live.survivalLives} lives left`}>{[1, 2, 3].map((n) => <i key={n} data-on={n <= live.survivalLives || undefined} />)}</span>}<SoundButton /></header>
      {(!duel || !run) && <div className="now" data-quiz={(m === 'quiz_pods' && run) || undefined}><strong data-long={big.length > 3 || undefined} data-wordy={big.length > 24 || undefined} style={big.length > 6 ? { fontSize: `min(${Math.floor(150 / big.length)}vw, 130px)` } : undefined}>{big}</strong><p>{under}</p></div>}
      {m === 'quiz_pods' && run && live.question && <ul className="answers">{live.question.options.map((o) => <li key={o.podId} data-out={o.out || undefined} data-right={(live.question!.done && o.right) || undefined} style={{ background: POD_VAR[o.colorId], color: dark(o.colorId) ? '#121633' : '#fff' }}>{o.text !== SAYS[o.colorId] && <span>{SAYS[o.colorId]}</span>}<b>{o.text}</b></li>)}</ul>}
      {run && live.bleep?.pacer != null && <div className="lane" role="img" aria-label="Where you should be"><s />{live.bleep.marks.map((x) => <u key={x} style={{ left: `${x * 100}%` }} />)}<i style={{ left: `${live.bleep.pacer * 100}%` }} /><span>Start</span><span>Turn</span></div>}
      {(virtual || (live.boom && pods.some((p) => settings.spots[p.id]))) && <Floor pods={pods} line={m === 'tug_of_war'} />}
      {relay && run && <ul className="in">{relay.players.map((p, i) => <li key={p.name} data-out={!!p.out || undefined} aria-current={i === relay.turn || undefined}>{p.name}<small>{p.out ? 'Out' : p.misses ? `${p.misses} of ${d.misses ?? 1} misses` : p.best ? `${p.best} in a row` : 'In'}</small></li>)}</ul>}
      <footer>
        {live.phase === 'armed' && live.bleep?.step === 'home' && <button className="line" onClick={() => runner.layOut()}>Set pods again</button>}
        {m === 'quiz_buzzer' && live.buzzerWinner && <><button className="go" onClick={() => runner.resetBuzzerRound(true)}>Right</button><button className="line" onClick={() => runner.resetBuzzerRound(false)}>Wrong</button></>}
        {m === 'quiz_pods' && run && <button className="line" disabled={live.question?.done} onClick={() => runner.skipQuestion()}>Skip</button>}
        <button className="line" onClick={() => void runner.stop(m === 'quiz_buzzer' || m === 'bleep')}>{m === 'quiz_buzzer' || (live.bleep?.step === 'go' && run) ? 'Finish' : 'Stop'}</button>
      </footer>
      {m === 'quiz_buzzer' && Object.keys(live.buzzerScores).length > 0 && <ol className="scores">{live.roster.filter((p) => live.buzzerScores[p.id]).map((p) => <li key={p.id}>{name(p.slot - 1, seat[(p.slot - 1) % 8])} <b>{live.buzzerScores[p.id]}</b></li>)}</ol>}
    </div>);
}

const HEAT = { freezing: ['var(--heat-freezing)', 'Freezing'], cold: ['var(--heat-cold)', 'Cold'], warm: ['var(--heat-warm)', 'Warm'], hot: ['var(--heat-hot)', 'Hot'], burning: ['var(--heat-burning)', 'Burning'] } as const;
// A hidden pod warms up in colour and in brightness, so it is hard to spot from across the room and easy when you are close.
const GLOW = { freezing: { r: 0, g: 20, b: 80 }, cold: { r: 0, g: 90, b: 120 }, warm: { r: 180, g: 90, b: 0 }, hot: { r: 230, g: 50, b: 0 }, burning: { r: 255, g: 0, b: 0 } };
// The temperature fills the screen in every design, so the words on it are always white.
const WHITE = { color: '#fff', '--ink': '#fff', '--on': '#fff' } as React.CSSProperties;
const HINT = { first: { r: 45, g: 45, b: 45 }, again: { r: 255, g: 255, b: 255 } };
export interface Hunted { found: { pod: PodState; ms: number; hints: number }[]; hidden: number; hints: number; ms: number; gone: number }
// Hotter, colder: the one game where the phone comes with you. The whole screen is the temperature.
export function Hunt({ drill, who, pods, virtual, onDone, onStop }: { drill: DrillConfig; who?: string; pods: PodState[]; virtual: boolean; onDone: (h: Hunted) => void; onStop: () => void }) {
  const { glow, oneByOne, limit = 0 } = drill;
  const [hid] = useState(() => pods.slice(0, hiding(drill, pods.length)).map((p) => p.id)), [queue] = useState(() => [...hid].sort(() => Math.random() - 0.5));
  const [found, setFound] = useState<Hunted['found']>([]), [ready, setReady] = useState(false), [r, setR] = useState<HeatReading | null>(null), [target, setTarget] = useState<string | null>(null), [hints, setHints] = useState<Record<string, number>>({}), [left, setLeft] = useState(limit * 1000), [note, setNote] = useState('');
  const got = useRef<Hunted['found']>([]), asked = useRef<Record<string, number>>({}), from = useRef(0), last = useRef(0), over = useRef(false), flash = useRef<ReturnType<typeof setTimeout>[]>([]), noted = useRef<ReturnType<typeof setTimeout>>(undefined);
  const aim = useRef<string | null>(null), heat = useRef<HeatReading | null>(null), sim = useRef<Record<string, number>>({});
  const tell = (t: string) => { setNote(t); clearTimeout(noted.current); noted.current = setTimeout(() => setNote(''), 2200); };
  const end = () => {
    if (over.current) return; over.current = true;
    const here = new Set(podManager.getPods().filter((p) => p.connected).map((p) => p.id)), rest = hid.filter((id) => !got.current.some((f) => f.pod.id === id));
    onDone({ found: got.current, hidden: hid.length, hints: Object.values(asked.current).reduce((a, b) => a + b, 0), ms: rest.length ? Date.now() - from.current : last.current - from.current, gone: rest.filter((id) => !here.has(id)).length });
    if (rest.length) showRest(rest.filter((id) => here.has(id)));
  };
  useEffect(() => {
    stopParty();
    void podManager.turnOffAll().then(() => { if (!from.current) hid.forEach((id) => void podManager.setColor(id, POD_COLORS.white.rgb, 'white', false)); });
    return () => { flash.current.forEach(clearTimeout); clearTimeout(noted.current); void podManager.turnOffAll(); };
  }, []);
  useEffect(() => {
    if (!ready) return;
    let on = true, ping: ReturnType<typeof setTimeout>, look: ReturnType<typeof setTimeout>, band = '', turn = 0;
    const track = new Map<string, PodProximityTracker>(), signal = new Map<string, number>(), near = new Nearest();
    if (virtual) hid.forEach((id, i) => { sim.current[id] = -84 - i * 3; podManager.setVirtualPodRssi(id, sim.current[id]); });
    const here = () => new Set(podManager.getPods().filter((p) => p.connected).map((p) => p.id)), still = () => { const h = here(); return queue.filter((id) => h.has(id) && !got.current.some((f) => f.pod.id === id)); };
    const point = (id: string | null) => { if (id === aim.current) return; if (glow && aim.current) void podManager.turnOff(aim.current); aim.current = id; band = ''; heat.current = null; setTarget(id); setR(null); };
    const read = async (id: string) => { const v = await podManager.readRssi(id).catch(() => null); if (v == null || !on) return null; let t = track.get(id); if (!t) track.set(id, t = new PodProximityTracker()); const n = t.push(v); signal.set(id, n.filteredDbm); return n; };
    // The pod being followed is read every time. In between, one of the others, so a nearer one is noticed.
    const step = async () => {
      const s = still();
      if (oneByOne) point(aim.current && s.includes(aim.current) ? aim.current : s[0] ?? null);
      else { const others = s.filter((id) => id !== aim.current), other = others[turn++ % Math.max(1, others.length)]; if (other) { await read(other); if (!on) return; } const first = s.every((id) => signal.has(id)) || turn > s.length * 2; if (aim.current || first) point(near.choose(signal, still(), other)); }
      const id = aim.current, n = id ? await read(id) : null;
      if (!on) return;
      if (n && id === aim.current) { heat.current = n; setR(n); if (n.band !== band) { band = n.band; say(HEAT[n.band][1]); if (glow) void podManager.setColor(id!, GLOW[n.band], null, true); } }
      look = setTimeout(step, 260);
    };
    void step();
    const beat = () => { if (heat.current) audioCues.sonarPing(settings.sound && !settings.mute, heat.current.proximityPct); ping = setTimeout(beat, heat.current?.pingIntervalMs ?? 1100); };
    ping = setTimeout(beat, 500);
    const off = podManager.onTap((e) => {
      if (over.current || !hid.includes(e.podId) || got.current.some((f) => f.pod.id === e.podId)) return;
      if (oneByOne && e.podId !== aim.current) { audioCues.error(settings.sound); tell('Not that one'); return say('Not that one. Keep looking'); }
      const pod = podManager.getPods().find((p) => p.id === e.podId); if (!pod) return;
      const t = Date.now(), used = asked.current[pod.id] ?? 0, pts = worth(used);
      got.current = [...got.current, { pod, ms: t - last.current, hints: used }]; last.current = t; setFound(got.current);
      flash.current.forEach(clearTimeout); flash.current = [];
      audioCues.finish(settings.sound); void podManager.setColor(pod.id, POD_COLORS.green.rgb, 'green', false);
      if (got.current.length === hid.length) return end();
      setTimeout(() => { if (on) void podManager.turnOff(pod.id); }, 900);
      tell(`Pod ${pod.slot} found, ${pts} ${pts === 1 ? 'point' : 'points'}`); say(`Found it. ${hid.length - got.current.length} to go`);
    });
    let said = 0;
    const tick = limit ? setInterval(() => { const ms = Math.max(0, from.current + limit * 1000 - Date.now()); setLeft(ms); if (!ms) { say('Time'); return end(); } for (const [n, t] of [[1, 'One minute left'], [2, 'Ten seconds']] as const) if (said < n && ms <= (n === 1 ? 60000 : 10000)) { said = n; if (limit > 60 || n === 2) say(t); } }, 200) : undefined;
    return () => { on = false; clearTimeout(look); clearTimeout(ping); clearInterval(tick); off(); };
  }, [ready]);
  const hint = () => {
    const id = aim.current; if (!id || flash.current.length) return;
    const n = (asked.current[id] ?? 0) + 1; asked.current = { ...asked.current, [id]: n }; setHints(asked.current);
    // The first is short and dim: it is over here somewhere. After that, bright enough to spot.
    void podManager.setColor(id, n === 1 ? HINT.first : HINT.again, null, false);
    flash.current = [setTimeout(() => { void podManager.turnOff(id); flash.current = []; }, n === 1 ? 700 : 1600)];
  };
  const start = () => { from.current = last.current = Date.now(); void podManager.turnOffAll(); setReady(true); say('Hunt'); };
  if (!ready) return <div className="play hunt" style={{ ...WHITE, background: '#0a6c8f' }}><header><span>{who}</span><SoundButton /></header><div className="now"><strong data-long>Hide them</strong><p>Hide the {hid.length === 1 ? 'pod that is lit' : `${hid.length} pods that are lit`}. {hid.length < pods.length ? 'Leave the rest. ' : ''}They go dark when the hunt starts.</p></div><footer><button className="go" onClick={start}>Start the hunt</button><button className="line" onClick={onStop}>Stop</button></footer></div>;
  const deaf = !virtual && !Capacitor.isNativePlatform(), points = found.reduce((a, f) => a + worth(f.hints), 0), used = target ? hints[target] ?? 0 : 0;
  const [bg, word] = r ? HEAT[r.band] : ['#1d3bd1', deaf ? 'No signal' : 'Listening'];
  return (
    <div className="play hunt" style={{ ...WHITE, background: bg, transition: 'background .4s' }}>
      {limit > 0 && <div className="time"><i style={{ width: `${(left / (limit * 1000)) * 100}%` }} /></div>}
      <header><span>{found.length} of {hid.length} found, {points} {points === 1 ? 'point' : 'points'}</span><SoundButton /></header>
      <div className="now"><strong data-long style={{ fontSize: 'min(24vw,104px)' }}>{word}</strong><p>{note || (r?.trend === 'warmer' ? 'Getting warmer' : r?.trend === 'colder' ? 'Getting colder' : deaf ? 'Browsers cannot measure how close a pod is. Play this one in the Android app.' : !target && found.length ? 'Lost touch with the rest. Walk about, or press Finish' : 'Keep moving')}</p>{limit > 0 && <p>{Math.floor(Math.ceil(left / 1000) / 60)}:{String(Math.ceil(left / 1000) % 60).padStart(2, '0')}</p>}</div>
      <div className="heat" aria-hidden="true"><i style={{ height: `${r?.proximityPct ?? 0}%` }} /></div>
      <footer>{virtual && target && <><button className="go" onClick={() => { podManager.setVirtualPodRssi(target, sim.current[target] += 9); if (sim.current[target] > -46) podManager.simulateTap(target); }}>Step closer</button><button className="line" onClick={() => podManager.setVirtualPodRssi(target, sim.current[target] -= 9)}>Step away</button></>}
        {!glow && <button className="line flashit" disabled={!target} onClick={hint}>{used < WORTH - 1 ? 'Hint: flash it, 1 point' : 'Hint: flash it, free'}</button>}<button className="line" onClick={found.length ? end : onStop}>{found.length ? 'Finish' : 'Stop'}</button></footer>
    </div>);
}
