# Three-App BlazePod Review — Antigravity's View

*Reviewed 28 December 2026 at phone size (`390×844`) against the real bar: a world-class consumer product for family play and HYROX training.*

## Verdict

Build the final app on **Podium's UI architecture, poster art direction, native Android voice caller, in-place rule editor, and tap-to-order floor model**, backed by **PulsePod's live GitHub Actions OTA/APK pipeline, hardware diagnostics, and a hardened drill engine**. Podium inherited PulsePod 1.3's BLE protocol, Kalman RSSI filter, audio synth, storage layer, and drill engine byte-for-byte, then solved the consumer-product leap PulsePod missed: unmistakable identity, hands-free play, multi-person family turns, and zero separate "builder" or "settings" clutter. **PUSZPOD** (Google AI Studio) could not be run or scored because `DayoOdunlami/PUSZPOD` currently contains only AI Studio's single initial `README.md` commit (`4e2d513`, no source code, branches, or releases).

---

## What Was Tested Live vs Read in Code

- **Tested live at `390×844` (simulated pods, real Chromium touch/click):** All five jobs on **PulsePod** (`main` `52cd70d`, `vite preview` on `:4173`) and **Podium** (`harbour` branch `podium`, `vite preview` on `:4174`), counting exact taps and inspecting console errors, layout clipping, and persistence.
- **Read in code only (NOT proved on physical BlazePods here):** Native BLE scanning/unlock (`CapacitorBleTransport.ts`), mid-drill pod disconnects, real Android `BleClient.readRssi()` jitter, native Android TTS (`@capacitor-community/text-to-speech` in Podium vs `window.speechSynthesis` in PulsePod), Android `localStorage` persistence limits, and `@capgo/capacitor-updater` OTA installs.
- **PUSZPOD:** Cloned cleanly after attaching the repo; verified `git show --stat 4e2d513`, branches (`main` only), PRs (none), and releases (none) — only an 11-line boilerplate `README.md` exists.

### Five-Job Press Count Summary (`390×844`)

| Job | PulsePod | Podium | PUSZPOD |
| --- | --- | --- | --- |
| 1. Open -> first light | **1 tap** (`Quick Start`) or **2 taps** (Card -> Start) | **1 tap** (`Go`) | N/A (no code) |
| 2. 4-person game -> winner | **8 taps** (Quiz Buzzers), **fails to show winner on finish**; no 4-player names | **13 taps** once 4 people added (**21** incl. adding 3 names); **Buzzers declares winner**, **Hot potato does not** | N/A |
| 3. Training drill -> improving? | **9 taps** to History; **no multi-session trend** (single-run view only) | **7 taps** to `The wall`; shows **New best vs previous**, **no trend chart or dates** | N/A |
| 4. Add pod, order pods, check charge | **2 taps** (preset count + battery % visible); **cannot reorder pods** | **14 taps** (`Pods` -> `8` -> `Number them` + 8 hits); **hides battery in sim, clips 8 dots** | N/A |
| 5. Change drill, save, find again | **5 interactions** (new custom drill only — **cannot edit presets**); auto-promoted to Featured | **4 taps** (`Change rules` -> edit -> name -> `Save`), **1 tap** (`Yours`) to find again | N/A |

---

## Scores (1–5; 3 = competent/forgettable, 5 = tell a friend)

