import { useState } from 'react';
import { mute, settings } from './settings';

/** One press for silence, on the first screen and during a game. What the caller and sounds were set to comes back after. */
export function SoundButton() {
  const [, draw] = useState(0), off = settings.mute;
  return <button className="quick" aria-pressed={off} aria-label={off ? 'Sound is off. Turn it on' : 'Turn sound off'} onClick={() => { mute(!off); draw((n) => n + 1); }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor" />{off ? <path d="M16 9l6 6m0-6l-6 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12" />}</svg></button>;
}
export function AppButton({ open, fresh }: { open: () => void; fresh: boolean }) {
  return <button className="quick" aria-label={`App settings${fresh ? '. Update ready' : ''}`} data-new={fresh || undefined} onClick={open}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h9m6 0h3M3 17h3m6 0h9" /><circle cx="15" cy="7" r="3" /><circle cx="9" cy="17" r="3" /></svg></button>;
}
