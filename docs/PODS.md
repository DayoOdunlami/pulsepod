# What we know about the pods

Checked 28 December 2026. **Seen** means on Dayo's own pod. **Published** means BlazePod or someone else says so. **Guess** means neither. Move a line up only with evidence.

## The pod

| Fact | Basis |
| --- | --- |
| Maker Coyotta, model POD PAPA, board CYT_POD_A2_2, firmware 3.4.24 | Seen, read from the pod |
| Hits are found by a motion sensor. Tap, don't push | Published, BlazePod support: support.blazepod.com article 360010816994 |
| No proximity sensor. It only reacts to a hit | Published, BlazePod help centre |
| No sound, vibration or other sensor appears in its Bluetooth list | Seen. A feature could still be hidden behind the serial channel |
| Charger or a hit wakes it. A connected pod goes silent to other phones | Published and seen |

## What it can do

- Any colour, any brightness. It can put itself out when hit.
- It times each hit itself, in milliseconds from lighting up, so Bluetooth delay is not in the score.
- It reports hits while dark, but without a time.
- It times one hit per lighting. Light it again before the next.

## Not known

| Question | What we have | How to settle it |
| --- | --- | --- |
| Does it report how hard the hit was? | Three undocumented bytes. One full reading: 18, 28, 14 | Run the corrected Hit check |
| Double tap | Dark pods report each hit, so probably | Measure the shortest gap it catches |
| Long press | Unlikely. A held hand is not moving, and there is no release message | Hold for three seconds and watch the log |
| Being picked up, or a stamp beside it | Not known | Try each and watch the log |
| Other commands | BlazePod's app can shut a pod down, and we don't know how. Probably the serial channel | Don't guess at commands on real pods |

## Firmware

- Updates go through BlazePod's app, with the pods on the charger. The pod has Nordic's update service (`8e400001-f315-4f60-9fb8-838830daea50`).
- BlazePod's June 2022 notes said new pod firmware improved tap sensitivity and timing, so sensitivity lives in the firmware. We don't know if 3.4.24 is the latest.
- **Never write to the update service, and never put our own firmware on.** We have no source and no way back if it fails.
- An official update could change the unlock and shut Lumo out. If we ever try one, do a single pod and test it in Lumo before the rest.
