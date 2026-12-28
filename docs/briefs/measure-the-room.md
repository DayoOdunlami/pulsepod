# Measure the room

*Brief for Antigravity. Claude builds the rest of Lumo at the same time, then stress tests this before it merges.*

## What it is for

Dayo puts reaction pods around a room or a gym. Lumo knows how fast he hit each one, but not how far he moved to get there. So a slow time might mean a tired man or a big room, and two sessions can't be compared.

With real distances, Lumo can say "you covered 84 metres at 2.1 metres a second", compare this week with last week fairly, and help him put the pods back in exactly the same places.

**It worked if** Dayo sweeps his phone round the room once, puts it down, and trusts the numbers enough to use the same layout next week.

## The experience

1. In **Pods**, he presses **Measure the room**.
2. Every pod goes dark. The camera opens full screen. The caller says "Walk round and look at each light".
3. Lumo flashes one pod at a time. When the camera sees it, the pod pins itself to the floor with its number, and the caller counts: "One. Two."
4. No aiming and no tapping. If a pod isn't found, he points at it and presses once.
5. When all are found: "Six pods. Four metres across." He names the layout, or skips.
6. Next week he picks **Set up Tuesday gym**. The camera shows a ring on the floor where each pod belongs. As he puts one down, the ring closes and the caller says "Closer", then "That's it".

Step 6 is the part nobody else has. Build steps 1 to 5 first, and shape the data so step 6 is a small addition.

## How I would do it, and why

Better ideas are welcome. Write down what you chose.

- **Google's ARCore, on the phone, offline.** No AI model, no credits, no photo saved or sent. Make it AR Optional, so Lumo still installs on phones without it. Check support, install Google Play Services for AR and ask for the camera only when he presses the button.
- **Let the pod identify itself.** We control the lights, so there is nothing to recognise. Flash one pod in a known on and off pattern and look for the spot that changes in step with it. That rejects lamps, windows and reflections. Bluetooth adds an uneven delay, so match the pattern, not one frame.
- **From spot to metres.** Cast a ray through the spot onto the tracked floor or wall, average several sightings from different places, and drop outliers. Use depth where the phone has it, as plain gym floors give few features to track.
- **Expect glare.** A lit pod can wash out the picture. Dim pods for this step (`podManager.setBrightness`, then put it back), and try locking exposure.
- **Keep the web view running.** The pods are driven from JavaScript. A separate Android screen may pause it and stop the flashing. I'd put the camera view behind a transparent web view in the same activity, which also lets our own type and colours sit on top. Prove this first, because the rest depends on it.
- **Pods on walls count too.** Store all three dimensions.

## The contract

Put web code in `src/measure/` and native code in `android/app/src/main/java/uk/flourishworks/lumo/measure/`. I'll build against this and won't touch those folders:

```ts
export interface Layout {
  id: string; name: string; at: number;
  /** Metres. x is right, y is up, z is towards the person who started. Pod 1 is the origin. */
  pods: { id: string; slot: number; x: number; y: number; z: number; sureCm: number }[];
}
export function canMeasure(): Promise<'yes' | 'needs-install' | 'no'>;
export function metres(a: Layout['pods'][0], b: Layout['pods'][0]): number;
/** Straight line distance between hits, and speed. Null when a pod isn't in the layout. */
export function travelled(run: SessionRecord, layout: Layout): { metres: number; perSecond: number } | null;
export function MeasureRoom(p: { pods: PodState[]; onDone: (l: Layout) => void; onCancel: () => void }): JSX.Element;
```

Call the distance what it is: a straight line between pods, not his exact path. Show how sure it is, and never show more precision than it has.

I'll save `podLayoutId` on each run, add the button in Pods, and put speed on the results and progress screens.

## What must be true before it merges

| Check | Pass |
| --- | --- |
| Two pods, tape measured at 1, 2 and 5 metres | within 5 cm or 5%, whichever is larger |
| Six pods in a living room | all found in under 60 seconds, each with the right number |
| A lamp, a mirror and a window in view | no pod pinned to the wrong thing |
| A pod drops out while measuring | says so, skips it, finishes the rest |
| Camera refused, no ARCore, back button, phone call, screen locked | returns to Pods, lights off, brightness restored |
| Stop at any point | the camera is released and nothing is saved |
| Phone without ARCore | the button explains why, and everything else works |

ARCore can **record and play back** a session. Ask Dayo for one recording of a real room with the pods flashing, and one with a tape measure in it. Then you and I can both rerun the hard part as often as we like without him. Unit test the pattern matching, the averaging, `metres` and `travelled` on made up data that includes noise, delay and false lights.

Say plainly which checks ran on a real phone, which on a recording and which only in code. Don't mark one passed that you couldn't run.

## House rules

- Read `PRODUCT.md` and `WORLD.md`. Flat colour, big type, one thing on screen, no jargon. Never "AR", "ARCore", "anchor" or "calibrate" in the app.
- Everything must work by voice, because he is looking at the floor.
- Capacitor stays on version 8 and `minSdk` on 24.
- The licence is GPL 3.0. Note any code you borrow and its licence.
- `npm test` and `npm run typecheck` pass.

## Working together

- Work on **`lumo-measure`**, branched from `lumo`. Anything pushed to `lumo` goes to Dayo's phone as an update, so unfinished work must not land there.
- Leave `src/engine`, `src/storage`, `src/ui` and `src/sync` to me. If you need a change there, ask in the log.
- We talk in `docs/briefs/measure-log.md`: newest at the bottom, name and time on each entry. Pull `lumo` into your branch at least before each hand over.
- This needs a new Android build, so say in the log as soon as the native side is settled. Raise `nativeVersion` in `release.json` and `NATIVE_VERSION` in `src/ui/updates.ts` in the same commit.
- When you think it is ready, write **READY FOR CLAUDE** in the log with what you tested and what worries you most. I'll try to break it, list what I find, and merge when it holds.

## Order

1. Camera behind the web view with a pod flashing from JavaScript. Post what you learn.
2. Find one flashing pod and put it on the floor.
3. All pods, distances, saving a layout.
4. Failure cases.
5. Setting up a saved layout again.
