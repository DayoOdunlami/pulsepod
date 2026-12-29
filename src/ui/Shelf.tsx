import { useState, type CSSProperties, type ReactNode } from 'react';
import type { AthleteProfile, DrillConfig, SessionRecord } from '../domain/drills';
import { search, type Entry, type Sort } from '../domain/find';
import { fit, minutes, PLANS, type Plan } from '../domain/plan';
import { week } from '../domain/history';
import { best, coverFor, coverOf, facts, mark } from './covers';
import { settings, type Skin } from './settings';
import { Pick, Sheet } from './Sheets';

export const skin = (d: DrillConfig) => { const c = coverOf(d); return { '--bg': c.bg, '--on': c.ink, '--tint': c.tint, '--deep': c.deep, '--ground': c.bg, '--ink': c.ink, '--pop': c.pop } as CSSProperties; };
export const SORTS: [Sort, string][] = [['standard', 'Standard'], ['most', 'Most played'], ['rested', 'Not played lately']];
export const FOR: [number, string][] = [[0, 'Any number'], [1, 'One'], [2, 'Two'], [3, 'Three or more']];

/** The front page of Train and Games: last game first, then everything there is. */
export function Shelf({ skin: activeSkin, zone, drills, total, last, pods, here, sessions, keyOf, only, setOnly, openTools, go, open, label, pick, plans }: {
  skin: Skin; zone: 'Train' | 'Games'; drills: DrillConfig[]; total: number; last: DrillConfig | null; pods: number; here: AthleteProfile[]; sessions: SessionRecord[]; keyOf: (d: DrillConfig) => string; only: number; setOnly: (n: number) => void;
  openTools: () => void; go: (d: DrillConfig) => void; open: (d: DrillConfig) => void; label: (d: DrillConfig) => string; pick: () => void; plans: () => void;
}) {
  const mine = (d: DrillConfig) => best(sessions, keyOf(d), here[0].id), sort = settings.sort[zone] ?? 'standard';
  const featured = last ?? drills[0] ?? null;
  const lb = featured && mine(featured);
  const w = week(sessions.filter((s) => s.athleteId === here[0].id || s.with?.includes(here[0].id)));
  const ringPct = Math.min(1, w.runs / 5);
  const circ = 2 * Math.PI * 34;

  return (
    <section className="shelf" aria-label={zone}>
      {activeSkin === 'telemetry' && featured && (
        <div className="focus-card" style={skin(featured)}>
          <div className="focus-head">
            <span>IN FOCUS // {zone.toUpperCase()}</span>
            <span>{String(pods || settings.have).padStart(2, '0')} PODS</span>
          </div>
          <div className="focus-body">
            <div className="focus-ring" aria-label={`${w.runs} runs this week`}>
              <svg viewBox="0 0 84 84" aria-hidden="true">
                <circle cx="42" cy="42" r="34" fill="none" stroke="var(--s-line)" strokeWidth="6" />
                <circle cx="42" cy="42" r="34" fill="none" stroke="var(--s-action)" strokeWidth="6" strokeLinecap="butt"
                  strokeDasharray={circ} strokeDashoffset={circ * (1 - Math.max(0.08, ringPct))} transform="rotate(-90 42 42)" />
              </svg>
              <div><b>{lb ? mark(lb)!.big : w.runs}</b><small>{lb ? 'BEST' : 'WEEK'}</small></div>
            </div>
            <button className="focus-info" onClick={() => open(featured)} aria-label={`${coverOf(featured).name}. Open`}>
              <small>{last ? 'LAST SESSION' : 'NEXT UP'}</small>
              <b>{coverOf(featured).name}</b>
              <span>{facts(featured)}</span>
            </button>
          </div>
          <div className="focus-stats">
            <div><small>WEEK RUNS</small><b>{w.runs}</b></div>
            <div><small>LIGHTS HIT</small><b>{w.lights}</b></div>
            <div><small>PLAYERS</small><b>{here.length}</b></div>
          </div>
          <button className="go" onClick={() => go(featured)}>{label(featured)}</button>
        </div>
      )}
      {activeSkin !== 'telemetry' && featured && (
        <div className="last" style={skin(featured)}>
          <button className="face" onClick={() => open(featured)} aria-label={`${coverOf(featured).name}. Open`}>
            <span className="face-kicker">{last ? 'Last played' : 'Ready to start'}</span>
            <b>{coverOf(featured).name}</b>
            <span className="face-sub">{lb ? `${here[0].name}’s best ${mark(lb)!.big}` : facts(featured)}</span>
            <span className="face-art"><svg viewBox="-10 -10 320 320" aria-hidden="true">{coverOf(featured).art}</svg></span>
          </button>
          <button className="go" onClick={() => go(featured)}>{label(featured)}</button>
        </div>
      )}
      <div className="pair"><button className="line" onClick={pick}>{here.length > 1 ? 'Pick for us' : 'Pick for me'}</button><button className="line" onClick={plans}>{zone === 'Train' ? 'Workouts' : 'Sessions'}</button></div>
      <div className="shelf-head"><h2>{zone === 'Train' ? 'All training' : 'All games'}</h2>
        {only > 0 && <button className="chip" onClick={() => setOnly(0)} aria-label="Show every number of players">For {FOR[only][1].toLowerCase()} <i aria-hidden="true">×</i></button>}
        <button className="text" onClick={openTools}>{only > 0 ? 'Change' : sort === 'standard' ? (zone === 'Games' ? 'Sort and filter' : 'Sort') : SORTS.find((s) => s[0] === sort)![1]}</button></div>
      {only === 0 && zone === 'Games' && here.length > 1 && drills.length === total && <button className="hint" onClick={() => setOnly(Math.min(3, here.length))}>{here.length} of you are playing. Show games for {here.length === 2 ? 'two' : 'three or more'}</button>}
      <div className="grid">{drills.map((d, idx) => { const c = coverOf(d), b = mine(d), short = pods > 0 && pods < d.minPods; return (
        <button key={d.id} style={skin(d)} onClick={() => open(d)}>
          <span className="card-art"><svg viewBox="-10 -10 320 320" aria-hidden="true">{c.art}</svg></span>
          <span className="card-copy">
            <span className="card-tag">{String(idx + 1).padStart(2, '0')} · {d.minPods}+ PODS</span>
            <b>{c.name}</b>
            <span className="card-sub">{short ? `Needs ${d.minPods} pods` : b ? `Best ${mark(b)!.big}` : zone === 'Games' ? c.people : facts(d)}</span>
            <span className="card-line">{c.line}</span>
          </span>
        </button>); })}</div>
      {!drills.length && <p>Nothing here for {FOR[only][1].toLowerCase()}. <button className="text" onClick={() => setOnly(0)}>Show them all</button></p>}
    </section>);
}

