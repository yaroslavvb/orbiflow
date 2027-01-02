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
- From Sun 13 to Mon 28 Dec 2026 fifteen requests on the board took up the systemic items below, each with its spec in
  [Why each day brings more skips](docs/reports/skips-ghosts-refactors/report.md) (his typed ask of that day, in
  `REQUESTS.md`). They are built or overtaken and have left his page, at his ask of Mon 28 Dec: *"remove any that are
  irrelevant, it seems some of them are pretty old"*. What they left is item 67, and items 5, 9, 18, 24 and 26 are free
  to take again from here.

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

*Sun 13 Dec 2026:* 38 names. One is a new check ahead of its mend (the ring of a mark with a number in it), and two pass on
the laptop and fail on the mini (a corner cell of the Chain on `22222`; the first turn after a switch, item 26). The whole suite,
2677 checks in 216 sections, takes half an hour on the mini with four workers.

*Mon 28 Dec 2026:* what main had come to fail since the middle of December, 139 checks of the browser and 18 unit tests, is gone through one by one (`REQUESTS.md`, Sun 27 Dec 2026, "What main itself failed", in two
parts). True faults of the page stood behind some ten of them and are mended. Most of the others had fallen behind the page. The list had 47 names that morning, and has one: the section on Play's card is
thrown out now and then, because a generator that is lit costs some 60 ms a picture where it is the glide of `∗642` (item 65). On the release of that night the whole suite, 447 sections, had 4,639 checks
that pass and nine that fail: that one; four that looked too soon and wait now; two with a new bound, each with its reason; and two that went by luck on a busy machine and pass when they are asked again. A
check that fails now and then does not go on the list any more. It is asked again by itself, and looked into where it fails twice.

*Thu 31 Dec 2026:* two sections are cut off by the clock, on main as well, where the lab machines take the suite in parts of a quarter of an hour. The one on Reload's list (sec:76a1f2c3c68c, `tools/check/ui/reload-keeps-its-place.mjs`) went through three times
in two days, in 13 to 15 minutes, and was cut off 15 times, after 9 to 70 of its 74 checks, all of which had passed. It has four of his notes in one: done when each has a section of its own. The one on two features and Cut (sec:e2f4e529f8a0) is through in four to six
minutes, or stands after its first check until the time is up (4 runs of 7). Nobody has looked why.
Some dozens of sections fail there on main as well, and nobody has told which of them are the machines' own. Three that failed in every run of 30 and 31 Dec, nine to eleven of each: sec:0c9a348d535f (in a touch window 620 px wide, with the scissors on, a finger drawn along the page under the picture
scrolls it by nothing, though it is 92 px longer than the screen: `tools/check/ui/no-strip-to-scroll-by.mjs`), sec:a399b1ef434d (twelve of 28 checks: nothing is asked of the card while a program is being linked) and sec:fcf1470c1258 (one of two: flat printed tiles go with a hand).
A fourth failed in 21 runs of 24, sec:f28e57cc6399: `4∗2` zoomed to six times is not sharp yet as the check looks, in most of them for want of its window of finer ink.
On the mini and on an M5 all six go through, on the trees of that night's release and of the next one: Reload's list with its 74 checks in 12 minutes on the mini, the one on two features and Cut in 3. So do sec:287e616a875a, sec:56c4f55b45b2 and sec:79837e526b61, which a reader found failing there on main. What fails of these nine is the lab machines' own.

*Fri 1 Jan 2027:* what failed on an M5 in every run is gone through (`REQUESTS.md`, Hub #696). Left there: sec:bc8cb3e4f666, which failed on every machine, for the Waves' thin lines lose light in motion (item 17); the Pool's are broad since Sat 2 Jan, and it passes on the mini; sec:787bcbf17e85 and sec:4bd5504812bf, which failed in 4 of 7 and 2 of 4 runs of 31 Dec and nobody has looked at; and sec:8e0034d0517f (item 23). Done when each has a cause.
The bounds of a pinch on the ring and the band, 9 and 8 %, were set for the px at the pane's sides, which are not measured since Thu 31 Dec 2026. What is left is 2.6 and 3.7 % on an M4. Done when they are as near to that as the strip's is.

**Done when** `node tools/ratchet.mjs --jobs 4` ends with "0 fail" and `test/check-baseline.json` names
nothing. After each group: `node tools/ratchet.mjs --filter '<section>' --tighten`.

### 2. The whole run after every push, and each night ((b)1, (b)4)

One command that, on a lab machine, takes main as it is, runs the units, the ratchet over every section, the
two-host telemetry check and the stills, and leaves the result where the next agent and the daily page read it:
which checks are new failures, by name, and whose commit brought them. Workers of a swarm merge through it, one
owner to a group of files.

**Done when** a push that adds a failing check is named, with its commit, within the hour and without him.
Which machine runs it follows from what he has typed since: of Google's Colab, Mon 28 Dec 2026, *"so that I'm using it next
time for compute"*, and Tue 29 Dec, *"also the laptop should allow batch jobs when inactive"*. So Colab first, then the lab
machines, the mini, and his laptop while nobody uses it (`AGENTS.md`, "Heavy compute"). The command is there and runs by hand
(below); what it wants is a clock.

**Its nightly part, from the night its jobs are installed** (`tools/jerk-daily/launchd/install.sh --load`; its
README): at 00:20 the Intel starts the lab on the mini, in a clone of its own at `origin/main`:
`tools/clocks-sweep.mjs`, Play at ×4 over his views and the prints (`tools/jerk-daily/lab/play4x.mjs`),
`tools/perf/stepped-cost.mjs`, and, when 16 of its 45 minutes are left and the mini's load is 8 or under, the
whole ratchet, which names the failures `test/check-baseline.json` does not. The result is
`nights/<key>/lab-mini.json` in the tool's data folder on the Intel; the 06:05 private page shows it under
"Main's health" and "Play at 4x". Still open here: a run after every push, within the hour; the commit that
brought a new failure; the units in the same run; the two-host telemetry check; the stills (item 10).

*Sun 27 Dec 2026:* the whole ratchet at the end of the lab had judged nothing in thirteen nights: it takes more than an hour, and it had 25
minutes. The night takes the sections whose turn is the longest ago now, some 150 of them, and all have had one after about three nights; with a new
failure stand the night and the commit at which it was last seen to hold (`tools/lib/night-checks.mjs`, `health.json` on the mini). It also
walks the page's meters over some 40 of the net's 333 views (`node tools/meter-net.mjs`). And the ruler of a frame's cost times a pane that has its picture
(`tools/lib/pane-ready.mjs`): since 25 December it had timed an empty one. Not seen yet: a real night of it.

*Sat 12 Dec 2026:* the command is there, `node tools/main-check.mjs`. It takes origin's main into a clone of its
own, builds it, runs the units and every section, and with `--all` the two-host check and the stills. It names the
commit behind each new failure: it halves the commits since its last whole result, and builds each one it asks,
because the browser checks open the built page. It leaves `~/.cache/orbiflow-main-check/latest.md`. Still open: the
clock that calls it after a push (`--if-moved --load-max 8` is the form for one), and the daily page reading its result.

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

**Done when** the centre's detector is re-tuned against his notes, and it, the grade that the bar shows and the measure of
ghosts are tried against his complaints again, misses and false alarms both (principle 10). He judges the stills.

*Sun 13 Dec 2026, found on the way:* on the light page the empty part round the Ripples' disc counts as black (edges 0.23 for
0.09): the ground under it would mend that, and would blind the search for a missing piece, which looks for black.

