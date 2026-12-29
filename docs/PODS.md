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

## How hard the hit was

**Byte 5 of a hit is strength.** Seen on pod 1, 29 December 2026, one person, twelve mixed hits: soft 8 to 56, hard 97 to 127. No overlap, and about 1 in 460 by luck.

- It tops out at 127. Five of the six hard hits reached it, so it tells soft from hard but not hard from harder.
- Only trust it from a lit pod. Dark pods send a different, sometimes negative, number.
- It is a reading, not a setting. It can't make a pod notice a touch it misses, and it missed none.
- Still to check: a second pod, a child's hit, and feet. Pods may not read alike, so compare a pod with itself.
- Bytes 6 and 7 are not understood. Byte 6 moves in steps of about 14, and byte 7 was mostly higher on soft hits.

## Not known

| Question | What we have | How to settle it |
| --- | --- | --- |
| Double tap | Dark pods report each hit, so probably | Measure the shortest gap it catches |
| Long press | Unlikely. A held hand is not moving, and there is no release message | Hold for three seconds and watch the log |
| Being picked up, or a stamp beside it | Not known | Try each and watch the log |
| Other commands | BlazePod's app can shut a pod down, and we don't know how. Probably the serial channel | Don't guess at commands on real pods |

## Firmware

- Updates go through BlazePod's app, with the pods on the charger. The pod has Nordic's update service (`8e400001-f315-4f60-9fb8-838830daea50`).
- BlazePod's June 2022 notes said new pod firmware improved tap sensitivity and timing, so sensitivity lives in the firmware. We don't know if 3.4.24 is the latest.
- **Never write to the update service, and never put our own firmware on.** We have no source and no way back if it fails.
- An official update could change the unlock and shut Lumo out. If we ever try one, do a single pod and test it in Lumo before the rest.
