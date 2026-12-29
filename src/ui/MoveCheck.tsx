import { useEffect, useRef, useState } from 'react';
import { podManager } from '../ble/PodManager';
import { POD_COLORS } from '../ble/protocol';
import { MOVES, verdict, type Try } from '../ble/moves';
import type { PodState } from '../ble/types';
import { say } from './settings';
import { VERSION } from './updates';

/** Double tap, press and hold, pick up, stamp. The pod stays dark, because a dark pod reports every hit it feels. */
export function MoveCheck({ pod, send, back }: { pod: PodState; send: (title: string, text: string) => void; back: () => void }) {
  const [tries, setTries] = useState<Try[]>([]), [heard, setHeard] = useState(0), now = useRef<Try>({ move: MOVES[0].move, at: [], hex: [] }), step = tries.length, done = step >= MOVES.length, ask = MOVES[step];
  useEffect(() => { if (done) { say('Done'); return; } now.current = { move: ask.move, at: [], hex: [] }; setHeard(0); say(ask.ask); }, [step]);
  useEffect(() => {
    void podManager.setColor(pod.id, POD_COLORS.white.rgb, 'white', false); const t = setTimeout(() => void podManager.turnOff(pod.id), 900); // shows which pod, then goes dark
    const off = podManager.onTap((e) => { if (e.podId !== pod.id) return; now.current.at.push(e.receivedAtMs); now.current.hex.push(e.packet.rawHex); setHeard(now.current.at.length); });
    return () => { clearTimeout(t); off(); void podManager.turnOff(pod.id); };
  }, [pod.id]);
  if (!done) return <div className="show hit"><span>{step + 1} of {MOVES.length}, pod {pod.slot}</span><b>{ask.ask}</b><p>{ask.how}</p><p role="status">{heard ? `Felt ${heard} ${heard === 1 ? 'hit' : 'hits'}` : 'Nothing felt yet'}</p><div className="pair"><button className="line" onClick={() => setTries([...tries, now.current])}>Done that</button><button className="line" onClick={back}>Stop</button></div></div>;
  const v = verdict(tries), often = (n: number, of: number) => (n === 0 ? 'no' : n === of ? 'yes' : `${n} of ${of}`);
  return <>
    <ul className="plain">
      <li><b>Double tap:</b> {v.double === 'yes' ? 'works' : v.double === 'sometimes' ? 'works sometimes' : 'not felt as two'}{v.gap != null && `, quickest ${(v.gap / 1000).toFixed(2)}s apart`}</li>
      <li><b>Press and hold:</b> {v.hold ? `felt as a hit, ${often(v.hold, v.of('hold'))}` : 'not felt'}</li>
      <li><b>Picking it up:</b> {v.lift ? `felt, ${often(v.lift, v.of('lift'))}` : 'not felt'}</li>
      <li><b>Stamping beside it:</b> {v.stamp ? `sets it off, ${often(v.stamp, v.of('stamp'))}` : 'does not set it off'}</li></ul>
    <div className="pair"><button className="line" onClick={() => send('Lumo pod moves', [`Lumo ${VERSION} pod moves, pod ${pod.slot}${pod.isVirtual ? ' (pretend)' : ''}`, ...tries.map((t) => `${t.move}: ${t.at.length} hits, gaps ${t.at.slice(1).map((x, i) => Math.round(x - t.at[i])).join(' ') || 'none'} | ${t.hex.join(' ')}`)].join('\n'))}>Send the result</button><button className="line" onClick={back}>Another test</button></div></>;
}
