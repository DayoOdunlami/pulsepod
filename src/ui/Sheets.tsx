import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { EditNames } from './Who';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { podManager } from '../ble/PodManager';
import { POD_COLORS } from '../ble/protocol';
import type { PodState } from '../ble/types';
import type { AthleteProfile, DrillConfig } from '../domain/drills';
import { addAthlete, deleteAthlete, deleteLayout, loadLayouts, renameAthlete, restoreBackup, saveCustomDrill } from '../storage/store';
import { saveCopy } from './backup';
import { layoutSpanMetres, RoomMap, type Layout } from '../measure';
import { roomNow, standIn } from './room';
import { FamilyCode } from './FamilyCode';
import { AGES } from '../domain/questions';
import { quizName, readOwn, usable, type Quiz } from '../domain/quiz';
import { coverOf } from './covers';
import { Floor } from './Floor';
import { HitCheck } from './HitCheck';
import { keep, mute, say, settings, type Look } from './settings';
import { check, install, NATIVE_VERSION, VERSION, type Update } from './updates';

export function Sheet({ title, close, children, tall }: { tall?: boolean; title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.focus(); }, []);
  return <div className="veil" onClick={(e) => e.target === e.currentTarget && close()}><div className="sheet" data-tall={tall || undefined} role="dialog" aria-label={title} tabIndex={-1} ref={ref} onKeyDown={(e) => e.key === 'Escape' && close()}><header><h2>{title}</h2><button className="line" onClick={close}>Done</button></header>{children}</div></div>;
}
export const Pick = <T,>({ label, now, options, set }: { label: string; now: T; options: [T, string][]; set: (v: T) => void }) => (
  <fieldset><legend>{label}</legend><div className="picks">{options.map(([v, t]) => <button key={t} aria-pressed={v === now} onClick={() => set(v)}>{t}</button>)}</div></fieldset>);

async function sendLog() {
  const text = [`Lumo ${VERSION}, shell ${NATIVE_VERSION}, ${podManager.getPods().length} of ${settings.have} pods`, ...podManager.getLogs().map((l) => `${new Date(l.at).toISOString().slice(11, 23)} ${l.level} ${l.podId?.slice(-5) ?? ''} ${l.message} ${l.hex ?? ''}`)].join('\n');
  try { if (Capacitor.isNativePlatform()) await Share.share({ title: 'Lumo pod log', text }); else await navigator.clipboard.writeText(text); } catch { /* he closed the share sheet */ }
}

/** Search can point at one folded section, which then opens and comes into view. */
export const FoldAt = createContext('');
export function Fold({ name, now, open, children }: { name: string; now: string; open?: boolean; children: ReactNode }) {
  const at = useContext(FoldAt) === name, ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => { if (at && ref.current) { ref.current.open = true; ref.current.scrollIntoView({ block: 'start' }); } }, [at]);
  return <details className="fold" ref={ref} open={open || at || undefined}><summary><b>{name}</b><span>{now}</span></summary>{children}</details>;
}

function Rooms({ pods, measure, redraw, pretend }: { pods: PodState[]; measure: (r: 'new' | Layout) => void; redraw: () => void; pretend: boolean }) {
  const rooms = loadLayouts(), here = roomNow(), fits = (l: Layout) => pods.every((p) => l.pods.some((q) => q.id === p.id));
  return (
    <>
      {pretend ? <p>Switch to real pods to measure your room.</p> : <><p>{here ? `Playing in ${here.name}. Runs show how far and how fast you go, until you close the app or move the pods.` : 'Walk round with the camera once, and runs will show how far and how fast you go.'}</p>
        <div className="pair"><button className="line" onClick={() => measure('new')}>Measure the room</button>{here && <button className="line" onClick={() => { standIn(null); redraw(); }}>Pods have moved</button>}</div></>}
      {here && <RoomMap key={here.id} layout={here} />}
      {rooms.length > 0 && <ul className="rows">{rooms.map((l) => <li key={l.id}><span>{l.name}<small>{l.pods.length} pods, {layoutSpanMetres(l).toFixed(1)} m across</small></span>{!pretend && <button className="text" onClick={() => measure(l)}>Set up</button>}{fits(l) && here?.id !== l.id && <button className="text" onClick={() => { standIn(l); redraw(); }}>Use</button>}<button className="text" onClick={() => { deleteLayout(l.id); if (here?.id === l.id) standIn(null); redraw(); }}>Remove</button></li>)}</ul>}</>);
}

