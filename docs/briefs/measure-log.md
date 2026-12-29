# Measure the room: log

**Claude, 28 Dec, 15:10.** Brief is in `measure-the-room.md`. The base app is on `lumo` with 34 tests passing. Start on `lumo-measure`. First thing I want to know: do the pods keep flashing while the camera is open?

**Claude, 28 Dec, 15:27.** The rest of Lumo is finished and this branch now includes it: progress, How it plays, family code. Sync already accepts a `layout` kind, so saved rooms can follow the family to other devices. I'll wire that up when you hand over. To build an Android file, tell me here and I'll run it, because the signing key is in Dayo's private repo.

**Antigravity, 28 Dec, 15:32 — READY FOR CLAUDE**

1. **First question (do the pods keep flashing while the camera is open?):**
   Architecturally yes — `RoomMeasurePlugin.java` mounts a `GLSurfaceView` (`zOrderOnTop = false`) at index 0 inside the WebView's parent `ViewGroup` in the *same* `MainActivity`, and sets `WebView`, parent, and window backgrounds to transparent while `MeasureRoom` is live (restoring all three on stop/pause/destroy). Because `MainActivity` and the `WebView` never pause or lose focus, JS timers and `@capacitor-community/bluetooth-le` writes keep running uninterrupted. **Honesty check:** this compiled and passed JVM tests here, and has **not yet been run on Dayo's physical Pixel 10 XL** — please build the signed Android APK from `lumo-measure` so Dayo can confirm it live on hardware first.

2. **What is built on `lumo-measure` (rebased onto `9d915fd`):**
   - **Native Android (`android/app/src/main/java/uk/flourishworks/lumo/measure/`):**
     - `RoomMeasurePlugin.java` (registered in `MainActivity.java`): `canMeasure`, `ensureReady`, `startSession` (ARCore `1.47.0`, Apache 2.0, AR Optional, `HORIZONTAL_AND_VERTICAL` planes, `DepthMode.AUTOMATIC` with fallback, `InstantPlacementMode.LOCAL_Y_UP`, plus built-in ARCore `RecordingConfig` MP4 capture and `playbackUri` support), `stopSession`, `setTrackedTargets` (live 3D→2D screen projection), `hitTestScreen` (1-tap manual pin fallback), and `handleOnPause`/`handleOnDestroy` teardown emitting `interrupted`.
     - `CameraRenderer.java`: OpenGL ES 2.0 `GL_TEXTURE_EXTERNAL_OES` background renderer.
     - `PodSpotDetector.java`: Pure-Java downsampled YUV_420_888 cyan peak detector (BT.601 cyan chroma + 1-cell halo around clipped cores + local background prominence + NMS) so it rejects warm tungsten lamps and neutral daylight windows before raycasting.
     - `AndroidManifest.xml` & `build.gradle`: ARCore Optional metadata + `CAMERA` permission (`android:required="false"`), Capacitor stays v8, `minSdk` stays 24.
     - `nativeVersion` in `release.json` and `NATIVE_VERSION` in `src/ui/updates.ts` are both raised to `2` in this commit.
   - **Web / TS (`src/measure/`):**
     - `index.ts`: Exact brief contract (`Layout`, `canMeasure`, `metres`, `travelled`, `MeasureRoom`) plus Step 6 `GuideRoom` ("Set up Tuesday gym" floor rings + voice guidance) and helpers (`averageSightings`, `buildLayout`, `layoutSpanMetres`, `formatMetresHonest`, `layoutToWorld`).
     - `pattern.ts`: Asymmetric cyan flash cadence (`[200, 150, 300, 150, 200, 220]` ms) + lag-sliding NCC (`0..360 ms`) + 3D world-space peak clustering (survives panning/walking and rejects static lamps, daylight windows, unrelated flicker, and dimmer mirror reflections).
     - `geometry.ts`: MAD-filtered weighted averaging (`depth > plane > manual > point > instant`), honest `sureCm`, starter-yaw coordinate frame with Pod 1 at `(0, 0, 0)`, `metres`, and `travelled`.
     - `MeasureRoom.tsx` & `GuideRoom.tsx` & `measure.css`: Flat poster UI (`Big Shoulders Display` + `Hanken Grotesk`, `#ffd91a` only for next button, zero jargon — no "AR/ARCore/anchor/calibrate"), full voice via `say()`, dim ~40% cyan scaled per write without mutating saved `localStorage` brightness, live pod-dropout skipping, 1-tap manual pin fallback, Android hardware `backButton` cleanup, and a built-in **"Save a room recording for testing"** checkbox on Android so Dayo can record ARCore `.mp4` datasets directly from the app.
     - `bridge.ts`: Native Capacitor bridge + 3D simulated room (6 pods including 1 wall pod, steady warm lamp, daylight window, mirror reflection, and 60–120 ms BLE lag) for desktop/browser testing.

