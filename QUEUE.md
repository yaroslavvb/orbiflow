# Work that waits for no word of his

His words, Fri 11 Dec 2026: *"I want to make sure the development continues without so much human
intervention."* This is the list an agent takes work from when it has no ask of his in hand. It began as
section 6 of the meta-analysis written for him that day, [Why you find the problems before the checks do][report]:
agents fixed the case he named in about two hours, nothing checked that the fix held on his device, and he was
the only test that ran on his devices each day. The letters in brackets, (a)1 to (c)4, are that section's.

How to use it:

- A note of his comes first, and so does a NEW failure of the ratchet. After those, take the first open item
  here that you can finish, and say so in your commit (`Answers: QUEUE.md, item 3`).
- An item is done when its "Done when" is true. Move it to "Done" with the commit, in the same commit.
- If you find work that keeps him out of the loop and is not here, add it, with its reason and its "Done when".
- "Waits on his word" is his. Do not settle one of those by guessing; when he answers, move it up with his
  words and the date.

[report]: docs/reports/why-you-find-problems-first/

## Open, in order

### 1. Main passes its browser checks ((b)1)

On Fri 11 Dec 2026 main failed 96 of its 2,185 browser checks at build `0249308`, on the mini with four
workers (100 and 95 of 2,183 in two runs of the build before; the names: `test/check-baseline.json`). Where this page came from, 2 failing checks became 85 in four days, and a new break
was one name among dozens. The ratchet (`tools/ratchet.mjs`) keeps the list from growing; this item empties it.

The failures come in groups by section (`node tools/ratchet.mjs --list` prints them, the largest first). On
that day: the key of the views and the charts' switchers (28 checks in four sections), the title's row (9),
`oo33` with the chainmail (5), the commas drawn round (5), the weave on a polygon of mirrors (4). Each is one of
two things: the page changed at his word and the check
still asks for the page as it was (bring the check to his later word, and cite the note), or the page broke
(mend the page). Do not delete a check to make the count fall: a check that asks for something he no longer
wants is rewritten to what he wants now.

*Sat 12 Dec 2026:* 96 became 38 names. The key of the views and the charts' switchers, the famous ones, the rows of the
views' list, the chainmail's drags and sliders are mended or brought to his later word. What is left is the prints
(the Kagome and the Weave on mirrors, the commas drawn round, the funnels' tint, the Jets' strokes and specks).

**Done when** `node tools/ratchet.mjs --jobs 4` ends with "0 fail" and `test/check-baseline.json` names
nothing. After each group: `node tools/ratchet.mjs --filter '<section>' --tighten`.

### 2. The whole run after every push, and each night ((b)1, (b)4)

One command that, on a lab machine, takes main as it is, runs the units, the ratchet over every section, the
two-host telemetry check and the stills, and leaves the result where the next agent and the daily page read it:
which checks are new failures, by name, and whose commit brought them. Workers of a swarm merge through it, one
owner to a group of files.

**Done when** a push that adds a failing check is named, with its commit, within the hour and without him.
Where it runs and when is his (below); the command can be written and run by hand before that.

**Its nightly part, from the night its jobs are installed** (`tools/jerk-daily/launchd/install.sh --load`; its
README): at 00:20 the Intel starts the lab on the mini, in a clone of its own at `origin/main`:
`tools/clocks-sweep.mjs`, Play at ×4 over his views and the prints (`tools/jerk-daily/lab/play4x.mjs`),
`tools/perf/stepped-cost.mjs`, and, when 16 of its 45 minutes are left and the mini's load is 8 or under, the
whole ratchet, which names the failures `test/check-baseline.json` does not. The result is
`nights/<key>/lab-mini.json` in the tool's data folder on the Intel; the 06:05 private page shows it under
"Main's health" and "Play at 4x". Still open here: a run after every push, within the hour; the commit that
brought a new failure; the units in the same run; the two-host telemetry check; the stills (item 10).

*Sat 12 Dec 2026:* the command is there, `node tools/main-check.mjs`. It takes origin's main into a clone of its
own, builds it, runs the units and every section, and with `--all` the two-host check and the stills. It names the
commit behind each new failure: it halves the commits since its last whole result, and builds each one it asks,
because the browser checks open the built page. It leaves `~/.cache/orbiflow-main-check/latest.md`. Still open: the
clock that calls it after a push (`--if-moved --load-max 8` is the form for one; which machine, and when, is his),
and the daily page reading its result.

