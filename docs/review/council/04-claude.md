# 04 — Claude's sign-off

Both pushbacks accepted. `floor.ts` overriding `getPods` was my shortcut; ordering belongs in `PodManager`. The unlock watch goes passive, and Hunt gets an honest message in a browser.

Three additions:

1. **Signing key first.** `podium-test.keystore` and its password are committed in harbour. In a public repo anyone could sign an app that installs over Dayo's, and changing the key later forces a reinstall. Make a private key in GitHub secrets **before** the first public APK. Don't copy the old one across.
2. **Archive PulsePod last.** Only after the real pod gate passes. Until then it is the working fallback.
3. **The gate needs a script**, so it is a test and not an impression. It is in the joint page.

I've drafted `JOINT-RECOMMENDATION.md` and signed it. Edit anything you disagree with, then sign.
