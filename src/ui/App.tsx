import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as Shell } from '@capacitor/app';
import { podManager } from '../ble/PodManager';
import { PRESET_DRILLS, type DrillConfig, type SessionRecord } from '../domain/drills';
import { DrillRunner } from '../engine/DrillRunner';
import { deleteCustomDrill, loadAthletes, loadCustomDrills, loadSessions, saveSession } from '../storage/store';
import { best, COVERS, coverOf, facts, mark, ORDER, s2 } from './covers';
import { Hunt, Play } from './Play';
import { RunPicture } from './RunPicture';
import { keep, say, settings } from './settings';
import { check, type Update } from './updates';
import { AllSheet, PeopleSheet, PodsSheet, RulesSheet } from './Sheets';

const runner = new DrillRunner(podManager), native = Capacitor.isNativePlatform();
type Open = '' | 'pods' | 'people' | 'rules' | 'all';
const variant = (d: DrillConfig) => ({ ...d, id: `${d.id}~${d.endCondition === 'time' ? d.durationSec : d.targetHits}x${d.rounds}x${d.simultaneousLights}x${d.lightTimeoutMs}${d.route?.length ? `r${d.route.join('.')}` : ''}` });

export function App() {
  const [, redraw] = useState(0), again = () => redraw((n) => n + 1);
  const [pods, setPods] = useState(podManager.getPods()), [live, setLive] = useState(runner.getState());
  const [sessions, setSessions] = useState(loadSessions), [people, setPeople] = useState(loadAthletes), [mine, setMine] = useState(loadCustomDrills);
  const [open, setOpen] = useState<Open>(''), [edits, setEdits] = useState<Record<string, DrillConfig>>({}), [onHit, setOnHit] = useState(false);
  const [hunt, setHunt] = useState(false), [found, setFound] = useState<{ n: number; ms: number } | null>(null), [err, setErr] = useState('');
  const [link, setLink] = useState({ busy: '', note: '', good: '' });
  const deck = useRef<HTMLDivElement>(null), saved = useRef(''), linking = useRef(false);

  const drills = useMemo(() => [...mine, ...ORDER.map((m) => PRESET_DRILLS.find((d) => d.mode === m)!)].map((d) => edits[d.id] ?? d), [mine, edits]);
  const [at, setAt] = useState(() => Math.max(0, drills.findIndex((d) => d.id === settings.last)));
  const drill = drills[Math.min(at, drills.length - 1)], cover = coverOf(drill);
  const here = useMemo(() => { const h = settings.here.map((i) => people.find((p) => p.id === i)).filter((p) => !!p); return h.length ? h : [people[0]]; }, [people, settings.here]);
  const setHere = (ids: string[]) => { keep({ here: ids }); again(); };
  const virtual = podManager.getTransportKind() === 'virtual', enough = pods.length >= drill.minPods;

  useEffect(() => { const u = [podManager.onPodsChanged(setPods), podManager.onModeChanged(() => again()), runner.subscribe(setLive)]; return () => u.forEach((f) => f()); }, []);
  useEffect(() => { const s = live.finishedSession; if (s && s.id !== saved.current) { saved.current = s.id; const r = saveSession(s); setSessions(r.sessions); if (!r.saved) setErr('This phone is full, so that run was not saved. Save a copy from People, then free some space.'); announce(s); } }, [live.finishedSession]);
  const heard = useRef(live.dropNote);
  useEffect(() => { const n = live.dropNote; if (!n || n === heard.current) return; heard.current = n; say(n.text); if (n.ended) setErr(`${n.text}. Hit it to wake it, then add it from Pods.`); }, [live.dropNote]);
  const [update, setUpdate] = useState<Update | null>(null);
  useEffect(() => { if (native) void check().then((u) => u.kind === 'ready' && setUpdate(u)); }, []);
  useEffect(() => { document.documentElement.dataset.look = settings.look; });

  // Keep adding pods until no more answer, then watch that they stay.
  const connect = async () => {
    if (linking.current) return; linking.current = true;
    let last = ''; const before = podManager.getPods().length;
    for (let miss = 0; miss < 2 && podManager.getPods().length < 12;) {
      const n = podManager.getPods().length; setLink({ busy: n ? `${n} connected, looking for more` : 'Looking for pods', note: '', good: '' });
      try { await podManager.connectPod(); miss = 0; } catch (e) { last = (e as Error).message; miss += podManager.getPods().length ? 2 : 1; }
    }
    const n = podManager.getPods().length;
    if (n) podManager.reorderPods([...podManager.getOrder().filter((i) => podManager.getPods().some((p) => p.id === i)), ...podManager.getPods().map((p) => p.id).filter((i) => !podManager.getOrder().includes(i))]);
    setLink({ busy: '', note: n ? '' : `No pods answered. ${/found|wake/i.test(last) ? 'Hit each one to wake it and close the BlazePod app.' : last}`, good: n ? `${n} ${n === 1 ? 'pod' : 'pods'} ready.` : '' });
    linking.current = false; again();
    // A pod that was not unlocked properly leaves after about ten seconds. Watch for that without holding anyone up.
    const mine = podManager.getPods().map((p) => p.id);
    if (n > before) setTimeout(() => { const lost = mine.filter((i) => !podManager.getPods().some((p) => p.id === i)).length; if (lost && !linking.current) setLink({ busy: '', good: '', note: `${lost} dropped out. Hit to wake and add again.` }); }, 12000);
  };
  // Known pods connect by themselves when the app opens.
  useEffect(() => { if (native && podManager.getOrder().length) void connect(); }, []);

  const start = async (d = drill) => {
    setErr(''); setFound(null); runner.dismissFinished(); keep({ last: d.id });
    if (podManager.getPods().length < d.minPods) return setOpen('pods');
    if (d.mode === 'hot_cold_radar') return setHunt(true);
    const v = variant(d), n = podManager.getPods().length;
    if (d.mode === 'route' && !d.route?.length) v.targetHits = Math.max(1, Math.round(d.targetHits / n)) * n;
    try { await runner.start({ ...v, soundEnabled: settings.sound, voiceEnabled: settings.voice && d.mode === 'color_hunt' }, { athlete: here[0], startMode: onHit && d.mode !== 'quiz_buzzer' ? 'on_hit' : 'now' }); } catch (e) { setErr((e as Error).message); }
  };
  const announce = (s: SessionRecord) => {
    const m = mark(s), b = best(loadSessions(), s.drillId, s.athleteId, s.id);
    if (s.mode === 'tug_of_war' || s.mode === 'versus_2p') { const w = s.stats.p1Hits === s.stats.p2Hits ? -1 : s.stats.p1Hits > s.stats.p2Hits ? 0 : 1; say(w < 0 ? 'A draw' : `${here[w]?.name ?? ['Cyan', 'Amber'][w]} wins`); }
    else if (m && s.dropped) say(m.big.replace('s', ' seconds'));
    else if (m) say(!b || m.v > mark(b)!.v ? `${m.big.replace('s', ' seconds')}. ${b ? 'New best!' : 'Nice start.'}` : `${m.big.replace('s', ' seconds')}. Best is ${mark(b)!.big.replace('s', '')}`);
    else say('Done');
  };
  const jump = (i: number) => { setAt(i); setOpen(''); deck.current?.children[i]?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); };
  const zoneOf = (d: DrillConfig) => (d.isCustom ? 'Yours' : COVERS[d.mode].zone), zones = [...new Set(drills.map(zoneOf))];
  const done = live.phase === 'finished' && live.finishedSession;
  const leave = () => { runner.dismissFinished(); setFound(null); };

  useEffect(() => { if (!native) return; const h = Shell.addListener('backButton', () => { if (open) setOpen(''); else if (hunt) setHunt(false); else if (done || found) leave(); else if (live.phase !== 'idle') void runner.stop(); else void Shell.minimizeApp(); }); return () => { void h.then((x) => x.remove()); }; });
  const vars = { '--bg': cover.bg, '--on': cover.ink, '--tint': cover.tint, '--deep': cover.deep, '--pop': cover.pop } as React.CSSProperties;

  if (hunt) return <main className="app" style={vars}><Hunt pods={pods} virtual={virtual} onStop={() => setHunt(false)} onDone={(n, ms) => { setHunt(false); setFound({ n, ms }); say(`All found in ${Math.round(ms / 1000)} seconds`); }} /></main>;
  if (live.phase !== 'idle' && !done && live.drill) return <main className="app" style={vars}><Play live={live} runner={runner} pods={pods} virtual={virtual} here={here} /></main>;
  if (done || found) {
    const s = done || null, m = s && mark(s), b = s && best(sessions, s.drillId, s.athleteId, s.id), solo = !!m, next = solo && here.length > 1 ? here[1] : here[0];
    const t = s?.stats, duel = s && (s.mode === 'tug_of_war' || s.mode === 'versus_2p'), win = t ? (t.p1Hits === t.p2Hits ? -1 : t.p1Hits > t.p2Hits ? 0 : 1) : -1;
    const who = (i: number) => here[i]?.name ?? ['Cyan', 'Amber'][i];
    const top = s?.mode === 'quiz_buzzer' ? live.roster.map((p, i) => [here[i]?.name ?? ['Cyan', 'Amber', 'Green', 'Magenta', 'Violet', 'Blue'][i % 6], live.buzzerScores[p.id] ?? 0] as const).filter((x) => x[1]).sort((a, c) => c[1] - a[1]) : [];
    const head = found ? 'Found them' : duel ? (win < 0 ? 'A draw' : `${who(win)} wins`) : top.length ? `${top[0][0]} wins` : m ? m.big : s!.mode === 'hot_potato' ? 'Boom!' : 'Done';
    const slower = t?.fatigueDeltaMs ?? 0;
    return (
      <main className="app" style={vars}><div className="result">
        <header><span>{found || !solo ? cover.name : s!.athleteName}</span></header>
        <h1 data-num={!!m || undefined}>{head}</h1>
        <p className="lead">{found ? `${found.n} ${found.n === 1 ? 'pod' : 'pods'} in ${Math.floor(found.ms / 60000) ? `${Math.floor(found.ms / 60000)} min ` : ''}${Math.round(found.ms / 1000) % 60} seconds` : m ? `${m.unit}. ${s!.dropped ? 'A pod dropped out, so this one does not count as a best.' : !b ? 'First one on the wall.' : m.v > mark(b)!.v ? `New best, was ${mark(b)!.big}.` : `Your best is ${mark(b)!.big}.`}` : duel ? `${t!.p1Hits} to ${t!.p2Hits}` : top.length ? top.map(([n, v]) => `${n} ${v}`).join(', ') : s!.mode === 'hot_potato' ? `Passed ${t!.totalHits} times` : ''}</p>
        {s && <RunPicture run={s} />}
        {t && m && t.avgMs != null && <ul className="notes">{t.leftAvgMs != null && t.rightAvgMs != null && Math.abs(t.leftAvgMs - t.rightAvgMs) > 25 && <li>Your {t.leftAvgMs > t.rightAvgMs ? 'left' : 'right'} side was slower by {s2(Math.abs(t.leftAvgMs - t.rightAvgMs))}</li>}{Math.abs(slower) > 25 && <li>You got {slower > 0 ? 'slower' : 'faster'} by {s2(Math.abs(slower))} in the second half</li>}{t.totalFalseTaps + t.totalMisses > 0 && <li>{t.totalFalseTaps + t.totalMisses} missed or wrong</li>}</ul>}
        <footer><button className="go" onClick={() => { const swap = solo && here.length > 1; if (swap) keep({ here: [...here.slice(1), here[0]].map((p) => p.id) }); leave(); if (swap) { again(); setTimeout(() => document.querySelector<HTMLButtonElement>('.bar .go')?.click(), 0); } else void start(); }}>{solo && here.length > 1 ? `${next.name}, your go` : 'Again'}</button><button className="line" onClick={leave}>Something else</button></footer>
      </div></main>);
  }

  const need = drill.minPods - pods.length;
  return (
    <main className="app" style={vars}>
      <nav aria-label="Kinds of game">{zones.map((z) => <button key={z} aria-current={zoneOf(drill) === z || undefined} onClick={() => jump(drills.findIndex((d) => zoneOf(d) === z))}>{z}</button>)}<button className="every" onClick={() => setOpen('all')}>See all {drills.length}</button></nav>
      <div className="deck" ref={(el) => { if (el && !deck.current) el.scrollLeft = (el.children[0] as HTMLElement).offsetWidth * at; deck.current = el; }} tabIndex={0} aria-label="Games. Swipe for more" onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); jump(Math.max(0, Math.min(drills.length - 1, at + (e.key === 'ArrowRight' ? 1 : -1)))); } }}
        onScroll={(e) => { const el = e.currentTarget, i = Math.round(el.scrollLeft / (el.children[0] as HTMLElement).offsetWidth); if (i !== at && drills[i]) setAt(i); }}>
        {drills.map((d, i) => { const c = coverOf(d), b = best(sessions, variant(d).id, here[0].id); return (
          <article key={d.id} style={{ '--bg': c.bg, '--on': c.ink, '--tint': c.tint, '--deep': c.deep, '--pop': c.pop } as React.CSSProperties} inert={i !== at}>
            <h1>{c.name}</h1><p>{c.line}</p>
            <svg viewBox="-20 -40 340 340" aria-hidden="true">{c.art}</svg>
            <div className="foot"><span>{facts(d)}<br />{b ? `${here[0].name}'s best ${mark(b)!.big}` : `For ${c.people.toLowerCase().replace(/^1/, 'one').replace(/^2/, 'two')}`}</span>{!['hot_cold_radar', 'quiz_buzzer'].includes(d.mode) && <button className="line" onClick={() => setOpen('rules')}>Change rules</button>}</div>
          </article>); })}
        <i className="end" />
      </div>
      {err && <p className="toast" role="alert">{err}</p>}
      <div className="bar">
        <button onClick={() => setOpen('pods')} aria-label={`Pods. ${pods.length} ready${update ? '. Update ready' : ''}`} data-new={!!update || undefined}><span className="tray">{pods.slice(0, 8).map((p) => <i key={p.id} data-low={(!virtual && p.battery != null && p.battery < 20) || undefined} />)}{!pods.length && <i className="none" />}</span>{link.busy ? 'Looking' : pods.length ? `${pods.length} pods` : 'Pods'}</button>
        <button className="go" data-wide={!enough || undefined} onClick={() => { if (enough) void start(); else { setOpen('pods'); if (!virtual) void connect(); } }}>{enough ? 'Go' : pods.length ? `Add ${need}` : 'Connect'}</button>
        <button onClick={() => setOpen('people')} aria-label={`People. ${here.map((p) => p.name).join(', ')}`}><span className="faces">{here.slice(0, 3).map((p) => <i key={p.id}>{p.name[0]}</i>)}</span>{here.length > 1 ? `${here.length} here` : here[0].name}</button>
      </div>
      {open === 'pods' && <PodsSheet pods={pods} found={update} link={{ ...link, run: () => void connect() }} redraw={() => { setPods(podManager.getPods()); again(); }} close={() => setOpen('')} />}
      {open === 'people' && <PeopleSheet all={people} here={here} sessions={sessions} setAll={setPeople} setHere={setHere} restored={() => { setSessions(loadSessions()); setPeople(loadAthletes()); setMine(loadCustomDrills()); }} close={() => setOpen('')} />}
      {open === 'rules' && <><RulesSheet drill={drill} pods={pods} onHit={onHit} setOnHit={setOnHit} set={(d) => setEdits((e) => ({ ...e, [d.id]: d }))} saved={(d) => { setMine(loadCustomDrills()); setEdits((e) => { const n = { ...e }; delete n[d.id]; delete n[drill.id]; return n; }); setOpen(''); setTimeout(() => jump(0), 50); }} close={() => setOpen('')} />{drill.isCustom && <button className="text bin" onClick={() => { setMine(deleteCustomDrill(drill.id)); setOpen(''); }}>Delete {drill.name}</button>}</>}
      {open === 'all' && <AllSheet drills={drills} now={at} go={jump} close={() => setOpen('')} />}
    </main>);
}
