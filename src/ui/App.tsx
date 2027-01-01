import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as Shell } from '@capacitor/app';
import { podManager } from '../ble/PodManager';
import type { PodState } from '../ble/types';
import { computeSessionStats, PRESET_DRILLS, type AthleteProfile, type DrillConfig, type HitRecord, type SessionRecord } from '../domain/drills';
import { distance, ending, freshAndTired, notes } from '../domain/story';
import { DrillRunner } from '../engine/DrillRunner';
import { deleteCustomDrill, loadAthletes, loadCustomDrills, loadSessions, saveSession } from '../storage/store';
import { best, COVERS, coverFor, coverOf, facts, mark, ORDER, s2 } from './covers';
import { HowItPlays } from './HowItPlays';
import { huntKey, worth } from '../domain/hunt';
import { Hunt, Play, whose, type Hunted } from './Play';
import { Rounds, RunPicture, Spare } from './RunPicture';
import { activeSkin, keep, lightingOf, say, settings } from './settings';
import { GuideRoom, MeasureRoom, type Layout } from '../measure';
import { saveLayout } from '../storage/store';
import { howFar, standIn, laneOf, usingOf, knowsLayout } from './room';
import { keepInStep, watch } from '../sync/sync';
import { check, type Update } from './updates';
import { HistoryPage } from './History';
import { PodsButton, SearchButton, SoundButton, Tabs, type Tab } from './Quick';
import { youngest } from '../domain/questions';
import { quizKey, shared } from '../domain/quiz';
import { fair, table } from '../domain/fair';
import { order, pickFor, suits, type Entry } from '../domain/find';
import { fit, TOGETHER, type Plan } from '../domain/plan';
import { after, begin, SessionScreen, type Night } from './Session';
import { PlansSheet, SearchSheet, Shelf, ToolsSheet } from './Shelf';
import { party, stopParty } from './party';
import { dials, shows } from './dials';
import { howTheyPlay, inTeams, isKnockout, podsFor, sidesFor } from '../domain/sides';
import { Dot, WhoList } from './Who';
import { coloursFor, GUESTS, isGuest, tally, seated, toKeep } from '../domain/people';
import { FoldAt, SettingsPage, PodsSheet, RulesSheet } from './Sheets';
import { WavelightBleep } from '../bleep-lab/WavelightBleep';

const runner = new DrillRunner(podManager), native = Capacitor.isNativePlatform();
type Open = '' | 'pods' | 'rules' | 'tools' | 'search' | 'plans';
/** A room measured twice is never quite the same number, so runs in it are kept together to the nearest half metre. */
const laneKey = (m: number) => Math.round(m * 2) / 2;
const variant = (d: DrillConfig) => ({ ...d, id: `${d.id}~${d.endCondition === 'time' ? d.durationSec : d.targetHits}x${d.rounds}x${d.simultaneousLights}x${d.lightTimeoutMs}${d.work ? `w${d.restSec}` : ''}${d.route?.length ? `r${d.route.join('.')}` : ''}${d.win === 'first' ? 'F' : ''}${d.teams ? 'M' : ''}${d.mode === 'bleep' ? `L${laneKey(laneOf(d))}${d.both ? '' : 'W'}` : ''}${d.quiz ? `q${quizKey(d.quiz)}` : ''}${d.mode === 'hot_cold_radar' ? `h${huntKey(d, podManager.getPods().length)}` : ''}` });

const huntRun = (d: DrillConfig, h: Hunted, who: AthleteProfile, virtual: boolean): SessionRecord => {
  const now = Date.now(); let at = 0;
  const hits = h.found.map(({ pod, ms }, i): HitRecord => ({ id: `${now}-${i}`, round: 1, podId: pod.id, podSlot: pod.slot, podName: pod.name, colorId: 'green', outcome: 'hit', reactionMs: ms, hardwareTimed: false, atElapsedMs: (at += ms) }));
  return { id: `sess-${now.toString(36)}`, drillId: d.id, drillName: d.name, mode: d.mode, athleteId: who.id, athleteName: who.name, startedAt: now - h.ms, finishedAt: now, podCount: h.hidden, dropped: h.gone || undefined, transportKind: virtual ? 'virtual' : 'capacitor', hits, stats: computeSessionStats(hits),
    hunt: { hidden: h.hidden, limit: d.limit ?? 0, points: h.found.reduce((a, f) => a + worth(f.hints), 0), hints: h.hints, ms: h.ms } };
};

