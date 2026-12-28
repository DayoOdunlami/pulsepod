# PulsePod — Visual World ("Trackside Telemetry")

## Mode
**Operate** (live hardware controller & sports timing instrument), with a focused **Court Display** mode when a session is running.

## One sentence this leaves behind
Precision sports-timing hardware you can read across a gym floor at a glance — zero subscription clutter, zero arcade fluff.

## Palette & Surfaces
- **Gym Dark (default):** Deep matte slate `#0e1116` background, `#151a22` elevated panels, `#263040` hairline borders, `#f1f5f9` crisp ink, `#22d3ee` signal cyan accent. Built for indoor halls and dimly lit training rooms where lit LEDs pop.
- **Daylight Light:** Crisp `#f4f6f9` paper, `#ffffff` panels, `#0f172a` ink, `#0284c7` signal cyan. Built for outdoor turf, bright squash courts, and sunlight legibility.
- **Pod LED colours carry meaning only:** Cyan / Green / Amber / Red / Magenta / Violet appear exclusively on active pods, cue swatches, and PB/fatigue deltas — never as decorative stripes or ambient glow.

## Typography
- Geometric sans (`Inter` / system sans) for UI labels and actions.
- Monospace (`JetBrains Mono`) **strictly** for millisecond timings, countdown clocks, deltas, and raw BLE hex bytes — always `font-variant-numeric: tabular-nums`.

## Signature Move
The **Spatial Pod Arena** — physical-proportioned circular pods arranged in your real floor/wall formation (`Arc`, `Grid`, `Court`, `Line`, `Star`), firing crisp millisecond hit pops (`248 ms`) directly off each tapped pod, paired with a toggleable **Court Display** for 3-metre visibility.

## Motion Grammar
- Tactile hit-pop on pod impact: 180ms ease-out scale settle + rising millisecond readout pill (never blocks input, never blurs text).
- Streak pitch escalation in Web Audio: subtle rising fifth harmonic on streaks of 5+, 10+, 15+.
- `prefers-reduced-motion: reduce` flattens motion to instant opacity/colour swaps while keeping every state readable.

## Not Doing
- No cards inside cards, no coloured side accent bars, no background glow halos, no emoji icons, no confetti or bouncing idle buttons.
- No marketing banners, upsell badges, or locked "Pro" icons anywhere in the interface.
