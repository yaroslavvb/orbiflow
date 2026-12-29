# frame-truth: the pictures a Mac does not show

A page can draw a picture in time, Chrome can hand it over in time, and it can still never be seen. macOS composes each
screen once per refresh. With a second display attached it leaves some of those out, for every window on the screen. The
frame clock stays even, the graphics card is done early and Chrome's own time for the picture is a guess, so nothing in
the page can tell. The counter here asks macOS.

## Use it

```bash
node tools/frame-truth/present-live.mjs              # until you stop it
node tools/frame-truth/present-live.mjs --install    # now and at every login; --uninstall takes it back
```

Then open [Orbiflow Mini with `sync=screen`](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#sync=screen)
once; his own Macs ask without it (`#sync=noscreen` stops that). Chrome asks whether the site may reach other apps on this device. After a yes, Orbiflow Mini listens on every visit
and its line loses the star: `60 fps · 3 skips` counts what the screen left out too. The full app has the same link,
[`#sync=screen`](https://yaroslavvb.github.io/orbiflow/#sync=screen), and remembers it until `#sync=noscreen`. The copies
that the program serves itself, `http://127.0.0.1:8949/#sync=screen` and `/orbiflow#sync=screen`, have nothing to ask.

It needs macOS 14, Node 22 and the Xcode command line tools, which build the counter at the first start. The squares need no
permission to record the screen, for they record nothing. Safari does not let a secure page reach it.

**What you see:** two see-through squares of 16 points in the bottom corners of each screen, while a page listens and for
a quarter of a minute after. They take no click. Without a page there is nothing on the screen.

## The page's own picture: `--picture`

The squares are windows of their own, and a browser's window loses pictures that they keep. On 28 Dec 2026 a scroll in
Orbiflow Mini lost 43 of 539 pictures in nine seconds on the M5's panel. The page had handed over every one within 2 ms
of its frame, and the squares saw one loss in two seconds. So with one more word the counter looks at the picture itself:

```bash
node tools/frame-truth/present-live.mjs --picture              # until you stop it
node tools/frame-truth/present-live.mjs --install --picture    # now and at every login
```

`picture-watch.swift` asks macOS for a patch of up to 320 by 200 points in the middle of the page's picture, refresh by refresh.
A refresh with no new picture there, while the picture moves, is a lost one. The patch is held against the one before
and forgotten: nothing is kept, written down or sent. macOS wants the permission to record the screen for it (System
Settings, Privacy & Security, Screen & System Audio Recording), and shows its sign for a recording while a page listens.
The squares stay away then. Without the permission they count as before, and the page's line keeps its star.

It speaks only of a picture that moves plainly: 9 of its last 12 changes, each in more than 0.2 % of the patch. What a
motion lost before that was sure is told as soon as it is. Ground without a print and a still picture tell nothing. Where
the page has moved for a second and a half and nothing is seen to move there, the page's line has its star again. It is silent too while another program's window lies over
the page, or where the page stands in a frame, as on Spacesheep.

`./picture-watch --selftest` runs its rule on made-up refreshes and on the ones of his recording of that day, where it
finds all 65 that had no new picture.

## What the squares count

`present-times.swift` is a small Metal window that draws one frame at each refresh and asks the system when each was
presented. `present-live.mjs` runs two of them on every screen. A refresh that both missed is the screen's, and it tells
the page. One that a single square missed is left out, because a window can also lose a picture alone.

So the count is a floor. On 22 Dec 2026, in ten minutes with nothing else running on the laptop, each square on its panel
lost 98 pictures, 81 of them together with its twin. A window of Chrome should fare about the same, and then the page
hears of about five in six. To see all of them a program has to read the window off the screen, which needs the
permission to record it. That recorder is in the
[old repository](https://github.com/yaroslavvb/animated-groups-fable/tree/main/tools/frame-truth), with the studies.

## Why they come in spells

Two screens at 60 Hz do not refresh together. On the M5 the panel runs at 60.0001 Hz and the Dell at 59.9967 Hz, so the
Dell's refresh slides through the panel's in 296 seconds. How many pictures a window on the panel loses depends on how
long after its own refresh the Dell's comes. These are the two cycles from 12:46 to 12:56 that day.

| The Dell refreshes after the panel by | A window on the panel loses, per second |
| --- | ---: |
| 0 to 4 ms | 0.02 |
| 4 to 6 ms | 0.08 |
| 6 to 8 ms | 0.37 |
| 8 to 14 ms | 0.14 |
| 14 to 16 ms | 0.21 |
| 16 to 16.7 ms | 0.74 |

In the worst 20 seconds it lost 21, and in others none. **So two browsers can only be compared at the same place in this
cycle.** A test of Chrome at 12:08 ran through 13.5 to 16.3 ms and skipped every couple of seconds. One of Safari a
minute later ran through 0.7 to 3.6 ms and did not.

**Anything that keeps the graphics card busy adds to it.** While test browsers ran on the laptop, out of sight, both
screens lost about two pictures a second.

What helps is outside the page: only one screen, or little that moves on the other one. With the panel at 120 Hz the same
Dell cost far more, 4 to 29 pictures a second under an animation (3 Dec 2026).