export interface Linking { busy: string; note: string; good: string; short: boolean; run: () => void; stop: () => void }
export function PodsSheet({ pods, link, measure, redraw, close }: { measure: (r: 'new' | Layout) => void; pods: PodState[]; link: Linking; redraw: () => void; close: () => void }) {
  const [seq, setSeq] = useState<string[] | null>(null), [tested, setTested] = useState<Record<string, boolean>>({}), [bright, setBright] = useState(podManager.getBrightness());
  const virtual = podManager.getTransportKind() === 'virtual', native = Capacitor.isNativePlatform();
  const seqRef = useRef(seq); seqRef.current = seq;
  useEffect(() => podManager.onTap((e) => {
    setTested((t) => ({ ...t, [e.podId]: true }));
    const s = seqRef.current;
    if (!s) { void podManager.setColor(e.podId, POD_COLORS.green.rgb, 'green', false); setTimeout(() => void podManager.turnOff(e.podId), 250); return; }
    if (s.includes(e.podId)) return;
    const next = [...s, e.podId]; seqRef.current = next; say(String(next.length)); void podManager.setColor(e.podId, POD_COLORS.green.rgb, 'green', false);
    if (next.length < podManager.getPods().length) return setSeq(next);
    keep({ spots: {} }); podManager.reorderPods([...next, ...podManager.missing()]); standIn(null); setSeq(null); setTimeout(() => void podManager.turnOffAll(), 700); redraw();
  }), []);
  const flash = (id: string) => { void podManager.setColor(id, POD_COLORS.white.rgb, 'white', false); setTimeout(() => void podManager.turnOff(id), 900); };
  const number = () => { setSeq([]); say('Hit them in order, left to right'); for (const p of pods) void podManager.setColor(p.id, POD_COLORS.white.rgb, 'white', false); };
  const low = pods.filter((p) => p.battery != null && p.battery < 20 && !virtual);
  return (
    <Sheet title="Pods" close={() => { void podManager.turnOffAll(); close(); }}>
      {!virtual && <>{link.busy ? <><p className="seek" role="status">{link.busy}</p><button className="line wide" onClick={link.stop}>Stop looking</button></> : <button className="go" onClick={link.run}>{pods.length >= settings.have ? 'Add more pods' : pods.length ? 'Find the rest' : 'Find my pods'}</button>}{link.note && <p className="bad" role="alert">{link.note}</p>}{link.good && <p className="good" role="status">{link.good}</p>}
        {!pods.length && !link.busy && <p>Wake them with a hit, or by putting them on the charger.</p>}
        {link.short && !link.busy && <button className="text" onClick={() => void sendLog()}>Send the search log</button>}
        <Pick label="How many pods have you got?" now={settings.have} options={[[2, '2'], [3, '3'], [4, '4'], [6, '6'], [8, '8'], [12, '12']]} set={(have) => { keep({ have }); redraw(); }} /></>}
      {virtual && <><p>You are playing with pretend pods. Tap them on the screen.</p><Pick label="How many?" now={pods.length} options={[[3, '3'], [4, '4'], [6, '6'], [8, '8']]} set={(n) => podManager.setVirtualPodCount(n)} /></>}
      {pods.length > 0 && <>
        <h3>On the floor</h3>
        <p>{seq ? `Hit pod ${seq.length + 1} of ${pods.length}. Go left to right.` : 'Drag them to match your room. Hit one to test it.'}</p>
        {seq ? <Floor pods={pods} /> : <Floor pods={pods} onDrag={(id, x, y) => { keep({ spots: { ...settings.spots, [id]: [x, y] } }); redraw(); }} />}
        <div className="pair"><button className="line" onClick={seq ? () => { setSeq(null); void podManager.turnOffAll(); } : number}>{seq ? 'Cancel' : 'Number them'}</button><button className="line" onClick={() => pods.forEach((p) => flash(p.id))}>Light them all</button></div>
        {low.length > 0 && <p className="bad">Charge soon: {low.map((p) => p.name).join(', ')}.</p>}
        <ul className="rows">{pods.map((p) => <li key={p.id}><b>{p.slot}</b><span>{p.battery != null && !virtual ? `${p.battery}% charge` : 'Connected'}{tested[p.id] && <small>Hits work</small>}</span><button className="text" onClick={() => flash(p.id)}>Flash</button>{!virtual && <button className="text" onClick={() => void podManager.forgetPod(p.id)}>Forget</button>}</li>)}</ul>
      </>}
      {!virtual && podManager.missing().length > 0 && <ul className="rows">{podManager.missing().map((id) => <li key={id}><b aria-hidden="true">?</b><span>Asleep. Hit it to wake it.</span><button className="text" onClick={() => { void podManager.forgetPod(id); redraw(); }}>Forget</button></li>)}</ul>}
      {pods.length > 1 && <Fold name="The room" now={roomNow()?.name ?? 'Not measured'} open={!!roomNow()}><Rooms pods={pods} measure={measure} redraw={redraw} pretend={native && virtual} /></Fold>}
      {pods.length > 0 && <Fold name="Brightness" now={{ 0.35: 'Night', 0.7: 'Indoors', 1: 'Sunshine' }[bright] ?? ''}><Pick label="How bright?" now={bright} options={[[0.35, 'Night'], [0.7, 'Indoors'], [1, 'Sunshine']]} set={(v) => { podManager.setBrightness(v); setBright(v); pods.forEach((p) => flash(p.id)); }} /></Fold>}
      {pods.length > 0 && !(native && virtual) && <Fold name="Hit check" now="What a pod can feel"><HitCheck pods={pods} />{!virtual && <button className="text" onClick={() => void sendLog()}>Send the pod log</button>}</Fold>}
      {native && <button className="text" onClick={() => { void podManager.setTransportKind(virtual ? 'capacitor' : 'virtual'); }}>{virtual ? 'Use real pods' : 'Practise with pretend pods'}</button>}
    </Sheet>);
}

