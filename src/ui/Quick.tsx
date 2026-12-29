import { useState, type ReactNode } from 'react';
import { mute, settings } from './settings';

/** One press for silence, on the first screen and during a game. What the caller and sounds were set to comes back after. */
export function SoundButton() {
  const [, draw] = useState(0), off = settings.mute;
  return <button className="quick" aria-pressed={off} aria-label={off ? 'Sound is off. Turn it on' : 'Turn sound off'} onClick={() => { mute(!off); draw((n) => n + 1); }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor" />{off ? <path d="M16 9l6 6m0-6l-6 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" />}</svg></button>;
}
/** How many pods are in, at a glance. Press for everything about them. */
export function PodsButton({ n, want, low, busy, open }: { n: number; want: number; low: boolean; busy: boolean; open: () => void }) {
  return <button className="quick pods-now" aria-label={`Pods. ${n} connected${busy ? `, looking for ${want}` : ''}${low ? '. One needs charging' : ''}`} data-low={low || undefined} data-busy={busy || undefined} onClick={open}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 18.500c0-3 1.7-3.7 3.3-4.5 1.3-.7 1.7-3.5 3.4-3.500h5.600c1.7 0 2.1 2.8 3.4 3.5 1.6.8 3.3 1.5 3.3 4.500z" /><path d="M9 7.500h6" /></svg><b>{n}</b></button>;
}
export type Tab = 'Train' | 'Games' | 'History' | 'Players';
const ICONS: Record<Tab, ReactNode> = {
  Train: <><circle cx="12" cy="13.5" r="7.5" /><path d="M12 13.500V9.500M9.5 2.500h5M18 6l1.5 1.5" /></>,
  Games: <><circle cx="7" cy="8" r="4" /><circle cx="17" cy="8" r="4" /><circle cx="12" cy="17" r="4" fill="currentColor" /></>,
  History: <path d="M4 20V13M10 20V9M16 20v-5M22 20V4" />,
  Players: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 2.8-6 6.5-6s6.5 2 6.5 6M16 4.800a3.5 3.5 0 0 1 0 6.400M18.5 14.600c2 .8 3 2.7 3 5.4" /></>,
};
export function Tabs({ now, go, fresh }: { now: Tab; go: (t: Tab) => void; fresh: boolean }) {
  return <nav className="tabs" aria-label="Main">{(Object.keys(ICONS) as Tab[]).map((t) => <button key={t} aria-current={t === now ? 'page' : undefined} data-new={(fresh && t === 'Players') || undefined} onClick={() => go(t)}><svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[t]}</svg>{t}</button>)}</nav>;
}
export function SearchButton({ open }: { open: () => void }) {
  return <button className="quick" aria-label="Search" onClick={open}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg></button>;
}