*Sun 27 Dec 2026:* a sharp picture is called sharp in the log-radial disc, on the band, on the friezes, on the plain balls and where a print has a texel to
each pixel; a small picture that is put aside is no blank screen; and a map that is stretched is no scale that flickers (`REQUESTS.md`, the entries of
that day on the Jets' ink, on the ruler and on what main itself failed). What the walk over the net's views still calls wrong has a line in `KNOWN` (`tools/lib/meter-net.mjs`).

*Sat 12 Dec 2026:* ghosting has its measure that reads pixels, `tools/perf/motion-naturalness.mjs` (the report:
[Why 60 Hz ghosts, and what a natural blur is](docs/reports/ghosting-at-60hz/)). It is a tool for a change and for
the night, not the top line's number: items 16 and 18 are what is left of that.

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

- **The Ripples on the globe stay a third above a one-frame camera's,** before and after their shutter was
  turned round: 0.54 against 0.39 over the patches that slide as one piece at ×16 (0.52 before), 0.51 against
  0.38 in his view of 20:23, 0.70 against 0.59 on `∗532` at ×8. The fit puts the exposure's place and length
  right and leaves 1 to 9 % of a frame unexplained by any mix of the motion's pictures. Not looked into: the
  two passes' resampling of thin bright rings, or the rings' own motion.
- **Commas on a hyperbolic surface have no shutter that works:** 3.33 against 3.43 with none. Their outlines
  are drawn sharp on `#c2` (`disc.js` refuses the 2D blur when the page draws over the print).
- **A print's own change is not exposed**, and neither is what a shape does by itself. The rings of the Ripples, which a link alone opens
  (`FROM_LINKS`, `src/page-print-menu.js`), and the Waves step at 60 Hz, for the shutter that the two share takes the camera's step alone
  (`src/pixel-print.js`); and so do the way of Unfold and a zip as they play, and a shape under the slider of a Length (`REQUESTS.md`,
  n-1226-134158, "Still sharp"). By the marks on
  the sheet the way of Unfold goes 0.3 to 3.6 px a picture until it lies flat, and up to 13 px at the pane's edge while its copies come. A fast
  animation of a print at rest has not been measured, and that is where it would show. (The edge of a scroll's fill has its exposure:
  `src/clocks-exposure.js`.)
- **Layers that ride sharp over a blurred print** (principle 3): two rows are open in `src/moving-layers.js`, which names every layer with its
  exposure since Sun 27 Dec 2026. Over the Commas' own pane on Poincaré's disc, which opens by its address alone, the lines of the cells, of
  a chosen cell and of chosen commas have none.
- **The frame a lifted finger leaves is drawn sharp.** A lift two frames after a drag of 100 px a frame had
  stopped set the picture down 20 px on, with no shutter (the pane's pointer-up flush).
- **The soft end takes the pane's fastest way for the whole picture.** In the half-plane and on the ring the
  fastest point goes two to three times as far as most of the ink (48 px against 26 to 47; 38 against 12 to
  14), so slow parts are exposed longer than their own speed asks. By the measure that was level or better
  (the ring's Voronoi 1.24 with the box, 0.94 with the soft end); a soft end by the pixel's own way would be a
  second pass whose length varies over the picture.
- **The soft end's two sizes rest on one view.** Since Sat 12 Dec 2026 it begins at 12 px a frame and is whole
  (a tent of two steps) from 24, on a picture 864 px high (`src/exposure.js`; they were 24 and 72). Behind
  them: the frames of the Voronoi of `∗532` on the globe at three paces, read for ghosts (`--ghosts-only`): an
  even step 4.0, 7.6 and 12.3 jnd, a tent 0.7, 1.5 and 2.2. Wanted: the same reading over the pane's views (the
  disc, the plane, the half-plane, the ring) and the other prints at 12 to 100 px a frame; a tent against an
  exposure of three steps above 100 px, where a tent of two still reads 3 jnd by the model; and his word on
  where it should begin (`DESIGN_PRINCIPLES.md`, "His to decide": `msoft=0` in the address shows the tent at
  every pace). **A part of it is there since Wed 23 Dec 2026:** the [Motion Blur Lab](blur-lab/README.md) has the
  Jets of `∗632` and `∗642` under a blur of any length, on a slide, on a wheel and under the hand. By its model,
  which was held against pictures that it drew, a slide of `∗632` at 60 frames a second on a laptop needs one step up
  to 18 px a frame, 1.3 steps at 24, 1.5 at 48 and never more than 1.6. The soft end gives it 2 from 24 on.
- **The one-pass charts of the fluid are the dear ones, and Riemann's sphere has too few moments on a phone.** It
  folds every moment at every pixel: on the Pixel 9, 28 moments take 12.9 ms a frame (the projective disc 13.4),
  where the globe's two passes take 3.8 for 80. At 50 px a frame its moments stand 3.6 px apart and leave 3.5 jnd,
  where the true exposure leaves 2.9, and at 70 px 5.0 apart, 6.0 and 3.2: past 76 the page counts them (8). A turn of Riemann's sphere is the globe's turn: wanted, the globe's way, a
  sheet of the sphere that holds the light of the first pass's moments (`fluid-sphere-display-shaders.js`, `TENT_PASS1_FS`), for
  the drag and Play that turn it, with the one pass kept for a motion of the plane under it. His note of
  Mon 14 Dec 2026, 09:36, is this on the iPad (*"the scrolling is quite slow. I'm looking at, Star X on my iPad"*): the
  Jets of `∗×` on Riemann's sphere, 50 pictures a second with up to 72 moments a frame (`REQUESTS.md`, that entry).
  Since that day a phone and a tablet count the one pass's moments by the frame's own way once the soft end is half a
  step, so the soft end does not double them. **Built since, for a turn of the sphere** (that entry, "Built for the
  pace itself"): the frame's sharp picture is painted once as the screen shows the sphere, its moments are read from
  that sheet, and a long exposure is laid in two passes (`src/riemann-sheet.js`). On the mini's M4 the shutter of his
  view takes 6.2 ms at 100 px a frame for the one pass's 20.0, with 153 moments for 72; on the Pixel 9 the two are
  level, with twice the moments under the sheet. **Still open:** the projective disc,
  which no turn carries and which keeps the one pass; a plane that moves under the sphere (Play); and his iPad's own
  count. **Done when** his view scrolls at 60 pictures a second on the iPad by its own count, with no more ghosts than
  it has now.
- **A thin line of the Waves or the Ripples that moves loses light** (Hub #690; so it was before). On a disc the Waves have 2.1 % less in a step of 6 px than at rest, 2.9 on an M4's card, where `sec:bc8cb3e4f666` allows 1.5 (the Pool's broad lines .4 since Sat 2 Jan 2027; the other four equations as before); a flick at the phone's size and its second quality has 7.5 % less, some 2 of L\*, and one of 64 px a picture 1.7 on `3333` and 2.5 on the globe of `432`. The two passes read the picture between its pixels as stored numbers and not as light: a net of lines 3 px wide loses 3 % by that, of lines 1.5 px wide 5 to 6, at any speed (in plain Node). Both pictures under the shutter kept as light (`SRGB8_ALPHA8`, as `src/chain-gl.js` keeps its own) would lose none and take the card less time; the programs' first draws have to go into pictures of that kind then (`firstDrawsOf`), and the softer picture at rest of a late card, which is copied onto the canvas, cannot be one. Perhaps that is also what leaves the Ripples on the globe a third above a camera's.
- **In a disc that is zoomed into the Jets ask for their soft end by the whole disc and not by what the window shows of it** (`hypFlowTravelPx`, `src/fluid-gl-programs.js`): nearly twice as far as anything in it goes at 4 times, five times by the rim at 15, and on Klein's disc and the radial views twice that again. So the end sets in under a slower hand than the rule says. The pane has it right (`discMaxTravelPx`), and so have the Waves and the Ripples since Hub #690. The page's meter reads a step on Poincaré's disc and Klein's by the same measure (`computeCameraFidelityMotion`), and the Jets' count of moments goes by it, so a mend is to be timed.
- **The Jets keep 1.7 steps of smear, and then 1.2, over a picture that stands,** for two pictures after a finger has stopped: `heldExposure` (`src/fluid-shutter.js`) holds the last step, and they give it a soft end (`softEndOf`). Read off the source, not looked at.
- **The strip that the ball's edge crosses in a zoom has the wrong light on Riemann's sphere** (Hub #691), for a zoom alone and with a turn, by the sharp picture and by the one pass alike: from .8 of the radius out it has 5 to 25 % too little light by night and 2 to 5 % too much by day, beside the mean of the sharp pictures. The ball's share of a pixel may be laid in the display's values and not as light; not tried. (With a turn the sharp picture has the one pass's light there since Thu 31 Dec 2026.)
- **In a zoom alone on Riemann's sphere the light round infinity goes by the size that a pixel has now, and not at each moment** (Hub #691; so it was before). So where a pinch's turn ends before its zoom the ring there leaps, by 1 to 2.5 % of white at 3 % a picture and by 3 to 7 at 8, on a thin ink. `T.turned > 0 || radial` for `T.turned > 0` in `drawFromSheet` (`src/fluid-riemann-sheet-gl.js`) brings the leap to nothing and the error to 1.9 % at the most; it changes a zoom alone, so it wants its own reading. Done when it is in, or has its reason.
- **The bench of the Jets draws them with the Fluid's shading** (`tools/lib/jets-bench.js` never tells the engine `jets: true`; Hub #691), so its checks say less than they seem to. With the Jets' own look one row of `sec:819e0307ae31` fails: one finger on `∗×` by the ball's edge, 36 px a picture, is 9.6 % too dark, an older fault. Done when the bench draws what he sees, and that row passes.
- **Play on the inverted plane, and Play about a point on Riemann's sphere, fold every moment anew** (Hub #691), with a wheel or without: the plane itself goes there, and one sharp picture of the ball does not hold it.
- **The lower tiers' soft end has not been timed on a device.** Since Sun 13 Dec 2026 a lower quality takes
  the full quality's soft end in the fewest moments that carry it, in the pane (`resolveBlurPlan` in
  `chain-gl-geom.js`: at his iPad's ×16 two passes of 14 and 11, 25 lookups a pixel where the even step took
  17 and the full quality takes 45) as on the globe (9 by 10, 19 for 15). The governor takes the iPad down
  that tier under skips (15 of the 30 Voronoi episodes it sent around his notes of Sat 12 Dec ended on it), so
  what the tier still saves there matters. Wanted: Play at ×16 on the iPad at `tier=1`, this build beside the
  one before, by the skips (the Intel does not reach the iPads: "Waits on his word"), and the same on the
  Pixel 9 through the Intel. If the tier no longer holds 60 there, the way to fewer lookups is the globe's
  (the moments evenly over the whole exposure, one pass weighing them by its shape: 8 and 9 carry 97 px),
  which needs weights in the pane's three shutter shaders. His word of Fri 11 Dec 2026: *"First prioritize
  quality on high capacity compute (m5, m4 ipad), optimizations can come later"*.
- **The sphere's flat views comb at ×16.** The stereographic, Peirce, projective and equal-area views expose
  in one pass of at most 20 moments, ten to a step: at Play ×16 at the iPad's size (50 px a frame) the moments
  stand 5 px apart, and the top line reads 0.90, "severe", on every frame (`∗532` in the stereographic view,
  Sun 13 Dec 2026; his own episodes of Sat 12 Dec, 17:58, on `2∗2` there read the same). The soft end did not
  change that: it lays the same moments to a step over a longer exposure. Wanted: the globe's two passes for
  these views, or their moments by the step's length.
- **What the Clocks' longer exposure costs on his devices** is not measured: on the sphere at ×16 it takes 12
  short exposures of 8 moments, 20 lookups a pixel where the even step took 17.

- **A pinch.** A zoom and the slide or the turn beside it are exposed as one motion about the place under the hand since Thu 24 Dec 2026
  (`REQUESTS.md`, the entry of Wed 23 Dec 2026, 12:40, part 20). What that leaves out:
  - **The marks of a ball under a zoom.** They lie in the ball's faces and grow with it, and at rest they are small again: at 1.8 times twice as thick in the last moving
    picture. (`inkFor`, `src/sphere-gl.js`. To paint the six faces anew on the way took 77 to 200 ms in Safari's engine.)
  - **A pinch that also slides, on Riemann's sphere, the projective chart and the band**: the far end of the exposure is off by the growth times the slide, 4 px of 37 at 4 % and
    12 px of slide. A hand zooms first and slides then, and these three lay it the other way round (`wayTo`, `src/chain-gl-shaders.js`; the disc, Klein's and the plane are exact).
  - **At the window's edge** a picture has nothing of what a zoom out of it brings in, and a strip as wide as the step is the edge's own pixels drawn out. A drag has it too. (Past 16 times too since Mon 28 Dec 2026, where such a picture had stood sharp: in a zoom in, lines near the window's side bend into hooks, up to 80 px wide on a laptop at 3.8 % a picture. On Riemann's sphere they bend so in the last 50 px of the pane, near by and far in.)
  - **The outline of a round chart** goes with a zoom since Mon 28 Dec 2026, but for the Ripples on the disc, 2.1 % of white off as a zoom goes in, and painted prints on the projective chart at 7.5 % a picture, 2.3 %.

**Done when** each of these stands at its yardstick in the night's table (item 16), or has a line here that
says why it cannot.

### 18. The top line's ghost count is fitted to the frames

*Partly done, Sat 12 Dec 2026.* He saw ghosts in the Voronoi of `∗532` at ×16 on both screens and the count
said "none" (0.06): the formula graded an exposure by how far apart its moments stood, and an even step with
moments enough passed at any speed. Now `src/ghost-model.js` gives what an exposure of a given length leaves
for an eye (the picture's waves that the frames show standing, crawling or flickering, weighed by Kelly's and
Daly's sensitivity, less the share of the time an eye follows the picture), fitted to the frames of that view
at three paces and four exposures and weighed by each print's edges; every shutter of the pane and the sphere
tells the meter its exposure's length (`blurSteps`); and a frame is counted from 8 jnd. Still wrong, or not
done:

- **A lattice near a period a frame is not counted.** The Voronoi on the plane of `442` at ×16 steps 15 px a
  frame and its frames read 14.7 jnd of ghost, as much as the globe at 49 px; the model takes a picture of
  borders with no period, says 1.7, and the top line says "none". Wanted: the print's own periods along the
  motion as a term of the model, tried against that view and against his note of 8 Dec 13:59 (the same print under a drag, *"It's not registering as ghosting"*).
- **The Scrolls and the Drops have no weight of their own** (`PRINT_EDGES`): a print not measured counts as the
  Voronoi, which is the most edges there are. Both go through shutters that have the soft end, so it matters
  only where that is cut. The Jets and the Fluid were read on Sun 13 Dec 2026 (0.8 and 0.37 of the Voronoi's),
  from an even step made of the tool's sharp pictures, the only reading item 19 allows them; the Ripples'
  0.25 was set from two windows, and the same reckoning over them gives 0.29 to 0.33.
- **The Jets have more ghosts than their weight says.** Pictures of `∗632` that the [Motion Blur
  Lab](blur-lab/README.md) drew at 1,400 px/s (Wed 23 Dec 2026, `node blur-lab/check/frames.mjs --ghosts`) leave 1.4
  times what the model tells of at 60 frames a second and 1.8 times at 120, at every length of the exposure: an even
  step at 60 leaves 9.4 jnd where the model has 6.7. The waves of their borders fall with the square of how fine they
  are and not with the cube (`waves` in `blur-lab/eye.js`), so a weight alone does not mend it. These are the Jets of
  Orbiflow Mini: read the full app's own first.
- **The comb's old guess stands for an even exposure.** Since Sun 13 Dec 2026 the gaps between the moments of an
  exposure with a soft end are read by the model of the eye, set by eleven readings of the Jets' own frames
  (`COMB_SEEN` in `ghost-model.js`), and where they are closer than the eye can tell (`GAP_SEEN_PX`, 1.4 px) they
  count for nothing. (The case that showed it is gone: an Unfold frame of 16 even moments 2.8 px apart, which had the whole
  score of a frame left sharp, 1.03, where the frame read 0.36. Since Sun 27 Dec Unfold's, Zip it up's and the Surface's
  shutters have the soft end.) The one that the Ripples and the Waves share was the last, and has it since Thu 31 Dec 2026 (Hub #690): so the guess can go.
- **A shutter's word is taken on trust.** Each says its length (`blurSteps`; the Surface's, Unfold's and Zip it up's through `src/surface-ghost.js`, the Ripples' and the Waves' since Thu 31 Dec 2026). Nothing checks a shutter's word against its frames (item 16 would).
- **A motion's first frame is not counted:** under a drag of 20 px a frame its steps, added up, came 10.6 px
  short of the picture's way at 60 Hz.
- **No eye has been asked.** The 8 jnd where the count begins is set by two reports of one note (13.0 on the
  iPad and 9.4 on the laptop count; ×8 on the iPad, 4.3, does not). How much of the time an eye follows the
  picture is an assumption (fully to 30 degrees a second, not at all from 80).

**Done when** the lattice term is in and tried; every shutter says its length; the model's terms are fitted to
the measure over steps, counts and gaps for every print (Unfold with its cap held at 4, 8, 16 and 48 gives the
comb); a motion's first frame is counted; and the night's table (item 16) sets the top line's grade beside
the measure's for every view, a disagreement failing the run.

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

Its reading of ghosts (`--ghosts-only`, `ghostSeen` in `tools/lib/retina.mjs`; Sat 12 Dec 2026) has a floor of
its own. It takes the picture's waves along one flow for a window, and a line that slides along itself (a
mirror turning about its own pole) shows the same picture at every pace, so the reading counts it as standing:
3 to 4.5 jnd in the middle of the globe at ×16 under any exposure, and by the globe's rim nothing is told apart
(the page 30.8, an even step 31.5, a tent 28.5). The way to mend it: for each pace, take from the reference's
own frames at 240 Hz the power the motion itself has there (a wave that truly stands in the motion is no
ghost), and count only what the page has over it. Its yardsticks that fade follow the real path since that
day; the even step and "none" always did. A whole table at ×16 takes about 13 minutes a view and was killed
for want of memory three times on a loaded machine: it should read its frames a window at a time.

**Done when** the fluid can be held or stepped alike in both passes; the motions above are driven; the list
runs at each of his screens (`tools/lib/devices.mjs`) and on the light ground; the score is weighted by the
eye's sensitivity; the motion between two snapshots is filled in along each place's own way, and what stands
still is left sharp; the reading of ghosts counts only what the motion itself does not have at a pace; and his
verdicts on the views of the entry of 20:30 are set beside the scores (principle
10: a meter is tried against his eye).

### 22. Time + Color: what is still refused on the hyperbolic plane

Offsets in time have a sheet of the fluid's pictures each where their copies do not fit side by side (`REQUESTS.md`, n-1227-150116, the second half; `src/fluid-sheets.js`), and colors need no copies. What is left:

- **Time turned round** where two copies are too large: 39 of 187 settings with one generator turned (`ooo`, `oooo`, seven handles; `oii`, `oiii`, `o∗∞`, `ffff`, `oof`, `off`). The film that holds the last period (`src/fluid-turn-gl.js`) is one of a single grid, and would have to be cut in squares as the fluid's pictures are, with the hand-over between the two directions told by the sheet. `canHaveSheets` (`src/tc-inks.js`) is where it is let in.
- **Colors and offsets at the end of a Length** on eight surfaces with a cusp or a funnel (`oof`, `oiii`, `333∗∞`, `off`, `∞∞∞∞`, `o∞∞`, `o∗∞`, `ffff`): 95 of 2,141 settings in colors, 87 of 1,174 in time. There a cusp needs a grid of its own (`cusps` of the domain, which `carried` leaves empty), whose turn round the cusp carries colors and sheets as a wall does.
- **"Any permutation"** of four colors and more that is no turn and no flip, where the copies are too large.
- **Large surfaces in many times are dear.** The pushes of all the sheets are laid 80 images to a pass (`MAX_BATCH_COPIES`, `src/fluid-shaders-splat.js`): 14 passes a step on `oooo` in eighths, 27 on seven handles, where a picture takes 19.5 ms at the laptop's size on the mini and 7.1 without the offset. A longer block for pieces with sheets alone would leave every other view as it is.
- As before: 115 of 821 small typed signatures with two cone points or more beside a mirror with two or more corners at infinity (`23∗∞∞∞`) have a plain piece with a stretch of the rim open: `openKernelPiece` (`src/fluid-domain-kernel.js`) finds such walls and could make the plain piece too.

**Done when** `test/tc-inks.test.js` finds no reversal refused on `ooo`, and `test/tc-cusp.test.js` no offset at either end of a Length.

### 23. Small ones, found on the way

- **A print that moves by itself while the Surface draws beside it** (not tried, Mon 14 Dec 2026). The Clocks' and
  Draw's own loops tell the meters of their frames. By the code the page ends the pattern's streak in a frame of its
  own in which it drew nothing of the pattern's, which would leave such a print's frames counted and the times
  between them not. Done when a section holds the pattern's frame times with the Surface turning beside the Clocks.
- **Pops while the picture still moves on a sphere.** In forty rounds of a to-and-fro drag on the globe of `∗532` the
  page counted a pop in 4 by Draw's chip, in 6 by its canvas and in 8 on the build before the chip; in thirty rounds of
  Play and that drag, 5 pops, each between two looks through a shutter in a late frame's longer step, none at the
  hand-over to the sharp picture or after it. So they are the pane's and not the print's. Under the Clocks the end of
  Play at ×16 on the globe counted a `thickness-pop` in 33 of 40 rounds. Draw's motion check counts from the last
  moving frame on; nothing holds the count while the picture moves.
- **A change of the level takes its pixels in one picture.** The Ripples, and the Waves with them, have 0.84 of their size at the second quality and
  0.72 at the third while they move (`shutSlow`, `src/pixel-print.js`), and a tablet's Jets have half their pixels at the third
  (`resolveMaxRenderArea`, `src/plan-fluid.js`): the class of his note of Fri 11 Dec, 17:57. On Apple's cards, and on phones but the weakest, the picture of a card that
  is late gets softer by small steps first since Mon 28 Dec 2026 (`pastClass` and `SOFTER`, `src/plan-late.js`), and the last of them has as few
  pixels as that level. So there it is left for what is late by the script or the browser's clock (`sampleSoft`, `src/governor.js`). On an
  integrated or a small card, and on a PC's, the level is still what changes.
- The end of a fast drag of the Jets in the half-plane by a **mouse** gives the picture back in two steps: one of them 14 % sharper than the one before (12.8 without a third of a period, 10.8 on the disc). A finger's comes to a stand evenly since Tue 29 Dec 2026 (`slowEvenly`, `src/pattern-gestures.js`); a mouse has a filter of its own, which follows the hand closely on purpose. The last step of the Quotient under a finger is 22 %, of the Clocks 16 and of the Scrolls 15.
- A cusp's own ink and the globe's are still laid by passes over the whole picture, not by tiles (`src/fluid-gl-ink.js`).
- **The Jets' window of finer ink goes by the class of the card, and not by the picture's size**: 2,048 texels a side on a strong desk in the plane, 2,560
  in the hyperbolic plane and 1,280 on a ball (`zoomChildDyeRes`, `hypZoomChild`, `sphereZoomChild`, `src/plan-fluid.js`). So on the whole window its
  grain is coarser. Opened at three times, a texel has 1.2 px of the laptop's screen on `442` in a window 1,705 px wide and .6 in one of 900, on `3333` 1.3 and
  .7, and on the stereographic map of `532` 2.1 and 1.2; and there at six times 2.9, which the page calls blurry, and 1.5 (played in Node on Thu 31 Dec
  2026). Only a hyperbolic view at a zoom of 1 asks for as many as its picture wants, since Sun 27 Dec (`winResAtOne`,
  `src/fluid-child-plan.js`). It and the tablet's limit of 3.25 million pixels should be written in pixels to the CSS pixel.
- One drawer for both lists of the phone: `src/views-stand.js` has its own beside `createDrawer` in `src/float-place.js`.
- **What is left of "an unfolding for every surface"** (item 13, under Done). Typed surfaces that have none yet, for which the gray key says so: nine
  cross-caps and more, with other ends beside them too, and triangles of mirrors with a corner past 50, of `∗23n` those of 66 to 71, 80, 82 to 90 and 92
  to 99 (`unfoldWhy`, `src/page-guests.js`). And no record says that the page of the audit,
  [The State of Unfolding](https://spacesheep.dev/@yaroslavvb/the-state-of-unfolding), was made again since every surface opens by its own figure.
  Done when these open, and that page shows today's openings or says of what day it is.
- **The piece of some large closed surfaces is still open**, so far places near the rim have no ink or are read from the wrong place
  (the pass of Thu 24 Dec 2026, Hub #570). Where it needs more than the 96 walls of the card's block: from nine handles on (102), and
  eight with two mirrors or two corners. And where a wall stands more than 14 away, past which a product of motions has no digits left: most
  surfaces with a mirror of five corners and more, `∗345∗345`, and seven handles with one of three inner cuts under 1. On `ooooo∗23` and
  `ooooo∗22` it is whole and stands round the other of two equal middles, so that the jets are in the upper half of the disc. A longer walk
  is no cure. After Cuts it can lack most of its
  walls: 6 of 42 are left on one `oooo` cut three times. To try: the walls that Time + Color reads its generators off since Wed 30 Dec 2026
  (`wallsTold`, `src/tc-walls.js`): all of them, each to its last digits, in a third of a millisecond, and whether the piece is whole. The
  fluid takes them for its pieces under an assignment alone. Done when
  `test/fluid-domain.test.js` finds the typed names with mirrors of up to eight corners whole.
- With the marks shown and Decompose off, Voronoi's bands still change their width at the change of painter, on the disc and on
  Klein's chart: the marks are in the picture of one piece, over the bands.
- A fast flick of the Clocks lets a few dots of 2.5 to 4 px in at once (`222×` at the Pixel 9's size, 3 of 15 flicks).
- The throws and the steps of Unfold and Zip it up go by a frame's own time: in WebKit they move unevenly after a late frame.
- A phone going from 60 to 90 Hz under a finger: the motion's step and the count of skips are wrong until the rate is learnt. (Nearly right since 24 Dec 2026: 17 skips over nine changes of the screen's rate in one motion, where 209 had been counted.)
- `tools/jitter-120hz-check.mjs` stops at its tenth case, for the slider it drags is not in sight in today's layout; and
  `tools/perf/stepped-cost.mjs` does not repeat itself on 9 of its 14 traces (the Jets, the drags, the wheel): events given the
  virtual clock's time may be the cure.
- The browser check of the zoom past the change of painter failed once in four runs, on a busy laptop: one square in the corner
  of `22222` at zoom 2.27, 5.7 % for 5. A copy comes in there a frame later than it might: the walk, or the check's limit.
- Two unit tests fail by turns on a busy machine, by its clock: `test/famous-desktop-swipe.test.js`, and "how long no loop had
  waited" in `test/ahead.test.js` at a load over 130.
- **Past a zoom of 8** (the endless zoom of `43d294f6`, Fri 18 Dec 2026), found Sat 19 Dec while a pinch was measured: the
  same pinch to a zoom of 43, made twice frame by frame on one build, shows one of two different pictures there (four runs,
  two of each), so a check of the picture past a zoom of 8 will not repeat as it stands. Done when four runs show one.
  (A drag there had no shutter, and the meter took its step for thousands of px: since Fri 25 Dec 2026 both go by what is in
  the window, `deepStepPx` in `src/hyp-deep-zoom.js`.)
- Two unit files fail by the machine's load alone when the whole suite runs beside a browser run (a load of 10 to 19 on the
  mini, Sat 19 Dec 2026), and pass alone: `collector/test/dashboard.test.js` (a wait of 30 s runs out) and the idle-sleep test
  of `test/skip-log.test.js`. The first failed again that night with nothing beside the suite but its own workers (a load of 17),
  where it had passed in the evening's run.
- **A mouse in Safari on a Mac** (read in WebKit's source Tue 22 Dec 2026 while Tenet was made, not seen). WebKit counts three
  `wheelDeltaY` to the pixel for a mouse's wheel as for a trackpad (`WebEventFactory.mm`: 40 px to a tick; `WheelEvent.h`: 120 to a
  tick). So `wheelLooks` (`src/wheel-kind.js`) takes a slow notch, 4 px and 12, for a trackpad's, and the picture slides where it
  should zoom. Tenet reads the wheel by the same file. Done when a mouse has been tried in Safari itself and a notch zooms there.
- **After a Cut on 10 of 1,516 shapes by lot, with sliders at their ends, the Scrolls jump** (Wed 30 Dec 2026): the piece round their own point has more than 96 walls and is given up. That limit is the fluid's; the Scrolls need none.
- **From ten units deep in a cusp the small pane's own place has no digits left**: it is multiplied by the whole way between two tiles as the page stands anew (`renamed`, `src/page-pane.js`). It is laid anew after five units of way. Read on Wed 30 Dec 2026 and not tried; the page's own view goes by reckoning there since (`roundCusp`, `src/tile-locate.js`).
- **Two fingers that slide sideways over the bar are left to the browser**: on a Mac that may be Chrome's Back. Read in the code on Wed 30 Dec 2026 and not tried (`overscroll-behavior` is auto on the page but for a phone's compact one, `src/page.css`). Done when a slide there leaves the page where it is.
- **An arrow after a click on the 2D or the 3D tab goes to the other tab**, and not through the book as after every other click (Hub #670). A browser section asks for it so (`tools/check/ui/the-scissors-and-the-names.mjs`), so it was left.
- **The line under the field counts in digits** ("A sphere with 4 cone points", `src/page-words.js`) and the ⓘ card in words (`src/describe.js`). Done when both say it one way.
- **To measure: what the first event of a scroll waits for since Wed 30 Dec 2026.** The page hears every wheel on its window now and may refuse it, for a pinch over the bar or a card is the picture's (`pinchesBesidePicture`, `src/page-ui-input.js`), so the browser asks it before it scrolls a list or the book.
- **Before 19 January 2027, when Chrome 161 becomes the stable one, the whole browser suite is to be run in it on the mini.** The test build 161.0.8219.4 lies there in `~/work/orbiflow-a87-chrome161`. On his laptop it has run in it once (31 Dec 2026, the line below). Done when what fails in it alone is mended or has a line here.
- **In Chrome 161 on an NVIDIA card the rim of a disc can stay as a thin circle over a flat plane**, until the first zoom or drag: after 7 of 8 walks by the arrow through some 25 surfaces, from `632` to `433`, and a link back to `632`, in the Quotient; never in Chrome 158 on an Intel chip (Wed 30 Dec 2026, on the page of before too).
  By the log of its calls the canvas has been wiped (`resetBaseCtx`, `src/disc.js`, from the "rim" branch of the plane's overlay) and nothing was painted on it afterwards, and the old rim is still in it, so the browser seems to drop the wipe. That Chrome keeps the old picture of the Swirls as well, which stand double there, and does not with `--disable-accelerated-2d-canvas`.
  His Chrome is 159. (With the scissors on that Chrome handed out the old picture of such an emptied canvas as it was read, too: the names of the small Pattern stood on the shape. One px that is emptied once more is something drawn, and was the cure there, since Thu 31 Dec 2026: `asItIs`, `src/torus-print.js`, Hub #678. Whether it cures what is on the screen is not tried.)
  The rule, by a reader's try in plain canvases on Thu 31 Dec 2026: where a 2D canvas has been emptied whole and nothing was drawn on it since, that Chrome hands out what it showed last, from the second or third time on, to whoever reads it; a clear fill is no cure, one px that is emptied once more is.
  `src/page-shot.js` reads the same canvas, for a picture that he shares and for the one that goes over the first of a way back, and nobody has looked at who else reads one so. On the mini's M4 that Chrome passes the three sections of the ring that it fails on the NVIDIA card (sec:31f70508dc54, sec:1a59496e6941 and sec:66d5c1a73e90, 7 checks), so the doubled swirls are most likely that card's own. On his laptop's M5 the whole suite has run in it (Thu 31 Dec 2026, build `80fcb6b`: 546 sections, 5,253 checks), and nothing fails there that does not fail in Chrome 158 on that chip too. Chrome 161 is to be the stable one from about 19 Jan 2027 on. Done when that walk leaves no circle there, no swirl stands double, and every place that reads a 2D canvas has been tried in that Chrome.
- **Once the scissors have been on and off, the Chain on `o33` has another color on 4.2 to 4.5 % of the figure, and now and then the one on `333∗` on 2.4 %**, where 2 may be: in 19 of 25 runs of the browser's check (sec:8e0034d0517f, `tools/check/ui/the-scissors-put-away-leave-the-print-as-it-was.mjs`) on 30 and 31 Dec 2026,
  on the trees of before as well, on small Intel chips and on an NVIDIA card. In the other runs it is 0.1 % or nothing. On an M5 it was 3.9 % in 2 of 7 runs on 31 Dec, both in the whole suite, and .3 when it was asked again. The cause was not sought. Done when ten runs pass.

### 24. The page counts what his eye sees in a picture that flickers

Principle 10. Two cases to write its test from, both on a build before 13 Dec: his Scrolls of `oo` zoomed out past 1.32 (a wedge,
10 % of white in 18 squares, 0 pops; the note of Fri 11 Dec, 22:04), and the Pebbles of `632` at zoom 0.467 dragged a pixel a
frame (488 squares, 0 pops; the note of 10:14). And what it counts and nobody can see: `lod-switch` on the Pebbles at zoom 1 and
1.55 (0.023 over a line of 0.022), and the flat disc of a rosette that darkens as it turns edge-on in the Surface.

*Sun 13 Dec 2026:* the page no longer waits for the meter's looks at the Surface, the Ripples and the Clocks
(`src/canvas-probe.js`; the entry of that day in `REQUESTS.md`). What is left of it is the Surface on a phone, whose canvas has
smoothed edges: each look makes the card take the picture off it once more. On the Pixel 9, eight seconds of a turn of `oo`, by
Android's record: 11 late pictures with the looks and 7 without (ten rounds each); 10 when the picture is only drawn small and never
read; 9 with a look every half second in place of every fifth of one, and then 9 false pops where there were 6; 19 with the way that
is cheapest in WebKit. And those pops are false ones: nothing on a surface that turns changes at once.

**Done when** both cases count, the false ones do not, a turn of the Surface on the Pixel 9 loses no
more pictures with the meter's looks than without them.

### 25. The Kagome goes up to infinity on Riemann's sphere

The Weave, the mirrors' lines, the dashes and the marks go all the way since Tue 22 Dec 2026 (`REQUESTS.md`, Hub #522): each pixel asks for its point of the plane, `src/flat-law.js` and `src/flat-marks.js`. The Kagome, which only an address opens there, is still laid line by line on every group but 2222, and in motion on a canvas at 1.1 px to the CSS px. Since Mon 28 Dec 2026 the light that it has on the whole lies past the last of its lines (`underFar`, `src/euclid-far.js`), so at the zooms up to 8 there is no hole. Left: past 8 times the lines are listed about the picture's own middle, and with infinity in sight nothing lies where they end (`paintFar`, `src/euclid-draw.js`): on ∗632 two bands stood there on Thu 24 Dec in a picture where the Weave has nine. And no check reads its light, in rings round infinity, which is to be even on every wallpaper from 0.35 times on, as the check of the others asks.

### 26. The first turn after a switch is not warm on one globe

The check of his notes of Fri 11 Dec 2026, 11:24 and 11:25 (*"there was some jitteriness in the beginning"*;
`tools/check/pane/the-first-turn-is-warm-after-a-switch-of-surface-of-print.mjs`) failed in 12 of 21 runs on the mini on Sun 13 Dec, at
two places. Both are mended: what the Jets' zoom needs is not made while a hand moves the picture (`finishTwoDRender`,
`src/fluid-gl-render.js`), and Peirce's chart of `∗532` is no dearer in its first turn than the check allows. Of nine runs kept of 30 and 31 Dec
seven pass. The other two are of one busy machine of eight threads, and fail at one place, the globe of `∗532` in the Swirls and the
Scrolls: the fifth picture of the first turn takes 25 to 30 ms of the page's scripts there, and the dearest of the second turn 7 to 11.
Nobody has looked whether that is the page's or the machine's.

**Done when** that check passes twenty times running on the mini.

### 27. Draw under Play, on a phone and an iPad

At rest a heavy drawing is laid by the graphics card since Sun 27 Dec 2026 (`layAtRest`, `src/draw-view.js`): 13 lines, 4 wheels, 3 cannons and a pulse on `∗237` take 7 to 8 ms of script a picture in a laptop's window on an M4, where the canvas took 36. Under Play they take 12 ms, where it was 18 to 22, so more than a picture's time on a phone: the balls and the spokes, 40,000 to 70,000 of them, are carried to the screen point by point by the page's script. The Clocks' scrolls are carried there by the card, and that would be the way.

**Done when** that drawing plays within a picture's time in the disc and Klein's chart of `∗237` on a phone's plan, and a frame count from his iPad says the same. (The half-plane is off the list of views since Thu 17 Dec 2026; a link still opens it.)

### 29. Draw, small ones

- **The eraser takes whole things**, never a part of a line; and the Pencil's pressure is not read. Both are built in the other Draw of 13 Dec 2026, on the branch `claude/draw-print` (`762f23449`: `fills` and `halfWidth` in its `src/draw-view.js`, `pressOf` in its `src/draw-ui.js`), and are to be brought over from there.
- **Peirce's square and the charts that wind** are painted line by line, so a drawing of many lines costs there what it
  cost everywhere before the tiles.
- **The hand that holds a pencil.** The rule (a touch while a pencil is down, or within 350 ms of its lifting, makes no
  mark) lives in `src/draw-ui.js`, where principle 2 wants a gesture in the shared hand: the Jets' ink has none. Two
  gaps in it: after the pencil lifts, a resting hand that touches at a second place moves the picture as two fingers
  do, and a touch of that hand later than 350 ms draws. "Only the pencil draws once a pencil has been seen" would end
  both, and is his to choose (`REQUESTS.md`, Draw's entry, "His to decide").
- **The store grows.** The browser keeps a drawing for each surface he has drawn on (`orbiflow.draw.1.<surface>`) and
  never drops one; the store is the whole origin's. A save that fails says `not kept` since Mon 14 Dec 2026.
- **A fast ball**, one that flies 5 to 9 of the surface's own lengths in a period, is not always closed by Solve.
- **Draw prepares in every paced frame**, and keeps its graphics resources while another print is on.
- **Draw's chip does not say what the graphics card had waiting** (the Clocks' and the Ripples' cards do since Mon
  14 Dec 2026, `504503a`): a Draw episode's `gpuQueueMs` is empty.
- **A link has the last things of a long drawing**, as many as fit in some 1,500 letters, and nothing says that something is left out.
- **On the equal-area disc of a ball the balls of a drawing are laid round by the rim too**, where the surface has them as thin slivers along it: 0.1 to 0.5 % of the disc has ink beside its place (`dot`, `src/draw-ink.js`; Wed 30 Dec 2026, Hub #674). Done when a ball there is as the disc has it.
- **No check reads Draw's light round infinity on Riemann's sphere** ring by ring at the zooms 0.35 to 8, as one does for other prints
  (`tools/check/scrolls/the-ball-is-dark-at-no-zoom-turn-or-surface-in-no-print.mjs`), nor whether a copy comes or goes there while the sphere is
  turned. The cell that lies there has a test, and its light in the picture has none. (At 30,000 times one holds a drawing on `442` to the pixel, through a drag
  and a pinch: `tools/check/pane/riemanns-sphere-ten-thousand-times-in-and-more.mjs`.)

### 30. More drawings of a surface

His words, Sun 13 Dec 2026, 08:44: "the design request on the upper left is to have, additional surface views and then
keep filling them out." And Mon 28 Dec: "add more choices of surfaces ... find other interesting choices for the surfaces in
the catalog". Since that day every surface of the catalogue has at least one (`REQUESTS.md`, "More choices of
surfaces"). To go on:

- **The print on a drawing.** A torus that is a coffee mug, or Klein's surface as Ferguson carved it, stands in the figure's
  plain ink: only the page's own shapes wear the print. A drawing would need its map to the plane, that is, which place of
  the pattern each of its points shows. For the charts of a round torus that is written down already (`torus-print.js`).
- **Marks on a drawing** for what lies on the surface: a cone point, a corner on a rim. The paper cone of `4∗2` has both and
  shows neither.
- **The famous plaster itself.** Clebsch's cubic as the institutes had it has another plane at infinity than the one drawn: it
  is a surface with three handles and one end (`oooi`), with all 27 lines in sight.
- **Their physics.** The Gömböc could come back to its feet, and the kaleidocycle turn.

To add one: its shape in the file of its family (`src/surface-shapes-*.js`), a line and a name in `src/surface-views.js`, its
story in `cards/models-*.json`. Then `npm run build`, and after it the page of all of them: its picture (`node tools/surface-pictures.mjs`) and
its tile (`node tools/build-surfaces-page.mjs`). `test/_surface-models.js` counts its handles, cross-caps and rims on its mesh, and refuses it
under a surface it is not; `src/surface-level.js` makes it from an equation, `surface-solid.js` from flat faces.

**Done when** a drawing wears the print and has the features that lie on the surface marked.

### 31. The crosscaps of Zip it up

His words, Mon 14 Dec 2026, 10:15: "try to reuse unfoldings between unfolding and the zip proof as much as possible."
Every crosscap is made by a fold: × by the unfolding's own (`src/zip-unfold.js`; `REQUESTS.md`, "× is zipped by the unfolding's
own motion"), and since Tue 29 Dec 2026 that of every other surface, `n×` included, on the ball round its own hole
(`src/vendor/zipper/geo/crosscap.js`; his note of that day, 11:35, n-1229-113513). For the handles there is nothing to take over: since
Thu 24 Dec 2026 Unfold opens every surface in one way (`src/open-shape.js`), and no motion of it makes a handle. What the crosscaps left:

- **A crowded ball after a crosscap.** `standAfter` (`src/vendor/zipper/zipper/lie.js`) tries 24 ways for the crosscap to go
  aside and 24 turns of the picture. With four things or fewer on the ball nothing is hidden that was seen before 29 Dec 2026.
  With more of them something can be: a hole behind the ball from five on (`f∗∗∗×`), a cone point behind the new crosscap from
  six (`7f∗∗∗×`), another crosscap from ten. Over 2,560 typed surfaces the last picture has 114 hidden cone points (30 before),
  1,078 holes out of sight (975) and 63 hidden crosscaps (1). The ball is more than 3 in a hundred smaller on 203 of 1,620 and
  larger on 182 (`2ff∗222××` .73 of what it was), for cone points and corners that point down take room. Done when none of
  these is worse than before.
- **Twelve crosscaps take 1.6 ms of script a picture, .6 before**: a finished one has 1,440 points of sheet, where it had 560,
  and all of them turn with the ball.

**Done when** each is mended, or tried and found right. The surfaces where Zip it up ends on a ball and Unfold on another figure
wait on his word, below.

### 32. The red line: a clean end at a pinch

His words, Mon 14 Dec 2026, 10:14: "mark it with a red line so I can see a red line indicating where the
self-intersection is happening." Built for every unfolding whose sheet passes through itself (`REQUESTS.md`, "A red
line where an unfolding sheet passes through itself"): `src/self-cross.js` finds the line on the sheet,
`src/open-crossing.js` follows it in Unfold, and `src/zip-unfold.js` has it in ×'s film in Zip it up. Left:

- **The end of a found line at a pinch point** stands up to 2.5% of the ball's radius aside (half a facet). Two cures
  were tried and taken out (`src/self-cross.js`, at `even`). A finer sheet near the pinch would cure it at its root.
- **A found line comes in two triangles long** in ×'s film in Zip it up, because a shorter crossing cannot be told from the
  specks a pinch point makes. It could grow from a point if the place where it will begin were known beforehand (×: the top
  of the oval). In Unfold it comes in by its thickness since Thu 24 Dec 2026 (`much`, `src/open-crossing.js`).
- **The line has a formula where the fold is ×'s** (`crossingOf`, `src/vendor/zipper/geo/crosscap.js`): the two halves are mirror
  images, so they meet at cos a = −far / (2 · round). ×'s film and the unfoldings of ×, 2× and 3× still find theirs by a
  search, and its ends stray. Done when they have it from the formula.

**Done when** a found line begins at a point and ends on the rim, in that film too.

### 33. The holes in the picture's quality that the sweeps of Sat 19 Dec 2026 left

His typed ask that day: "Look for holes in rendering quality and find ways to improve them". What was mended is in
`REQUESTS.md` (the entry of that day): a desk's resting discs, the friezes, the plain sphere, and the style of the
marks over the Clocks. Three sweeps found the rest, in Chromium on the mini at his laptop's size (1705x1082 at 2):
the Jets of the catalogue's 155 surfaces at rest in every chart, read by the page's own meter (469 views); every
2D print's light at rest against under a hand, every device pixel counted as light (110 views of `∗642`, `2222`,
`532`); and the Jets at rest with the finer window as the page chooses and with it off. Worst first, each with its
measure and a way to mend it:

- **Klein rests soft on 40 of 88 surfaces**, 1.7 to 4.4 px to a texel (77 before Sun 27 Dec 2026). A window opens there from 1.65 px on, with twelve walls too, and has the texels that the
  chart asks for at a zoom of 1.
- **On an iPad and on a phone the band rests soft on many surfaces**: 35 of the 81 hyperbolic ones at the iPad's size, 1.7 to 4.0 px of the screen to a texel, and 67 at the Pixel 10's, up to 3.5, where Poincaré's disc is soft on 10 and on 38 (by the page's own rule, asked in Node
  on Thu 31 Dec 2026). At the laptop's size all 81 are sharp since Sun 27 Dec (`WIN_BAND`, `src/fluid-hyp-window.js`).
- **The stereographic view of a round surface rests blurry at its sides** (27 of 27: 3.0 px at the sides, 1.07 in
  the middle; on the laptop 2.3 and .66 since Wed 30 Dec 2026, when it began to open 1.5 times as large, and on a phone the page calls it sharp). Its finer window was open at 1 to no gain and took light and detail from the middle; since Fri 25 Dec
  2026 it opens by the middle, as Peirce's does (`sphereChildEnter`, `src/plan-fluid-render.js`).
- **Peirce's four branch points** are smears 110 to 170 px wide (5.5 px at the meter's samples, which stand on
  them, so every Peirce view is graded blurry by 4 of its 25 samples; elsewhere 0.6 to 1.3. Since Wed 30 Dec 2026, when the square began to open 1.2 times as large, 3.5 px, and the smears are a fifth wider). One of Apple's largest cards has the large cube of ink there too since Fri 1 Jan 2027, 2.3 px (Hub #697).
  Every other card keeps the small one, for an M4 takes a third longer with the large one at rest. A way: a small window at each point. The meter
  should count area and not samples that stand on a point.
- **On a phone the Jets of `∗532` open thin and dim on the stereographic map and on Peirce's square**, 11 % of white, and turn full where the window of finer ink comes, 1.35 to 1.5 times in, 19 to 20 % (`sphereChildEnter`, `src/plan-fluid-render.js`, says what that window asks for at the opening: twice the pixels at rest). It has 120 copies there.
  Counted Wed 30 Dec 2026; it was so before the maps opened larger.
- **And the lines of the Quotient flare there into a dark star** (`2∗2` on Peirce's squares, seen Wed 30 Dec 2026, and on the page of before too; on `∗532` and `432` the lines that pass near are two to four times as wide, and toward the ends of Mercator's strip they widen in the same way). A ball's print is painted
  once, on the faces of a cube with lines of one width on the ball (`src/sphere-cube-faces.js`), and the map magnifies the ball there without limit (`peirceConformalScale`, `src/sphere-chart.js`): the star is some 40 px across at two pixels to one. Orbiflow Mini measures each edge across itself since that day (`across`,
  `mini/prints/quotient.js`), at his note of 14:41, *"they funnel out towards the edges"*. Done when a line there is as wide as anywhere.
- **Under a fast hand what comes in at the pane's edge is smeared wrong** in the Swirls, the Scrolls and Draw, whose shutter reads a picture that ends with the pane (seen on Mercator's strip, Wed 30 Dec 2026, held to the true exposure by blocks of 24 px): with a swipe of 40 px a picture the last px of the row stands for all that lay beside it,
  `432` in the Scrolls 36 blocks off, the worst by 182 of 255; turned by two fingers at 9 degrees a picture there are teeth, 43 blocks, 135. Laid with as much room round the pane as one step goes, it would have what comes in. Done when no block at the edge is off by more than 14.
- **The openings of the ball's maps ask for two or three programs more than on Mon 28 Dec 2026** (87 of 99 views on a desktop, a tablet and a phone, counted Wed 30 Dec), and that of `∗532` in the Jets on Peirce's square under the scissors has 629 MB allotted on a desktop, where it had 165,
  514 for 117 on a tablet and 136 for 32 on a phone. It was so before the maps opened larger. Since Thu 31 Dec their budgets have it (`454c26bf2`), so no gate tells of it any more.
- **On the iPad a zoom past three times is still soft**, 2 to 3 px to a texel: its window has 768 to 1,024 texels. Up to three times the piece's own ink is the better picture there, and is drawn since Sun 27 Dec 2026.
- **A larger window over a near ball** (Hub #683): with 2,560 texels a side on a card that is none of the largest `∗532` in Peirce's square at 4.6 times loses the steps of its edges, and more look no finer. Beside it, on the same rented card, `∗442` at three times takes 5.7 ms and `∗642` at 3.6 takes 6.9. It is two numbers in `sphereZoomChild` (`src/plan-fluid.js`) and the tests that name them.
- **Under a quick pinch a near ball reads its ink twice as often as its picture needs** (Hub #683). With as many moments as each place goes pixels it is 55 parts in a hundred of the readings, and as near to the truth: two loops of `src/fluid-sphere-display-shaders.js` and one uniform. Tried in plain Node; no card was timed.
- **Without a window the page tells a ball's texel at half of its size** in the middle of a face of its cube, at .87 in its corners and at .61 in the mean, on every map and at home (Hub #683). By the true size every ball at home would be called soft on his laptop and his iPad. So a ball's word may go from "soft" to "blurry" as its window comes, although that is the finer: Mercator's strip on the laptop at 3 times.
- **Where a ball's window has just come, between 2 and 2.5 times on his laptop, the sides are up to a third coarser than before** (Hub #683), for the window has all of the pane now: the stereographic map and the hemisphere 3.0 to 3.7 px to a texel at the sides with a middle that is as much finer, a globe beside the controls 3.3 to 4.5 left of their card for a strip at the right side that goes from 19 to 3.4. A window that is whole over three quarters of the pane, and has more as the zoom goes on and the ball's own ink grows coarse beside it, would be a fifth finer there in the mean, with a fade within the picture again. Counted, not tried; and in Chrome less is seen of it than the count says.
- **On an iPad and a phone there are rests of a zoom that are coarser than a link's still** (Hub #682). A window that a zoom has opened holds the piece's ink on the grid that it had before the zoom, for as long as it stands (`dyeResUnderChild`, `src/plan-fluid.js`), and where a link opens none, for the piece's own ink is as fine on the grid that it has there, a zoom leaves the coarser of the two: the ring of `∗∞∞` and `22∞` on the iPad between 1.8 and 3.2 times has 1.65 px to a texel (at 2.4) for 1.21, a band brought back out to 1.4 times 1.4 times a link's, and at the iPad's third quality 35 of 251 rests are over an eighth coarser, `∗642`'s disc at 2.8 times with 2.59 px for 1.25. Let go at once, the window would show the coarse ink for a second. The way: at a rest where a window that opens now would not (`wouldOpen` with `ctx.wholeDyeRes`, as `src/fluid-display-flat-child.js` asks it for one that is still to be made) the piece's ink goes to its finer grid first, under the window, as the half-plane's does; the gates go by the old fineness until new ink has come in; then the window goes. Done when a rest there is within an eighth.
- **A window over a hyperbolic disc covers the piece's own ink also where that is the finer, toward the rim** (`applyHypChild`, `src/fluid-shaders-parts-h.js`): `∗642` brought back out to 2.1 times on the Pixel 10 has 2.67 px to a texel in the mean over the pane, where the finer of the two would have 1.73, and `3333` as a link opens it at 2.1 on the iPad 2.54 for 1.87. A ball is drawn from the finer of its two inks since Hub #683; the disc could take the same way.
- **As a link opens them, four views leave the ends of the pane to the coarse ink under the window**: Riemann's sphere, the two other views of a flat surface on a ball or in a disc, and a hyperbolic disc that stands beside the open controls. Some 9 % of the pane on the sphere, five times as coarse as the middle, 8 % on Klein's disc, 5 on the log-radial one, three times (`placeRiemannWindow`, `measureReach`, which ask for places to nine tenths of the pane). Waits on his word (`DESIGN_PRINCIPLES.md`, "The ends of the pane, or its middle?").
- **A rest of `ooo` or `333333`, of eighteen walls, is up to 1.4 times as coarse as a link** in a few views of Klein's disc and the radial ones, since the window's grid keeps the shape that the zoom left it (Hub #682).
- **Under Play or a slide a window as fine as a link's is laid anew oftener than the wider one that a zoom left before** (`maxWinTravel`, `src/fluid-hyp-zoom-sync.js`: a way of 0.016 of its own size): 56 times in 400 pictures of Play over `∗642` in Klein's disc on the laptop for 40, `22f` in the band on the Pixel 10 65 for 39, as under a link. Each is a pass over the window's ink. Nothing shows in the films; on a late card it is so much more to ask.
- **A stopped print on a flat surface opens no finer window when it is zoomed**, so its edges show stairs at four to six times.
- **A zoom on Peirce's map takes some 50 ms a picture** on the mini's M4 at the laptop's size, in the Jets of `432`.
- **To read: the light of a moving picture where its check does not look**
  (`tools/check/pane/a-moving-picture-has-the-light-and-the-lines-of-the-one-at-rest.mjs`). On a ball's maps the Commas, the Drops and the
  Pinwheels lost 9 to 28 parts in a hundred on Sat 19 Dec 2026, and the Ripples, the Rings, the Weave and the Kagome 3 to 5 on Lambert's disc, before the
  marks there kept their ink in motion (`094856622`, `da27b6925`). And on the plane, and past 16 times, the Swirls and the Scrolls have a canvas at rest and
  a mesh in motion (`src/clocks-view.js`), as on `∗642`'s disc until Tue 22 Dec, where they were 6 and 4 parts in a hundred brighter as they moved. Done
  when that check has them.
- **A link's Kagome on `∗642` loses light in motion**: 5 parts in a hundred on the disc, 8 on the band and 4 in Klein's (Sat 19 Dec 2026). The surface has
  none, so what stands there is its marks alone (item 72), and a moving picture of them is painted on a canvas at 1.1 px to the CSS px, for a screen of 2
  (`PAT_PX_PER_CSS_MIN`, `src/disc.js`; so still, played in Node on Thu 31 Dec). Where a surface has a Kagome the card moves it, and `3333`'s loses 1.2 on
  the disc.
- **The band's last mirrors.** (The band had two painters, chain-gl at rest and domain-gl in motion, where the marks are
  shown: ∗642's Rings lost 10 of L* across the strip in the frame in which a slide began, its Ripples gained as much. Since
  Tue 22 Dec 2026 the folding one draws both: `REQUESTS.md`, n-1222-125955.) What is left: over its moving picture the marks
  come from a shorter walk of their own (`src/pattern.js`, `marksOnly`) and the last mirrors at the two edges from the
  painter itself, so the last twentieth of the strip loses 2 to 3 of L* as a slide begins. The half-plane, off the list of
  views since Thu 17 Dec, still has the two painters: ∗642's Rings +5 of L* over the whole picture, its Ripples +8.
- **The Jets' marks at the rim of Poincaré's disc**: with the marks shown the last twentieth of ∗642's radius loses 3.5 of
  L* in the frame in which the exposure ends (the 2D canvas draws them at rest, chain-gl in motion). Seen Tue 22 Dec 2026.
- **The Clocks' mesh is smoothed with two samples to a pixel above 5 million pixels** (his laptop's window), four
  below (`src/clocks-mesh-gl.js`): its outlines are beaded while they move. It is left on the plane, on a ball and past 16 times on a
  hyperbolic surface; up to there each pixel of one is worked out by itself since Tue 22 Dec 2026 (`canFold`, `src/clocks-fold-gl.js`). Four
  samples were not timed on his laptop.
- **The meter.** A zoom of the Jets into the dark water between two streams is told for a picture that vanished (`content-vanished`), for a look of one dark
  tone is a blank pane to it, however far in (`isBlank`, `src/fidelity.js`; tried on the meter alone, in Node, on Thu 31 Dec 2026). Such looks were a part of
  the 84 records of that kind in the week before Sat 19 Dec; the figure that is small in its pane, which was half of them, is mended. And the
  analytic audit (`tools/perceptual-audit.mjs --analytic`) goes by thresholds and screens that are not the page's.
- Not swept: the wheel's cadence (910 `wheel-jerk-pop` in the week), `chroma-pop` (4,568, the most of any kind),
  `center-pixelated` (2,024), the zoom's pops; any zoom but 1 at rest.
- **The Jets' light goes by their grid on a hyperbolic surface.** On a Pixel 10, with 256 cells a side, it is 12 parts in a hundred less at rest and under Play than with twice as many (56 surfaces, `245` 19 and `237` 15; 15 and 17 until Hub #687), and at the laptop's size `433` has 12 less, `23i` 10, `3333` 8, `oo` 5 and `∗642` 4. The laptop's flat surfaces and every ball are within one, a phone's flat ones 4 less. The dark wells cover more on a coarse grid (`3333` on the phone: 49 of 255 inked for 46) and the light streams carry less (22 for 26). Looked at on Fri 1 Jan 2027: nobody has asked why. Done when a view has its light to 3 parts in a hundred on every grid that the page gives it.
- **A phone's turning ball is laid into a sheet of 512 cells a side** (`SHUTTER_MAP_SIDE_ROW`, `src/plan-fluid-sphere.js`; 1,024 elsewhere), 3.7 px of the Pixel 10's screen to a cell on Peirce's square and on the stereographic map. So as a hand sets in, a picture of `532` there loses 2.0 % of white against the mean of its still ones, 1.2 until Hub #687 had sharpened the ink. With 768 a side it is 1.6, and the picture of a turning ball takes an M4 a tenth to a fifth longer. Done when that is timed on the Pixel 10, and the sheet has 768 or keeps its 512 with the reason.

**Done when** each line above is mended or has its reason to stay, and the three sweeps run as tools under `tools/`
at his three screens.

### 34. One hold for the keys that open on a hold

Play's key, Reload's key and the views' key each answer a hold, the right button and a touch screen's own long press.
The views' key does it through `holdOpens` (`src/page-pops.js`, written for the view's card on Sat 19 Dec 2026, which went on Mon 28 Dec; the prints, the views and the book have it now);
Play's and Reload's keep the older code of their own beside it (`installPathPop`, `installCentrePop`), three times the
same hand. A refactor: no change of what any key does, proved by their browser sections
(`ui/reload-list-at-its-key.mjs`, `ui/the-views-key-held-shows-every-view.mjs`, Play's card's) and the unit tests of the
hold in `test/key-held.test.js`.

### 35. The radial views: the prints that have none, and what the first build left

The four radial views of a hyperbolic surface (the equidistant, the log-radial, the equal-area and the soft disc:
`src/radial-chart.js`, `REQUESTS.md`, the entry of Sat 19 Dec 2026, "Radial views") draw the Jets, the strands
painter's prints (Voronoi, Pebbles, the Quotient's tiles, Rings, the still Ripples, Commas, Drops, Pinwheels) and the
marks. Which prints, and by which painter, is the table of `src/plan-views.js`.

- *Resolved Sun 27 Dec 2026* (`REQUESTS.md`, n-1220-112435 and n-1222-115648): every print has them, the Clocks, the Scrolls, the Weave, the Kagome, the
  Ripples and Draw too. **Left of it:** a moving picture of the Clocks and of Draw costs a third more in the soft disc than in Poincaré's, and
  nothing is refused any more by `radialRefused` and "Not with this print", which could go.
- (The marks under the strands painter's prints, and through the shutter: since Tue 22 Dec 2026 the lines, a funnel's tint
  and a cusp's disc are drawn by chain-gl in a radial view too, at rest and in motion. `REQUESTS.md`, n-1222-125955.)
- **What stands beside a cusp.** A tile with a cusp is measured by an outline cut off inside the horoball (`src/pants.js`,
  `CUSP_TRIM`), so in a window past the cut a walk found no tile, and none of the mirrors that run up the cusp, which are
  listed by their tiles. Since Fri 25 Dec 2026 every chart has both at every zoom, from the tiler's list as from the kept stars
  (`src/page-scene-reach.js`, `pastCut`; `src/tile-walk.js`, `cuspArms`), and since Mon 28 Dec 2026 one disc fills the cusp in every
  print (`src/chain-gl-cusps.js`) and the mirrors of a corner run to where they are a px apart, in the equidistant, the equal-area and
  the log view too. Left: in the soft disc their list ends before that, and in Poincaré's disc in a window as wide as a large screen's
  (at 2560 by 1300 and 2.6 times, with the picture's middle three deep in the corner of `22∗∞`, 28 of 185 are missing that stand 3 px and
  more from the next, and none at two and a half times; with the corner itself in the middle it is half of them from 6 times on).
  To build: the fan of a corner made whole from one of its lines, for they are `n + (j/2) X`, each as far as the next is a px off. It would mend the last mirrors that come in at once at 16 times too (item 58),
  and the half discs without mirrors round a corner of `∗∞∞∞` and `22∗∞` from 6 to 34 times, which change from picture to picture (13 to 62 % of the places there bare).
- **Into the sweeps** (principle 1): the four are not in `CHARTS`, so the canaries, the Play, pop and ghost gates,
  golden frames and the night's lab do not open them. A list of every hyperbolic view with the prints each draws
  (the table of `src/plan-views.js`) would let the gates take them; the lab's device code needs his approval to change.
- **The ink far out**: a pixel there spans many times more of the plane across the radius than along it, and the ink
  is read at one level of detail between the two. An anisotropic read (EXT_texture_filter_anisotropic with the
  gradients the chart knows) would keep it sharp along the radius.
- **The ring at the rim** of the soft disc, 5 to 14 parts in a hundred of the radius, and of the largest surfaces
  (`oooooo`, `ooooooo`) in the other three, 3 to 9: the copies are let go where a tile is under 4 px wide, at rest and in
  motion alike (`src/page-scene-reach.js`, `radialReach`). A haze of the print's mean colour there, as Poincaré's disc
  has at its rim, laid after the exposure, would be the true picture. (The ring that 47 of the 88 listed surfaces had for
  no reason but the fade before the walk's end went on Tue 22 Dec 2026.)
- **A reach that an address alone asks for** (`reach=`; the slider went on Mon 28 Dec 2026, `5041df12c`). The scene is walked to 9.6 at the most (`RADIAL_MOST`,
  `src/page-scene-reach.js`) and by the tile's width, and the log-radial disc goes to 12: there the lines of a surface with large tiles end before the rim.
  By itself no surface of the catalogue opens past 8.2. And at the end of the equal-area disc's the Weave shows nothing on small tiles (`∗2223`, `238`) at a
  phone's size.
- **The ink of the four** goes by the same rule as the disc's since Sun 27 Dec 2026, and it is not everywhere sharp at rest: at his laptop's window
  13, 28, 40 and 18 of the 81 hyperbolic surfaces are not, in the log-radial, the equidistant, the equal-area and the soft disc, where in Poincaré's
  it is 9 (counted in Node on Thu 31 Dec 2026). `ff` and `22f` are the softest, 34 px to a texel in the equal-area disc.
- **The band's and the half-plane's hand** hold a point under the finger; a radial view's hand holds the middle. A
  point held near the middle could follow the finger exactly where the view is nearly even.

Done when a print's radial view passes the ink-or-shape check of `tools/check/ui/the-radial-views.mjs` for that
print, and the table of `src/plan-views.js` has its line.

### 36. A zoomed stream's ink: what the ribbon left

In a zoom's window a jet's ink is a ribbon with a side (`STREAM_INK`, `src/fluid-zoom-core.js`; `REQUESTS.md`, the
entry of Sat 19 Dec 2026, "A zoomed stream of the Jets is a ribbon with a sharp, even side"). What that change did
not reach, from its own measurements:

- **His devices.** Every number is Chromium on the mini at his screens' sizes. The laptop itself, the iPads, the
  phones and Safari were not tried. A window's ink reads the flow up to three times to a sample, each by four reads of
  a texture, where the soft spots read none: what that costs on an iPad's or a phone's chip is not known.
- **A card that is late.** Since Sun 27 Dec 2026 a window takes a long frame as the sixtieths of a second that it is made of, and no slow screen
  has a ribbed line, at 45, 30 and 20 pictures a second nor in uneven frames (`windowParts` in `src/fluid-gl-child-step.js`). A card that is late has
  long frames too, and takes them at once, as before, for it must not be asked for more (`createLongFrames` in `src/fluid-gl-pace.js`): there the teeth stay.
- **The plane at 30 pictures a second.** ∗632 in two colours shows a faint comb at a lobe's inner edge there (no
  ribbed line of the picture), and none at sixty.
- **The sphere's window keeps the soft spot.** Its samples are 3.2 to 4.1 device pixels on the laptop and the iPad
  and 2 on a phone at the deepest zoom it has (8×). A ribbon there made the sides steeper by 0 to 7 levels a pixel
  and failed two checks at the scale of the whole sphere. A zoomed sphere wants a finer window first.
- **A nozzle too fine for a ribbon keeps the soft spot** (`STREAM_INK.fine`): three samples of radius or less at the
  window's coarsest place. A view whose nozzles are that fine in the window shows its steps as it did.
- **Where no window is open a nozzle keeps the soft spot.** Since a window opens only where its ink is the finer (Sun 27 Dec 2026), that is seen on the iPad up to three times in, and round the middle of `oo` in the log-radial disc.
- **The meter's new kind is not known downstream.** An episode says `sampled-scene-ribs`; the collector's reader and
  labels and the daily tracker's alert table do not name it. The tracker's reader of a typed report's link knows no
  `chart=band`, `tune` or `dir` either, so his note of 19 Dec is taken with its episode and without its view. The
  tracker's two are device code: a change there runs on no device until he approves it.
- **The meter sees a stream that runs along a row, a column or a diagonal.** Ribs show to a line that runs with the
  stream, and the sampler has those four directions. A stream between them shows its ribs to none.
- **A well and a stroke of the pencil keep the soft spot** in a window. Whether a stroke drawn while zoomed shows its
  steps was not looked at.
- **A nozzle that stands outside the window** has its pace asked at the window's edge (the place is held to the
  window's square).
- **Past 16×** every chart has a window since Sat 26 Dec 2026 (`deepWindow`, `src/fluid-child-plan.js`), and it keeps the
  part of the plane that it had at 16, up to half a unit to either side. A stream whose nozzle stands farther off than that
  is drawn from the piece's ink and is soft, as below 16. A window that reaches to the next nozzle, or a second one inside
  the first, would have it sharp. On an iPad, whose window has 768 texels to a side, a stream beside its nozzle is up to a
  third less steep from 100 times on than in a window that shrinks with the picture. There, and where the quality is low, what
  flows in over the window's border is still the border's last texel (`uInkIn`, `src/fluid-hyp-zoom-gl.js`), and a sharp front
  comes in with faint steps, as below 16: the piece's ink is brought into the window's frame at every other step, and one more
  pass a step would mend it. What that costs an iPad is not known.
- **The top line counts the window's texels and not the sides of the streams.** On a screen of two pixels to a px it says
  soft from some 25 to 30 times on and blurry from some 40 to 70. The sides of the streams are steeper there than they were
  in a window that shrank with the picture, which it called sharp at every depth. Its limits (`SHARP_MAX`, `SOFT_MAX`,
  `src/fidelity.js`) would have to go by the ink.
- **Past 16×, by hand.** A slide out over 0.64 of the way to the rim, or in over 0.45 (0.91 and 0.75 in Klein's disc), lets
  the window begin anew, for its grid turns there to lie along the rim; and so does a zoom with the rim in the picture now and
  then, as below 16, for the box about the plane gets another shape (33 times in 35,000 pictures of walks by lot). A zoom and
  Play at once have only the zoom smeared, and two fingers that slide and pinch only the pinch. On the band and in the half-plane the one picture in which a zoom
  comes out at 15.5 is drawn sharp. With the disc's rim in the picture the shutter's passes are told by the disc's own
  radius, and single precision runs out: a moment of a slide of 40 px is read up to 0.4 px aside at 300 times, 4 at 1,000 and
  60 at 3,000. Told about the picture's middle, as the window is (`deepNear`), it would be exact.
- **Klein's disc leaps where the camera far inside takes over**, in every print: that camera draws the plane round, and
  away from its middle Klein's picture is squeezed along the radius. In the corners of the picture it is 14 px at a fifth
  of the way out (62 times), 90 at half of it (100 times) and 228 at 0.7 (165 times).
- **A ragged side that is no row of spots**: a line of the picture with one train of ridges and no neighbours with
  one is not counted as ribbed. His view on the iPad's size has 8 such lines, under Play 7, the laptop 2.

Done when he has looked at his view on the laptop and an iPad and said the sides are right, a card that is late draws
a ribbon without teeth, and the tracker and the collector name the new kind.

### 37. The Jets under a time reversal: what is left

Since Fri 25 Dec 2026 one flow goes through all copies where "Time + Color" turns time round, in which the jets of one half blow and those of
the other catch (`src/fluid-turn-gl.js`, `src/tc-turn.js`; `REQUESTS.md`, the entry of that day; before it, those of Sat 19 Dec, 22:57, Sun 20
Dec, 12:02, and Tue 22 Dec, 20:23). What the builds did not reach, from their own looks and measurements:

- (A strip and a rosette are held to their offsets and colors since Sun 27 Dec 2026, beside a reversal and without one: `REQUESTS.md`, the entry of that day on `∞∞`.) **Left of it:** `∗22∞` with half a period on every
  mirror keeps its law least of all strips, 26 of 255 over four periods.
- **On an iPad a strip and a wallpaper that "Time + Color" makes long have 1,024 texels a side**, 1.7 px to one in three times and 2.3 in four (`dyeRes`, `src/plan-fluid.js`; a laptop's have ink by their length since Thu 31 Dec 2026, Hub #684). Ink by its length takes a small Intel chip 20.9 ms a picture for 16.8 in three times, and 26.7 for 16.3 in four.
- **A zoom goes nearer than the film is fine.** Since Mon 28 Dec 2026 both inks on show are the film's, walked on to now in every frame, and in the plane no window of finer ink opens until a texel of the film is 2.5 px wide (`FILM_SOFT_PX`, `src/fluid-display-flat.js`; how many it has: `src/plan-film.js`).
  From there on the window draws the same two inks with shorter edges (`STEEPEN_GLSL`), and no thread is finer than a texel of the film: 1360 by 2048 of them for his strip on his laptop, 1072 by 1616 on another strong desk, 512 by 784 on an iPad.
- **A zoom in leaves the film soft for a period, and on a stopped print for as long as it stands, but on Apple's largest cards.** There the film has all that it may ever show from its first picture on. Elsewhere it goes by the view, and its first finer pictures are made of
  the coarser ones: 442 stopped at 1 and shown at 2 has edges 8.6 px wide where it has 6.2 if it was near from the beginning. Tried by a reader, not built: a film half as fine again as what is shown, read once (the 1.05 in `sides()`, `src/fluid-walk-shaders.js`, raised to 2.3). It
  makes edges shorter and a frame cheaper, and the ink less even on flat pieces: .161 for .148 on 442, .099 for .091 on his strip, while 432 gains, .113 for .123.
- **A strong desk that is none of Apple's largest shows 442 at zoom 1 on 800 texels a side**, .7 million: edges of 4.4 px, 3.4 with 1280 a side. 1.05 million cost an M4 1.3 times the time of the build before, for 1.2, and no quality level brings an Apple card down (`pastClass`, `src/plan-late.js`).
- **A frame of 10 to 12 uneven pictures a second** has steps longer than a twelfth of a second, over which two pictures of the film may stand farther apart than a walk goes: the film begins again from the fluid's own ink, softer, at nearly every picture (`REACH`, `src/fluid-turn-gl.js`). Not tried: a walk that
  stops short by what is missing.
- **A ball that has no symmetry left has the coarsest film** (∗, ×, 22, or an assignment that uses them all up): its page is the whole ball, and has 1040 by 1040 texels at the most on his laptop, 640 by 640 on an iPad. And outside a window a ball shows no more than its cube holds, 768 texels to a right angle, 2 px each on his
  globe. Not built: the shown ball read from the film's two layers and not through a cube, in every map of it and its moving pictures.
- **Up a cusp**, past where the zoom's window stands aside for the cusp's own picture, the ink there is the fluid's own alone, softer than the film's beside it, and what is going to be caught up there is not shown.
  And the solve of such a piece is slow under a window: it brings its ink by steps of the fluid and by no walk (`canWalkTurn`, `src/fluid-gl-film.js`), and each of those works the window's as well. Not tried: the window waiting through the
  steps of a frame that are not drawn, and carried once for the frame.
- **The window's picture of the two inks covers the whole window**, one pass in each frame, at the ink's own size, and on his laptop's balls at 2560 texels a side. The screen shows a part of it. Not tried: the pass held to that part and a margin for the motion's shutter.
  On a card that is none of the largest a ball's window has 1280 texels over the whole screen, and at 4.6 times an edge there has steps of some three pixels.
- **A jet that catches does not take the other ink away.** What the jets that blow have laid flows through such a nozzle and out behind it, where in Orbiflow
  Mini it is swallowed, the more so the larger the nozzles are: for the most part at the .8 that both apps open with (`stays`, `mini/prints/jets/stream.js`).
  Tried in the film's walk for both inks on Mon 28 Dec 2026, and left out: a third of the light went on `432`, two thirds on `∗5•` and three quarters on `∗4•`.
- **The ink of ∗532 has some spray still**, single grains where threads are pressed together: 89 and 96 in its worst tile for 50 in the build before (the sweep of Mon 28 Dec 2026 over all 368 reversals; no other view has more than it had). The ragged side of the pale curl on his `432` of Sun 27 Dec 2026 is gone since a place shows the mean of
  all that it stands for (`between`, `src/fluid-walk-shaders.js`).
- **A rosette and a strip are still settling when their solve ends.** On 6• and ∗5• at the laptop's size the picture is 13 and 14 of 255 from the one a period
  before at first, 4 to 5 after three periods and 0.5 after ten; on 432, ∗ and × 0.3 to 1.5, and then 0.1. It is the ink of before the solve, which fades with a half-life of some three seconds (measured on ∗∞∞ and ∗• on
  Sun 27 Dec 2026: 7 to 10 of 255 at first, half of that every three seconds). So for the first round, six seconds, the two sides of a mirror are up to twice as far apart. Not tried: more of the solve's last part, or an ink that
  is set ahead by what two rounds of it say.
- **On his devices nothing reads the equation, the beat or the line.** The checks of Sun 27 Dec 2026 (`tools/check/fluid/one-mirror-that-turns-time-round.mjs`) read them off the picture, in Chrome on the mini. The page's own meter reads sixteen
  numbers of a picture and keeps none, so it can tell of none of the three (principle 10). It would need a small picture eight times in a period, and the places where the generator carries it.
- **Sparks keep no law.** The jets that blow throw them where chance sends them, and the jets that catch take none in. They could be kept for a period and played back on the other side.
- **His devices.** The iPads, the phones and Safari were not tried.
- **A session of hours.** The film is written again every period for as long as the print runs. Nothing ran it for
  longer than a few minutes.
- **The pencil under a finger and a pencil**, and a stroke drawn while a solve runs.
- **No meter on his devices sees it.** The browser checks read the law off the picture, a cut where time turns round and the film's ink in the fluid
  (`tools/check/helpers/turn-law.mjs`, `turn-seam.mjs`; his two views of Sun 20 Dec 2026 are among their
  cases), and `orbiflow.jetsTurn()` says how much of the film's flow is in the wind (`wind`) and how often a step found it without its moment
  (`misses`). On his devices nothing reads how sharp the ink that is going to be caught is
  under a zoom, and the telemetry's episodes do not say that a film was shown: the two episodes of his report
  counted nothing and were graded sharp. Not built: an episode that says so, which changes what the page sends.
  A frame of the solve that comes late is counted as a skip like any other, and the pace makes a few on purpose (a
  late frame is its sign to take one step fewer), so an episode cannot tell a solve's skips from the picture's own.
- **The daily tracker does not read a reversed view's address.** A typed report's quoted link is taken as the view
  to look at only if its `tc` holds offsets and colours (`fields.tc`, `tools/jerk-daily/lib/typed-reports.mjs`); an
  `r` in it, a reversal, is refused, and the report is kept with its pinned episode and no view. The two reports of
  Sun 20 Dec 2026, 12:02, are such. The parser is device code: a change to it waits for his approval of the lab's
  commit.
- **The 3D tab** was looked at on a torus alone.

Done when he has looked at a reversal on the laptop and an iPad and said what he wants of it, and the half plane's large copies are as sharp backwards as
forwards or he has said they need not be.

### 39. The zoom without end on Riemann's sphere

His notes of Fri 18 Dec 2026, 10:02 (*"nice to have Infinite Zoom at some point, especially zooming into the Riemann sphere"*) and Mon 21 Dec, 12:50 (`n-1218-100234`): *"The infinite zoom should be point-dependent, so on the Riemann sphere I should be able to keep zooming in infinitely. But on a flat wallpaper group, it doesn't make sense to zoom beyond a certain point, so establish reasonable limits."* Since Tue 22 Dec every print goes on to infinity there (`flat-law.js`), so the way is open.

What he sees since Sun 27 Dec 2026: one can zoom until one piece of the surface fills the picture's height, wherever the pointer is, and no less than 8 times. At the size of the laptop that is 53 times at 174 px from infinity, 1,000 at 40 px and a million at 1 px; at infinity itself, where a piece never fills anything, it ends at ten thousand million times. In the plane every place is alike, 8. (From Thu 24 Dec until then it ended at 1,000.) What is left, in order (the first two points, that end and the numbers that go so far, are built; the lines that bend at the pane's edge stand in item 17):

3. **A camera without an end.** Past 10¹⁰ the page's own sixteen digits end, and not the painters'. The [design](docs/reports/endless-zoom/design.md), step 5, has a camera that goes by the record itself, tried in plain Node to 10²⁸⁰. No hand gets there: 10¹⁰ is a hundredth of a pixel beside infinity, as the ball stands at first. So it is worth its 330 lines only on his word.
4. **The meters' own sweep** at zooms of 1, 8, 100, 10⁴ and 10⁸ (step 6 there), and the zoom's logarithm in the telemetry's row.
5. **The daily tracker does not know the five words of such an address** (`bz`, `bf`, `bt`, `bm`, `bp`): `tools/jerk-daily/lib/typed-reports.mjs` does not read a link of that kind in a typed note as a view, `lib/return-reading.mjs` asks for `ball=`, which a picture past 8 times no longer has, and `lib/page.mjs` says no size beside such a link. It is device code, so a change of it stops the night's runs until he approves it again.
6. **The collector keeps no zoom over 10,000** for an episode, and drops the two zooms of a pinch past 100,000 (`collector/src/stats-ingest.js`). The view itself is kept whole, in the address. The cure is a limit of 10¹¹ in both places.
7. **Older faults that showed on the way:** the Jets' light on `2222` goes from 108 to 82 of 255 between 100 and 180 times, where the size of a cell changes; a cone's turn that is chosen for Play goes about the copy nearest the plane's origin and not the one in the picture, so far in it is a slide (`pickOrbitTarget`, `src/play-way-near.js`); and between 3 and 8 times, with infinity in front, the names of the scissors' features stand up to 667 px from the middle and go out one after another under a drag.

What infinity itself shows is his to say (`DESIGN_PRINCIPLES.md`, "His to decide"): from about 100 times on, with infinity in the middle, the whole picture is one even tone.

### 41. Small ones of 22 December

- On the closed figure the prints that are pictures are sharp at rest since 24 December, and the Clocks and the Scrolls are worked out at every pixel of it since 27 December, while they run too (`src/skin-scrolls.js`). Still soft there: Draw's wheels and pulses, which are read off one picture (1 to 6 px of a laptop's screen to one of its own: its painter in the figure's own canvas would do), and the woven prints for as long as a slider is held. The Jets there are item 75.

### 42. The iPad keeps the Jets at a level that its card cannot hold

Found on Wed 23 Dec 2026 in the telemetry (Hub #544). Since 14 Dec his iPads lost 21,630 pictures in 21 hours of the Jets. An iPad has an extreme level, 2, for a card that is late in 18 % of its frames. The governor counts runs of late frames, and that share cannot pass 16 to 20 %, so it hardly ever goes there. Counted in lost pictures, the rule would have come true in eight more views out of 1,120 and sooner in others, and 5,300 more of the lost pictures came after it.

On the band at rest his iPad lost 1,799 of 36,132 pictures at level 1 (4.7 %, in ten and a half minutes) and 2 of 6,857 at level 2.

What level 2 takes off, on the mini's M4 at the iPad's size, by turns:

| | level 1 | level 2 |
|---|---|---|
| ∗642 on the band, his flicks | 15.3 ms | 8.9 ms |
| 3333 on the band, his flicks | 19.5 ms | 14.9 ms |
| ∗642 on the band, at rest | 9.5 ms | 6.6 ms |
| 432 on the globe, at rest | 7.3 ms | 5.6 ms |
| ∗642 and 433 on the disc, under a hand | 7.9 and 10.0 ms | 8.4 and 7.7 ms |

(Means, with other work on the machine.) It helps on the band and hardly on the disc, and it is seen: 1594 by 1035 pixels in place of 2237 by 1453, for as long as the view is up. He said yes on Fri 25 Dec 2026, about 14:20, to an iPad that goes softer when its card cannot keep up (`REQUESTS.md`, that day; Hub #574).

**Built on Mon 28 Dec 2026** (`REQUESTS.md`, that day, 15:13; `src/plan-late.js`, `src/governor-softer.js`). Not by the share of pictures lost, which a slow script raises too, but by how often the card itself was late: its picture gets softer in four steps before its level is touched. **Left:** to read in the telemetry, on builds from this one on, how far his iPads go down and what they lose there: episodes with a change of the kind `size` and the reason `card-late`. (From the release of Fri 1 Jan 2027 on. Before it the page took a picture of an iPad for late by Chrome's limit, and three such in five seconds, for a quarter of a minute, made it softer: Hub #698.)

- **Two small savings of 25 Dec 2026 that never went out** (the branch `claude/softer-cost`, `4ab1d71dc`). The glow's first pass reads the picture four times up to a ratio of 4.5 between the two sizes, where the page does up to 2.2 (`src/fluid-bloom-gl.js`); and a picture that is exposed along its way begins no empty picture of 13 MB first. On an M4 at an iPad's size a dragged `3333` took 3.40 ms of the card for 3.73, and `2∗32` under the pencil 2.86 for 2.97. With them lies a third change: the meter calls the page busy during a stroke of the pencil, and not all the time the pencil is on (`src/scene-sample.js`). To be done anew on today's source.

### 43. In WebKit a fence waits for the card

`fenceSync` in the Jets' frame takes 2 to 3 ms at the median on the mini's M4, and up to 13 ms in one frame of twenty (3333 on the band). The page asks for one after each picture to know how long the card's queue is, and the meter for two (`src/gpu-monitor.js`): without those two a picture at rest took 3.4 ms of the page's thread where it takes 5. Set at the start of the next picture, after its script, a fence might wait for nothing. But as WebKit's source was read on Thu 31 Dec 2026, the browser takes the canvas over after the script by a call that waits for the same process (`PrepareForDisplay`), so it may save next to nothing. To measure in WebKit, by turns, before anything is changed.

### 44. The phone's late pictures that have a cause

From his Pixel 10, 14 to 23 Dec, the Jets on the Pattern (Hub #544):

- Half of the lifts of a finger still keep a picture up for 25 ms (`src/vendor/motion/motion-60hz.js`, "A finger's beat"): where the frame before the lift was let go, the picture that is due then would have to be drawn between two frames. To confirm on the phone, this build and the one before by turns: `node tools/perf/with-phone.mjs pixel9 node tools/sync-android.mjs --do swipe --print jets --seconds 10`; and the share of single drags in the telemetry that lose a picture at the lift, 46 % until build `bc0da65`.
- Inside the Spacesheep frame the browser calls the page late eight times as often as on GitHub Pages. A rule of Chrome fits: it tells Android which threads make the picture for the page in the address bar only, or for the one under a finger. To confirm on the phone, with it on its cable.
- The scrubbers of Unfold and Zip have a tile painted for nearly every picture. What it costs on the phone is not known. (The names on the Surface, whose elements had a new transform with every picture under a finger, are drawn by the stage itself there since Sun 27 Dec 2026: `src/signs-gl.js`.)
- One number would tell the rest: the usual and the 95th percentile of the time from the frame's start to the page's script.
- **To read in the telemetry, on builds with `causeRule` 2:** the causes of his phone's losses. Of the 391 kept from 28 to 30 December 238 were nobody's known by what their words say: in time and shown late, or begun late with nothing of the page's in their way. Done when a week of the new rule stands in the entry of Hub #693.
- **To read in the telemetry:** `pressMs` and `pressToPictureMs` for the first press of the Surface's tab on his laptop, where a first opening lost three pictures.
- **To read in the telemetry: his `∗442` at 1.75 times on the Pixel 10, with a time reversal, since the releases of Thu 31 Dec 2026.** The two inks of a reversal take the graphics card a third to two thirds of what they did (Hub #669; on an NVIDIA T4, at that phone's size, a picture of `∗442` 0.8 ms for 1.6), and the fluid's own ink, a quarter of what that card was asked to draw there, rests under the film since the second of them (Hub #686). Done when the telemetry has that view on the new build beside the one before it, by pictures lost.

### 45. Lost pictures that nobody has explained yet

What the ranking of 23 Dec left (24,756 episodes of a week, 126 devices), the largest first. Each needs its cause before a change. **The numbers of an iPad, an iPhone and Safari here are too high:** until Fri 1 Jan 2027 the page called their pictures late by Chrome's limit, and in the Waves at rest nine in ten of them had been in time (Hub #698). Count them anew on builds from that day on before you look for a cause.

- **The M5 with small script and no beat**: 95 an hour, and 35 more where the card's queue is over 25 ms. The Quotient loses 6.3 a minute this way, the Jets 1.6. Judge it again on builds from `9205c859` on, for the stall every half second was in it.
- **The first pictures of a motion**, which no count of skips holds: 123 an hour on the M5, 151 on the iPad, 422 on the phone.
  - **To read in the telemetry: the first press of the Surface's tab in a visit on his laptop** (Hub #694). In the week to 30 Dec 42 of 50 lost pictures, some three each, 178 of the 811 first pictures that he lost. Since this release the press asks the card for nothing that can wait, which takes two in five of them away on an M4. Done when a week of builds from it on stands beside that one.
  - **What that press still stands for:** the size of the flow's canvas, or the Swirls' or the Weave's, as its first picture begins, 11 to 50 ms on the mini in Chrome (`fitCanvas`, `src/fluid-loop.js`; `sizeCanvas` in the other painters); and with the scissors on, as ten of the 102 surfaces open, the size of the Surface's canvas behind the fluid's passes. The figure's picture could be painted on a sheet of its own until the card is free, as a softer one is (`src/fluid-gl-canvas.js`). `node tools/card-asks.mjs '#k=xx&print=jets'` lists them.
  - **The first press after a release** is as slow as it was: first draws of a tenth to a quarter of a second each on a stand-in card, and one may be at the card as the button comes down, for the stage makes its own while a mouse rests on the tab.
- **The press of any other key** on the phone: full screen costs five pictures, a card a half to two, with 1 to 2 ms of script. About one of each was the clock that a finger turns, mended on Sun 27 Dec 2026 (item 44).
- **iPad, the first five seconds after a load**: 160 an hour over all prints.
- **iPad, the band and the ball at rest**: 142 pictures a minute on `∗642`'s band (4 %, 9 minutes) and 119 a minute on the globes (3 %, 39 minutes), where the discs lose 7. The band's may be item 42's.
- **Zip it up under a finger on the phone**: `oooo` takes 17 ms of script a picture.
- **Visitors**: a Samsung tablet (Mali-G615) lost 1,316 pictures in 2.4 minutes, 420 of them on the home view; iPhones at 60 Hz lost 183 a minute.
- **A visitor's Mac of eight cores in Safari**, its picture 2,508 by 1,882 px (29 Dec 2026, `∗∞∞` in the Jets on the ring at .69 times): the card is through with each picture 16 ms after its frame, and half a picture is lost four to six times in five seconds, 15 in a thousand. The ink has 1,024 cells there and its window 3,584. Since Mon 28 Dec 2026 a late Apple card gets a softer picture (`SOFTER`, `src/plan-late.js`), but this one hardly comes to it: Safari does not tell the card's time, and there one late picture in each look of half a second is let go on purpose (`lateness`, same file). And the M5 Max and the smallest M have one class.
- **Steps that are uneven with nothing lost**: 553 reports, 445 of them on the M5, 406 under the wheel.
- **The time before the first picture**: no count tells of it. The longest single task of a visitor's landing is 87 ms at the median and 2.3 s in one of ten.
- **To read in the telemetry, on builds with `causeRule` 2:** whose the losses of his iPad are. Of 626 from 28 to 30 December 416 were nobody's, for a frame that had waited for the card, or for a drawing that was too long, was told as a late clock. Both have their cause since then. Done when the shares of a week stand here.

### 47. What the fixes of 23 Dec left beside them

Each was seen while something else was mended (Hub #544), and none is large in the telemetry.

- **A card's name is a guess.** An Intel Arc 140T took 51 to 84 ms for a picture that costs an Arc B390 2, and the page goes by the name until the card has told its time. The Surface, Unfold and Zip have one size at every level, so a small card gets nothing back there.
- **Waiting reads of the card that are left**, each rare: `src/fidelity-gl.js` (three), `src/chain-gl-probe.js`, `src/canvas-probe.js`, `src/edge-color-band.js`, `src/surface-alias.js` and `src/paint-pick.js` fetch what a fence has let through, and in Chrome 150 to 160 such a fetch still waits.
- **If a piece of the making of Unfold's first picture throws, the wait lasts until the view is shut** (`comeUp`, `src/unfoldview.js`, in turns by `inTurns`, `src/guesthelp.js`), and Zip it up has the same.
- **To measure on his phone: the first press of Unfold in a visit.** The sheet of paper's held the page for 236 ms on his Pixel 10 at the 75th percentile (`REQUESTS.md`, Wed 23 Dec 2026). Since the day after, a surface opens by its own figure, and nobody has timed that press on a phone. Played in Node at a phone's size (Thu 31 Dec), the picture of the press takes 7 to 10 ms of an old Intel Mac's processor on `ooo`, `532` and `3333` and 20 to 150 on `22×` and `××`. One half a second later takes 40 to 150 on each, where those beside it take 4 to 8: the first look that the meter has at the figure (`analyzePixelGrid`, `src/fidelity-math.js`). A second press has neither.
- **`onIdle` in `src/page-stage.js`** ends the Surface's streak in the meter while Unfold plays under a still print.
- **The way home**: 25 ms a press with the commas chosen; a walk of up to 47,000 tiles on 33∗234567; a search of 4,000 tiles in vain where the middle stands on a border (`tileHere`); Play along the first handle from ten deep in a cusp of o∞ throws.
- **The first Play in the half-plane after a hand** asks for a wider weave where that was not made ahead at rest (`uprightLine`, `src/play-line.js`; `widerWeave`): 60 to 230 ms of an old Intel Mac's processor on `23∗∞`, 60 to 140 on `33∗∞` and 70 to 100 on `3333`. A swipe under Play costs 0.2 to 0.8 s on `23∗∞` and `33∗∞`.
- **Play along a long cut waits for the search of the line's period** (`findGeodesicPeriod`, `src/play-line.js`, as it was). On `33∗∞` with a Length of 7, in the disc, it was asked for in 7 of 27 views by lot that had the cut by the middle, as Play was given the angle of it, and twice it took .3 s of the same processor, in a press of .6 and .8 (played in Node on Thu 31 Dec 2026). By itself it takes up to .4 s on such cuts of `222∗∞` and `2222∗∞` too.
- **A screen of 85 Hz** gets half the pictures it could show: the pacer counts every beat as one it draws in, and draws in every second.

### 50. What is still made in the first picture that needs it

Left by the parts of 24 Dec that make everything ahead (Hub #544), each seen in a count of first uses. (The painter's row of first draws, the meter's own programs and the Ripples' went with the big release of that day.)

- On Riemann's sphere five large programs take 50 to 100 ms each at their first draw, on a card that never saw them.
- Draw with more than 24,000 parts links inside a picture.
- A hand that begins just as the first draws do loses pictures on 3333, once in a visit, on a card that has seen nothing: 3 or 4 at a phone's size (10 on 24 Dec), 7 or 8 at an iPad's and some 15 at a laptop's (played in Node on Thu 31 Dec 2026).
- `pollPixelProbe` waits 2 to 19 ms for the card.

### 51. Small ones of 24 December

- **A level still moves** at screens of 80 and 85 Hz now and then, on a card that is just in time.
- **On a clock of 30 Hz the Jets run at half their pace**, and Safari at 55 and 56 Hz still counts a few losses that nobody saw.
- **With a mark chosen, the scissors on or a slider in hand**, over the Jets, the Fluid or the Clocks, the wedge of mirrors beside a cusp still goes out (`windowOf`, `src/tile-walk.js` and `src/tiler.js`).
- **With Play on, a long step in the making of a new figure is a late picture.** `oooo` and its like are made in steps of 5 ms on an M5 since Thu 24 Dec 2026 (`adf9ff6f8`). Left: a cross-cap beside handles has one step of 0.25 to 0.38 s of an old Intel Mac's processor (`oox`, `ooox`, `oooox`; `src/skin-cross.js`), `∗∗××` and `23×` one of some 0.1, and every pillow is made in one: 0.04 to 0.14 for five to twelve points, 0.2 for eighteen.
- **`stepInParts`** (`src/fluid-gl-step.js`) adds only its first half to the fluid's own clock.
- **The check "no ball with necks begins with a fade"** reads the figure three frames after Unfold is shut, while the ink of the way home still settles.

### 52. What the mend of the traces in the Jets' black areas left

`REQUESTS.md`, Wed 23 Dec 2026, 23:08 (Hub #560). Measured that night, but for the last:

- **A sideways slide in the half-plane is 7 to 18 percent too bright.** Ink far out is read as the average of the middle of the piece, which is brighter than the piece (`src/fluid-shaders-parts-h.js`, line 186).
- **A zoom in, on a disc larger than the window, lacks the light from past the window's edge**, a narrow band of 51 points of a thousand at 5 percent a picture. The box of `widen()` in `src/fluid-hyp-source.js` would take in the zoom's gain, for a little sharpness.
- **The one picture in which a hand turns back** has a shorter exposure than the way that it made.
- **On Riemann's sphere** a turn of 350 px a picture on 2222 is 361 points of a thousand off, as before.
- **The Ripples and the Waves** take their smear from the picture at the end of the way (`src/pixel-print.js`): in the Ripples at 350 px a picture 5 to 15 squares of 16 px in a thousand are off by more than 2 % of white, 38 on `∞∞∞`, and 7.7 % at the most. With the soft end (Hub #690) the band at the window's edge is up to two steps wide, where it was one, and the light side of a ball has it as well. The other prints of the hyperbolic plane read the pictures before theirs since 27 Dec 2026; a corner of the window through which something goes within one step is in none of them. Done when the picture that they read goes past the window, as the tiles' does, or they read the pictures before.

### 53. What the new pop meter still misses

`REQUESTS.md`, Wed 23 Dec 2026, 22:53 (`popRule: 2` and 3; it is 4 since Sat 26 Dec, `3e95d8a9d`). Of 288 steps put in on purpose, in all prints, the second found 92. Of 287 in the Jets the fourth finds 268, and 254 in a phone's rhythm. Nobody has counted the other prints with it.

- **A motion's first and last blurred picture.** A look averages the values as the screen stores them, and a blur averages light, so a step there cannot be told from the blur. A look measured in linear light could. The pinch on Riemann's sphere, the first blurred picture of the Weave under a wheel and a finger's stop are lost there.
- **Unfold's slider.** The Surface is looked at in three pictures of eleven, so most steps are missed, and most of the false pops that are left come from there.
- **Steps the same way at every second or third picture.**
- **Very fine patterns of the Jets**, as a flat one 1,000 times in on Riemann's sphere. The meter looks at a picture of the fluid in twelve places for every 13 px, and there a whole cell has 36. So what it says of them hangs on where those places fall.
- **The one blank picture** in which a drawing context is lost.
- **Pops in the last 400 ms** before a change of view, which are lost or fall into the next episode.
- To watch: in Safari a look costs the script about twice what it did under the Ripples and on the Surface (19 ms a second), and the Commas' thin lines give a false pop now and then.

### 55. First visits: what still comes late

`REQUESTS.md`, Wed 23 Dec 2026, part 17, on a card that has never seen the page's programs:

- **The card is held for 0.1 to 0.5 s by the first draws of the Surface's print where its tab is pressed at once** (0.2 s on his M5; the page itself answers meanwhile since Sun 27 Dec 2026). The tab could be shown
  first, and the figure wait for them as it waits for its programs (`draw`, `src/gl3.js`). And its program holds the parts, the cuffs and the scroll, which a closed figure does not ask for: `withFacts` (`src/gl-utils.js`) would write them out, and an opening would make the whole one.
- **A press that comes at once is served where the card links beside its line** (his laptop, and as far as we know his iPads). It still waits on a phone, whose card links in its line; out of the running Jets where the list was never open; and on the round charts of a flat surface, which have the canvas's painter for 0.3 to 0.5 s.
- **To see on his phone after the release of Sun 27 Dec 2026:** the first visit has no stand of over five pictures in its first second (`skipEvents`), and no task over 0.1 s before its first picture. Such a phone links its
  programs in the line of its work, one after another, and the page knows it now (`src/card-programs.js`); it was tried on a stand-in card alone.
- **The first visit after a release stands on his phone for the finer window's programs**, half a second after the first picture: 1.04 s, then 0.26, 0.13 and 0.17 (episodes 46816 and 46817). Such a card links in its line, and one program is one stand. The window is there from the opening on in his view (`∗442` with time turned round, on the inverted plane), so it cannot wait for a zoom of the hand. But under a whole film it shows the film alone (`withFilm`, `src/fluid-shaders-common.js`), and it waits for five programs all the same, four of them for an ink of its own that nobody sees (`createZoomPrograms`, `src/fluid-zoom-runtime.js`).
- **Where a time reversal has to be solved its film comes 0.4 to 1.1 s later on the first visit after a release that changes the walk's programs**, since Thu 31 Dec 2026 (Hub #669; on a card that has kept nothing: `432` 0.4 and `2222` 1.0 on an NVIDIA T4, `432` 1.1 on a small Intel chip). What makes the first of the walk's two goes is built during the solve, while the picture stands behind the bar. With a kept flow the film is there as soon as before, and later visits lose nothing. Done when the solve ends as soon as it did.
- **To see on his phone after this release:** the two stands of the first second are gone (`skipEvents`), and the note "stood for its card" (`slowNotes`) is absent or under 20 ms. If a stand is left, the note says which question it was.
- **Where a print's own painter takes over a moment after the first picture**, all that it draws with goes to the card in one: on a phone's card the Pebbles stand for 0.1 s, the Clocks and the Scrolls for 0.05 (`node tools/cold-opening.mjs --visits 3 --first 7 --pass 0.2 --again 0.5`).
- **On a card that links beside its line** (a Mac, an iPad, an iPhone) the first draws no longer wait for one another's links since Wed 30 Dec 2026. What is left of a first visit's stands there is what single programs take by themselves: 0.2 s for `displayHFastP`, 0.08 and 0.06 for `flowFluidHP` into its two kinds of picture, 0.2 to 0.3 for the Surface's. A print at rest still loses 25 to 90 pictures so, while nothing moves.
- **To see in the telemetry after the release:** first visits from iPhones (`skipEvents` of the first seven seconds): 70 to 240 pictures lost and one stand of 0.3 to 0.9 s until build 5d0f2f7.
- **To measure on an iPhone or an iPad:** how many hands its compiler has. The numbers (`LOT`, `BESIDE_PICTURES`, `FEW`, `src/card-programs.js`) were found on an M4 with ten and on a stand-in card with four.
- **A page that opens on the Surface in the Jets has its figure bare for long**, before and now: 0.5 s for `∗2222` and 1.2 for `ooo` in WebKit on an M4, 5 s for `ooo` on the played card. Once the figure stands, the pane's first draws go one at a time, as beside pictures that move (`isPlaying`, `src/card-line.js`), though nothing moves in it.
- **What a ball's first picture waits for is still the whole list**: its shutter's two programs (0.06 s of first draws on an M4) and the swirl's two, for which the Jets have no use (`src/fluid-sphere-programs.js`). `src/fluid-gl-first.js` is the rule for the planes.
- **On a phone, whose card links in its line, only the swirl is left out.** With more left out, what stands behind it in the line comes under the running picture: the Fluid of `∗642` lost 99 pictures for 27 on the tests' card. The marks' painter would have to wait too.
- **A visit that opens on `∗238c` makes the other surfaces' display at the first press** on a card that links beside its line: 0.45 s in the first two seconds on the played card, nothing after six. Its own program could draw them until then.
- **A stranger's Fluid never gets its shutter**: that print has its brush at hand all the time, and none of the steps that bring what the first picture did not wait for (`finishTwoDRender`, `src/fluid-gl-render.js`). A wheel's zoom is drawn sharp there for the whole visit.
- **The first drag of a stranger's visit is drawn sharp, and on a hyperbolic surface the meter does not hear of it**, where on a flat one the top line says "ghost" (`tellSharp`, `src/fluid-display-hyp-shut.js`). To tell it would raise the ghosts of the builds from then on.
- **A hyperbolic picture that crawls is drawn in two passes, its places and then its ink**, one of the picture's size more than before Wed 30 Dec 2026, and so is a zoom before the shutter is there. On an M4, at an iPad's size, it takes as long as before: 16.2 and 16.3 ms, 8.7 and 9.0, 16.4 and 16.0, by turns. Not timed: an M1, a phone. If it is dear there, the program of the shutter can draw such a picture by itself once it has been drawn with into both kinds (`planHypPicture`, `src/fluid-display-hyp-shut.js`).
- **Shorter texts for a plain first picture are built, read and left out** (branch `claude/plain` at `3d354a2f0`, Thu 31 Dec 2026). Told that a piece has no cusps, no turned colours and no zoom, the display's programs take 0.12 s at their first draws for 0.29, and the opening on a newcomer's Mac loses 9 pictures for 18. But the whole texts are met later then, and under the hand: a visit's first zoom ends in stands of 0.2 to 0.4 s, the list of the surfaces loses some 20 pictures as it opens, and a second surface with funnels comes a second late. Over 58 random visits on the played card as many pictures were lost, 14,555 for 14,648. It is worth taking up again where the whole texts can be drawn with while nothing moves.
- **As the Pebbles are pressed on Riemann's sphere a ball with next to nothing on it stands for 0.17 s on a Mac and 0.3 s on a phone** (the page played in Node, Thu 31 Dec 2026): the canvas paints the picture that is to be folded before its scene is made. The mend is three lines and is on the branch `claude/whole4` (`1748fb631`), with a test that does not tell the fault yet: it fails with the mend and without it. Done when a test does, and it is seen in Chrome.
- **The other marks of a slow motion** have a height of the smear for each strength too (`heightsOf`, `src/smear.js`). Only the arrows of the cusps had many of them at once (Hub #681).
- **A stopped print that is zoomed** is drawn into another kind of picture for the shock filter, and the display's first draw into that is made in the picture itself: 0.28 s on the played card, once in a visit.
- **`23∞` with two inks comes up in one of two ways**, 8 % apart in light, by chance and on every build looked at (24 visits each). Nobody has looked for the reason. (The check of the cusped Jets asks for 0.07 of the light since, and not for 0.08.)
- **One more that wavers on main** (Thu 31 Dec 2026, on a busy mini and on a machine with an NVIDIA card). `sec:8132a9e06b72`, no cell of 8 px changes its light by more than 6 % in the half-plane: 6.2 to 9.1 % at the last picture of a zoom, in the Scrolls or the Swirls, in 2 of 9 runs on main and in 5 of 13 on the release after it. It passed on 2 Jan at a load of 60 to 85, with 5.0 % at the most in the Scrolls and the Swirls. Done when it is known whether the last blurred picture and the first sharp one differ so on a quiet machine too.
- **The played iPad says that its card links in its line** (`compilesBeside`, `tools/lib/page-twin/play.mjs`), and WebKit has the parallel compile: a visit played on it tells nothing of the order of links and first draws there.
- **Where the page opens with the zip open** (a reload, a link with `zip=`) the fluid's canvas is made 2048 pixels a side and its grids as for a figure that wears the Jets, and then again smaller: some 75 MB more for a moment on an iPad, 20 on a phone, and no picture lost. The address opens the zip some milliseconds after the fluid has asked how large its picture is (`pictureNow`, `src/fluid-loop.js`; `zipUp`, `src/page-load.js`), so a condition in the loop alone does not help (tried on 31 Dec 2026: its test passed, and the page did as before).
- On an iPad: time how long a finger waits that lands while the row at rest is running.

### 58. Small ones of the big release of 24 December

- **A pinch right after a surface or a print is chosen, before the page has rested,** has one picture of 20 to 70 ms: a zoom goes over from the picture of the cell with the marks to the one without, and the second is made in it. Later both are there (`planWarm`, `src/plan-pattern.js`).
- **By the rim beside a cusp the last mirrors come in at once as the zoom passes 16** (`#k=*23i&z=15.9&pan=-14.9_1`): below it the list ends 6.6 from the disc's middle, and past it where the window does.
- **The band and the half-plane lack a mirror that only clips the window**, on surfaces with large tiles (`∗2277`, `∗2266`, `∗3388`, `∗33∞`) at 1.5 to 3 times: 39 of 1,008 views of twelve of them, 162 before 25 December. The walk ends where the picture does (`viewRadius`, `src/chart.js`), and a tile whose middle lies past that reaches in. Going 0.8 farther leaves 8, for twice the tiles.
- **The Commas, which old links alone open, have fainter outlines past 16 times**, in grey, and a point has the page's own small mark there. The two teals stay since 26 December (`tones`, `src/page-pane.js`).
- **A page without WebGL has no weave past 16 times, and no tint beyond a funnel** (`paintWeave` and `paintFunnels`, `src/disc-paint-2d.js`): their formulas know the plain charts alone. With the rim in the window one picture of the other prints takes that painter up to 0.3 s there.
- **When the rim comes into the window past 16 times** one picture makes all its tiles anew: ∗642 goes from 2,810 to 13,034 in one step.
- **At 90 and 100 Hz the page's meter can tell one loss twice**, once by the clock and once by the screen. Two tests pin the present reading.
- **On a surface with a cusp the walk past 16 times could be shorter**, where the rim is not far. (Below 16 times and far inside it goes as far as the window needs: `pastCut`, `src/page-scene-reach.js`. But the Quotient lists 13,920 tiles on `23∞` and `∗23∞` at every zoom, and so do the Pants on `23∞`.) It goes 6.6 out, and 3.5 is enough on the disc in a sweep: acosh(cosh D + e^D sinh²ρ / 2), with ρ the window's corner and D how far its middle lies past the cut. On Klein's chart one window in twenty lost a long mirror, whose ends both lie outside, so the longest stretch has to be counted in.
- **The half-plane's edges** still give false pops (`uhp-top-pop`, `uhp-bottom-pop`), as they did before.
- **A print on the 2D canvas is wiped** when the window changes its size while the Jets are awaited.
- **In a hidden tab** the meter's timer for what it has read goes on.
- **The Clocks and Draw that run out of sight**, behind a Surface in Plain, ask for a frame at every refresh and draw nothing in it (seen in
  Node on 25 Dec, while the same was mended for a print that is stopped: `goOn`, `src/clocks-view.js` and `src/draw-view.js`). `isShown` would
  have to end the loop there, and every way that brings the pattern back into sight take it up again: the pane's own picture does (`sync`).
- **The Jets and the Fluid that are stopped stay as soft on the Surface as they were where a finer window of their ink stands**: of the surfaces that
  were played in Node on Thu 31 Dec 2026, at an iPad's size on `3333`, `22222` and `o2`, on a phone on `3333`, `2223` and `o2` and on his laptop on `23f`, and anywhere once the Pattern
  was zoomed or they were stopped beside the figure. Everywhere else the figure is read off sharp pictures at rest since 25 Dec (`flowWord`,
  `src/page-loop.js`). The window lies over one copy of the pattern, and read off other copies too the print of o∞ was torn. Tried: the
  sharp pictures by the piece's own ink alone (`stepChildLifecycle`, `src/fluid-display-child.js`). Nothing is torn then, on 33f a stream changes
  its shape; but under a window the ink of a small piece stays at 512 texels a side (`dyeResUnderChild`, `src/plan-fluid.js`), softer than the
  one picture. A Fluid that has come to rest by itself has its ink's grid made larger and smaller again for those pictures (23∞ on an iPad).
  Since Wed 30 Dec 2026 that holds for tablets, phones and Safari, for flat and round shapes, and for `f×` and `23f`. On a first-class card every other hyperbolic shape has no window, and gets its sharp pictures when the flow is stopped.
- **Tools that add pops of both rules:** `tools/perf/verify-telemetry-pops.mjs` expects the old rule, and `tools/verdicts.mjs --compare --meter pops` pools the two.
- **The sentence "pops counted a new way since 24 December 2026"** on the daily page (`POPS_CHANGED`, `tools/jerk-daily/lib/score.mjs`) can go after two weeks, on 7 Jan 2027.
- **By day, beside a cusp or an open end, the last pixels by the disc's rim change in one picture where the pane's painters change places**: 20 % of white in 260 cells of `23∞`'s Pebbles, 22 % in 550 of `∗23∞`'s Drops, 14 % in 110 of `23∞`'s Voronoi, and on Klein's chart 34 % in 260 of `3333`'s Voronoi, where the painter that lays copies draws each at least a pixel wide. (By night none past 6 %.) The painter that lays copies lets the stones round a point go and keeps those at a cusp and along a cut, and the folding one pales them all alike (`sumOfPrint`, `src/chain-gl-rim.js`). With each stone let go by its own law, worked out in Node, the worst cell of `23∞`'s Pebbles changes by 1 % for 10 by day and by 0.3 for 3.5 by night.
- **Zip it up and Unfold's sheet of paper have a canvas each and one kind of painter** (`src/rooms.js`): they could share one.
- **A program that a card refuses is told to nobody.** The strands' painter then leaves the whole pattern to the 2D canvas, for good, and neither the console nor the telemetry says so (`allowItemError`, `src/shader-compile.js`; `src/chain-gl-programs.js`). On the joined tree of Mon 28 Dec 2026 that was every print, and only a reader's eye found it. An anomaly with the program's name, as `context-lost` has the painter's, would say whether a device of his has one.

### 59. Small ones beside the hand on the open tile (25 December)

Met while "Slide it" was read (`REQUESTS.md`, Hub #572), and older than it:

- **By the rim of the disc two copies of an open tile that lie at one depth show through one another as dots**: `2∗32` in the
  Pebbles at `unf=0.86`, three and a half times nearer (`src/gl3-printed.js`, `tiles`).

- **The first picture of the Jets at the very end of Unfold is sharp while all of it still moves**, under a hand and with Play
  alike (`3333`, `xxx`): `measureHypFlow` (`src/fluid-display-hyp-shut.js`) blurs only where it has the camera of the picture before,
  and the pass that paints the open tile leaves it none. Read off the code by the meters' reader, and counted as a ghost by the page.
- **In the disc each joint of a border's line has a pale pixel**, and in motion a thin dark thread comes from it (`src/open-edges.js`, `full`). On balls and on the plane a line is drawn over itself there; in the disc the lines are pale themselves by the rim, and a pixel drawn twice would be a dot. Done when a still of `∗237` at `unf=0.8` has none at two pixels to one.
- **With Time + Color some of the inside of an open ball stays a little soft**: 6 to 17 of a hundred of its pixels have more than 1.6 of the screen's to one, for six finer parts are the most (`src/open-picture.js`, `both`).
- **Some of what lies open is still held with over half of it in the pane**, all of it in the hyperbolic plane on the way to all the copies: 63 of 5,664 slides, `∗∞∞∞` at `unf=0.75` with up to 87 %, `ooo` and `237∞` in Klein's disc at 0.88 with 76 and 77 (`src/open-wall.js`, `HALF`: among some hundred copies each is reckoned as one round piece, and that knows nothing of a cusp's needle). A wider `NEEDLE` is no way: it leaves a ninth of a full disc.
- **A copy on its way through the inside of an open ball is smeared as if it lay on the globe**, as it always was. It turns over a mirror to its place, and goes below the globe for that (`src/globe-shutter.js`, `goesOn`, takes each place of the screen to be on the globe). In a drag of `∗332` at `unf=0.85` a dark line stands beside its place. Done when a frame of that drag has it where the mean of the sharp pictures has it.


And met while the open tile's picture was made as fine as the screen and the curves round (the same day):

- **Some views stay a little soft.** Six finer parts are the most, so the far corner of `o∗i`, `333∗i` and, with an iPad's smaller picture, `oooo`
  has one of its px over two and more of the screen's, and some views of `oo` 1.6 (`src/open-picture.js`, `finerParts`). By the rim of the disc a
  small Scroll is a soft dot there, where the Pattern has a scroll.
- **Seventeen 2s have two slow pictures in a zoom**, at 1.34 times (19 ms) and 2.69 (34 to 37), with next to nothing sent to the card in them. The cause is not looked for.
- **In WebKit a pinch at `unf=0.8` sends the open tile's picture to the card again about every 40 ms** while it glides, some 97 times in four seconds. Nothing is painted there in Node.
- **A finer part is painted in one turn of the page**: 10 ms on the mini for `532`, 15 for `ooo`, 25 to 37 for `237` in the Scrolls. In WebKit on the M5 a finger that comes down some
  0.7 s after the last one lifted, while they are painted, waits up to 40 ms on `oo` in the Chain (`3333`, `442`, `532` and the Scrolls: one or two ms). The plan before it goes in turns of 4 ms (`src/torus-print.js`, `paintParts`); the painters have no such steps yet.
- **The card holds 80 to 200 MB more** at an iPad's size while the next finer parts are made and the ones before are still worn (by the page twin's account: 506 MB where it was 359 on `3333`).
- **The finer triangles of a zoomed ball are made in one go once it rests**: `99` takes a lab machine 96 ms, 240 the first time (60 and 148 before the curves were round).

**Done when** the dots are not to be seen in stills of ten surfaces at that place; the page counts no ghost and no jerk in the two of the Jets and the Weave; no picture of a zoom
from 1 to 60 times on `222222`, `∗237` and seventeen 2s takes the mini more than 16 ms; and nothing holds the page for more than 8 ms after a rest.

### 62. Small ones of the pass for faults (26 December)

Found while the full app was gone over (`REQUESTS.md`, Hub #570). All of them are older than it.

- **Past 16 times the picture falls behind a finger that comes down within a px of the rim and goes along it**, at a cusp's tip and at any other place: at 29 times, over a way of 160 px, by 26 px from 0.7 px inside the rim and by 110 from 0.15 (`23∞`, `∞∞f`, `∞∞∞`, `3333`, `∗642`, `oo`; played in Node on Thu 31 Dec 2026). From a px and a half inside it holds, and so it does at 12 times, and in a drag to the rim and back. The cause was not looked for.
- **In the half-plane, once a phone has been turned past 16 times, the way out through 15.5 makes the picture 12 to 13 % smaller in one step**, where the phone lay on its side and is stood up (`3333`, `2223`, `23∞`; played in Node on Thu 31 Dec 2026). The other way about it is 0.6 to 1.5 %. The zoom that it leaves with is told by where the rim stands in the new pane (`exitDeepToChart`, `src/hyp-deep-zoom.js`).
- **With a time reversal the ink that runs backwards hides the stars that drift over it**, and over a zoom's window they show.
- **Two narrow places of the meter of pops.** On the Klein disc and on the band a finger that creeps by some half a px a picture after a quick step is
  taken for one that stands and holds, and its pictures are held against each other in the wrong place: 28 of 64 made-up stops had a pop (40 on the page
  before). The shutter knows that it holds (`heldExposure`, `src/fluid-shutter.js`) and tells nobody. And under a quick finger a phone's fluid steps in
  every second picture for the time of both; no real ink was found for which that is a pop, up to 0.76 of the limit.
- **Draw on `2222` changes its drawing at a cut.** A cut about another pair of points puts up the drawing that belongs to that pair, at first the
  page's own. The one before is not lost: a cut about P and Q brings it back. A drawing is kept by the two points that the surface is told from,
  for its places are in that plane. The scrolls and the jets have one name for all of these since this pass (`tcPillowAnew`, `src/tc-kernel.js`). A
  drawing needs the same, in `src/draw-keep.js` and `src/draw-model.js`, and the address has to say how its plane lies.
- **A stopped picture that is zoomed in is coarser after a cut of `2222`**, until the Jets run: the window of finer ink is filled from the piece's
  own again. In the plane at 3 times a fifth to a quarter of the lit places change by more than a fifth of white, at 8 times a sixteenth to a
  seventh, and at 1 none. By the far point of Riemann's sphere none do, at 6, 20 and 100 times.
- **The Quotient of `oo2∞`, cut twice, is one dark torn picture past 16 times** where such an address is typed into a page that is open, its cusp
  two deep under the middle (`#k=oo2i&p=aBc.dbA.c0e.de1&c=2_-0.16562_1_o0/2_0.16562_2_o1/9.16359_0.18366_3/7.1315_-0.28188_0/9.76023_0.08567_4&v=3_-0.070692961_7.1239643293_1.5916002691&print=quotient&z=20`,
  after the same with `z=12`). By a wheel, and in a page that opens there, it is right. The cause is not known.
- **Time + Color goes out over a first cut that is longer than 7**: over 36 of 65 by lot, asked of the model alone.
- **After one long cut in seventeen the scrolls of the Clocks jump to another place**: no piece can be laid round their own point then
  (`scrollLayoutDomain`, `src/fluid-domain.js`, gives none).
- **A well of ink in a far corner of a typed surface has square bites out of it** (`#k=3*9667&print=jets&marks=0&v=3_-1.0335835808_4.6411960525_1.4021946587`).
- **On `234567` and `oooo` a long slider under the Weave, after a cut, loses the assignment**: the next print's piece is laid over the last one in one go (`linkOf`, `src/tc-kernel.js`).
- **The sheets of the time offsets made the fluid's programs an eighth longer**, for every page (`SHEETS_GLSL`, `src/fluid-sheets.js`, up to three times in one text). A real card does not mind, but the page counts signs in two places: a program over 3,000 is not linked ahead under a running picture on a phone (`SHORT`, `src/card-programs.js`), and four of the flow's are 3,581 to 3,905 now for 2,541 to 2,801. Said once in a text, and without the functions that a program does not use, they would be short again.
- **For one step after another assignment is put on in a zoomed view the window of finer ink has the walls of the last piece**, so it can lay the ink of jets of other times at their nozzles (`src/fluid-gl-child-step.js` runs before `src/fluid-hyp-zoom-sync.js`). Read in the source, not seen in a picture.
- **The browser's Back out of a print that shows no assignment** (the Ripples) clears the one that was waiting for the Jets, for that address does not say it.
- **A running jet's mouth hops as a slider's stroke ends** (Wed 30 Dec 2026, Hub #646). While the slider moves the mouth goes with the ink; on the new piece it is laid at the place that is reckoned for it there, .01 to .04 of a unit away under a Length and up to .067 under a Twist (9 and 15 px on the laptop; 7.9 levels in one picture, among 2.9 to 4.8, on `3××` in the half-plane at a zoom of 8). It could start from the place that the map gives (`src/slide-map.js`) and go over in half a second. Done when no picture after a stroke there changes by more than 1.5 times the one before.

**Done when** a drawing on `2222` stands through ten cuts and a link, and each of the others is mended or has a line here that says why not.

### 63. Small ones of the one shutter and of the hand that moves the whole picture (27 December)

Found while every moving layer was joined to the one shutter (`REQUESTS.md`, n-1226-134158) and Alt and a drag were built (n-1226-213455).

- **A half-open figure leaps past half a turn.** It comes to face the eye by the shorter way round, so a hand that turns it on past half a turn from where it stood sees it leap: one step of 0.02 rad changes
  the picture fifteen to twenty-five times as much as the one before (`3333`, `532`, `o3×`, `o2` about a quarter of the way open). It was so before. Wanted: the figure follows the hand all the way round and
  turns home as Unfold goes on (`src/gl3.js`, `src/turn.js`). Whether it may is his: in `DESIGN_PRINCIPLES.md`, "His to decide".
- **At a pinch or a wheel past 16 times over bare ground the round picture goes out of the pane**, and + does the same, for both go about a place where nothing is. − brings it back.
- **A drag near the edge of the projective disc does not hold its place**, for the hand's place is held at 0.96 of the radius (`src/hand-chart.js`). On `442` at 3.4 times a drag of 32 px outward ends 28 px behind where it began 70 px inside the edge, and from 50 px inside the picture does not move at all. Along the rim and inward it holds (played in Node on Thu 31 Dec 2026).
- **A nozzle that stands just outside the window at a deep zoom has too wide a cap** (`zStreamInk`, `src/stream-ink.js`).
- **A mark that has just come over the edge of Riemann's sphere** stands sharp for one picture, and the Clocks' own painter there has short arcs near its edge under a very fast zoom.
- **Among the copies of Unfold, under a zoom, the outer ends of the copies are not smeared** (`23i` in the Jets), and the light of the Pattern does not go out by and by at its rim, as that of its edges does.
- **The net does not see all** (`node tools/sharp-layers.mjs`): a motion's first and last pictures, a surface that has been cut, a zoom past 16 times, a pencil, and a layer fainter than some eight steps of lightness.

**Done when** each is mended or has a line here that says why not, and the net runs each night with item 16.

### 64. What the second release of 27 December found, and left

- **On `ffff`, `×××`, `23×` and `∗∗××` the bands that cross are all gray.** A band has its color by what it parts, and only cone points, cusps and corners count. Funnels and crosscaps do not. (`partOf`, `src/weaving.js`. Before the release of Tue 29 Dec 2026, Hub #644, `×××` and `23×` had it as they open; `ffff` has two bands that cross now, both gray.)
- **With a cut longer than 4.5 to 6 the Kagome of a surface with one handle still has no two bands that cross** (`o2`, `o3`, `o22`, `o∞`, `of`, `o∗∞`, `o∗∗`; and `∗2223` at 7), where the Weave has: the line that crosses itself there is none of the Kagome's.
- **The Weave's search for lines runs within the picture** (`lookedForAnew`, `src/page-weave.js`; `afresh` and `surveyOn`, `src/weave.js`). It takes some times as long as it did, and on a machine a third as fast as a lab machine a pull of two seconds loses 5 pictures of 120 where it lost 1. (To call a search quick by the middle one of the last three and not by the quickest saves a phone some, and was tried: then the pull of `2345` from 0.8 to 6 comes late in the browser check.) Done when it is made in parts between pictures, or in the worker, and a pull in the Weave on his phone loses no more than one in the Pebbles.
- **On `fff`, `ff∞` and `∗|∗|∗` a band that crosses itself has the green of a funnel's or a mirror's own band,** as they open and at 46 of the 96 places of the sliders that have such a line. And it has its color by its place in the list, so on `fff` a page that is loaded again after a slide has the colors in another order (21 of 24 places). Done when such a line takes a color that no feature has, by what it goes round (`kindColour`, `src/weaving.js`: on one pair of pants the seam that it crosses twice tells it).
- **The entry "Weave" of the list gives the Kagome at some Lengths where that crosses by the rim alone, or in thin bands, and the Weave has a crossing in the middle:** `oo`, `ooo`, `oooo` and `o33` at 7, `∗2225` at 5 and 7, `∗∗××` at 1.7: 8 of 474 places. `wovenKind` asks only whether two bands cross (`src/page-scene.js`).
- **On `o22` with a cut five long a band of the Kagome goes and comes back within four thousandths of the Twist,** at 0.024: the tie of two bands of one color is settled by the bands of the others, however thin those are (`leanBy`, `src/weaving.js`). At a Length of 2.17 its two twins trade places at a stroke, on the page before as well.
- **The sheet of paper of Unfold begins 0.008 to 0.023 of the radius off the figure up to a handle's mouth and a cap** (`handleLeadSets`, `src/unfold-handle-lead.js`: `along` for its last `lerp` mends it, and makes `×××` 0.4 % larger, which wears that sheet as its painted figure).
- **A trackpad's turn, which only Safari tells a page of, is no hand to the meter's judge of rhythm** (`holdingNow`, `src/frame-travel.js`).
- **`tools/jerk-daily` and the benches of the desktop and the phone:** `lib/typed-reports.mjs` refuses `chart=band` and `chart=log` in a typed report; `tools/perf/bench-desktop.mjs` and `bench-android.mjs` wait for "settled" and not for the picture (`tools/perf/probe.mjs`). All of it is device code, and changes with his next approval of the lab.
- **The Commas' own painter still links in the picture that asks for it** (`src/vendor/motion/pattern-gl.js`). Only old links open that print.
- **The meter reads the picture into a buffer that it has not read out yet**, 25 to 110 times in ten seconds on the Surface, before this release too: Chrome says each time that the copy it had made for a quick read is thrown away ("READ-usage
  buffer was written, then fenced, but written again before being read back"), and after 256 of them that it says no more. No call is refused. What it costs was not measured.
- **`3333` in the Pebbles pops twice under a scroll and a flick at 0.4 of Unfold**, and `ooo` in the Quotient once on the Surface.
- **An assignment put on a stopped rosette changes nearly the whole picture at once** (`6•` in the Jets, 94 to 107 of 255).
- **What the page's own address opens for `3333` or `23∞` on the band, and for `∗∗××` in the disc, is painted a little otherwise**: 19,000 to 40,000 px differed, by up to 35 levels, in a browser on Sun 27 Dec 2026. The view that it opens is the same to the last digit, on that day's page as on today's (played in Node on Thu 31 Dec), so the address is not what differs. Not looked at in a browser since.
- **`23∞` and `∗23∞` typed in the half-plane stand with no cusp at the top**, so their strips run askew as they open. (The half-plane is off his list of views.)
- **A slide past 16 times costs an iPad 1 to 2.6 ms more than at 10 times** (`FLOW_DEEP_FS`: its way is a curve of the fourth degree in every look).
- **The page counts three pops of the Jets as a quick zoom turns round** (the meter's rule of the octave). It did so before.

**Done when** each is mended or has a line here that says why not.

### 65. Small ones of 27 December

- **The number of a cut in a quick turn.** `numbersOn` (`src/body-cut.js`) puts it where the cut is nearest the eye, and the shutter smears it from where it stood in the picture before. Beside the light of sixteen sharp pictures along the same way it stands some 30 px off on `2222`, at 39 px a picture and the phone's size (`tools/check/sphere3d/what-turns-in-space-is-exposed-by-the-pages-one-rule.mjs` has the cut donut in its list, slowly).

- **The Jets, what is left of his note on black surfaces** (`n-1227-150116`): `∗2223`, `∗2323` and `22∗22` are still emptier than `3333` at the far ends of their Lengths; the flare of `ff`, `22f` and `23f` past its second ring of jets; and sparks that are in the air take another jet's tint as one comes in between others (`src/jet-packets.js` numbers them by a jet's place in the list, and `index` would hold).
- **A spark keeps its number for a second** as a slider brings another piece (found by the reader of the colors of large pieces).
- **Dots of the dial that lead to no center.** The larger dots are the lines that run up to 0.85 units beside the center that the dial is about, and Play follows one within 0.15, or one from a center to the next like it. Along the others it goes straight on by the pixels, and never comes back: with a center in the middle 229 of 2,198 dots, on twenty hyperbolic surfaces (`2345`, `33333`, `234567`, `o33` and their like), and as the surfaces open 198 of 904. (Counted Wed 30 Dec 2026, Hub #661; before that day 296 of 1,096 as they open.) And a dot may stand for a line that runs beside that center, or for one that leads past its next centers and over none. The picture is led over to it as it lies there (`ontoLine`, `src/play-onto.js`), so they go by beside the middle: after late presses by lot, on the surfaces as they open, by 0.12 of a unit on `335` every time, and by more than 0.1 on `2∞∞` in 13 of 166 (0.66 at the most), on `25∞` in 9 of 260 (0.83) and on `222222` in one of 334 (0.31).
- **The finer window under Play.** Two seconds in twenty a picture of `∗642` costs up to half as much again. Since Fri 1 Jan 2027 the window's ink is carried once, by a reading that keeps its edges, with no ribbed line in any of the 29 views of its check, and the whole picture of a zoomed `3333` takes an M4 13 to 15 parts in a hundred less (Hub #687). Open: whether a window that is only to be had for two seconds is worth opening under Play at all.
- **The count of the screen's own losses.** A refresh that the window server missed is booked as half a picture lost whether or not a picture of the page was due in it. At 60 pictures on 120 refreshes about half of them had none, so the number at the top may be twice what the eye can see (`src/vsync.js`, `screen`).
- **Klein's chart lets the mirrors of a corner go by a circle, as if it kept angles**, so by the rim they are a gray mass on both sides of the corner. Both painters would take the room at the place (`radialRoom` with `1/C²` and `1/C`, `src/radial-chart.js`; `apart` in `src/domain-gl-shaders.js`).
- **The mark of a cusp, small ones.** On a phone it costs a moving picture some 2.7 ms in prints that were cheap (the Pebbles of `∞∞∞` 0.8 ms before, 3.5 now). Under a zoom out the dot of a large cusp changes by up to 6.9 % of white in one picture (`23∞` at 1.46 times). And in the first pictures of a visit the cusps of the soft disc keep a dark edge.
- **Another cut of the Pants, pressed in the middle of a flick**, is not in the key of the pictures that the flick is averaged from (`src/chain-gl-kept.js`), so a few pictures could mix two cuts. Read in the source, not seen.
- **`rings`, a print that an address alone opens, changes all over the picture as the painters change on a surface with a cusp**: 1,678 cells of 8 px by up to 16 in a hundred of white (`#k=23i&print=rings&marks=0`, at 1.297 times at an iPad's size). Without a cusp too: on `∗22∗` (`#k=*22*&print=rings&marks=0`, an iPad's size) 3,017 cells change, by up to 72 in CIELAB, all of it the width of the lines.
- **What is lit, the last of it.** The lit lines on the soft disc end before its rim at rest and reach it in motion, so they grow by some 20 px as the picture sets out. The logarithmic, soft and area charts of large surfaces take 3 to 7 ms a picture on the mini under load, where three had been wished for. And in the area chart of `∗552`, `∗248` and `∗642` the lit copies stand on one side of the picture only, for 900 are walked to at the most (`copiesInView`, `src/tc-copies.js`).
- **`closePath()` for each mark in a path of thousands is slow in Chrome in the other painters too**: `markShape` (`src/marks.js`), `src/disc-paint-2d.js`, `src/euclid-draw.js`, `src/sphere-draw.js`, `src/sphere-cube-faces.js`, `src/draw-tiles.js`. It bites where a sharp picture has thousands of marks. And `toScreen` and `toPoint` of the pane reckon the chart anew for each point that they are asked for (`src/disc.js`).

**Done when** each is mended or has a line here that says why not.

### 66. What the trial of a later start on his laptop left

Nearly all the pictures that the default view lost under Play on his laptop (n-1227-202901) were refreshes that the Mac's own window server missed while the card was at work for the page. His screen had 120 refreshes a second then. At 60, on Mon 28 Dec 2026, to begin
each picture some ms later, so that the window server has the card first, did not help, and two other things did: the square that the helper keeps on the screen, and the filter with which Chrome on a Mac shows every picture three refreshes after its frame
(`tools/frame-truth/README.md`; `src/third-refresh.js`, Hub #624; `?opt=mac.third:0` takes it off). At 120 none of the three has been tried by turns. Left:

- **By turns, on his laptop's own panel at 120 refreshes**: the filter on and off, and a start 2, 4 and 6 ms later (`?opt=ahead.wait:4`, `src/ahead.js`). The script for the later start, which goes through its ways by turns, is in that entry of `REQUESTS.md`. It wants the helper, the
  window in front and nobody at the laptop.
- **The filter with the Surface in front** was measured at neither rate.

**Done when** both have been measured, and a later start is the rule on a screen of 120 or its switch is gone, with `test/ahead-wait.test.js`.

### 67. What the structural requests left

Fifteen requests of Sun 13 Dec 2026 left his page on Mon 28 Dec. Seven readers and two skeptics looked in the code for what they had built. This is what nobody has built, or looked into:

- **Four places where the night's walk over the views and the picture do not agree** (r5; the night of 28 Dec, 69 views). A picture not drawn goes untold on `3333` as it opens in the Voronoi under a turn. An empty pane goes untold on `fff`'s Surface in the Scrolls under a zoom. Seven pops are counted among Unfold's copies of `fff` in the Pants as the whole picture is moved. And there is an alarm on `2224`, twelve times in at the rim, left alone. Whether the meter is wrong there or the page, nobody has looked (`tools/meter-net.mjs`).
- **Pictures lost while the card's targets are made** (r8). From 24 to 27 Dec his iPads booked 106 of 1,486 lost pictures to that, his phones 78 of 939 and his laptop 26 of 3,675. Since Tue 15 Dec the label says one thing, that a target was made in that very picture (`fa5ad7b7d`). One place is known, played at an iPad's size on Thu 31 Dec: the first drag of a visit over a flat surface in the Swirls or the Scrolls has the card make 123 MB of targets (`2222`, `442`), for while the marks are on nothing is made ahead there (`marksOverlay` in `warmAtRest`, `src/clocks-view.js`); on `3333` it makes none. For the others: T1 to T12 of `docs/reports/fixes-that-wait/gpu-targets-pools.md`.
- **One record of each frame in the full app** (r4). Each painter files what it drew, and the meters read nothing else. Mini has it (`mini/frame.js`), at his words of Sun 20 Dec: *"One record of each frame, one count, one shutter"*. The plan is whole in `docs/reports/refactor/design/spec-meters.md`.
- **The Clocks and Draw as rows of the pane** (r3): `docs/reports/refactor/README.md`, "What is left".

**Done when** each of these is an item of its own, or built.

### 68. Rows of the board that say built, with a part that is not

Found on Mon 28 Dec 2026, when 330 built rows were read before they left the list that waits for his look. None of them is on his page any more, and he has not named one of them again.

- `n-1214-141312`: in Safari the picture drifts when ∗732's Jets are scrolled quickly. The measuring was built, and the entry says that the complaint stays open. The wheel was smoothed later (Hub #418) and not tried in Safari.
- `n-1214-204726`: on the Pixel 10 the Scrolls of `442` jerk about once a second under Play at ×16. The cause was never found.
- `n-1214-143224`: a mouse on the iPad drags `642` visibly slowly. Only what the telemetry records was changed.
- `n-1212-195231`: `npm run gate:webkit` holds the laptop's frame rate in Safari's engine, and neither the gate nor a night runs it.
- `n-1219-162710`: `src/ghost-model.js` takes the share of a turn, `rotShare`, and its one caller, in `src/fidelity-math.js`, does not hand it over.
- `n-1212-174403`: nothing compares the build that a note was spoken on with the build that was live then.
- `n-1223-110225` and `n-1223-172506`, Mini: `ooo` has no figure that turns, and nobody has asked him whether the marks are large enough away from the middle and the thin mirror lines strong enough.

**Done when** each is mended, or tried and found right.

### 69. The budgets' hands

The tool that holds what a picture asks for to a budget (`tools/perf/budget.mjs`, `data/budgets.json`; `REQUESTS.md`, Mon 28 Dec 2026, the board's r9) has some 540 cells of 6,447 that hold something else than their name says, and none of them says so of itself: a hand that moves nothing passes.

- **Written and never run**, on the branch `claude/req26-l-budget-hands` (`62af5ed31`): the hand comes down where the picture lies on top (on a phone Play's list lies over the middle of the pane), and in Unfold on a phone in the pane.
- A cell in which the hand or Play moves nothing fails, and says so.
- The far views: the ball at 8 times, for nobody comes nearer there; the zoom goes out first where it cannot go in, and it is brought home before Play.
- The marks over the Jets in all 22 charts, in place of the 15 that are the grid's own view once more.
- No Play with the scissors on. The prints of Time + Color from `takesTc` (`src/print-kinds.js`).
- The tool asks for the chart, the tab, the surface and the zoom of an address as it does for the print (`pictureFault`, `tools/lib/pane-ready.mjs`).
- The count of a rest begins while the stage still makes its programs ready: the tool waits until the Pattern has not been drawn for two seconds, and does not ask the stage (`pictured`, `tools/lib/budget.mjs`). So first draws, one in every second picture for a second, are booked as what a shape under the scissors asks for at rest: 2.4 million px and 16 thousand corners a picture on `2222` in the Chain, 14 thousand corners on `23∞` in the Weave (Thu 31 Dec 2026, Hub #685).
- The budgets hold no exposed picture of the Jets in the plane and in the hyperbolic plane under a hand (Hub #691): their drags and zooms have one moment or none there (`moments` in `data/budgets.json`), where the balls' have 15 to 41, for the tool moves a view before its shutter's programs have come. What an exposure asks for can grow there unseen. Done when a count waits for them.
- The night does not call the tool yet (`tools/jerk-daily/lab/mini-lab.sh`; forty minutes of the mini).

**Done when** the tool fails on a cell in which nothing moves, no cell of the list does, no first draw is counted into a rest, and the whole list has been counted anew on the live build.

### 70. What the budgets found dear

By the first count of all 1,332 views (Mon 28 Dec 2026, `data/budgets.json`), on the mini. The opening view takes 1.5 ms of script and 9 of the card under Play.

- **Draw under a hand and under Play takes the script twelve to sixty times that.** On `3333` a picture runs 29 million lines of script in the disc and 54 million in the soft one, where nine in ten of all pictures stay under 1.2 million. With a few strokes it is not they that cost but the tile that the copies are laid from: at every picture its mesh is laid for each copy (`layTile`, `src/draw-tile.js`), and it is thrown away where it serves too few of them (`3333`, `2345`, `∞∞∞`; `src/draw-tiles.js`), or kept with ten times the corners that the strokes have (`22222`, `o3`). A picture of a drag over three strokes on these five, at a laptop's size, takes 71 to 111 ms of an old Intel Mac's processor, and 23 to 32 with the tiles off (played in Node on Thu 31 Dec 2026).
- **A ball that a finger or Play turns** is traced anew in every picture: on a phone 3,200 to 13,600 calls of the canvas on the round maps and 20,000 to 36,000 on the stereographic one, which are a ball's dearest pictures since Wed 30 Dec 2026 (`smoothRun`, `src/clocks-outline.js`; a slide of the flat maps asks a hundredth of what it did). A laptop lays the scrolls on the card there. Whether a phone's card may is a question for the Pixel 10: script and card of such a drag, both ways. Done when it is measured there.
- **The Swirls at rest trace what every front swept, in each picture**: 6,500 to 19,000 calls on the maps of a ball on the laptop (`paintSlices`, `src/clocks-paint.js`). Done when only the last rungs before a front are traced.
- **Draw's own ink at rest** is laid point by point: up to 47,000 calls (the equal-area disc of `3333`, Lee's and Peirce's maps on the laptop). Its card allots 284 MB in a drag of a disc on the laptop and 200 MB in a zoom of `23∞` on the iPad.
- **The budgets of a fast drag in the hyperbolic plane go by the machine that counted them** (Wed 30 Dec 2026). They were counted on the mini: 7 passes a picture on `3333` in the Chain, on Klein's disc. A lab machine and one of Google's count 10 to 12, on the very commit that made the budgets too (`4caaf859a`), so no change of the page is behind it. What is missing in the mini's count is the average of a flick over the pictures before it (`src/chain-gl-kept.js`). The way is there on an M4, where its cost was measured on 28 December, so its programs were most likely not made yet as the count began (`ready`, `tools/lib/budget.mjs`). Until then a drag is over its budget on every machine but the one that set it, and a drag that got dearer would not be told from that. Done when a count waits for it, and is one on both.
- **A thin line or a small mark that goes fast loses its light to the canvas's 255 steps** (`fillSmears`, `src/smear.js`), as a rim did until Wed 30 Dec 2026: each height of its smear shows less than one of them, and is rounded to nothing. For a rim, a band's edges and a ring no more heights than steps of light mended it, one expression; for lines and marks that changes most pictures of a motion by a few of 255 by day. Done when a fast thing is as pale as its average, and never gone.
- **On an iPad a zoom of `ff`'s ring has 34 grids made in 104 pictures** (68 MB; `fitGrid`). Done when it has as few as the discs, four or five.
- **Draw on the inverted plane is the dearest view there is**: on a phone a picture at rest takes 198 passes and 39 million lines of script, under two fingers some 100 draws, where Riemann's sphere has 11 to 15 (Hub #691). At the desktop's size it has no budget, for the tool is not through with it after two minutes (`pattern/632/inverted/draw`). Done when it costs no more than on Riemann's sphere.
- **Under Play on Mercator's strip the marks of the resting picture can stay where they were, sharp, over the sheet that slides, for as long as it goes on** (`532` in the Chain with its marks, an iPad's page, after Play on Lee's triangle in the same visit): in four visits of thirteen on one machine, in none of twelve without Lee's triangle before, and on another machine in none. Done when it comes in none of twenty visits.
- **Programs that are made while a picture moves**: Draw on 23∞ at a zoom and the Jets of `fff` under Play at the iPad's size, Draw on `∗442` and on Riemann's sphere at the phone's.
- **The Surface and Unfold in the Jets send 17 MB to the card at every picture, at rest too** (`upload`, `src/gl3-torus-tile.js`): the print is painted on a canvas and handed over whole.

**Done when** no view of Draw takes more than 8 ms of script on the mini, and each of the others is mended or has a line here that says why not.

### 71. Small ones of 28 December

Met while the generators were made larger (`REQUESTS.md`, n-1228-121802), and older than that:

- **By day the foot of the half-plane flashes lighter as a hand comes down in the Rings of a surface with a cusp** (`print=rings`, which an address alone opens), by 26 of a hundred in the worst row of `23∞` and by 23 on `∞∞∞`: a lobe comes down there bare, so the ground cannot have the print's light. Everywhere else no more than 14 of a hundred are left since Wed 30 Dec 2026, of up to 50 before (Hub #662). Done when their borders have a law of their own there, as the other prints' lines have (`smallOf`, `src/chain-gl-rim.js`; `uThin`, `src/chain-gl-shaders.js`, is 0 for the Rings), and the browser's check of the foot has `23∞`.
- **By night the Rings of `23∞` in the half-plane are darker under a hand than their own light**, in the last three pixels over the rim: 18 of a hundred for 27.
- **By day the mirrors of `∗237` go out at the foot of the half-plane as a hand comes down**, by 8 of a hundred in the worst row: the folding painter lets a line go from 9 px to the plane's unit down (`uLineInk`, `src/domain-gl-shaders.js`), and the strands' painter only draws it thinner (`uLineRoom`, `src/chain-gl-shaders.js`). Done when both have one law.
- **The glides on Riemann's sphere and the projective disc keep one width on the 2D canvas** (`src/euclid-draw.js`, `crosses`), where the card narrows them. Seen in the first picture of a visit alone. Their dashes would begin anew at every step of the width.
- **Below 0.8 of the zoom the marks on Klein's disc are pressed toward the rim** in the prints that the folding painter draws, and round in the Weave and the Quotient, at rest and under a hand alike (`marksLook`, `src/domain-cell.js`). Done when all prints have them round.
- **A lit glide has no line by the rim** (some 13 px): the pattern leaves its lines out, and the overlay's copies go out where a step is 13 to 4 px. Done when the pattern lays them in the yellow as it does the mirrors (`src/gen-omit.js`), and the overlay leaves its own dashes away there and keeps the arrowheads.
- **The Swirls and Draw stand still for a tenth of a second as Unfold ends, and are seen twice for 0.3 s**, there and back, as the flows were until Wed 30 Dec 2026: their marks are on unless he puts them away. Done when their marks alone come up, as over a flow (`flows`, `src/page-loop.js`; `data-rises`, `src/page.css`): on the plane those are on `#c2` by themselves, but in the hyperbolic plane one painter has the mirrors in one canvas with the scrolls (`src/clocks-fold-gl.js`).
- **The picture in which the way back from Unfold's end begins takes longer, once**: the Pattern is drawn a second time and goes to the stage by way of a 2D canvas as large (`keepLast`, `src/gl3.js`). On a lab machine 6 to 54 ms in all at a laptop's window, 3 to 15 before; 6 to 25 at an iPad's, 3 to 12 before; 4 to 9 at a phone's, 3 to 8 before. Done when that picture is no longer than the next one.
- **To measure on his phone:** what a closed shape takes as it asks which side its ink is on (`src/ink-side.js`), once as it comes into sight in the Swirls, the Scrolls or Draw: 2 to 5 ms of script on a Mac where it stays, and 5 to 30 where it turns (Wed 30 Dec 2026).

**Done when** each is mended, or tried and found right.

### 72. What the night of 28 December found and left

- **On the three maps of a ball the two apps go otherwise**: the full app slides the map, and Mini turns the ball under it. So their dots differ there.
- **The line of a funnel's cuff is shaded over all of its side.** On the band `ff`'s two cuffs cost as much as their tints, 15 million pixels a frame of 63 under Play, for two lines of 2 px; on the strip half of that. A thin box about the line would do (`FUNNEL_VS`, which both share, `src/chain-gl-shaders.js`; `drawFunnelCuffsLayer`).
- **The Jets far off the line of the geodesic strip** have texels of 2.3 to 2.6 px of height on the laptop where their fine window ends, of 3.8 to 4 in three colors, of 3.6 to 4.4 on a phone, and of 3.4 on an iPad, where the piece's own ink is the finer and no window opens at home, since that window lies over one round of the picture alone (Tue 29 Dec 2026; they had 4.2 to 4.5 on the laptop, and up to 8.5 on a phone). It still lies on the band. With rows spaced as the strip has them, as many as now, a texel would be an even one everywhere; the solver and its walls would have to know two scales.
- **Each place of a flat piece is still found once for every costless copy in its cell**, where time turns round (Hub #669). Found once and laid at its copies, a picture of `∗442` took 3.4 ms of an NVIDIA T4 where this one took 5.9, in a run while others used the card too. But the copies in the picture differ from one another, 0.3 to 1.9 % of the places by more than 2 of 255 and a few by up to 69, for the solver's grid is not symmetric. So the picture would change by as much. Done when all copies may show one of them.
- **A zoom's window over a film still has pictures for an ink of its own** (Hub #686), two as large as the one that the film needs: 3,584 texels a side on his laptop, 206 MB. Done when they are made as the programs of that ink are now, where somebody sees it.
- **The first picture of a view whose film is kept waits for the programs of the fluid's own ink** (Hub #686), which nobody sees for as long as the film is whole. Not looked at.
- **The second go of that walk reads the kept picture once more**, which the first had read (`inTwoGoes`, `src/fluid-turn-gl.js`): 0.35 to 0.4 ms of the T4 at the laptop's size. To hand it on would take one more picture as large as a layer. Done when that is tried.
- **To read in the telemetry: his view of `2∗2` at 1.52 on his laptop.** A late card has none of the ball's steps to put off any more under a zoom. Since the release of Tue 29 Dec 2026, 04:25, it gets a softer picture when it is late, his laptop's too (`73c8f51c9`; `SOFTER`, `src/plan-late.js`), and how this view does since is not read. The view takes the mini 8.2 ms a frame for 7.2, and on a late card 8.3 for 6.9. In the telemetry of Mon 28 Dec 2026, 15:37, his own card took 8 to 11.5 ms in the middle there for most of a minute, with the ball's ink in one picture of two to five, and lost none. Done when the telemetry of the new build has that view on his laptop with no more skips than build `0136016` had, 69 in 10,150 pictures, 57 of them within ten seconds at 15:38 and none in that minute, or when the step costs less (the next line).
- **The ball's ink is carried at all 3.5 million texels of its cube in every step, seen or not**: 1.7 to 2 ms on the mini's M4, on every ball in the Jets. The spots of ink, the other half of the step, are worked out in the piece and a rim about it since Tue 29 Dec 2026. Two ways to have more of it for less. (1) That rim goes by the fastest flow there may be, 28 a second, and is 0.52 wide on the globe at 60 pictures a second and 0.91 on the stereographic chart, the radius of the ball being 1. What a step really carries ink is 0.5 to 1.3 of a spot's radius. If the card knew the flow's own speed the rim would be a small part of that, and `2∗2`, whose piece is an eighth of the ball, would gain too. (2) A texel comes from the ball's one piece and never from its own ink of before (`foldDyeSetupGLSL`, `src/fluid-sphere-step-shaders.js`). So what nobody sees can wait, the back of a globe, what a window hides, what lies outside of the picture, or be read from home as it was a step ago. Two things stand in the way: the window of finer ink reads the ball's ink beneath it at every step (`uAnchorParent`), and the first picture of a hand's motion needs what it brings into sight. Done when his view takes the mini no longer than it did with the ball at half pace, 7.0 ms in the mean of twelve frames.
- **To read in the telemetry: the Pixel 10's visits with a ball in the Jets after the release of Hub #684** (Thu 31 Dec 2026): steps of the flow in a picture (0.50 before, 1 wanted; 0.50 still where time runs backwards, whose picture goes by the clock), and lost pictures of 1,000, at rest (6.3 before) and under a finger (22.8). If it loses more, let the ink go on in every picture and solve the flow in every second, as at a cusp (`setStagger`, `src/fluid-gl-cusps.js`): tried that day, 1.17 million texels of the step in a picture of `432`, where this takes 1.51 and the old way took 0.98, and no dearer picture. How even it looks was not measured.
- **A tablet at the second quality under a quick finger, and every card at the third, put off every second step of the flow still**, and so does a phone with a weak card (`mobile_low`), which is always there (`stepCadence`, `src/plan-fluid-sphere.js`; `motionGatesNext`, `src/plan-fluid-step.js`).
- **On a tablet the ball's picture beside its window is drawn from 512 texels a side and by the plain filter** (seen less since Hub #683: a tablet's window has all of the picture wherever there is one), from 768 and by the sharp one without a window (`sphereParentUnderChild`, `src/plan-fluid-render.js`): there too the window was taken to hide it. In his view on an iPad's page of 760 by 500 it is 3 % less sharp for it, at the iPad's own size not measured. Done when it is as sharp beside the window as without one, or the M1 has no time for it.
- **`∗238c` can go for good** (`color-sym.js`'s slots, `star238cWallSwapsFromMats` and `advanceStar238cPerm` in `tree.js`, `colorPerm` and `dp=` through the model, the address and the open hand, mode 1 in the fluid's shaders, `uColorSym` in the folding painter), once `∗238` shows its picture under Time + Color. The old name then leads to `k=*238&tc=p3.012.210.021&each=c012`, and `dp=` to `copy=`: of slot s the color is [1, 2, 0][s], and the copy's word is that map, dp, and the map back.
- **From about 5 times on the full app keeps a strip's line and a rosette's point in its pane**, and Orbiflow Mini does not: a place far beside them is not kept by M and "Full" (16 of 42 strips at 6 times; up to 573 px at 8).
- **A plain plane (`.`) that was slid** opens up to 510 px off on Riemann's sphere after M and "Full": no word of a link says that slide.
- **From the Jets M may give Orbiflow Mini all inks changed for one another after a cut** (Wed 30 Dec 2026, Hub #675): under laws that turn time round after 2 of 168 first cuts by lot, 6 of 72 second and 3 of 24 third ones; under plain colors in 1 of 61 chains. Each cell has the right ink beside the next. Which ink is the first is lost where the middle of the new piece lies on a wall of the old one. From the Swirls, which keep their places after a cut (`src/scroll-frame.js`), it was one of 219, on the typed `oo7∗22`. The page keeps what each jet has (`tc.each`, `src/jet-copies.js`), and `tcTextOn` (`src/tc-kernel.js`) does not ask it. Done when no such cut changes them.
- **After several cuts M may open another place** (the same day): 22 of 1,293 by lot, on `oooo`, `222222∞`, `o22222`, `2222×` and names with handles and mirrors. The cuts are not found again on the surface as it opens (`cutAs`, `src/mini-shape.js`). Of two that are as long as one another it takes the one that leaves the fewest sliders to be taken back, and tries eight ways; more of them do not help. Done when it finds them all.
- **Play's way goes to Mini by its number while Play rests** (`dir=slide.1`, `src/mini-link.js`), so where the two apps list other generators, or a Length is drawn out, another way may be the chosen one there. While Play goes the link has the way itself. Done when it has it at rest too.
- **One jet of `2222222` has the other ink in Mini** (`tc=c2.1.0.1.0.0.0`), though 400 places of 400 have the same ink by their cell: the two apps count that jet to two neighboring cells. Done when both count it to one.
- **`test/mini-view.browser.mjs`, "Play and its card"**, waits for a key by the name "Pace 8" and fails on main.
- **Under Advance the opening view could do with one copy of its surface where it has two**, and be as fine as a view with nothing on. On `∗642` with half a period and one color on, the two copies are alike but for whole beats, which the rule makes colors. The values that differ by whole beats alone are one class; `carryOver` and `copy=` need the offsets as they were said. (`REQUESTS.md`, the entry of Mon 28 Dec 2026, 18:27.)
- **In the tab Coupled a press can give a row above the pressed one a chip more**, and on the laptop and the iPad a line more, by which the pressed row goes down by 22 px (5,544 of 625,045 presses, all from states in which both halves were set apart). Its place could be kept from the start, for a taller card. And on a phone a press on another count of colors makes the sheet taller under the finger, by up to 43 px on the Pixel 10 and 91 on the Pixel 9, as before the tab was there: the sheet could keep the room of the tallest count, or the row of the counts could stand at its foot.
- **On a flow that is stopped the first drag of a visit has no blur, on a card that never met the page** (or whose shaders a release has changed). What a motion is drawn with comes by itself after sixty pictures (`bringOwed`, `src/fluid-gl-compile.js`), and a stopped flow draws none. Done when a page that rests makes them at rest, for whoever was here before. (With the flow going it has its blur since Tue 29 Dec 2026: `REQUESTS.md`, that entry.)

- **What the readers of the strands' one color found beside it** (Tue 29 Dec 2026, Hub #627), all of it older. On `2222` the two sides of the glued border differ over 2.35 % of its length in the Voronoi and over 1.11 % in the Drops; on every other surface that was asked they agree to half a percent. The Weave's band round the neck of a crown has a wavy, notched edge, on `333∗∞` and `o∗∞`.
- **As Unfold passes the middle of the fold in the Weave of a ball or a flat surface, the picture in the Pattern's colors is painted and sent to the card in that very frame** (`src/torus-print.js`, `wear`): 9 to 16 ms of the thread on the busy mini, where the frames about it take 3 to 5. On the card there is room for two by then (`recolour`, `src/gl3.js`). Painted ahead, while the shape rests or begins to open, the change itself would cost nothing. In WebKit, where each such picture is dearest, nobody has measured it.

- **The outer part of the inverted plane is soft in the Jets**, and so is the projective disc from near by. On his laptop, in his own views of Tue 29 Dec 2026: 2.0 px of the screen to a texel of ink on [`∗442`](https://yaroslavvb.github.io/orbiflow/#k=*442&chart=inverted&print=jets&tc=c2.1.0.0_t2.r0.0.0&v=-2_0_0&ball=0.999999_0.0000044_-0.0014253_0.0001451&z=1.751&pan=-0.2133567_-0.0049849&at=k2) (1.1 without its reversal), 9.7 at the corners of [`2∗22`](https://yaroslavvb.github.io/orbiflow/#k=2*22&e=2&chart=inverted&print=jets&v=1.4092602_-3.5146765_0&z=0.923&dec=0) (8.6 without one), and 3.2 on `2∗22` in the projective disc at 5.7 times. There the plane grows with the square of the distance from the middle, so what is seen large is a disc of the plane one or two pieces wide, and one far smaller spot in it is seen the largest. The window of finer ink lies on the plane, a square with its texels evenly spaced (`placeRiemannWindow`, `src/fluid-display-flat-child.js`): over such a disc it is no finer than the piece's own ink, 1,024 a side. A window in the picture's own chart, w = 1/z, would have a texel to a pixel all over, as the hyperbolic one has on the band and in the half-plane (`WIN_BAND`, `WIN_UHP`, `src/fluid-hyp-zoom-shaders.js`); under a reversal it would show the film as it does, whose pictures are the bound then (2,048 a side). Tried that day and dropped: the window's `steepen` in the display itself, where a texel is wider than a pixel. At 2.0 nothing changed that one sees, and at 9 the blur gave way to teeth and ripples.
- **The first pictures on two charts of the plane** (Tue 29 Dec 2026), what is left since Hub #680, in thousandths of the picture that differ. The canvas, which paints until the card has its programs, lays the largest copies up to so many points, and the print's mean past them (`thinned`, `src/euclid-draw.js`). So the outermost 10 px of the projective disc are that mean on `∗632` and `∗442` (77 in the Pebbles of `∗632`), and at eight times the middle third of the inverted plane is (up to 350).
  A way that costs no more: a copy of 3 px is laid there with all of its 72 points and more, where the painter of the round charts takes every eighth (`strideOf`, `src/paint-2d.js`), so as many points would reach several times as many copies. By day the thin bands of a Weave are darker by the projective disc's rim (57), and the dark edges on a ball (29). A ball's bands have corners at eight times (16).
  Of the prints that a link alone opens the Ripples leave rings out (`ringStep`, `src/paint-2d.js`; 269), and by day the lines round a Pinwheel's cell are darker (60). (The bands on the inverted plane grow with the chart from the first picture on since Thu 31 Dec 2026.) Done when nothing changes there after the first picture.
- **In the tab Coupled of Time + Color an arrow key stops at a hidden place** (Tue 29 Dec 2026, read in the code). Once a press has taken the chip that is no pair, its empty place is still among the keys that the arrows go along (`src/tc-ui.js`, the list `items` of the key handler), and Left from the first chip or Right from the last does nothing. The buttons alone should be in that list.
- **On Riemann's sphere the lit dot of Play is an angle of the plane.** After a hand has rolled the ball the picture goes another way over the screen than the dot and the arrow say, on `442` at 76 degrees for 90, and a dot that is pressed then sends it another way too, at 67 for 45 (`pathNow`, `src/play-carry.js`; `onPlane`, `src/play-way-angle.js`). An angle is told from the ball there at his note of Mon 14 Dec 2026, 21:38, and in Orbiflow Mini too. Whether the dot and the arrow shall show where that goes on the screen is his: in `DESIGN_PRINCIPLES.md`, "His to decide".
- **Orbiflow Mini goes along a way at one pace**, so where two distances take turns, as on `∗532` and `∗732`, only the first center comes on its time: the second one comes 11.0 s after it on `∗532` and 9.9 on `∗732`, not 6 (`lapse`, `mini/play/course.js`; `waysOf`, `mini/play/ways.js`). In the full app the pace goes by the place since Wed 30 Dec 2026 (`src/play-tempo.js`).
- **Mini's dial has dots on `22×` and `22∗`, near 63 and 45 degrees, that the full app's has not** (`waysOf`, `mini/play/ways.js`), so "Full" goes straight on from those. Done when the two dials have the same dots there.
- **After a flick on the hyperbolic plane a ride that had gone by the pixels goes on so, although the line that it comes on leads from center to center**: 45 rides of 45 on eight surfaces (`3333`, `732`, `22222`, `oo` and four more), each of them in step once its address is opened; the 111 that had kept the beat before the flick kept it. After a hand near a cusp it is so now and then (13 of 440 by lot, Thu 31 Dec 2026). The flick's part is on purpose: to tell the legs of the new line took one picture in ten 70 ms, and Play went on 1.8 times as fast (`keepStep`, `src/play-legs.js`). Done when they are told between pictures, and the pace goes over to theirs by and by.
- **Where Play goes round a funnel or a cusp by itself, it may take a line that lies far aside, and keep the beat along it.** The middle of the picture goes many times as fast then: on `∞∞∞∞` at speed 8, along a line 2.9 units aside, by 283 px from one picture to the next on the disc, where its own pace is 33, by 258 in the logarithmic view and by 567 in Klein's. It was left, for at speed 1 and by old links nothing was to change. Where a hand has bent Play into such a line, that is gone along by the pixels (`freeFar`, `src/play-legs.js`).
- **A ball's turn about a point that stands exactly on its rim** goes the other way round once its address is opened (`223`, `224`, `2∗3`, `2∗4`; five of 32,000 addresses by lot). Both ends of its axis are as near to the middle then, and a last digit takes the one or the other (`pickOrbitTarget`, `src/play-way-near.js`): so the page finds its own way there and writes no word of it (`pathTold`, `src/play-controller.js`). Done when the address says the way at such a tie.
- **On the hyperbolic plane a dot that is pressed while a second finger holds the picture** goes straight on in two cases of five, for its angle is none of the dial's once that finger has let go. Done when it leads to the next center, as on a plane.
- **A dot that is pressed late moves the picture fast where the centers lie far apart**, for the next one is to come on its beat: at speed 1 by up to 26 px from one picture to the next, at speed 4 by up to 68 (`3333`, `234567`), where Play itself goes by 10 to 19 (`MOST`, `LEAST` and `SPEED`, `src/play-onto.js`).
- **Round a mirror's corner at infinity Play does not go** (Hub #689; so it was before). On `∗23∞`, `∗∞∞∞`, `22∗∞`, `o∗∞` and `333∗∞` Play's list has the Horocycle of ∗∞ and lights its curve; on the disc Play goes along the page's own shortest line, with that name lit (`lineOfHoro`, `src/play-way-line.js`, asks `cuspNear`, which knows the cone points alone; `horoAt`, `src/play-way-matrix.js`, knows the corners). Done when Play goes round it.
- **The cut that Play's list has on `of`, `off` and `o∗∞` is one line from one place and another from the next** (Hub #689; on `o∗23` too, and on `offf` after a cut): `cutLineNear`, `src/play-way-near.js`, takes a line that has no cut's number for any cut's. Done when `dir=cut.1` is one line.
- **A glide that a swipe has led Play off on a plane goes on by the glide's pace, and its address opens by the pixels** (Hub #689): on `××` 3.5 times as fast. Done when the two are one.
- **On `oooo` two handles, and on `ooooooo` all of them, have other numbers in Orbiflow Mini** (Hub #689), so a link from there lights no name since 31 December, and lit the wrong one before. And Mini's way `turn` of `×`, `2×` and `3×` is no word of the full app: such a link opens with no way chosen. Done when a link goes both ways.
- **On the hyperbolic plane one ride in eight that a swipe has led off a named way opens again at another pace**, mostly half of it (63 of 505; Hub #689, so it was before): the line that the swipe has led Play onto does not take its glide's length (`takeSwipedLine`, `src/play-resync.js`). To mend it changes how Play goes. Done when the two are one.
- **The picture in which a swipe comes to rest on a hyperbolic surface takes 10 to 130 ms of script where Play finds its new line** (`widerWeave`, `src/play-weave.js`; Hub #689), seen in plain Node alone and older than that. Done when a browser says that it is so, and the search is made ahead.
- **A long closed line is not always found again from an address**: one address in 250 (`642`, `337`, `238`, `22∗∞`) opens on the right line, along which Play goes on by the pixels, out of step (`closedLineAt`, `src/play-told.js`). Done when none does.

**Done when** each is mended, or tried and found right.
- **On a tube's ring a line of the pen that goes round is kept as two or three** (`roomFor`, `src/ring-copies.js`): past ten units its steps have no digits left. Done when it may go on by copies of its own.
- **`print=kagome` on `22f` shows no band, on any view**, and none on the 32 hyperbolic surfaces of the catalogue that have no Length (`∗642`, `237`, `23∞` and their like; `kagomeStaticStatus`, `src/weaving.js`): the marks stand alone there on the bare ground. A link alone brings it. Done when it is the Weave there, as on `ff`.
- **Past a Length of 6.84 the Jets of `ff` and `f∗` have no colors and no offsets in time**, and past 3.42 no time reversal on `ff`, nor on `f∗` unless its slide leaves time as it is or does just what its mirror does: the fluid's grid does not hold the piece with its funnels (`kernelDomainH`, `src/fluid-domain-kernel.js`), and the page says so. The other prints have their colors at every Length since Wed 30 Dec 2026 (Hub #662). Done when the Jets have them up to the slider's end, 7.
- **In colors or times the ball in the middle of `22f` flickers under the Length's slider, and two on the waist of `f×` change theirs at 1.4**, on every chart. All sliders of the hyperbolic surfaces were gone through, 873 with their assignments, the surface standing at each of their Lengths, and no other ball does. On `22f` the nozzle of the funnel is told to stand in the one copy at most Lengths and in the other at one in seven, scattered singly between .6 and 4, while its feature's own copy is told as the same both times (`homeward`, `src/jet-copies.js`; the frame that is nearest to the middle, `createAnchorWalk`, `src/jet-anchors-hyp.js`): two images of its line are as near, and rounding takes the one or the other. On `f×` no nozzle has a copy of its own (`homesOf`, `src/jet-anchors.js`: none on a tube), and a wall of the piece passes over the two. Done when a slider drawn in steps of .01 changes the color of no ball on the four tubes.
- **In three colors a short `ff` is dark from half way out in its funnels** (its piece is three copies there, and the ink ends where their grid does), and has its ink there at a stroke as the slider passes a Length of 2.28, where the walls carry the colors.

### 73. What nozzles of 0.8 left (29 December)

Found while the Jets were given nozzles of 0.8 to open with (`REQUESTS.md`, p-7b38f420-1229-1106), and as what they left was mended on Wed 30 December (Hub #655, both apps).

- **Three nozzles stand near an image across a mirror and are no plume with it**: the middle one of `∗∗` (1.64 of its radii from the mirror), the dot of `∗6•` (1.61) and the corner at infinity of `∗23∞` (1.54). Of the 868 nozzles on the 148 surfaces no other has an image as near as 1.9 without being one plume with it. As its flash begins a dark line stands between the two, at 1 as at 0.8, where it is a little wider; a seventh of the round on they are one. They stand where the shape of the surface puts them, so a rule by their distance has to come in by degrees, or it leaps under a slider; and with two mirrors about as near it has to add up both.
- **In Orbiflow Mini one ball of `ooooooo` keeps a straight edge at a wall when it is largest.** A texel of the flow is three radii of a jet long by the far corner, so the fluid is not the same on both sides of that wall. A finer grid would be another fluid, for the texel is what makes it thick.
- **On the ball `∗` the full app has thin streams at small sizes**, for its nozzles go straight to the mirror. In Orbiflow Mini they go back along the jet's own line since Wed 30 Dec 2026 (`fromNozzle`, `mini/prints/jets/stream.js`).
- **In Orbiflow Mini a thread of ink that is thinner than a texel can flash between two streams**, for the walk back to the kept sheet hits it in one picture and misses it in the next. The film of a graphics chip is its own, so it shows on one and not on another: `225&tc=t2.0.r1` at 0.3 has 27 such squares in a period on a small Intel chip (42 before 30 December) and none on an NVIDIA card. With twice as many texels each way they are gone, which would cost a picture four times the ink (`inkSize`, `mini/prints/jets/ink.js`).
- **In Orbiflow Mini ink loses its strength in steps at sizes between a thin stream and a ball**, one to each sheet that is kept, six times a second along a stream: 1 % at 0.5, 3 % at 0.8 and 4 % at 0.9, where at 1 it falls by a third of that with every stretch of time (`over` and `left`, `mini/prints/jets/stream.js`). Close up a broad stream has faint terraces at 0.8. Done when it falls as evenly at every size as at 1.
- **On two typed names, `(99)(50)f` and `(99)2fi`, a wind by the far corner of Orbiflow Mini's Jets never stops**, though the jets do.
- **A stopped picture whose time turns round runs six to nine seconds before it has the new size.** The solve lays its ink by 48 walks over the film while the clock stands (`TURN_WALKS`, `src/tc-turn.js`); `growOn` (`src/fluid-step.js`) could do the same, with no motion. Done when a stopped `∗442` with a time reversal has the new size within a second.
- **As a flash begins, a mouth in a zoom's window has a pale ring for a picture or two** where a page gets some twelve pictures a second, at every size and before this too: the nozzle grows, and the ribbon takes its new rim for laid (`had`, `zStreamInk`, `src/stream-ink.js`, asks the last step's cover by the line of now). `333` at 3 times, its blue mouths, 9.5 s in, with steps of a twelfth of a second. Done when the ring is whole in the first picture.
- **Close up on `∗2223` a dark eye with a pale rim stands beside each mouth while its flash goes on**, and in the first seconds the whole star of its corner of order 3 is hollow, at 0.8 alone: the piece's own ink is bright there, and so is a window at the full size. At 8 times a window has 0.89 of the piece's light, before this 0.84, at the full size 1.00; on 22 other surfaces it is within 0.04 of the full size's. The whirl passes just outside the ribbon's line. A line wholly like the piece's own fills it (`alike`, `src/stream-ink.js`; tried: half the way does not, seven tenths not wholly), but at 0.8 such a ribbon is up to a fifth wider than at the full size, so it would widen while the slider goes down. Done when those eyes are as light as at the full size and a ribbon still narrows all the way.
- **As a zoom's window opens on the plane or the disc the piece's own flow becomes another one**, for its pressure is asked fewer rounds from then on; not on the ball. A view as lively as `23∞` goes another way from there. Done when it goes on as it was, or when that is found right.
- **A picture that was stopped in its first six seconds ends at another moment after a pull of the nozzles' slider**: its clock goes back by six seconds for it to grow on, and no farther than to nought (`goBack`, `src/fluid-step.js`). `∗442` stopped at 3.3 s stands at 6.0 s after it; so before this too. Done when it ends where it stood.

**Done when** each is mended, or tried and found right.

### 74. Small ones of the evening of 29 December

- **Orbiflow Mini does not say that the Mac was busy**, neither in its note nor in its reports (`hear`, `mini/meter/screen.js`; `mini/meter/telemetry.js`). It ignores the helper's word `{"t":"mac","compositor":S}`. The collector takes it from an episode whose `diagnostics.loadContext` has `v: 1` and a `cpuStatus`, "unsupported" for one that does not ask. Done when a visit of Mini under a compositor at .8 says so in both.
- **The daily page does not read `compositor`** (`slimLoad`, `tools/jerk-daily/lib/load-context.mjs`), so a day like Tue 29 Dec 2026 counts against the page there. That file is device code: a change of it waits for his approval of the lab.
- **The agents' hotspots do not know a busy Mac** (`assessMachineLoad`, `collector/src/load-context.js`, and its copy in `tools/jerk-daily/lib/load-context.mjs`). The line at the head of the report and each episode say it. Done when a view whose skips are all a busy Mac's stands apart from those that are the page's, as the views under high CPU pressure do.
- **The bands x∗2∞ and x∗∞∞ still have teeth by the mouth of their open end** (Tue 29 Dec 2026, Hub #640): laid out like the others they turned over along the sliders, by up to a tenth.

**Done when** each is mended, or tried and found right.

### 75. The running Jets on the Surface are still over 2 px to one on 18 of 99 hyperbolic surfaces, on four flat ones and seven balls

Measured on Wed 30 Dec 2026 over the catalogue at his laptop's window, on a card of the first class in Chrome, once the ink lay where the picture does and the picture was as long as what is read of it (Hub #660). Until then they were 59 hyperbolic ones, nine flat ones and five balls, the flat ones and the balls counted without their ink. What is left, by what it should give:

1. **A ball's ink**: `226` 6.5 px, `532` 4.8, `225` 4.7, `432` 3.7, `3∗2` 2.8, `332` 2.6 and `223` 2.1, while the picture of `226` has 2.9. The ink is a cube of 768 cells a face for all copies of the piece, and the shape reads one copy. A grid over one piece, as the flat and the hyperbolic surfaces have, would give `226` one that is two to three times as fine from as many cells. A window of finer ink is there only where it has the whole sheet and is finer than the cube: on `532`, `432`, `332`, `3∗2` and their mirrors (`computeSphereChildPlan`, `src/fluid-child-plan.js`).
2. **Many handles, three cross-caps**: `ooooooo` 8.8, `×××` 3.4 and `oooo` 2.5, by their picture: its four million pixels go over all of them. Two pictures from one step of the flow would serve these.
3. **Ten more, most of them by their picture too**: `23∞` 3.2, for its long horn, `23×` 2.5, and `o∞∞∞`, `o2`, `24∞`, `o22`, `o∞`, `25∞`, `26∞` and `23∗` 2.0 to 2.3. A second picture for the horn of `23∞` was reckoned, and gives it no more than one picture as long as the horn: 2.9 px for 2.8 (the head of `src/coat-place.js`).
4. **A funnel**: `22f` 3.4, `23f` 2.5, `222f` 2.3 and `f×` 2.2, by their ink: the funnel takes most of the grid's box. (`f×` and `23f` have a window over that, as wide as it was, on each level of the quality.) `22∗∞`, which has no funnel, has 3.6 by its ink as well.
5. **Flat**: `∞×` 3.0, `××` and `632` 2.7, `3∗3` 2.1, by the ink of their window: it is a square with 3,584 texels to a side, as wide as the longer side of what is read and as much again as the next nozzles need, and most of it lies beside a sheet that is three times as long as wide. One as long and as high as the picture would be finer (`placeFlatWindow`, `src/fluid-display-flat-child.js`). Or the sheet could be read off the nearest copies, as the hyperbolic ones are, and would lie closer together.

Beside it:

- **A still print on `ff`, `f∗` and `f×` is read off one picture, 3.3 px of the screen to one on `ff` and 4.7 on `f∗`.** The sharp ones can be had for them (`src/fine-pictures.js`), once the rings of such a print are as wide on the surface in every picture as other lines are (`penOf`); today they are some three px of whatever picture they are drawn in.
- **With the scissors on the shape is as coarse as it was.** It is read off the small Pattern's own picture there, which has the whole disc in it, about the Pattern's middle (`src/torus-print.js`): on Tue 29 Dec 2026 `oo` had 2.9 px of the screen to one so, `ooo` 4.4 and `oooo` 12.4. Only the top line is another since Wed 30 Dec: it goes by the coarser of the two in sight (`withShape`, `src/surface-quality.js`). (That is of a flow that runs, and of a ball. Any other shape has sharp pictures of its own there while its print stands, and keeps them on since Thu 31 Dec 2026: Hub #685.)
- **A press of the scissors or of the Pattern's tab lays the jets out anew for the other piece.** On `237`, on a busy machine with an NVIDIA T4, the picture of the press takes 81 ms of script as the scissors are put on, for 52 before Wed 30 Dec 2026, and 36 as the Pattern comes after the Surface, for 11; some 12 of them are the jets' (`buildJets`, `src/jets.js`). They are the same jets on either piece, one motion apart (`mid`, `src/fluid-domain.js`), and could be carried over by that. Done when neither takes longer than it did.
- **A phone, a tablet, an integrated card and Safari have none of it**, and the count goes by the picture alone there: 13.4 px of a phone's screen to one on `22f`, 10.5 of a tablet's on `226`, 11.5 on `226` and 7.9 on `ooo` with an integrated card. And on a late card it still takes that picture for as large as the stage (`asDrawn`, `src/surface-quality.js`, is for the first class of card alone, as the count of the ink is), so the top line and the telemetry can call it sharp where it is not.
- **On a late card, two levels down, the edges of `3333` are a quarter wider than they were**: half of them are no wider than 8.9 px of the laptop's screen, for 7.0, and the whole passes of a picture have 3.6 million pixels, for 9.8 (`LEVELS`, `src/plan-surface.js`). `22222` and `2∗32` are of its kind and were not measured there; `ooo`, `oof` and `ffff` are finer there than they were.
- **A link that opens in Unfold or on Zip it up under the Jets has the closed figure's ink laid out first** (counted Thu 31 Dec 2026, on a desktop's card of the first class): as `3333` opens on Zip it up, and `∗642`, `o3×`, `fff` and
  `23∞` in Unfold, 75 to 265 MB more of the card's memory are asked for than on the day before, with four or five programs more, and what the open view has no use for is let go again. As far as read, the fluid asks how many cells the figure wants
  (`getWornInk`, `src/page-fluid.js`) before the address has opened the sheet (`src/page-load.js`). Done when such a link asks for no more than the view that it opens (`node tools/perf/budget.mjs --only 'zip/3333/jets|unfold-.*/jets'`, `opens`).
- **The card holds more**, for the last two sizes of a grid are kept: 350 MB for 315 as `oo` opens, 480 for 384 with the scissors on, 760 for 566 with `3333` and 1,151 for 1,008 with `23∞`.
- **A small tile that is brought nearer keeps the ink that it asked for at its first size**, 1,792 cells and not 2,048 on `237`, `3333` and `2223`. Its picture is the coarser of the two there, so it gains nothing before that is finer.

**Done when** no figure of the catalogue has more than 2 px to one there where it is seen, for no more than 2 ms of the card a picture.

### 76. What a picture asks the card for (29 December)

Found while the flat Quotient was made one mesh (`REQUESTS.md`, n-1229-164402).

- **Places written into a buffer that the card may still read.** The flat Quotient did it 37 times a picture; `src/chain-gl-flat.js` has three buffers in turn now. Others of the strands' painter still do it, counted at the phone's size in a picture of a drag (Thu 31 Dec 2026): the Kagome 5 to 7 times, the Pebbles of `o` 8, the Drops of `22×` 5, the Weave 3 or 4 and the Ripples 2; with the scissors on also the Pebbles and the Drops of `2222` and `3333` 8 and the Chain and the Rings 3 or 4 (without them the folding painter moves these, and writes nothing); and the Pebbles of `∗∗` and its like while a stone is chosen. The sheets of the hyperbolic plane (`src/chain-gl-sheets.js`) write once a picture, always into the same buffer. Nobody has seen any of these stand on a phone. Begin with a visit to them on the Pixel 10, and the telemetry's draws and queue of the card.
- **What asks for the most calls now**, by `data/budgets.json` on the phone's class: Unfold's open copies of `23∞` in the Jets, 9,700 a frame under a hand; Draw on `3333` with three colors 5,800 under Play, 2,400 without, and 2,500 on `o3×`; the Surface and the scissors on it under a hand 500 to 2,000, in up to 330 passes a frame; Zip it up 500 to 1,300. By the count of 29 Dec the Jets on the ball of `432` with halves and time turned round, 1,750 in 106 draws.
- **The canvas's softer picture at a first press** is gone where the page has rested, or its record or the system has the programs. It is left out of the running Jets and the Clocks on a card that is new to them, 6 to 37 pictures (`node tools/cold-opening.mjs --go`): there each first draw would hold the picture for 40 to 250 ms. It is left out of them on a ball, on the first visit at an address, 3 to 9 pictures. And on a phone, on later visits too, one or two on the card played in Node: Chrome on Android has no room for the Pattern's painter beside the Jets'.

**Done when** each is mended, or tried on the Pixel 10 and found right.

### 77. What a slider under the scissors left (30 December)

Found while a picture under it was made cheaper (`REQUESTS.md`, Hub #656).

- **`tools/perf/budget.mjs` has no hand for a slider**, so nothing would have told of three drawings. It would open a surface with a cut of its own and `dec=1`, take the Length of the open card (`#cards input[type=range]`), give it a value and an `input` event a frame, from a tenth to nine tenths, and count from the third picture on: at a phone's size and the laptop's, with the Surface in front and then the Pattern, `2222`, `5555` and `oo` in the prints of the short list. The first pull of a visit is a cell of its own, for what is made ahead shows there.
- **The walk round a feature** (`rims`, `src/collars-h.js`), 15 % of a picture of `5555`: its loops are made anew at each call, so the engine compiles them over and over. Its last digits go by the way of the walk, so nothing may be left out earlier.
- **The dearest of the class**: the Quotient of `222∞` in the Pattern, 5.4 million lines a picture, over half of them its list of copies; the Weave of `5555`, 2.8 million, over half of them its search.
- **What Unfold draws goes by the size of the Pattern's canvas**, which takes its new size there only because the telemetry asks for the box. Whoever draws should ask.

**Done when** each is mended, or tried and found right.

### 78. What the Waves left (31 December)

The layer of five differential equations (`REQUESTS.md`, p-6d07219c-1230-2130).

- **`PRINT_EDGES.fields`, 1.6, is the Pool's** (`src/ghost-model.js`, measured on Thu 31 Dec 2026 in eleven windows of four views: an even step leaves 1.3 to 1.9 times what the model has for the Voronoi, the most of all prints). The other four equations were not read, and count as it does.
- **The meters' limits for it come from films made in the style of the looks**, not from real pictures: a faint net of light that jumps is not told. And the page's look for errors of WebGL asks the engine's context, not that of the Waves
  or the Ripples.
- **`tools/jerk-daily/` does not know the print**: device code, so he approves it again. It needs `fields` and the words `eq`, `size` and `shape` in `lib/typed-reports.mjs`; a spoken "waves" as `fields`, and the sliders' words, in
  `lib/notes.mjs`; and the lists of prints in `lib/recheck.mjs`, `lib/baselines.mjs` and `lib/lab/cells.mjs`, with `CONTRACT.md` and the notes' test to match.
- **More equations that were tried in plain Node that evening and keep the law**, each a row of `EQUATIONS` with its look: Gray–Scott cells that split and die (it needs a film of its last period, as the Jets' reversal has); six harmonics
  of the Pool together, single drops whose rings pass through one another; a superfluid with vortices, which can keep no reversal; and a second wave of the Crystal at the octave. And a forced Ginzburg–Landau whose phase locks to as many
  values as there are colors, melting into one another: lovely where the colors go round, and a line on every mirror that swaps them.
- **A mirror of half a period is still a line where an assignment has five to eight colors, all of them in some copy, and turns time round as well**: two sides and two ways of so many colors are more fields than the card is told of, sixteen (`eachOf`
  in `src/fields.js`). Where only some of the colors are there, as on `∗442` with `c6.0.3.3_t2.1.r0.r0`, there is room since the evening of 31 December: a law is told by the colors that are there (`colorsOf`, `src/field-piece.js`).
- **`src/plan-waves.js` reckons with what a pixel of the Waves cost before.** It costs half now, so a card with many fields to a pixel could have more of them (eight fields and more on his phone and on an iPad). To be measured on the device first. Done when its numbers say what a pixel costs today.
- **The Spirals, the Storm and the Quantum's inks still go by lists** (`give`, `mixed`, `src/field-look.js`). An ink with one field laid at once takes the Spirals from 57 to 52 % of what they were; each look would need a second walk for it. Done when they are in, or have their reason.
- **The disc and the globe could have a walk of their own in the smear too**, as the plane has (`blurShader`, `src/pixel-place.js`): a pass takes 81 to 86 % then, tried on four views, at most 1 of 255 off; 0.2 ms a pass, for 2 ms more at the program's first draw. Done when they are in, or have their reason.
- **At the tip of a cusp the Crystal under a beat has a spot of one ink**, while the gem round it goes through all of them: on `∗23∞` with `g0.3_c4` at 1.5 times some 5 px wide. There is no wave there, so the color is nobody's. So it was before. The mean of the inks where there is no wave would mend it. Done when it is no spot any more.
- **Under Coupled** (31 December, p-6d07219c-1231-1116). Where time turns round the Pool's second water is not turned toward the first, for the mirrors hold its phase: such a picture still goes lighter and darker with a beat, by a third on `∗442`. And the Storm on
  `632` with `c2.1.0` is a board of blue and orange triangles at some moments, with or without a beat; `t2.1.0` has the same in gold and blue. Its lowest wave is that triangle: a shorter length of its own there would break it up.
- **Under Coupled a press of another number of colors grows the field anew, though without offsets it is the same one**: the Crystal's gems melt and are back in 0.7 to 1.9 s, and the Storm loses its weather. The piece's sign, and what a set goes on by, have
  the colors and the step in them (`sign` and `isSamePiece` in `src/field-piece.js`, `starts` and `goesOn` in `src/fields.js`); they could go by what the steps are told alone: the families, their kinds and `late`, the wave, and the beats for the Pool. A reader
  tried it in a copy, and it held.
- **Another equation or size that is pressed in the very picture in which a slider's rebuild ends is lost** until something else is changed (hyperbolic surfaces with cuts, whose rebuild is done in slices: `sliderSlice` in `src/fluid-loop-domain.js` makes the
  Waves' set ahead, and `setFieldLook` does not know of it). Make no set ahead for a print that stands in the Jets' seat.
- **A hand on the size or on a Length on a slow machine.** Each step makes the whole set anew, and the Quantum its states: 40 to 70 ms of an old Intel Mac's processor on two handles. The M5 and the mini's M4 keep up. If it is taken up: the look that is wanted is noted, and the
  latest one built once a picture; and the Quantum's next one waits by what the last took, but no more than that, for the M4 would follow a third as often by the full wait of the fluid (`sliderWait`).
- **An equation whose program a card refuses** has no picture, and the one before stands under its name; the page says nothing of it (`src/pixel-print.js`, `refused`). No device of his is known to refuse one.
- **After a cut on a surface with handles, a cross-cap or a mirror's whole circle a link opens another picture.** The Waves come out of the places that the jets have there (`sourcesOf` in `src/field-piece.js`, `jetFrames`), and those go by how the surface is cut just now: after 32 of 135 cuts
  over 16 surfaces one lay elsewhere, and none on a surface of cone points alone. The picture stands through the cut, and a reload or one step of the size makes it from the new places. The places would have to be told from the piece itself, which a cut keeps (for a surface without centers its middle and its corners), and that changes how `oo` looks.
- **The Quantum on four handles and more leaps at the walls near the far corners**: on `oooo` 5 % of the walls' length by more than 24 of 255, on seven handles 29 %. Its grid there has 3.7 texels to a wave, for the processor's work is bounded (`WORK` in `src/field-quantum.js`). With four times the work `oooo` holds at size 1, in 0.8 s for 0.2.
- **The Pool is nearly dark with the largest waves on `fii` and `ffi`, where every cusp costs half a period** (`t2.1.1`, size 2): no wave of that length fits between such cusps, so the water dies away from its stirs, and the light goes by the strongest place. In the size it opens with both are full.
- **`∗238c` has a color symmetry of its own, and the Waves leave it out.** The law of its walls would do: three colors, the six permutations of its swaps, no time. The copy that the view stands on has to be told as well, or the colors leap under a drag.

**Done when** each has its line taken out: measured, taught, or built.

### 79. Small ones of 31 December

Met while what a second pass over the live page had found was mended (Hub #664; `REQUESTS.md`, the entries of Wed 30 and Thu 31 Dec 2026, Hub #671 to #685). Nearly all of it is older than that.

- **After two taps of a finger the wheel of a cursor that has not moved zooms the shape in proportion**, and not about the cursor (Hub #688): two checks of `test/two-taps-figure.test.js` ask for it. Done when it is about the cursor, or has its reason.
- **After a Length was slid there and back the middle stands up to 0.22 units aside** on surfaces with funnels or crosscaps. Done when it stands where it stood.
- **A turn about a point that is cut short leaves the band, and `22f`'s geodesic strip, aslant**, by 86 and 87 degrees, until Reload: a tap on one of its points of order two, and a drag half a second into the turn (played in Node on Thu 31 Dec 2026). Nothing leaps. A flat strip goes level by itself since Hub #673 (`src/strip-level.js`). Done when these do too, by motions of the hyperbolic plane.
- **While a flat strip turns half round the ground beside it changes at a stroke**, to black on the one side and gray on the other, and back again: 60 % of the pane, at the 31st and the 64th picture of the turn of `22∞`, while it is steeper than some 45 degrees, in the Weave, the Quotient and the Pebbles alike (filmed on Wed 30 Dec 2026, Hub #673; so it was before). That is about the second mark from the middle of the laptop's picture. About the first there is none of it, and about the next three it begins at 24, 18 and 13 degrees (played in Node on Thu 31 Dec). The tint beyond an open edge is laid on the side that lies away from the middle of the picture (`beyondCorners`, `src/marks.js`). In a turn about a mark that stands aside the strip's edge passes that middle on its way, and the tint goes over to the edge's inner side until it has come back. Done when each edge has it on the outside, however the strip lies.
- **On an iPad of 1,194 by 760 px the page of `∗532` with the scissors on is 5 px taller than its window**, for the stage itself is (Hub #671). `tools/check/ui/no-page-is-taller-than-its-window.mjs` asks at his own screens. Done when it asks there too, and nothing moves under a flick.
- **With a phone on its side the page's line under the scissors goes on below the window's foot** (Hub #671). The column scrolls. Done when all that the line says there is in the window, as it is upright (`src/page-words.js`).
- **The signs of `∗22222` stand 6 to 17 px farther out once it has been under the scissors** (Hub #671; so it was before): before them the stage sets the signs at the corners (`src/rim.js`), and after them the body does (`src/body-figure.js`). The shape makes room for them now (`src/key-room.js`), and so stands 11 px lower on the laptop after the scissors than before. Done when both set them at one place.
- **A link to a shape that was loaded again and then slid far shows up to half of its print elsewhere**, with the cuts in their places: `222∞`, Q and S cut, loaded again, the Twist to .36 and the Length to 4.5; one hand of two hundred by lot (Hub #677; so it was before). Such a page lays the shape on the Lengths and Twists that it has then (`isFar`, `src/body-map.js`), and a far slide from there goes otherwise than one from where the cut was made. Done when the link shows what the page showed.
- **A shape that is made afresh as Cut is pressed opens elsewhere than the loop that was on show** (Hub #677; so it was before): `222×` with its cross-cap at 5, R and P, by .53 of its size, for its body does not hold (`holds`, `src/body-map.js`), and `∞∞∞∞` after a Twist of .45 at a Length of .7, where 8 % of the print is folded. Done when it opens along that loop.
- **An old link to a shape with six ends alike and more, cut and with its Length slid, may open cut about other ends** (Hub #677): the search for the way it was cut runs out of tries (`liking` and `TRIES`, `src/body-chain.js`). A link of now says how the shape is wound (`wound=`), and opens right. To try the model's own ends first would mend it, and some old links would open otherwise than they did. Done when that is tried on old addresses of every kind, and settled.
- **To measure on his phone: how long a link to `ooo` with slid cuts takes to open** (Hub #677). On a lab machine each such cut takes some 1.2 s of script, all in one piece: an old link's way of cutting is looked for (`liking`, `src/body-chain.js`), and a link of now says the way to each cut that was made on a slid shape, which the page goes once more (`from=`).
- **On `∗5•` with the scissors on the key `•` lights the ten mirrors in the small Pattern** (Hub #678). On the shape the end itself is lit. Done when the Pattern lights that end too, or nothing.
- **The key `1` of the bare sphere lights nothing**, on the shape or in the Pattern (Hub #678). Done when it does, or is gray (principle 6).
- **In the Pebbles the stones of `∗2222` at a long Length have their corners cut straight**, inside an outline that goes round them, and at a Length of 5 the outlines of two neighbors cross (`src/pebbles.js`): so in the Pattern, where they are too small to be seen, and ten times as wide on the shape, where one sees it now that this is sharp (Hub #678). Done when each stone fills its outline, and no two cross, up to the slider's end.
- **A second cut can change the page's own colors** (Hub #675; so it was before): on `ooo` after one of 30 by lot, at 13 places of 30, and on `oo7∗22` with `tc=c4.0.0.0.0.1.2.0.0.0`, after the cuts round `c3` and round `c2` and `c3`, on 6 of the 249 Swirls in sight that were there before. Done when what is in sight keeps its ink through every cut.
- **On `22∗2` and `22∗∞` the figure at the mirror's corners goes as the picture comes to rest**, in the Commas, the Drops and the Pinwheels, on the disc, the band and Klein's disc (Hub #680; so it was before): the folding painter's picture, the one that stays, has none there (`src/domain-cell.js`), while the canvas and the strands' painter have it. That is 78 of a thousand of the picture at twice the size. Done when all three have it.
- **On the flat plane the card's two painters have the dashes and arrowheads of a glide at different places** (Hub #680; so it was before). The folding one repeats them with the cell, and neither a lap nor an arrow's step goes into the cell's step a whole number of times. So they jump as the first picture goes, 3 to 11 of a thousand by night and up to 24 by day, and as a zoom goes from the one painter to the other. A lap fitted to the step, as on the hyperbolic plane (`hypDashSpec`, `stepL`), would mend both; it changes pictures that stay, so it was not done there. Done when nothing jumps.
- **With something chosen a wallpaper's marks lie twice over one another near by** (Hub #680; so it was before). The card's grow with the zoom, and over them the canvas lays them once more as large as at zoom 1, on the plane the chosen one's alone: at twice the size a small lens in a large one, and the glow in the mark's middle (`paintCones`, `src/euclid-draw.js` and `src/disc-paint-2d.js`; `442` on the projective disc at twice the size, P4 chosen). The first pictures are laid just so, that nothing changes: a mend goes into both. Done when each mark is there once.
- **The browser's Forward to an address with another search is not heard** (Hub #675; so it was before). With `?full=1` before the `#` the page takes that word out once a hand has brought its keys back, and Forward to the entry that has it changes the address and nothing else: the page listens to `hashchange` alone (`addressTyped`, `src/page-ui-input.js`), and Chrome sends none where more than the hash is another. Done when it hears `popstate`.
- **Beside a flat shape a slide of the small Pattern takes the sharp picture off the shape** as the slide runs out, until a third of a second after it (Hub #685), for its picture lies where the Pattern does. The stage keeps the old one while the hand goes (`waits`, `src/torus-print.js`), and could keep it until the new sharp one is laid. `flatSheet` is to be told then though the stage waits; and `wearLaid` ends the waiting, and so must a plan that has no parts, a paint that fails, and a lost context. Done when the shape stays sharp through a slide.
- **The light about a chosen end comes on the shape with its sharp picture, and not in the picture after the press** (Hub #685): 4 pictures later on `∗2222`, 8 on `3333`, 10 on `632` on the laptop, 15 on the iPad and 17 on the Pixel 10 (counted in Node on Thu 31 Dec 2026), for the sharp picture is painted a part in each; on a machine that is busy up to 3 s. The page before had it at once, on a shape that went soft for it. The mark at the end's name does not wait. Done when it is lit in the picture after the press, and the shape stays sharp.
- **With the scissors on each program that is made ready still has the small Pattern painted once more**, and a flat shape's own picture with it, which nobody is shown: 22 and 24 pictures in the first 25 seconds of `ooo` and `2222` (Thu 31 Dec 2026, Hub #685; 82 and 40 before). `D.firstDraw` and `prepareShutter` cannot paint below the picture by themselves, and `paintAgain` refuses while the disc is put aside for the shape (`src/disc.js`). Done when a first draw there paints neither.
- **`tools/build.mjs` takes `a<Object.keys(…)` in the minified script for an `<object>` tag** and refuses the page ("an external resource tag is embedded"), for it looks for tags in the whole page in small letters. Done when it leaves the script out there.
- **The word by which a flow with time turned round is found again hangs on a last digit in 90 of the 537 views of the catalogue** that one press on Time makes, and so is another in another browser (`src/film-key.js`; 357 of them before Hub #679). None of these is kept beside the page, and `node tools/films.mjs --check` refuses one that is put on the list. On a rosette it is which of two turns stands for the reversal; on a funnel which of two jets alike blows and which catches; on pieces with many far walls, `oo` among them, how exactly those are known. Done when every browser has one word for each.
- **A kept flow is not found where a hand has slid or turned the picture before time was set running backwards**, in 25 of 510 pictures of the 36 views that were kept until Hub #679 (85 before), most of them of `2∗∞`, `4∗2` and `∗∞∞`. They are solved, with the bar, for the word is told from the piece as it stands in the picture (`src/film-key.js`). (`2222`, turned, is another flow each time.) Done when each finds its file.
- **The body of Zip it up could be larger on a phone** (Hub #679). It stands in the middle of its pane: over one with two handles and more 48 to 63 px are free, beside the title, and 8 under it. Lifted by 20 to 28 px it could be an eighth to a sixth larger (`src/zip-room.js`). Done when it is.
- **With a phone on its side a crosscap of `××` comes to the strip of keys in the middle of its zip** (Hub #679; read off in Node: the eye would have to stand 8 % farther off), and the flat pieces of `ooo`, `oooo` and `ooff` touch it by 3 to 34 px² at their first steps. So it was before. Done when no body has a part under the strip in any picture.
- **A page that falls asleep in the middle of a solve keeps the solve's bar on show, with its clock running** (`src/page-sleep.js`; Hub #674), and the Jets that a late card had made softer stay as soft while it sleeps. So it was before. Done when it sleeps with no bar and the sharp picture.
- **Unfold shut half-way by its key gives the closed shape back at a stroke**, under its fading last picture, and since Hub #671, where the shape stands lower for its key, from farther away: on the phone `22222` 60 px for 42, `∗∗` 56 for 32, `2∗` 35 to 39 for 13. Done when the shape makes room for the key by and by after that (`findKeyRoom`, `src/gl3.js`).
- **A closed shape that is brought nearer is soft at rest**: four times nearer the laptop has 5.2 px of its screen to one of the print on `oo`, 7.9 on `22222`, 6.2 on `∗∗` and 8.7 on `2222` (the flat ones 8.6 and 20 before Hub #678), the phone 3.2 on `oo` and 4.3 on `2222`. The sharp pictures are made for the shape at home. A ball has none at all: since its hat is whole (Hub #677) `3∗2` in the Weave has 1.93 px to one for 1.67, and `5∗` has 3.3 as before. Nor has a drawing that stands on a flat shape, or one that was stopped: `632` 4.0, `2222` 2.1. Done when what is in sight is painted as fine as the screen there too, as the parts of an open tile are (`finerParts`, `src/open-picture.js`).
- **Where the eye stands at home goes by the surface one comes from**, and the address does not say so (so it was before): from `226` in the Scrolls to `o2∗3` in Draw a name stands 17 px aside from where it is when the address is opened afresh. Done when both open alike.
- **In the Waves one draw reads a texture that has been let go of**, after another print, or Plain, and back (`src/field-gl.js`; so it was before). A stand-in card told it; nothing is seen of it. Done when no draw does.
- **Under Play at twice its pace the picture hops once as a second finger comes down in Klein's disc**: by 35 px where the steps beside it are 9 and 8, `oo` in the Weave at the Pixel 10's size (50 px, and 227 a little later, before Hub #673). Done when no step there is over twice the one before it.
- **Behind the open book and the ⓘ card on a phone the Jets and the Swirls go on**, a picture in every sixtieth of a second, though nobody sees them (so it was before): a warm phone for nothing. Done when what covers the whole of the pane stops them, and they go on from there as it goes.
- **On `2∗22` under Plain the dashed line of the cut goes from top to bottom through the cone point**, and stays as long as it is as the Length grows (Hub #678; so it was before). That of `∗2222` had the same fault, and is mended (Hub #677). Done when it runs where the cut would go.
- **A few long flat shapes are not all the way sharp at rest** (Hub #678), in px of the screen to one of the print, laptop and iPad: `××` 3.5 and 4.3, and 6.0 and 8.7 at a Length of 1; the donut at 5 3.4 and 4.9; `∗×` at 1 3.1 and 4.5; `3∗3`, `22×` and `2222` at 5 some 2.5, up to 3.6 on the iPad. How many px the card is given is the bound (`src/flat-coat.js`). Done when none is over 2.
- **What was laid of a flat shape's sharp picture when a hand or Unfold broke it off stays on the card** (Hub #678), up to 43 MB on the laptop and 27 on the iPad with a canvas of 17, until the next picture or the next rest (`src/flat-coat.js`). Done when it goes as the painting is broken off, or is gone on with.
- **After a Length was slid there and back M stands up to .22 units aside**, on surfaces with funnels or crosscaps (so it was before). Done when Mini stands at the same place.
- **One nozzle still swings in the rhythm of its film**, in a zoom's hyperbolic window of `∗642` at the Pixel 10's size (sec:4a944490a051, which reads it from 30 s on since Thu 31 Dec 2026). From there on .08 % of the places swing in the copies that run backwards and .03 in the others where the page had drawn up to five pictures before the solve, and .29 and .33 where it had drawn nine to sixty; in the three rounds after that it is .24 to .28 and .24 to .41, where some .38 may be (.3, and half as many again as in the rhythms beside). So the check passes by reading the calmest round. It swings in both kinds of copies, so it is no flicker of the film alone. Done when it has a cause.
- **Some hands still go by when the page comes to hear of them**, and not by when they were made: two fingers on the Pattern, the Surface and the patch of Zip it up (`createTwinTracker`'s marks, and `TWIN_LIFT`), Draw's two rules on a second finger and a palm (`TAKEN_MS`, `PALM_MS`, `src/draw-hand.js`) and the Pencil's tap, which is none after .8 s (`src/page-pen.js`). On a page that is busy meanwhile a quick one is a slow one there. The catalog's went over on Fri 1 Jan 2027. Done when each goes by `stampOf` (`src/release.js`), with a test that hears of it late.

**Done when** each is mended, or tried and found right.

### 80. What the late pictures of 1 January left

From his ask of that night, *"look at telemetry and fix so that things are faster, reduce skips"* (`REQUESTS.md`, p-876c92da-0101-0126; Hub #698).

- **To read in the telemetry: the Waves on his iPad since that release.** Before it they lost 37.6 pictures of 1,000 at 60 Hz and 7.7 at 120, and at 120 Hz 83 % of their pictures were .7 to .9 of the size. Done when the new build has some ten minutes of them, and both numbers stand in the entry. What is lost under a hand then is the card's, and real.
- **Read on Fri 1 Jan 2027, 14:00: his laptop on its own screen of 120 Hz. It was the line.** Since it goes over with a picture the laptop loses 0.9 of 1,000 pictures there, where it had lost 19.9; `∗442` in the Jets 3.8 under Play for 24.6, and 7.0 with nobody at it for 23.1 (the table is in the entry). What keeps to the line's old pace is 33 % of the close losses, less than chance. **Left:** the Jets under the wheel, 8 to 17 of 1,000, hardly fewer than before. Look there next, with `tools/frame-truth`. Done when it has a cause.
- **On glass: an iPad in Low Power Mode.** That WebKit shows a picture at the next refresh that has come by then is told from its source, and from recordings at 120 Hz (`mini-ipad/screen.mjs`, 24 Dec). Nobody has recorded the screen at a clock of 60 Hz. It takes the iPad on the laptop's cable, and his word for the hour. Done when the page's count stands beside such a recording.
- **Where the count in WebKit is still off**, by the two models of it (`test/webkit-way.test.js`, and a reader's own with a Mac's rule in it), in pictures of 1,200 that the screen lost and that the page tells of. At 120 Hz a script one or two ms too long with a quick card: 82 lost, none told (54 before). A card of 6 and 16 ms by turns at 120 Hz: 298 and none, so it was before. A nearly full card by turns at 60, 8 and 26 ms: 331 and 83. Hand-overs of 9 to 12 ms each at 120 Hz: 254 and 456. **The way to end most of it:** tell for each picture the refresh at which it is seen, from the later of its hand-over's end and the card's, and count that alone. WebKit's source supports it: the page's process waits for the canvas before it sends the frame (`RemoteLayerBackingStore.mm`), and a frame that begins on its refresh says that the picture before it was in time. Done when no load of the two models is off by more than a tenth.
- **A clock slower than its panel** (Safari's default of 60 on a screen of 120 Hz, an iPhone that saves its battery): a hand-over of 8.4 to 16.6 ms shows its picture one refresh of the panel late there, and counts as nothing. A page cannot see the panel.
- **Under any slider at 120 Hz every beat between two pictures is a frame of its own to the browser**: the thumb moves at each of the hand's events, and the page writes the number beside it, 59 times a second (Chrome's trace on the mini: 75 frames in 77 such beats). Such frames cost his laptop a picture, as the top line's did (the line above), so the sliders are next. To read first: his visits with a slider at 120 Hz on builds from that day on.
- **Where one hand-over in 25 takes 18 to 24 ms at 120 Hz the page loses more than the screen makes it**: 51.5 pictures in twenty seconds for 43, for its pacer waits one beat longer than it must after such a frame (`createMotionPacer`, `src/vendor/motion/motion-60hz.js`; the two WebKit rows of `tools/lib/beats.mjs`). Done when they are equal, and nothing else of `test/pacer-beats.test.js` has moved.
- **How long before its refresh a picture must be through is a guess**, 2 ms (`COMPOSED_MS`, `src/vsync.js`).
- **The Waves' program with the numbers of one law written into it took the card 53 to 74 % of the time**, measured on the mini's M4 beside the program of before that night, and was not built (beside today's, which takes about half of that one's, nobody has measured it): each law would have a program of its own, and the first draw of one holds the picture for 100 ms in WebKit and 123 to 166 in Chrome. Done when such a program is made ahead at rest for the equation that is on show, and the picture goes over to it with no late one.
- **The daily page calls the iPad better from that day on, by the rule alone**: its reader does not know that the count has changed (`tools/jerk-daily/README.md` says it). One line beside `POPS_CHANGED` in `tools/jerk-daily/lib/score.mjs` would say it on the page. And it takes one frame that WebKit began late, in a recording with nothing lost, for jerk (`webkit-late`, `tools/jerk-daily/lib/baselines.mjs`; `isZeroSkipSlow`), which the page itself no longer does. All that is device code, and waits for his approval of the lab.

**Done when** each is read, mended, or tried and found right.

### 81. What stands on branches, and is not to be forgotten there

Laid down on Fri 1 Jan 2027, when every old worktree went at his word: *"clean-up the hub and all work trees, make sure needed work is committed"* (Hub #700). All of these are on origin. Each was read then by somebody who had not built it.

| branch | what it is | what is left |
| --- | --- | --- |
| `claude/teeth` | where time turns round, the film is shown as fine as it was solved (Hub #695, items 33 and 72) | it holds `main` of Sat 2 Jan 2027, and was read that night by somebody who had not built it: where a jet has just begun to blow, a young plume of a long piece has dark rungs or a row of diamonds across it, and at the iPad's size the fronts of the plumes are two to three times as wide as on `main`. Done when neither is so |
| `claude/whole4` | no empty ball as the Pebbles are pressed (item 55) | a test that tells the fault |
| `claude/plain` | shorter texts for a first plain picture (item 55) | tried and left out |
| `claude/req26-l-budget-hands` | the budgets' hands (item 69) | never run |
| `claude/reverse-flow` | the lab of other ways to solve both flows | paused when he chose Orbiflow Mini's way (27 Dec) |
| `claude/maps-drum`, `claude/klein-prints` | the Drum, a print; six straight-line prints for Klein's disc | paused at his word of 13 Dec; the six wait on his choice (`DESIGN_PRINCIPLES.md`, "His to decide") |
| `telemetry-audit` | his typed ask of Sat 12 Dec 2026, about 17:00: whether the telemetry holds a few dozen visitors. A collector that sheds load, a page that recovers its sending, a probe | paused at his word of 13 Dec. Part of it is on `main` in another form. Still missing there: fewer reports from strangers' idle tabs, a smaller share as the store fills, no other sites, the probe, and `staleness` in its `tools/lib/notes-telemetry.mjs`, which says that a note was spoken at a build older than the live one (n-1212-174403, item 68). Its `QUEUE.md` has fifteen items, 27 to 41, to be read against `main` first |
| `claude/draw-print` | the other Draw (item 29) | two things are to be brought over |
| `claude/softer-cost` | three savings for a picture that is late on an iPad (item 42) | to be done anew on today's source |
| `claude/wf-safari` | a build of 13 Dec: what the first drag with the marks shown needs is made ahead (item 67, its line on the 123 MB), and a ball's marks go to the card as triangles, so that no canvas is uploaded in a turn (SC9 of [the fixes that wait](docs/reports/fixes-that-wait/scrolls-clocks-script.md)) | a model to work from, not to be merged |
| `claude/shutter-placement-experiment` | the shutter places the Swirls and the Scrolls between pixels, so that they gain no light as they move (item 33) | an experiment: it costs the card 27 to 35 % more |

Whatever else git held on his three Macs and `main` did not, 600 old branches, loose commits and uncommitted changes, is in one file in his Dropbox, `orbiflow-worktree-backup-2027-01-01/unlanded-git.bundle`, with a list and the way to open it beside it.

**Small ones found as it was read.**

- **Faint bars at the sides of a fast slide, in the pane's own prints on the band and the half-plane:** their shutter still leaves the moments that fall outside the picture out of its mean (`src/chain-gl-shaders.js`, three places), which was mended for the Jets in another way (a branch of 13 Dec 2026). In the Jets the tallest bar was 1.9 of 255. Nobody has looked for one in the pane's prints.
- **A remark in `src/tc-kernel.js` names a file of Orbiflow Mini that is called `flat.js` now.** To go with the next change of that file.
- **The public table of orbifolds says "no zips" in 34 rows that have a zip proof since 29 Dec 2026**, and its row for `∗238c` is to go (Hub #600). Its pictures, data and builder are in the archive beside the bundle.

**Done when** no branch stands in the table.

### 82. What the Pinwheels left (1 January)

They came out of a cloud session with a software renderer and none of his devices (Hub #702; `REQUESTS.md`, the last entry of that day).

- **What they cost as they move.** All their views have budgets since Sat 2 Jan 2027, counted on the mini, and they are dear: a picture of `3333` under a drag asks the laptop's card for 4.5 million corners in 42 passes, where the Weave's has 24 in 11, for they are laid outline by outline in each copy, and the other layers are folded (Hub #716).
- **Their speed on his phone and iPads**, first of all a scroll and Play over `237`, `∗642` and `2.3.30` on the disc: the strands' painter draws them as they move, for the folding one takes no print with a colour for each hand.
- **Their exposure, fitted from frames**: `tools/perf/motion-naturalness.mjs --fingerprint`. And their row in `PRINT_EDGES` (`src/ghost-model.js`), once measured: until then the meter takes them for the Voronoi.
- **The spoken word "pinwheels"** is the old print's in `tools/jerk-daily/lib/notes.mjs`, `recheck.mjs` and `typed-reports.mjs`. That is device code, so the change waits for the next one he approves.

### 83. What the Triskele left (2 January)

It came out of a cloud session with a software renderer and none of his devices (Hub #707; `REQUESTS.md`, the last entry of that day).

- **What it costs as it moves.** Its budgets are set since Sat 2 Jan 2027: 8.6 million corners in 118 passes for such a picture, and up to 34 million on the softened chart (Hub #716).
- **Its speed on his phone and iPads**, a scroll and Play over `237`, `oo` and `2.3.30` first: on `3333` it has four times as many outlines as the Pinwheels.
- **Its exposure, fitted from frames**, as the Pinwheels' (item 82), and its row in `PRINT_EDGES`.
- **The surfaces without it**: `1`, `ff` and `22f`, where the cells of its eyes run out for ever; and `o∞∞` at a Length of 7.
- **The dearest steps of a slider**: 7 ms in the middle, 20 to 45 in the dearest twentieth, and some of 100 to 200 on `3333`, `23∗` and `22∗∞` at their shortest and longest.
- **At the foot of the band the last small copies come and go as the picture slides**, with black between them, on `3333` at his laptop's size: one place of 8 px by 4.7 % of white, where sec:a22a07d3e33c lets 4 be, and by 7 in the first picture of a slide; the Chain and the Weave by .5. (That section asks for the print since Sat 2 Jan 2027, and fails on every machine until this is mended.) Done when it passes.

### 84. What his notes of 1 January left (Sat 2 Jan 2027)

From the four entries of `REQUESTS.md` that go back to five of them (Hub #709, #710, #712 to #714).

- **(high: his own surface comes there in three moves) A figure that Unfold has part of the way open has only its share of a plain drag, and leaps.** Half-way it turns by 63 % of what the hand asks, and past half a turn from how its tile lies it comes from the other side: `oo` turned a quarter anticlockwise with Shift, `ooo` and `3333` turned half round, opened half-way and dragged by 96 px, leap by 143 to 147 degrees in one picture. A kaleidoscope's plate (`∗632`, `∗642`) does not turn at all below .4 of the way, though it stands in space there. The turn about the line of sight had the same and has not since this entry (`rolled`, `src/gl3.js`, and `standsNow`, `src/gl3-printed.js`): the same for a tilt is a turn in space where that is one number, in the address too, and it has to be gone by the last quarter of the way, where the sheet is drawn half on the screen. Done when a drag turns it as it turns the closed one, nowhere faster than the hand, and it still comes to lie flat as its tile lies. To see it: `#k=oo&tab=surface`, Shift and a drag by a quarter anticlockwise, Unfold to 0.25, a drag of 100 px to the left.
- **A stroke with Shift or Cmd is told to the telemetry as a plain drag**, on the Pattern and on the Surface, so its replay does not turn the picture. Done when the key is in the gesture's record and `tools/repro-episode.mjs` holds it.
- **Play's list has no translation on 15 of the 17 wallpapers.** Time + Color lists them since Fri 1 Jan 2027. His note of Wed 16 Dec 2026, 12:33, at `∗2223`: *"I have a time offset on the translation. I want to have a way to also have animations where I'm moving along the translation."* They are there for the taking, with their names: `tcGroup(d).slides` and `slideNames` (`src/gen-names.js`), and `addLines` in `src/play-way-list.js` writes such lines. It was left because the list would be two lines longer on each.
- **The price where it has no room** (left by n-0101-134308). In Spacesheep's frame on the laptop, on a phone on its side, and beside a name of eight signs and more on the iPad no price stands in the field. A mouse has it in the field's title, with the sum; a finger has nothing. Done when it can be had there by a finger too, or when he says that it need not.
- **Play's card lies on its own key by 3 to 7 px on the phone where the long list of the views was open before it** (found on `main` beside n-0101-134308, not mended). That list stands in the page and scrolls it by 11 px, 15 in Spacesheep's frame; holding Play shuts it, the card is put in its place at once, and then the page goes back (`place`, `src/path-pop.js`; the card is fixed to the window). Done when the card stands 8 px under its key there too, and Time + Color's and Reload's list were looked at in the same way.
- **The cut of `∗∗` and of `o` is at one place** (found with n-0101-140437, Sat 2 Jan 2027). The cylinder seen from the side opposite to its cut shows a notch in the rim at first. Both could be cut half a round on: the strip stood half a turn on about its axis, its places told half a Length on (`src/mirror-cylinder.js`, `createCylinder`), and the Pattern of the donut slid by half a repeat at the very picture in which it sets out (`src/torus-unfold.js`).
- **Unfold from behind, what is left** (Hub #712; the last readers, Sat 2 Jan 2027). In the half-plane, the band and the equidistant chart the last stretch takes the picture 1.3 to 2.2 of the plane's units aside, where from the front it goes nowhere (`lead`, `src/page-open-hand.js`, which refuses every chart that the stage does not unfold onto; the band's line has to stay level). `ffff` with its Lengths doubled is not led although its tile stands in the middle: whether a hand has moved the Pattern could be remembered, and not measured. Time + Color taken off at the very end leaves `2222` half a repeat from home. And a link made from behind, shut, makes both sides before its first picture, a third of a second more on `ooo`. Done when the end from behind is that from the front in every chart, and such a link shows its figure first.

**Done when** each is mended, or tried and found right.

### 85. What the second release of 2 January left

The Pool in calmer colors, the Jets' edges, the press of the Surface's tab, the page's own meter and the browser's checks (Hub #711, #687, #697, #694, #693, #696).

- **The pass that mended the ink can go.** `MACCORMACK_DYE_FS` and its midway form, those of the three windows, the cusps and the ball, the knob `fluid.dyeAdvect`, and what chose between two ways of carrying (`sphereAdvect`, the advections of `sphereStep`, `sphereChild` and `cuspStep`, `dyeAdvection`, `hypChildAdvect`, `flatChildAdvect`). Nothing of the page draws with it since Hub #687. It waits for his look.
- **The collector adds up none of the four numbers that stand in no count of skips** (`onsetPictures`, `freezePictures`, `coveredPictures`, `missedPictures`), and its compact list has neither them nor `causeRule`: a print at half its pace is told in each of its episodes and in their notes, and in no report. And until a week after the release its sums of the causes hold both rules. Done when `/agent.md` has a line for each of the four where it is not 0.
- **On the iPad a flow on the Surface leaves one picture out: the first after Zip it up or Unfold is shut, the second of a visit to `o`, the second after the press of the Surface's tab on some (`∗442` in the Jets), and the third as another surface comes** (the Jets, the Waves, the Ripples and the fluid; played in Node, and told by `missedPictures`): the print of the shape is on its way then. Done when it has one.
- **A phone's ball seen near by has beads along its streams until the finer window comes** (a reader of the release's tree, Sat 2 Jan 2027: `∗532` in the Jets on the Pixel 10's settings, while it is zoomed and for a second after). One to every 30 px, with dark red fringes, where the page before had a soft blur: its ink has 256 cells to a side of the cube there, and the sharp reading shows them. The window came 59 pictures after the zoom had ended, and 65 on the page before. Done when it comes sooner, or the coarse ink is read softer until it is there; no check sees it (`measureJetRibs` counts none).
- **The soft edge of a rosette and a strip is seen in the Pool** (the same reader): the picture always faded into the ground there, and light water looks out of focus where the old near black did not. For his look first.
- **The Storm, the Quantum and the Spirals in two and four colors, and the Crystal on `23∞`, have the Pool's old fault** (found in n-0101-140059, Sat 2 Jan 2027): full-strength inks on near black, white where they meet. The Pool's way (one ground, tints in OKLab, the strength by what the field spreads) fits the Storm and the Spirals; the Quantum's tides are areas and want paler inks. Waits on his word on the new Pool.
- **Read the Waves' edges again for the meter of ghosts** (Sat 2 Jan 2027). `PRINT_EDGES.fields` is 1.6, read off the old Pool, whose lines were as thin and bright as a screen has them; the new ones are broad and pale, and the other four equations were never read. `node tools/perf/motion-naturalness.mjs --view waves16-532,waves16-peirce,waves16-237,waves16-442 --ideal box1 --ghosts-only`, and with `&eq=` each of the others; the largest counts, and `test/ghost-model.test.js` has the windows.
- **Read again what a beat costs the Pool** (Sat 2 Jan 2027). `costOf` ([`src/fields-gl.js`](src/fields-gl.js)) counts .35 of a field for each beat past the second, by the old nets; the new ones bend the water once for a whole family, so that with many colors a tablet may be given fewer pixels than it has room for.

**Done when** each is done, or tried and found right.

## Waits on his word

- **Targets** (the report's decision 1). His latest words set zero skips and pops except in the Jets, on the
  laptop and the iPad. Open: judged on the lab's fixed cases or on his live use, and what the Jets' target is.
- **Which of his devices may run the night's lab while he is not using them, and in which hours** (decision 2). It is to be
  asked anew and in plain words: asked on Fri 25 Dec 2026 whether the daily tracker shall be repaired, he typed *"I'm not sure
  what this daily tracker is."* Counting skips from outside the page ((a)2) waits on this. (On which machine item 2 runs after
  a push follows from his later words, and stands there.)
  - *Partly answered,* his voice note of Fri 11 Dec 2026, 16:12: *"I need a daily thing which tests overnight
    my latest Orbiflow on all accessible devices. I'm going to keep my, thing plugged in."* So: overnight, on
    every device the lab can reach, on its charger. `tools/jerk-daily` takes that as the mini at 00:20 and
    device rounds from 01:15 to 04:45, none starting after 05:05, each stopped by the first sign of him.
  - *Still his:* approving the lab's commit (`node tools/jerk-daily/run.mjs --approve-lab` prints what he would
    approve; no device runs before that); being there for each device's first run (`--now --device <key>
    --attended`); the laptop at night (lid open, on the charger, its display kept awake, or it skips the night,
    and the Pixel 9 with it); the Pixel 10 at night (`labs.pixel10: "night"` in his private file; on demand
    otherwise); and the iPad (Auto-Lock Never and his OK for a run to open a browser on it, and no iPad lab before a
    lock check that fails closed).
  - *Partly answered,* his typed word of Tue 29 Dec 2026, 00:39: *"also the laptop should allow batch jobs when inactive,
    so overnight is fine"*. So tests, sweeps and builds may run on the laptop while nobody uses it, through `run_remote
    --host m5` (`AGENTS.md`, the verification commands). The night lab is another question: it looks at his real display,
    its own approval above stays his, and it wants the laptop alone from 01:15 to 04:45. When he approves it, it has to
    take the three places of `~/.local/state/run_capped/` for that time, or refuse while one is taken.
- **An iPad without the laptop** (his typed ask of Sat 12 Dec 2026, 20:18: *"all the devices should be testable
  there"*, on the Intel). The iPad tools need Xcode (`devicectl` comes with it), on a machine that stays at home, and
  each iPad plugged into it once and trusted. Xcode 27 runs on Apple silicon only. The mini could take it, with more
  room than the 6 GB its disk had free that evening; the Intel has 116 GB free, and can take Xcode 26 at most. Until
  then an iPad answers the M5 only. His too: whether the night rounds of `tools/jerk-daily` look for the Pixel 9
  through the Intel and not the laptop; that changes the lab's device code, which runs on no device before he
  approves it.
- **A display for the lab machine** (decision 3): its runs are headless, and no picture of theirs reaches a screen. What a real
  screen loses is counted on his laptop since Wed 23 Dec 2026 (`tools/frame-truth`, Hub #543), so it is wanted only if the lab
  machine is to count that too.
- **The pop meter's easing** while the picture slides under his hand: undo it, or count those pops apart ((a)4). Less hangs on it
  now: since 24 and 26 Dec 2026 a picture that moves is held against the ones beside it, and what goes beyond those counts with no
  easing (`569a8b43c`, `3e95d8a9d`; `beyondItsLike`, `src/fidelity.js`). It is left where a flow's picture has none beside it to be
  held against: under a slide the limit is 1.85 times as high there, and 1.4 at a change of the quality (`onRedBytes`).
- **The words his notes left open** (decision 5; `DESIGN_PRINCIPLES.md`, "His to decide"): Play across
  a change of surface; whether a soft picture may show at all on a simple print where the card is not late (where it is, he said
  yes on Fri 25 Dec 2026); what a print over its frame budget does.
- **What Zip it up ends on** (`DESIGN_PRINCIPLES.md`, "His to decide"): on × it now ends on the Surface's own figure,
  by the unfolding's motion. Elsewhere it ends on a ball with its caps and handles, and Unfold starts from another
  figure, so an unfolding's motion can be played there only if Zip it up ends on the Surface's figure too.
- **What an animation constraint is in Draw** (`DESIGN_PRINCIPLES.md`, "His to decide"): built with an offset in time
  as the constraint, and Solve closing each cannon on a copy of itself; a constraint between two things waits for his
  word.
- **Where a frame's exposure begins to fade at both ends, and what "flip" names** (`DESIGN_PRINCIPLES.md`,
  "His to decide"; the report [Why 60 Hz ghosts](docs/reports/ghosting-at-60hz/), sections 8 and 11): the
  even step at ×16 is settled by his look of Sat 12 Dec 2026; open is whether ×4 should fade too (`msoft=0`
  in the address shows it; `mblur=1` the even step at every pace); and whether "flip" in his ask of Fri 11 Dec
  2026 was a flick of the picture or a generator's click.

## Done

- **The page lets go of the drawing contexts that it does not use** (item 54, 28 Dec): `src/rooms.js` knows the thirteen painters that have one,
  keeps a phone to seven, and brings each back when it is wanted. In Chrome with room for eight a visit of 226 pictures left 30 of them empty,
  and leaves none. Whether it still happens on his phones the telemetry says: the anomaly `context-lost`, with the painter's name.
- **The page calls two resting pictures blurry by their look, and a check reads one look** (item 49, 27 Dec): how wide a cell of the flow is was taken for
  a sign of blur, and now the ink's own fineness decides where the flow has nothing finer than its cells carry (`8e3967349`). `333∗` in the disc
  and the plain globe, at 1.2 and 1.3 px to a texel, were called sharp at every look of thirty, and `test/check-baseline.json` names neither.
- **The light steps where the governor goes a level down** (item 56, 25 Dec): the average of the ink's light is weighed by the pixels
  that the window has at level 0, at every level (`sizePicture`, `src/fluid-gl-frame.js`; `REQUESTS.md`, Thu 24 Dec 2026, 20:11). On the
  iPad's size and card the step from level 1 to 2 in the middle of a stroke is 1.0 % at the most on six views where it was 0.8 to 8.2, with
  the print stopped and running, in both themes; at level 0 the picture is the same to the bit. A second reader found 1.7 % on 23∞ and 2.1
  on 222f, as before, and with an Intel laptop's card 1.3 to 2.5 where it was 5.5 to 9.0.
- **The iPad's heat mark goes out in WebKit** (beside item 42, 25 Dec): with no time of the card told its queue alone cools it, in 120
  readings (`gpuHotNext`, `src/plan-fluid.js`). To look for in the telemetry: whether an iPad that is truly late loses more pictures now that
  the solver gets its turns back a second after the last late one.
- **Two generators that stand equally far have one order** (a bullet each of items 41 and 59, 25 Dec): in Chrome, on the iPad and in the page
  that a link opens (`standardGens`, `src/tc-group.js`; `REQUESTS.md`, Thu 24 Dec 2026, 20:11). So the square donut's own link has the colours
  of the page that made it, and the mirrors of `∗88` and its like stand as in Orbiflow Mini.
- **On a twisted handle every line with arrows is a loop of the surface** (item 57, 24 Dec): the back of the pants tells the line as it lies there
  (`loopRecord` and `endLine`, `src/pattern.js`; `REQUESTS.md`, Wed 23 Dec 2026, 17:42). Two sessions came to the same cure apart from each other.
- **The tiler on the band under a hand** (item 46, 24 Dec): the walk keeps its tiles and asks for each neighbor once. A drag of `642`'s and `oo`'s Quotient on the band costs the script half of what it did, and 28 random walks over 4.7 million tiles lose none (`REQUESTS.md`, Wed 23 Dec 2026, part 16).
- **The Jets' work is uneven from frame to frame** (item 40, 24 Dec): on a quiet machine every resting frame of the Jets has the same passes and the same time, to 0.1 ms. The 9, 16, 10 and 19 ms were read beside other work on the card. The globe's heavy step is mended (`REQUESTS.md`, Wed 23 Dec 2026, 12:40, part 8).
- **A quick drag in the Jets on the iPad: the flow in one picture, its ink in the next** (item 48, 24 Dec): tried to its end and not taken. "Jets print" ran through three times on a real card. But on the mini's quiet M4, old and new by turns at the iPad's size, the heavier of two pictures took 5.7 ms in place of 6.0 on `3333` and 6.2 in place of 6.5 on `433`, both at level 1, and 3.6 in place of 3.9 on the globe at level 2. That is four to eight percent, and the ink would stand one picture later under the finger.
- **The line that stands for a cut on a mirror polygon's plate grows with the cut** (item 20, 24 Dec): under Plain too such a surface stands
  on the shape that the scissors cut (`51a8e0ee6`; `ownInPlain`, `src/page-body.js`), so nobody sees the plate that had the line. `buildPlatePose`
  (`src/figure-plate.js`) still lays it as it did, and `test/open-end.test.js` still leaves the finite polygons out. (The flat `∗2222` keeps its plate
  under Plain. Its line grows as it should, up to a Length of 2.4, and stands from there to the slider's end at 5.)
- **Orbiflow Mini: the faults that its refactor found** (item 38, 23 Dec, his word: *"yes, feel free to fix all the bugs you find"*): Play that
  left its line, raced and broke, names that did not open, keys that did nothing and cards that stood still, with the smaller ones
  (`360c155f`, `167f4aa4`, `2ba50341`; `REQUESTS.md`, Wed 23 Dec 2026, 07:58). Five things stay as they were:
  - On 15 of 368 round names outside the catalog two generators come the other way round than in the full app, which puts them in
    order by a last digit. (So until 27 Dec: `9a74a29ef`.)
  - Quotient keeps cuts of five decimals on 11 surfaces. With exact ones `*2223` and `*2225` would no longer look as in the full app,
    and `*22222` and `*2233` would lose lines.
  - Two faint faults in the film of the backwards fluid were read out of the code, and nobody has seen them. The film was tuned so.
  - `npm test` in the root counts the helpers of `mini/test/` as tests, as it does those of the other folders.
  - The card is called Centre, as in the full app.
- **A name with half-funnels beside anything else is told what stands alone here** (item 23, 22 Dec): `3∗|∗`, `22∗|∗`, which threw in
  `conePoint`, and `f∗|∗`, `o∗|∗|∗`, which were drawn as another surface, are refused with a sentence and two names that open
  (`src/signature.js`, `test/half-funnels.test.js`). To build them is not asked for.
- **Draw goes up to infinity on Riemann's sphere** (item 28, 17 Dec): round the far point the card lays a cell of the plane with all of the drawing's
  ink in it, as far as the copies reach (`5806796f5`, `src/draw-pole.js`; `test/draw-riemann-pole.test.js`, over all 17 wallpapers). What no
  check reads there stands in item 29.
- **An unfolding for every surface that can have one** (item 13, 16 Dec): 144 of the catalogue's 148 surfaces have it (`673da80fa`, `6679426c4`,
  `87e932426`). `1`, `•`, `ff` and `22f` cannot, and have no key to it, at his note of Fri 11 Dec, 20:38. Since 24 Dec each opens by the page's own
  figure (`src/open-shape.js`; `o` and `∗∗` by formulas of their own), and a Length on the card changes the tile (`formOf`, `src/open-unfold.js`).
  The typed ones that have none, and the page of the audit, stand in item 23.
- **The daily page says where the count of skips changed** (item 21, 14 Dec). From `8d8a255` one run of
  late frames can cost several pictures. On his iPad the same motion could read 2.5 to 4 times higher.
  The trend table gives the parallel run rate from `skipRuns`, comparisons keep the units separate and
  `tailSkipsOf` adds each closing event's `n`. The lab still requires his approval of changed device code.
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