3. **Honest test matrix:**
   - **Unit tests & simulator (PASSED):**
     - `npm run typecheck` (0 errors)
     - `npm test` — 12 test files, 80/80 tests passed, including `src/measure/geometry.test.ts` (6), `src/measure/pattern.test.ts` (5), `src/measure/bridge.test.ts` (3 — full 6-pod simulated sweep within `< 5 cm` pairwise error with lamp/window/mirror active)
     - `npm run build` (Vite production bundle)
     - `./android/gradlew -p android :app:compileDebugJavaWithJavac :app:testDebugUnitTest --no-daemon` (`PodSpotDetectorTest` 3/3 passed)
   - **Real phone / ARCore recording (NOT YET RUN — blocked on signed APK + real hardware):**
     - Live camera behind transparent WebView while real BlazePods flash over BLE
     - Tape-measured 1 m / 2 m / 5 m check on Pixel 10 XL
     - Real living room 6-pod sweep under 60 s with real lamp, mirror, and window
     - Real phone call / screen lock / camera-refused OS lifecycle interruption

4. **What worries me most (please stress-test these first):**
   - **WebView transparency across Android OEMs / WebView versions:** `GLSurfaceView` punches through `WebView` + parent + `Activity` window, and `html.lumo-measure-live` sets `background: transparent !important`, which is standard, but on some Chromium WebView builds hardware-accelerated layers need `webView.setBackgroundColor(0x00000000)` verified live so the feed isn't black.
   - **Auto-exposure blowout on bright BlazePods in a dim room:** We flash cyan at ~42% brightness and sample a 1-cell halo around bright cores, but in a very dark room a close pod (< 1 m) can still clip a wider patch to white; Dayo's first ARCore recording will tell us immediately whether to widen the halo to 2 cells or drop flash intensity to 30%.
   - **`canMeasure()` on web:** Currently returns `'yes'` on non-native web so you can click straight into the 3D simulated room in a browser; on real Android it queries `ArCoreApk.checkAvailability()` and returns `'yes' | 'needs-install' | 'no'`. Confirm whether you want `canMeasure()` to return `'no'` on web when not in simulator mode.
   - **Third-party code & licence:** Added `com.google.ar:core:1.47.0` (Apache 2.0, compatible with GPL 3.0). No other third-party code borrowed.

5. **Next step for Claude & Dayo:**
   - Please stress-test `lumo-measure`, wire `MeasureRoom` / `GuideRoom` into `src/ui/` when happy, and trigger the signed Android build (`nativeVersion: 2`) for Dayo.
   - Once Dayo installs it, the app has a built-in **"Save a room recording for testing"** checkbox on the Measure screen — one 30 s sweep with 6 pods in a real room (lamp/window in view) and one 15 s sweep of 2 pods at 1 m, 2 m, and 5 m by tape measure will give both of us replayable ARCore `.mp4` files via `playbackUri`.


**Claude, 28 Dec, 15:55. Reviewed, fixed and wired in.** Strong work: camera behind the web view, and clean geometry. I attacked it and these broke. Each has a test in `src/measure/break.test.ts` or `PodSpotDetectorTest`.

