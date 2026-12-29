import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { podManager } from '../ble/PodManager';
import { POD_COLORS } from '../ble/protocol';
import { ASK, judge, type ProbeHit } from '../ble/sensitivityProbe';
import type { PodState } from '../ble/types';
import { MoveCheck } from './MoveCheck';
import { say } from './settings';
import { Pick } from './Sheets';
import { VERSION } from './updates';

/** Finds out whether these pods know how hard they were hit, and how light a touch they miss. */
export function HitCheck({ pods }: { pods: PodState[] }) {
  const [id, setId] = useState(''), [hits, setHits] = useState<ProbeHit[]>([]), [missed, setMissed] = useState({ soft: 0, hard: 0 }), [inside, setInside] = useState<string[]>([]), [sent, setSent] = useState(''), [test, setTest] = useState<'force' | 'moves'>('force');
  const odd = useRef<string[]>([]), [again, setAgain] = useState(0), pod = pods.find((p) => p.id === id), step = hits.length, done = step >= ASK.length, asked = ASK[step];
  const lit = (i: string) => void podManager.setColor(i, POD_COLORS.white.rgb, 'white', true); // goes out when hit, as in a game. A pod left on only sends the full reading once. One colour throughout, so colour can't explain a difference
  useEffect(() => {
    if (!id || done || test !== 'force') return;
    let ready = false; const t = setTimeout(() => { lit(id); ready = true; if (!again) say(asked === 'soft' ? 'Softly' : 'Hard'); }, step || again ? 700 : 0);
    const off = podManager.onTap((e) => {
      if (e.podId !== id || !ready) return;
      // Hit before the light was on, so the reading is not a full one. Light it and ask again.
      if (e.packet.mode === 'off_tap' && again < 3) { odd.current.push(e.packet.rawHex); return setAgain(again + 1); }
      setAgain(0); setHits((h) => [...h, { force: ASK[h.length], packet: e.packet }]); });
    return () => { clearTimeout(t); off(); };
  }, [id, step, done, again]);
  useEffect(() => { if (id && done && test === 'force') { void podManager.turnOff(id); say('Done'); } }, [id, done]);
  useEffect(() => () => { if (id) void podManager.turnOff(id); }, [id]);
  const start = (i: string) => { setHits([]); setMissed({ soft: 0, hard: 0 }); setSent(''); setInside([]); odd.current = []; setAgain(0); setId(i); void podManager.describePod(i).then(setInside).catch(() => {}); };
  const send = async (title: string, text: string) => { try { if (Capacitor.isNativePlatform()) await Share.share({ title, text }); else { await navigator.clipboard.writeText(text); setSent('Copied.'); } } catch (e) { if (!/cancel/i.test((e as Error).message)) setSent('That did not send. Try again.'); } };
  if (!id) return <><Pick label="Which test?" now={test} options={[['force', 'Soft or hard'], ['moves', 'Other moves']]} set={setTest} /><p>{test === 'force' ? 'Twelve hits on one pod, some soft and some hard. It shows whether the pods can tell the difference, and how light a touch they miss.' : 'Nine quick moves on one pod: double tap, press and hold, pick it up, stamp beside it. It takes about a minute.'}</p><p>Choose a pod to start.</p><div className="picks">{pods.map((p) => <button key={p.id} onClick={() => start(p.id)}>Pod {p.slot}</button>)}</div></>;
  if (!pod) return <><p className="bad">That pod dropped out.</p><button className="line" onClick={() => setId('')}>Start again</button></>;
  if (test === 'moves') return <><MoveCheck pod={pod} send={(a, b) => void send(a, b)} back={() => setId('')} />{sent && <p role="status">{sent}</p>}</>;
  if (!done) return <div className="show hit"><span>Hit {step + 1} of {ASK.length}, pod {pod.slot}</span><b>{asked === 'soft' ? 'Softly' : 'Hard'}</b><p>{asked === 'soft' ? 'The lightest tap you think will count.' : 'A proper smack, like mid game.'}</p><div className="pair"><button className="line" onClick={() => setMissed((m) => ({ ...m, [asked]: m[asked] + 1 }))}>It missed that{missed[asked] ? ` (${missed[asked]})` : ''}</button><button className="line" onClick={() => setId('')}>Stop</button></div></div>;
  const r = judge(hits);
  const report = [`Lumo ${VERSION} hit check, pod ${pod.slot}${pod.isVirtual ? ' (pretend)' : ''}`, `Force: ${r.force}${r.best ? `, ${r.best.name}` : ''}`, `Missed: ${missed.soft} soft, ${missed.hard} hard`, '', ...hits.map((h) => `${h.force} ${h.packet.rawHex}`), '', ...r.channels.map((c) => `${c.name}: soft ${c.soft.join(' ')} | hard ${c.hard.join(' ')}`), '', `Not full: ${odd.current.join(', ') || 'none'}`, '', 'Inside the pod:', ...inside].join('\n');
  return <>
    <p className="good" role="status">{r.force === 'yes' ? 'Yes, these pods know how hard you hit them. Lumo could ignore light knocks, or score your power.' : r.force === 'no' ? 'No. A soft hit and a hard one look the same, so the pod decides what counts and Lumo can’t change it.' : 'Not clear. Something changes with each hit, but it does not follow how hard you hit.'}</p>
    <p>{missed.soft ? `It missed ${missed.soft} light ${missed.soft === 1 ? 'tap' : 'taps'}.` : 'It caught every light tap.'}{missed.hard > 0 && ` It also missed ${missed.hard} hard ${missed.hard === 1 ? 'one' : 'ones'}, so check it sits flat and is charged.`}</p>
    <div className="pair"><button className="line" onClick={() => void send('Lumo hit check', report)}>Send the result</button><button className="line" onClick={() => setId('')}>Try another pod</button></div>{sent && <p role="status">{sent}</p>}</>;
}
