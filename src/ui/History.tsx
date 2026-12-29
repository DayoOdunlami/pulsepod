import { useState, type ReactNode } from 'react';
import type { AthleteProfile, SessionRecord } from '../domain/drills';
import { gettingBetter, records, week } from '../domain/history';
import { sessionToCsv } from '../storage/store';
import { coverFor, mark } from './covers';
import { RunPicture, Spare } from './RunPicture';
import { RunSheet } from './RunSheet';

const skin = (s: SessionRecord) => { const c = coverFor(s); return { '--ground': c.bg, '--ink': c.ink, '--pop': c.pop } as React.CSSProperties; };
const runsWord = (n: number) => `${n} ${n === 1 ? 'run' : 'runs'}`;

/** Two questions: am I getting faster, and who holds the record. Then every run, as a picture. */
export function HistoryPage({ sessions, people, first, who0, changed, head }: { who0?: string; sessions: SessionRecord[]; people: AthleteProfile[]; first: string; changed: () => void; head: ReactNode }) {
  const [who, setWho] = useState(who0 || (people.length > 1 ? '' : first)), [open, setOpen] = useState(''), [more, setMore] = useState(12);
  const wall = sessions.filter((s) => !who || s.athleteId === who || s.with?.includes(who)), w = week(wall), name = people.find((p) => p.id === who)?.name ?? '';
  // Practising on the screen is not the same game, so it only counts when there is nothing real yet.
  const real = sessions.filter((s) => s.transportKind !== 'virtual'), fair = real.length ? real : sessions;
  const mine = who ? gettingBetter(fair, who, mark) : [], top = who ? [] : records(fair, mark), seen = sessions.find((s) => s.id === open);
  return (
    <><section className="sheet page" aria-label="History">{head}
      {people.length > 1 && <div className="picks" role="group" aria-label="Whose history">{[{ id: '', name: 'Everyone' }, ...people].map((p) => <button key={p.id} aria-pressed={who === p.id} onClick={() => { setWho(p.id); setMore(12); }}>{p.name}</button>)}</div>}
      {!wall.length ? <p>{sessions.length ? `${name} has not played yet.` : 'Every run leaves a picture here. Go and make the first one.'}</p> : <>
        <div className="weeks"><p><b>{w.runs}</b>{w.runs === 1 ? 'run' : 'runs'} this week</p><p><b>{w.lights}</b>lights hit</p>{w.metres >= 1 ? <p><b>{w.metres}</b>metres</p> : <p><b>{w.before}</b>{w.before === 1 ? 'run' : 'runs'} last week</p>}</div>
        {mine.length > 0 && <><h3>Getting better?</h3><ul className="rows">{mine.slice(0, 8).map((g) => <li key={g.last.drillId}><button className="row" onClick={() => setOpen(g.last.id)}><i style={{ background: coverFor(g.last).bg }} /><span>{coverFor(g.last).name}<small data-way={g.way}>{g.way === 'early' ? `${g.need} more ${g.need === 1 ? 'run' : 'runs'} to see which way` : g.way === 'better' ? `${g.pct}% better` : g.way === 'worse' ? `${g.pct}% down` : 'Holding steady'}</small></span><b>{mark(g.best)!.big}</b></button></li>)}</ul></>}
        {top.length > 0 && <><h3>Who holds the record</h3><ul className="rows">{top.slice(0, 8).map((r) => <li key={r.drillId}><button className="row" onClick={() => setOpen(r.id)}><i style={{ background: coverFor(r).bg }} /><span>{coverFor(r).name}<small>{r.athleteName}</small></span><b>{mark(r)!.big}</b></button></li>)}</ul></>}
        <h3>{runsWord(wall.length)}</h3>
        <div className="wall">{wall.slice(0, more).map((s) => { const c = coverFor(s), m = mark(s), day = new Date(s.finishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); return (
          <button key={s.id} className="tile" onClick={() => setOpen(s.id)} style={skin(s)}>{s.bleep?.spare.length ? <Spare run={s} small /> : s.hits.filter((h) => h.outcome === 'hit' && h.reactionMs).length > 1 ? <RunPicture run={s} small /> : <svg viewBox="-10 -10 320 320" aria-hidden="true">{c.art}</svg>}<b>{m?.big ?? s.ending?.head ?? c.name}</b><span>{m ? `${s.athleteName}, ${c.name}` : c.name}</span><span>{day}</span></button>); })}</div>
        {wall.length > more && <button className="line wide older" onClick={() => setMore(more + 24)}>Show older</button>}
        <button className="text" onClick={() => void navigator.clipboard?.writeText(wall.map(sessionToCsv).join('\n'))}>Copy these results as a spreadsheet</button></>}
    </section>{seen && <RunSheet run={seen} all={sessions} go={setOpen} close={() => setOpen('')} gone={changed} />}</>);
}