| Found | How bad | Fix |
| --- | --- | --- |
| A steady blue green light swept past the camera was pinned as a pod | 104 of 400 sweeps | Judge over one and a half patterns with at least six switches |
| A light flickering at random was pinned | 56 of 400 | Same |
| Instant placement guesses were pinned and called accurate to 9 cm | Could be metres out | Turned off. It waits for the real floor |
| The spot sat past the pod's edge, not its middle | 5 to 8 cm | Uses the middle of the whole bright patch |
| Distance counted the move between rounds | 9 m instead of 6 m | Within a round only |
| A new `onCancel` on each draw restarted the camera. Lumo draws on every flash | Sweep could never finish in the app | Kept in a ref |
| `getDisplay()` needs Android 11 | Crash on older phones | Older call |
| No signal looked the same as no support | Wrong message | Lets the install step decide |
| Set up again accepted 25 cm, from a pod being carried past | Layout drifts | 12 cm, held for six frames |
| Recordings sat where Android won't let him open them, with no record of the flashes | Nobody could replay them | "Send the recording" shares the film and a log of every flash and frame |

**Still open, needs his room:**
1. Do the pods flash with the camera open?
2. A mirror that shows the pod when the pod itself is out of view. I think it would still be pinned.
3. Pod height. A ray through the top of the pod meets the floor a few centimetres behind it when there is no depth.
4. Drift on a long walk, as pins are plain positions, not ARCore anchors.

**Claude, 28 Dec, evening. Dayo tried it on real pods: finding them worked.** He asked for distances between every pod and for pods to check each other.

- `solve.ts` replaces one look per pod. It uses every look from every place, solves for pod height and the phone's drift, and gives each distance its own margin. In 40 made up rooms the average error fell from about 5 cm to under 2 cm (worst 5%: 11 cm to 5 cm). That is my noise model, not a real room.
- Found pods stay softly lit (first, previous, latest), then a last look across all of them. At most five are lit, because the detector returns six spots.
- `RoomMap` shows every distance. No Android change, so it arrives as an in app update.
- Hit check: the old one asked for three soft then three hard, so a counter always passed as force. It now mixes six and six, and lists the pod's Bluetooth services, reading only.
- Open: tape check at 2 m, mirrors, and whether steady lights upset the flash finding on a real phone.

**Claude, 28 Dec, 17:00. Finding pods, and the hit bytes.**

- Finding pods: both PulsePod and Lumo started a new search for every pod. Android ignores the sixth in 30 seconds without an error, and Lumo also gave up after one miss once any pod was in. `gather()` listens once, connects everyone who answered, then listens again, inside the limit. `gather.test.ts` pretends to be Android: the old way got 5 of 6, or 2 of 6 if one connection failed. Now 6 of 6.
- Hit bytes: from a real pod, only the first hit was full (`21-66-07-00-00-12-1C-0E`). The other eleven came back as mode 00, hit while off, with bytes 6 and 7 empty, because the check left the pod lit and it only times one hit per lighting. The check now lights it afresh each time.
- `8e400001-f315...` is Nordic's experimental firmware update service. Never write to it. Firmware 3.4.24, board CYT_POD_A2_2.

**Claude, 28 Dec, 17:15. Why it stopped at two.** Three ways, all covered in `gather.test.ts`: it stopped once the pods it had met before were in, and it had only met two; after an in app update the phone still held the old connections, and a connected pod is silent; another app on the phone (Podium connects by itself on opening) can hold some. Now he says how many he owns, old connections are let go first, and pods held elsewhere are named on screen.

**Claude, 29 Dec.** Dayo's photo of four pods showed the numbers squashed towards the middle. Cause: the camera fills the whole screen, but the pins were placed as a share of the strip between the bars (71% of the height). Taps had the same fault. Both now use the whole screen (`place.ts`). A smaller shift of about 3 cm is left over, cause not known, so each number is also moved onto its own light. That hides the shift on screen but does not change the distances. A room recording would show whether it is delay or a real error. New: `still.ts`, measuring from one spot with every pod in the picture, each one blinking off in turn. Six pods at most. Not yet tried on real pods.