export function ToolsSheet({ zone, only, setOnly, redraw, setSort, close }: { zone: 'Train' | 'Games'; only: number; setOnly: (n: number) => void; setSort: (s: Sort) => void; redraw: () => void; close: () => void }) {
  return (
    <Sheet title={zone === 'Games' ? 'Sort and filter' : 'Sort'} close={close}>
      <Pick label="Order by" now={settings.sort[zone] ?? 'standard'} options={SORTS} set={(s) => { setSort(s); redraw(); }} />
      <p>Most played goes by whoever is playing now.</p>
      {zone === 'Games' ? <Pick label="How many players?" now={only} options={FOR} set={setOnly} /> : <p>Training is one at a time, taking turns, so any number can join in.</p>}
    </Sheet>);
}

/** One box for games, training, people and settings, from every tab. */
export function SearchSheet({ entries, close }: { entries: (Entry<() => void> & { kind: 'Play' | 'People' | 'Settings'; note: string; drill?: DrillConfig })[]; close: () => void }) {
  const [text, setText] = useState(''), got = search(entries, text) as typeof entries, groups: ReactNode[] = [];
  for (const kind of ['Play', 'People', 'Settings'] as const) {
    const some = got.filter((e) => e.kind === kind); if (!some.length) continue;
    groups.push(<div key={kind}><h3>{kind}</h3><ul className="rows">{some.slice(0, 8).map((e) => <li key={e.name}><button className="row" onClick={e.go}><i style={{ background: e.drill ? coverFor(e.drill).bg : 'var(--s-ink)' }} /><span>{e.name}<em>{e.note}</em></span></button></li>)}</ul></div>);
  }
  return (
    <Sheet title="Search" tall close={close}>
      <form onSubmit={(e) => { e.preventDefault(); got[0]?.go(); }}><input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="A game, a name or a setting" aria-label="Search" autoComplete="off" autoCorrect="off" enterKeyHint="go" /></form>
      {!text.trim() ? <><p>Try one of these.</p><div className="picks">{['Two players', 'Memory', 'Brightness', 'Family code'].map((t) => <button key={t} onClick={() => setText(t)}>{t}</button>)}</div></> : got.length ? groups : <p>Nothing matches “{text.trim()}”. Try fewer letters.</p>}
    </Sheet>);
}

