import { useState } from 'react';
import type { AthleteProfile } from '../domain/drills';
import { POD_COLORS, type PodColorId } from '../ble/protocol';
import { coloursFor, GUESTS, isGuest, PLAYER_COLOURS } from '../domain/people';
import { AGES, COLOUR, type Age } from '../domain/questions';
import { addAthlete, renameAthlete, changeAthlete, unusedMe } from '../storage/store';
import { keep, settings } from './settings';
import { Sheet } from './Sheets';

type People = { all: AthleteProfile[]; here: AthleteProfile[]; setHere: (ids: string[]) => void };
export const Dot = ({ c }: { c: PodColorId }) => <i className="dot" style={{ background: POD_COLORS[c].hex }} />;
/** Off or on. Somebody is always playing, so the last one stays. */
const flip = (here: AthleteProfile[], id: string) => { const ids = here.map((p) => p.id); return ids.includes(id) ? (ids.length > 1 ? ids.filter((i) => i !== id) : ids) : [...ids, id]; };
function Names({ list, here, setHere }: { list: AthleteProfile[]; here: AthleteProfile[]; setHere: People['setHere'] }) {
  const cols = coloursFor(here);
  return <>{list.map((p) => { const at = here.findIndex((h) => h.id === p.id); return <button key={p.id} aria-pressed={at >= 0} onClick={() => setHere(flip(here, p.id))}>{at >= 0 && here.length > 1 && <Dot c={cols[at]} />}{p.name}{at >= 0 && here.length > 1 && <small>{at + 1}</small>}</button>; })}</>;
}

/** Sits above Go in every game. Everyone who has played before is one tap away. */
export function WhoRow({ all, here, setHere, add, note }: People & { add: () => void; note?: string }) {
  return (
    <div className="players" role="group" aria-label="Who’s playing?"><p>{note || 'Who’s playing?'}</p>
      <div><div className="names"><Names list={[...all, ...GUESTS.filter((g) => here.some((h) => h.id === g.id))]} here={here} setHere={setHere} /></div><button className="add" onClick={add}>Add</button></div></div>);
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
function Ages({ list, changed }: { list: AthleteProfile[]; changed: (a?: AthleteProfile[]) => void }) {
  const set = (id: string, v: string) => { const age = (v || undefined) as Age | undefined; if (!isGuest(id)) return changed(changeAthlete(id, { age })); const g = { ...settings.guestAge }; if (age) g[id] = age; else delete g[id]; keep({ guestAge: g }); changed(); };
  return <ul className="ages">{list.map((p) => <li key={p.id}><label><b>{p.name}</b></label>{!isGuest(p.id) && <select value={p.colour ?? ''} aria-label={`Colour for ${p.name}`} onChange={(e) => changed(changeAthlete(p.id, { colour: (e.target.value || undefined) as PodColorId | undefined }))}><option value="">Any colour</option>{PLAYER_COLOURS.map((c) => <option key={c} value={c}>{COLOUR[c]}</option>)}</select>}<select value={p.age ?? ''} aria-label={`Age of ${p.name}`} onChange={(e) => set(p.id, e.target.value)}><option value="">Any age</option>{AGES.map(([a, n]) => <option key={a} value={a}>{n}</option>)}</select></li>)}</ul>;
}

export function WhoSheet({ all, here, setHere, setAll, redraw, close }: People & { setAll: (a: AthleteProfile[]) => void; redraw: () => void; close: () => void }) {
  return (
    <Sheet title="Who’s playing?" close={close}>
      <p>Tap everyone who is in. They take turns in that order.</p>
      <div className="people"><Names list={all} here={here} setHere={setHere} /></div>
      <AddName all={all} here={here} setHere={setHere} setAll={setAll} />
      <h3>Colours and ages</h3><p>A colour of your own on the pods, and quiz questions that fit. If two people want the same colour, the first one playing gets it.</p>
      <Ages list={here} changed={(a) => (a ? setAll(a) : redraw())} />
      <h3>Just visiting</h3><p>Ready to play, with no name needed. Their scores are not kept.</p>
      <div className="people"><Names list={GUESTS} here={here} setHere={setHere} /></div>
    </Sheet>);
}

/** Change or remove someone for good. Lives in Settings, because it is not part of starting a game. */
export function EditNames({ all, here, setHere, setAll, remove }: People & { setAll: (a: AthleteProfile[]) => void; remove: (id: string) => AthleteProfile[] }) {
  const [drop, setDrop] = useState('');
  return <>{all.map((p) => <form key={p.id} onSubmit={(e) => e.preventDefault()}><input defaultValue={p.name} maxLength={16} aria-label={`Name for ${p.name}`} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== p.name) setAll(renameAthlete(p.id, n)); }} />{all.length > 1 && <button type="button" className="text" onClick={() => { if (drop !== p.id) return setDrop(p.id); setAll(remove(p.id)); setHere(here.map((h) => h.id).filter((i) => i !== p.id)); setDrop(''); }}>{drop === p.id ? 'Really?' : 'Remove'}</button>}</form>)}
    <AddName all={all} here={here} setHere={setHere} setAll={setAll} />
    <h3>Colours and ages</h3><p>A colour of your own on the pods, and quiz questions that fit. If two people want the same colour, the first one playing gets it.</p><Ages list={all} changed={(a) => a && setAll(a)} /></>;
}
