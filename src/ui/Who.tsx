import { useEffect, useRef, useState } from 'react';
import type { AthleteProfile } from '../domain/drills';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import { coloursFor, freeGuest, isGuest, PLAYER_COLOURS } from '../domain/people';
import type { Side } from '../domain/sides';
import { AGES, COLOUR, type Age } from '../domain/questions';
import { addAthlete, renameAthlete, changeAthlete, unusedMe } from '../storage/store';
import { keep, settings } from './settings';

type People = { all: AthleteProfile[]; here: AthleteProfile[]; setHere: (ids: string[]) => void };
export const Dot = ({ c }: { c: PodColorId }) => <i className="dot" style={{ background: POD_COLORS[c].hex }} />;
/** Giving someone a colour that is taken swaps the two, so nobody is left without. */
function paint(here: AthleteProfile[], id: string, to: PodColorId): AthleteProfile[] | null {
  const cols = coloursFor(here), me = here.findIndex((p) => p.id === id), other = cols.indexOf(to);
  let out: AthleteProfile[] | null = null;
  const put = (who: string, colour: PodColorId) => { if (isGuest(who)) keep({ guestColour: { ...settings.guestColour, [who]: colour } }); else out = changeAthlete(who, { colour }); };
  if (other >= 0 && other !== me) put(here[other].id, cols[me]);
  put(id, to); return out;
}