| Criterion | PulsePod | Podium | PUSZPOD | Evidence |
| --- | :---: | :---: | :---: | --- |
| **1. Speed to first light** | **4** | **5** | — | **PulsePod:** 1 tap via `Quick Start` (or 2 via setup sheet), but a saved custom drill hijacks the hero slot. **Podium:** One permanent yellow `Go` button gets you to a lit pod in 1 tap from any poster with zero setup screen. |
| **2. How it hangs together** | **3** | **5** | — | **PulsePod:** Clean 4-tab layout (`Train / Play / Pods / History`), yet custom drills still live in a separate modal studio and games vs drills feel bolted on. **Podium:** One swipeable poster ribbon, one `Pods / Go / People` bar, and in-place `Change rules` make every part belong to the same mental model. |
| **3. Playing without looking at the phone** | **2** | **4** | — | **PulsePod:** Beeps work, but `audio.ts:91` uses browser `speechSynthesis` which fails silently inside Android Capacitor WebView, forcing eyes on the screen. **Podium:** Wires real native Android TTS (`@capacitor-community/text-to-speech`) that speaks only at key moments (start, 10s, lost life, buzzer name, result) and floods the screen in pod colour. |
| **4. Family play** | **2** | **4** | — | **PulsePod:** No multi-player roster or turn rotation, and `Quiz Show Buzzers` throws away player scores and the winner when stopped. **Podium:** Named multi-player selection (`Who is here?`), `"Sam, your go"` automatic turn hand-off, and named Buzzer wins work well, though `Hot potato` still fails to name a loser/winner. |
| **5. Training depth & showing progress** | **3** | **3** | — | **PulsePod:** Strong single-session sports metrics (fatigue split, L/R symmetry, consistency σ, hit curve, CSV), but zero multi-session trend chart and broken 390px History KPI overflow. **Podium:** Memorable `RunPicture` (thick = fast, thin = slow) and plain-English PB/split callouts, plus new `Your route` drill, but `The wall` tiles aren't tappable, omit dates on drills, and show no trend over weeks. |
| **6. Setting up & looking after pods** | **3** | **4** | — | **PulsePod:** Platform-aware 2-way engine switch, battery %, `Find Lost Pod` RSSI meter, and `Auto Touch-Sensitivity Check`, but no way to reorder pods physically and one-by-one manual pairing. **Podium:** Auto-connect loop on launch, tap-to-number (`Number them`), and draggable room floor map are far smarter, though the 12s soak check is slow, 8 status dots clip at 390px, and it dropped `Find Lost Pod` and the sensitivity check. |
| **7. Look, character & distinctiveness** | **3** | **5** | — | **PulsePod:** Clean dark/light Material-style utility cards with tidy SVG icons — competent, but looks like a polished developer tool rather than a brand you'd describe to a friend. **Podium:** Bold flat colour-blocked posters, Big Shoulders Display type, drawn floor diagrams, and the `RunPicture` give it genuine personality you remember immediately. |
| **8. Engineering & reliability** | **3** | **3** | — | **PulsePod:** Verified BLE CRC32, Kalman RSSI, 14 unit tests, and working GitHub Pages SHA-256 OTA + SW-free native `v1.2.2` shell, but mid-run pod dropouts freeze the engine and `store.ts` silently drops runs after 150. **Podium:** Inherits the exact same `src/ble/`, `store.ts`, and `DrillRunner.ts` dropout bug (credit to PulsePod 1.3), uses stable Capacitor 8 + native TTS, but ships with OTA updates switched off (`release.json` `site: ""`). |

---

## Per-App Assessment

### PulsePod (Antigravity)
- **Best idea to keep:** The verified hardware/delivery foundation — native BLE + Kalman RSSI + `Find Lost Pod` + `Auto Touch-Sensitivity Check` + the live, automated GitHub Actions SHA-256 OTA and APK pipeline (`v1.2.2`, with PWA Service Worker cleanly disabled inside Android).
- **Biggest thing holding it back:** It was engineered as a clean feature dashboard rather than an opinionated physical-room product — no native Android voice caller, no multi-player family roster, no physical pod reordering, no editing existing presets, and safe dark-card UI that still feels generic.

### Podium (Claude)
- **Best idea to keep:** The entire interaction grammar — full-bleed colour posters on one ribbon, `Pods / Go / People` action bar, native Android voice caller (`@capacitor-community/text-to-speech`), tap-to-number + draggable floor map, in-place `Change rules`, `"Sam, your go"` family turn rotation, and the `RunPicture`.
- **Biggest thing holding it back:** It stopped short of finishing the last mile for real daily use — OTA updates are disabled (`site: ""`), it inherited PulsePod's mid-run pod-dropout freeze and 150-session cap without fixing them, `The wall` is a non-interactive gallery with no multi-week HYROX progress view, and it stripped useful hardware tools (`Find Lost Pod`, sensitivity check, `Hotter, colder` pod glow hint).

### PUSZPOD (Google AI Studio)
- **Status:** Empty scaffold (`4e2d513 Initial commit`, `README.md` only). AI Studio created the repo on GitHub without pushing the generated app files. If you push its files later, I can score it into this same table in 10 minutes.

---

## Evidence Screenshots (`390×844`)

| PulsePod Home | Podium Poster Home |
| --- | --- |
| ![PulsePod Train Home](screenshots/pulsepod-home-390.png) | ![Podium Poster Home](screenshots/podium-home-390.png) |

| PulsePod History (390px overflow) | Podium People & The Wall (`RunPicture`) |
| --- | --- |
| ![PulsePod History](screenshots/pulsepod-history-390.png) | ![Podium People and Wall](screenshots/podium-wall-390.png) |