// Words people might use for a game that are not in its name.
const HINTS: Record<string, string> = { speed_reflex: 'reaction speed quick fast sprint', fresh: 'hyrox fitness tired work endurance', bleep: 'beep test shuttle run fitness pacer multi stage endurance cardio hyrox level', wavelight_bleep: 'wavelight beep bleep test yoyo yo-yo ir1 vo2max police 15m shuttle pacer loop hyrox', route: 'order pattern agility course', home_base: 'footwork agility feet middle', go_no_go: 'green stop freeze focus', color_hunt: 'color listen focus', survival: 'lives endurance', all_out: 'sprint clear race', hot_cold_radar: 'hide seek find lost warmer', quiz_pods: 'age toddler general knowledge colours trivia animals times tables maths math spelling learn school sums', quiz_buzzer: 'trivia questions buzzer', hot_potato: 'bomb pass party', tug_of_war: 'pull line battle', versus_2p: 'versus battle race', memory_sequence: 'memory simon remember pattern' };
const guest = (id: string) => { const g = GUESTS.find((p) => p.id === id); return g && { ...g, age: settings.guestAge[id], colour: settings.guestColour[id] }; };
const NIGHT = { '--bg': '#121633', '--on': '#ffffff', '--tint': '#c3caf2', '--deep': '#121633', '--pop': '#ffd91a' } as React.CSSProperties;

