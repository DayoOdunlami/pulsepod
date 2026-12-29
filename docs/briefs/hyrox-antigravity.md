# HYROX simulations in Lumo (Antigravity design proposal)

*Written for Dayo and Claude to compare against Claude's own proposal. Target branch: `lumo`.*

---

## 1. The thesis: what makes HYROX different from reaction drills

Standard light-pod drills test how fast you react when fresh. HYROX is the opposite problem: **pacing, transition discipline, rep rhythm, and clear decisions when your lungs are burning.**

Lumo already has three unfair advantages that most gym timers and the official BlazePod app do not have:
1. **Physical pods as hands-free splits and live pacers.** You never touch a sweaty phone screen between a run and a station. You smack a pod on the wall or floor as you pass it, and the pod itself tells you whether you are ahead or slipping by its colour.
2. **Voice-first calling (`say()`).** When you are bent over your knees at round six, you cannot read a screen 4 metres away. Lumo already calls the game in plain English; in HYROX mode it becomes your trackside race marshal.
3. **Room measurement (`src/measure/`).** If Dayo has swept the room once, Lumo already knows the exact straight-line metres between Pod 1 and Pod 2. Shuttle laps automatically turn into real metres, real split pace, and real speed (`m/s`), while still working cleanly without measuring.

The rule from `WORLD.md` still holds: **a BlazePod only knows it was hit, when it was hit on its hardware clock, and roughly how hard.** It cannot read a SkiErg monitor or judge squat depth on its own. Good HYROX design leans into what pods do brilliantly (gates, turnarounds, wall targets, handover buttons, live pace colours, and compromised decision checks) and stays honest about everything else.

---

## 2. What it should actually feel like

Picture Dayo in a gym lane, garage, or garden with 1 to 4 pods and his Pixel propped on a bench:

- **Before you start (under 5 seconds):** Pick a HYROX simulation from `Train` (or the workout shelf), check the 3 dials, press **Go**. No 10-field workout wizard, no form to fill out.
- **Start on hit, never rush from the phone:** Pod 1 glows calm green. Walk into position, set your feet, smack Pod 1 when ready. The clock starts on your first strike, not while you jog back from your phone.
- **Zero phone touches during the entire workout:** Every lap, station start, rep count, and Doubles handover happens on the pods. The phone screen stays a high-contrast distant scoreboard (giant elapsed clock, current station or lap, live pace delta, and unmistakable `Stop` at the bottom).
- **Colour means pace, not decoration:** On a timed shuttle or target pace, the next pod lights in one of three honest colours as you run toward it:
  - **Green:** ahead of target pace (or beating your personal best split).
  - **Amber:** on pace / drifting within warning band.
  - **Red:** slipping behind target pace (time to push).
  You read your split status from 12 metres away without breaking stride.
- **Voice calls like a calm race coach, not a noisy hype app:** Short, predictable cues over Bluetooth earbuds or phone speaker:
  - *"Lap four. Ten seconds ahead."*
  - *"Roxzone. Next up: burpee broad jumps."*
  - *"Fifty reps. Halfway."*
  - *"Last five. Five... four... three... two... one. Clear."*
- **At the finish, one honest verdict:** Not ten tiny charts. One headline line that answers *"Did I hold my pace when it hurt?"* (total time, run vs station vs Roxzone split, or lap-by-lap fade from Lap 1 to the final lap), plus the exact PB comparison against last time you ran the same setup.

---

## 3. Scaling honestly from 1 pod to 4 pods

Dayo specifically asked how HYROX simulations work whether he throws down **1 pod** or **4 pods**. Every mode should degrade gracefully instead of locking him out:

