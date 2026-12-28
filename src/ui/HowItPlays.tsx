import { useEffect, useState } from 'react';
import { AnimatePresence, domAnimation, LazyMotion, MotionConfig } from 'motion/react';
import * as m from 'motion/react-m';
import type { DrillConfig } from '../domain/drills';
import { lesson } from './lessons';
import { say } from './settings';

const HANDS = ['#ffffff', '#ffb21a', '#5dffb0'];
// The poster plays its own game: pretend pods, pretend hands, one short line at a time. Loops until put away.
export function HowItPlays({ drill, ink }: { drill: DrillConfig; ink: boolean }) {
  const [{ pods, moments, hidden }] = useState(() => lesson(drill)), [at, setAt] = useState(0), [lap, setLap] = useState(0);
  const now = moments[at], cap = moments.slice(0, at + 1).findLast((x) => x.cap)?.cap ?? '';
  useEffect(() => { const t = setTimeout(() => { setLap(at + 1 === moments.length ? lap + 1 : lap); setAt((at + 1) % moments.length); }, now.ms ?? 1200); return () => clearTimeout(t); }, [at]);
  // Heard once, for whoever can't read yet. After that it is just a picture.
  useEffect(() => { if (!lap && now.cap) say(now.cap); }, [at]);
  useEffect(() => () => { say(''); }, []);
  // Pods in a tight line are drawn smaller, so they never overlap. Big words sit above the floor.
  const worded = moments.some((x) => x.word), size = Math.min(1, Math.min(...pods.flatMap((a, i) => pods.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1])))) / 72);
  const xy = (h: number | [number, number]) => (typeof h === 'number' ? pods[h] : h), dark = '#121633';
  return (
    <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 210, damping: 24 }}>
      <div className="how">
        <svg viewBox={worded ? '-10 -62 320 372' : '-10 0 320 310'} aria-hidden="true">
          {pods.map(([x, y], i) => { const c = now.lit?.[i]; return (
            <g key={i}>
              {now.hit?.includes(i) && <m.circle key={`${lap}.${at}`} cx={x} cy={y} fill="none" stroke={c ?? '#fff'} strokeWidth="6" initial={{ r: 26 * size, opacity: 0.9 }} animate={{ r: 66 * size, opacity: 0 }} transition={{ duration: 0.5, delay: 0.16, ease: 'easeOut' }} />}
              <m.circle cx={x} cy={y} stroke={ink ? '#fff' : dark} strokeWidth="5" initial={false} animate={{ r: (c ? 33 : 25) * size, fill: c ?? '#1b1f38', opacity: hidden && !c ? 0.25 : 1 }} transition={{ duration: 0.14 }} />
            </g>); })}
          {now.hands?.map((h, i) => { const [x, y] = xy(h), hitting = typeof h === 'number' && now.hit?.includes(h); return (
            <m.g key={i} initial={false} animate={{ x, y }}><m.circle fill={HANDS[i]} stroke={dark} strokeWidth="5" initial={false} animate={{ r: hitting ? [17, 12, 17] : 17 }} transition={{ duration: 0.3, delay: 0.1 }} /></m.g>); })}
          <AnimatePresence>{now.word && <m.g key={now.word} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} ><text x="150" y="-8" textAnchor="middle" className="shout" fill="var(--ink)">{now.word}</text></m.g>}</AnimatePresence>
        </svg>
        <p aria-live="off">{cap}</p>
      </div>
    </MotionConfig></LazyMotion>);
}