---

## Bugs Found (with Files & Reproduction)

1. **Mid-run pod dropout freezes active drills (SHARED — PulsePod & Podium)**
   - *Files:* `src/ble/CapacitorBleTransport.ts:123–128` and `src/engine/DrillRunner.ts` (no `podManager.onPodsChanged` listener).
   - *Repro (code-audited):* Start any `transition: 'hit'` drill (`Speed Reflex`, `Home Base`, `Hot Potato`, `Tug-of-War`, `Your Route`). If the currently lit pod drops BLE connection, `activeCues` keeps waiting for a tap from the removed `podId` indefinitely; in `Home Base`, slot reindexing silently reassigns Pod 1 mid-drill.
2. **Silent history truncation at 150 sessions (SHARED — PulsePod & Podium)**
   - *File:* `src/storage/store.ts:183` (`[session, ...existing].slice(0, 150)`).
   - *Repro (code-audited):* Save 151 runs across the family; the oldest run (and its PB) is silently deleted with no warning or backup.
3. **PulsePod: `Quiz Show Buzzers` loses player scores and winner on finish**
   - *File:* `src/components/LiveArenaOverlay.tsx:100–160` and `src/domain/drills.ts` (`SessionRecord` omits `buzzerScores`).
   - *Repro:* `Play` -> `Quiz Show Buzzers` -> buzz `Pod 2` -> `+1 Pt & Next Question` -> `Stop & All Pods Off`. Summary shows solo `Avg Reaction` and `NEW PB` instead of who won.
4. **PulsePod: History KPI label truncation & `±105 ms` border overflow at `390×844`**
   - *File:* `src/components/HistoryPanel.tsx` / `src/styles.css` (`.live-metrics-row` 4-column grid).
   - *Repro:* Complete a drill -> open `History` at `390px` width. Top cards render `AVG R...`, `FASTE...`, `CONSI...`, `ACCU...`, and `±105 ms` overflows its card border (see screenshot above).
5. **PulsePod: `AVG REACTION` prints `"0 hits"` when stopped early with 0 hits & 1 miss**
   - *File:* `src/components/LiveArenaOverlay.tsx:114`.
   - *Repro:* Start `30s Speed Reflex` -> let 1 pod time out (0 hits, 1 miss) -> `Stop & All Pods Off`. `AVG REACTION` card displays `0 hits`.
6. **PulsePod: Voice callouts (`Colour Hunt`) silently fail on Android**
   - *File:* `src/engine/audio.ts:91–102` (`window.speechSynthesis` is unsupported/unreliable in Android Capacitor WebView).
7. **Podium: OTA updates are disabled in the shipped repo**
   - *Files:* `podium/release.json:1` (`"site": ""`) and `podium/src/ui/updates.ts:5,15`.
   - *Repro (code-audited):* Tap `Pods` -> `Check for updates` on Android -> always returns `{ kind: 'off' }` ("Updates are not switched on yet.").
8. **Podium: `Hot potato` never names a loser/winner for 4 players; `Buzzers` ties break arbitrarily and scores vanish on The wall**
   - *Files:* `podium/src/ui/App.tsx:85–86` and `podium/src/ui/Play.tsx:52,73`.
   - *Repro:* Add 4 people in `People` -> run `Hot potato` through all 3 rounds -> result shows only `"Boom! / Passed 4 times"`. In `Buzzers`, tie `Sam 1, Alex 1` -> `top[0][0] wins` wrongly crowns whoever had the lower pod slot; on `The wall`, the saved card says `"Buzzers / Me, 28 Dec"` with no winner.
9. **Podium: 8-pod dot tray clips offscreen at `390×844` & `favicon.ico` 404/403**
   - *File:* `podium/src/ui/App.tsx:115` and `podium/src/ui/style.css` (`.tray`).
   - *Repro:* Open `Pods` -> select `8` -> `Done`. The 8 white dots overflow both sides of the `8 pods` button (see Podium screenshot above).
10. **Podium: `Hotter, colder` hangs silently in Web BLE with no explanation**
    - *File:* `podium/src/ui/Play.tsx:89–108` (`readRssi` returns `null` forever; UI stays on `"Listening / Keep moving"`).

---

## The Final App: Keep, Cut, and First 5 Things to Build