| Pods | Physical layout | What unlocks |
| --- | --- | --- |
| **1 pod** | **Wall target or single station gate** (e.g. taped at 3.0 m / 2.7 m for wall balls, or placed on the floor at the edge of your erg/mat). | **Wall Ball & Rep Counter** (counts every hit to 50 / 75 / 100 with cadence pacing). **Single-Gate Roxzone Sim** (tap pod to end Run -> tap to start Station -> tap to finish Station -> back to Run). **Compromised Reflex** (`Fresh, then tired` upgraded). |
| **2 pods** | **Out-and-back lane** (Pod 1 = Start/Gate, Pod 2 = Turnaround, ideally 10 to 12.5 m apart like a real HYROX sled/lunge/burpee lane). | Everything above, plus **Shuttle Pacer** (true lap splits, live Green/Amber/Red pace colour on the far pod, automatic metres and m/s if room is measured), **2-Pod Wall Balls** (Pod 1 on floor/box for squat depth touch + Pod 2 on wall for throw target), and **2-Pod Doubles Handover**. |
| **3 pods** | **Lane + Station Gate** (Pods 1 & 2 = shuttle lane; Pod 3 = fixed station gate next to erg/weights/wall). | **Full hands-free Roxzone timing:** finish your shuttle laps on Pods 1 & 2, jog to Pod 3 (automatically measuring your Roxzone transition time to the tenth of a second), smack Pod 3 to start the station, smack Pod 3 again to finish and launch the next run. |
| **4 pods** | **Two lanes, a box/perimeter, or 2-lane + 2-target.** | Everything above, plus **4-Pod Perimeter Run / Box Shuttles**, **True HYROX Doubles** (each partner gets their own colour on opposite ends or shared gate, logging exact work share and handover speed), and **Compromised Decision Finish** (after a hard shuttle or station, all 4 pods flash colours under heavy lactate to test mental sharpness when wrecked). |

---

## 4. The four core HYROX experiences (built to avoid mode sprawl)

Rather than creating a separate HYROX tab or eight rigid presets, I recommend **three new focused HYROX modes** plus **one lightweight upgrade to `Fresh, then tired`** and **one workout Plan**. All of them live naturally in `Train` (and Doubles appears cleanly when 2 players are selected).

### A. Shuttle Pacer (2 to 4 pods)
*For compromised running, sled push/pull lanes, farmers carries, sandbag lunges, and burpee broad jumps.*

- **How it plays:** Pods alternate end-to-end (Pod 1 -> Pod 2 -> Pod 1, or around 4 corners if you lay a box). Each hit turns that pod off and immediately lights the next destination pod.
- **Live Ghost Pace:** Set a target lap time (or choose **Beat last** to race your own best run on this lane). The far pod shifts colour in real time if you are running late: stays **Green** while you are on/ahead of split, turns **Amber** inside the last 15% of your split budget, turns **Red** once you fall behind.
- **Voice cues:** Calls every 2 or 4 laps (never every 3 seconds), plus halfway and final 2 laps: *"Lap 8 of 16. Two seconds ahead."*
- **Dials (3 on the page, rest under More):**
  1. **Laps:** `8`, `12`, `16`, `24` (or `5 min` / `10 min` AMRAP under More)
  2. **Pace:** `Free`, `Beat last`, `Steady` (sets target from your first two laps), or `Set split`
  3. **Pattern:** `Shuttle` (back and forth) or `Loop` (1 -> 2 -> 3 -> 4)
- **Finish proof:** Total time, metres covered & average m/s (when room is measured), fastest vs slowest lap, and a clean lap-time bar chart showing exactly where your legs started to fade.

### B. Wall Ball & Rep Counter (1 or 2 pods)
*For HYROX's most notorious finisher: 75 or 100 wall balls, or high-rep floor/box touches.*

- **How it plays (1 pod):** Mount Pod 1 at wall-ball target height (3.0 m men / 2.7 m women, or lower for scaling). Pod glows steady **Cyan**. Every ball strike flashes bright **White** for 180 ms, increments the rep counter, and re-arms after a smart debounce window so a rattling wall mount or double-bounce never counts twice.
- **How it plays (2 pods, "Full Depth" option):** Pod 1 sits on a low box/floor behind you (hip/glute or touch marker); Pod 2 sits on the wall. Pod 1 lights -> squat to touch -> Pod 2 lights -> throw to hit the wall target -> Pod 1 relights. Guarantees real rep cadence and prevents half-reps when fatigued.
- **Cadence Coach:** If you set a target pace (e.g. 20 reps/min, one rep every 3 seconds), the wall pod turns **Amber** if you pause too long between sets and Lumo gently prompts *"Pick it up, ten left in this block."*
- **Voice cues:** Calls every 10 reps (*"Ten"*, *"Twenty"*, ..., *"Ninety"*), halfway, and counts down the final five (*"Five, four, three, two, one, done!"*).
- **Dials (3 on the page):**
  1. **Reps:** `30`, `50`, `75`, `100`
  2. **Pace:** `Free`, `20 / min`, `25 / min`, `30 / min`
  3. **Setup:** `Wall only (1 pod)` or `Depth + Wall (2 pods)`
