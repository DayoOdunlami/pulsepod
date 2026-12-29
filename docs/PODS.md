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

**Byte 5 of a hit is strength.** Hit check, 29 December 2026, three pods, one person, twelve mixed hits each.

| Pod | Soft | Hard | Overlap |
| --- | --- | --- | --- |
| 1 | 8 to 56 | 97 to 127 | None |
| 2 | 8 to 15 | 23 to 127 (one at 23, the rest 87 or more) | None |
| 3 | 16 to 48 | 43 to 111 | Two hard hits at 43, one soft at 48 |

- One line for every pod gets at least 3 of the 36 wrong. Two lines do better: under 35 is soft, over 60 is hard, and between them is too close to call. That gives 31 right, 4 too close and 1 wrong. The lines were drawn from these same hits, so expect a bit worse in play.
- Pod 3 read lower on hard hits than pods 1 and 2. That may be the pod, the surface or the hand.
- It tops out at 127. Eight of the 18 hard hits reached it, so it can't rank hard hits.
- Only trust it from a lit pod. Dark pods send a different, sometimes negative, number.
- It is a reading, not a setting. It can't make a pod notice a touch it misses, and it missed none.
- No soft or hard hit was missed on any of the three. Still to check: pod 4, a child's hit, and feet.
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