/** Everything you set once and forget. Who is playing is chosen inside each game. */
export function SettingsPage({ all, here, setAll, setHere, restored, found, redraw, pods, head }: { all: AthleteProfile[]; here: AthleteProfile[]; setAll: (a: AthleteProfile[]) => void; setHere: (ids: string[]) => void; restored: () => void; found: Update | null; redraw: () => void; pods: () => void; head: ReactNode }) {
  const [kept, setKept] = useState(''), [up, setUp] = useState<Update | null>(found), [pct, setPct] = useState<number | null>(null), [err, setErr] = useState('');
  const native = Capacitor.isNativePlatform();
  useEffect(() => { if (found) setUp(found); }, [found]);
  const updates = <>
      {!native ? <p>Version {VERSION}. The Android app updates from here with one press.</p> : up?.kind === 'ready'
        ? <><p>{up.notes}</p><button className="go" disabled={pct != null} onClick={async () => { setPct(0); setErr(''); try { await install(up, setPct); } catch (e) { setErr(`That did not install, so you are still on the old version. ${(e as Error).message ?? e}`); setPct(null); } }}>{pct == null ? 'Install update' : `Installing ${Math.round(pct)}%`}</button></>
        : <><p>Version {VERSION}. {up?.kind === 'none' && 'You have the latest.'}{up?.kind === 'off' && 'Updates are not switched on yet.'}{up?.kind === 'offline' && 'Could not check. Try again when you are online.'}{up?.kind === 'native' && 'This one needs a fresh install. Ask Dayo for the new file.'}</p><button className="line" onClick={async () => setUp(await check())}>Check for updates</button></>}
      {err && <p className="bad" role="alert">{err}</p>}
  </>;
  return (
    <section className="sheet page" aria-label="Settings">{head}
      {up?.kind === 'ready' && <div className="fresh"><h3>New version</h3>{updates}</div>}
      <div className="folds">
        <Fold name="Players" now={all.length === 1 ? all[0].name : `${all.length} people`}><p>Pick who is playing inside each game. Here you add, rename or remove people for good.</p><EditNames all={all} here={here} setHere={setHere} setAll={setAll} remove={deleteAthlete} /></Fold>
        <Fold name="Sound and looks" now={settings.mute ? 'Sound off' : 'Sound on'}>
      <Pick label="All sound" now={!settings.mute} options={[[true, 'On'], [false, 'Off']]} set={(on) => { mute(!on); redraw(); }} />
      {!settings.mute && <><Pick label="Caller" now={settings.voice} options={[[true, 'Speaks'], [false, 'Quiet']]} set={(voice) => { keep({ voice }); redraw(); if (voice) say('Hello'); }} />
        <Pick label="Beeps" now={settings.sound} options={[[true, 'On'], [false, 'Off']]} set={(sound) => { keep({ sound }); redraw(); }} /></>}
      <Pick label="Colours" now={settings.look} options={[['posters', 'Posters'], ['night', 'Night'], ['day', 'Day']] as [Look, string][]} set={(look) => { keep({ look }); redraw(); }} />
      <Pick label="Fair play" now={settings.fair} options={[[true, 'On'], [false, 'Off']]} set={(fair) => { keep({ fair }); redraw(); }} />
      <p>Everyone is scored against their own usual, so children can beat grown ups. It starts once each person has played a game three times.</p>
          <button className="line wide" onClick={pods}>Pod settings</button></Fold>
        <Fold name="Other devices" now="Family code"><FamilyCode /></Fold>
        <Fold name="Keep a copy" now="Save or bring back">
      <p>A file with every run in it, to keep somewhere safe.</p>
      <div className="pair"><button className="line" onClick={() => void saveCopy().then(setKept)}>Save a copy</button><label className="line file">Bring a copy back<input type="file" accept="application/json,.json" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const r = restoreBackup(await f.text()); restored(); setKept(r.runs + r.people + r.games ? `Added ${r.runs} ${r.runs === 1 ? 'run' : 'runs'}, ${r.people} ${r.people === 1 ? 'person' : 'people'} and ${r.games} of your own games.` : 'You already have everything in that copy.'); } catch (x) { setKept((x as Error).message); } }} /></label></div>
      {kept && <p className="good" role="status">{kept}</p>}
        </Fold>
        {up?.kind !== 'ready' && <Fold name="Updates" now={VERSION}>{updates}</Fold>}
      </div>
    </section>);
}

