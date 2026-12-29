import { useEffect, useState } from 'react';
import { eraseFamily, joinFamily, leaveFamily, pretty, startFamily, status, sync, watch } from '../sync/sync';

const WHY = { offline: 'No signal just now. Everything is saved here and will be sent later.', unknown: 'That code does not match a family. Check it and try again.', full: 'This device is out of room, so some runs have not arrived.', server: 'Something went wrong at the other end. Everything is still saved here.', short: 'A code has 16 letters and numbers.' };
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };

// One code, typed once on each device. No email, no password, nothing to do before playing.
export function FamilyCode() {
  const [s, setS] = useState(status), [joining, setJoining] = useState(false), [err, setErr] = useState<keyof typeof WHY | ''>(''), [wait, setWait] = useState(false), [sure, setSure] = useState(false);
  useEffect(() => watch(setS), []);
  const go = async (f: () => Promise<unknown>) => { setErr(''); setWait(true); try { await f(); setJoining(false); } catch (e) { setErr(typeof e === 'string' && e in WHY ? (e as keyof typeof WHY) : 'server'); } setWait(false); };
  const bad = err || s.problem;
  if (!s.on) return (
    <><h3>On every device</h3>
      <p>See the same people and runs on any phone or tablet. Start once, then type the code on the others.</p>
      {joining ? <form onSubmit={(e) => { e.preventDefault(); const c = String(new FormData(e.currentTarget).get('c')); void go(() => joinFamily(c)); }}><input name="c" placeholder="Family code" aria-label="Family code" autoCapitalize="characters" autoComplete="off" spellCheck={false} autoFocus /><button className="line" disabled={wait}>{wait ? 'Checking' : 'Join'}</button></form>
        : <div className="pair"><button className="line" disabled={wait} onClick={() => void go(startFamily)}>{wait ? 'Starting' : 'Start a family'}</button><button className="line" onClick={() => { setErr(''); setJoining(true); }}>I have a code</button></div>}
      {err && <p className="bad" role="alert">{WHY[err]}</p>}</>);
  return (
    <><h3>On every device</h3>
      <p>Type this on your other phones and tablets, under Settings, Other devices.</p>
      <p className="code" aria-label={s.code.split('').join(' ')}>{pretty(s.code).split(' ').map((g, i) => <span key={i}>{g} </span>)}</p>
      <p>Anyone with the code can see and change your family's names and runs, so keep it in the family.</p>
      <p className={bad ? 'bad' : 'good'} role="status">{bad ? WHY[bad] : s.busy ? 'Sending and fetching' : s.waiting ? `${s.waiting} waiting to send` : s.last ? `Up to date, ${ago(s.last)}` : 'Starting'}</p>
      <div className="pair"><button className="line" disabled={s.busy} onClick={() => void sync()}>Check now</button><button className="line" onClick={() => leaveFamily()}>Stop on this device</button></div>
      <button className="text" disabled={wait} onClick={() => { if (!sure) return setSure(true); void go(eraseFamily).then(() => setSure(false)); }}>{sure ? 'Really delete it? Each device keeps its own runs.' : 'Delete the online copy'}</button></>);
}