### 4. Every check stands at one of his screens ((b)2)

`tools/lib/devices.mjs` has his five devices and the page's sizes in Spacesheep's frame. `tools/check.mjs` still
has its own (counted on 11 Dec 2026): 61 sizes, a phone he does not use (390 by 844) on 55 lines, 30 phone
profiles written section by section, and none at his laptop's, his iPad Chrome's or the Pixel 10's size.

**Done when** no section of `tools/check.mjs` names a size of its own: a unit test reads the file and fails on a
literal viewport that is not taken from the table.

### 5. A rule of his is answered by a sweep ((b)3)

Six of the eleven interface faults that came back to him came back because a check had pinned the one case he
named. The sweeps that would have answered most of them: gestures × panes × inputs; the pencil's width on every
surface (`tools/pen-width.mjs` computes it; nothing runs it); marks only while their layer is on; scrolling
without a ceiling, and a rosette's centre held; menus alike across views and devices; every key pressed (it
acts, or it is gray and says why); names, not paragraphs (a budget for words). Their common part is the grid
runner over surface × print × chart that `DESIGN_PRINCIPLES.md` lists as not built under principle 1.

**Done when** each of these has a tool that exits 1 on a breach, is run by item 2's command, and has its line
in the principles' "How to hold it".

### 9. The picture's detectors tell a good moment from a bad one ((a)5)

A detector of the right kind fired near 31 of his 78 picture complaints, where chance gives 29.8. The top bar
said "sharp" at 11 of his 18 complaints of blur. The detector for a pixelated centre fires in 84.6 % of the
laptop's interactive stretches; the ghosting detector is a formula on speed and reads no pixel. The telemetry now
logs `topbarGrade`/`sharpnessGrade` matching the bar.

**Done when** the telemetry logs the grade the bar shows (`topbarGrade` wired); the centre's detector is re-tuned
against his notes; ghosting has a measure that reads pixels; and the three are tried against his complaints
again, misses and false alarms both (principle 10). He judges the stills.

*Sat 12 Dec 2026:* ghosting has its measure that reads pixels, `tools/perf/motion-naturalness.mjs` (the report:
[Why 60 Hz ghosts, and what a natural blur is](docs/reports/ghosting-at-60hz/)). It is a tool for a change and for
the night, not the top line's number: items 16 and 18 are what is left of this clause. The other clauses stand.

### 10. The stills, each night, where he looks ((a)6)

`tools/contact-sheet.mjs` makes them on demand. Twenty-one of his 78 picture complaints had no detector at all:
until item 9 the cross-device look at the picture is by eye, and it should cost him a glance.

**Done when** item 2's command makes the sheet at the views he used most the day before, and the sheet is
published where his morning page links it.

### 11. A place for his verdict ((c)2)

His device ran 79 of 79 fixes; nothing records whether he judged them, and 34 of the 58 notes on faults he
raised more than once came after an earlier note on the same fault had been reported built. Until there is a page with a tap, an entry of
`REQUESTS.md` that claims a fix says what waits for his look (the address that opens the fixed view, and the
device he spoke from), and his verdict is added to it when a later note gives one.

**Done when** each fix that waits is listed with its link in one place he opens, and "gone", "still there" or
"not looked" takes him one tap.

### 12. One ledger, not broadcasts ((c)1)

Ten interface notes and 12 of 47 spoken notes on speed reached no session. `REQUESTS.md` is the ledger's first
form: every note of his once, with its telemetry (`tools/notes-telemetry.mjs`).

**Done when** each note has, in one record, the session that owns it, the commit, the build, whether his
device ran that build, and his verdict; and agents take notes from that record.

### 13. An unfolding for every surface that can have one

His ask of Fri 11 Dec 2026, with the audit [The State of Unfolding][unfolding] beside it: "try to find add
unfolding animations to the missing categories". That day 99 of the catalogue's 146 surfaces had one; his ask
brought it to 131 (`REQUESTS.md`, "unfolding animations for the categories that had none"). Eleven are left
that can have one, and their key is gray and says "No unfolding yet":

