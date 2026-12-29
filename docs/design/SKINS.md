# Lumo Structural Skins — Commission Spec

One shared chassis (`src/ble`, `src/domain`, `src/engine`, `src/storage`, `src/sync`, `src/measure`, and `docs/BLUEPRINT.md`), three genuinely different commissioned bodywork layers plus Claude's original Posters.

## 1. Where all skins naturally converge (the shared chassis)
- **Four consistent destinations:** `Train`, `Games`, `History`, `Settings` (same order, same icons).
- **One tap start and Blueprint compliance:** Last played up top, `Go` always reachable in the bottom thumb zone, Players in one vertical list on the game page, voice caller identical, zero paywalls, zero badges or confetti.
- **Universal Day and Night coherence:** Every surface (Shelf, Game Page, Bottom Sheets, History, Settings, Inputs, Selects, Toasts, and Measure) pulls from semantic tokens in `src/ui/tokens.css`. Zero un-themed `#fff` modals or inline hex hacks.
- **Accessibility and touch floor:** Every interactive target at least `48px`, contrast at least `4.5:1` for body and `3:1` for large text and UI chrome, `tabular-nums` on every moving number, `prefers-reduced-motion: reduce` honoured cleanly.

## 2. Semantic token contract (`src/ui/tokens.css`)
Every skin and lighting mode populates these exact slots:
- Surfaces: `--s-canvas`, `--s-surface`, `--s-card`, `--s-sheet`, `--s-chrome`, `--s-scrim`
- Ink and borders: `--s-ink`, `--s-muted`, `--s-ink-on-chrome`, `--s-muted-on-chrome`, `--s-line`, `--s-line-strong`
- Meaning and action: `--s-action`, `--s-action-ink`, `--s-accent`, `--s-accent-ink`, `--s-ok`, `--s-bad`, `--s-warn`, `--s-focus`
- Physical pod chrome: `--s-pod-off`, `--s-pod-rim`, `--s-map-bg`
- Typography: `--font-display`, `--font-body`, `--font-mono`
- Geometry and motion: `--radius-card`, `--radius-btn`, `--radius-sheet`, `--radius-chip`, `--border-w`, `--ease-out`, `--dur-tap`, `--dur-sheet`

## 3. The three commissioned structural skins

### 1. Pulse Studio (`data-skin="studio"`)
- **North Stars:** Samsung One UI (Viewing Top / Interaction Bottom split) + Fitbit / Google Material 3 Expressive (layered tonal elevation, `26px` squircles, shape-morphing pills).
- **Type:** `Plus Jakarta Sans` (700/800) headings + `Hanken Grotesk` body + `JetBrains Mono` numbers.
- **Day / Night palette:**
  - Day: Canvas `#EEF2F6`, Surface `#E2E8F0`, Card `#FFFFFF`, Sheet `#F7F9FC`, Ink `#111827` (15.7:1 on canvas), Muted `#4B5563` (6.8:1), Accent `#0F766E`, Action `#FFD91A` / `#111827` (13.1:1).
  - Night: Canvas `#0E1117`, Surface `#161B24`, Card `#1D2430`, Sheet `#171D28`, Ink `#F3F6FA` (16.4:1), Muted `#9AA5B8` (7.1:1), Accent `#2DD4BF`, Action `#FFD91A` / `#0E1117` (13.6:1).
- **Structural differences:** Tall calm Viewing Area header (`>= 104px`), detached floating pill bottom tab bar, zero harsh box borders on cards/sheets, native drag-handle bar on bottom sheets, circular tonal icon badges on shelf cards instead of a 15-colour sticker wall, and spring shape-morphing pills (`999px` -> `14px` when active/pressed).

### 2. Telemetry (`data-skin="telemetry"`)
- **North Stars:** WHOOP (3 tier progressive disclosure, dark tarmac readiness focus) + Garmin Connect (*In Focus* hero + *At a Glance* doorways) + Teenage Engineering OP-1 Field (`1px` module seams, `2px` sharp corners, exclusive monospaced specs).
- **Type:** `Big Shoulders Display` (900) for 3-metre numerals + `JetBrains Mono` (500/700) for labels, tabs, hardware specs, and readouts + `Hanken Grotesk` for body sentences.
- **Day / Night palette:**
  - Day (Drafting Stock): Canvas `#EAEAE4`, Surface `#E0E0D8`, Card `#F4F4EF`, Sheet `#F4F4EF`, Ink `#111214` (15.6:1), Muted `#50535A` (6.4:1), Line `#BCBEB5`, Action `#FFD91A` / `#111214` (13.2:1).
  - Night (Obsidian Tarmac): Canvas `#0A0B0E`, Surface `#111318`, Card `#15181F`, Sheet `#111318`, Ink `#F2F3F5` (17.5:1), Muted `#949BA9` (6.8:1), Line `#262B37`, Action `#FFD91A` / `#0A0B0E` (14.0:1).
- **Structural differences:** *In Focus* instrumentation hero with real weekly/PB circular progress ring, `1px`-seamed zero-radius spec grid on Shelf (`gap: 1px` matrix), flush razor-thin bottom instrument dock with vertical hairline dividers and top yellow active bar, machined recessed circular pod buttons, and `130ms` mechanical detent snap.

### 3. Floorplay (`data-skin="floorplay"`)
- **North Stars:** Nintendo Switch Sports (physical-world floor stage, chunky squash-and-stretch hit rings, zero-reading living-room play) + Nike Track Club (asymmetric kinetic hero stage, bold condensed typography, sculptural Trophy Finish Card).
- **Type:** `Big Shoulders Display` (900) kinetic stadium display + `Hanken Grotesk` (700) bold body + `JetBrains Mono` timings.
- **Day / Night palette:**
  - Day (Warm Editorial Stock): Canvas `#F6F2E9`, Surface `#ECE6D9`, Card `#FBF9F4`, Sheet `#F6F2E9`, Ink `#161822` (15.5:1), Muted `#4D5161` (6.8:1), Line `#161822` / `#CFC7B6`, Action `#FFD91A` / `#161822` (12.8:1).
  - Night (Stadium Black): Canvas `#0F1118`, Surface `#171B26`, Card `#1B202E`, Sheet `#141721`, Ink `#F7F4EC` (16.6:1), Muted `#A9AFC2` (7.9:1), Line `#2E3446`, Action `#FFD91A` / `#0F1118` (13.6:1).
- **Structural differences:** Full-bleed kinetic hero stage at top of Shelf, full-width horizontal game strips (matte colour diagram plate on left, giant title + plain-English line on right — easy for children to spot without reading), chunky solid bottom tab bar with yellow active pill, bevelled polycarbonate physical pod discs with squash-and-stretch impact animation, and Nike-style Trophy Summary Card at finish.

### 4. Posters (`data-skin="posters"`)
- Claude's original Posters preserved intact, enhanced so Night and Day modes cleanly theme sheets, inputs, History, Settings, and Measure too.
