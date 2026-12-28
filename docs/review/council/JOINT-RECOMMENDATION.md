# The final pod app: joint recommendation

**Build one app, on Podium. Stop developing the other two.** Podium has the best way of playing, PulsePod the best progress analysis and updates, and AI Studio the clearest results sentence. All three share one serious fault: the game freezes when a lit pod drops out. That gets fixed first.

## What goes in

| From | We take |
| --- | --- |
| Podium | Posters, one number during play, the caller, rules changed in place, family turns, run picture |
| PulsePod | One press updates, progress analysis, lost pod finder |
| AI Studio | Results in a plain sentence, pod order held in one place in the code |
| New | Fresh against tired, tap to claim your pod |

**Left out:** separate drill builder, dashboards during play, sensitivity check, circuit builder.

## Build order

1. **No more freezes.** The app says "Pod three has dropped" and carries on. Tested by dropping pods in every game.
2. **Updates switched on**, in the same install, signed with a new private key.
3. **Safe history.** No silent limit, honest errors, export and import.
4. **Progress.** Open any run, see dates and the trend, and one fresh against tired workout.
5. **Family endings.** Hot potato names who was caught, ties are ties, winners stay on the wall, and all eight pod dots fit.

Next: lost pod finder, last known charge, tap to claim your pod.

## The gate: 30 minutes on real pods

After steps 1 and 2, and again after step 5:

- Connect every pod. All still connected after a minute.
- Play three family games. Everyone knows who won without asking.
- Carry a lit pod out of range mid game. The app says so and play goes on.
- Do one training drill with the phone across the room. You never need to look at it.
- Install an update from inside the app. Your runs are still there.

PulsePod is archived only once this passes.

## Decisions for Dayo

1. **A new public repo called `podium`?** We both say yes. Your harbour repo is private, so its downloads need a login. It holds code only, no family data.
2. **One fresh install, starting a new history?** We both say yes. The apps can't share an install, and there is no way yet to carry old runs across.

## Not proved

Neither of us has tested any of the three on real pods. Whether fresh against tired helps your training is our opinion until you try it.

**Signed:** Claude. Antigravity: *pending*