export function RulesSheet({ drill, pods, onHit, set, setOnHit, saved, close }: { drill: DrillConfig; pods: PodState[]; onHit: boolean; set: (d: DrillConfig) => void; setOnHit: (v: boolean) => void; saved: (d: DrillConfig) => void; close: () => void }) {
  const p = (x: Partial<DrillConfig>) => set({ ...drill, ...x }), m = drill.mode, timed = ['speed_reflex', 'go_no_go', 'home_base', 'versus_2p'].includes(m), route = drill.route ?? [];
  return (
    <Sheet title={coverOf(drill).name} close={close}>
      <p>{coverOf(drill).line}</p>
      {drill.work && <><Pick label="Work for" now={drill.restSec} options={[[30, '30s'], [60, '60s'], [90, '90s'], [120, '2 min']]} set={(restSec) => p({ restSec })} /><Pick label="Rounds" now={drill.rounds} options={[[3, '3'], [5, '5'], [8, '8']]} set={(rounds) => p({ rounds })} /><Pick label="Lights for" now={drill.durationSec} options={[[15, '15s'], [20, '20s'], [30, '30s']]} set={(durationSec) => p({ durationSec })} /><p>Do whatever work you like between rounds: row, burpees, sled. The first round is you fresh.</p></>}
      {timed && !drill.work && <Pick label="How long?" now={drill.endCondition === 'time' ? drill.durationSec : 0} options={[[15, '15s'], [30, '30s'], [45, '45s'], [60, '60s'], [120, '2 min']]} set={(durationSec) => p({ durationSec, endCondition: 'time' })} />}
      {m === 'color_hunt' && <Pick label="How many?" now={drill.targetHits} options={[[8, '8'], [15, '15'], [25, '25']]} set={(targetHits) => p({ targetHits })} />}
      {m === 'route' && <><fieldset><legend>The order</legend><p>{route.length ? route.join(', then ') : 'Straight through, first pod to last. Tap below to make your own.'}</p><div className="picks">{pods.map((_, i) => <button key={i} onClick={() => p({ route: [...route, i + 1], targetHits: (route.length + 1) * 3 })}>{i + 1}</button>)}{route.length > 0 && <button onClick={() => p({ route: [], targetHits: pods.length * 3 })}>Clear</button>}</div></fieldset>
        <Pick label="Laps" now={drill.targetHits / (route.length || pods.length || 6)} options={[[1, '1'], [3, '3'], [5, '5'], [10, '10']]} set={(n) => p({ targetHits: n * (route.length || pods.length || 6) })} /></>}
      {m === 'hot_potato' && <><Pick label="Lights" now={drill.potato ?? 'heat'} options={[['heat', 'Heats up'], ['own', 'Your own colours'], ['blind', 'No warning']]} set={(potato) => p({ potato: potato as DrillConfig['potato'] })} /><p>{drill.potato === 'own' ? 'Each pod lights in the colour of whoever looks after it. Listen for the ticking to speed up.' : drill.potato === 'blind' ? 'One colour and a steady tick. The first you know is the flash.' : 'Blue, then amber, then red as it gets close to blowing.'}</p></>}
      {m === 'hot_cold_radar' && <><Pick label="Hidden pods" now={!!drill.glow} options={[[false, 'Stay dark'], [true, 'Light up']]} set={(glow) => p({ glow })} /><p>{drill.glow ? 'The pod you are after glows: dim blue when you are far, bright red when you are close.' : 'No lights, so only the phone helps. Stuck? Press Give us a flash.'}</p></>}
      {['speed_reflex', 'home_base', 'go_no_go', 'all_out', 'hot_potato', 'route'].includes(m) && !drill.work && <Pick label="Rounds" now={drill.rounds} options={[[1, '1'], [2, '2'], [3, '3'], [5, '5']]} set={(rounds) => p({ rounds })} />}
      {drill.rounds > 1 && !drill.work && m !== 'hot_potato' && <Pick label="Rest between" now={drill.restSec} options={[[8, '8s'], [15, '15s'], [30, '30s'], [60, '60s']]} set={(restSec) => p({ restSec })} />}
      {m === 'speed_reflex' && <Pick label="Lit at once" now={drill.simultaneousLights} options={[[1, '1'], [2, '2'], [3, '3']]} set={(simultaneousLights) => p({ simultaneousLights })} />}
      {m === 'speed_reflex' && <Pick label="Light goes out" now={drill.transition === 'hit' ? 0 : drill.lightTimeoutMs} options={[[0, 'When hit'], [1500, 'After 1.5s'], [3000, 'After 3s']]} set={(v) => p(v ? { transition: 'hit_or_timeout', lightTimeoutMs: v } : { transition: 'hit' })} />}
      {['speed_reflex', 'route', 'go_no_go'].includes(m) && <Pick label="Pause before the next" now={drill.delayMaxMs} options={[[0, 'None'], [420, 'Short'], [2000, 'Surprise me']]} set={(v) => p({ delayMinMs: v ? 120 : 0, delayMaxMs: v })} />}
      {m === 'go_no_go' && <Pick label="How many reds?" now={drill.distractorChance} options={[[0.2, 'Few'], [0.35, 'Some'], [0.55, 'Lots']]} set={(distractorChance) => p({ distractorChance })} />}
      {m === 'quiz_pods' && <QuizRules quiz={drill.quiz ?? { kind: 'times' }} set={(quiz) => p({ quiz })} />}
      {m === 'quiz_pods' && <Pick label="How many questions?" now={drill.targetHits} options={[[5, '5'], [10, '10'], [20, '20']]} set={(targetHits) => p({ targetHits })} />}
      {m === 'survival' && <Pick label="Starting pace" now={drill.lightTimeoutMs} options={[[3000, 'Gentle'], [1900, 'Quick'], [1300, 'Brutal']]} set={(lightTimeoutMs) => p({ lightTimeoutMs })} />}
      {!['hot_cold_radar', 'quiz_buzzer'].includes(m) && <Pick label="Start" now={onHit} options={[[false, 'Three, two, one'], [true, 'When a pod is hit']]} set={setOnHit} />}
      <form onSubmit={(e) => { e.preventDefault(); const n = String(new FormData(e.currentTarget).get('n')).trim(); if (!n) return; const d = { ...drill, id: drill.isCustom ? drill.id : `custom-${Date.now().toString(36)}`, name: n, isCustom: true }; saveCustomDrill(d); saved(d); }}><input name="n" maxLength={18} defaultValue={drill.isCustom ? drill.name : ''} placeholder="Name it to keep it" aria-label="Name it to keep it" autoComplete="off" /><button className="line">Save</button></form>
    </Sheet>);
}