- (the sphere's cross-caps `×`, `2×`, `3×` have theirs since the evening of Sat 12 Dec: `src/unfold-projective.js`);
- a handle beside a cusp or a mirror, `o∞`, `o∞∞`, `o∗∞` (`src/unfold-handle.js` takes finite cone points only);
- a handle beside a funnel, `of`, `oof`, `off` (the same engine, with an open side for the funnel's waist, as
  `src/vendor/folding/hyperbolic/kaleido.js` has one since that day);
- the hyperbolic cross-caps `23×`, `×××`.

His note of Fri 11 Dec 2026, 23:00, names one of them: "The OFF doesn't have an unfolding" (`off`, the first to take).

Four cannot (`1`, `•`, `ff`, `22f`), and say why. The sliders are followed by none: a Length on the card does
not change the unfolded tile.

**Done when** `orbiflow.state().unfold` names a key on every entry of the catalogue but those four and the bad
orbifolds; each new kind begins on its figure (`test/unfold-starts.test.js` takes the catalogue, so a new unfolding
is held from its first day) and is in the lists the unit tests and the browser section of that ask read (they take
theirs from `src/famous-data.js`); and the audit's page is made again from the page as it is.

[unfolding]: https://spacesheep.dev/@yaroslavvb/the-state-of-unfolding

### 16. The night reads the frames of every shutter

His words, Fri 11 Dec 2026: *"something is not measuring the unnaturalness right now"*. The top line's ghost
count is a formula on the step and on the taps a shutter says it took; on Sat 12 Dec 2026 it graded the Ripples
at ×16 "none", 0.059, on a build whose smear lay a frame ahead of the picture as a comb, and again on the build
that mended it. `tools/perf/motion-naturalness.mjs` reads the frames instead: it scores what an eye sees of
the page against what it sees of the motion itself, beside ideal shutters as yardsticks; with `--fingerprint`
it fits when each frame's light was gathered; and its "copies" line reads the comb a frame keeps. It is run by
hand.

**Done when** item 2's command runs it each night over the list (a view for every shutter and chart: the pane
on the disc, the plane, the half-plane and the ring; the globe, the stereographic sphere and Peirce's square;
the Clocks, the Ripples and the fluid on each; Unfold and Zip; under Play at ×4 and ×16, a drag, and a
generator's click), fails where a frame's fitted exposure is not the rule's (`src/exposure.js`: its centre
ahead of half a step behind the pose, light kept under 0.97 or over 1.03, the page's score more than half as
much again as its yardstick's, a patch whose copies are over one and a half times the camera's, or two passes
that do not name one moment), and puts the table on the morning page beside the telemetry's.

### 17. What the exposure still leaves out

Found on Sat 12 Dec 2026 by the measure, and not mended (the numbers are the rms difference in L* between what a
resting eye sees of the page and of the motion; `REQUESTS.md`, the entry of Fri 11 Dec 2026, 20:30):

- **The fluid's zoom child on the sphere has no shutter and does not fade under Play.** *Resolved Sat 12 Dec 2026 (`c16db4f`):* `src/fluid-sphere-zoom-gl.js` (`sphereShutFade`) and `src/fluid-gl-render.js` fade and suppress the unshuttered child inset under Play/drag shutter travel. On stereographic `532` at ×16, fixating L\* RMS drops from `3.82` (`3.95x` `box1`) to **`1.31`** (`1.35x` `box1:0.97`, `copies 0.92 -> 0.13`).
- **The fluid's one-pass shutters take 8 jittered taps at any speed** (the Riemann, projective and log-polar
  charts, and the fluid in Peirce's square): *Upgraded Sat 12 Dec 2026 (`c16db4f`):* linear-light + mip-LOD `E_CHART_SHUT_FS` (up to `72` taps, unjittered when tap spacing `<= 1.8 px`) in `src/fluid-gl-render.js` plus 2-pass Peirce rotation / 64-tap 1-pass pan (`src/fluid-sphere-gl.js`), lowering `532` Peirce Fluid Play ×16 from `2.03` to **`1.06`** (`1.11x` `box1`, `copies 0.82 -> 0.15`) and `2222` Riemann Fluid Play ×16 from `3.17` (`ghost 0.902`) to **`1.42`** (`ghost 0.059`, `1.32` sliding).
