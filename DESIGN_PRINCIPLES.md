# Design principles for Orbiflow

Orbiflow is the Fenchel–Nielsen page of `animated-groups-fable`, moved to this repository on Fri 11 Dec 2026. The
principles were written that day in the old repository, at his ask, typed in a session:

> *"Look at my voice notes when developing fenchel-nielsen-cut/orbiflow, specifically, look at the request which
> kept coming back. Several times, I requested something which could have been done more automatically. Distill the
> repeated requests into a smaller set of design principles, each one linking or each one giving an example of what
> the design principle would have prevented. … I need a better set of design principles so that when I add
> features, I don't have to go back and fix it. Each design principle must come with the reason why it exists
> there."*

They came here that afternoon, at his word: *"We're moving the Fenchel–Nielsen to Orbiflow. … port these
high-level lessons into that repo so that agents working on orbiflow repo know how to work with things (especially
the design principles)"*. The rules, the counts and his words are as they were written. Every statement about the
code was read again in this tree, at commit `bc93065`.

**Read this before you change the page.** One rule stands above the rest and eleven under it. The first part
gives each rule with its reason in two lines. The second part is the record behind each: the requests that came
back, in his words and dated, what the rule would have prevented, and how it is held in this code today. A rule
without its reason is argued away the first time it costs something, so the reasons stay in.

