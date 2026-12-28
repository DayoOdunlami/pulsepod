# PulsePod — Product North Star

## Who it is for
Solo athletes, coaches, physios, and parents/kids who already own BlazePod® hardware and refuse to pay a recurring subscription to unlock basic custom drills, athlete tracking, or their own reaction data.

## The job
Go from picking up your pods to running a high-intensity, millisecond-accurate reflex drill in under 15 seconds, with instant readable feedback from 3 metres away and coaching-grade analytics you own outright.

## What makes PulsePod better than the official BlazePod app
1. **Zero paywalls, zero accounts, 100% offline.** Custom drills, multi-player modes, athlete profiles, full history, and raw CSV export are free forever and stored locally.
2. **Start on Hit + Hands-Free Flow.** Walk away from your phone, get in stance, and tap any lit pod to start the drill — no sprinting back from the screen.
3. **Court-Readable Live & Finish Mode.** Oversized tabular numerals legible from 3 metres across a court or gym floor (solving the #1 BlazePod UI complaint).
4. **Coaching Intelligence, not just raw averages.** Every run tracks your **Personal Best (PB)** per drill, **First-Half vs Second-Half Fatigue Split**, and **Left vs Right Side Asymmetry** (critical for boxing, squash, football, and rehab).
5. **Spatial Arena Layouts.** Match the on-screen pod positions to your real physical setup (Arc, Wall Grid, Court Box, Shuttle Line, Home Base Star) with tactile hit-pop feedback and streak audio.
6. **Hardware-First Portability.** One codebase ships as both an installable offline PWA (Web Bluetooth + Virtual Simulator) and a native iOS/Android app (Capacitor CoreBluetooth / Android BLE).

## Non-negotiables
- Hardware reaction milliseconds from the pod (`50c9727e-...` bytes 1–4) always take precedence over client clock when valid.
- Emergency **Stop & All Pods Off** is always one tap (or `Esc`) away during any active session.
- Works 100% offline with zero cloud lock-in; users own their history via one-click CSV export.
- Respects `prefers-reduced-motion` and keeps visual flashes calm and readable.

## Target metrics (sign it worked)
- Time from app open to first live light cue (pods already connected): **< 5 seconds** (2 taps).
- Screen readability during and after a drill from **3 metres** on a phone propped against a wall.
- Zero subscription walls, zero logins, zero latency jitter on millisecond counters.