export function App() {
  const [, redraw] = useState(0), again = () => redraw((n) => n + 1);
  const [pods, setPods] = useState(podManager.getPods()), [live, setLive] = useState(runner.getState());
  const [runs, setSessions] = useState(loadSessions), [people, setPeople] = useState(loadAthletes), [mine, setMine] = useState(loadCustomDrills);
  const [open, setOpen] = useState<Open>(''), [edits, setEdits] = useState<Record<string, DrillConfig>>({}), [onHit, setOnHit] = useState(false);
  const [hunt, setHunt] = useState<DrillConfig | null>(null), [wavelight, setWavelight] = useState(false), [room, setRoom] = useState<'new' | Layout | null>(null), [how, setHow] = useState(false), [found, setFound] = useState<SessionRecord | null>(null), [err, setErr] = useState('');
  const [link, setLink] = useState({ busy: '', note: '', good: '', short: false });
  const deck = useRef<HTMLDivElement>(null), saved = useRef(''), linking = useRef(false);

  // Runs remember a name from the day. Show the name people use now.
  const sessions = useMemo(() => runs.map((s) => { const n = people.find((p) => p.id === s.athleteId)?.name; return n && n !== s.athleteName ? { ...s, athleteName: n } : s; }), [runs, people]);
  // Train and Games are two decks. Each remembers where he left it.
  const [tab, setTab] = useState<Tab>(settings.tab), [zone, setZone] = useState<'Train' | 'Games'>(settings.tab === 'Games' ? 'Games' : 'Train'), [spot, setSpot] = useState(settings.at);
  const [poster, setPoster] = useState(false), [only, setOnly] = useState(0), [why, setWhy] = useState(''), [fold, setFold] = useState(''), [who, setWho] = useState(''), [turns, setTurns] = useState<SessionRecord[]>([]), [night, setNight] = useState<Night | null>(null), [dial, setDial] = useState(''), [going, setGoing] = useState<AthleteProfile | null>(null);
  const here = useMemo(() => { const h = settings.here.map((i) => people.find((p) => p.id === i) ?? guest(i)).filter((p) => !!p); return h.length ? h : [people[0]]; }, [people, settings.here, settings.guestAge, settings.guestColour]);
  const every = useMemo(() => [...mine, ...ORDER.map((m) => PRESET_DRILLS.find((d) => (d.work ? 'fresh' : d.mode) === m)!)].map((d) => edits[d.id] ?? d), [mine, edits]);
  const inZone = every.filter((d) => coverFor(d).zone === zone), narrowed = zone === 'Games' ? only : 0;
  const drills = useMemo(() => order(inZone.filter((d) => suits(coverFor(d), narrowed)), settings.sort[zone] ?? 'standard', sessions, here.map((p) => p.id)), [every, zone, narrowed, settings.sort, sessions, here]);
  const at = Math.max(0, drills.findIndex((d) => d.id === spot[zone])), drill = drills[at] ?? inZone.find((d) => d.id === spot[zone]) ?? inZone[0], cover = coverOf(drill);
  /** Who is in this game: visitors make up the numbers when it needs two. */
  const seats = (d: Pick<DrillConfig, 'mode'>) => { const c = COVERS[d.mode]; return seated(here, c.min, TOGETHER.includes(d.mode) ? c.max : 99); };
  const need = (d: DrillConfig) => podsFor(d, night ? night.people : seats(d));
  const setHere = (ids: string[]) => { keep({ here: ids }); again(); };
  const virtual = podManager.getTransportKind() === 'virtual', ids = here.map((p) => p.id);

  useEffect(() => { const u = [podManager.onPodsChanged(setPods), podManager.onModeChanged(() => again()), runner.subscribe(setLive)]; return () => u.forEach((f) => f()); }, []);
  useEffect(() => { const s = live.finishedSession; if (s && s.id !== saved.current) { saved.current = s.id; record(s); } }, [live.finishedSession]);
  // Remember where the pods stand, for next time.
  useEffect(() => { if (live.phase === 'armed' && live.bleep?.step === 'home') keep({ laid: [...runner.laidOut] }); }, [live.bleep?.step]);
  const heard = useRef(live.dropNote);
  useEffect(() => { const n = live.dropNote; if (!n || n === heard.current) return; heard.current = n; say(n.text); if (n.ended) setErr(`${n.text}. Hit it to wake it, then add it from Pods.`); }, [live.dropNote]);
  useEffect(() => { keepInStep(); return watch((_, arrived) => { if (arrived) { setSessions(loadSessions()); setPeople(loadAthletes()); setMine(loadCustomDrills()); } }); }, []);
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => { if (native) void check().then((u) => u.kind === 'ready' && setUpdate(u)); }, []);
  const currentSkin = activeSkin(tab === 'Train' || tab === 'Games' ? zone : tab);
  useEffect(() => {
    const root = document.documentElement.dataset;
    root.look = settings.look;
    root.skin = currentSkin;
    root.mode = lightingOf(settings.look);
  });

  // Listens until every pod it knows is back, or he says that is all of them.
  const enoughNow = useRef(false);
  const connect = async (how: 'back' | 'more' = 'more') => {
    if (linking.current) return; linking.current = true; enoughNow.current = false;
    // He says how many he owns. Counting only the pods it had met before made it stop at two when it had only met two.
    const before = podManager.getPods().length, want = how === 'more' && before >= settings.have ? 0 : settings.have; let away = 0;
    const tell = () => { const n = podManager.getPods().length; setLink({ busy: want ? `${n} of ${want} pods` : `${n} connected, looking for more`, note: away ? `Another app on this phone is holding ${away} of them. Close Podium, PulsePod and BlazePod.` : '', good: '', short: false }); };
    tell(); let last = '';
    try {
      if (!(await podManager.gather({ want, known: podManager.getOrder(), quietMs: 90000, progress: tell, elsewhere: (n) => { away = n; tell(); }, stopped: () => enoughNow.current }))) await podManager.connectPod();
    } catch (e) { last = (e as Error).message ?? String(e); }
    const n = podManager.getPods().length;
    if (n) podManager.reorderPods([...podManager.getOrder(), ...podManager.getPods().map((p) => p.id).filter((i) => !podManager.getOrder().includes(i))]);
    setLink({ busy: '', note: last || (away && n < want ? `Another app on this phone is holding ${away} of them. Close it, then find them again.` : n || enoughNow.current ? '' : 'No pods answered. Hit each one, or put them on the charger, to wake them.'), good: n ? `${n} ${n === 1 ? 'pod' : 'pods'} ready.` : '', short: n < want });
    linking.current = false; again();
    // A pod that was not unlocked properly leaves after about ten seconds. Watch for that without holding anyone up.
    const mine = podManager.getPods().map((p) => p.id);
    if (n > before) setTimeout(() => { const lost = mine.filter((i) => !podManager.getPods().some((p) => p.id === i)).length; if (lost && !linking.current) setLink({ busy: '', good: '', short: true, note: `${lost} dropped out. Hit to wake and add again.` }); }, 12000);
  };
  // Known pods connect by themselves when the app opens, and come back by themselves if they drop out between games.
  useEffect(() => { if (native && podManager.getOrder().length) void connect('back'); }, []);
  const count = useRef(0), tried = useRef(0);
  useEffect(() => {
    const fell = pods.length < count.current; count.current = pods.length;
    if (!fell || !native || virtual || live.phase !== 'idle' || hunt || room || pods.length >= settings.have || Date.now() - tried.current < 20000) return;
    tried.current = Date.now(); void connect('back');
  }, [pods, live.phase]);

  const start = async (d0 = drill, athlete = here[0], onTap = onHit) => {
    // A session gives points to each person, so there a quiz is always in turns.
    const d = night && d0.quiz?.together ? { ...d0, quiz: { ...d0.quiz, together: false } } : d0;
    setGoing(athlete); stopParty(); enoughNow.current = true; setErr(''); setHow(false); setFound(null); runner.dismissFinished(); keep({ last: d.id });
    if (podManager.getPods().length < need(d)) return setOpen('pods');
    if (!night && turns[0] && (turns[0].drillId !== variant(d).id || turns.length >= here.length)) setTurns([]);
    if (d.mode === 'hot_cold_radar') return setHunt(variant(d));
    if (d.mode === 'wavelight_bleep') return setWavelight(true);
    const v = variant(d), n = podManager.getPods().length;
    if (d.mode === 'bleep') { v.use = usingOf(d, n); v.room = laneOf(d); runner.laidOut = settings.laid ?? []; }
    if (d.quiz) v.quiz = { ...d.quiz, age: d.quiz.age ?? (d.quiz.together ? youngest(here) : athlete.age ?? 'kids') };
    if (d.mode === 'route' && !d.route?.length) v.targetHits = Math.max(1, Math.round(d.targetHits / n)) * n;
    // A session scores each person's own go, so there Copycat is never passed round.
    const relay = !night && isKnockout(d, here.length); if (relay) v.id += `G${d.patterns ?? 3}x${d.misses ?? 1}`;
    // Everyone's own colour, in the games where pods belong to people.
    const players = night ? night.people : seats(d), cols = coloursFor(players, 6);
    if (d.mode === 'quiz_buzzer') v.targetColors = cols;
    try { await runner.start({ ...v, soundEnabled: settings.sound, voiceEnabled: settings.voice && d.mode === 'color_hunt' }, { athlete, relay, players: players.map((p, i) => ({ name: p.name, colour: cols[i] })), sides: ['versus_2p', 'tug_of_war'].includes(d.mode) ? sidesFor(d, players, settings.team) : undefined, startMode: onTap && d.mode !== 'quiz_buzzer' ? 'on_hit' : 'now' }); } catch (e) { setErr((e as Error).message); }
  };
  // Every finished run comes through here: name the winner, save it, say it.
  const record = (s: SessionRecord) => {
    const group = !mark(s) || shared(s), here = night ? night.people : seats(s);
    const cols = coloursFor(here), before = loadSessions();
    if (!mark(s)) { const e = ending(s, live, here.length > 1 ? here.map((p) => p.name) : []); if (e) { const { won, ...rest } = e; s.ending = rest; if (won.length) s.match = { who: here.map((p) => p.id), won: won.map((i) => here[i].id) }; } }
    // Taking turns: once everyone has had a go, this run settles it.
    const round = !night && !group && here.length > 1 ? (turns[0]?.drillId === s.drillId && !turns.some((t) => t.athleteId === s.athleteId) ? [...turns, s] : [s]) : [], t = round.length >= here.length && round.length > 1 ? table([s, ...before], round, mark, settings.fair) : null;
    if (t) s.match = { who: here.map((p) => p.id), won: t.rows.filter((x) => x.place === 1).map((x) => x.id) };
    // Teams flash in the team's colour.
    const raced = ['versus_2p', 'tug_of_war'].includes(s.mode) ? live.sides : null;
    if (s.match && !night) party(raced ? raced.filter((x) => x.seats.some((i) => s.match!.won.includes(here[i]?.id))).map((x) => x.colour) : cols.filter((_, i) => s.match!.won.includes(here[i].id)));
    if (group && here.length > 1) s.with = here.map((p) => p.id);
    howFar(s);
    const old = best(before, s.drillId, s.athleteId, s.id), kept = toKeep(s, here, group), r = kept ? saveSession(kept) : { sessions: loadSessions(), saved: true }, m = mark(s); setSessions(r.sessions);
    if (!r.saved) setErr('This phone is full, so that run was not saved. Save a copy from Settings, then free some space.');
    if (night && live.drill) { setNight(after(night, s, live, r.sessions)); runner.dismissFinished(); return; }
    const aloud = (x: string) => (s.hunt ? `${x} ${x === '1' ? 'point' : 'points'}` : x.replace(/s$/, ' seconds'));
    if (!m) return say(s.ending ? `${s.ending.head}. ${s.mode === 'hot_potato' ? s.ending.lead.split('.')[0] : ''}` : 'Done');
    if (!s.match && old && !s.dropped && m.v > mark(old)!.v) party([cols[Math.max(0, here.findIndex((p) => p.id === s.athleteId))]]);
    const mineNow = `${aloud(m.big)}. ${s.dropped ? '' : !old ? 'Nice start.' : m.v > mark(old)!.v ? 'New best!' : `Best is ${aloud(mark(old)!.big)}`}`;
    if (here.length < 2 || shared(s)) return say(mineNow);
    setTurns(round);
    if (!t) return say(mineNow);
    const top = t.rows.filter((x) => x.place === 1).map((x) => x.name);
    say(`${aloud(m.big)}. ${top.length > 1 ? `A tie between ${top.join(' and ')}` : `${top[0]} wins${t.byFair ? ' on fair play' : ''}`}`);
  };
  const show = (id: string, z = zone) => { setHow(false); setDial(''); setSpot((s) => { const n = { ...s, [z]: id }; keep({ at: n }); return n; }); };
  const visit = (t: Tab) => { setTab(t); setPoster(false); setWhy(''); setFold(''); setWho(''); keep({ tab: t }); setErr(''); setHow(false); setDial(''); if (t === 'Train' || t === 'Games') setZone(t); };
  const unfold = (d: DrillConfig, reason = '') => { if (d.mode === 'wavelight_bleep') { setOpen(''); setWavelight(true); return; } const z = coverFor(d).zone; if (z === 'Games' && !suits(coverFor(d), only)) setOnly(0); visit(z); show(d.id, z); setWhy(reason); setPoster(true); setOpen(''); };
  const pickOne = () => {
    const n = pods.length || (virtual ? 0 : settings.have), lately = sessions.slice(0, 2).map((x) => x.drillId.split('~')[0]), d = pickFor(inZone, coverFor, here.length, n, sessions, ids, poster ? [drill.id, ...lately] : lately);
    if (!d) return setOpen('pods');
    unfold(d, `Picked for ${here.length > 1 ? `${here.length} of you` : 'you'}, with ${n} ${n === 1 ? 'pod' : 'pods'}.`); say(coverOf(d).name);
  };
  const press = (d: DrillConfig, onTap = false) => { setOnHit(onTap); show(d.id, coverFor(d).zone); if (podManager.getPods().length >= need(d)) void start(d, undefined, onTap); else { setOpen('pods'); if (!virtual) void connect(); } };
  const knows = (d: DrillConfig) => knowsLayout(d, pods.map((p) => p.id));
  /** Forget where the pods stood and ask for them again. */
  const askPods = (then: () => void) => { keep({ laid: [] }); runner.laidOut = []; then(); };
  const label = (d: DrillConfig) => { const short = need(d) - pods.length; return short <= 0 ? ((people.length > 1 && seats(d).length === 1) || (here.length > 1 && (!TOGETHER.includes(d.mode) || d.turns) && !d.quiz?.together) ? `Go, ${here[0].name}` : 'Go') : link.busy ? `Looking, ${pods.length} of ${settings.have}` : pods.length ? `Find ${short} more ${short === 1 ? 'pod' : 'pods'}` : 'Find pods'; };
  const preset = (id: string) => PRESET_DRILLS.find((d) => d.id === id) ?? mine.find((d) => d.id === id);
  const plan = (p: Plan) => { const steps = fit(p, preset, pods.length, p.zone === 'Train' ? 1 : here.length); if (steps.length < 2) return setOpen('pods'); setOpen(''); leave(); setNight(begin(p, steps, here)); };
  // Keep the deck on the chosen poster: at once when a deck opens, sliding when he picks from the list.
  const shown = useRef<Element | null>(null), leap = useRef(false);
  useEffect(() => { const el = deck.current; if (!el) return; const w = (el.children[0] as HTMLElement).offsetWidth, fresh = shown.current !== el; shown.current = el; if (!fresh && !leap.current) return; leap.current = false; if (Math.round(el.scrollLeft / w) !== at) el.scrollTo({ left: w * at, behavior: fresh || matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); });
  const done = found ?? (live.phase === 'finished' ? live.finishedSession : null);
  const leave = () => { stopParty(); void podManager.turnOffAll(); runner.dismissFinished(); setFound(null); setPoster(false); };

  useEffect(() => { if (!native) return; const h = Shell.addListener('backButton', () => { if (room) return; if (open) setOpen(''); else if (wavelight) setWavelight(false); else if (hunt) setHunt(null); else if (done) leave(); else if (live.phase !== 'idle') void runner.stop(); else if (night) setNight(null); else if (tab !== zone) visit(zone); else if (poster) { setPoster(false); setWhy(''); } else void Shell.minimizeApp(); }); return () => { void h.then((x) => x.remove()); }; });
  const paint = (c: typeof cover) => ({ '--bg': c.bg, '--on': c.ink, '--tint': c.tint, '--deep': c.deep, '--pop': c.pop }) as React.CSSProperties, vars = paint(cover);

  if (room === 'new') return <main className="app"><MeasureRoom pods={pods} onCancel={() => { setRoom(null); setOpen('pods'); }} onDone={(l) => { if (!saveLayout(l)) setErr('This phone is full, so that room was not saved.'); standIn(l); setRoom(null); setOpen('pods'); }} /></main>;
  if (room) return <main className="app"><GuideRoom layout={room} pods={pods} onCancel={() => { setRoom(null); setOpen('pods'); }} onDone={() => { standIn(room); setRoom(null); }} /></main>;
  if (wavelight) return <main className="app"><WavelightBleep pods={pods} here={here} virtual={virtual} sessions={sessions} onSaveSession={(s) => { const r = saveSession(s); setSessions(r.sessions); }} onClose={() => setWavelight(false)} onOpenPods={() => setOpen('pods')} />{open === 'pods' && <PodsSheet measure={setRoom} pods={pods} link={{ ...link, run: () => void connect(), stop: () => { enoughNow.current = true; } }} redraw={() => { setPods(podManager.getPods()); again(); }} close={() => setOpen('')} />}</main>;
  if (hunt) return <main className="app" style={vars}><Hunt drill={hunt} who={hunt.turns ? going?.name : undefined} pods={pods} virtual={virtual} onStop={() => setHunt(null)} onDone={(h) => { setHunt(null); const s = huntRun(hunt, h, (hunt.turns && going) || here[0], virtual); setFound(s); record(s); }} /></main>;
  if (live.phase !== 'idle' && !done && live.drill) return <main className="app" style={paint(coverOf(live.drill))}><Play live={live} runner={runner} pods={pods} virtual={virtual} here={night ? (night.steps[night.at] && night.people.length > 1 && !['quiz_buzzer', 'hot_potato', 'tug_of_war', 'versus_2p'].includes(live.drill.mode) ? [night.people[night.turn]] : night.people) : TOGETHER.includes(live.drill.mode) || live.drill.quiz?.together || live.relay || !going ? seats(live.drill) : [going]} /></main>;
  if (night) return <main className="app" style={paint(night.steps[night.at] ? coverOf(night.steps[night.at]) : cover)}><SessionScreen key={`${night.at}.${night.turn}`} night={night} slots={pods.map((p) => p.slot)} end={() => setNight(null)} again={() => plan(night.plan)}
    skip={() => setNight({ ...night, at: night.at + 1, turn: 0, turns: [], note: '', wait: 0 })} go={(byItself) => { setNight({ ...night, wait: 0 }); void start(night.steps[night.at], night.people[night.turn], byItself && night.people.length > 1); }} /></main>;
  if (done) {
    const m = mark(done), b = m && best(sessions, done.drillId, done.athleteId, done.id), next = m && here.length > 1 && !shared(done) ? here[(here.findIndex((p) => p.id === done.athleteId) + 1) % here.length] : null, f = m && settings.fair ? fair(sessions, done, mark) : null, match = next && turns.some((t) => t.id === done.id) && turns.length > 1 ? table(sessions, turns, mark, settings.fair) : null, whole = !!match && turns.length >= here.length, ft = freshAndTired(done), champs = whole ? match!.rows.filter((x) => x.place === 1).map((x) => x.name) : [], cols = coloursFor(here), dot = (name: string) => { const i = here.findIndex((p) => p.name === name), c = live.sides.find((x) => x.name === name)?.colour ?? cols[i]; return c ? <Dot c={c} /> : null; }, ran = tally(sessions, done, people);
    const c = coverFor(done);
    return (
      <main className="app" style={vars}><div className="result">
        <header><span>{m && !shared(done) ? done.athleteName : c.name}</span></header>
        <h1 data-num={(!!m && !whole) || undefined}>{whole ? (champs.length > 1 ? 'A tie' : `${champs[0]} wins`) : m?.big ?? done.ending?.head ?? 'Done'}</h1>
        <p className="lead">{whole ? `${champs.length > 1 ? `${champs.join(' and ')}. ` : match!.byFair ? 'On fair play. ' : ''}${done.athleteName} got ${m!.big}, ${m!.unit}.` : m ? `${m.unit}. ${done.dropped ? 'A pod dropped out, so this one does not count as a best.' : !b ? 'First one on the wall.' : m.v > mark(b)!.v ? `New best, was ${mark(b)!.big}.` : `Your best is ${mark(b)!.big}.`}` : done.ending?.lead}</p>
        {match ? <div className="match">{!whole && <h2>So far</h2>}<ol className="board">{match.rows.map((x) => <li key={x.id}><span>{x.place}</span>{dot(x.name)}{x.name}<em>{x.big}</em>{match.byFair && <b>{x.score}</b>}</li>)}</ol><p>{match.byFair ? 'Fair play: 100 is your own usual, and more is better.' : settings.fair && match.rows.some((x) => isGuest(x.id)) ? 'Fair play needs everyone to have a name, so this goes by the score.' : settings.fair ? `Fair play starts after three goes each. ${match.rows.filter((x) => x.need).map((x) => `${x.name} needs ${x.need} more`).join(', ')}.` : ''}</p></div> : done.ending?.board?.length ? <ol className="board">{done.ending.board.map((x) => <li key={x.name}><span>{x.place}</span>{dot(x.name)}<div className="who-won">{x.name}{x.note && <small>{x.note}</small>}</div><em>{x.big}</em></li>)}</ol> : done.bleep ? <><Spare run={done} /><p className="lead">Time to spare at the beep, level by level</p></> : ft ? <Rounds run={done} /> : <RunPicture run={done} />}
        {ran && <p className="tally">{ran}</p>}
        {done.hunt && shared(done) && <ul className="notes">{notes(done).map((x) => <li key={x}>{x}</li>)}</ul>}
        {!match && m && !shared(done) && <ul className="notes">{f?.score != null && <li>{f.score > 102 ? `${f.score - 100}% better than your usual` : f.score < 98 ? `${100 - f.score}% off your usual` : 'Right on your usual'}</li>}{ft && <li>{ft.cost > 15 ? `Being tired cost you ${s2(ft.cost)} a light` : ft.cost < -15 ? `You got quicker as you went, by ${s2(-ft.cost)} a light` : 'Tired, you were as quick as fresh'}</li>}{done.covered && <li>{distance(done.covered)}</li>}{notes(done).slice(0, ft || done.covered || f?.score != null ? 2 : 3).map((n) => <li key={n}>{n}</li>)}</ul>}
        <footer><button className="go" onClick={() => { runner.dismissFinished(); setFound(null); void start(drill, next ?? here[0]); }}>{next ? `${next.name}, your go` : 'Again'}</button>{done.bleep && knows(drill) && <button className="line" onClick={() => askPods(() => { runner.dismissFinished(); void start(drill, next ?? here[0]); })}>Set pods again</button>}<button className="line" onClick={leave}>Something else</button></footer>
      </div></main>);
  }

  const podsNow = <PodsButton n={pods.length} want={settings.have} busy={!!link.busy} low={!virtual && pods.some((p) => p.battery != null && p.battery < 20)} open={() => setOpen('pods')} />;
  const find = <SearchButton open={() => setOpen('search')} />, head = <header><h2>{tab}</h2><span className="tools">{find}{podsNow}</span></header>, reload = () => { setSessions(loadSessions()); setPeople(loadAthletes()); setMine(loadCustomDrills()); };
  const setting = (name: string, words: string, note: string, tabTo: 'Settings' | 'pods', at: string) => ({ kind: 'Settings' as const, name, words, note, go: () => { if (tabTo === 'pods') { setFold(at); setOpen('pods'); } else { visit('Settings'); setFold(at); setOpen(''); } } });
  const entries: (Entry<() => void> & { kind: 'Play' | 'People' | 'Settings'; note: string; drill?: DrillConfig })[] = open !== 'search' ? [] : [
    ...every.map((d) => { const c = coverOf(d); return { kind: 'Play' as const, name: c.name, words: `${c.line} ${c.zone} ${HINTS[d.work ? 'fresh' : d.mode] ?? ''}`, note: `${c.zone}. ${c.people}`, seat: { min: c.min, max: c.max }, drill: d, go: () => unfold(d) }; }),
    ...people.map((p) => ({ kind: 'People' as const, name: p.name, words: 'history runs records', note: 'See how they are doing', go: () => { visit('History'); setWho(p.id); setOpen(''); } })),
    setting('Sound', 'volume mute quiet caller voice beeps speak loud', 'All sound, the caller and beeps', 'Settings', 'Sound and looks'), setting('Design & skin', 'skin design theme studio telemetry floorplay posters look dark night day colours', 'Pulse Studio, Telemetry, Floorplay or Posters', 'Settings', 'Sound and looks'), setting('Fair play', 'handicap score children usual', 'Score everyone against their own usual', 'Settings', 'Sound and looks'),
    setting('Family code', 'sync share other devices phone tablet', 'See the same runs on every device', 'Settings', 'Other devices'), setting('Keep a copy', 'backup save restore export', 'Save or bring back every run', 'Settings', 'Keep a copy'), setting('Players', 'names add rename remove person age', 'Add, rename or remove people', 'Settings', 'Players'), setting('Updates', 'version install new', 'See if there is a new version', 'Settings', 'Updates'),
    setting('Brightness', 'light dim bright night sunshine', 'How bright the pods are', 'pods', 'Brightness'), setting('Find pods', 'connect bluetooth add battery charge number', 'Connect, number and check charge', 'pods', ''), setting('Measure the room', 'camera distance map metres layout', 'How far apart the pods are', 'pods', 'The room'), setting('Hit check', 'sensitivity force double tap test', 'What a pod can feel', 'pods', 'Hit check'),
  ];
  const playing = seats(drill), filled = playing.slice(here.length), team = inTeams(drill, playing.length) ? sidesFor(drill, playing, settings.team) : null;
  // How these people play this game, said in the game's own words under its name.
  const takes = here.length > playing.length ? `The first ${playing.length} play` : howTheyPlay(drill, playing);
  const whoRow = (inGame?: typeof playing, sides: typeof team = null) => <WhoList key={inGame ? drill.id : 'plans'} all={people} here={here} playing={inGame} setHere={setHere} setAll={setPeople} redraw={again} sides={sides} />;
  const change = (d: DrillConfig) => { if (d.mode === 'bleep') { if (d.room != null) keep({ lane: d.room }); if (d.use) keep({ using: d.use }); } setEdits((e) => ({ ...e, [d.id]: d })); }, normal = (id: string) => setEdits((e) => { const n = { ...e }; delete n[id]; return n; });
  const asMade = (d: DrillConfig) => mine.find((x) => x.id === d.id) ?? PRESET_DRILLS.find((x) => x.id === d.id);
  const shut = () => { setOpen(''); setFold(''); };
  return (
    <FoldAt.Provider value={fold}><main className="app" data-zone={tab} data-poster={poster || undefined} style={poster || tab === 'History' || tab === 'Settings' ? vars : NIGHT}>
      {tab === 'History' ? <HistoryPage key={who} who0={who} sessions={sessions} people={people} first={here[0].id} changed={reload} head={head} />
        : tab === 'Settings' ? <SettingsPage all={people} here={here} setAll={setPeople} setHere={setHere} restored={reload} found={update} redraw={again} pods={() => setOpen('pods')} head={head} />
        : <>
      <div className="top">{poster ? <button className="who" onClick={() => { setPoster(false); setWhy(''); }}><span aria-hidden="true">‹ </span>{zone === 'Train' ? 'All training' : 'All games'}</button> : <h2 className="who">{tab}</h2>}{find}<SoundButton key={String(settings.mute)} />{podsNow}</div>
      {!poster ? <>{update && <button className="news" onClick={() => visit('Settings')}>New version ready. See what’s new</button>}<Shelf skin={currentSkin} zone={zone} drills={drills} total={inZone.length} last={(() => { const l = sessions.find((x) => every.some((d) => d.id === x.drillId.split('~')[0] && coverFor(d).zone === zone)); return l ? inZone.find((d) => d.id === l.drillId.split('~')[0]) ?? null : null; })()} pods={pods.length} here={here} sessions={sessions} keyOf={(d) => variant(d).id} only={narrowed} setOnly={setOnly} openTools={() => setOpen('tools')} go={press} open={(d) => unfold(d)} label={label} pick={pickOne} plans={() => setOpen('plans')} />{err && <p className="toast" role="alert">{err}</p>}</> : <>
      <div className="page-of"><div key={zone} className="deck" ref={deck} tabIndex={0} aria-label={`${zone}. Swipe for more`} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); leap.current = true; show(drills[Math.max(0, Math.min(drills.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1)))].id); } }}
        onScroll={(e) => { const el = e.currentTarget, i = Math.round(el.scrollLeft / (el.children[0] as HTMLElement).offsetWidth); if (i !== at && drills[i]) { setWhy(''); show(drills[i].id); } }}>
        {drills.map((d, i) => { const c = coverOf(d), b = best(sessions, variant(d).id, here[0].id), n = seats(d).length, ds = dials(d, n, pods.length), usual = dials(asMade(d) ?? d, n, pods.length), x = i === at ? ds.slice(0, 3).find((q) => q.key === dial) : undefined; return (
          <article key={d.id} style={{ '--bg': c.bg, '--on': c.ink, '--tint': c.tint, '--deep': c.deep, '--pop': c.pop } as React.CSSProperties} inert={i !== at}>
            <h1>{c.name}</h1>{!((how || x) && i === at) && <><p>{d.mode === 'hot_potato' && pods.length > 1 ? `Hit it to pass it on. ${whose(seats(d), pods.map((p) => p.slot))}.` : c.line}</p>{i === at && takes && <span className="facts">{takes}</span>}{(b || i !== at || !takes) && <span className="facts">{b ? `${here[0].name}'s best ${mark(b)!.big}` : c.people}</span>}{why && i === at && <span className="facts">{why} <button className="text" onClick={pickOne}>Pick another</button></span>}</>}
            {how && i === at ? <HowItPlays key={`${d.id}${d.route}`} drill={d} ink={c.ink === '#ffffff' && settings.look !== 'day'} /> : x ? <div className="choose" role="group" aria-label={x.label}><h2>{x.label}</h2><div>{x.options.map(([v, n]) => <button key={n} aria-pressed={v === x.now} onClick={() => change({ ...d, ...x.set(v as never) })}>{n}</button>)}</div>{x.note && <p>{x.note}</p>}</div> : <svg viewBox="-20 -40 340 340" aria-hidden="true">{c.art}</svg>}
            <div className="tiles">{ds.slice(0, 3).map((q) => <button key={q.key} aria-expanded={x === q} data-changed={usual.some((u) => u.key === q.key && u.now !== q.now) || undefined} onClick={() => { setHow(false); setDial(x === q ? '' : q.key); }}><small>{q.label}</small><b>{shows(q)}</b></button>)}</div>
            <div className="foot"><button className="text" aria-pressed={how} onClick={() => { setDial(''); setHow(!how); }}>{how ? 'Got it' : 'How it plays'}</button>{edits[d.id] && JSON.stringify(ds.map((q) => q.now)) !== JSON.stringify(usual.map((q) => q.now)) && <button className="text" onClick={() => { setDial(''); normal(d.id); }}>Back to normal</button>}{ds.length > 0 && <button className="text" onClick={() => setOpen('rules')}>More</button>}</div>
          </article>); })}
        <i className="end" />
      </div>
      {whoRow(playing, team)}</div>
      {err && <p className="toast" role="alert">{err}</p>}
      <div className="start"><div className="goes"><button className="go" onClick={() => press(drill)}>{label(drill)}</button>{need(drill) <= pods.length && !['quiz_buzzer', 'hot_cold_radar', 'bleep'].includes(drill.mode) && <button className="line" onClick={() => press(drill, true)}>Start on a hit</button>}{knows(drill) && <button className="line" onClick={() => askPods(() => press(drill))}>Set pods again</button>}</div></div></>}
        </>}
      <Tabs now={tab} go={visit} fresh={!!update} />
      {open === 'pods' && <PodsSheet measure={setRoom} pods={pods} link={{ ...link, run: () => void connect(), stop: () => { enoughNow.current = true; } }} redraw={() => { setPods(podManager.getPods()); again(); }} close={shut} />}
      {open === 'rules' && <><RulesSheet drill={drill} pods={pods} people={playing.length} set={change} saved={(d) => { setMine(loadCustomDrills()); setEdits((e) => { const n = { ...e }; delete n[d.id]; delete n[drill.id]; return n; }); setOpen(''); unfold(d); }} close={() => setOpen('')} />{drill.isCustom && <button className="text bin" onClick={() => { setMine(deleteCustomDrill(drill.id)); setOpen(''); }}>Delete {drill.name}</button>}</>}
      {open === 'tools' && <ToolsSheet zone={zone} only={only} setOnly={setOnly} setSort={(x) => keep({ sort: { ...settings.sort, [zone]: x } })} redraw={again} close={() => setOpen('')} />}
      {open === 'search' && <SearchSheet entries={entries} close={() => setOpen('')} />}
      {open === 'plans' && <PlansSheet who={whoRow()} zone={zone} find={preset} all={every} pods={pods.length} people={here.length} own={settings.plans} save={(p) => { keep({ plans: [...settings.plans, p] }); again(); }} drop={(id) => { keep({ plans: settings.plans.filter((p) => p.id !== id) }); again(); }} go={plan} close={() => setOpen('')} />}
    </main></FoldAt.Provider>);
}