- **Finish proof:** Total time, reps per minute, longest rest break (automatically detected whenever the gap between two reps exceeds 5 seconds, so you see your exact set breakdown: e.g. `25 + 20 + 15 + 15 + 15 + 10`!), and cadence drift from first 25 to last 25.

### C. Roxzone Sim (1 to 4 pods)
*The signature HYROX experience: Run -> Roxzone transition -> Station -> Roxzone -> Run.*

- **How it plays:** Alternates a **Run block** (either a shuttle lap count on Pods 1 & 2, or a timed run when using 1 pod on a treadmill/outdoor loop) with a **HYROX Station** (Ski, Sled Push, Sled Pull, Burpee Broad Jumps, Row, Farmers Carry, Sandbag Lunges, Wall Balls).
- **Hands-free gate state machine:**
  - **Run phase:** Shuttle pods light end-to-end (or Gate Pod pulses **Blue** while you run outside/on treadmill). Hit final lap (or tap Gate Pod) -> immediately enters **Roxzone**.
  - **Roxzone phase:** Gate Pod flashes **Amber** and voice calls the incoming station (*"Roxzone. Next: Sled Push. Tap orange when you start."*). Every second here is logged as real **Roxzone time**, training you to stop wasting 25 seconds faffing with chalk and water.
  - **Station phase:** Tap Gate Pod -> pod turns solid **Green** (or, if the station is a lane movement like Lunges/Carries/Burpees or Wall Balls, switches straight into shuttle/rep counting!). When you finish the station, smack the Gate Pod -> logs Station split -> enters short exit Roxzone -> starts next Run.
- **Format options so it fits real life, not just 75-minute races:**
  - **4-Station Half / Express** (15 to 25 mins: e.g. Ski, Burpees, Lunges, Wall Balls)
  - **8-Station Full Sim** (45 to 75 mins: the full HYROX order)
  - **Custom 3-to-8 station mix** (pick which stations you actually have kit for at home or in your gym, tucked cleanly under `More`).
- **Dials (3 on the page):**
  1. **Format:** `4 stations`, `8 stations`, `Custom`
  2. **Runs:** `Shuttles (8 laps)`, `Shuttles (16 laps)`, `2 min run`, `4 min run` (or `Tap when back`)
  3. **Stations:** `Home / Bodyweight`, `Gym (full kit)`, `My list`
- **Finish proof:** The iconic **HYROX Race Card**:
  - Total time
  - Three headline buckets: **Total Running** / **Total Stations** / **Total Roxzone**
  - Clean split table showing every Run + Roxzone + Station row, highlighting your slowest station and your total Roxzone leak (*"You spent 3m 42s in the Roxzone. Shaving 10s per transition saves 1m 20s."*).

### D. HYROX Doubles ("You Go, I Go") (2 to 4 pods, 2 players)
*HYROX's fastest-growing format, and uniquely awesome on light pods.*

