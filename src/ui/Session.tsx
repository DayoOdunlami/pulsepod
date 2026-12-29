import { useEffect, useState } from 'react';
import type { AthleteProfile, DrillConfig, SessionRecord } from '../domain/drills';
import { table, points } from '../domain/fair';
import { placesOf, seats, TOGETHER, type Plan } from '../domain/plan';
import { sidesFor } from '../domain/sides';
import { COLOUR } from '../domain/questions';
import { coloursFor, isGuest } from '../domain/people';
import { coverOf, mark } from './covers';
import { whose } from './Play';
import { party } from './party';
import { say, settings } from './settings';

export interface Night { plan: Plan; steps: DrillConfig[]; people: AthleteProfile[]; at: number; turn: number; pts: Record<string, number>; turns: SessionRecord[]; note: string; /** Seconds until it carries on by itself. 0 waits for a press. */ wait: number; rests: number[] }
export const begin = (plan: Plan, steps: DrillConfig[], people: AthleteProfile[]): Night => ({ plan, steps, people: plan.zone === 'Train' ? people.slice(0, 1) : people, at: 0, turn: 0, pts: {}, turns: [], note: '', wait: 0, rests: steps.map((d) => plan.steps.find((s) => s.drill === d.id)?.rest ?? 20) });

/** Takes one finished game and works out what happens next. */
export function after(n: Night, s: SessionRecord, live: Parameters<typeof seats>[1], all: SessionRecord[]): Night {
  const d = n.steps[n.at], solo = n.people.length < 2, add = (ids: string[], p: number[]) => { const pts = { ...n.pts }; ids.forEach((id, i) => { pts[id] = (pts[id] ?? 0) + p[i]; }); return pts; };
  const next = (x: Partial<Night>): Night => ({ ...n, at: n.at + 1, turn: 0, turns: [], wait: solo ? n.rests[n.at] : 0, ...x });
  if (TOGETHER.includes(d.mode)) { const got = seats(s, live, n.people.length); return next({ pts: got ? add(n.people.map((p) => p.id), points(placesOf(got))) : n.pts, note: s.ending?.head ?? '' }); }
  const turns = [...n.turns, s], said = `${s.athleteName}, ${mark(s)?.big ?? 'done'}`;
  if (turns.length < n.people.length) return { ...n, turns, turn: n.turn + 1, note: said, wait: 8 };
  if (solo) return next({ note: said });
  const t = table(all, turns, mark, settings.fair);
  return next({ pts: add(t.rows.map((r) => r.id), points(t.rows.map((r) => r.place))), note: `${t.rows.filter((r) => r.place === 1).map((r) => r.name).join(' and ')} won that${t.byFair ? ', on fair play' : ''}` });
}
export const standings = (n: Night) => { const rows = n.people.map((p) => ({ name: p.name, pts: n.pts[p.id] ?? 0 })).sort((a, b) => b.pts - a.pts); return rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.pts > r.pts).length })); };

export function SessionScreen({ night, slots, go, skip, end, again }: { night: Night; slots: number[]; go: (byItself: boolean) => void; skip: () => void; end: () => void; again: () => void }) {
  const over = night.at >= night.steps.length, d = night.steps[night.at], solo = night.people.length < 2, rows = standings(night), who = night.people[night.turn], group = d && TOGETHER.includes(d.mode);
  const [left, setLeft] = useState(over ? 0 : night.wait), won = rows.filter((r) => r.place === 1).map((r) => r.name);
  useEffect(() => {
    if (over) { if (!solo) party(coloursFor(night.people).filter((_, i) => won.includes(night.people[i].name))); say(solo ? 'All done. Well played' : won.length > 1 ? `It’s a tie between ${won.join(' and ')}` : `${won[0]} wins!`); return; }
    say(`${night.note ? `${night.note}. ` : ''}${solo ? '' : group ? 'Everyone, ' : `${who.name}, `}${night.turn === 0 || solo ? `${night.at ? 'next, ' : ''}${coverOf(d).name}` : 'your go'}`);
  }, [night.at, night.turn]);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => { if (left === 1) go(true); setLeft(left - 1); }, 1000); return () => clearTimeout(t); }, [left]);
  if (over) return (
    <div className="result"><header><span>{night.plan.name}</span></header>
      <h1>{solo ? 'All done' : won.length > 1 ? 'A tie' : `${won[0]} wins`}</h1>
      <p className="lead">{solo ? `${night.steps.length} finished.${isGuest(night.people[0].id) ? '' : ' Each one is in History.'}` : `After ${night.steps.length} games.`}</p>
      {!solo && <ol className="board">{rows.map((r) => <li key={r.name}><span>{r.place}</span>{r.name}<b>{r.pts}</b></li>)}</ol>}
      <footer><button className="go" onClick={again}>Again</button><button className="line" onClick={end}>Finish</button></footer></div>);
  const c = coverOf(d);
  return (
    <div className="result" key={`${night.at}.${night.turn}`}><header><span>{night.plan.name}, {night.at + 1} of {night.steps.length}</span></header>
      {night.note && <p className="lead">{night.note}</p>}
      <h1>{c.name}</h1>
      <p className="lead">{group ? (d.mode === 'hot_potato' ? `Everyone. ${whose(night.people, slots)}` : d.mode === 'quiz_buzzer' ? `Everyone. ${night.people.map((p, i) => `${p.name} pod ${i + 1}`).join(', ')}` : sidesFor(d, night.people, settings.team).map((x) => (x.seats.length > 1 || d.mode === 'tug_of_war' && night.people.length > 2 ? `${x.name}: ${x.seats.map((i) => night.people[i].name).join(' and ')}` : `${x.name} is ${COLOUR[x.colour].toLowerCase()}`)).join('. ')) : solo ? c.line : `${who.name}, your go`}</p>
      {left > 0 && <p className="lead">{group || solo ? `Starts in ${left}` : `Lights come on in ${left}. Hit one to start`}</p>}
      {!solo && (night.at > 0) ? <ol className="board">{rows.map((r) => <li key={r.name}><span>{r.place}</span>{r.name}<b>{r.pts}</b></li>)}</ol> : <svg viewBox="-20 -40 340 340" className="picture" aria-hidden="true">{c.art}</svg>}
      <footer><button className="go" onClick={() => { setLeft(0); go(false); }}>Go</button><button className="line" onClick={() => { setLeft(0); skip(); }}>Skip</button><button className="line" onClick={end}>End</button></footer></div>);
}