### Keep
- **From Podium:** Full-bleed poster ribbon (`Yours / Train / Games`), `Pods / Go / People` action bar, native Android TTS caller (`@capacitor-community/text-to-speech`), tap-to-number + draggable floor map, in-place `Change rules`, multi-person turn rotation (`"Sam, your go"`), `Your route` mode, and `RunPicture`.
- **From PulsePod:** Verified BLE stack, live GitHub Actions SHA-256 OTA + APK pipeline (SW disabled on native), `Find Lost Pod` RSSI sheet, `Auto Touch-Sensitivity Check`, `Hotter, colder` Stealth vs Blue->Red Glow Hint toggle, and deep per-session coaching metrics (consistency σ, L/R symmetry, fatigue split, raw CSV).

### Cut
- Separate `Builder` modal/tab (replace with Podium's in-place `Change rules` + colour picker).
- Heavy dashboard chrome, idle `00:00.0` clocks, and `0 / — / 0 / 0` empty boxes before a run starts.
- Podium's mandatory 12-second blocking soak wait after pairing pods (make drop-detection a live non-blocking status toast instead).
- Confusing Web BLE controls inside native Android (keep PulsePod's platform-aware hiding).

### First 5 Things to Build (in order)
1. **Unify onto Podium's UI + PulsePod's live OTA/CI pipeline** (point `release.json` at GitHub Pages, keep Capacitor 8 + native TTS + SW-free native shell so Dayo gets 1-tap OTA from day one).
2. **Fix mid-run BLE pod-dropout recovery** in `DrillRunner.ts` (listen to `onPodsChanged`, immediately re-cue another live pod if a lit pod drops, announce `"Pod 3 dropped"` via caller, and pause safely if below `minPods`).
3. **Make `The wall` show real HYROX & training progress** (tappable Run Picture cards -> PulsePod's coaching breakdown + multi-session trend sparkline per drill/athlete + dates + move storage from 150-cap `localStorage` to IndexedDB with JSON/CSV export).
4. **Fix family multiplayer end-to-end** (cap `Buzzers` to selected player count, handle ties honestly, persist winners on `The wall`, and add real player-elimination / caught-pod naming to `Hot potato`).
5. **Bring back `Find Lost Pod` + `Auto Touch-Sensitivity Check` + `Hotter, colder` Glow Hint** neatly inside Podium's `Pods` sheet and `Hunt` screen (and fix the 8-dot tray overflow at 390px).

---

## What None of the Three Has Thought Of

1. **HYROX Compromised-Reflex Blocks (Work -> Pod Sprint -> Work):** HYROX isn't fresh-legs reaction speed; it's decision-making at 175 bpm right after sleds, burpees, or ski erg. None of the apps has an **EMOM / Compromised-Fatigue Circuit** where the caller cues a 90s work block (or waits for a "pod tap when you're off the rower") and then fires a 20s cognitive `Red light` / `Your route` burst — comparing your **Fresh vs Fatigued** reaction decay across rounds 1 to 8!
2. **Kid-Safe "Tap to Claim Your Pod" Family Lobby:** Instead of an adult typing names on a phone before `Buzzers` or `Tug of war`, flash all pods white and have each child run up and smack their own pod to claim their colour and slot (`"Pod 1 ready, Pod 2 ready..."`) — zero phone passing, pure physical setup.
3. **Audio-Only "Phone in Pocket" Auto-Next-Round Mode:** When solo training outdoors or in a busy gym, let a **double-tap on Pod 1** act as "Run Again" (and a long pause/triple-tap as "Next Drill"), so your phone can stay zipped in a bag for an entire 30-minute workout.
4. **Physical Pod Battery Telemetry Before You Leave the House:** None of the apps remembers the *last known battery %* of your saved pods while disconnected — showing *"Last seen: Pod 4 was at 14%"* prevents discovering a dead pod at the gym.

---

## Three Decisions for Dayo

1. **Base repo & name:** **Recommend building on Podium's codebase/design as the app shell** (moved into `DayoOdunlami/pulsepod` `main` so your existing APK/OTA URLs keep working seamlessly, or keeping the name **Podium** on a clean release — your call on the name).
2. **Wait for PUSZPOD (AI Studio) or move straight into merging Podium + PulsePod?** **Recommend moving straight ahead unless you want to push AI Studio's code into `PUSZPOD` first** — Podium already nails the consumer visual bar you were looking for.
3. **First milestone scope:** **Recommend shipping the unified Podium-UI + PulsePod-OTA + Dropout-Fix + HYROX Progress build first**, then adding the HYROX Compromised-Fatigue Block & Tap-to-Claim Family Lobby as the very next 1-tap OTA drop.
