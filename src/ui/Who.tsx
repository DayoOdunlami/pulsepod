import { useEffect, useRef, useState } from 'react';
import type { AthleteProfile } from '../domain/drills';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import { coloursFor, freeGuest, GUESTS, isGuest, PLAYER_COLOURS } from '../domain/people';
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
/**
 * Everyone, one under another. The button on the right puts them in or takes them out. Tapping the person opens their name, colour and age
 * right there, and each change is kept as it is made. Nobody changes place when they join, so the list never jumps under a thumb.
 */
export function WhoList({ all, here: picked, playing: here = picked, setHere, setAll, redraw, sides }: Crew) {
  const [open, setOpen] = useState(''), [stay, setStay] = useState(''), box = useRef<HTMLDivElement>(null), ids = here.map((p) => p.id), real = picked.map((p) => p.id), cols = coloursFor(here), free = freeGuest(picked);
  const guests = GUESTS.filter((g) => ids.includes(g.id)).map((g) => here.find((h) => h.id === g.id)!), list = [...all, ...guests];
  const side = (i: number) => sides?.findIndex((x) => x.seats.includes(i)) ?? -1, shade = (i: number) => (sides ? sides[side(i)]?.colour ?? cols[i] : cols[i]);
  useEffect(() => { if (open) box.current?.querySelector(`[data-id="${open}"]`)?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth' }); }, [open]);
  const flip = (p: AthleteProfile) => {
    if (!ids.includes(p.id)) { setStay(''); return setHere([...real, p.id]); }
    if (!real.includes(p.id)) return setStay('This game needs two, so a guest fills in');
    if (real.length < 2) return setStay(`Add someone else first, then ${p.name} can sit out`);
    setStay(''); setHere(real.filter((i) => i !== p.id)); if (isGuest(p.id) && open === p.id) setOpen('');
  };
  const changed = (a: AthleteProfile[] | null) => (a ? setAll(a) : redraw());
  const rename = (who: AthleteProfile, n: string) => {
    if (!n || n === who.name) return;
    const known = all.find((p) => p.name.toLowerCase() === n.toLowerCase() && p.id !== who.id), swap = (id: string) => { setHere([...new Set((ids.includes(who.id) ? ids : real).map((i) => (i === who.id ? id : i)))]); setOpen(id); };
    if (!isGuest(who.id)) { if (known) return setStay(`There is already a ${known.name}`); return setAll(renameAthlete(who.id, n)); }
    if (known) return swap(known.id);
    // The guest becomes a real person, and keeps the colour and age they had.
    const me = all.length === 1 && !ids.includes(all[0].id) ? unusedMe() : null, id = me ?? addAthlete(n).created.id; if (me) renameAthlete(me, n);
    setAll(changeAthlete(id, { age: who.age, colour: who.colour })); const { [who.id]: _c, ...guestColour } = settings.guestColour, { [who.id]: _a, ...guestAge } = settings.guestAge; keep({ guestColour, guestAge }); swap(id);
  };
  return (
    <div className="crew" role="group" aria-label="Who’s playing?" ref={box}>
      <p><b aria-live="polite">{stay || `${here.length} playing`}</b><button className="text" disabled={!free} aria-label="Add a guest" onClick={() => { if (free) { setStay(''); setHere([...real, free.id]); } }}>+ Guest</button></p>
      <ul>{list.map((p) => { const at = ids.indexOf(p.id), on = at >= 0, mine = open === p.id; return (
        <li key={p.id} data-id={p.id} data-in={on || undefined}>
          <div><button className="person" aria-expanded={mine} aria-label={`${p.name}. Change name, colour or age`} onClick={() => setOpen(mine ? '' : p.id)}>
            <i className="seat" style={on ? { background: POD_COLORS[shade(at)].hex } : undefined}>{on && here.length > 1 ? at + 1 : ''}</i><span>{p.name}{p.age && <small>{AGES.find((x) => x[0] === p.age)![1]}</small>}</span><i className="chev" aria-hidden="true" /></button>
            <button className="inout" role="switch" aria-checked={on} aria-label={`${p.name} is playing`} onClick={() => flip(p)}>{on ? 'Playing' : 'Add'}</button></div>
          {mine && <div className="about">
            <form onSubmit={(e) => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); }}><input key={p.id} maxLength={16} defaultValue={isGuest(p.id) ? '' : p.name} placeholder="Type a name" aria-label={`Name for ${p.name}`} autoComplete="off" enterKeyHint="done" onBlur={(e) => rename(p, e.target.value.trim())} /></form>
            {!(sides && on) && <div className="swatches" role="group" aria-label="Colour">{PLAYER_COLOURS.map((c) => <button key={c} aria-label={COLOUR[c]} aria-pressed={on ? cols[at] === c : p.colour === c} style={{ background: POD_COLORS[c].hex }} onClick={() => changed(on ? paint(here, p.id, c) : changeAthlete(p.id, { colour: c }))} />)}</div>}
            {sides?.length === 2 && on && <button className="line" onClick={() => { const team = { ...settings.team }; here.forEach((q, i) => { team[q.id] = side(i) as 0 | 1; }); team[p.id] = side(at) ? 0 : 1; keep({ team }); redraw(); }} disabled={sides[side(at)].seats.length < 2}>Move to {sides[side(at) ? 0 : 1].name}</button>}
            <div className="agepick" role="group" aria-label="Age, for the quiz">{AGES.map(([a, n]) => <button key={a} aria-pressed={p.age === a} onClick={() => changed(age(p.id, p.age === a ? '' : a))}>{n}</button>)}</div>
          </div>}
        </li>); })}</ul></div>);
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