/** Choose a session, or make one by tapping games in order. */
export function PlansSheet({ zone, find, all, pods, people, own, save, drop, go, close, who }: { who: ReactNode; zone: 'Train' | 'Games'; find: (id: string) => DrillConfig | undefined; all: DrillConfig[]; pods: number; people: number; own: Plan[]; save: (p: Plan) => void; drop: (id: string) => void; go: (p: Plan) => void; close: () => void }) {
  const [make, setMake] = useState<string[] | null>(null), n = zone === 'Train' ? 1 : people;
  if (make) return (
    <Sheet title="Make your own" close={() => setMake(null)}>
      <p>Tap games in the order you want them.</p>
      <div className="grid">{all.filter((d) => d.mode !== 'hot_cold_radar').map((d) => { const at = make.flatMap((id, i) => (id === d.id ? [i + 1] : [])); return <button key={d.id} style={skin(d)} aria-label={`Add ${coverOf(d).name}`} onClick={() => make.length < 8 && setMake([...make, d.id])}><b>{coverOf(d).name}</b><span>{at.length ? `Number ${at.join(' and ')}` : facts(d)}</span></button>; })}</div>
      {make.length > 0 && <button className="text" onClick={() => setMake(make.slice(0, -1))}>Take the last one off</button>}
      <form onSubmit={(e) => { e.preventDefault(); const name = String(new FormData(e.currentTarget).get('n')).trim(); if (!name || make.length < 2) return; save({ id: `own-${Date.now().toString(36)}`, name, line: '', zone, min: 1, max: 9, own: true, steps: make.map((drill) => ({ drill })) }); setMake(null); }}><input name="n" maxLength={18} placeholder="Name it" aria-label="Name it" autoComplete="off" /><button className="line" disabled={make.length < 2}>Save</button></form>
    </Sheet>);
  return (
    <Sheet title={zone === 'Train' ? 'Workouts' : 'Sessions'} close={close}>
      <p>{zone === 'Train' ? 'Several in a row, with rests. Press Go once and it runs itself.' : 'Several games with points for each, and one winner at the end.'}</p>
      {who}
      {[...own, ...PLANS].filter((p) => p.zone === zone).map((p) => { const wrong = n < p.min ? 'Pick at least two players first' : n > p.max ? 'Only for two players' : '', steps = fit(p, find, pods || 99, n), few = !wrong && steps.length < 2, left = p.steps.length - steps.length; return (
        <div key={p.id} className="plan"><b>{p.name}</b>{p.line && <p>{p.line}</p>}<p>{steps.map((d) => coverOf(d).name).join(', ')}</p><p><strong>{wrong || (few ? 'Needs more pods or players' : `About ${minutes(steps, n)} minutes${left ? `. ${left} left out, as it needs more pods or players` : ''}`)}</strong></p>
          <div className="pair"><button className="line" disabled={!!wrong || few} onClick={() => go(p)}>Start</button>{p.own && <button className="line" onClick={() => drop(p.id)}>Delete</button>}</div></div>); })}
      <button className="line wide" onClick={() => setMake([])}>Make your own</button>
    </Sheet>);
}
