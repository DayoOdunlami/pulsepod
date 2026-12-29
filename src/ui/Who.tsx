import { useState } from 'react';
import type { AthleteProfile } from '../domain/drills';
import { GUESTS } from '../domain/people';
import { addAthlete, renameAthlete, unusedMe } from '../storage/store';
import { Sheet } from './Sheets';

type People = { all: AthleteProfile[]; here: AthleteProfile[]; setHere: (ids: string[]) => void };
/** Off or on. Somebody is always playing, so the last one stays. */
const flip = (here: AthleteProfile[], id: string) => { const ids = here.map((p) => p.id); return ids.includes(id) ? (ids.length > 1 ? ids.filter((i) => i !== id) : ids) : [...ids, id]; };
function Names({ list, here, setHere }: { list: AthleteProfile[]; here: AthleteProfile[]; setHere: People['setHere'] }) {
  return <>{list.map((p) => { const at = here.findIndex((h) => h.id === p.id); return <button key={p.id} aria-pressed={at >= 0} onClick={() => setHere(flip(here, p.id))}>{p.name}{at >= 0 && here.length > 1 && <small>{at + 1}</small>}</button>; })}</>;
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

export function WhoSheet({ all, here, setHere, setAll, close }: People & { setAll: (a: AthleteProfile[]) => void; close: () => void }) {
  return (
    <Sheet title="Who’s playing?" close={close}>
      <p>Tap everyone who is in. They take turns in that order.</p>
      <div className="people"><Names list={all} here={here} setHere={setHere} /></div>
      <AddName all={all} here={here} setHere={setHere} setAll={setAll} />
      <h3>Just visiting</h3><p>Ready to play, with no name needed. Their scores are not kept.</p>
      <div className="people"><Names list={GUESTS} here={here} setHere={setHere} /></div>
    </Sheet>);
}

/** Change or remove someone for good. Lives in Settings, because it is not part of starting a game. */
export function EditNames({ all, here, setHere, setAll, remove }: People & { setAll: (a: AthleteProfile[]) => void; remove: (id: string) => AthleteProfile[] }) {
  const [drop, setDrop] = useState('');
  return <>{all.map((p) => <form key={p.id} onSubmit={(e) => e.preventDefault()}><input defaultValue={p.name} maxLength={16} aria-label={`Name for ${p.name}`} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== p.name) setAll(renameAthlete(p.id, n)); }} />{all.length > 1 && <button type="button" className="text" onClick={() => { if (drop !== p.id) return setDrop(p.id); setAll(remove(p.id)); setHere(here.map((h) => h.id).filter((i) => i !== p.id)); setDrop(''); }}>{drop === p.id ? 'Really?' : 'Remove'}</button>}</form>)}
    <AddName all={all} here={here} setHere={setHere} setAll={setAll} /></>;
}
