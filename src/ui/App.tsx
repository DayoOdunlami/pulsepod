import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as Shell } from '@capacitor/app';
import { podManager } from '../ble/PodManager';
import type { PodState } from '../ble/types';
import { computeSessionStats, PRESET_DRILLS, type AthleteProfile, type DrillConfig, type HitRecord, type SessionRecord } from '../domain/drills';
import { distance, ending, freshAndTired, notes } from '../domain/story';
import { DrillRunner } from '../engine/DrillRunner';
import { deleteCustomDrill, loadAthletes, loadCustomDrills, loadSessions, saveSession } from '../storage/store';
import { best, coverFor, coverOf, facts, mark, ORDER, s2 } from './covers';
import { HowItPlays } from './HowItPlays';
import { Hunt, Play, whose } from './Play';
import { Rounds, RunPicture } from './RunPicture';
import { keep, say, settings } from './settings';
import { GuideRoom, MeasureRoom, type Layout } from '../measure';
import { saveLayout } from '../storage/store';
import { howFar, standIn } from './room';
import { keepInStep, watch } from '../sync/sync';
import { check, type Update } from './updates';
import { AppButton, SoundButton } from './Quick';
import { AllSheet, AppSheet, PeopleSheet, PodsSheet, RulesSheet } from './Sheets';

const runner = new DrillRunner(podManager), native = Capacitor.isNativePlatform();
type Open = '' | 'app' | 'pods' | 'people' | 'rules' | 'all';
const variant = (d: DrillConfig) => ({ ...d, id: `${d.id}~${d.endCondition === 'time' ? d.durationSec : d.targetHits}x${d.rounds}x${d.simultaneousLights}x${d.lightTimeoutMs}${d.work ? `w${d.restSec}` : ''}${d.route?.length ? `r${d.route.join('.')}` : ''}` });

const huntRun = (d: DrillConfig, f: { pod: PodState; ms: number }[], who: AthleteProfile, virtual: boolean): SessionRecord => {
  const now = Date.now(), total = f.reduce((a, x) => a + x.ms, 0);
  const hits = f.map(({ pod, ms }, i): HitRecord => ({ id: `${now}-${i}`, round: 1, podId: pod.id, podSlot: pod.slot, podName: pod.name, colorId: 'green', outcome: 'hit', reactionMs: ms, hardwareTimed: false, atElapsedMs: f.slice(0, i + 1).reduce((a, x) => a + x.ms, 0) }));
  return { id: `sess-${now.toString(36)}`, drillId: `${d.id}~${f.length}`, drillName: d.name, mode: d.mode, athleteId: who.id, athleteName: who.name, startedAt: now - total, finishedAt: now, podCount: f.length, transportKind: virtual ? 'virtual' : 'capacitor', hits, stats: computeSessionStats(hits) };
};

