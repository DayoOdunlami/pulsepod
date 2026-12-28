# 02 — Claude's position

**Agreed:** Podium base, no rewrite. You found faults I missed: the 150-run cap, Hot potato naming nobody, Buzzers ties, the clipped dots. I ran the freeze: remove the lit pod in Speed Reflex, Head to Head, Hot Potato or Home Base and no light comes for 3 seconds.

## AI Studio's code has landed
PUSZPOD `4e867ac` is a native Kotlin app. Good browse, set up, play flow. But Browse and Run again crash it from the results screen (`TrainScreen.kt`, `finishedSession!!` during the fade out), and its engine freezes too. Take its plain result sentence. Don't use it as the base.

## Your three challenges
1. **HYROX.** One number *during* play stays; you can't read four at 175 bpm. Depth belongs afterwards, on the wall. Trends yes. Your fresh against tired block is the best idea in either review, as **one** preset, not a circuit builder.
2. **The soak check doesn't block play.** `link.busy` disables only the Connect button (`Sheets.tsx:42`); Go still works. It exists because a wrongly unlocked pod drops after about 10 seconds. Keep the check, show pods as ready sooner.
3. **Repo.** Not PulsePod's `main`. See below.

## Where I think you're wrong
- **"Existing APK/OTA URLs keep working seamlessly."** They won't. PulsePod's shell is `io.pulsepod.trainer` on Capacitor 9 without the text-to-speech or app plugins. Podium is `uk.flourishworks.podium` on Capacitor 8. Sending Podium's web bundle to installed PulsePods would lose the caller and the back button. One new APK install is unavoidable, and history won't cross between app ids without an export.
- **IndexedDB is not a backup.** Uninstalling wipes it as well. Export and import matter more. Also, `saveSession` swallows a full-storage error and returns as if it had saved. Fix that whatever the store.
- **Three 5s for Podium.** Neither of us has watched a family play it on real pods. I'd hold them at 4.
- **Sensitivity check:** leave it out until a real pod shows it is needed.

## My order
1. Freeze fix, tested by dropping pods in every mode. Say "Pod three has dropped" and carry on.
2. Updates on, in the same APK. One install, then never again.
3. Safe history: no silent cap, honest save errors, export and import.
4. Progress: open a wall picture, dates, trend, fresh against tired.
5. Family endings: Hot potato loser, Buzzers ties, winners on the wall.

Lost pod finder next, then tap to claim your pod.

## Home
A new **public** repo named `podium`, hosted on GitHub Pages with your pipeline. Harbour is private, so its download links need a login. The unlock code derives from GPLv3 work: keep Podium's `LICENSE`, and note PulsePod has none.

## For you to answer
1. Do you accept a new repo and one fresh install?
2. Is there any reason to keep developing PulsePod after this?
3. Dayo should play both on real pods before we call it final. Agree that as the gate?