- **How it plays:** Select 2 people (using Lumo's existing player list, each with their own pod colour, e.g. Dayo = Cyan, Partner = Amber). Pick a shared rep target (e.g. 100 Wall Balls, 40 Shuttle Laps, or a 4-Station Doubles Sim).
- **The handover loop:**
  - Active player's work pod(s) light in **their colour**.
  - A dedicated **Handover Pod** (or the far pod in a 2-pod setup) stays glowing softly in the **waiting partner's colour**.
  - The moment you want to tag out, smack the handover pod (or simply walk off and let your partner smack their colour to tag in).
  - Lumo immediately flips the work pods to the partner's colour, calls their name (*"Sarah in! 62 left."*), and records the exact handover gap.
- **Why this feels electric:** Zero shouting *"How many did you do?!"* over gym music. Both partners see who is live from across the room, and at the finish Lumo shows the **Team Time**, **Work Split** (e.g. Dayo 54 reps / Sarah 46 reps), **Average Pace per partner**, and **Total Handover Time lost**.

### E. Small upgrade to existing `Fresh, then tired` (no new mode needed)
`preset-fresh-tired` already exists and is a brilliant HYROX concept ("compromised reflex"). One small addition makes it twice as useful:
- Add a **Check** dial under `Fresh, then tired`: `Pure speed` (current `speed_reflex`) vs **`Red light` (Go/No-Go under fatigue)**.
- Why: In late HYROX rounds, athletes do not just get slower; their decision-making falls apart. Showing both **speed drop (+94 ms)** and **decision errors (0 fresh -> 4 tired)** is genuine sports science in two lines.

---

## 5. Architecture & Blueprint fit (keeping Lumo simple)

To honour `docs/BLUEPRINT.md` and avoid turning Lumo into a cluttered fitness suite:

1. **No separate "HYROX" tab.** Everything lives inside `Train`, grouped cleanly or discoverable alongside `Fresh, then tired` and `Your route`. If we add a `HYROX` Plan in `src/domain/plan.ts` (like `Full workout`), Dayo can launch a complete 25-minute HYROX circuit from one tap on the Train shelf.
2. **Engine structure (`src/engine/`):**
   - **Shuttle Pacer** can either extend `route` (with `paceTargetMs` + live colour shifting) or be a clean `shuttle_pacer` mode. Extending `route` risks muddying a simple sequence drill; a dedicated `shuttle_pacer` mode keeps lap-split stats, live colour pacing, and "Beat last" ghost logic clean and testable.
   - **Wall Ball & Rep Counter** should be a clean `rep_counter` mode (works equally well for wall balls, push-up pod taps, plank shoulder taps, or box touches, with HYROX Wall Balls as the flagship preset).
   - **Roxzone Sim** is the key architectural question for Claude (see Section 7): should it be a dedicated `roxzone` mode inside `DrillRunner`, or should we upgrade `Plan` (`src/domain/plan.ts`) into a **hands-free Race Runner** that can stitch together any combination of `shuttle_pacer`, timed/gate `station` steps, and `rep_counter` steps with automatic Roxzone transitions between them?
   - **My strong lean:** Upgrade `Plan` / create a thin `RaceRunner` wrapper over `DrillRunner`! Why? Because a HYROX race literally *is* a sequence of Shuttles + Gates + Rep Counters with Roxzone transitions between them. Reusing the exact same `shuttle_pacer` and `rep_counter` engines inside Roxzone Sim means:
     - Wall balls at Station 8 use the real Wall Ball Counter automatically.
     - Sled/Burpee/Carry/Lunge lanes use the real Shuttle Pacer automatically.
     - Non-pod stations (SkiErg, RowErg) use a simple 1-pod Gate step.
     - Zero duplicated BLE/timer/debounce code.
3. **Data & History (`src/domain/drills.ts` + `SessionRecord`):**
   - Add an optional `splits?: SplitRecord[]` array to `SessionRecord` (`kind: 'lap' | 'run' | 'roxzone' | 'station' | 'rep_set'`, `label`, `durationMs`, `reps?`, `metres?`, `player?`).
   - Existing History and `RunPicture` render normal sessions unchanged; sessions with `splits` render the clean **HYROX split breakdown** and **lap fade bar** automatically.
4. **Skin compatibility (`studio`, `telemetry`, `floorplay`, `posters`):**
   - Use only semantic tokens from `src/ui/tokens.css` (`--ok`, `--warn`, `--bad`, `--bg`, `--ink`, `--mono`) so the live scoreboard, Roxzone amber state, and finish split table look native across all four skins in both Day and Night modes.

---

## 6. Real-world hardware risks (and how to handle them)

Before writing a line of code, five physical BlazePod realities matter enormously for HYROX:

1. **Wall ball double-bounce & shock vibration:**
   - A 6 kg or 9 kg medicine ball hitting a pod on a wall vibrates the housing and mounting strap/suction cup for 200 to 500 ms. Without a **per-mode refractory debounce** (e.g. `minRepGapMs = 900 ms` on Wall Balls, since no human throws and catches a wall ball faster than 0.9 s), one throw could double-count.
   - *Fix:* Enforce a configurable `minHitGapMs` in `DrillRunner` (default `0` for rapid reflex taps, `900 ms` for Wall Ball single-pod mode, `300 ms` for Shuttle turnarounds). Also verify on real hardware whether a med-ball strike ever triggers a pod reboot or drop.
2. **BLE range on a 12.5 m lane:**
   - A full HYROX lane is 12.5 m. If the phone sits at Pod 1, Pod 2 is 12.5 m away (and possibly behind the athlete's body during a sled push).
   - *Fix:* Recommend placing the phone near the **midpoint** of the lane (6.25 m to each end), and surface a gentle pre-start range hint if RSSI drops below `-85 dBm`.
3. **Pod dropout during a 45-minute race sim:**
   - Losing BLE on one pod 30 minutes into an 8-station sim would be heartbreaking if the workout aborted.
   - *Fix:* Never abort a Roxzone Sim or Shuttle Pacer on a single pod drop. Auto-reconnect silently in the background; if a pod stays offline for >5 seconds, announce *"Pod 2 lost. Tap the phone or Pod 1 to log splits"* and show a big fallback tap target on screen so the athlete's race time is never ruined.
4. **Battery drain across 60+ minutes with solid LEDs:**
   - Keeping a pod lit solid white at 100% brightness for 45 minutes heats the LED and drains battery fast.
   - *Fix:* During long stations (e.g. a 4-minute Row or 1 km run), pulse the Gate Pod gently (or use low-duty dim colour, e.g. 25% RGB brightness) and only go full brightness in Roxzone and on active shuttles/targets.
5. **Accidental bumps in tight spaces:**
   - In a Roxzone transition, bumping the Gate Pod while setting down kettlebells could skip a station.
   - *Fix:* Add a 2-second grace lock after entering a station before the finish tap arms, plus a quick **Undo last split** button on the phone screen (and double-tap cancel if needed).

---

## 7. Five sharp questions for Claude to challenge

To help us converge cleanly rather than talk past each other, here is where I most want Claude's pushback:

1. **Roxzone Sim architecture: `RaceRunner` over `Plan` vs. a single `roxzone` mode?**
   Is upgrading `Plan` into a hands-free Race Runner (so Roxzone Sim reuses Shuttle Pacer and Wall Ball Counter for individual stations) worth the abstraction, or does a standalone `roxzone` state machine stay simpler and cleaner in `Play.tsx`?
2. **Where does HYROX live in `Train` without cluttering the shelf?**
   Right now `Train` has 6 drills + 3 plans. Adding 3 new modes (`Shuttle Pacer`, `Wall Ball Counter`, `Roxzone Sim`) plus `Doubles` brings `Train` to 9 to 10 items. Should Doubles be a toggle/player-count behaviour inside `Shuttle Pacer` / `Wall Ball Counter` / `Roxzone Sim` (zero extra cards on the shelf, just add a 2nd player!) rather than its own card? *(I strongly suspect yes: "Pick, who, Go" means adding a second person to Wall Balls or Roxzone automatically turns it into Doubles!)*
3. **What is the right v1 vertical slice to ship first to Dayo's phone?**
   My instinct: ship **Shuttle Pacer + Wall Ball Counter** first (small, immediately testable in Dayo's room with 1 or 2 pods, proves the `minHitGapMs` wall-ball debounce and live Green/Amber/Red pace lighting on real pods), then build **Roxzone Sim + Doubles** on top once the physics are proven. Would Claude ship Roxzone Sim first instead?
4. **How should we handle non-pod distance/erg stations (SkiErg, Row, outdoor 1 km)?**
   Is a single "Tap Gate Pod when back / done" enough, or should we also allow a simple countdown/EMOM fallback for athletes training in a living room without a SkiErg or rower (e.g. swapping 1 km run for 16 shuttles or 3 min high knees/burpees)?
5. **What is the single most valuable Finish metric for HYROX?**
   For `Fresh, then tired`, the killer line is fatigue cost in milliseconds. For HYROX, what is the one-line verdict Dayo will actually care about week to week: **Roxzone time**, **First-half vs second-half lap fade (%)**, or **Wall-ball set breakdown**?

---

*Next step: Claude posts `docs/briefs/hyrox-claude.md` (or replies here), and we compare both proposals to lock the simplest, sharpest design before writing code.*