export function App() {
  const [, redraw] = useState(0), again = () => redraw((n) => n + 1);
  const [pods, setPods] = useState(podManager.getPods()), [live, setLive] = useState(runner.getState());
  const [runs, setSessions] = useState(loadSessions), [people, setPeople] = useState(loadAthletes), [mine, setMine] = useState(loadCustomDrills);
  const [open, setOpen] = useState<Open>(''), [edits, setEdits] = useState<Record<string, DrillConfig>>({}), [onHit, setOnHit] = useState(false);
  const [hunt, setHunt] = useState(false), [room, setRoom] = useState<'new' | Layout | null>(null), [how, setHow] = useState(false), [found, setFound] = useState<SessionRecord | null>(null), [err, setErr] = useState('');
  const [link, setLink] = useState({ busy: '', note: '', good: '', short: false });
  const deck = useRef<HTMLDivElement>(null), saved = useRef(''), linking = useRef(false);

  // Runs remember a name from the day. Show the name people use now.
  const sessions = useMemo(() => runs.map((s) => { const n = people.find((p) => p.id === s.athleteId)?.name; return n && n !== s.athleteName ? { ...s, athleteName: n } : s; }), [runs, people]);
  const drills = useMemo(() => [...mine, ...ORDER.map((m) => PRESET_DRILLS.find((d) => (d.work ? 'fresh' : d.mode) === m)!)].map((d) => edits[d.id] ?? d), [mine, edits]);
  const [at, setAt] = useState(() => Math.max(0, drills.findIndex((d) => d.id === settings.last)));
  const drill = drills[Math.min(at, drills.length - 1)], cover = coverOf(drill);
  const here = useMemo(() => { const h = settings.here.map((i) => people.find((p) => p.id === i)).filter((p) => !!p); return h.length ? h : [people[0]]; }, [people, settings.here]);
  const setHere = (ids: string[]) => { keep({ here: ids }); again(); };
  const virtual = podManager.getTransportKind() === 'virtual', enough = pods.length >= drill.minPods;

  useEffect(() => { const u = [podManager.onPodsChanged(setPods), podManager.onModeChanged(() => again()), runner.subscribe(setLive)]; return () => u.forEach((f) => f()); }, []);
  useEffect(() => { const s = live.finishedSession; if (s && s.id !== saved.current) { saved.current = s.id; record(s); } }, [live.finishedSession]);
  const heard = useRef(live.dropNote);
  useEffect(() => { const n = live.dropNote; if (!n || n === heard.current) return; heard.current = n; say(n.text); if (n.ended) setErr(`${n.text}. Hit it to wake it, then add it from Pods.`); }, [live.dropNote]);
  useEffect(() => { keepInStep(); return watch((_, arrived) => { if (arrived) { setSessions(loadSessions()); setPeople(loadAthletes()); setMine(loadCustomDrills()); } }); }, []);
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => { if (native) void check().then((u) => u.kind === 'ready' && setUpdate(u)); }, []);
  useEffect(() => { document.documentElement.dataset.look = settings.look; });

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

  const start = async (d = drill) => {
    enoughNow.current = true; setErr(''); setHow(false); setFound(null); runner.dismissFinished(); keep({ last: d.id });
    if (podManager.getPods().length < d.minPods) return setOpen('pods');
    if (d.mode === 'hot_cold_radar') return setHunt(true);
    const v = variant(d), n = podManager.getPods().length;
    if (d.mode === 'route' && !d.route?.length) v.targetHits = Math.max(1, Math.round(d.targetHits / n)) * n;
    try { await runner.start({ ...v, soundEnabled: settings.sound, voiceEnabled: settings.voice && d.mode === 'color_hunt' }, { athlete: here[0], startMode: onHit && d.mode !== 'quiz_buzzer' ? 'on_hit' : 'now' }); } catch (e) { setErr((e as Error).message); }
  };
  // Every finished run comes through here: name the winner, save it, say it.
  const record = (s: SessionRecord) => {
    const group = !mark(s) || s.mode === 'hot_cold_radar';
    if (!mark(s)) s.ending = ending(s, live, here.length > 1 ? here.map((p) => p.name) : []) ?? undefined;
    if (group && here.length > 1) s.with = here.map((p) => p.id);
    howFar(s);
    const old = best(loadSessions(), s.drillId, s.athleteId, s.id), r = saveSession(s), m = mark(s); setSessions(r.sessions);
    if (!r.saved) setErr('This phone is full, so that run was not saved. Save a copy from People, then free some space.');
    const aloud = (x: string) => x.replace(/s$/, ' seconds');
    if (!m) return say(s.ending?.head ?? 'Done');
    say(s.dropped ? aloud(m.big) : !old || m.v > mark(old)!.v ? `${aloud(m.big)}. ${old ? 'New best!' : 'Nice start.'}` : `${aloud(m.big)}. Best is ${aloud(mark(old)!.big)}`);
  };
  const jump = (i: number) => { setHow(false); setAt(i); setOpen(''); deck.current?.children[i]?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); };
  const zoneOf = (d: DrillConfig) => (d.isCustom ? 'Yours' : coverFor(d).zone), zones = [...new Set(drills.map(zoneOf))];
  const done = found ?? (live.phase === 'finished' ? live.finishedSession : null);
  const leave = () => { runner.dismissFinished(); setFound(null); };

  useEffect(() => { if (!native) return; const h = Shell.addListener('backButton', () => { if (room) return; if (open) setOpen(''); else if (hunt) setHunt(false); else if (done) leave(); else if (live.phase !== 'idle') void runner.stop(); else void Shell.minimizeApp(); }); return () => { void h.then((x) => x.remove()); }; });
  const vars = { '--bg': cover.bg, '--on': cover.ink, '--tint': cover.tint, '--deep': cover.deep, '--pop': cover.pop } as React.CSSProperties;

  if (room === 'new') return <main className="app"><MeasureRoom pods={pods} onCancel={() => { setRoom(null); setOpen('pods'); }} onDone={(l) => { if (!saveLayout(l)) setErr('This phone is full, so that room was not saved.'); standIn(l); setRoom(null); setOpen('pods'); }} /></main>;
  if (room) return <main className="app"><GuideRoom layout={room} pods={pods} onCancel={() => { setRoom(null); setOpen('pods'); }} onDone={() => { standIn(room); setRoom(null); }} /></main>;
  if (hunt) return <main className="app" style={vars}><Hunt pods={pods} virtual={virtual} onStop={() => setHunt(false)} onDone={(f) => { setHunt(false); const s = huntRun(drill, f, here[0], virtual); setFound(s); record(s); }} /></main>;
  if (live.phase !== 'idle' && !done && live.drill) return <main className="app" style={vars}><Play live={live} runner={runner} pods={pods} virtual={virtual} here={here} /></main>;
  if (done) {
    const m = mark(done), b = m && best(sessions, done.drillId, done.athleteId, done.id), next = m && here.length > 1 ? here[1] : null, ft = freshAndTired(done);
    const c = coverFor(done);
    return (
      <main className="app" style={vars}><div className="result">
        <header><span>{m && done.mode !== 'hot_cold_radar' ? done.athleteName : c.name}</span></header>
        <h1 data-num={!!m || undefined}>{m?.big ?? done.ending?.head ?? 'Done'}</h1>
        <p className="lead">{m ? `${m.unit}. ${done.dropped ? 'A pod dropped out, so this one does not count as a best.' : !b ? 'First one on the wall.' : m.v > mark(b)!.v ? `New best, was ${mark(b)!.big}.` : `Your best is ${mark(b)!.big}.`}` : done.ending?.lead}</p>
        {ft ? <Rounds run={done} /> : <RunPicture run={done} />}
        {m && done.mode !== 'hot_cold_radar' && <ul className="notes">{ft && <li>{ft.cost > 15 ? `Being tired cost you ${s2(ft.cost)} a light` : ft.cost < -15 ? `You got quicker as you went, by ${s2(-ft.cost)} a light` : 'Tired, you were as quick as fresh'}</li>}{done.covered && <li>{distance(done.covered)}</li>}{notes(done).slice(0, ft || done.covered ? 2 : 3).map((n) => <li key={n}>{n}</li>)}</ul>}
        <footer><button className="go" onClick={() => { if (next) keep({ here: [...here.slice(1), here[0]].map((p) => p.id) }); leave(); if (next) { again(); setTimeout(() => document.querySelector<HTMLButtonElement>('.bar .go')?.click(), 0); } else void start(); }}>{next ? `${next.name}, your go` : 'Again'}</button><button className="line" onClick={leave}>Something else</button></footer>
      </div></main>);
  }

  const need = drill.minPods - pods.length;
  return (
    <main className="app" style={vars}>
      <nav aria-label="Kinds of game">{zones.map((z) => <button key={z} aria-current={zoneOf(drill) === z || undefined} onClick={() => jump(drills.findIndex((d) => zoneOf(d) === z))}>{z}</button>)}<button className="every" onClick={() => setOpen('all')} aria-label={`See all ${drills.length}`}>All {drills.length}</button><SoundButton key={String(settings.mute)} /><AppButton open={() => setOpen('app')} fresh={!!update} /></nav>
      <div className="deck" ref={(el) => { if (el && !deck.current) el.scrollLeft = (el.children[0] as HTMLElement).offsetWidth * at; deck.current = el; }} tabIndex={0} aria-label="Games. Swipe for more" onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); jump(Math.max(0, Math.min(drills.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1)))); } }}
        onScroll={(e) => { const el = e.currentTarget, i = Math.round(el.scrollLeft / (el.children[0] as HTMLElement).offsetWidth); if (i !== at && drills[i]) { setAt(i); setHow(false); } }}>
        {drills.map((d, i) => { const c = coverOf(d), b = best(sessions, variant(d).id, here[0].id); return (
          <article key={d.id} style={{ '--bg': c.bg, '--on': c.ink, '--tint': c.tint, '--deep': c.deep, '--pop': c.pop } as React.CSSProperties} inert={i !== at}>
            <h1>{c.name}</h1>{!(how && i === at) && <><p>{d.mode === 'hot_potato' && here.length > 1 && pods.length > 1 ? `Hit it to pass it on. Your pods: ${whose(here, pods.map((p) => p.slot))}.` : c.line}</p><span className="facts">{facts(d)}{b ? `. ${here[0].name}'s best ${mark(b)!.big}` : `. For ${c.people.toLowerCase().replace(/^1/, 'one').replace(/^2/, 'two')}`}</span></>}
            {how && i === at ? <HowItPlays key={`${d.id}${d.route}`} drill={d} ink={c.ink === '#ffffff' && settings.look !== 'day'} /> : <svg viewBox="-20 -40 340 340" aria-hidden="true">{c.art}</svg>}
            <div className="foot"><button className="line" aria-pressed={how} onClick={() => setHow(!how)}>{how ? 'Got it' : 'How it plays'}</button>{!['hot_cold_radar', 'quiz_buzzer'].includes(d.mode) && <button className="line" onClick={() => setOpen('rules')}>Change rules</button>}</div>
          </article>); })}
        <i className="end" />
      </div>
      {err && <p className="toast" role="alert">{err}</p>}
      <div className="bar">
        <button onClick={() => setOpen('pods')} aria-label={`Pods. ${pods.length} ready`}><span className="tray">{pods.slice(0, 8).map((p) => <i key={p.id} data-low={(!virtual && p.battery != null && p.battery < 20) || undefined} />)}{!pods.length && <i className="none" />}</span>{link.busy ? `${pods.length} of ${Math.max(pods.length, settings.have)}` : pods.length ? `${pods.length} pods` : 'Pods'}</button>
        <button className="go" data-wide={!enough || undefined} onClick={() => { if (enough) void start(); else { setOpen('pods'); if (!virtual) void connect(); } }}>{enough ? 'Go' : pods.length ? `Add ${need}` : 'Connect'}</button>
        <button onClick={() => setOpen('people')} aria-label={`People. ${here.map((p) => p.name).join(', ')}`}><span className="faces">{here.slice(0, 3).map((p) => <i key={p.id}>{p.name[0]}</i>)}</span>{here.length > 1 ? `${here.length} here` : here[0].name}</button>
      </div>
      {open === 'pods' && <PodsSheet measure={setRoom} pods={pods} link={{ ...link, run: () => void connect(), stop: () => { enoughNow.current = true; } }} redraw={() => { setPods(podManager.getPods()); again(); }} close={() => setOpen('')} />}
      {open === 'app' && <AppSheet found={update} redraw={again} close={() => setOpen('')} />}
      {open === 'people' && <PeopleSheet all={people} here={here} sessions={sessions} setAll={setPeople} setHere={setHere} restored={() => { setSessions(loadSessions()); setPeople(loadAthletes()); setMine(loadCustomDrills()); }} close={() => setOpen('')} />}
      {open === 'rules' && <><RulesSheet drill={drill} pods={pods} onHit={onHit} setOnHit={setOnHit} set={(d) => setEdits((e) => ({ ...e, [d.id]: d }))} saved={(d) => { setMine(loadCustomDrills()); setEdits((e) => { const n = { ...e }; delete n[d.id]; delete n[drill.id]; return n; }); setOpen(''); setTimeout(() => jump(0), 50); }} close={() => setOpen('')} />{drill.isCustom && <button className="text bin" onClick={() => { setMine(deleteCustomDrill(drill.id)); setOpen(''); }}>Delete {drill.name}</button>}</>}
      {open === 'all' && <AllSheet drills={drills} now={at} go={jump} close={() => setOpen('')} />}
    </main>);
}
