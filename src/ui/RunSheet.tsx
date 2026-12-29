import { useState } from 'react';
import type { SessionRecord } from '../domain/drills';
import { deeper, freshAndTired, notes, sameGame, trend } from '../domain/story';
import { deleteSession } from '../storage/store';
import { coverFor, mark, s2 } from './covers';
import { Rounds, RunPicture, Spare } from './RunPicture';
import { Sheet } from './Sheets';

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const when = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

// One run, opened from the wall: what happened, and whether you are getting better at it.
export function RunSheet({ run, all, go, close, gone }: { run: SessionRecord; all: SessionRecord[]; go: (id: string) => void; close: () => void; gone: () => void }) {
  const [sure, setSure] = useState(false), c = coverFor(run), m = mark(run), ft = freshAndTired(run);
  const past = m ? sameGame(all, run) : [], t = trend(past.map((r) => mark(r)?.v ?? 0)), facts = [...notes(run), ...deeper(run)];
  return (
    <Sheet title={c.name} close={close}>
      <p>{m ? `${run.athleteName}, ` : ''}{when(run.finishedAt)}</p>
      <div className="show" style={{ '--ground': c.bg, '--ink': c.ink, '--pop': c.pop } as React.CSSProperties}><b>{m?.big ?? run.ending?.head ?? 'Done'}</b><span>{m?.unit ?? run.ending?.lead}</span>{run.ending?.board?.length ? <ol className="board">{run.ending.board.map((r) => <li key={r.name}><span>{r.place}</span><div className="who-won">{r.name}{r.note && <small>{r.note}</small>}</div><em>{r.big}</em></li>)}</ol> : null}{run.bleep ? <><Spare run={run} /><p>Time to spare at the beep, level by level</p></> : ft ? <Rounds run={run} /> : <RunPicture run={run} />}</div>
      {ft && <p><b>Fresh {s2(ft.fresh)}, tired {s2(ft.tired)}.</b></p>}
      {run.dropped && <p>A pod dropped out, so this one is not compared with the others.</p>}
      {m && !run.dropped && <><h3>{t.word === 'early' ? 'Getting started' : t.word === 'better' ? `${t.pct}% better` : t.word === 'worse' ? `${t.pct}% down` : 'Holding steady'}</h3>
        <p>{t.word === 'early' ? `${4 - past.length} more like this and you will see which way you are going.` : `Your last ${t.n} against your first ${t.n}. ${past.length} runs since ${day(past[0].finishedAt)}.`}</p>
        {past.length > 1 && <Line runs={past} now={run.id} go={go} />}</>}
      {facts.length > 0 && <><h3>In this run</h3><ul className="plain">{facts.map((f) => <li key={f}>{f}</li>)}</ul></>}
      <button className="text" onClick={() => { if (!sure) return setSure(true); deleteSession(run.id); gone(); close(); }}>{sure ? 'Really take it off the wall?' : 'Take this off the wall'}</button>
    </Sheet>);
}

// Up is always better, whatever the game measures. Press a dot to open that run.
function Line({ runs, now, go }: { runs: SessionRecord[]; now: string; go: (id: string) => void }) {
  const from = Math.max(0, Math.min(runs.length - 20, runs.findIndex((r) => r.id === now) - 10)), r = runs.slice(from, from + 20), v = r.map((x) => mark(x)!.v), lo = Math.min(...v), hi = Math.max(...v);
  const x = (i: number) => 16 + (i / Math.max(1, r.length - 1)) * 308, y = (n: number) => 112 - ((n - lo) / (hi - lo || 1)) * 84, best = v.indexOf(hi), me = r.findIndex((q) => q.id === now);
  const tag = (i: number) => <text key={i} x={Math.max(24, Math.min(316, x(i)))} y={y(v[i]) - 14} textAnchor="middle" fontSize="15" fontWeight="700">{mark(r[i])!.big}</text>;
  return (
    <svg className="trend" viewBox="0 0 340 146" aria-label={`${r.length} runs, best ${mark(r[best])!.big}`}>
      <polyline points={v.map((n, i) => `${x(i)},${y(n)}`).join(' ')} fill="none" stroke="var(--s-line-strong)" strokeWidth="3" strokeLinejoin="round" />
      {r.map((q, i) => <g key={q.id} role="button" tabIndex={0} aria-label={`${day(q.finishedAt)}, ${mark(q)!.big}`} onClick={() => go(q.id)} onKeyDown={(e) => e.key === 'Enter' && go(q.id)}><rect x={x(i) - 12} y="0" width="24" height="124" fill="transparent" /><circle cx={x(i)} cy={y(v[i])} r={q.id === now ? 9 : 5} fill={q.id === now ? 'var(--s-accent)' : 'var(--s-ink)'} /></g>)}
      {tag(best)}{me !== best && Math.abs(x(me) - x(best)) > 46 && tag(me)}
      <text x="4" y="142" fontSize="13">{day(r[0].finishedAt)}</text><text x="336" y="142" fontSize="13" textAnchor="end">{day(r.at(-1)!.finishedAt)}</text>
    </svg>);
}
