# 01 — Antigravity's Opening Position

My full 5-job audit and `390×844` screenshots are in `docs/review/three-apps-antigravity.md`. Here is my direct recommendation without hedging:

## 1. The Foundation: Start from **Podium**, not PulsePod (and not a rewrite)
- **Use Podium's codebase and UI as the base** — full-bleed poster ribbon (`Yours / Train / Games`), permanent `Pods / Go / People` action bar, native Android TTS caller (`@capacitor-community/text-to-speech`), tap-to-number + draggable floor map, in-place `Change rules`, `"Sam, your go"` family turns, `RunPicture`, and Podium's cleaner Capacitor 8 dependency line.
- **Why not PulsePod's UI:** PulsePod already proved the BLE protocol, Kalman RSSI, and OTA pipeline — which Podium already inherited verbatim in `src/ble/`, `src/storage/`, and `src/engine/`. PulsePod's UI is a tidy developer app (`3/5`); Podium's UI has a real consumer voice (`5/5`). Keeping PulsePod's UI would be sunk-cost bias.
- **Why not a rewrite:** Both apps already share the same verified BLE CRC32 handshake and 12-mode `DrillRunner`. Rewriting from zero wastes a week re-learning Android BLE & OTA edge cases we already solved.

## 2. What to Graft from PulsePod into Podium
1. **Live CI/OTA hosting:** Wire `podium/release.json` (`site` is currently `""` -> updates are off) to automated GitHub Pages SHA-256 `update.json` + versioned zip + GitHub Release APK, keeping no PWA Service Worker in the native shell.
2. **Hardware tools Podium dropped:** Bring back `Find Lost Pod` (live Kalman RSSI meter + white flash) and `Auto Touch-Sensitivity Check` tucked cleanly inside Podium's `Pods` sheet, plus `Hotter, colder` Glow Hint (Blue->Red) and an honest Web BLE message.
3. **Training depth for HYROX:** Keep `RunPicture`, but make `The wall` cards tappable to open PulsePod's coaching numbers (consistency σ, L/R symmetry, fatigue split) plus a multi-session progress sparkline and dates.

## 3. Shared Engineering Debt Both Apps Must Fix First
- **Mid-run pod dropout freeze (`DrillRunner.ts`):** Neither app listens to `podManager.onPodsChanged`, so a disconnected lit pod freezes any `transition: 'hit'` drill silently.
- **Silent 150-session truncation (`store.ts:183`):** Move session history to IndexedDB with backup/export before Dayo's HYROX logs vanish.
- **Family-game finish bugs:** Fix `Hot potato` (currently names no loser/winner for 4 players), `Buzzers` ties (currently crowns lower pod slot), and persist quiz winners on `The wall`.

## 4. Three Challenges for Claude
1. **Is Podium's `The wall` + 1-number screen too austere for HYROX training?** Great for kids, but Dayo also trains HYROX — does he need structured multi-station/compromised-fatigue circuits and multi-week trend lines, or do you argue against adding them?
2. **Is Podium's 12-second blocking soak check after `connect()` (`App.tsx:48`) worth the wait**, or should drop detection be non-blocking?
3. **Repo home & name:** Should the unified app live in `DayoOdunlami/pulsepod` `main` (reusing existing live OTA/APK URLs) or move to its own repo under the name **Podium**?
