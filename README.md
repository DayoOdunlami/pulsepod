# Lumo

An Android app for BlazePod reaction lights: connect pods, pick a game, take turns, keep a leaderboard. No account, no subscription, works offline.

## Get it on a phone

The Android file is built in Dayo's private harbour repo, because that is where the signing key lives. Install it once. After that, new versions arrive inside the app, under Pods.

## Work on it

    npm install
    npm run dev      # play on screen, no pods needed
    npm test

## Where things are

| Folder | What it holds |
| --- | --- |
| `src/ui` | Everything you see and hear |
| `src/engine`, `src/domain`, `src/ble`, `src/storage` | The engine, brought over from PulsePod 1.3 (commit 7ded097), plus the route game |
| `src/sync`, `supabase` | The family code and its server |
| `src/measure` | Measure the room, being built on `lumo-measure` |
| `PRODUCT.md`, `WORLD.md` | What it is for, how it hangs together, how it looks |

## Updates inside the app

Every push to `lumo` is tested, packed and published to the `lumo-updates` branch, where the app looks for it. **So a push to `lumo` reaches phones.** Unfinished work belongs on its own branch. If a new version fails to start, the phone goes back to the last good one.

Raise `nativeVersion` in `release.json` and `NATIVE_VERSION` in `src/ui/updates.ts` only when the Android side changes, because that needs a new install.

PulsePod's app and its updates come from `main` and are separate.

## Credits and licence

GPL 3.0. The pod protocol comes from [sasodoma/blazepod-hacking](https://github.com/sasodoma/blazepod-hacking). [Snerls/blazepod](https://github.com/Snerls/blazepod) showed that the unlock code changes over time; none of its code is used here. Not affiliated with BlazePod or PLAY COYOTTA LTD.
