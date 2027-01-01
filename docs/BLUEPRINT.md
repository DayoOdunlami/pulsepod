# How every Lumo game works

One page. If a new game or screen breaks one of these, change the game, or change this page and say why.

1. **Pick, who, Go.** A game is ready to play the moment it opens. Defaults follow what a normal BlazePod activity would do. Nobody has to open a setting.
2. **Change it where you see it.** Everything you can change is on the game's own page, showing what it is set to now. Tap it, and the choices open in place. One tap puts it all back to normal.
3. **The same choices, in the same order.** Teams, how you win, lights, time, rounds, then the rest. A game shows only the ones that matter to it. Three sit on the page, and the others are under More.
4. **Players are one list.** Everyone, one under another, never off the side. The button on the right puts them in or takes them out. Tap the person and their name, colour, age and team open right there. Every change is kept as it is made. Guest adds a player with no typing.
5. **Say how players take part.** With two or more in, the page says which it is: everyone at once, one go each, all together, or a knockout. The pods and the voice then say whose go it is.
6. **A colour means a person or a team.** The exception is a game where colour is the point, like the quiz or Red light. Red is never a player: it means wrong, or burnt.
7. **Every game ends properly.** A winner, or your best. Said out loud, shown on the pods, then the running score.
8. **Different rules, different record.** Changing how a game is scored starts its own bests and its own running score.

## What a pod can and can't tell us

- It knows it was hit, when, and roughly how hard. It does not know who hit it, only which colour it was showing.
- So when people race, everyone needs a pod of their own lit. Four players needs four pods.
- Each pod times its own hit. In First to hit, close calls go by the pods' clocks, not by which message reached the phone first.

## Where the choices live

`src/ui/dials.ts` lists every choice for every game, in order. The game page and the More sheet both draw from it, so they can't drift apart.

## Bleep test, how it is timed

`src/domain/bleep.ts`. Level 1 is 8.5 km/h, then half a km/h more each level, and each level is as many beeps as fit closest to a minute. At 20 metres that is the published table: 237 shuttles over 21 levels. Smaller rooms keep the speeds and fit as many whole runs into about 20 metres as they can, so 10 metres is there and back. Only the start is tapped, because a tap at the turn costs time the real test doesn't. The first pod tapped when laying out is the start, the last is the turn, and any between are pacers. All green is go, blue is the pace going out, dark is the pace coming home, and his own pod turns amber when he is late. Anything but 20 metres is labelled an estimate. Late twice in a row ends it. There are 300 ms of grace, for the hand and for Bluetooth.

## Hotter, colder, how it scores

`src/domain/hunt.ts`. A pod is worth three points, less one for each hint, never below one. Most points wins, and a tie goes to the quicker. Find any leads to the nearest pod, and only leaves it for one that has been at least 6 dB stronger for three looks in a row. Pods nobody found light up at the end, so they can be collected.
