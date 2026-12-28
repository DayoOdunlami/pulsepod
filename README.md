# PulsePod — Open Reflex Trainer for BlazePod®

A paywall-free, offline-first reflex & agility training app for BlazePod® BLE light pods.
Ships from **one codebase** as both:
1. **Installable PWA** (Web Bluetooth on Android Chrome, Desktop Chrome/Edge, and Bluefy on iOS + built-in Virtual Pod Simulator)
2. **Native iOS & Android App** via **Capacitor** + `@capacitor-community/bluetooth-le` (full native CoreBluetooth / Android BLE with raw advertisement unlock and zero browser flags)

> Disclaimer: Unofficial open project, not affiliated with or endorsed by Play Coyotta Ltd / BlazePod®. Based on publicly documented BLE protocol notes (`sasodoma/blazepod-hacking`).

## Features (Zero Paywalls)
- **8 Ready-to-Play Modes:** Speed Reflex, Go / No-Go Inhibition, Cognitive Colour Hunt (with voice callouts), Home Base Footwork, Memory Sequence (Simon), 2-Player Head-to-Head, Survival Gauntlet, All-Out Board Clear.
- **Custom Drill Builder:** Unlimited custom drills with any pod count, multi-colour palettes, wait-for-tap / tap-or-timeout / fixed-tempo transitions, random inter-light delays, timer or hit goals, multi-round rest intervals, and audio/voice cues.
- **Hardware Millisecond Timing:** Reads the pod's own 4-byte reaction timer from the 8-byte tap notification (`50c9727e-...`) so BLE latency doesn't skew results.
- **Pro Analytics & CSV Export:** Average, fastest, median, consistency (σ), hit-by-hit reaction chart, per-pod speed breakdown (reveals left/right bias), and one-click CSV download.
- **BLE Diagnostics Lab:** Live TX/RX packet inspector, unlock token display, manual Manufacturer Data hex fallback, and one-tap Emergency All-Off.

## Option 1: Install as a PWA (Web Bluetooth)
```bash
npm install
npm run dev      # local development at http://localhost:5173
npm run build    # outputs offline-ready PWA to dist/
```
- **Deploy to HTTPS** (GitHub Pages workflow included in `.github/workflows/deploy-pwa.yml`) — Web Bluetooth requires HTTPS or `localhost`.
- **Android Chrome / Desktop Chrome & Edge:** Enable `chrome://flags/#enable-experimental-web-platform-features` and restart Chrome once so Web Bluetooth can read raw BlazePod `0x09D7` advertisements (`watchAdvertisements`), then tap **Install App / Add to Home Screen**.
- **iPhone / iPad (browser path):** Safari does not support Web Bluetooth; open the HTTPS URL in the free **Bluefy** browser — or use Option 2 below for a true native iOS app.

## Option 2: Native iOS & Android App (Capacitor BLE)
Native builds use CoreBluetooth (iOS) and Android BLE directly — no browser flags and no Bluefy required.

### Android APK
```bash
npm run build
npx cap sync android
npx cap open android   # or cd android && ./gradlew assembleDebug
```
Pushing to GitHub also runs `.github/workflows/build-android-apk.yml` to produce a downloadable `app-debug.apk` artifact automatically.

### iPhone / iPad (Xcode / TestFlight)
On macOS with Xcode installed:
```bash
npm run build
npx cap sync ios
npx cap open ios
```
Select your Apple Developer signing team in Xcode and press **Run** onto your iPhone (or **Archive** for TestFlight). Bluetooth permission strings (`NSBluetoothAlwaysUsageDescription`) are pre-configured in `ios/App/App/Info.plist`.

## Pairing Tips for Real BlazePods
1. Force-close the official BlazePod app first (each pod only holds one BLE connection at a time).
2. Lift your pods off the charging base and tap each pod once to wake it.
3. In PulsePod → **Pods**, select **Native App** (on iOS/Android native) or **Web BLE** (in Chrome/Bluefy) and tap **Connect Next BlazePod** once per pod.
4. Avoid accepting future official BlazePod firmware updates if you rely on third-party BLE control.