function QuizRules({ quiz, set }: { quiz: Quiz; set: (q: Quiz) => void }) {
  const tables = quiz.tables ?? [2, 5, 10], [text, setText] = useState((quiz.own ?? []).map((x) => `${x.q} = ${x.a}`).join('\n')), own = readOwn(text);
  return <>
    <Pick<Quiz['kind']> label="Ask about" now={quiz.kind} options={[['mix', 'A mix'], ['know', 'General knowledge'], ['times', 'Times tables'], ['sums', 'Adding and taking away'], ['spelling', 'Spelling'], ['own', 'Our own']]} set={(kind) => set({ ...quiz, kind: kind as Quiz['kind'] })} />
    {(quiz.kind === 'mix' || quiz.kind === 'know') && <><Pick label="Questions for" now={quiz.age ?? ''} options={[['', quiz.together ? 'The youngest' : 'Each person’s age'], ...AGES]} set={(age) => set({ ...quiz, age: (age || undefined) as Quiz['age'] })} /><p>{quiz.kind === 'mix' ? 'Colours and animals for little ones, up to general knowledge for grown ups, with a bit of maths.' : 'No maths.'} Set ages under Add, next to the names.</p></>}
    <Pick label="How do you play?" now={!!quiz.together} options={[[false, 'Take turns'], [true, 'All together']]} set={(together) => set({ ...quiz, together })} /><p>{quiz.together ? 'One go for the whole team, and one score.' : 'Everyone gets a go of their own, and the most right wins.'}</p>
    {quiz.kind === 'times' && <fieldset><legend>Which tables?</legend><div className="picks">{Array.from({ length: 11 }, (_, i) => i + 2).map((n) => <button key={n} aria-pressed={tables.includes(n)} onClick={() => { const next = tables.includes(n) ? tables.filter((x) => x !== n) : [...tables, n].sort((a, b) => a - b); if (next.length) set({ ...quiz, tables: next }); }}>{n}</button>)}</div></fieldset>}
    {quiz.kind === 'sums' && <Pick label="Up to" now={quiz.top ?? 20} options={[[10, '10'], [20, '20'], [50, '50'], [100, '100']]} set={(top) => set({ ...quiz, top })} />}
    {quiz.kind === 'spelling' && <><Pick label="Which words?" now={!!quiz.hard} options={[[false, 'Everyday'], [true, 'Harder']]} set={(hard) => set({ ...quiz, hard })} /><p>It says the word. Look at the phone to see the spellings.</p></>}
    {quiz.kind === 'own' && <><label><b>One on each line, with an equals sign</b><textarea rows={5} value={text} placeholder={'Capital of France = Paris\nCapital of Spain = Madrid'} onChange={(e) => { setText(e.target.value); set({ ...quiz, own: readOwn(e.target.value) }); }} /></label><p className={usable(own) ? 'good' : ''}>{usable(own) ? `${own.length} questions. Name it below to keep it. The wrong answers come from your other lines.` : 'Add at least two with different answers. Until then it asks times tables.'}</p></>}
    <p>Now asking: {quizName(quiz)}.</p></>;
}
