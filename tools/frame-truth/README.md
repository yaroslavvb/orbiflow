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

When this folder has changed, install it again with the same words: until then the old one goes on running.

Then open [Orbiflow Mini with `sync=screen`](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#sync=screen)
once; his own Macs ask without it (`#sync=noscreen` stops that). Chrome asks whether the site may reach other apps on this device. After a yes, Orbiflow Mini listens on every visit
and its line counts what the screen left out too: `60 fps* · 3 skips`. The star goes only with `--picture`, below. The full app has the same link,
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
One square stays then (below). Without the permission they count as before, and the page's line keeps its star.

It speaks only of a picture that moves plainly: 9 of its last 12 changes, each in more than 0.2 % of the patch. What a
motion lost before that was sure is told as soon as it is. Ground without a print and a still picture tell nothing. Where
the page has moved for a second and a half and nothing is seen to move there, the page's line has its star again. It is silent too while another program's window lies over
the page, or where the page stands in a frame, as on Spacesheep.

The part of macOS that reads the screen (`replayd`) ends at times. Then the squares count and the star is back, until the
reader has come up again: the counter tries after 1, 2, 5, 15 and then every 30 seconds, and ends one that hangs.

`./picture-watch --selftest` runs its rule on made-up refreshes and on the ones of his recording of that day, where it
finds all 65 that had no new picture.

## The square that stays

With `--picture` one square stays in the bottom left corner of the screen that the page is on, for as long as the page
listens. It counts nothing. It keeps the pictures of the browser from being left out.

The M5's panel leaves them out in spells: up to 27 a second for a minute and more, then under one. What the page does is
the same in both, to a tenth of a ms. Read off the screen on 28 Dec 2026, a scroll over `2*2`, by turns:

| What else is on that screen | Orbiflow Mini | Orbiflow |
| --- | ---: | ---: |
| nothing that moves | 12.9 lost a second | 19.1 |
| one square of 16 points, a new picture at each refresh | 1.2 | 2.0 |

Two squares on the *other* screen do nothing, nor does it help the page to draw later or to change something small of its
own. To read the screen adds nothing to it (17.8 a second without the reader, 18.4 with it). Why macOS does it is not
known. `--no-square` leaves the square out.

**What the square does not help.** Chrome has a picture on the screen two refreshes after its frame, or three, and keeps to
one of them for a visit. With two some pictures miss their refresh. From 416 seconds of recordings of that day:

| From the frame to the screen | nothing else | the square |
| --- | ---: | ---: |
| Orbiflow, two refreshes (33.8 ms) | 9.8 lost a second | 3.0 |
| Orbiflow, three (50.5 ms) | 3.5 | .6 |
| Orbiflow Mini, always three | 13.1 | .8 |

A filter that changes nothing (`brightness(1)`) on the box of the canvases makes it three. With the square it lost none in
two fresh starts of nine seconds, and without the square 17 and 14 a second. It costs a refresh of delay under the hand.
Since the evening of 28 Dec 2026 the full app has it in Chrome on a Mac, to be tried at his word (`src/third-refresh.js`);
`?opt=mac.third:0` in the address takes it away. (It has the pane's ground under it since Tue 29 Dec 2026: over a clear
canvas a filter cuts the light of every soft edge.)

## How busy the Mac itself is

A Mac whose own compositor has too much to do leaves out pictures of every window, and nothing that a page does mends it. So
while a page listens the helper reads every two seconds how much processor time WindowServer has had (`ps`, one number of
one process, in [`compositor.mjs`](compositor.mjs)), and tells the page what share of a core that comes to:

```
{"t":"mac","compositor":0.86}
```

Nothing else is read of the Mac for it, and no program is named. It costs one core 5 to 10 ms every two seconds, and nothing
while no page listens. Where it cannot be read nothing is said. To see it:
`curl -sN http://127.0.0.1:8949/events | grep mac`

- The page's line, held under the pointer, says behind the skips that are the screen's own whether this Mac was busy as they
  were lost, and how many of them came then where it was so for a part of the time.
- A visit's report has the mean and the highest of its own time (`compositor` and `compositorMax` in `loadContext`), and the
  collector's reports count the skips that fell under a busy compositor.

Busy is .6 of a core and more (`COMPOSITOR_BUSY`, [`collector/src/load-context.js`](../../collector/src/load-context.js)).
The M5 has .3 on an ordinary day, which is 5 of the 16.7 ms of a refresh, and had .85, which is 14, on the day below. On
another Mac, whose screen has 25 refreshes a second, a program gave the compositor layers to move. Under .45 of a core no
refresh was left out in seven spells of ten seconds. At .6 and more, in eight, it was from none to 65 of 250.
A page that does not know the word goes on as before, and so does one that hears an older helper.

## When hitches are the Mac's

On 29 Dec 2026 Play lost 15 to 19 pictures of every 300 on the M5, in both apps. The page took no more than 1.5 ms of script
and 2.4 ms of the card for each, and handed it over within .6 ms. Another program on that Mac had gone into a loop as a
display was attached, and asked for the screen 41 times a second. The compositor had 85 % of a core. The browser called the
load of the machine "nominal", for one busy core of 18 is little.

macOS keeps a record of that for about three days, in pieces of half an hour and less:

```bash
sqlite3 "file:/var/db/powerlog/Library/BatteryLife/CurrentPowerlog.PLSQL?mode=ro" "SELECT strftime('%d %H:%M', timestamp, 'unixepoch', 'localtime'), LaunchdName, round(cpu_time), round(gpu_time), round(cpu_time / (timestampEnd - timestamp), 2) FROM PLCoalitionAgent_EventInterval_CoalitionInterval WHERE LaunchdName LIKE '%WindowServer%' ORDER BY timestamp"
```

It prints when a piece began, the seconds of a core and the time of the graphics card that the compositor had in it, and its
share of a core, the number that the helper tells. Set it beside the skips that the collector has for the same time. By half
hours at 60 refreshes a second it was so on the M5:

| | The card's time for the compositor | Pictures left out of a thousand |
| --- | ---: | ---: |
| 28 Dec | some 4,000 | 1 to 2 |
| 28 Dec | 7,000 | 7 |
| 29 Dec | 12,000 to 19,000 | 48 to 61 |
| 29 Dec | 46,000 | 146 |

Without its `WHERE` the same question names every program of the Mac, and the one that keeps the screen busy is among them.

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