- **The Clocks in Peirce's square, at two corners.** *Resolved Sat 12 Dec 2026 (`b42b3a3`):* `src/clocks-mesh-gl.js` emits `empty` quad strips first at `alpha=1` over `bg` (`emptyFirst: true`) so overlapping subdivided branch-point quads do not stack alpha under the shutter (`#k=532&chart=peirce&print=clocks&marks=0&rate=16&play=1`: `4.22` -> **`1.61`** L\* RMS, `0.95x` `box1:1.69`; worst corner `9.69` -> **`1.84`**).
- **The Ripples on the globe stay a third above a one-frame camera's,** before and after their shutter was
  turned round: 0.54 against 0.39 over the patches that slide as one piece at ×16 (0.52 before), 0.51 against
  0.38 in his view of 20:23, 0.70 against 0.59 on `∗532` at ×8. The fit puts the exposure's place and length
  right and leaves 1 to 9 % of a frame unexplained by any mix of the motion's pictures. Not looked into: the
  two passes' resampling of thin bright rings, or the rings' own motion.
- **Commas on a hyperbolic surface have no shutter that works:** 3.33 against 3.43 with none. Their outlines
  are drawn sharp on `#c2` (`disc.js` refuses the 2D blur when the page draws over the print).
- **A print's own change is not exposed.** The edge of a scroll's fill, the Ripples' rings, the Unfold's
  journey and Zip's steps step at 60 Hz: a shutter here exposes the camera's step alone. Under Play it costs
  little by the measure (the Clocks at ×4 1.52 beside a camera's 1.51; on the plane at ×16 1.80 beside 1.70);
  a fast animation of a print at rest has not been measured, and that is where it would show.
- **Layers that ride sharp over a blurred print** (principle 3): in the pane the rim, the names, the cut's
  preview, the rungs and the selection; Zip's labels; the Unfold's marks are stretched, on stored values.
- **The frame a lifted finger leaves is drawn sharp.** A lift two frames after a drag of 100 px a frame had
  stopped set the picture down 20 px on, with no shutter (the pane's pointer-up flush).
- **The soft end takes the pane's fastest way for the whole picture.** In the half-plane and on the ring the
  fastest point goes two to three times as far as most of the ink (48 px against 26 to 47; 38 against 12 to
  14), so slow parts are exposed longer than their own speed asks. By the measure that was level or better
  (the ring's Voronoi 1.24 with the box, 0.94 with the soft end); a soft end by the pixel's own way would be a
  second pass whose length varies over the picture.
- **Unfold and Zip on a full pane get 16 moments,** 2.8 px apart at 45 px a frame (0.36 against 0.21 for a
  one-frame camera; 46 moments cost 26.7 ms a frame on the mini). Moments drawn at half the size, interleaved,
  would fit about 48 in the same time. The first frame of a spin that runs on from a hand that had stood
  still is drawn sharp (`src/gl3.js` does not tell the renderer that it is a motion).
- **The soft end's whole step from 72 px a frame has little behind it.** By the ideal shutters of the final
  sweep a frame and a half is nearer the motion than one frame in 15 of the 23 views that step 25 px a frame or
  more, and a two-frame tent is nowhere nearer than a frame and a half (at 96 and 100 px, the fluid's prints:
  0.55 for 0.49, 0.78 for 0.74). The pane was measured up to 63 px a frame, where the page reads 0.84 and the
  three marks 1.04, 0.90 and 0.96. Wanted: views of the pane at 72 px a frame and more in the tool's list, and
  `SOFT_FULL_PX` and the soft end's greatest length set by them (`src/exposure.js`; the question is also under
  "His to decide").
- **The soft end is in the pane alone.** `src/exposure.js` lengthens the exposure behind the step above 24 px
  a frame; the Clocks on the sphere, the Ripples, the globe, the fluid, Unfold and Zip keep the plain one-step
  box until he has looked (`DESIGN_PRINCIPLES.md`, "His to decide"). For the globe and the fluid it is a
  wider first pass; the fluid's loop must hand down the step in px and the step before.

**Done when** each of these stands at its yardstick in the night's table (item 16), or has a line here that
says why it cannot.

### 18. The top line's ghost count is fitted to the frames

`computePerceptualGhosting` (`src/fidelity-math.js`) is pinned by tests written from his complaints one at a
time: 8 taps over 24 px must be "severe", a gap of 1.83 px must score 0.50. Set beside the frames it is wrong
both ways: "none" for a comb ahead of the picture, and 1.67 "severe" for an Unfold frame exposed over 16
moments that read 0.36 where the sharp frame read 1.01. Since Sat 12 Dec 2026 an exposed frame is never graded
worse than the same frame left sharp; the comb's own weight is still a guess. And it gives the Clocks on the
globe at ×16 the same 0.358 before and after their frames went from 6.66 to 2.01. It also leaves out a motion's
first frame: under a drag of 20 px a frame its steps, added up, came 10.6 px short of the picture's way at 60
Hz (found when the measure tried to count by them).

**Done when** every shutter says what it did in the model's terms (where the exposure began and ended, in
steps, how many moments and how far apart, whether the average was of light, and how much of the picture went
through it: the fluid's `sharpChild`, the pane's sharp layers); the model's terms are fitted to the measure
over steps, counts and gaps (Unfold with its cap held at 4, 8, 16 and 48 gives the comb); a motion's first
frame is counted; and the night's table (item 16) sets the top line's grade beside the measure's for every
view, a disagreement failing the run.

### 19. The measure reads what it cannot read yet

`tools/perf/motion-naturalness.mjs` cannot score the Jets (its two passes step the fluid at different rates, so
the dye itself differs: with no shutter the Jets of `532` read 8.45 where the same frames made from the
reference read 6.77, a difference no shutter removes; the `fluid` print, 3.76 against 3.60, stands in for
them). It drives Play, a straight drag and a generator's click, and not a fling (the page reads the events' own
times, which the tool's clock does not reach), the wheel, two fingers, a slider, the Surface's turn, or a frame
that comes late. It runs Chromium at the iPad's size on the dark ground. Its eye has two channels in time and
its optics; it has no sensitivity by fineness and flicker rate, and nothing of a panel that is slow itself (the
MacBook's). Its score forgives a steady lead and cannot see a comb finer than about 3 px: the fit and the
copies line stand beside it for those. It fills in the motion between two snapshots by smearing along one flow
for a whole patch, and makes its yardsticks the same way: where the surface turns inside a patch, or part of it
stands still (the globe's rim, and its outline), the patch reads against the page whatever its shutter does
(the Ripples at ×16: 0.69 against a camera's 0.38 over all twelve patches, 0.54 against 0.39 over the 8 that
slide; the print gives both). Its two passes were set side by side wrongly three times on its first morning
(`LESSONS.md`, section 3); it now checks that Play's count and the clock name one slot, and has no such check
for a tap. Nothing has yet set its score beside his own judgement.

**Done when** the fluid can be held or stepped alike in both passes; the motions above are driven; the list
runs at each of his screens (`tools/lib/devices.mjs`) and on the light ground; the score is weighted by the
eye's sensitivity; the motion between two snapshots is filled in along each place's own way, and what stands
still is left sharp; and his verdicts on the views of the entry of 20:30 are set beside the scores (principle
10: a meter is tried against his eye).

### 20. The line that stands for a cut on a mirror polygon's plate grows with the cut

It does for four unlike corners (`∗2223`) and goes the other way for four like ones and for five or more: `∗3333`'s is
1.66 long at the Length 1 and 1.01 at 4, `∗22222`'s 1.56 at 0.6 and 1.25 at 7. The polygons with a corner at infinity were
mended on 12 Dec (`openLayout`, `src/open-end.js`). For the rest, in `buildPlatePose` (`src/figure.js`): drop the special
layout for four like corners, put that stretch in place of the `shift` for five or more, measure from the polygon's own
home Length and not from 2.4, and from nine corners on take the cuts from `arcSides`.

**Done when** the test "a polygon's cuts" of `test/open-end.test.js` holds for every polygon (it leaves the finite ones
out at `if (!open) return`).

### 21. The daily page says where the count of skips changed

From the first build that has `src/skip-account.js`, an episode's `skips` is the pictures left out; before it, runs of
late frames. On his iPad the same motion reads 2.5 to 4 times higher. And `tailSkipsOf`
(`tools/jerk-daily/lib/telemetry.mjs`), which sets apart the skips of the second in which he puts the tab away, counts
entries: it has to add their `n`.

**Done when** jerk-daily marks that build, reads `skipRuns` for the old series and adds `n` in the tail. Its device code
needs his approval again for it.

### 22. Time + Color where the piece is too large for the fluid's one grid

Most settings refused on surfaces with a cusp or a funnel are refused for this: thirds on most of `fff`, fifths on most
large ones, all of `oof`. Their pieces reach 0.947 to 0.999 of the disc's radius round the best middle, and the grid holds
0.945 (cusps) and 0.957 (funnels). It takes a second grid or a finer one. And 115 of 821 small typed signatures with two
cone points or more beside a mirror with two or more corners at infinity (`23∗∞∞∞`) have a plain piece with a stretch of
the rim open: `openKernelPiece` (`src/fluid-domain.js`) finds such walls and could make the plain piece too.

### 23. Small ones, found on the way

- The Ripples are drawn at 0.8 of their size at the second quality and 0.62 at the third (`src/waves-gl.js`): the class of
  his note of Fri 11 Dec, 17:57. The tablet's third quality halves the Jets' pixels in one frame
  (`resolveMaxRenderArea`). On a phone the globe's flow takes every second step at the second quality.
- The end of a fast drag of the Jets in the half-plane gives the picture back in two steps, 10 to 12 % and 6 % of its
  sharpness in one frame each (the checks' "no frame is an eighth sharper"); the disc's and the plane's stay under a tenth.
- A cusp's own ink and the globe's are still laid by passes over the whole picture, not by tiles (`src/fluid-gl-ink.js`).
- The Jets' window of finer ink follows the screen, not the picture's width: on the whole window its grain is coarser.
  It and the tablet's limit of 3.25 million pixels should be written in pixels to the CSS pixel.
- On the laptop's whole window the Jets of `oo` and `oof` read "soft" (2.0 device pixels to a texel, where it was 1.5).
  1536 texels mend `oo` and cost half as much again on the M4.
- One drawer for both lists of the phone: `src/page-views.js` has its own beside `createDrawer` in `src/float-place.js`.
- `src/gl3.js`: the stand-in for a browser with no WebGL2 has no `S.setCuff`, so the page throws there when the Surface
  is in front or the scissors are on.
- The sheet's collar pales to gray where its funnel is a bell in its own colour (`FUNNEL_FADE`, `src/unfold-hyp.js`), so
  the colour changes at the start of `fff`, `f∗` and `∗|∗|∗`.
- `2∗|∗`, `3∗|∗`, `22∗|∗` throw in `conePoint` (`src/tree.js`); `f∗|∗` is made without its funnel; `o∗|∗|∗` is drawn
  as a plate with no handle.

## Waits on his word

- **Targets** (the report's decision 1). His latest words set zero skips and pops except in the Jets, on the
  laptop and the iPad. Open: judged on the lab's fixed cases or on his live use, and what the Jets' target is.
- **Which machine runs item 2, and when**; and which of his devices may run the lab while he is not using
  them, and in which hours (decision 2). Counting skips from outside the page ((a)2) waits on this.
  - *Partly answered,* his voice note of Fri 11 Dec 2026, 16:12: *"I need a daily thing which tests overnight
    my latest Orbiflow on all accessible devices. I'm going to keep my, thing plugged in."* So: overnight, on
    every device the lab can reach, on its charger. `tools/jerk-daily` takes that as the mini at 00:20 and
    device rounds from 01:15 to 04:45, none starting after 05:05, each stopped by the first sign of him.
  - *Still his:* approving the lab's commit (`node tools/jerk-daily/run.mjs --approve-lab` prints what he would
    approve; no device runs before that); being there for each device's first run (`--now --device <key>
    --attended`); the laptop at night (lid open, on the charger, its display kept awake, or it skips the night,
    and the Pixel 9 with it); the Pixel 10 at night (`labs.pixel10: "night"` in his private file; on demand
    otherwise); the iPad (Auto-Lock Never and his OK for a run to open a browser on it, and no iPad lab before a
    lock check that fails closed); and which machine runs item 2 after every push.
- **An iPad without the laptop** (his typed ask of Sat 12 Dec 2026, 20:18: *"all the devices should be testable
  there"*, on the Intel). The iPad tools need Xcode (`devicectl` comes with it), on a machine that stays at home, and
  each iPad plugged into it once and trusted. Xcode 27 runs on Apple silicon only. The mini could take it, with more
  room than the 6 GB its disk had free that evening; the Intel has 116 GB free, and can take Xcode 26 at most. Until
  then an iPad answers the M5 only. His too: whether the night rounds of `tools/jerk-daily` look for the Pixel 9
  through the Intel and not the laptop; that changes the lab's device code, which runs on no device before he
  approves it.
- **A display for the lab machine** (decision 3): its runs are headless.
- **The pop meter's easing** while the picture slides under his hand: undo it, or count those pops apart
  ((a)4).
- **The words his notes left open** (decision 5; `DESIGN_PRINCIPLES.md`, "His to decide"): the mouse wheel,
  zoom or turn; Play across a change of surface; whether a soft picture may show at all on a simple print; what
  a print over its frame budget does.
- **How long a fast frame is exposed, and what "flip" names** (`DESIGN_PRINCIPLES.md`, "His to decide"; the
  report [Why 60 Hz ghosts](docs/reports/ghosting-at-60hz/), section 8): the soft end above 24 px a frame,
  which `&mblur=1` in the address turns off; and whether "flip" in his ask of Fri 11 Dec 2026 was a flick of
  the picture or a generator's click.

## Done

- **A build says when it was made, and an old tab says that it is old** (item 3, 12 Dec): `tools/build.mjs` names a build
  by the tree it came from, `abc1234@dirty` (something it reads is in no commit) and `@behind` (origin/main has commits
  to the page that it lacks); `unpushed` is told beside the name. An episode carries both. A tab on an older build shows
  "New version" within a minute (`src/build-watch.js`; the section "an old tab says that it is old"). He has not seen its
  words and its place.
- **No unfolding begins with a fade of two shapes** (item 14, 12 Dec): the catalogue's, the typed ones of each kind, and
  under the Twist and the Length of a cut (`test/unfold-starts.test.js`, and a section of `tools/check.mjs`).
- **The collector's source moved here** (`collector/`), at his word of Sat 12 Dec 2026.
- **The presses that did nothing are read** (`QUEUE.md`, item 6): fixed `#famous-key` and `ev.defaultPrevented` false alarms in `src/skip-log-capture.js` and added `tools/dead-presses.mjs` + `test/dead-presses.test.js`.
- **The lab does what he does** (`QUEUE.md`, item 7): `tools/perf/traces.mjs` and `tools/perf/eval-fleet.mjs` now pull attended `?app=orbiflow` hotspots and run 30s Play, 60s two-window, zoomed `z=2.28`/`27.7`, viscosity fling-to-rest, and 4× Play ghosting suites.
- **A device tool refuses a locked or unknown device** (`QUEUE.md`, item 8): `bench-ios.mjs`, `bench-safari.mjs`, `bench-android.mjs`, and `sync-android.mjs` enforce locked/unknown/unauthorized refusal guards (`test/perf.test.js`).
- **Under Play the Clocks of `ooo` let no copy come or go at once** (`QUEUE.md`, item 15): added `--cpu-throttle` to `tools/clocks-sweep.mjs` and Minkowski `distH < 0.02` + half-pixel `taken` bin deduplication in `src/clocks-view.js` (`20/20` clean under 6× CPU throttle).

- **Orbiflow's own name in the telemetry** (the report's decision 4; his word the same evening): `161e072`,
  and `tools/telemetry-hosts.mjs` sees after a publish that both hosts report (`ce24481`).
- **The ratchet** ((b)1, its first half): `tools/ratchet.mjs` (`f383d75`) and `test/check-baseline.json` (the
  commit after it). A change may not add a failing check.
- **One table of his screens** ((b)2, its first half): `tools/lib/devices.mjs`; `tools/contact-sheet.mjs`
  reads it (`f383d75`).
- **A commit says what it ran and what it answers** ((b)5): `.githooks/commit-msg`, turned on by `npm install`
  (`f383d75`).
- **His words before the telemetry** ((b)6): `tools/notes-telemetry.mjs` puts the device he names first
  (`f383d75`).
- **Ask once, pin the answer; the meter first** ((b)7, (b)8): rules in `AGENTS.md`, "Working without him".