`QUALITY_GUIDELINES.md` (6 Dec: the Jets' sharpness, five gates) stands beside this file. Its post-mortem already
named the cause for the Jets: "per-case reactive patches instead of full-sweep" verification, regressions "one
orbifold at a time". This file says the same of the whole page, with the counts.

Dates are 2026, times are Pacific, as stamped on his notes. "The old repository" below is
[`animated-groups-fable`, folder `standalone/fenchel-nielsen`][old]: its `REQUESTS.md` has what was built for most
of these notes, and its README the reasons for how each part works. This repository's [`REQUESTS.md`](REQUESTS.md)
goes on from the move. [`LESSONS.md`](LESSONS.md) has what the work taught that is not a rule of design. The
page's console API is `window.orbiflow`; `window.fn` is the same object under its old name, which his notes and
the old record use.

[old]: https://github.com/yaroslavvb/animated-groups-fable/tree/1c654a526183a44bfd0f67267bb931ea1ef609ae/standalone/fenchel-nielsen

## The finding

From 2 to 11 Dec he spoke **459 notes** about this page, on 10 days (9, 29, 63, 80, 73, 66, 51, 31, 28, 29 a day).
I read every one and gave it one tag or more ([how this was counted](#counted)).

- **46** ask for something new and nothing else.
- **413, nine in ten, point at something that was already on the page.** 40 of those say in his own words that it
  had come back: *"still"*, *"again"*, *"didn't used to be the case"*, *"I asked"*.
- 377 fall under the rules below. Of the other 82: 41 are new asks, 22 are his taste on a shape or a colour (only
  his eye settles those), 17 are the Jets' sharpness (`QUALITY_GUIDELINES.md`), 2 are hosting.

## The principles

The counts are notes and days out of the 10; a note can carry several tags, so they overlap.

### 0. A note names a case; the work is the class

He names what is in front of him: one surface, one print, one pane, one pointer, one device. That is the example,
not the scope. Before you fix it, name the class it belongs to, fix it where the whole class is served, and test
the class. If you narrow on purpose, the first line of your report says to what and why.

*Because* 413 of the 459 notes went back to something shipped, and the record shows how: "Only the Twist rows, as
asked" (29 Nov), then *"the control should be uniform"* (4 Dec). [The record](#why-0)

### 1. Every list, every time · 81 notes, 10 days

Whatever you add (a print, a chart, a kind of surface, a pane, a control, a gesture, a level of detail) passes
every gate the others pass before it ships. The gates take their cases from the page's own lists and never from a
hand-written list of the cases he has reported. Adding an id to a list is enough to put it in every sweep. A category
may partition its view sets by a mathematical predicate (flat `wallpaper`, `frieze`, `rosette` via `euclidSubtype`;
spherical centrosymmetric `projdisc` vs non-centrosymmetric `lambert` via `sphereSubtype`), in which case the predicate
lives in one shared function and Principle 1 sweeps every chart over its matching subclass. A gate that cannot take
the new member fails; it does not skip it.

*Because* 81 notes are one cell nobody had opened (a surface in a print in a chart under a motion); he asked for a
sweep 13 times, each got a tool for that day's print, and the three newest prints are in none of the Play, ghost
or pop gates. *"This kind of thing should be caught automatically."* (11 Dec) [The record](#why-1)

### 2. One hand · 53 notes, 10 days

A gesture means the same in every pane and on every sheet, for every pointer. The Pencil is a finger everywhere he
is not drawing. Inertia, two fingers that slide, turn and zoom, the wheel, a swipe that dismisses, a tap outside
that closes, Escape and the arrow keys come from one place, so a new pane or sheet has all of them by using it. A
new gesture is added there, never in a pane.

*Because* inertia, the Pencil and two fingers were each asked for one pane at a time, and the code shows why: the
pointer is read in seven modules and `fling` is written twice. *"The pen on an iPad should behave … like the
finger."* (5 Dec) [The record](#why-2)

### 3. One shutter · 24 notes, 8 days

Everything drawn on the picture moves through the picture's exposure: the print, the lines (mirror, cut, twist),
marks, generator symbols, labels, cusps, the rim; in every pane and chart; under every motion (drag, fling, turn,
Play, a generator's click, a slider). No layer rides sharp over a blurred print.

The exposure itself has one rule (`src/exposure.js`; his words, Fri 11 Dec 2026: *"maybe I just need the trailing
motion [blur] and not the leading. I want things to look smooth at 60 Hz no matter what the speed is"*). A frame
shows the way the picture came since the frame before: behind the picture and never ahead of it; over the step it
really made, along the path it really took; at evenly spaced moments; averaged as light, not as the stored values
of the pixels. A shutter that breaks one of the four draws copies, or dims what moves, and the top line cannot
tell: it reads no pixel, and takes each shutter's word for where its moments stood.
`tools/perf/motion-naturalness.mjs --fingerprint` can.

A step too long for an eye to follow also fades at both ends: the exposure is averaged once more behind the
step (the soft end; a tent of two steps when whole). An even step turns a border into a ramp with two hard
ends, the ends of one frame meet the ends of the next, and an eye at rest sees them as copies a step apart: his
notes of Sat 12 Dec 2026 on `∗532` at ×16, on the iPad and the laptop, which the meter of that day graded
"none". The top line now counts what an exposure of a given length leaves (`src/ghost-model.js`, fitted to the
frames; `--ghosts-only` reads the same out of the frames). And a quality says how many moments carry an
exposure, never how long it is: where the full quality fades, a lower one fades as far (principle 7; the frame
in which the quality steps down is otherwise sharper than the one before it).

*Because* motion blur was asked for one layer at a time, fifteen of them, from cusp points on 3 Dec to the Clocks
on 11 Dec. [The record](#why-3)

### 4. Screen units, and a canonical first view · 36 notes, 9 days

What he sees is set in what he sees: pixels of his screen and the size of a feature on it, never the surface's own
units. The pen's width, the size of a blot, the speed of the flow and of Play, the size of marks and commas, and
how sharp the first view is are the same on every surface, chart, zoom and device. `2222` in its default view is
the reference he chose. Every surface opens in every chart in a canonical view: centred, the whole motif in sight,
room to scroll both ways, nothing black, and no turn before Play starts.

*Because* the pen's width came back 6 times in 6 days, in both directions, and the first view was fixed for one
surface at a time, 16 notes. *"The drawing scale should be proportional to the pixel size of my screen."* (10 Dec)
[The record](#why-4)

### 5. A choice is sticky · 18 notes, 6 days

Each choice he makes is one piece of state with one owner, and only he changes it: Play, the print, the chart, the
marks, drawing, the pencil, the way Play runs. No gesture, no switch of print, chart or surface, and no change of
quality resets it. Every piece of state is in the address, so a link reopens what he saw, playing if it played.
Both hosts open with the same defaults.

*Because* "Play must not stop" came back 11 times on 4 days; the first fix covered one print's Draw mode. *"That
control should be sticky."* (4 Dec) [The record](#why-5)

### 6. No dead press · 23 notes, 10 days

A control is in one of three states and looks it. It acts. Or it is gray and says why in a few words. Or it is
absent, because it belongs to another pane, print or mode. Whether it applies is one predicate that the button,
its key, the address and the telemetry all read. No press does nothing. A mark belongs to a layer and shows only
while that layer is on.

*Because* he asked for the same button to be gray on 6 Dec and again on 10 Dec, and pressed buttons that did
nothing. *"I just clicked on an unfold button, and it doesn't do anything."* (9 Dec) [The record](#why-6)

### 7. No change he did not make · 66 notes, 8 days

The picture changes only by what his hand does, and continuously in it.

- Under a slider, a drag or a zoom nothing appears, vanishes, or changes thickness, colour or brightness in one
  frame.
- The renderer's own decisions (quality level, resolution, method, cache, level of detail) are never seen: not
  when they switch, not when the motion stops, not at the first frame. If a cheaper picture stands in during
  motion, intensity and line width match across the levels and the way back is smooth.
- Motion starts and stops eased. Play starts from where the picture stands.
- The furniture holds still: the top line and the controls do not shift when a number changes.

*Because* this is the largest tag, and the renderer's switch between qualities alone was seen about 18 times. *"I
don't want to have these sharp transitions between qualities while I'm looking at the picture."* (7 Dec)
[The record](#why-7)

### 8. A simple picture is cheap · 48 notes, 9 days

Sixty frames a second on his devices, in every motion he uses, is part of a print's definition, and is measured
on the slowest device he holds before the print ships. The motions are his list: *"I care about zooming, scrolling
with the pen, and also clicking the generator. It should look smooth"* (6 Dec), with Play and a fling. What is
fixed is computed once: a sphere's tiling, a Voronoi under a rigid motion, a played path that is known ahead. The
first gesture is warm.

*Because* he made the argument himself six times in four days. *"This is a very simple pattern. I should be able
to spin it perfectly."* (8 Dec) [The record](#why-8)

### 9. Names, not paragraphs · 48 notes, 10 days

A control is an icon or a name. No sentence says what a press will show: he presses it. No description under a
name, no instruction for a gesture; the mathematics lives in the ⓘ cards. One name for a thing, the short one.
When he says he does not use a control, it goes; it is not explained instead. The page fits one screen on his
phone, on his iPad in landscape, and on his laptop, with targets a finger finds.

*Because* the same sentence was taken off one control at a time: the view selector's descriptions, three times in
four days. *"I think I should use less words and more icons."* (4 Dec) [The record](#why-9)

### 10. The meter agrees with his eye · 57 notes, 10 days

The top line and the telemetry are instruments of what he sees. When he sees a fault the page did not count, the
meter is fixed first and his case becomes its test; then the fault. When the meter counts what he does not see,
that is a bug of the same rank. A new print, pane or layer is wired into every meter (skips, pops, ghosts, sharp
or soft, quality) and into the telemetry's record of where he was, or it does not ship. A count he reads on the
page is a fault to close, not a figure to show.

**Sharpness is measured where the observer sees it.** Aim for uniform sampling in screen pixels after the
chart projection and render scale. Check both directions of local stretch at the center, top, bottom and
sides. Put finer simulation samples where one sample spans too many pixels. Preserve detail where it is
already sufficient. Check equal radii around a ring, both high corners of a half-plane and the center of
the disc. Report each region separately, with the screen size and grid limits. A single viewport average
can hide a soft region. See [The State of Sharpness](https://spacesheep.dev/@yaroslavvb/the-state-of-sharpness)
and the [catalog survey](tools/jets-sharpness.mjs), 15 Dec 2026.

*Because* 34 of these notes fell in the two days after honest instrumentation became a gate. *"There's obvious
skips, but there's no skips being registered."* (7 Dec) [The record](#why-10)

### 11. Approved is pinned; a fix is closed where he saw the fault · 48 notes, 9 days

When he says a thing is right, that state becomes a test the same day (a still, a number, a speed), so that no
later change moves it unseen. A note is closed on the device, the browser and the build he reported from; or the
first line of the report says that it was not, and what stood in. After a sibling session's commit lands, the
pins are run again before the page ships.

*Because* 40 notes say in his words that a thing came back, and the old `REQUESTS.md` says "Not tried" on 73
lines (a real phone, a real iPad, Safari). *"I like the old speed better."* (5 Dec) *"Still not working on my M5
Chrome."* (4 Dec) [The record](#why-11)

## When you add something

The number is the principle that asks for it.

| You add | Before it ships it has |
|---|---|
| a print | every chart it is listed for, at rest and in every motion (1); the shutter, its exposure fitted from frames (3: `tools/perf/motion-naturalness.mjs --fingerprint`); sizes and speeds in screen units (4); its key in the address (5); the controls that apply to it and no others (6); no pop at any slider or quality threshold (7); a frame count from his phone (8); a name, no description (9); every meter wired (10); by a point at infinity one even tone, and the pane's own mark there (0: the two browser sections on cusps take the prints from the page's list) |
| a chart | every print listed there across every surface in its matching subclass (1, filtered by its shared subclass predicate when predicated); the gestures of the other charts (2); a canonical first view and room to scroll (4); one quality over the whole chart, its edges too (7); a name only (9) |
| a kind of surface, or a catalogue entry | a default print and chart; a first view (4); every print listed or gray with a reason, and Cut, Unfold and Zip it up likewise (6); an unfolding that begins on its figure, the sheet over all of it and no fade of two shapes (7) |
| a new shape of a figure (`src/figure.js`, `src/rim.js`, `src/open-end.js`) | its print and its opening: a surface that has it is among those of `test/skin-sheet.test.js`, `test/open-way.test.js` and `test/open-tiling.test.js`, for the shape on the page is what Unfold opens and the scissors cut (7); and the shape as a function that others can read (`test/unfold-starts.test.js`), for the sheet of paper that opens where the sliders are so far at their ends that a number has no digit left |
| a pane or a sheet | the whole hand: every pointer, inertia, tap outside, pull, Escape, arrows (2); its place in the address (5) and in the telemetry (10) |
| a layer that lies on a picture: a canvas, a sign, a name, a line over a print | its row in `src/moving-layers.js`, which says the exposure that it goes through, or why it stands still (3: `test/moving-layers.test.js`); and no place of its own in the net, `node tools/sharp-layers.mjs --view 'scroll,turn,zoom,play,place:<its address>'` |
| a control | one predicate with a reason (6); an icon or a name (9); a key; a state key (5); room on his phone (9) |
| a slider | two fingers on a trackpad over it and over the keys of its line, with no press first (2: `wheelSlide` in `src/wheel-slide.js`); where it plays a motion, every place between the steps too (7) |
| a gesture | all panes and all pointers, in the same commit (2) |
| a piece of state | an owner, a default, an address key, and the list of what may change it (5) |
| a loop that draws | `pictureDue(t)` for when (8); its view in the browser section "a frame that WebKit began late" (1); its frames in the meter (10) |
| a level of detail, a cache, a second method | a crossing nobody can see, in a zoom and at the start and the stop of a motion, read in the pixels (7: the sections on his note of 11 Dec, 22:04); meters that stay true across it (10) |
| a meter | a trial against his eye on a device, misses and false alarms both (10) |

In your report, give one line for each principle the change touches: how it was checked, or that it was not.

## The record

<a id="why-0"></a>
### Why 0. A note names a case; the work is the class

This is what happened, again and again:

- 29 Nov, typed: *"for the twist controls, allow two fingered drag on trackpad to adjust them"*. Built the same
  hour; the old `REQUESTS.md` records "Only the Twist rows, as asked." Five days later (4 Dec 08:52): *"Right now, the
  twist parameter, I can adjust it using trackpad, but the length parameter, dragging doesn't do anything. I have
  to click. So … the control should be uniform."* And again that afternoon (14:17).
- 4 Dec 07:56: *"if I press play, rotation should not stop once I start drawing."* Built for "the Fluid print's
  Draw mode"; the old `REQUESTS.md`: "In Pan mode and on every other print a finger stops it as before." He asked
  for the rest on 6 Dec (twice), 7 Dec (twice) and 10 Dec (twice).
- Inertia arrived one gesture at a time, each after a note: one finger, two fingers sliding (5 Dec 16:45), two
  fingers turning (22:46: *"It worked, but there was no inertia"*), the zoom (6 Dec 16:09), the Surface under the
  Pencil (8 Dec 13:55), Zip it up (10 Dec 15:48: *"this needs to be uniform with other views"*).

The gates were built the same way: each is a list of the cases he had reported, so the next print inherited
nothing (principle 1).

**The classes of this page are its axes.** A note touches some of them; the siblings along those are the work.

| Axis | Members | Where the list lives |
|---|---|---|
| surface | 153 pre-coded; the catalogue; by kind: hyperbolic, flat (wallpaper, frieze, rosette), spherical (centrosymmetric, non-centrosymmetric); with cusps, mirrors, handles, cross-caps | `precoded()` in `tools/jets-list.mjs`; `FAMOUS.entries` in `src/famous-data.js`; on the page `orbiflow.famous.tree().entries` |
| print | the ids in `PRINTS`; 8 of them listed on an ordinary surface (the print named Ripples has the id `waves`, the one named Swirls `clocks`) | `PRINTS` in `src/print-kinds.js`, one row a print; on the page `orbiflow.state().prints` and `.listed` |
| chart | `disc`, `uhp`, `klein`; `globe`, `stereo`, `peirce`, `mercator`, `projdisc` (centrosymmetric S), `lambert` (non-centrosymmetric S), `lee` (the last two in the long list of the views alone); `plane`, `proj`, `riemann`, `ring` | `CHARTS` in `src/chart.js`, `SPHERE_CENTRO_CHARTS` / `SPHERE_NONCENTRO_CHARTS` / `SPHERE_CHARTS` (`sphereSubtype`, `sphereChartsFor`) in `src/sphere-chart.js`, `EUCLID_*_CHARTS` (`euclidSubtype`, `euclidChartsFor`) in `src/euclid-chart.js` |
| pane, sheet | Pattern, Surface, Zip it up, Unfold; the catalogue, the ⓘ cards, Time + Color, the view selector | `src/pattern-gestures.js`, `gl3.js`, `zipview.js`, `unfoldview.js`; `famous.js`, `about.js`, `tc-ui.js`, `page-views.js` |
| pointer | mouse, wheel, a trackpad's two fingers (Safari sends its own events), one finger, two fingers, the Pencil, keys | no list: each pane reads `pointerType` for itself (principle 2) |
| motion | drag, fling, pinch, turn, zoom, a Length or a Twist, Play, a generator's click, a switch of print, chart or surface | no list |
| device | his laptop (Chrome and Safari, its own screen and an external one), his iPad with the Pencil, his phone | no list; the telemetry says which he was on |
| host | GitHub Pages (`yaroslavvb.github.io/orbiflow`), Spacesheep (`@yaroslavvb/orbiflow`) | `AGENTS.md` |

**How to hold it.** For every note, before any code:

1. Write the class in the `REQUESTS.md` entry: which axes the note touches, and so which siblings. A spoken note
   comes with the telemetry of its minutes (`tools/notes-telemetry.mjs`), which says which surface, print, chart,
   device and build he had: the case he named, exactly.
2. Take the siblings from the lists above, not from memory.
3. Fix at the place the siblings share. If there is no such place, that is the bug: make one (principles 2 to 6).
4. Test the class (principle 1) and report the row: how many were swept, which failed, which were left and why.
5. Taste needs care; it is not a way out. *"30% slower"* on one surface is a taste in some unit. Find the unit in
   which it is the same everywhere (principle 4), apply it there, and list what else moved so that he can say no.

<a id="why-1"></a>
### Why 1. Every list, every time

81 notes on all 10 days are one cell of the grid that nobody had opened: one surface in one print in one chart
under one motion.

- 6 Dec 17:02, Voronoi on `442` jumping to diagonal stripes while scrolled: *"It's obviously a bug. … try out all
  the different domains and make sure I don't have this happening."* 17:18: *"I think I need to add more tests to
  catch problems like this."*
- 7 Dec 14:53: *"I just did [3333] and … zoomed in a little bit and pressed play. And the visualization looks
  completely broken."* 16:10: *"I think there is a gap in the testing. I think all the [orbifolds], when I press
  play in all the views … they should just work. … that needs to be some regression test to prevent this in the
  future."*
- 11 Dec 12:04, the Clocks ghosting: *"This kind of thing should be caught automatically."*

He asked for a sweep himself 13 times on 4 days: *"measure all of the jets for all of the linked [orbifolds] and
all of the views"* (5 Dec 15:45), *"a larger survey of all sliders"* (22:25), *"check the sizes, the scales across
all groups"* (23:44). Each ask got a tool for the print or the fault of that day:

| Tool | Its cases |
|---|---|
| `tools/jets-sweep.mjs`, `tools/waves-sweep.mjs` | every slider of every pre-coded surface; one script a print (the Geodesics had a third) |
| `tools/clocks-slide.mjs` (11 Dec) | every slider of every pre-coded hyperbolic surface, for the Clocks: the Ripples' steps, no browser |
| `tools/clocks-room.mjs` (11 Dec) | the 153 surfaces of the catalogue and the chips, for the Clocks: the room a scroll's place has against the most its piece has, its reach, and how much of a flat piece it covers; no browser, two seconds |
| `tools/clocks-sweep.mjs` (11 Dec) | the Clocks in a browser: 27 cases, his own views and one of each chart, each at rest, under a fast drag and a slow one, let go, and eight of them under Play |
| `tools/steady.mjs` | every slider of one surface, given as an address; the Voronoi's rims |
| `tools/tc-period.mjs` (10 Dec; 11 Dec 18:08) | Time + Color: the Jets' film against its assignment's law, a generator at a time, on the cases of a list; by hand, in real time. On 11 Dec: 11 cases of mirrors, turns and a slide on the plane, one on the sphere, two on the hyperbolic plane |
| `tools/jets-turn.mjs` (19 Dec) | Time + Color with a time reversal: do the copies that run backwards show the others' film, run backwards? The running Jets on 29 views (mirrors, turns, slides and glides of the plane; mirrors, handles, a cusp and funnels of the hyperbolic plane; balls, strips and rosettes; the colours moved); by hand, in real time |
| `tools/perf/play-all-views-gate.mjs` | Jets on 18 named surfaces (`24∞` and `3333` of his 7 Dec notes among them), Pebbles on 2 |
| `tools/perf/ghosting-metric.mjs` | nine named cases in `chain`, `jets`, `pebbles`, `commas` |
| `tools/perceptual-audit.mjs` | the whole catalogue by formula, for the Jets' sharpness; in a browser, a few named cases |
| in the old repository only: `tools/perf/slider-pop-survey.mjs` | six cases written by hand (`chain`, `jets`, `weave`) |

The first two rows did not come with the move. They were brought over the same day, unchanged, and run on these
sources as they are. Run that day over every surface that has a slider (91 of the 153), they are not clean: the
Jets jump 7 times on `∗22∗` and six Length sweeps of `ooooooo` throw; the Ripples leap 15 times, on `ffff`,
`oof`, `off`, `ooooooo` and `∗22∗`. The old tree gives the same lines for those surfaces, so the move changed
nothing there. The sweeps are in no npm script and in no delivery step, here or there: a gate that nobody runs
holds nothing. (The Geodesics had a sweep of their own; the print left the page on 11 Dec at his word, here and in
the old repository, and its sweep with it.)

At commit `bc93065` no tool takes its prints from `PRINTS`; `tools/check.mjs` reads `orbiflow.state().prints` only
to compare the list with a literal. So the three newest prints, Geodesics and Ripples (9 Dec) and Clocks (11 Dec),
are in none of the Play, ghost or pop gates, nor in the sharpness audit, and his notes found them one at a time:
Geodesics pixelated under a zoom (9 Dec 09:04) and still showing the pen button (12:34), Ripples ghosting (11:07)
and too small on the spheres (11:31), Clocks jerking on his phone (11 Dec 11:48), ghosting, and blinking at a
cusp (12:04, twice). That afternoon, still at the Clocks' first version (15:13): *"my clock animations are kind of
low quality. The design principle isn't being followed."* The Clocks got the two tools of the table the same day,
and the first run of the sliders' one found what no note had: at a step of a slider every scroll turned over at
once, sixteen times on a Length of `3333` (`REQUESTS.md`, the entry of 15:13).

**Would have prevented.** Most of the 40 broken cells, the 32 notes where a new thing lacked what the old ones
had, and his 13 asks for a sweep.

**How to hold it.**

- Today: `npm test` (`node --test`, 153 files), `npm run check` (`tools/check.mjs`: the built page in a browser,
  a section a note) and the tools above. When you add a member, add it to each of those lists by hand in the same
  commit, and say in the report which ones you ran.
- Today, since 11 Dec: `tools/ratchet.mjs` runs the browser checks against the ones known to fail on `main`
  (`test/check-baseline.json`) and refuses a new failure; `tools/contact-sheet.mjs` takes the page's own list of
  prints (`orbiflow.state().listed`) for its first surface, so a print added to the page is in the stills the same
  day (one surface and one chart: not yet the grid).
- From the night its jobs are installed (`tools/jerk-daily/launchd/install.sh --load`): Play at ×4 for every print
  of `orbiflow.state().prints` within a week, in every chart of its kind (filtered by shared predicates such as
  `euclidSubtype`/`euclidChartsFor` and `sphereSubtype`/`sphereChartsFor`), at night on the mini, with the page's
  meters: `tools/jerk-daily/lab/play4x.mjs` (Play only, and one surface of each kind a night: not yet the grid).
- Not built: one grid runner that reads surface × print × chart from the page (`orbiflow.famous.tree()`,
  `orbiflow.state().listed`, the chart lists) and takes each cell through the motions (rest, drag, fling, zoom
  through every quality threshold, each slider end to end, Play for ten seconds, a generator's click, a switch of
  print), asserting principles 3, 5, 6, 7 and 8 with the page's own meters. A sample of cells on every commit;
  the whole grid at night, on the mini.
- Today, of the devices (Thu 31 Dec 2026, Hub #684): on 11 December the Jets of a ball, which had stood still in every second picture, were mended on the tablet and the laptop, and the phones kept it, for their cards' sake. So for twenty days every ball flowed 30 times a second on the Pixel 10, on a page that counted 60. A mend
  that leaves a device out is a line in `QUEUE.md`, with that device's name.
- Not built: `PRINTS` in a module of its own that tools can import, so that a tool which names prints fails when
  the list grows past it.

<a id="why-2"></a>
### Why 2. One hand

53 notes on all 10 days say that a hand does one thing here and another there.

- **Inertia**, 7 notes on 5 days, one pane or gesture at a time (the list under "Why 0"), from 2 Dec 23:03
  (*"there is inertia when I use my finger on the iPad, but when I use the pencil, there is no inertia"*) to
  10 Dec 15:48 (Zip it up).
- **The Pencil**, 5 notes on 5 days. 4 Dec 23:35: in the catalogue *"using my finger clicks it, but if I touch it
  using the pencil … the button lowers, but when I release it, it doesn't do anything."* 5 Dec 23:25, the ⓘ card
  that a finger dismisses and the pen does not: *"So normalize more generally, the pen on an iPad should behave …
  like the finger."* Then twice more (8 Dec, 10 Dec).
- **Two fingers**, 6 notes on 4 days. 3 Dec 20:27: *"rotation should work in all of them."* 4 Dec 09:21: *"The
  two-finger thing on my macOS still does nothing."* 23:02: *"still not working on my M5 Chrome."* 8 Dec 14:28:
  Safari should zoom and turn at once *"the same way as is done on the iPad."* Then 11 Dec 12:07: *"something
  broke with my two-fingered navigation with the trackpad. It's now zooming in instead of rotating."*
- **Sheets**, 19 notes on 8 days about moving through the catalogue and the cards: left and right, a swipe, a
  swipe down, a tap outside; each for one sheet and one device. 8 Dec 09:43: *"the swipe left, swipe right on
  the catalog cards should also work on my computer."* 11 Dec 10:15: on the trackpad *"the swipe down doesn't go
  up."*

The code says why. At `bc93065` each pane reads the pointer for itself: `src/pattern-gestures.js` (Pattern),
`gl3.js` (Surface), `zipview.js`, `unfoldview.js`, `famous.js` (catalogue), `tc-ui.js` (Time + Color),
`page-ui-input.js` (sliders, keys, the pencil). `fling` is written twice (`src/gl3.js:1817`,
`src/pattern-gestures.js:415`). Whether the Pencil counts as a finger is decided in four files: `soft` includes the
pen in `pattern-gestures.js` and leaves it out in `gl3.js`, `zipview.js` and `unfoldview.js`, each with a `pen`
flag of its own. Escape is handled in nine modules. The shared pieces exist and are partial: `turn.js` (the
Surface, Zip it up and Unfold, not the Pattern), `release.js`, `wheel-kind.js` and `wheel-route.js`,
`sheet-pull.js` (the pull down: the ⓘ cards and the catalogue only), `slide.js`. `wheel-slide.js` is whole: two
fingers over a slider slide it, and all of the page's sliders take them from there (Length and Twist, Unfold, Zip
it up, the Viscosity, Play's pace; 12 Dec, for his note of 19:50. Length and Twist alone had it since 4 Dec).

**Would have prevented.** The 14 notes on inertia, the Pencil and two fingers (four of them are on two of the
three), and most of the 19 on sheets: each says "it works there, not here".

**How to hold it.**

- Today: `test/hands.test.js` and `test/pattern-gestures.test.js` hold single cases. When you change what a
  gesture does in one pane, change the other panes in the same commit, and fill this table in your report: pane
  or sheet × pointer × {slide, turn, zoom, fling, tap, swipe, dismiss}.
- Today, of the keyboard and a pinch (Wed 30 Dec 2026, Hub #670): who has Space goes by how the keyboard came to where it is, by the Tab key, an arrow or a press of a hand, and that is asked in one place
  (`hearHowItCame`, `src/page-keyboard.js`); a pinch beside the picture goes to what lies in front, from one place too (`pinchesBesidePicture`, `src/page-ui-input.js`). Escape puts a list or a board away from there
  wherever the keyboard is, and a card that has the keyboard still hears it by itself. `test/keys-after-a-press.test.js` asks for Space and for the pinch over all that can be pressed.
- Today, of a second tap (Wed 30 Dec 2026, Hub #671): tapped twice at one place a key opens and shuts, and nothing else is pressed, by a finger, a mouse or a pencil. One place decides that (`ownPlaces`, `src/float-place.js`), for every key that says whether it is open, so a new key that opens something
  has it with its `aria-expanded`. (A tap that comes more than 0.6 s later is one on what is seen there.) `tools/check/ui/tapped-twice-at-one-place-a-key-opens-and-shuts.mjs` asks it of the page's keys.
- Today, of the place under a hand (Thu 31 Dec 2026, Hub #688): a pinch, a twist, a wheel and two taps hold it in every pane, the Surface's shape and the patch of Zip it up too. One file decides it, `src/figure-hold.js`, and a new hand asks it (`looks`, `take` or `grip`, `goes`, `lifts`; and two fingers `createPair`, which tells a pinch from a slide).
- Not built: the one gesture module every pane takes its slide, turn, zoom, fling, tap and swipe from; the one
  sheet behaviour (open, close, back, next, tap outside, pull, Escape, arrows) every sheet uses; the table above
  as a test.

<a id="why-3"></a>
### Why 3. One shutter

24 notes on 8 days, most of them naming one more layer, chart or surface that had been left out: cusp points
(3 Dec 17:23), the twist line on the Surface (17:49), the mirror line (18:38), labels (20:17), generators as they
turn (4 Dec 08:48), the friezes (09:26), the Jets on `3333` (15:40), the bright lines of `∗432` (5 Dec 10:21),
Pebbles on his phone (11:20), generator symbols on the Surface (6 Dec 07:03), the ring chart (19:34), the
conformal ring (8 Dec 12:35), Ripples (9 Dec 11:07), generators again (11:11), Clocks (11 Dec 12:04).

The old `REQUESTS.md` shows the shape of each fix (the friezes, 4 Dec): "The blur was there and not reached …
Wired; no new blur."

**Would have prevented.** Those fifteen and the notes that repeat them. The rest are about the blur itself: its
edges (5 Dec 22:37), a fast scroll that looks jagged (6 Dec 12:00), blurring one way only (8 Dec 14:00).

**How to hold it.**

- Today: the top line counts ghosts by a formula that reads no pixel (`computePerceptualGhosting`: on
  12 Dec 2026 it graded the Ripples at ×16 "none" on a build whose smear lay a frame ahead of the picture as a
  comb). `tools/perf/motion-naturalness.mjs` reads the frames: it plays a view at 60 Hz and again at 240 Hz
  with no shutter, scores what an eye at rest and an eye that follows would see of the one against the other,
  beside ideal shutters, and with `--fingerprint` fits when a frame's light was gathered (its centre, its
  length, the light kept). Its "copies" line reads the comb a frame keeps along its own motion, which the
  score's eye is too soft to see and a steady lead hides from it. It knows 19 views: the pane, the globe, the Clocks, the Ripples and the fluid's
  stand-ins under Play at ×4, ×8 and ×16, a drag and a generator's click. Every shutter of the page was fitted
  with it that day and brought to the exposure's rule (the report:
  [Why 60 Hz ghosts, and what a natural blur is](docs/reports/ghosting-at-60hz/); `REQUESTS.md`, the entry of
  Fri 11 Dec 2026, 20:30). `tools/perf/ghosting-metric.mjs` is older and steps its reference at 1.39 ms, less
  than the 3.6 ms the page's pacer takes for a burst of frames: read its numbers with that in mind.
- Since Sat 26 Dec 2026, when he asked of this principle *"why do I keep finding new cases?"*: a layer declares its
  exposure in `src/moving-layers.js`, and `test/moving-layers.test.js` fails for one that declares none. Whether the
  picture keeps to it is read from the picture, by `tools/sharp-layers.mjs`: one still in the middle of a motion
  against the mean of the sharp pictures that it went through, over every print, chart and stage of the page's lists,
  and every canvas and label in sight, whoever draws it. A box stands where something rides sharp, with the canvas
  that it is on. The views that mattered most are a section of the browser's checks.
- Not built: that net and the measure of the shutters run each night (principle 1; `QUEUE.md`, items 16 to 19, which
  also list what the exposure still leaves out).

<a id="why-4"></a>
### Why 4. Screen units, and a canonical first view

36 notes on 9 days re-tune one surface at a time.

- **The pen**, 6 notes in 6 days, both ways. Too thick: 5 Dec 16:42 (*"it basically fills everything up"*),
  6 Dec 07:08 (*"make them 30% smaller"*), 7 Dec 16:04 (*"something changed, where on my [phone] it's now
  painting too thickly"*). Too thin: 8 Dec 15:53, 10 Dec 14:49. He gave the rule twice. 6 Dec 18:15: *"the effect
  needs to be similar on the perceptual way on my pixels, not on the underlying thing."* 10 Dec 14:49: *"The
  drawing scale should be proportional to the pixel size of my screen."*
- **Speed.** 4 Dec 17:03 (twice as fast on `o`), 19:18 (30% slower in the half-plane), 5 Dec 17:30 (30% slower
  again), 6 Dec 22:19 (a rosette, half the speed). 5 Dec 23:15, after a change made the spheres fast: *"If I open
  the default view in all of the [orbifolds] the turbulence should feel kind of going at the same speed. So do a
  double check on all the [orbifolds]."*
- **Scale.** 5 Dec 23:35: *"I want to make sure that in all the groups the starting scale is similar to the
  [2222] group. So that's like the size of the features I'm expecting."* Nine minutes later, on another surface:
  *"the scale is off again … check the sizes, the scales across all groups."*
- **The first view**, 16 notes on 7 days, a surface at a time: `23∞` (3 Dec 19:23: *"I need some kind of
  canonical orientation"*), `∗2223` (4 Dec 14:02), `∗246` (14:31), `∗642` (20:14), `of` three times (the ceiling
  of the half-plane), `oof` (6 Dec 13:24), a turn of 90° before Play (6 Dec 18:40), `o` opening black (7 Dec
  09:39), `∗6•` (21:30: *"It should really show the whole rosette by default"*), the friezes (11 Dec 11:41).

**Would have prevented.** These 36, and part of the 42 notes on sharpness: a wrong first scale reads as blur
(5 Dec 23:35: *"I suspect maybe there is a difference in scale"*).

**How to hold it.**

- Today: `tools/perceptual-audit.mjs` measures the Jets' sharpness over the whole catalogue;
  `QUALITY_GUIDELINES.md` gates it. `tools/pen-width.mjs` reads the pencil's width on the screen for sixteen
  hyperbolic surfaces, or the ones named to it (made for his note of 10 Dec 14:49; brought over with the sweeps).
  Nothing measures a speed or a mark across the catalogue.
- Not built: one function from (surface, chart, viewport) to the first view, with its invariants written down
  and swept with stills; one conversion between screen pixels and the model's length at a point of a chart, used
  by the pen, the blots, the marks and the speeds; a sweep that reads the feature's size in pixels and the
  flow's pixels a second at the first view of every surface and flags what is far from `2222`.

<a id="why-5"></a>
### Why 5. A choice is sticky

18 notes on 6 days.

- **Play**, 11 notes on 4 days. 4 Dec 18:04: *"if I start the play animation, that control should be sticky, so
  switching the visualization and other parameters should not turn it off. Actually, maybe even switching to
  different [orbifolds] should not turn it off."* 22:18: *"So the play should be decoupled."* 6 Dec 18:40: *"the
  play should continue playing even if I interact with it."* 7 Dec 14:53: *"when I'm drawing, the whole animation
  stops. This … didn't used to be the case."* 10 Dec 14:42 and 14:59: it stops again under the Pencil and under
  a drag.
- **The print.** 5 Dec 17:25: *"I just switched to a different orbifold, and it used to have [Jets] selected, but
  then it switched to Voronoi. There should be some persistence."*
- **The marks.** 5 Dec 23:18: *"the generator should be sticky and shouldn't just turn on."*
- **The way Play runs.** 7 Dec 19:46: *"I just zoomed in, zoomed out, and it changed directions."* 8 Dec 13:35:
  *"Every time I press play and stop, it starts scrolling in a different direction."*
- **The address.** 4 Dec 11:58: *"the state of animation being playing, that should be part of the state that's
  recorded in the URL."*
- **The hosts** (a note outside the 18). 7 Dec 21:16: the Spacesheep copy opened light where the GitHub one
  opens dark.

**Would have prevented.** 9 of the 11 notes on Play (two are about how long a played path lasts) and the 5 above
on other state. The other two of the 18 are a new ask (a played path that a link can carry, 6 Dec 18:41) and the
black first view of `o` (7 Dec 09:39, principle 4).

**How to hold it.**

- Today: the address is written in one function, `fullAddress` in `src/page-address.js`: the surface (`k`, with
  `p` and `c`, or `e`), then `chart print marks jets visc tc each fig inks a v copy z dp eye sv g s tab dec info toy gk zip unf side hand`,
  Play's path (`rate`, `dir`) and `play`. `tools/check.mjs` round-trips many of them, a section a note.
- `hand` is what a hand has done with the picture that Unfold has laid open (his "Slide it", 24 Dec 2026). While it is
  there, `v`, `z` and `pan` say how the Pattern stood before the hand, for which copy of the tile lies open goes by that;
  and the Lengths, `z` and `unf` have all their digits, for how far a hand may take the picture goes by them.
- `side` is the side of the closed figure that was cut, `front` or `back`, where the eye has gone round to the other one
  since: a page that opens on the picture cuts the one that its eye sees (his note of Fri 1 Jan 2027, 14:04). And where
  Unfold itself has stood the Pattern of `oo`, `ooo` and their like about the middle of the tile, `v` is not there: the
  page that opens does the same.
- `unf` is the place that a page which opens on this picture has on the way: that is laid out as Unfold opens, by how far
  the Pattern has to go at its end. While Unfold stands open `dec` says which shape it has opened: the one that the
  scissors cut comes with them, and has its copies another way round than the page's own.
- `s` has a letter or a digit for an end that has one, and for any other a dot and its place in the row of features (`.0`
  to `.z`; the corners of a mirror have only that, since 25 Dec 2026). A Length or a Twist that nobody has changed is read
  as the surface opens with it, to the last digit. `theme` stays where an address asked for it. That nobody has chosen the
  print is not said in the address, for the daily tracker refuses a link with a word it does not know: the tab remembers
  it (`whoseIn` in `src/page-url.js`).
- `copy`, with Time + Color, and `dp`, on ∗238c, say which copy of the pattern `v` is told from: the page tells it from
  whatever tile the middle is on, and until 25 Dec 2026 a link made after a drag came in other colours.
- `patch` is the eye of Zip it up since Wed 30 Dec 2026 (Hub #679): how a hand has turned its ball, how near it is, and what two
  taps have taken it aside. Until then a link and a reload opened it from the front.
- Since 12 Dec Play waits while the pattern is out of sight and goes on when it is back (`held`, `seen`,
  `sightChanged` in `src/play-controller.js`). Its key stays pressed and the address keeps `play=1`. What stops it:
  its key, Space, a cut's target, the scissors. The way home does not, by any hand, since 17 Dec (`wayHome` in
  `src/page-places.js`: Reload's press and its list, the keys 0 and Home, a double click on the picture; see "Settled by a
  later note"). Where a path was chosen in Play's card since it opened, its key and Space put the card away first, and
  Play goes on (his note of Wed 23 Dec 2026, 10:54; `press` in `src/page-pops.js`). A new pane or sheet that hides the
  pattern calls `playCtrl.sightChanged()` and gets a row in the sweep of twelve ways (`tools/check.mjs`, "his notes
  on Play").
- Not built: a table of state (key, owner, default, in the address or not, what may change it), and a test that
  performs every action along every axis and fails when a key the action does not own has changed. A new key or
  a new action is then one row.

<a id="why-6"></a>
### Why 6. No dead press

23 notes on all 10 days, after two typed asks of 29 Nov to gray the chips that can take no further cut.

- **Gray.** 6 Dec 00:07: *"When no cuts are available, the cut button should be grayed out."* 10 Dec 17:28, the
  same button: *"should look grayed out, and when I click it, maybe it'll give a message, something like 'No
  adjustable parameters.'"* 11 Dec 11:36: *"If a period has no possible settings, gray it out."*
- **Dead.** 4 Dec 20:13: *"Toy does nothing, so you can remove that."* 9 Dec 10:28: *"I just clicked on an unfold
  button, and it doesn't do anything … I want to instrument it so that clicks that fail to go anywhere is
  reported in the telemetry, but also fix it."*
- **Not of this view.** 3 Dec 18:04 (the print's selector on the Surface), 18:45 and 8 Dec 14:29 (Zip it up
  while cutting or unfolding), 9 Dec 11:54 (Cut while unfolding), 9 Dec 12:34: *"The new geodesics visualization
  still has the pen button. The pen button should only … activate with jets."*
- **Gone from under his hand.** 24 Dec 11:03: *"When I start unfolding, the cut button disappears and is replaced by
  the layers. I need a better location for the cut button, so I can always activate it."* The cutting stays off while a
  surface unfolds, as he asked on 9 Dec. The key stays, and a press takes him there: the surface folds up, and the
  scissors are on. A key that is of no use in a view but leads out of it keeps its place, and no other moves into it.
- **The models' key under the scissors: answered.** Asked whether it should stay in sight on the surfaces that open with the
  scissors on; typed, Tue 29 Dec 2026: *"sure, it should stay visible"*. It shows the page's own shape there, which is what the
  scissors cut, and a model's tile puts them away and brings the model. Under Unfold and Zip it up it still stands aside.
- **Marks without their layer.** The dashed mirror lines drawn with the marks off: 5 Dec 11:13 (*"make sure
  marks like this are only drawn when I turn on the generator visualization"*), 11:16, 7 Dec 17:02.

**Would have prevented.** Most of the 23: a control or a mark whose rule for showing was written at the control,
not asked of the model. (A few are new asks: a switch for the marks, 4 Dec 14:45.)

**How to hold it.**

- Today: four places do it, each in its own way. The Kagome's print answers `{ ok, reason }` (`kagomeOk` and
  `kagomeReason` in `orbiflow.state()`). The scissors are gray on a surface with nothing to cut or adjust, and a
  press says "No adjustable parameters" (`RIGID_SAYS` in `src/page-words.js`, for his note of 10 Dec 17:28). A period of
  Time + Color with no setting is gray and says why (`src/tc-ui.js`, 11 Dec), and so is a count of colors with no
  coloring; a half on which no offset can be set says "No offsets here" and shows no control but, under Color, the
  subgroups (`openingOf`, `plainHalf`, 12 Dec). Unfold's key has all three states:
  it acts; where the surface's unfolding is not made yet it is gray and a press says so; where the surface can
  never be unfolded (no symmetry, all funnel, a bad orbifold) it is absent (`unfoldWhy` and `UNFOLD_NEVER` in
  `src/page-guests.js`, one predicate for the key, its press and `orbiflow.state().unfoldWhy`; 11 Dec, with his ask for
  the missing unfoldings, when the key was gray on all of them, and his note of 20:38 that evening on `•`: *"In
  such cases, you can just hide the folding button"*). Since 14 Dec Unfold and Zip it up have one key on the Surface
  and a switch at the end of each one's strip, and one predicate says what each of the three is: it acts, it is gray
  with a reason, or it is absent (`guestKeys` in `src/page-guest-kinds.js`, read by the keys, their press and
  `orbiflow.state().guest`). On a surface whose unfolding is not made yet the key brings
  Zip it up, and the gray Unfold is the switch on Zip it up's strip (his notes of 14 Dec, 10:00 and 15:12). A slider
  of a cut whose line is at the rim of the pattern
  shows nothing there: the target on that cut's card is lit and flashes, and nothing is said (`hint` in
  `src/page-cuts.js`, `syncFar` in `src/page-words.js`; until 11 Dec the pattern slid to the cut by itself, and for that night a sentence
  said where the cut was: see "Settled by a later note").
  In Time + Color, a permutation set for one generator that the group does not allow moves the others with it
  where some coloring has it, and the card says who followed; where no coloring of the surface has it, it is not
  taken, the card says so for a moment, and the press is told once as one that changed nothing (`tcMend` in
  `src/tc-kernel.js`, `setPerm` in `src/tc-edit.js`; his note of 11 Dec 21:55: *"it should not allow me to do
  it. … or it should modify the other permutation to match"*). The telemetry records a press that changed nothing (`dead-click` in `src/skip-log-capture.js`). `canCut` in
  `orbiflow.state()` is read back from the button, the wrong way round.
- Not built: `applies(model, state) → { ok, reason }` for every control, read by the button, the key and the
  address; a sweep that presses every enabled control on every kind of surface and fails when neither the state
  nor the picture changed, and fails on a gray control with no reason.

<a id="why-7"></a>
### Why 7. No change he did not make

66 notes on 8 days, the largest tag.

- **The switch between qualities**, about 18. 6 Dec 15:35: *"it was a sharp jump. So I need to figure out how to
  make this transition smooth, either real or fake."* 7 Dec 14:31: *"it abruptly dropped into low quality in the
  middle of playing. … I don't want to have these sharp transitions between qualities while I'm looking at the
  picture."* 8 Dec 12:39: *"the approximation quality needs to respect the intensity."* 12:40: *"When it stops
  scrolling … the thickness jumps."* 14:13: *"when I pause, there's a pop."* The top of the half-plane picture,
  blurry or switching as it scrolls: 7 notes, 4 to 10 Dec.
- **And the ink's own way.** As a motion began the page carried the Jets' ink by a coarser way, in the class of his note of 7 Dec,
  14:31, until Fri 1 Jan 2027 (Hub #687). No check saw it in 24 days, for the checks of sharpness looked at pictures that stand.
- **Sliders.** 5 Dec 22:25: *"I want to avoid the sharp changes in the image … maybe I can do a larger survey of
  all sliders and find the ones where … small shift in slider creates a large jump."* The rule was his already
  on 30 Nov, for the sliders (`tools/waves-sweep.mjs` cites it). The renderer's own switches were not put under
  it, and he reported them about 18 times.
- **Things that vanish or swap.** 4 Dec 07:56: *"the circles kind of just disappear when they get to the edge."*
  6 Dec 17:02: Voronoi turning to diagonal stripes while scrolled.
- **The first gesture**, three times: 7 Dec 09:20, 8 Dec 13:56 (*"maybe some pre-warming needs to be done"*),
  9 Dec 09:17 (*"something needs to be pre-warmed so that the first scroll doesn't take so long"*).
- **The furniture**, twice in one afternoon. 6 Dec 15:54: *"pad it properly so that they don't slide around."*
  18:29: *"pre-allocate some space."*

**Would have prevented.** The 18 on the switch and the 3 on the first gesture outright: both are the page's own
doing. The rest once principle 1 runs each slider and each stop through the pop counter.

**How to hold it.**

- Today: the top line counts pops, and `tools/perf/verify-telemetry-pops.mjs` checks that count. `tools/steady.mjs`
  and the two per-print sweeps check that nothing leaps under a slider; on 11 Dec neither sweep was clean (the
  record of principle 1 has the surfaces). `tools/perf/slider-pop-survey.mjs` (six cases, in a browser)
  stayed in the old repository.
- A new level of detail, cache or method ships with its crossing measured: the frame before, the frame after,
  and their difference beside what the motion alone accounts for.
- Not built: that measure as a gate over the grid (principle 1): each slider end to end, a zoom in and out
  through every threshold, the stop after a motion, the first gesture after a load, Play's start and stop.

<a id="why-8"></a>
### Why 8. A simple picture is cheap

48 notes on 9 days, and his own argument six times in four days:

- 8 Dec 13:18: *"It's just a sphere, so can't you just pre-compute the coordinates on a sphere and just shift it
  rather than re-rendering?"*
- 8 Dec 13:47: *"this is such a simple thing. It should be optimized."*
- 8 Dec 14:01: *"This is a very simple pattern. I should be able to spin it perfectly."*
- 8 Dec 14:13: *"Isn't this a simple animation? Why is it low quality?"*
- 8 Dec 14:35: *"When I press play, it should be able to go much smoother because it knows the future."*
- 11 Dec 10:23: *"I should figure out maybe how to cache something, so that I can scroll through quickly."*

New work met it at once: Pebbles on his phone (5 Dec 11:20), Ripples at 24 frames with a cut open (10 Dec
14:24), a time offset in the Jets on `632` (11 Dec 10:23), Clocks at 58 frames on his phone (11 Dec 11:48: *"That
shouldn't happen"*). One finger dragging at 45 frames where two fingers hold 60 (10 Dec 12:11) is principle 2
again.

**Would have prevented.** The notes on each new print and option, which shipped measured on a desktop card or
not at all: the old repository's `tools/clocks-drag.mjs` says of itself "by hand, not part of the checks" (it
did not come with the move).

**How to hold it.**

- Today: `tools/perf/bench-*.mjs` (desktop, Safari, Android, iOS; `npm run perf:*`), `tools/perf/scenarios.mjs`
  (no scenario for `jets`, `waves` or `clocks`), `tools/perf/eval-fleet.mjs` (mostly `jets` and
  `chain`; nothing for `waves` or `clocks`). His standing word of 3 Dec is that 60 Hz is the target; `AGENTS.md`
  has the policy that came of it.
- Measure before you tune (principle 10): a number from the device he held, then the change.
- `npm run gate` ends with `node tools/perf/budget.mjs`, a sample of the views: what a picture of each asks of the browser (passes,
  pixels, calls of the canvas, bytes, programs, lines of script), held to `data/budgets.json`, and who asked. The whole list, 444 views
  on three classes of device, takes some forty minutes of the mini. A new print is held to what nine in ten of the others ask for.
  Not built: what a picture may take on his devices.

<a id="why-9"></a>
- Tue 29 Dec 2026, `∗333` in the Quotient on his phone: the page had halved the picture's size and went on losing one in six, for the card was late with 1,650 calls and not with pixels. A print that is laid copy by copy is one mesh, and is counted in draws and calls on the phone's class before it ships (`tools/perf/budget.mjs --class phone`).

### Why 9. Names, not paragraphs

33 notes on words, on all 10 days, mostly the same sentence taken off one control at a time.

- 3 Dec 21:46: *"the text is unnecessary. You can just drop it."* 4 Dec 16:12: *"I think I should use less words
  and more icons."* 4 Dec 17:05: *"The Voronoi chain mail could just be called Voronoi."* 5 Dec 10:46: *"Just
  the zipper icon is sufficient."* 5 Dec 23:23: *"get rid of the drag to turn description. It's already obvious."*
- **The view selector**, three times in four days, because each fix reached the charts in front of him. 7 Dec
  21:18: *"there's too much detail. … You don't need a paragraph about it."* 10 Dec 12:44: *"I just need the
  labels, like Poincaré disk. Drop the description."* 10 Dec 14:20, on the iPad, for the sphere's charts: *"I
  want to get rid of the words."*
- Still on 11 Dec: *"I think it's too noisy"* (10:20, Time + Color), *"Replace the time plus color and viscosity
  words with appropriate icons"* (11:42).

And 19 notes on 9 days on fit: targets too small to hit (4 Dec 10:50: *"should be at least 50% larger"*; 13:51:
*"I'm missing it"*; 9 Dec 12:00; 10 Dec 14:23), a layout that fits the iPad and not the phone (5 Dec 15:14), a
cut's sliders below the fold (6 Dec 16:58: *"it doesn't fit on a page"*), a button that jumps between panes
(5 Dec 15:57).

**Would have prevented.** Most of the 33 on words, and the fit notes that are a size or an overflow (about half
of the 19; the rest are his choices of where a thing goes).

**How to hold it.**

- Today: per note, in `tools/check.mjs`. His screens are one table, `tools/lib/devices.mjs` (five devices, and
  the page's sizes in Spacesheep's frame), and `tools/contact-sheet.mjs` makes a still of every print at each of
  them, in both themes, and fails on a page that runs off the side. The checks of `tools/check.mjs` still have
  sizes of their own (`QUEUE.md`, item 4).
- A view's name has a capital for its first letter and for a person's name, and no other
  (`test/views-note.test.js`, 12 Dec).
- A kind of generator has one word wherever one is named or told of: `KIND_WORDS` in `src/gen-names.js`, and the same
  in Mini (his note of 23 Dec, 11:01: *"I have slide and I have translation, but I think they're both translations"*;
  `test/gen-names.test.js` reads every row of Time + Color, `test/play-way-dial.test.js` every line of Play's list).
- Not built: a check that walks every pane and sheet in every state (a cut open, Unfold open, each picker open)
  at his sizes (that table) and fails on a visible sentence outside the ⓘ cards, on a target under 44 px, on a
  control out of sight, and on a control that moved when the pane changed.

<a id="why-10"></a>
### Why 10. The meter agrees with his eye

57 notes on all 10 days; 34 of them on 7 and 8 Dec, right after `QUALITY_GUIDELINES.md` (6 Dec) had made honest
instrumentation its second gate. My reading: the gate was right, and it was built for the Jets' sharpness, the
case of that week; skips, pops and ghosts on the other prints and on the spheres were left to his eye.

- **Unseen by the meter.** 7 Dec 19:43: *"there's obvious skips, but there's no skips being registered."* 19:45:
  *"things are super blurry, but the diagnostics are saying things are sharp."* 21:27: *"instrumentation is
  broken for the spherical visualization."* 8 Dec 12:40: *"it's a noticeable jump, but it's not recorded under
  pops."* 8 Dec 14:23: *"It says it's sharp and high quality and no skips, but I'm seeing obvious skips."*
- **Seen only by the meter.** 8 Dec 13:24: *"it's registering a lot of skips, but I'm not really seeing the
  skips."* 13:27: *"it's counting a lot of skips, but I just don't see them."*
- **New layers and panes.** 9 Dec 11:11: *"The generators are exhibiting significant ghosting, but it's not
  reported in the telemetry."* 11 Dec 11:04: is the Unfold view in the record? 11 Dec 12:04, Clocks: *"this is
  not showing up in [the] ghosts."*
- **Counted and left.** 7 Dec 11:27: *"I am scrolling on my [phone] right now and noticing pops, and they're
  recorded, so why aren't they fixed?"*
- **Where the page cannot see.** 8 Dec 14:39: the skips appear when the second display is unplugged and go when
  it is back. The page cannot count frames the window server drops; where that is so the meter must say it does
  not know, not show 0.

**Would have prevented.** The 34 of those two days, had the meters been tried against his eye on his devices
before the top line was trusted; and the notes on each new layer.

**How to hold it.**

- The two numbers of the line are one account (`src/skip-account.js`, 12 Dec): the rate is the page's own less the skips
  of the last second. A new witness of a late picture books its loss there, through `lose()` in `src/vsync.js`, and
  never keeps a count of its own. A witness that says only that there was much to do (the GPU's work, the script's)
  adds nothing to what the clock and the handovers have timed. The section "one account" sweeps screens, engines and
  motions.
- Today: a note has a time, and the page's telemetry has the episodes around it (device, picture size, zoom,
  build). `tools/notes-telemetry.mjs` sets each of a day's notes beside them, at his word of 11 Dec: *"the voice
  notes need to be linked with telemetry"* (`AGENTS.md`, "His notes and the telemetry"). `tools/repro-episode.mjs`
  replays one. The order of work: read the episode, reproduce it, make the meter see it (the episode is the
  test), fix it, read the meter clean on his device.
- Check the build in the episode before you change anything: a tab on an old build is not a fault of the new
  one.
- His words name the device and the view before the telemetry does: `tools/notes-telemetry.mjs` puts the views of
  the device he names first, and says when that device reported nothing in those minutes.
- After a publish, `tools/telemetry-hosts.mjs` sees that the page reports from both of its hosts.
- Not built: a table of meter × layer and pane saying what each meter watches, checked by a test, so that a new
  layer is a column that must be filled; the false alarms of 8 Dec as cases of that test.

<a id="why-11"></a>
### Why 11. Approved is pinned; a fix is closed where he saw the fault

40 notes say in his words that a thing came back, and 9 approve one.

- **Back.** 5 Dec 23:15: *"I think some change just got pushed, which made the spherical symmetries much …
  faster. … I like the old speed better."* 7 Dec 16:06: *"So something got introduced recently."* 17:03: *"the
  artistic quality went down relative to yesterday."* 21:37: *"I like the original one."* 11 Dec 11:38: *"I
  asked to remove the dot … I'm still seeing the dot."* 12:07: *"something broke with my two-fingered
  navigation."*
- **Right, and worth a pin.** 5 Dec 17:28, the half-plane under the Pencil: *"It's working quite nice, and I want
  to reuse the same experience for everything else."* 5 Dec 23:48: *"the scale looks fine … I'm using this kind
  of scale."* 10 Dec 15:16: *"the turbulence modification and default scale looks great. So keep that."*
- **His devices.** 107 of the 459 notes name what was in his hand (by a word match): the iPad 40, the laptop 29,
  the phone 26, the Pencil 15, Safari 5. At `18f17d7f` the old `REQUESTS.md` has 153 entries and says "Not tried"
  on 73 lines: 54 of them name a phone, 48 an iPad, 43 Safari, a few a trackpad or a pencil. Many notes were
  closed without the device they came from, and some came back: 4 Dec 09:21 *"still does nothing"*, 23:02 *"still
  not working on my M5 Chrome"* (the entry for 09:21 says, in its last lines, that Chrome on a Mac reports no
  twist).

**Would have prevented.** The regressions of 5 and 7 Dec (a speed and a look he had approved, moved by later
work), and the repeats that are one device's.

**How to hold it.**

- Today: his phone answers over adb, with swipes that come through Android's own input
  (`tools/sync-android.mjs`), on the Intel since Sat 12 Dec 2026 (`AGENTS.md`, "His devices, through the Intel").
  His iPads open the built page and run its scripted scenarios (`npm run perf:ios`), and Safari runs
  (`npm run perf:safari`), from the M5 alone, so only while it is at home. Chrome runs on the mini. A finger on the
  iPad and the Pencil are moved by nothing here: say so in the first line of the report, not the last.
- An approval is the cheapest test he will ever hand over. Pin it in `test/` or as a section of
  `tools/check.mjs` the day he says it, with his words and the date beside it.
- Today, since 11 Dec: `tools/ratchet.mjs` holds every browser check, the pins among them: a failure that
  `test/check-baseline.json` does not name is refused. Run the sections a change touches before a push, and
  all of it before a build is stamped. An entry of `REQUESTS.md` that says a fault is fixed ends with "Waiting
  for his look", and takes "His verdict" when a later note gives one.
- Not built: the pins as a short suite of their own; one place where he gives his verdict on a fix with a tap
  (`QUEUE.md`, item 11).

## Rules of the picture from before the notes

His typed asks of 26 Nov to 1 Dec set these before the first voice note, so they are not in the counts above.
Each was built when he said it. A change that breaks one brings the request back.

- **Least motion at an action.** A press (Cut, Join, Unfold) moves only what it must: nothing is gathered,
  re-spaced or turned toward a tidy layout on the way. 29 Nov, on this page: *"There are a bit of excessive
  rotations there when I select the cut. Can you find a way to rotate the corners less?"* Measure it: how far each
  feature travels through the animation, old against new.
- **A mark of the group is 7.5 px from its middle, or three quarters of a hundredth of the picture's shorter side where that is more, and strong.** 29 Dec, 11:07: *"the double the size for generator was too much; maybe do the extra 50% rather than double"* (`markMost`, `src/marks.js`). For the day before it was 10 px or a hundredth, his word of 28 Dec, 12:18, on `222` in a large window: *"the generators are nearly invisible … make them at least two times larger"*; and until then 5 px and faded, his word of 3 Dec. In that large window it is still twice as large as it was. The mirrors stay a subdued gray (5 Dec), and all of it shrinks to the rim with what is round it (17 Dec).

- **Nothing jumps under a slider.** 30 Nov, on this page, with the address of the state: *"the orange things just
  pop out of nowhere … when moving handles, I need to make sure there are no abrupt changes. Maybe this requires
  restricting the range of twist or something."* Continuity outranks range. Principle 7 began here, and
  `tools/steady.mjs` and the sweeps were made for it.
- **The picture is never left turned.** 1 Dec, on this page, twice in a day: *"There is some rotation drift in the
  visualizer where, if I draw circles and drag it in circles, the image is rotated."* Then, after a first cure:
  *"meaning the angle gets rotated over time"*. The cure that held makes the picture's turn a function of its
  place: it is always the home picture moved by one slide through the middle (`halfTurn`, `homeSlide`,
  `straightStep` in `src/hyp.js`; `test/drag.test.js`). Every motion goes under it: drags, swipes, coasts, keys
  and the page's own slides. A cure for one gesture at a time was the first attempt, and he had to ask again.
- **The middle of the view holds still under a slider.** 30 Nov, on a sibling page that used the same pattern
  pane: *"improve the centering so that maybe the thing in the center moves the least."* A Twist moves a pattern
  part by part, so what lies several loops from the part held still goes by several times faster. Hold what is
  under the middle of the view. (Built and checked on this page since Sun 27 Dec 2026, for every slider in every chart: `src/slider-hold.js`, `test/slider-hold.test.js`.)
- **Motifs stay whole.** 26 and 27 Nov, on sibling pages: *"if I apply the twist, it breaks comma"*, and *"I
  don't want to have unexpected changes in pattern."* A motif is laid once and then only moved: a deformation
  rearranges the special points and each takes its motifs along. Never cut, resize or re-lay a motif under a
  slider; a limit on a Length is the better price.
- **A cut is seen being made, and an unfolding moves little.** 28 and 29 Nov, on a sibling page whose Unfold this
  page's follows: *"reduce amount of movement while unfolding"*, *"I want the cut facing the camera"*, and a
  twist as a *"virtual cut along a physical torus"*: the surface and its print stay, the cut moves.

One more came with the notes, and is kept here because it is a rule of the picture:

- **A figure is solid, and what stands behind it is not seen.** 11 Dec 22:03, on the handles of `oo`: *"labels
  like O1, O2 … they're rendered even though they're behind the handles. I think they should be more physical
  looking, so if they're behind, I shouldn't be able to see them."* 22:06, on `∗532` unfolding: *"the ball has
  opacity I think that's unnecessary. Generally speaking, the unfolding shapes, I don't need opacity unless it
  has internal surfaces like Klein bottle, but generally make it, solid, no transparency."* So: an unfolding's
  sheet has opacity 1 and nothing is drawn behind the nearest sheet, no line shows through it and no mark
  (`sheetIsSolid` in `src/unfold-look.js`; `hiddenBehind` in `src/vendor/zipper/render3d-mesh.js`); the Surface's labels
  are not drawn behind a ball or a handle's tube or, since 12 Dec, a plate, a tube, a cup or a bell (`labelCovered` and
  `hiddenBehind` in `src/gl3-names.js`). The shapes that pass through
  themselves, the Klein bottle and the cross-cap, keep a clear sheet. A new figure, mark or label on a figure
  is held to this (`test/behind.test.js`).

- **A corner at infinity is left open.** 11 Dec 20:43, on `∗∞∞∞`: *"instead of, drawing a point, it should, just
  leave them unmet, so we have a … this asymptotic thing."* On every figure its two mirrors run on side by side,
  alike, and fade out apart (`src/open-end.js`; `test/open-end.test.js`).
- **What the shape marks.** Every cone point and every mirror's corner that one sees has the sign of its order, 13 px,
  in its feature's colour (3 Dec, on the signs: *"too prominent, maybe make them a little smaller or faded"*); an open
  funnel is in its feature's colour out to its lip. Names only while the scissors are on (3 Dec).

## His to decide

The notes disagree here, or a rule above goes past his words. Do not settle these by guessing; ask, or keep what
stands and say so.

- **A figure of the Waves that a hand has slid to** (Thu 31 Dec 2026, Hub #676). Under the slider of the size, and under a Length, the Quantum's lace, the Crystal and the Spirals go on from the picture that is there, so that nothing leaps.
  A link or a reload forms them from their own beginning, and that is another figure of the same equation: principle 5 says that a link opens what he saw. Shall the figure under the hand stay, as now, or shall it go over softly to the one
  that the link has once the hand lets go? For the Quantum there is a third way: worked out from its own beginning at every step, which is as smooth by the numbers, and then the two are one.
- **Which models have a star** (Wed 30 Dec 2026, Hub #663). He asked for one where a model is "copies of the surface or other modification". Copies have it. Two other ways in which a picture is not the whole
  truth have none: an end that runs on for ever and is cut off at a pale rim, as on the catenoid for `ff` (the page's own figures are cut off so too), and a surface that passes through itself, as Boy's
  does (its red line says so). A star on both would put one on 118 of the 207 models of the wall, where 59 have one now. Shall either have it?
- **Four of the evening of Tue 29 Dec 2026: answered.** Asked again the next morning, typed, Wed 30 Dec 2026, about 07:40: *"yes to all"* (Hub #658; `REQUESTS.md`, the entry of that day). (a) In the Weave `fff`, `ff∞` and `∗|∗|∗` keep the lines that cross themselves, on `fff` three figures of eight. (b) The card of
  Time + Color stays as small as it is, and with the period in three or finer a press may take the key from under the finger. (c) "Full" of Orbiflow Mini opens a surface without the scissors. (d) Mini opens a flat plane as large as the full app does (`largerIn`, `mini/full.js`; `test/mini-same-size.test.js`).
- **The maps of a ball open as large in both apps: answered.** Asked beside the fourth of those, for the stereographic map opens 1.5 times and Peirce's squares 1.2 times as large in Orbiflow Mini; typed, Wed 30 Dec 2026, about 08:55: *"yes they should match, but maybe match full to the mini instead. Mini is meant to be a cleaner slate"*. So where the two differ
  and he has not said otherwise, Mini's way is the one to start from. (On the plane he had said yes to Mini taking the full app's size, an hour before.)
- **How a ball stands on Mercator's strip: answered.** The last thing in which the maps of a ball parted in the two apps: the full app stood it there with its axis upright, and Orbiflow Mini has it as the globe has it. Shown the two side by side, typed, Wed 30 Dec 2026, 17:42: *"I like the mini choice, make it backport the Mini choice back to full."* So it stands on the strip as on every other map (`standOf`, `src/sphere.js`; Hub #658). Lee's triangle, which Mini has not, keeps a stand of its own.
- **How large Mini's band is as M opens it from the geodesic strip and from the ring.** (Wed 30 Dec 2026, Hub #675.) It is as large as they were, so that a length on the waist is as long in both apps, and there is black above and below it. Until then it filled the window, as it does when Mini opens it by itself, and was 1.6 and 3.5 times as large. The size, or the
  window filled? What stands goes by his words on M, Mon 28 Dec 2026: *"it should take me to Orbiflow Mini with the same screen"*. But on Fri 11 Dec 2026, 16:40, he had minded a black strip at the foot of the half-plane.
- **Where time turns round, the two inks of Orbiflow Mini end at each other with a sharp border, and in the full app they melt: answered.** Asked whether Mini should stay that way; typed, Wed 30 Dec 2026, 14:49: *"yes to both"* (Hub #655). It stays as it is, and so does the full app.
- **Where Play goes in Orbiflow Mini when nobody picked a way: answered for the plane.** Asked whether it should slide along the shortest line there, as the full app does; typed, Tue 29 Dec 2026, 11:15: *"yes"*. It does since that day, by the same rule as the ball over a plane (`pathOf`, `mini/viewer/state.js`; `test/mini-full.test.js`).
  In the hyperbolic plane the two still differ: the full app slides along the shortest closed line near the middle, and Mini goes along a glide or turns about the highest cone. Since the evening of that day M carries the way over on every surface, and "Full" on all but the hyperbolic plane (Hub #645), so the question is left for that and for an address that names a surface alone. There it needs a search for that line, or the shortest of the generators in its place.
- **An angle on the dial, for a plane that lies on a ball** (Tue 29 Dec 2026, Hub #637). Play rolls Riemann's sphere about an axis that stays in place on it, and an angle is told from the ball, in both apps, at his note of Mon 14 Dec 2026, 21:38: *"the direction of spin I give should be relative to the axis of the
  sphere"*. So once a hand has turned the ball, the arrow of the dial and the dot that is lit still tell the way in the plane, and the picture goes another way on the screen: on `442`, rolled by a hand, the dot at 90 degrees stays lit and the picture goes at 76 (tried Thu 31 Dec 2026; until then it stood here that the full app tells
  the way of the picture, and it does so only for a way with a name). Shall the arrow and the dot show where the picture goes, as on a ball? In Mini the arrow alone would take three lines. A press that meant the way on the screen too would change what `dir` means beside `ball` in a link.
- **Three small ones of the release of Sun 27 Dec 2026** (Hub #576, #577 and #578; `REQUESTS.md`, the entries of Sat 26 Dec). (a) **A half-open figure under a hand that turns it past half a turn.** It comes to face the eye by the shorter way
  round, so there it leaps. It could follow the hand all the way and turn home as Unfold goes on. (b) **A double click on the Surface.** On the Pattern it brings the view home, and on Zip's patch a double tap does. On the Surface it does nothing. Shall
  it bring the figure home? (c) **Time + Color on the iPad, with the period in three.** ▶ and ◀ stand side by side now, and "3-fold rotation" goes on two lines beside its keys. The offsets could stand under the name in place of that, as they do with the period
  in four; the row is a line taller then.
- **A fast scroll that runs straight at a cusp.** Found on Thu 24 Dec 2026 while the Jets' black areas were mended (Hub #560). The full version keeps the middle of the picture at most two units deep in a cusp. A scroll that points at one stands still there while the fingers go on: on ∞∞∞ at his own pace this came within half a second in some of the scrolls that were tried. Orbiflow Mini goes on past it. Keep the stop, or go on as Mini does?
- **Two Orbiflow windows at once.** On his M5 the window in front loses 24 pictures a minute while a second one draws beside it, and 6 alone. May a window that is in sight but not in front draw 30 pictures a second?
- **The Quotient, redone: what was taken as said, and what is still his.** Typed, 20 Dec: *"Implement fixes for
  quotient. … Choice 2, use hues for different pants. Choice 3. mirror can give different shade"*, of six steps picked
  on the page "A pattern for famous orbifolds: your choices", and while it was made: *"Some of these look quite bad,
  so make sure the ones which have holes in them. I think the whole quotient can basically be redone."* Built
  (`REQUESTS.md`, the entry of that day, Hub #452): real copies of a bigger group wherever there is one, the fan
  elsewhere, a hue for each pair of pants, light and deep for a piece and its mirror image, no ground through a fill.
  (e), the word Fan, he has settled since: it stands under "Settled by a later note". Still his to say:
  (a) **A lit piece in each copy.** The fourth of the six steps was "One lit piece per copy". It was the page's
  other answer to Choice 2, which he answered with the hues, so it was not built. It can go on top of the hues (one
  piece of every copy of the surface a shade brighter, so that the copies can be counted): only on his word.
  (b) **A flat surface whose slider has left the shape it opened in.** `2222`, `∗2222`, `2∗22`, `o`, `∗∗`, `∗×`,
  `××`, `22∗` and `22×` open on a square grid and are made of the triangles of `∗442` there. Under a Length or a
  Twist the same triangles are carried along with the surface and go unequal; the line is still named Quotient, and
  the page's state says "stretched … no longer alike". The other ways: the fan of the surface's own cell away from
  the opening shape; or another name for the line there.
  (c) **Which bigger group, where a surface is made of several.** A rigid surface shows the biggest: `333` the
  triangles of `∗632`, twelve to a copy, its three points at 6-fold points of that group; `444` those of `∗238`; `222`
  those of `∗432`; `442` those of the `∗442` in which its 2-fold point is a 4-fold one. Then three alike points look
  alike. The other way is the surface's own mirror double (`∗333` for `333`: two triangles to a copy), which is
  coarser and says less.
  (d) **How far a tube's half-strips are drawn.** A half-strip of `ff`, `f∗`, `f×` or `22f` runs to the end of the
  plane. It is drawn 0.28 to 0.65 from the waist, as far as the tube's other prints reach, with no line where it
  stops; a frieze's is drawn one unit. Drawn to the end, the whole picture of a tube would be fills.
  (f) **The door to a famous shape.** The fifth step was "Famous shapes become places a surface can go to". Two
  were found and are places now: Bolza's surface, where `oo` is 96 triangles of `∗238`, and Klein's, where `ooo` is
  336 of `∗237` (`src/famous-shapes.js`). The page opens each by its address and the Quotient draws the triangles
  there; nothing on the page leads to them yet. Bolza's is the page's own `oo` with its three Lengths at 3.0571,
  3.0571 and 4.8969 and no Twist, but a hand does not stop a slider within the 5 parts in 100,000 that count as
  standing there; Klein's has other pairs of pants than `ooo` opens with, and six Twists of three eighths. The ways in, each new to the page: (1) the book's own lines for the hosts ("Genus-3
  Surface (Klein Quartic Host)") open at the shape; (2) a line of its own in the book for each shape; (3) one key in
  the list of prints, shown under the Quotient on a surface that has such a shape, that goes there and comes back;
  (4) the Length and Twist sliders hold at a shape's values as they pass. Which, if any, is his to say. Bring's
  surface (`oooo`, 240 triangles of `∗245`) and Macbeath's (`ooooooo`, 1008 of `∗237`) are not found: their pairs of
  pants, Lengths and Twists are not known to this page (`tools/famous-shape.mjs` confirms a guess in seconds).
  (g) **The group's marks over the Quotient.** The Pants open without the group's marks; the Quotient opens with
  them, as it did. At Klein's shape the marks of its three shown cuts are thin coloured lines that cross the
  triangles, and read as faults of the picture. The letter G takes them off. Now that the Quotient has the Pants'
  hues and ink, it could open without the marks as they do.

- **What a zoom into the Jets shows past the original scale's picture.** Typed, 19 Dec, 13:07 and a little later:
  *"figure out ways I can maintain the aesthetic quality when I zoom in on turbulence"*, then *"I want to avoid blur
  and keep edges sharp, but I don't necessarily need to create a faithful illustration of turbulence. Turbulence at
  the original scale should work."* Built as the first of two readings: the picture of the original scale, magnified,
  with crisp and even sides, and no finer turbulence made (`REQUESTS.md`, the entry "A zoomed stream of the Jets is a
  ribbon with a sharp, even side"). The other reading was not built: at a zoom the picture holds turbulence as fine
  on the screen as the home view's, made anew at each scale. It is the question the refactor's entry of the same day
  leaves of the windows themselves ("a finer fluid in a window, as now, three times over, or detail made where the
  picture is drawn"). Which of the two, and if the second by which means, is his to say.
- **The Pants on a surface that is one pair of pants, flat or round.** Typed, 19 Dec, from `∗2222`: *"why don't I
  have this view showing up for \*2222? Pairs of pants should apply here no?"* Built for the flat surfaces a cut
  parts in two, `∗2222`, `2222` and `2∗22` (`src/pants-flat.js`; `REQUESTS.md`, the entry of that evening, Hub #450).
  Left as they stood: `632`, `442`, `333`, `22∗`, `22×` and the round `532`, `432`, `332`, `22n` are one pair of
  pants each, with no cut to show, and have no Pants in their lists; the hyperbolic ones of that kind (`237`) have
  had them since the layer's first evening, in one colour and two tones. One rule for the three geometries is his to
  say: listed wherever a surface is one pair of pants or more (then on `632` the layer is the two-tone triangles of
  `∗632` in one colour, and on `22∗` and `22×` a plain chequerboard, which has the symmetry of `2∗22`), or only where
  there is a cut. And whether a crown's mirror (`2∗33`) and a half-funnel's are to be drawn thin, as a mirror's
  polygon's now are.

- **The edges of a pattern whose tile reaches the rim.** 14 Dec 22:13, n-1214-221333, on 24∞ unfolded: *"currently,
  the edges are lost a little bit, so I want, like, after a couple of recursions, the edges are essentially
  invisible."* Built: where the tile reaches the rim, the copies' edges pale to nothing between 0.85 and 0.96 of the
  radius. 18 Dec 13:32, n-1218-133216, on 732 unfolded: *"they cut off at some point, so I want the edges between
  tiles to extend all the way to infinity."* Built for every tile that does not reach the rim. Both notes say that
  an edge may not stop in the middle of the picture; they differ on what it does there. Should 24∞ and its kind
  carry their edges to the rim now, as 732 does? Kept as it stands. (`REQUESTS.md`, the entry of Fri 18 Dec, "At
  the pattern the edges between tiles go out to the rim".)
- **A zoom with no end on a flat or a round surface, above all at Riemann's point at infinity.** 18 Dec 10:02,
  n-1218-100234, on the Jets of 2222 on Riemann's sphere, at the zoom's end (8), facing the point at infinity: *"It
  would be nice to have Infinite Zoom at some point, especially zooming into the Riemann sphere."* A hyperbolic
  disc's rim looks the same at every zoom, and its zoom has had no end since 18 Dec (`43d294f6`). The point at
  infinity does not: the copies there get finer faster than a zoom opens them (a copy's size on the screen goes down
  as the zoom goes up). At 8 the middle of his picture is already an even haze, about 200 px in radius at his
  laptop's size, and the haze grows as the square root of the zoom: two and a half times as wide at 50, three and a
  half at 100, where it fills most of the picture. Away from that point, and on a round surface, a zoom past 8
  shows a part of one copy and the ink's own grain. So with its end taken off, the zoom there would not go on showing
  more, as the disc's does. **He has answered since**, Mon 21 Dec, 12:50: *"The infinite zoom should be point-dependent, so on
  the Riemann sphere I should be able to keep zooming in infinitely. But on a flat wallpaper group, it doesn't make sense
  to zoom beyond a certain point, so establish reasonable limits."* Built on 24 Dec as far as 1,000 times, and since 27 Dec
  as far as ten thousand million: the end is where a piece of the surface under the pointer is as high as the picture, and
  8 where that is sooner (`QUEUE.md`, item 39; what infinity itself is to show stands below). The round surfaces keep their 8, and a flat one's projective disc, whose rim
  is infinity too, but presses every piece there into a needle.
- **The wheel: answered.** 7 Dec 10:14: *"the mouse … should zoom in and out."* 7 Dec 21:28: it sometimes zooms and
  sometimes turns. 9 Dec 11:32: *"the mouse wheel should only do the turn."* 24 Dec 12:10, of Mini: *"The scroll wheel on
  the mouse … Should zoom in instead of the current behavior."* A mouse's wheel zooms, in both, and with Shift it turns. (In
  Safari on a Mac a mouse still slides the picture: `QUEUE.md`, item 23.)
- **Play across surfaces.** 4 Dec 18:04 says *"maybe even"* a switch of surface should leave Play on.
- **Quality in motion.** 7 Dec 21:55: *"soft while scrolling is still fine"*; every note on the switch says the
  way back must not be seen. Whether a soft picture may show at all on a simple print is open (8 Dec 13:47 says
  no for `222`).
- **A print over its frame budget in a chart** (principle 8): offered anyway, or gray with the reason
  (principle 6)? He has not said.
- **The screw of a turn: what is still his** (`REQUESTS.md`, the entry of Mon 28 Dec 2026, 12:39). (a) **Colors and times that differ.** The mark says the colors where a generator has both, and the time where it moves no color. Or shall it say
  the one of the tab that is open? (b) **Orders that the Tables do not have.** 5 over 1 and 5 over 2 look alike. Shall their tails tell the step, by their length for example? (c) **The pattern's own marks (G) while a coloring is on.** His
  catalogue draws each as its screw. On the page they stay plain.

- **Play over the shape.** 11 Dec 16:40: *"The pattern visualization has a play, reload, and full screen. I think I
  should still have the same, three buttons. the reload one just puts it in the standard location."* The reload and
  the whole screen's key are there since 12 Dec. Whether Play should turn the shape or not be there he has not said:
  it is not there, and its place is kept.
- **The key back of Zip it up.** 7 Dec 10:46, of Unfold: he does not need a reverse key. Zip it up has one still.
- **Draw: what an animation constraint is.** Typed, 12 Dec 21:20: *"the solver should only kick in once I start
  adding animation constraints. Without constraints, the animation can just continue symmetrically without looping,
  but once I start adding constraints, looping kicks in"*, after *"if there's a time offset, some math may need to be
  done to respect the time offset"*. Built by the second sentence: an offset in time (Time + Color) is the constraint,
  it is what makes the picture loop, and Solve closes each cannon's ball onto a copy of that cannon. Whether he also
  wants a constraint he sets between two things (a ball that must arrive at another cannon, or at a wheel) he has
  not said: none is built. (`REQUESTS.md`, the entry of 12 Dec, 19:51.)
- **The laptop's keys, at the top right or at the bottom.** Typed, 3 Dec: *"The "Pattern", and "Surface" selectors should
  be at the bottom … apply these suggestions to the desktop version."* 11 Dec 16:38, on *"horizontal surfaces like
  iPad"*: the picture on the whole window, the controls over its top right corner. Built on 12 Dec for every wide screen,
  so on the laptop the two tabs and the keys of the prints and the views stand at the top right with the rest.
- **The still Jets on the iPad's whole window** have the same 3.25 million pixels over a picture 1.5 times as large, so they
  are a little softer there: leave it so, or spend more of the graphics chip on it?
- **The horn of a cusp with no mirror** (`23∞`, `∞∞∞`): closed to a hair, as it was, or open like a mirror's corner
  (11 Dec 20:43 was about the mirrors')?
- **The rate at rest.** Built: the line goes back to 60, because nothing is missing. It used to keep the last motion's
  number, which is most likely the 53 he read on 11 Dec, 22:04.
- **One long stall.** Built by his "fifty-three is seven": it counts every picture it cost, so 160 ms is nine skips. A
  stall over a second counts nothing, as before.
- **"New version"**, the button of an old tab: its words, and its place at the end of the title's line.
- **A name on the far side of its own ball.** Until 11 Dec such a label was drawn faint, through the ball, and
  could be pressed there. His note of 22:03 is about names behind the handles: *"if they're behind, I shouldn't
  be able to see them."* Built by those words as they stand: behind anything, its own ball too, a label is not
  drawn, and one that is drawn is never faint. Whether he wants a faint name through the ball, to pick a
  feature at the back without turning the figure, he has not said. (`REQUESTS.md`, the entry of 22:03.)
- **Back in the signature field: is the text still offered? Answered.** 12 Dec 17:28: *"when I click back and press backspace, it
  deletes the whole thing. Instead, it should, let me edit the thing I've entered."* And Sun 13 Dec 2026, 09:00: *"click back at it
  to append, it actually replaces the whole thing. Instead, I should be able to, append to it and press backspace."* Built since
  Sun 27 Dec 2026: the caret stands at the end, whichever way he comes, and every key edits. Quite another name: three clicks or
  Command and A on a laptop, and Delete held down on the page's own pad (`REQUESTS.md`, n-1213-090043).
- **The dashes of a plate's cuts.** 11 Dec 23:02, at `∗22222` with Unfold open: *"two dashed lines in the
  unfolding view. I don't understand what they are. So this needs to be"* moved, or better: the recognition
  offers both. Built: while the Unfold view or Zip it up stands in the Surface's box the plate has no dashes;
  with the view shut they are as before. Whether he wants them named instead, or gone from the Surface too
  while the scissors are off, he has not said. (`REQUESTS.md`, the entry of 23:02.)
- **Where a frame's exposure begins to fade at both ends.** His words, Fri 11 Dec 2026: *"maybe I just need the
  trailing motion [blur] and not the leading. I want things to look smooth at 60 Hz no matter what the speed
  is."* Built that night: every shutter exposes one step, behind the picture. *His look, Sat 12 Dec 2026*
  (`∗532` at ×16 on the iPad and the laptop, typed at 17:19 and spoken at 17:58; `2∗2` under his finger at
  17:59): *"I'm seeing ghosting there, but the ghosting detector isn't logging them."* So the even step at ×16
  is not what he wants, and that part is settled: from a step an eye cannot follow the exposure fades at both
  ends (a soft end behind the step), in the pane, on the globe, in the sphere's flat views and in the Clocks'
  own shutter. Still his: **where it begins.** It begins at 12 CSS px a frame and is whole (a tent of two
  steps) from 24, on a picture 864 px high, scaled with the picture (`src/exposure.js`, two numbers of mine).
  So Play at ×8 and ×16 on the iPad get the tent, and ×4 (12 px) keeps the even step. By the frames an even
  step leaves ghosts at every pace for an eye that rests on the screen (4.0 jnd at ×4, 7.6 at ×8, 12.3 at ×16)
  and a tent a fifth of that (0.8, 1.5, 2.2); to an eye that follows the picture a tent is a smear twice as
  long, and an eye can follow at ×4. The numbers cannot say which he would rather see there. To look:
  `msoft=0` in the address gives the tent at every pace, `msoft=<from>,<whole>` any two sizes, `mblur=1` the
  even step at every pace, `mblur=0` no shutter. Since Wed 23 Dec 2026 the [Motion Blur Lab](blur-lab/README.md)
  has these and other blurs beside each other on the Jets, at any speed and at 60 and 120 frames a second. Every shutter of the page has the
  soft end since Thu 31 Dec 2026, the one of the Ripples and the Waves as the last (Hub #690): what he answers holds
  for all of them (`src/exposure.js`). (`REQUESTS.md`, the group "The ghost meter counts
  what an exposure leaves, and a fast turn fades at both ends", and the entry of Fri 11 Dec 2026, 20:30; the
  report, sections 8 and 11.)
- **What "flip" names.** The same ask: *"even if I use the animation at 16x, or flip (ipad, m5), I see a lot of
  ghosting."* Read as the turn a generator's click makes (his note of 14:39 that day: *"I just clicked the
  generator to rotate it and I was seeing a lot of ghosting around the edges"*), and measured so. It may have
  been "flick": a fling of the picture, which the measure cannot drive yet (`QUEUE.md`, item 19). The rule of
  the exposure holds for both; only the measuring waits on his word.
- **Six patterns for the Klein disc: which go on the list, and are they prints?** 13 Dec, typed with a text
  attached: *"add the following views"*, then six "pattern directions" (stained glass, nested polygons, brickwork,
  collars with ticks, a spine, a web of chords). Read as six prints, since what the text lists are patterns and the
  Klein disc is a chart the page has. In hand on a branch and not on the page: each opens by its address in every
  chart of a hyperbolic surface, and none has a key in the list. Which of the six go on the list, and whether they
  should stand in the Klein disc alone, he has not said. (`REQUESTS.md`, the entry of Sun 13 Dec, 09:28 and 10:25.)
- **The one key of Unfold and Zip it up.** 14 Dec 10:00: *"it should be merged into a single icon so I can toggle."*
  15:12: *"it will reuse the play bar … I don't need the reverse play button, just the forward."* What was built goes
  past his words in three places. One press of Zip it up's key plays every step that is left, as Unfold's key goes
  through the tile to the pattern; the flag `zip.through` puts one step a press back. (Unfold's question mark went on Sun
  27 Dec 2026, at his note of the same evening, 21:22: *"unfolding doesn't need to say anything"*.) And on a surface with no unfolding yet the key shows the zipper, with the gray
  Unfold one press away on Zip it up's strip, where it stood on the Surface before. Also open: where the link to
  Classification of Surfaces, which Zip it up's note had, should live. (`REQUESTS.md`, the entry of Mon 14 Dec, 10:00
  & 15:12.)
- **The print of before, once Unfold is shut.** Unfold opens in the Quotient since Sun 27 Dec 2026, at his word (`n-1227-114933`: *"I think it should always just default to the quotient view"*). Built beside it, and not said by him: as he shuts it the Jets, the Clocks or Plain that he had before are back, unless he has taken another print from the list meanwhile, which then stays. The other way: the Quotient stays on the figure after Unfold, too, as any print that he chooses does.
- **A Length on the shape of a flat surface.** Under a Length of `o` or of `2222` nothing at all moves on the shape in the Quotient, for its triangles are the lattice's own (found Sun 27 Dec 2026, beside his note on the Twist, `n-1227-145842`). In every other print the print is drawn out. The donut itself could say a Length: a thinner tube in a wider ring, or a fatter one. No shape of the page does that for any surface.
- **Colors on a surface where the copies fit.** Since Sun 27 Dec 2026 a surface whose copies in two or three colors are too large for the fluid has its colors carried over the walls of one copy (`REQUESTS.md`, n-1227-150116). Where the copies do fit, `3333` in three colors say, they are used as before, so that nothing he has seen changes. By the walls they too would have the finer flow of the plain surface, for its cost. The price: of three colors and more the lighter tone of each ink is paler, light blue for cyan, salmon for orange. One way for all, or both as they stand?
- **Whether rosettes and strips are to be filled as well.** He spoke of `oo`: *"the surface is mostly black. There's not enough contents in it"* (n-1227-150116). Round the point of `2•`, `3•` and the plain plane, and between the figures of `∞∞`, there was as much black, and they have more jets by the same rule since Sun 27 Dec 2026. A rosette was a flower on black before, and he has never said that he minded.
- **The line of a handle's translation once a Cut has parted its two ends.** On `o33`, cut round o⁻ and P with the marks on, the line of the translation round the handle goes from the pattern (`REQUESTS.md`, Sun 27 Dec 2026, "What main itself failed"). One reading: the lines are the generators as the pieces tell them, and no piece tells this one any more. The other: the group is the same after a Cut, so its lines stay. As it is, the line goes.
- **How Play gets in step.** (Sun 27 Dec 2026, n-1227-202729.) To have each flower open as it reaches the middle, Play goes up to a third faster or slower at first, until it is in step, for one or two centers, with his halves for up to four; and again after a hand has moved the picture or the speed was changed. The other way is to keep the pace even from the first moment and let the flowers open where they do. `PULL` in `src/play-legs.js` is the one number: 0 is that other way. **Answered**, typed, Mon 28 Dec 2026: *"adjust speed so flowers line up"*. So it stays as it has been since that night (build `d93ca20`).
- **The mirror of `∗732` and its like.** Its centers of seven stand at two distances by turns. Each way takes one period, by his words, so Play goes 36 and 60 px a second by turns. The longer one could take two periods: then the pace is nearly even, 36 and 30, and each flower is still open as it comes. Where the two distances are more than twice apart the longer one takes whole periods more already.
- **A way that runs a little beside its centers, now on the one side and now on the other** (`642` as it opens, the dot at 94°: 6 px), is in step with those of one side alone. With both sides counted some ways would go at 16 px a second.
- **A turn that costs time.** Round a center whose own turn is late by a part of the period one step takes one period, as he had asked on 16 Dec and as in Orbiflow Mini. It could take that part more (a quarter of `442` with a quarter of the period: 7.5 s for 6), and then the picture is the same after each step, as it is on the way from center to center.
- **What else comes to rest where the pattern stands upright.** 19 Dec 12:59: *"shift-drag should rotate the circle, and it should snap to
  points of interest"*; 22 Dec 17:24: *"a command drag will rotate around a center … snap to prominent points of interest"*. Built by these
  words, a drag with Shift or with Command (`REQUESTS.md`, n-1219-125937). Shall a turn with two fingers, on glass and on a trackpad, or with Shift
  and the wheel have the same stops? They turn freely, as before. And *"around a center"*: the turn is about the
  middle of the picture. Shall that middle go to a point of symmetry that is near it as the hand comes down, so that the picture turns about the point?
- **A body with one open end, `of` and its kind: the disc, or the band?** 14 Dec 15:51, at `×f`: *"a best view would be a conformal bend … wire it up
  where it's default for appropriate OrbiFolds"*. Since Sun 27 Dec 2026 the four whose pattern goes round one closed line, `×f`, `f∗`, `ff` and `22f`, open on
  the band. `of`, `23f` and nine more have a body beside that line, and the upper half of the band is empty for them; they open in the disc. To compare:
  `#k=of` and `#k=of&chart=band`.
- **The light of what is far.** The average of the ink's light is up to half brighter than the same ink seen near: it lays thin ink over the ground as light,
  and the picture lays it as color. So the Jets lose up to a third of their light as a zoom by infinity brings the small pieces near, and the rim of the disc and the
  ring round infinity are brighter than the ink there would be. The true average keeps the light through any zoom, and rims at rest would be darker than he is used to.
- **How far Zip it up plays an unfolding's motion.** 13 Dec 09:06, on ×: *"the unfolding animation is actually nice …
  maybe in the zip proof, a similar kind of animation is needed."* 14 Dec 10:15: *"try to reuse unfoldings between
  unfolding and the zip proof as much as possible."* 29 Dec 11:35, on `f×`: *"the cross handle is not being merged
  correctly. It needs to switch orientation."* On × both views make the same cross-cap from the same disc: the zip is
  the unfolding's own fold, and it rests on the Surface's own figure, the cap up. Since 29 Dec every other cross-cap is
  joined by that fold too, on the ball round its own hole, and stands aside at the end. × plays 6.1 s, where the
  zipper's own motion took 3.4 s, and each of the others two seconds more than it did; whether that is too many is his to say. The flag `zip.unfold` puts the zipper's own back. On the other surfaces Zip it up ends on a ball
  and Unfold on the Surface's figure, so an unfolding can be reused there only if Zip it up ends on the Surface's
  figure too. Whether it should, he has not said. (`REQUESTS.md`, the entry of Sun 13 Dec, 09:06 & 12:28.)
  18 Dec 13:33, on 732: *"when I'm doing the zip proof, I want the endpoints to be more pointed, like in the original
  visualization of the shape."* That settles the cone points and no more: on Zip it up's ball a zipped cone point is
  the spike the Surface's figure gives it (`src/zipspike.js`), where it was a flat mark. The ball is still the
  zipper's own, with its handles and crosscaps at their sites, and the question above stands for them.
  (`REQUESTS.md`, the entry of Fri 18 Dec, "In the zip proof a cone point is a spike".)
- **The red line where a sheet passes through itself.** 14 Dec 10:14: *"mark it with a red line so I can see a red
  line indicating where the self-intersection is happening."* Built for every unfolding whose sheet does (×, 2×, 3×,
  22×, ××) and for every zip that makes a cross-cap. His to say: whether the seam Zip it up rests on, gray like
  every finished cross-cap there, should be red too; whether the two folds' own lines, dashed ink until now, are
  right in plain red; whether a handle's feet, where the drawn sheet goes into the ball, should carry the line; and
  its width, 5.2 px. (`REQUESTS.md`, the entry of Mon 14 Dec, 10:14.)
- **Where the Jets read the same played either way, and how wide.** 20 Dec 12:02: *"The core idea is that I want
  things to be like in the Tenet movie. There may be some fluids flowing forward in time, some flowing backward in
  time, and I could also have some regions to be time-symmetric, where they look the same when I play them either
  forward or backward."* Built, since Fri 25 Dec 2026: one flow for both ways of time, in which a mirror that turns time round is a
  place like any other, and its own line reads the same either way by itself. (From 20 Dec till then a band lay along every wall,
  three quarters of the way to a copy's middle, with the fluid and its film over each other in it.) His to say: whether the
  whole picture can be asked to read the same either way (time's own mirror as a symmetry beside the surface's: every nozzle
  then blows and catches at once); and whether a region of his choosing can,
  which no symmetry of the picture gives. (`REQUESTS.md`, the entries of Sun 20 Dec, 12:02, and Fri 25 Dec.)

Settled by a later note, and kept here because the earlier one is still in the record:

- A softer picture on the iPad: 7 Dec, *"I don't want to have these sharp transitions between qualities while I'm looking at the
  picture"*, against an iPad that lost one picture in five of the Jets at the size it kept. Asked on Wed 23 Dec 2026, and
  answered on Fri 25 Dec, about 14:20: *"Regarding the question yes to all"*. An iPad may go softer when its graphics card
  cannot keep up. Since Mon 28 Dec 2026 it does, and so do the laptop and the phones, in steps that no eye was found to see, and back again when the card has cooled (`REQUESTS.md`, Mon 28 Dec 2026, 15:13).
- A copy's color in the Clocks: 11 Dec 18:22, *"it's clear that the whole fundamental domain color is changing … for the clocks animation, the flip is less obvious"*. Tinted pieces, or the whole scroll in its color? His comment on his
  requests page, Mon 28 Dec 2026, 12:38: *"just the scroll"*. So it is since 22 Dec: a scroll's empty part is its copy's own ink, thin, and the piece round it has no tint (`REQUESTS.md`, the entry of Fri 11 Dec, 18:22).
- A turn generator's mark: 11 Dec 15:37 and 18:26, *"the crystallographic symbol which shows the direction of rotation because I'm doing everything cyclically"*, built as tails that point the way the generator turns, whatever its offsets. His
  comment on his requests page, Mon 28 Dec 2026, 12:39: *"catalog screw is fine with no coloring. However, when adding cyclic coloring, make the generator reflected with the screw."* With no rise it is the plain mark; in colors it is n over m.
- Zip it up on a kaleidoscope: 4 Dec 09:16, *"when zip it up has zero steps, I should just not show that button"*. 28 Dec 14:43: *"when I only have a single zip in the zip proof, I still want to include it."* Every surface has a zip, and the view (`patchOf`, `src/zipword.js`).
- A card for the view: typed, 19 Dec, *"an in-depth dialogue with many options for perspective and ways to customize it"*, built that day with the zoom, the turn, the places to center on and, in a radial view, its number. 28 Dec 14:03, spoken: *"has too many controls. The zoom, turn, and center, those need to be gone. Instead, just have it as an expanded list."* So the key held shows every view and nothing to set, and the card is gone. What it asked of him beside: a perspective that slides between views, and which prints get the four radial views next (`QUEUE.md`, item 35), are open only if he asks.
- Two taps, and a double click, on the pattern: the picture came home (since 27 Nov). 28 Dec 18:19, spoken: *"Double tap in the view should zoom in … maybe the double-click also."* Twice as near about the place that was tapped, on every picture of the surface; the way home is the target, `0` and `Home` (`src/two-taps.js`).

- Two questions that he called irrelevant, in comments on his requests page, Mon 28 Dec 2026, 12:39. The pencil's edge (11 Dec
  23:05, *"sharper edges"*): the pencil stays as it is, and `opt=pen.ink:0.5` stays an option of the address. And whether a
  coloring tints the copies of every other print (11 Dec 20:41): the prints that have Time + Color keep it, and the others go without.
- Two questions that were an agent's own, closed the same day at his ask to *"remove any that are irrelevant"*. A stroke of the
  pencil under an offset in time (11 Dec 23:07) comes round every period, for good, and lets go at a change of the surface, a
  slider or the assignment; on 12 Dec 16:16 he asked only that it keep going. And a tap on a feature once no cut is left (16
  Dec 14:14) goes on pointing it out, on ∗642, 532 and every surface that is cut all the way.
- Generators on a ball that spins: 11 Dec 15:55, n-1211-155507, of ∗432: *"When I'm spinning, sometimes we feel the
  generators turn off."* Asked on 15 Dec whether they had vanished or were to hide in a fast turn. 23 Dec 12:51,
  n-1223-125114, of ∗332 in the Clocks: *"when I'm rotating star 332 with the generators turned on, the generators
  disappear while I'm turning and then reappear. This shouldn't happen."* They stay through every turn, and go through
  one shutter with the print under them (principle 3).
- Orbiflow Mini, where its picture stands: 23 Dec 09:26, *"match the interface … to the full version"*, which left the
  picture itself open; 23 Dec about 18:00: *"Minia should center in the same way as the full app."* A round picture
  stands in the middle of the room beside the toolbar, and one without an end has the whole window.
- Inertia on a zoom: 5 Dec 16:45 *"maybe no inertia on the zooming"*; 6 Dec 16:09 asks for it.
- A cut at the rim of the pattern, under its slider: 30 Nov, *"moving the 2 controls doesn't seem to do
  anything"*, after which the pattern slid to the cut by itself while its slider moved; 11 Dec 21:59: *"don't
  do it automatically. I already have a centering button in there. So I want to be able to twist different
  handles without moving the pattern location."* And 22:00: *"this is, also removed. They the need to have
  this message … so we can get rid of that message."* The pattern stays, nothing is said, and the target on its card
  is lit.
- Play's card: 6 Dec 18:41 asked for the path under the key held, *"… share it with people"*, and it had a
  pace, a key "The other way", a dial and a link to copy; 11 Dec 20:22 and 20:42: *"I just need the speed …
  keep that selector. maybe get rid of the other way … it's too wordy."* It is a pace and the dial. The address
  still carries the path, and is the link.
- Where Time + Color is opened: a line in the list of prints, and from 11 Dec 11:42 (*"Replace the time plus color
  and viscosity words with appropriate icons"*) a line with three clock faces, which he approved; 12 Dec 21:31: *"it
  should show up, as another button. maybe show up to the left of the layer and use a single icon"*. It is a key of
  its own, left of the key of the prints, with one clock face, and the line in the list is gone.
- The Quotient's name where its pieces are the fan. 20 Dec, among the six steps he picked: *"The fan stays for the rest,
  under its own name"*; so from that day the list's line read Fan on every hyperbolic surface that is no rigid triangle
  and no tube, this page's word for the pieces a hexagon is cut into from its middle. 22 Dec 12:14: *"rename the fan to
  Quotient."* The layer is Quotient on every surface, in the list and in the page's state, whose label says what the
  pieces are there: "Quotient: 32 pieces, the flags of 2 pairs of pants" on `3333`, "Quotient: 2 triangles of ∗237" on
  `237`.
- Geodesics: 10 Dec 14:14 wants it in every picker (*"make parity between different places"*); 11 Dec 12:09: *"I
  can get rid of the geodesics."* It left the list then, and the page that afternoon, at his word, typed:
  *"remove geodesics"*.
- The round arrow under Play: it stopped Play from the page's first days (the record of 4 Dec: "the button and the
  round arrow stop it"), and was listed with the scissors as what still stops it on 12 Dec. 17 Dec 09:53: *"When the
  thing is animating and I change a different camera view by a long press on reload, it shouldn't stop the
  animation; the animation should continue."* 13:51: *"reload button … change the position shouldn't stop the
  rotation motion."* No way home stops Play now: a place of Reload's list, a press on Reload (which brings a
  generator chosen in Play's list to the middle, 16 Dec 13:03), the keys 0 and Home, a double click on the picture.
  A cut's target and the scissors still stop it.
- The half-plane: liked under the Pencil on 5 Dec, 17:28 (*"It's working quite nice"*). The band was added on 16 Dec,
  at his note of 12 Dec, 22:03 (*"maybe add some extra interesting views for weird surfaces like OF"*). 17 Dec 16:34:
  *"I think maybe I don't need the half-plane, just keep the band view; it's nicer."* It left the list of views and
  the page's step to the next view. It is still a chart: a link that names it opens it, and the list has it while it
  is in front.

- The fluid of the Jets where no time turns round, and how sharp a copy that runs backwards is under a zoom. 25 Dec: the fluid of the views with
  a reversal had become plain Navier and Stokes, as he had asked of Orbiflow Mini (24 Dec, *"yes, plain Navier Stokes everywhere"*), and the others kept
  the added swirl of the look he chose on 21 Dec. 20 Dec 12:02, under ∗632 zoomed eight times, he had asked for a flow that runs backwards *"to keep the
  consistency"* with the ribbon of the forward ink. Both stood here. 26 Dec, about 13:05: *"yes, use plain navier stokes everywhere, and also see if you
  can make the backwards jets also sharper"*. No view of the Jets has an added swirl or a pressure that ends after a few texels; the Curl under
  Turbulence and the Kick add one to it, for whoever presses them. The ink that is going to be caught is kept by the film itself, and a zoom's
  window draws its edges as short as its own (`REQUESTS.md`, the entry of Sat 26 Dec, Hub #575).
- What the Jets do where time is turned round: on 19 Dec the sources alone followed a reversal, the picture said
  *"Only the sources follow the time reversal. A fluid cannot run backwards."*, and three readings stood here for
  him. Typed that night, 22:57: *"introduce the fluid running backwards, so have some parts of the picture run
  forward and some backwards, and a way to solve for it. This is for the Jets."* And 23:21: *"It's fine to have a
  delay when solving it … give a progress bar to show it's computing."* It is the second reading (`REQUESTS.md`, the entry of
  that night, Hub #451). At first the copies whose value turns time round showed the film of the others, laid over a fluid that ran
  forwards everywhere, and which of the two a place showed went by a wall. On surfaces with no mirror the wall stood where the page had
  put it, and whether that was enough stood here for him. Asked on 23 Dec whether Mini's
  time reversal was the right algorithm, that got one fluid for both directions (Hub #562), and 25 Dec:
  *"Back port: the changes … into the full Orbiflow"*. Since that day one flow goes through all copies: half of the jets blow and the others catch, no
  wall stands anywhere, and balls, strips and rosettes have it too (`REQUESTS.md`, the entry of Fri 25 Dec). The third reading, a fluid that
  loses nothing, was not built.

<a id="counted"></a>
- **2222 that opens "from the front": answered.** Spoken, Sun 20 Dec 2026, 20:16: *"when I have a cut, like in the 2222, make sure the things unfold from the front so it's easier to see this way."* Asked whether it should; typed, Wed 23 Dec: *"answer is yes for all"*.
  The four flat pillows open toward him since that day, as the hyperbolic ones always had: the seam is at the front, and the back face is the middle of the tile. The yes did not say which of the two ways to the front. Built is the one with no turn more, after his *"less rotation in the end"* (22 Dec, 12:02); its cost is that the closed pillow wears the print's mirror image, which shows only in a print with a hand, the Jets and the Clocks. The other way, the print right on both with the flat tile turned over on its way to the pattern, is still his to ask for. **Pinned**: that the flaps come toward the eye, not which way.
- **At infinity itself, on Riemann's sphere, when the zoom has no end.** He answered on Mon 21 Dec, 12:50, that there one zooms on without end. The nearer to infinity, the smaller the pieces, and at the point itself they get finer faster than the zoom opens them: what is really there is one even tone, at any zoom. The other picture is not
  the geometry's: the pattern is exchanged, unseen, for a coarser copy of itself each time the zoom has grown by a whole step, so that infinity looks the same at every zoom, as a hyperbolic disc's rim does. Which of the two, is his to say. Built since Sun 27 Dec 2026 is what is there, the even tone, at any zoom; pointed at a little beside infinity the pattern comes up out of it again, larger and larger. The other would be two lines more (`docs/reports/endless-zoom/design.md`, section 9).
- **A surface that opens with the scissors on: answered.** Asked whether it should wear its print too; *"answer is yes for all"* (typed, Wed 23 Dec 2026). `××`, `2∗22`, `∗2222` and the others wear it since that day, with their names and with their ends to tap. With no print chosen it is the Pebbles, the print of the scissors by his earlier word. Since Thu 24 Dec the curves lie on the same shape that the page shows (his typed ask of Wed 23 Dec, about 23:06), and it wears its print all through: with two ends chosen, with the pieces apart, and cut any other way than it opens. Bare stand only the few that have nothing to cut.
- **Is Plain kept for the next surface: answered**, by the same yes. It goes on as a print does, until another is chosen or the Pattern is put in front.
- **The zoom after a right click on a mark.** The mark comes to the middle at a zoom of 1, as its row in the lists and Reload do. From a picture at 60 times that leaves the zoom. Stay, or go? And should another view, under 16 times too, open on what stood in the middle of the picture (fs-40 of [the faults found](docs/reports/fixes-that-wait/found-while-simplifying.md))?
- **Where Lee's triangle is offered.** Mercator's strip is in the short list of a ball's views, Lee's triangle in the long list of the views alone, as the equal-area disc is by his word of Wed 23 Dec 2026, 17:31.
- **What a hand does to an open tile: answered.** Asked whether a drag on the flat tile and among its copies should slide the pattern, as at the end of Unfold, or turn the sheet; typed, Thu 24 Dec 2026, 22:32: *"Slide it"*. From the flat tile on the picture is the Pattern's, and so is the hand since that night: a drag and its run, two fingers, a trackpad, a wheel, the keys, in every print and in Plain. **Pinned**: that the place under the hand stays under it, that at the end the picture is the Pattern's own, and that it comes home before the tile folds up. (That what lies open stays in sight however far a hand slides it is not his word but ours: one swipe had left nothing in the pane. On a ball that was wrong: his note of Sun 27 Dec 2026, 20:31, *"navigation seems stuck sometimes … different than navigation in the regular ball view of the pattern"*. A ball goes all the way round since, from the flat tile on. And since Mon 28 Dec 2026 a ball that is larger than the pane draws back as its tile is turned away, until all of it is in the pane, and comes near again with it (`src/open-ball.js`): his word that day, *"ball shrink back so that it gets back in view"*. On the plane and in the hyperbolic plane it holds still, and since that day not while half of it is in the pane (`src/open-wall.js`; but for 63 of 5,664 slides that were tried).)
- **How far a ball draws back that he has brought nearer himself.** It goes back until some of what lies open is in the pane, and no farther: at three times his zoom the tile's edge stays by the pane's edge (Mon 28 Dec 2026). The other way: all of the ball, as without a zoom.
- **The borders of a ball that are seen from within.** They lie in the shade with their tiles since Mon 28 Dec 2026, so that what is in front can be told from what is within; until then they were as bright as those in front. Not said by him. By night they are a dark red on black. The other way: as bright as in front.
- **The generators, larger: three things around them.** (a) The signs on the Surface are 13 px on every screen, his word of 3 Dec, and look small beside the Pattern's now. Shall they grow with the window too? (b) By night the mirrors are wider and as gray as before. Lighter too? (By day they are darker, or they were lost on the Quotient's deep tiles.) (c) On a phone the marks lay over half of each figure of a dense print (`237` in the Drops). Since Tue 29 Dec 2026 they are three quarters as large there too. Smaller still?
- **What the rim of a hole says in Zip it up.** A mirror, a funnel and an open end are drawn in one ink, so `∗`, `•`, `∗∞∞` and `∗|∗|∗` end alike. A mirror's stretch could be red, as on the Surface's figure, and an open one pale (`REQUESTS.md`, the entry of Mon 28 Dec 2026, 14:43).
- **Plain Play on a ball.** With no way chosen Play goes 100 pixels a second on every surface, by his note of 14 Dec 2026 (*"the number of pixels that get moved per second on the screen is roughly the same in all geometries"*). A bare sphere takes 27 s to go once round so, in his window of 28 Dec, where a dot and Spin take 6. He said "it's very slow" of a dot at speed 4 (n-1228-134242); half a minute before he had the plain way at 4 too. Leave it, or once round in a period there as well?
- **What a bare sphere shows in the Scrolls and the Swirls.** It has one, for it has one piece. Under Play the ball is empty for a third of each round, and there is never something on more than 14 % of it. (The Pebbles cover it with stones, the Jets have four nozzles there, and neither is ever empty.) More swirls, as many as the Jets have nozzles or as many as `22` has, or the one, because that is what no symmetry looks like?
- **How large the geodesic strip opens.** Built: with all of the Jets in sight, 2.5 units to either side of the waist. So the waist and what lies on it are two thirds as large as on the band. The other choice is a waist as large as on the band: then the picture ends 1.57 units off it, the Pebbles, Drops, Swirls and Chain are larger, and the outer Jets begin only where he slides up (`STRIP_HALF`, `src/strip-chart.js`).
- **A coloring on a small surface: whole flowers, or inks that turn?** On `∗238` in three colors under Time + Color half of the petals of a flower are stumps, for the copies side by side share one grid. With the colors over the walls all are whole, and the second tone of each ink goes toward white, where it turns to another hue now. Which does he want, and for how many colors? With two the inks are the page's own within a hair, so there it could be done without asking.
- **Should Voronoi and the Pebbles take the colors of Time + Color?** `∗238c`, which left the lists on Mon 28 Dec 2026, was the only surface where they had any.
- **What a swirl shows of two rows that move different colors.** (Wed 30 Dec 2026, Hub #679.) Under Any permutation, with (1 2) on one row and (3 4) on another, a swirl has one color, the first that the assignment moves (`clockFirst`, `src/clocks.js`), and shows the first row's alone. So 42 of 480 second presses with four colors change nothing that one sees, and 106 of 1,312 with five.
  Shall a tile have two swirls then, one for each, or is one enough? Two would show every such press, with twice the ink in each tile.
- **May an old link to `∗238c` open `∗238` under Time + Color as it is today**, with four of the eight petals short and Voronoi without colors? Then its code goes at once, parts of some thirty files of `src/`.
- **The short list of the views stays after a choice, and the short list of the prints goes.** The two long ones go, since Mon 28 Dec 2026. One behavior for both short ones?
- **The Jets' two sliders in the long list of prints, on the Pixel 10.** (Wed 30 Dec 2026, Hub #671.) The nozzle and the viscosity stand side by side there, each 123 px long, so all of the list is in the window and the page stands still. With a row to each, as on the Pixel 9, which has the room, they are 332 px long. Then the page goes up by some 40 px, and the list's key goes from under the finger. Which?
- **Time + Color lies over its key on the phone.** (The same day.) The card is as wide as the window, and its key, Pause and the pencil are under it. A second tap within 0.6 s shuts it all the same; a later one is on the chip that is seen there. Beside its key it was built and taken back: it was 93 px narrower, four offsets had a line of their own, and a key that was pressed went
  from under the finger on 70 of 151 surfaces. As wide as the window, as now, or beside its key, with those three in sight?
- **A tap of two fingers for one step out**, as a map has it. A few lines, beside the two taps that bring the picture nearer (Mon 28 Dec 2026). Two fingers that come down and lift at once do nothing today. Shall they?
- **How large the copies are on Mini's two balls of a plane** (Riemann's sphere and the projective disc). Since Mon 28 Dec 2026 a cell looks as large there on every surface as in the full app: on `2222` twice as large as before, on `∗632` a fifth smaller. Mini had the scale of `∗442` for all, and a link to it from before opens with the new size. Keep it, or Mini's own size as before (`laid`, `mini/charts.js`, one number)?
- **What time does to the colors, under Coupled** (his note of Mon 28 Dec 2026, 18:27; `REQUESTS.md`). Built, and each can be the other way:
  - *The rows of the generators.* His sentence can mean time alone, which is the first row, or a symmetry that does both at once, which the others are. If he meant the first alone, they can go, and nothing else changes.
  - *The Swirls.* The band behind the front has the next color already, thin. Or both at full strength, and a band that is never empty.
  - *Draw.* What he drew keeps its colors. Should it move on with each beat too?

- **Shall the Storm, the Quantum and the Spirals be calmed as the Pool is?** (Sat 2 Jan 2027.) He called the Pool *"kind of ugly. The colors are jarring to the eye"* (Fri 1 Jan, 14:00), and it is light in one water since. In two and four colors these three have the same fault, inks at full strength on near black
  that go white where they meet, and were left as they are until he has seen the Pool: [the Storm](https://yaroslavvb.github.io/orbiflow/#k=442&print=fields&eq=storm&tc=c4.1.1), [the Quantum](https://yaroslavvb.github.io/orbiflow/#k=442&print=fields&eq=quantum&tc=c4.1.1), [the Spirals](https://yaroslavvb.github.io/orbiflow/#k=442&print=fields&eq=spirals&tc=c4.1.1).
  And the Pool itself: two other looks are built and kept, B and C of its entry in `REQUESTS.md` (Hub #711). One word from him, and that one goes in.
- **The Jets on a closed shape stand at its back.** A shape opens on the side that one sees since Sat 2 Jan 2027 (his note of Fri 1 Jan, 14:04), and that is its front as the page opens (*"make sure the things unfold from the front"*, 20 Dec, 20:16). So the middle of its tile, where the Jets are, is at the back,
  and `oo`, `ooo` and `∞∞` look dark from the front until their streams have come round. It was so before. Bring the Jets to the front, and the seams to the back?
- **Shall the cut open toward the eye in the Swirls, the Scrolls and Draw as well, through the drawing?** (Sat 2 Jan 2027.) In the other prints it does, by his note of Fri 1 Jan, 14:04: *"the cut happens on the side away from the camera, which is not what I wanted"*. These three are one drawing at one place of a copy, and the page
  has a shape stand with that toward the eye. So there the cut went through it, and the drawing lay in three to ten pieces at the tips of a tile that was bare in its middle. Built is the other way, as it was before: the cut opens on the side without the drawing, which stays whole on the tile.
- **May a closed shape go round by itself to show its ink?** (Wed 30 Dec 2026, Hub #662.) The Swirls, the Scrolls and Draw have their ink at a few places of a copy only, and on many shapes that is at the back too: 36 of 163 opened in the Swirls with less than a thirtieth of what one sees in ink, and 48 with a first drawing. Such a shape opens with the side of its ink in front now (`src/ink-side.js`).
  And one that is in sight already, and that no hand has turned, goes round by itself in 0.8 s once such a print is there, and back with another print. Is that right, or shall it only open so, and stand still while it is in sight? Then a press on the Swirls leaves `oo` bare, as it did, until he turns it or opens it anew. (Under principle 7: the press is his, the turn is not. And of the Pattern, which came to a cut by itself under its slider, he said *"don't do it automatically"*, Fri 11 Dec 2026, 21:59.)
- **A cut that opens on the far side of the shape.** (Wed 30 Dec 2026, Hub #677.) As the second end is chosen the page takes the way round the two that one sees. Two cone points of order 2 that stand beside each other are cut along the edge between them, and the next way about them is some three times as long. Where that edge is at the back the cut is too, and the shape looks whole:
  `2223` about P and S, `222∞` about P and Q, `22222` about R and S. Shall it stand as he left it, as now? Or turn by itself until one sees the cut, as the pieces come apart? Or shall the page take the next way, which is in sight, but comes round between the two that he chose? (As for the question before this one: the press is his, a turn of the shape is not.)
- **The form of the Möbius band.** (Wed 30 Dec 2026, Hub #664 and #678.) On `∗×` and `∞×` every print is drawn out into stripes: the flat band is twice as wide as it is long as `∗×` opens, and the ring that stands for it is 7.7 times as long as it is wide. How many times as long as wide a small circle of the pattern is on the shape, over half of it:

  | | Length 1 | 2, as `∗×` opens | 3.4 | 5 | `∞×` |
  | --- | ---: | ---: | ---: | ---: | ---: |
  | the ring, as it is | 63 | 16 | 5.4 | 2.5 | 20 |
  | a ring as wide as it can be before it runs into itself | 31 | 7.7 | 2.7 | 1.3 | 12 |
  | a band with half a turn whose one rim is a round circle | 12 | 2.9 | 1.0 | 2.1 | 4.4 |

  (Most shapes have 1 to 3, and the next one is `××` with 5.) The first is the band that everyone knows. On the second one sees the half turn still, and its hole is a slit. The third (Lawson's, "the Sudanese band") does not look like a band: it is a shell with a round mouth that goes into itself. But every stone on it is drawn out alike, and at a Length of 3.4 not at all.
  Which of them shall `∗×` and `∞×` be? Or shall the ring stay, and the round one stand among the drawings of these two? (The typed `∗2×` and `∗22×` stand on the same ring. The closed shape, its names, lights, taps and rail go by one function, `bandPoint` in `src/rim.js`; the ways in which it opens, `src/unfold-lead.js` and `src/unfold-open.js`, have the ring's formula of their own.)
- **The scissors under Plain.** Where no print was chosen they bring the Pebbles (14 Dec, 10:03), and until Thu 24 Dec they took Plain off for them. Plain is a choice that stays until another is made (his yes of 23 Dec), so they leave it now, and the shape comes apart in its two colours. Right, or the Pebbles as before?
- **A pebble of two colours on a ball.** In the Pattern the copies of a stone are coloured apart, so that no two that touch are alike (his notes of 7, 13 and 14 Dec). On the shape a stone lies on its own copy along the cross-cap of `×`, `2×`, `3×`, `4×`, `6×` and `8×`, and round the turns of `22`, `44`, `55` and `66`, and has two colours there. One colour for a stone and all its copies mends the shape; then stones that touch are alike in places of the Pattern (on `8×` a whole ring of them). Which?
- **A strand of two colours in the Weave on a shape: answered.** Asked whether a strand and all its copies should have one colour on the shape, though `532`, `332` and some like them have a Weave of a single colour there then; typed, Tue 29 Dec 2026, 00:39: *"Yes, the strand should have one color"*. Since that day it has, on every round and flat surface, and it is one body there too, with no line across it; the Pattern keeps its colours, also in the small pane beside the scissors, and Unfold goes over from the one to the other in the middle of the fold (`src/weave-strands.js`). **Pinned**: one colour to a strand on the shape, and the Pattern as it was. (Where in the fold they change, and which of its bands' colours a strand takes, is ours.) The pebble of two colours, above, waits.
- **Two strands that meet head-on at a cone point.** At a point of even order on `2∗22`, `4∗2`, `442`, `432` and a dozen others one band seems to run straight over the tip and to change its colour there, orange to blue on the first. By the group they are two: each turns back at the point, and they come to it from opposite sides (`REQUESTS.md`, the entry of Tue 29 Dec 2026, 00:39). So each keeps its own. One colour for both, as the eye has them? Then `432`, `222`, `223`, `225`, `226` and their like with mirrors have a Weave of a single colour on the shape too, `442` and `632` two in place of four, and `2∗22` three strands in place of the six that share four colours now.
- **A name whose colour cannot be read.** Found in the same pass. A name wears the colour of its feature since 17 Dec, and some of these colours are close to the ground: `o₅⁻` in dark has 1.5 to 1 against it, and three colours in each theme have less than 3 to 1. May such a name, and the mark beside it in the lists, be written in a lighter shade of its colour on dark and a darker one on light, while the point in the picture keeps the colour it has? The name and its point then part a little in shade.
- **How the stories are spelled.** (Wed 30 Dec 2026, Hub #664 and #670.) The page's own words go by "Color" since that day: center, neighbor, crosscap. The stories in the ⓘ card and the book are written the British way, as their own rules ask (`cards/BRIEF.md`): 50 words with colour, 38 with centre, 34 with neighbour. Shall they follow? It would be fifteen files of `cards/`, read word by word, for two of the words stand in a quotation and keep their own; and two sentences of the card's in `src/cards.js` and `src/describe.js`.
- **A hitch that is the Mac's, on the top line.** Since Tue 29 Dec 2026 the note says when the Mac was too busy to show a picture (n-1229-131425). The line itself counts it like any other: "19 hitches" on that day, all of them the Mac's. Leave it so, or show on the line that they are the Mac's?
- **Shall a dot lead the picture over on the disc and the planes too? Answered.** Asked: "If you press a dot on Play's dial a little late, on the disc or a plane, the next centers pass beside the middle. Mini moves the picture over so they pass through it. Should the full app do the same?"; typed, Wed 30 Dec 2026, 14:49: *"yes to
  both"* (Hub #661). So it does (`src/play-onto.js`; `test/play-onto.test.js`): wherever a dot of the dial leads from center to center, the press leads the picture over to its way, as on a ball since Tue 29 Dec and as Orbiflow Mini does everywhere: *"they both bloom in the center of the screen"* (27 Dec, of `∗642`).
- **At speed 2, 4 or 8, shall the print go faster too?** (Wed 30 Dec 2026, Hub #661.) The speed on Play's card changes how fast Play goes, and the print keeps its own clock. So at 4 the next center comes after a quarter of the period, and only every fourth is open, always the same ones. If the print went four times as fast each would be, as at speed 1. Then its jets
  would flash and stream four times as fast as well, with four steps of the fluid to a picture in place of one, or longer ones, which make another picture; and the print would change its pace with every other speed, and as Play stops. Neither built nor tried.
- **The ends of the pane, or its middle?** (Thu 31 Dec 2026, Hub #682.) As a link opens Riemann's sphere, or a disc that stands beside the open controls, the Jets are sharpest in the middle of the pane and soft at its ends: some 9 and 8 % of it, five and three times as coarse. A zoom that comes to rest keeps the pane that its window had since that day,
  on the sphere all of it and on a disc all but a twentieth, and its middle is up to 1.3 times as coarse for that. Shall a link open so too?
- **Shall a shape that two fingers have twisted stay aside of its place?** (Thu 31 Dec 2026, Hub #688.) On the Surface the place between the fingers stays under them, also as they turn. So after a twist a shape stands aside, some 180 px on an iPad in one of ten sessions by lot, and the target puts it back. Or shall it glide home by itself as they lift?
- **After a swipe off a way with a name, shall Play go back to that way by itself?** (Thu 31 Dec 2026, Hub #689; older than that.) It does in another kind of chart, after a stop while the picture still runs, and after a drag so far that its line slips. After a swipe off a dot it goes on by the angle. His note of 8 Dec, *"Every time I press play and stop, it starts scrolling in a different direction"*, speaks for the second. One line decides it (`pathMeant`, `src/play-state.js`).
- **A ball that goes round a named point goes up to five times as fast after a swipe** (the same day, Hub #689): once round in a period, for it turns about no point of the pattern any more. After a swipe off a dot it goes by the pixels. Which of the two shall it be?

## How this was counted

- The notes are his spoken ones of 2 to 11 Dec 2026: 476 of feedback on his pages, 17 set aside (another page,
  withdrawn by him, or unreadable), 459 counted. His typed asks of 29 Nov to 1 Dec are in the old `REQUESTS.md`
  and are cited where a chain starts there. From 11 Dec his notes for this page open "requests for Orbiflow" and
  are recorded in `REQUESTS.md` with their telemetry: the next count starts from that file.
- The tags are mine, read from his words, one note at a time; a note can carry several. The counts are of notes,
  not of faults: two notes a minute apart on one fault count twice.
- Speech recognition garbles the names of surfaces. A word in brackets inside a quote is the reading the other
  recognisers or the context gave. Where I could not tell the surface, I give the date alone.
- The code was read at commit `18f17d7f` of the old repository and again here at `bc93065` (both 11 Dec 2026).
  The first reading had five statements wrong, found by a second one: read the code again before you lean on a
  "Today" line. Those lines go stale; the reasons do not.
- Not claimed: that every one of these notes was avoidable. 22 are taste, and many of the rest needed his eye
  once. The claim is narrower: each rule above names a request that came back on at least four different days.

## Keeping this file

- When a note comes back that no rule here covers, add the rule, with the note as its reason.
- When a "Not built" line is built, change it to "Today", with the tool's name.
- When he settles one of "His to decide", move it into its rule with his words and the date.
- The old repository keeps this file as it stood at the move. Change this one.