/** `here` is who was picked. `playing` is who is in this game, which can include a guest making up the numbers. */
export interface Crew { all: AthleteProfile[]; here: AthleteProfile[]; playing?: AthleteProfile[]; setHere: (ids: string[]) => void; setAll: (a: AthleteProfile[]) => void; redraw: () => void; sides?: Side[] | null }
/** Two rows in every game: who is playing and who is not. Tap a name and it moves to the other row. Edit is for names, colours, ages and teams. */
export function WhoRow({ all, here: picked, playing: here = picked, setHere, setAll, redraw, sides }: Crew) {
  const [edit, setEdit] = useState(''), [stay, setStay] = useState(''), row = useRef<HTMLDivElement>(null), last = useRef(''), ids = here.map((p) => p.id), real = picked.map((p) => p.id), cols = coloursFor(here), who = here.find((p) => p.id === edit), at = who ? ids.indexOf(who.id) : -1;
  const side = (i: number) => sides?.findIndex((x) => x.seats.includes(i)) ?? -1, shade = (i: number) => (sides ? sides[side(i)]?.colour ?? cols[i] : cols[i]);
  useEffect(() => { if (last.current) row.current?.querySelector(`[data-id="${last.current}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); last.current = ''; }, [ids.join()]);
  const join = (id: string) => { setStay(''); last.current = id; setHere([...real, id]); }, free = freeGuest(picked), rest = all.filter((p) => !ids.includes(p.id));
  const leave = (p: AthleteProfile) => { if (!real.includes(p.id)) return setStay('This game needs two, so a guest fills in'); if (real.length < 2) return setStay(`Add someone else first, then ${p.name} can sit out`); setStay(''); setHere(real.filter((i) => i !== p.id)); };
  const changed = (a: AthleteProfile[] | null) => (a ? setAll(a) : redraw());
  const nameless = who && (isGuest(who.id) || unusedMe() === who.id);
  const name = (n: string) => {
    if (!who || !n) return;
    const known = all.find((p) => p.name.toLowerCase() === n.toLowerCase() && p.id !== who.id), swap = (id: string) => { last.current = id; setHere([...new Set(ids.map((i) => (i === who.id ? id : i)))]); setEdit(id); };
    if (known) return swap(known.id);
    if (!isGuest(who.id)) return setAll(renameAthlete(who.id, n));
    // The guest becomes a real person, and keeps the colour and age they had.
    const me = all.length === 1 && !ids.includes(all[0].id) ? unusedMe() : null, id = me ?? addAthlete(n).created.id; if (me) renameAthlete(me, n);
    setAll(changeAthlete(id, { age: who.age, colour: who.colour })); const { [who.id]: _c, ...guestColour } = settings.guestColour, { [who.id]: _a, ...guestAge } = settings.guestAge; keep({ guestColour, guestAge }); swap(id);
  };
  return (
    <div className="players" role="group" aria-label="Who’s playing?">
      {who && <div className="edit" role="group" aria-label={`Change ${who.name}`}>
        <div>{nameless ? <form onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); }}><input key={who.id} maxLength={16} placeholder={`${who.name}. Type a name`} aria-label={`Name for ${who.name}`} autoComplete="off" enterKeyHint="done" onBlur={(e) => name(e.target.value.trim())} /></form> : <b>{who.name}</b>}<button className="line" onClick={() => setEdit('')}>Done</button></div>
        {!sides && <div className="swatches" role="group" aria-label="Colour">{PLAYER_COLOURS.map((c) => <button key={c} aria-label={COLOUR[c]} aria-pressed={cols[at] === c} style={{ background: POD_COLORS[c].hex }} onClick={() => changed(paint(here, who.id, c))} />)}</div>}
        <div>{sides?.length === 2 && <button className="line" onClick={() => { const team = { ...settings.team }; here.forEach((p, i) => { team[p.id] = side(i) as 0 | 1; }); team[who.id] = side(at) ? 0 : 1; keep({ team }); redraw(); }} disabled={sides[side(at)].seats.length < 2}>To {sides[side(at) ? 0 : 1].name}</button>}
          <select value={who.age ?? ''} aria-label={`Age of ${who.name}`} onChange={(e) => changed(age(who.id, e.target.value))}><option value="">Any age</option>{AGES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></div></div>}
      <p><span aria-live="polite">{who ? 'Tap who to change' : stay || `Playing: ${here.length}`}</span>{!who && <button className="text" onClick={() => { setStay(''); setEdit(here.at(-1)!.id); }}>Edit</button>}</p>
      <div className="names" ref={row}>{here.map((p, i) => <button key={p.id} data-id={p.id} aria-pressed="true" aria-expanded={who ? edit === p.id : undefined} aria-label={who ? `Change ${p.name}` : `${p.name} is playing. Take out`} onClick={() => (who ? setEdit(p.id) : leave(p))}><Dot c={shade(i)} />{p.name}{!who && real.includes(p.id) && <i aria-hidden="true">×</i>}</button>)}</div>
      {!who && <><p>Not playing</p><div className="names"><button className="add" disabled={!free} aria-label="Add a guest" onClick={() => free && join(free.id)}><i aria-hidden="true">+</i>Guest</button>{rest.map((p) => <button key={p.id} data-id={p.id} aria-label={`${p.name} is not playing. Add`} onClick={() => join(p.id)}><i aria-hidden="true">+</i>{p.name}</button>)}</div></>}</div>);
}

export function AddName({ all, here, setHere, setAll }: People & { setAll: (a: AthleteProfile[]) => void }) {
  return <form onSubmit={(e) => {
    e.preventDefault(); const f = e.currentTarget, n = String(new FormData(f).get('n')).trim(); if (!n) return; f.reset();
    // The first real name takes over from the "Me" this phone started with.
    const me = all.length === 1 ? unusedMe() : null; if (me) return setAll(renameAthlete(me, n));
    const r = addAthlete(n); setAll(r.athletes); setHere([...here.map((p) => p.id), r.created.id]);
  }}><input name="n" maxLength={16} placeholder="Add a name" aria-label="Add a name" autoComplete="off" /><button className="line">Add</button></form>;
}

/** An age group for each person, so a three year old and a grown up can play the same quiz. */
const age = (id: string, v: string): AthleteProfile[] | null => { const to = (v || undefined) as Age | undefined; if (!isGuest(id)) return changeAthlete(id, { age: to }); const { [id]: _, ...g } = settings.guestAge; keep({ guestAge: to ? { ...g, [id]: to } : g }); return null; };
function Ages({ list, changed }: { list: AthleteProfile[]; changed: (a: AthleteProfile[]) => void }) {
  const set = (id: string, v: string) => { const a = age(id, v); if (a) changed(a); };
  return <ul className="ages">{list.map((p) => <li key={p.id}><label><b>{p.name}</b></label>{!isGuest(p.id) && <select value={p.colour ?? ''} aria-label={`Colour for ${p.name}`} onChange={(e) => changed(changeAthlete(p.id, { colour: (e.target.value || undefined) as PodColorId | undefined }))}><option value="">Any colour</option>{PLAYER_COLOURS.map((c) => <option key={c} value={c}>{COLOUR[c]}</option>)}</select>}<select value={p.age ?? ''} aria-label={`Age of ${p.name}`} onChange={(e) => set(p.id, e.target.value)}><option value="">Any age</option>{AGES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></li>)}</ul>;
}

/** Change or remove someone for good. Lives in Settings, because it is not part of starting a game. */
export function EditNames({ all, here, setHere, setAll, remove }: People & { setAll: (a: AthleteProfile[]) => void; remove: (id: string) => AthleteProfile[] }) {
  const [drop, setDrop] = useState('');
  return <>{all.map((p) => <form key={p.id} onSubmit={(e) => e.preventDefault()}><input defaultValue={p.name} maxLength={16} aria-label={`Name for ${p.name}`} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== p.name) setAll(renameAthlete(p.id, n)); }} />{all.length > 1 && <button type="button" className="text" onClick={() => { if (drop !== p.id) return setDrop(p.id); setAll(remove(p.id)); setHere(here.map((h) => h.id).filter((i) => i !== p.id)); setDrop(''); }}>{drop === p.id ? 'Really?' : 'Remove'}</button>}</form>)}
    <AddName all={all} here={here} setHere={setHere} setAll={setAll} />
    <h3>Colours and ages</h3><p>A colour of your own on the pods, and quiz questions that fit. If two people want the same colour, the first one playing gets it.</p><Ages list={all} changed={setAll} /></>;
}
