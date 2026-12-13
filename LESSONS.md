# Lessons from building this page

What the first two weeks of this page taught that is not a rule of design, for the next agent who works on it.
Carried here on Fri 11 Dec 2026, at his word (the head of [`DESIGN_PRINCIPLES.md`](DESIGN_PRINCIPLES.md) has it),
from the old repository's `AGENTS.md` and README and from the notes of the sessions that built the page. Each
lesson names what taught it. Numbers are as they were measured then: measure again before you lean on one.

Where the other things are:

- what the page must do, and why: [`DESIGN_PRINCIPLES.md`](DESIGN_PRINCIPLES.md);
- delivery, the 60 Hz policy and the invariants of frame timing: [`AGENTS.md`](AGENTS.md);
- the Jets' sharpness: [`QUALITY_GUIDELINES.md`](QUALITY_GUIDELINES.md);
- his asks as he made them: [`REQUESTS.md`](REQUESTS.md), and before the move the old repository's.

"The old repository" is [`animated-groups-fable`, folder `standalone/fenchel-nielsen`][old]. Dates are 2026. The
page's console API is `window.orbiflow`; the old record calls it `window.fn`, which still answers.

[old]: https://github.com/yaroslavvb/animated-groups-fable/tree/1c654a526183a44bfd0f67267bb931ea1ef609ae/standalone/fenchel-nielsen

## 1. A note of his, before you act on it

- **The page kept a record of the moment he spoke.** A note has a time, and the telemetry has the episodes
  around it. His word of 11 Dec: *"the voice notes need to be linked with telemetry."* One command does it for a
  day of notes, and writes each as an entry for `REQUESTS.md`:
  `~/git0/flush-util/recent_checkins --date YYYY-MM-DD --json --max-bytes 400000 | node tools/notes-telemetry.mjs`
  (`--at "YYYY-MM-DD HH:MM"` for one moment). An episode gives the device, the surface (`sig`), the print, the
  chart, the zoom, the picture's size, the build (`buildId`) and `urlHash`, the address that reopens his view.
  His notes are stamped in Pacific time and open "requests for Orbiflow". The store is small and has a daily
  limit on reads (it answered 500 on 7 Dec after many paged reads): the tool asks once for a run of notes; do
  not loop on it. `tools/repro-episode.mjs` replays an episode.
- **More than one of his devices reports at a time.** On 11 Dec at 15:32, while he spoke with his iPad in his
  hand, a phone lay open on the Jets and reported 1269 skips in eight minutes, and his laptop had the old page
  open. The views under a hand are the note's; the tool puts them first and marks the others "nobody at it". A
  page left open is still a finding for performance work: `ambient` rows stand among the worst of the report's
  hotspots.
- **Read the build before the complaint.** His note of 10 Dec 14:49 said the pencil on `4∗3` was "extremely
  thin". The episode showed the build on his iPad, and another session had mended the stroke that evening: a
  bound that was already right was about to be loosened. On 7 Dec at 14:29 his phone still had the build of
  10:04, and he asked for things that had shipped since.
- **He sends a state as an address. Open it.** Rebuild his view before you form a theory. On 8 Dec a first
  reading of a still he sent ("no flow at one scale") was wrong in what mattered, and stills of old against new
  showed it.
- **The same ask twice means the first answer was not a fix.** The rotation drift, twice on 1 Dec. A line of
  explanation is not a fix either. When he repeats an ask that has just shipped, try the real gesture (a held
  drag, at more than one width) before answering that it is done.
- **Speech recognition garbles the names of surfaces.** Take the surface from the episode's `sig`, not from the
  words.
- **His latest word wins, wherever he said it.** He works in several agent sessions at once, and an ask in one
  changes what another is building. Before fixing a design, and again before shipping, read what he asked
  elsewhere and what landed on `main` meanwhile. On 27 Nov, two hours into a build, his asks in two other
  sessions had changed what the page should be.
- **What he takes back was built for an earlier word of his: keep that word by another means.** On 11 Dec, 21:59,
  he asked that a cut's slider no longer slide the pattern to the cut. The check that held the slide said why it
  was there: at first the page had only said that the slider's effect was out of sight, and on 30 Nov he read the
  still picture as a fault (*"moving the 2 controls doesn't seem to do anything"*). Taking the slide out alone
  would have brought that note back. The pattern now stays, and the target on its card is lit and flashes. Before you reverse a behaviour, read the comment of the check that holds it.
- **Read the note after it.** A thought of his often runs over two clips. On 11 Dec, 21:59 and 22:00 were one ask: leave
  the pattern where it is, and so the message can go. The second had no entry in `REQUESTS.md`, and the first was built
  with a longer message in place of the one he wanted gone. Read the notes within two minutes of the one you build, and
  give each its entry.
- **His earlier word on a thing may stand under another name.** On 12 Dec the corners' signs went on the shape at 18 px in
  full colour, after a search of the record for labels, signs and marks. His word had been there since 3 Dec under
  "crystallographic generator symbols … too prominent", said of 16 px. Search his quoted words by every name the thing has
  had, and read the commit that answered him for the numbers he settled on.
- **His words before 11 Dec are in two more places**: the old repository's `REQUESTS.md`, and `docs/making-of/prompts.json`,
  which also has the device he spoke from. A search of this repository's file alone said on 12 Dec that nothing held the
  laptop to its old layout; a typed ask of 3 Dec did (the selectors at the bottom, "apply these suggestions to the desktop
  version").
- **A misheard name makes another surface.** On 11 Dec, 23:00, "the OFF" was read as `ff`; the episode of that minute had
  `off` in front. Take the surface from the episode, and where two recognizers differ read both.

## 2. Checking a change

- **Use every input he has** (long two-finger swipes, drags, the wheel), on stretched and mirrored surfaces,
  before calling a change done. Swipe into every new kind of feature until something gives: 15 deep in a cusp
  the view overflowed and one frame took 7 s, which no test at rest had shown.
- **Compare a failing check with `main`'s own run.** Under ten browsers the whole suite fails five to seven
  different timing checks a run on any tree, and a commit of another session can leave checks failing that it
  did not update (9 Dec: 43 of 2050 on `main`). Run `main`'s tree through the same check, compare the lists
  sentence by sentence, and rerun a doubtful section alone on both. Since 11 Dec `node tools/ratchet.mjs` does
  that comparison: it sets a run against the checks known to fail on `main` (`test/check-baseline.json`:
  96 of 2185 that day), names the ones that are new, and runs a new one once more alone before it
  counts (`AGENTS.md`, "Working without him").
- **A whole run of the browser checks says nothing until it ends**: about 13 minutes with four workers on
  the mini, and its lines come all at once. Send it to a file and go on with something else; when another
  session's suite runs beside it, it takes longer and more of the timing checks fail, which is what the
  baseline's "flaky" marks are for.
- **After a rebase onto someone else's commit, look at the page.** On 9 Dec at 01:06 a commit raised the copies
  in a batch in one file while the shader still said 64. The Jets and the Fluid had no ink on every hyperbolic
  and flat surface, live, for twenty minutes. Open the built page in real time on a hyperbolic and a flat
  surface and see the picture lit. (`test/fluid-gl.test.js` holds those two numbers together since.)
- **Wait on the page's state, never on a sleep.** A renderer once took over two seconds to start. Also: a
  headless window taller than the machine's screen is cut to the screen; Chrome moves a 2D canvas off the
  graphics card after a few `getImageData` calls and the two round differently, so warm up before comparing
  pixels; a check of shapes judges only pixels whose neighbours agree.
- **A script that ships stops at its first failure.** On 7 Dec a step failed, the chain went on, and a commit
  went out under another change's message.
- **A walk that does not end hangs `node --test`.** Run a new numerical test under a time limit.
- **Timing needs a quiet machine.** Never run a timing tool (`tools/tc-period.mjs`, a bench) beside the browser
  suite on one machine, and write the machine's load beside a number.
- **A press is pressed with the pointer.** A script's `click()` has no pointer. On 11 Dec the first check of the
  gray Unfold key pressed it so, and could not see that the page told the telemetry one press twice: `disabled`
  when the pointer lifted, then the key's own reason at the click. The gray scissors had counted double for a
  day. Press with `page.mouse.click` or `tap` on the key's middle, and say how many events one press may tell.
- **See a new check fail on the build it is written against.** That evening a check of an unfolding's first
  moments read the steps of the eye's frame: 0.0 % on every surface, since the frame does not move in a first
  leg, so it would have passed on the fade it was meant to forbid; and the check beside it had the fault itself
  as its expected answer (`lead === 'fade'`), written the same afternoon. Run the measure on the build before
  the change (`git show <commit>:docs/index.html` to a file) and keep both numbers: the ink the sheet shares
  with the page's figure was 26 to 77 % with the fade and 98.6 to 99.6 % with the motion.
- **A class on the root is every rule's that names it.** On 11 Dec `html.tabs` was to say that the cuts' cards are
  tabs; the stylesheet already had `.tabs`, the row of the Pattern and Surface keys, and the page became that row:
  the picture gone, the column at the left. The unit suite passed, and the still of that one view showed it. Search
  the stylesheet for a new class name before it goes on `html`, and look at a still of the state that sets it.
- **Run the checks as they were against the new build, before you touch one.** On 11 Dec a copy of
  `tools/check.mjs` was frozen and run whole against a build with eight notes in it: nine checks changed their
  answer. Eight were the behaviours he had taken back. The ninth was nobody's intent: the marks at the two corners
  of a lune of the sphere were gone, because a corner of a lune stands a hair behind the sphere's horizon and the
  new test of a hidden mark took the horizon for a wall. The new section's own checks, written for the change,
  passed with that fault in. The list of checks that change is the change's reach; it costs one run (copy the file
  beside itself, since it starts its own workers by its path, and judge the log with `tools/ratchet.mjs --log`).
- **A check the baseline names keeps its name and its question.** The same day a check that had been failing for a
  known reason (the evenness of a Twist's steps) was reworded while its neighbour was brought to his new words.
  Under its new name the ratchet would have called the old failure a new one, and the old name a mended one. When a
  check has to change, look it up in `test/check-baseline.json` first; put the new question in a check of its own
  beside it.
- **A test of the class finds the case beside his.** On 11 Dec he said that some pebbles of `∗632` overlap: its
  second 3-fold corner was set down turned as the first, where it is the first one's mirror image. A check of
  that corner would have ended there. The test written instead asks the rule of every feature with more than one
  site, on every wallpaper laid by sites: the motion from one site's frame to another's is a symmetry of the
  pattern (`test/euclid-sites.test.js`). It failed on `∗632` and on `∗442`, whose second 2-fold corner had the
  same fault and whose pebble, nearly a square, had hidden it. Write the rule's test over the list before the
  fix, and expect it to name cases no note has.
- **A measure of the picture is tried on the build before, too.** The same night two readings of where the
  Clocks' scrolls stand were written from the picture and thrown out: the fill comes and goes with the time, and
  "not the ground's colour" was the whole picture, which passed on the build with the fault. The print's own
  account of where its scrolls are on the screen (`orbiflow.clocks().at`) was added and read instead. When the
  picture cannot be read simply, give the print an account of what it drew, and hold the account to a still once.
- **A measure of the picture is made at every size it will be read at.** On 12 Dec the live check of four
  notes failed four times at the phone's size and in Spacesheep's frame, on a build that was right: its two
  measures of the picture had been made at the iPad's size. At a phone the Unfold view's own controls are a
  large part of the dark pixels that were to be the plate's dashes, and two rounded corners that nearly meet read
  as pebbles one over another, 459 to 1728 pixels on one build by where the picture falls on the pixels. Measure
  what the fault is (which way the triangles point; the plate's middle alone), at each of his screens
  (`tools/lib/devices.mjs`) and in Spacesheep's frame, and on the build before as well.
- **A card written anew at a press loses the pointer's leaving.** The Time + Color card is written anew at every
  press (`innerHTML`), which takes the element under the pointer out of the page: a mouse that then left the card told
  its leaving to that element, and the card's own `pointerleave` never came, so the generator it had drawn stayed (Sat
  12 Dec, the class of his note of 20:49; a check that waited before it moved the mouse passed, because the browser had
  by then found the new element). Hear what the pointer comes over next on the page, or do not replace what is under a
  pointer. Two more traps of the same evening: the focus a mouse's click leaves in a row is not the keyboard's; and the
  browser protocol's pencil (`Input.dispatchMouseEvent` with `pointerType: 'pen'`) moves the mouse's own place, so
  Chromium then tells of a pointer of the kind "mouse" there each time the page changes under it.
- **A check on the list of known failures may be a true fault, and a true fault may be out of his sight.** Two checks of
  Play's slide stood in `test/check-baseline.json` as failures `main` already had. The slide was right and the picture
  came back, so they looked like the check's own trouble: the list of marks was the one of half-way. On 12 Dec that list
  was followed to what uses it, and with the cutting turned on from the console the live page drew the whole pattern
  twice, one over the other. The record then said "press Cut after a long slide and see it", which nobody could: the
  scissors are not on the page while the pattern is, and by the way a hand takes (the Surface's tab, Cut, the Pattern's
  tab) the list is made anew. Take a named failure to the picture before you call it the check's; and press the keys of
  the page itself, in order, before you write what he would see.
- **A number that two parts of the page keep in step needs an owner.** The marks are kept in the coordinates of the
  point the tiles are laid from, and learnt that it had moved only from the walk they asked for themselves. A second
  caller of the same walk (the page's own, at rest, added later to save a frame) moved it and kept the news. What is
  kept in another's coordinates asks for their number each time it is used (`anchorNo`, `src/tree.js`), and does not
  rely on who called last.
- **A check of motion brings its own speed, far from any threshold.** Two checks of the blur let the page play at its
  own pace and asked whether the shutter was open. In their window the picture went 0.8 px a frame, and the shutter
  opens from 0.75: they passed and failed with the window's height, and for days the page was suspected. Ask at a speed
  where the answer cannot be in doubt (the fastest he plays), and write the speed and the threshold into the check.
- **What follows the hand must be told where the picture is, not where the pointer is.** The picture is played a little
  behind every pointer, a mouse as much as a finger (`src/pattern-gestures.js`, `stepWheel` and `stepHardDrag`). A
  turn, a throw or a pinch reckoned at the pointer's own place is right only when the hand is slow. `D.hand()` is the
  one place to ask.
- **Two painters of one picture must be held to each other, not each to itself.** The pattern's two painters had each
  been checked: sharp, fast, right at rest, right in motion. Nothing compared the last frame of a motion with the first
  at rest, so a commit that gave motion to the other painter (10 Dec, "smooth drag") changed up to 28 % of the picture at
  every start and stop with the scissors on. The checks that did notice were about something else (a pattern that comes
  back, a slider's even steps) and were filed as failures of `main`. Photograph the same place at rest, as a motion ends,
  and at rest again; the section "the picture at rest and in motion is one picture" does it over the lists.
- **Before you move a frame from one painter to another for speed, time it in the state you move.** The scissors' frames
  were given to the folding painter because it is ten times cheaper. With the scissors on it is not: the copies are walked
  anyway for the names. The cost was the same before and after, and the picture was not.
- **Run the old checks on the new page.** The check file as it was before a change, run on the page after it, lists every
  earlier word of his that the change touches. On 12 Dec that was about ten checks, each brought to a later note or kept.
- **A cap in pixels or in texels is a rule about one size of picture.** When the picture went from 798 to 1705 CSS px wide,
  four of them changed how it looked: 800 px for a blurred frame, 1200 px for a painted one, 6 million pixels for the
  Jets' glow, 1280 texels for the zoomed ink. Look for them before a picture changes its size, and write new ones in pixels
  to the CSS pixel. A check's hand moves in CSS pixels too, not in parts of the picture.
- **What a tap puts away may move the key that was tapped.** A list that stands in the page, and the pad of signs, go once
  the tap has reached its key (`afterTap`, `src/float-place.js`): not as the finger comes down, nor as it lifts, since the
  browser asks anew what is under the finger for the click. Try it with a finger held a tenth of a second, and in
  Spacesheep's frame with its line at the page's end (`standHelpers().addLine` in `tools/check.mjs`).
- **The page is dark by itself.** A still or a check of the light page needs `theme=light` in its address; a browser set to a
  light scheme changes nothing. And what is asked for after the # can be lost between a `goto` and a `reload`, because the
  page writes it anew: open from `about:blank`.
- **A start is judged both ways**: how far the sheet is off the figure, and how much of the figure the sheet leaves bare.
  `∗∞∞∞` passed as "a motion" by its name with half of its figure bare. And the sliders are part of a class: a start that
  was right at home faded at a Twist of .37.
- **A figure that follows a number needs a check of the direction.** A new layout of the plates was right at home on 77
  surfaces, and drew `∗2∞2∞` out across its cut, so the cut's line got shorter as its Length grew.
- **A picture that is laid out as a disc is coarse toward its rim, by 1 − r².** The rule "sharp enough" looked at the cell's
  middle, and seventeen 2s stood in blocks at his middle (12 Dec, 17:49). Ask at the worst place, with that place in view.
- **Before you keep a measure as a check, spoil the build on purpose.** A measure that cannot tell the spoiled build is left
  out.
- **The iPad's engine can be tried without his devices.** `tools/webkit-sweep.mjs` and `tools/contact-sheet.mjs --engine
  webkit` draw the page in macOS's own WebKit, off the screen (`tools/webkit/view.swift`, `tools/lib/webkit.mjs`). It shows
  what is drawn and what throws; it is not the iPad's graphics chip and gives no time worth reading.
- **After a join, open the page before you check it.** On 12 Dec a merge left one name undefined at the page's start: the
  whole browser suite then ran for a quarter of an hour on a page that never opened, and every section threw. A build, one
  load at six addresses and no error on the page come first.
- **Say in the first line what was not tried.** Principle 11 has why.

## 3. Measuring motion

`AGENTS.md` has the invariants and the commands. These are the ways a measurement went wrong.

- **The line at the top is his instrument.** 4 Dec: *"if the jerks are real and detected, they should also be
  shown as counted in the meter, this is my sanity check that you are counting the right thing."* Read
  `orbiflow.sync.get()` before judging smoothness by eye, and after any change to what a frame does.
- **A frame can be handed over on time and never shown.** `requestAnimationFrame` cannot see that. On a computer,
  do not count skips by the browser's own time for a frame (Element Timing): on macOS it called frames late that
  the screen showed, and missed most of the real ones. In Chrome on Android that time is Android's own record of
  the screen, and there it is the count.
- **Compare two ways of drawing inside one run, switched in turn.** From one Chrome session to the next the same
  page runs at 1.5, 2.5 or 3.5 refreshes to the screen, and loses frames at 1.5 only. A pair of separate runs
  once "proved" a remedy that was none.
- **One calm minute proves nothing.** An external display passed over 1 refresh in 90 s in one recording and 7
  in 60 s in the next, and a native app beside the page lost the same frames.
- **Trace the events before saying which loop draws a motion.** The drag was first reported as drawn inside the
  frame callback, from a reading of the code alone.
- **A headless browser's frame clock belongs to its machine.** On the mini a blank page's frame starts 4.0 ms
  after its time, on the M5 1.7 ms, and six identical runs on the mini gave 1 to 70 skips. Judge frame timing
  on the M5, or on a clock the tool owns (`tools/perf/stepped-cost.mjs`).
- **A statistic of the picture may not tell two engines apart.** On 8 Dec the mean Laplacian did not separate
  one scale of eddies from many. The engine's own count of passes did.
- The tools that read the screen itself (`tools/frame-truth` at the old repository's root,
  `tools/sync-vs-screen.mjs` in its page folder) did not come with the move.

What the ghosting investigation of Sat 12 Dec 2026 cost
([the report](docs/reports/ghosting-at-60hz/), `tools/perf/motion-naturalness.mjs`):

- **A meter that reads no pixel agrees with any shutter that reports enough taps.** The line at the top graded
  Ripples at ×16 "none" (0.059) while the frames held a comb of copies a whole frame ahead of the picture, and
  gave the same grade after the smear was turned round. The change that had brought it down from 0.90 the night
  before taught the meter to count the Ripples' taps and left the frames as they were. It gave the Clocks the
  same 0.358 before and after their exposure was moved and averaged as light. A change to a shutter is judged on frames, against a
  reference of the same motion: `node tools/perf/motion-naturalness.mjs --view <name> --fingerprint`.
- **Fit the exposure, do not read it off the code.** A comment in `waves-gl.js` said its taps trailed; the fit of
  a frame to snapshots of the motion put the window's centre a whole frame ahead. The fit also gives the light
  kept: the Clocks' shutter, averaging stored values, kept 65 to 92% of it.
- **A stepped reference must be a display the pacer knows.** The pacer folds frames shorter than 3.6 ms into
  60 Hz draws, so a "reference" stepped at 2 ms or 1.4 ms changes its picture only once a frame, and scores as
  perfect. Set `rate: 'native'`, send a `visibilitychange` so the pacer measures again, step at 4.17 ms (240 Hz),
  and read `orbiflow.motion.get()` to see `hz: 240, div: 1` before trusting a frame.
- **A virtual clock must cover every clock the picture reads.** The Clocks' fill follows
  `document.timeline.currentTime`; with only `performance.now`, `Date.now`, the frame callback and the timers
  replaced, the two passes disagreed about every scroll and the error read 15 to 18 where it is 2.
- **Two passes are one motion only by the motion's own count.** Under Play, match a display frame to the
  reference by `orbiflow.play().done`, not by the time: Play advances by the pacer's step, and the two passes
  step differently.
- **And one picture only if their clocks agree at that count.** The `visibilitychange` that makes the pacer
  measure again holds Play for twelve refreshes: 50 ms at 240 Hz, 200 ms at 60 Hz. Given to the reference alone,
  it left the two passes, matched by Play's count, three frames apart on the clock, and what a print does by the
  clock alone (the Clocks' filling, the Ripples' rings) was compared with itself 50 ms later. With the holds made
  equal, 12.5 ms were still left: Play takes up again one draw after a hold, and a draw is a frame in one pass
  and a slot in the other. The Clocks at ×4 read 2.05, then 1.85, where they are 1.52 beside a camera's 1.51: for
  most of a morning the measure said the page lost a third by leaving a print's own change unexposed, and nearly
  all of that was the measure's. The first error was found by laying one frame beside the reference's and looking (a
  wedge at every filling's end); the second because a drag's numbers did not fit the rule.
- **A check of the tool needs a second source too.** The tool warned when its passes stood apart on the clock,
  and looked for the display's frame 0 at the slot the timeline's arithmetic gave (32). The clock itself has it
  at 35: a display frame is shown at the end of its step. The warning stayed silent over a difference of three
  slots. It now reads the slot from the clocks the page reported in the two passes.
- **A hand's drag is not at one pose at one instant in two passes.** The page follows a mouse through a filter
  stepped once a draw (`DRAG_TAU`, 22 ms), whose steady lag is 14.7 ms at 60 Hz and 20.0 ms at 240 Hz. Set side
  by side by the clock, every exposure under a drag read 0.3 of a frame ahead of where it was: a one-step box
  that ends at the picture looked as if a third of it lay ahead. The page's own count of each draw's step cannot
  set the passes right either (it leaves out a motion's first step). A third pass does: the same drag at 60 Hz
  with the shutter off, whose sharp frame is one snapshot of the reference.
- **A score that fits a lag forgives a lead, and an eye's blur hides a fine comb.** The score of the resting eye
  rated the Ripples of three builds alike (0.77, 0.71, 0.69) while their smear went from two steps ahead, as a
  comb, to one step behind. Read the exposure's fit and the copies line beside the score, and look at one frame.
- **One patch can carry a number, and a patch that does not slide reads against the page.** The tool fills in the
  motion between two of its snapshots by smearing along one flow for a whole patch, and makes its yardsticks the
  same way. At the globe's rim the surface turns inside a patch and the globe's outline stands still: the filling
  smears the outline and the turning part the wrong way, the yardsticks agree with it, and the page's true
  exposure does not. The Ripples at ×16 read 0.71 on the old build and 0.69 on the new against a camera's 0.38
  over all twelve patches, 0.52 and 0.54 against 0.39 over the eight that slide; their copies read 0.56 against
  0.32, all of the excess in one patch at the rim. Before a residue is called the page's, read it patch by patch
  and look at a frame of the worst. The print now names how many patches are over and the worst, and gives the
  score over the sliding patches on a line of its own.
- **A blurred frame looks wrong to an eye that reads it as a still.** A smeared stroke was first taken for a
  double image. Judge it beside the reference, through the measure, or enlarged enough to see the taps.
- **Two numbers of one thing are made from one account.** The rate and the skips had a source each, and each was right by
  its own rule. Where two readings stand side by side, one is worked out from the other.
- **A meter is tried against a screen that knows the truth.** On 12 Dec the account's units gave it one lateness at a time
  and all passed. A simulated panel, browser and page, with 24 steady and uneven loads, showed in a minute that 17 ms of
  script in every picture read 48 where 57 came. Two numbers that agree with each other can both be wrong.
- **WebKit's time of a frame is when the browser began with it; Chrome's is the screen's.** A picture that stood 25 ms reads
  22 to 23 on his iPad. And a page that its GPU holds back to 20 ms a picture beats there as evenly as a screen of 50 Hz.
- **Late pictures at an even spacing are a steady load.** One refresh of 120 Hz lost in every seven pictures is a picture of
  17.9 ms, one after another: there is no spike to look for, there is 1.2 ms a picture to save.
- **Chrome's `gl.finish()` is only a flush.** A graphics time not ended by reading a pixel back measures nothing. On a shared
  machine take each frame of a stepped hand's round at its best over ten rounds (`tools/perf/frame-passes.mjs`).

## 4. Numbers on the hyperbolic plane

- A distance taken as the acosh of a product cannot be told from 0 below 2e-8. Use the difference of the two
  points.
- On the hyperboloid a distance is the root of twice an error, so "is this the same point" needs a tolerance
  that grows with height. `max(0.02, 3e-5 * height)` held; `1e-4` took a far cone point of `234567` for its own
  neighbour.
- A 3 × 3 motion loses about `eps * e^(2D)` at distance D. Write neighbour tables in local coordinates, re-centre
  a long walk every 3 or so, tidy only small matrices, and never multiply large motions that cancel.
- A line carried along a slide is known less well by `e^(distance)`. Hold it to the pattern's own line.
- The fluid's ground is exact only near the middle. Far out its walls are fewer and change in number under a
  slider. Fold a start point home once, when the print is built, and do not trust a place or a probe beyond the
  box.
- Images of one point reached by different paths differ in the sixth decimal on three handles and in the third
  on four. Merge them by hyperbolic distance, with a tolerance that grows with the distance from the middle.
- A feature's frame is one copy among many. After a step of a slider it can come back turned, mirrored or far
  out on its line. Whatever is laid from it must come out the same for every copy.
- A phase worked out from the time leaps when a slider changes the period. Carry the phase.
- Tell a jump from a fast slide by doing the step again in parts (halves in `tools/steady.mjs`, eighths in the
  sweeps). A smooth change closes in; a jump stays.
- Check a triangulation by its area against the cell's, on the sphere by signed spherical areas. "Every triangle
  counter-clockwise" hid a fold, and flat triangles inscribed in a sphere can be larger than their spherical ones.
- A tile with handles is large (its far corner is 5.4 from the middle on seven handles), and products of its
  side pairings lose digits fast. Collect only the copies that reach the shown disc, and carry an error bound.
- **Do not tidy the far walls of a copied piece**: rounding grows as the fourth power of the distance where a plain
  product's grows as the square. A far symmetry is made again from the walls of the surface's own piece.
- **A copied piece may have a middle of its own** (`domain.mid`, `midInv`). Whatever is told in the surface's frame (nozzles,
  copies, generators, the view) goes through it.

## 5. Adding a print

Principle 1 says what a new print must pass. These bit each time one was added.

- **The list of prints is written out in the checks.** Its length and order stood in about 25 browser checks
  and three unit tests when the ninth print went in (11 Dec). Search for the joined list before you add or
  remove a row.
- **The list must fit a phone.** Eight rows did not fit one column on a phone on its side, and a ninth made the
  list too tall for a phone held upright until its rows touched.
- **The fluid has limits that live in more than one file**: packets in the queue, copies in a batch. See 9 Dec,
  above.
- **Sweep the sliders before the print ships.** The Clocks' scroll was turned about its place to the best of
  twelve turns. At a step of a slider another turn won, and every scroll of the picture turned over at once. No
  note of his said so; `tools/clocks-slide.mjs`, written a day late, found it in its first run (11 Dec). Whatever
  is placed by taking the best of a few choices flips under a slider. Place it by a rule that goes with the shape.
- **Try a new print on a surface of handles.** A figure sized by the room of its piece fills the picture on `ooo`,
  whose piece is as wide as the disc, and one figure to a tile is one figure to a picture there (11 Dec 15:15:
  "The clocks animation for OOO, it's obviously broken"). The group's standard generators cost a third of a second
  there, at every step of a slider, for a print that never read them.
- **A print that moves by itself needs the fluid's rules in the meter of pops.** The Clocks' scrolls fill and
  empty; on the globe under Play the meter read that at the rim as flicker, twelve pops in six seconds of a
  picture that did nothing at once (11 Dec). Compare a new print's count with a still print's under the same motion.
- **In Chrome, `closePath` on a path that already holds thousands of figures costs by the length of the whole
  path.** It was most of a frame's 11 to 17 ms for the Clocks on `∗237` (11 Dec). A fill closes each figure itself.
- **Ship each note's mend when it is done.** The Clocks' second version was held back for six hours while more was
  added to it. He spent that afternoon on the first version, and three of his notes were of faults already mended
  in a worktree (11 Dec).
- **A figure's triangles are cut once and drawn in every chart.** The pane cuts a filled figure into triangles by
  its corners as they lie in the disc round its own middle, and draws them with straight sides wherever a chart puts
  a copy. A triangle with a long side is turned over in the half plane or far from the middle, and lies outside the
  figure: the Commas had a straight facet across each comma's hollow side at a high zoom (11 Dec 15:38, "a little
  blocky"). Bands were already cut as strips for this reason; a comma is now a ladder, cut rung by rung
  (`test/fill-mesh.test.js` turns each mesh over in the three charts). Look at a new filled figure in the half
  plane at five times, far from the middle. Cutting the long sides of the corner-cut triangles afterwards is not the
  way: it made 4 000 triangles of a comma's 200.
- **A colour symmetry is of objects, not of pixels.** 9 Dec, his words: *"need to think of it at the level of
  jets. So each jet has a color, and then when I look at a copy of it, it has a color determined by applying the
  generators of the spatial group and looking at the corresponding color permutation"*. A thing of the picture
  is whole in one colour and its copies are permuted (`src/color-sym.js`). A recolouring by triangle is not one.
- **A measure of room must be the distance, everywhere.** The Clocks sized a scroll by "room", half of how much
  nearer a place is to the piece's own point than to a wall's copy of it. That equals the distance to the wall on
  one line and is less everywhere else, so the place with the most of it was always the piece's own point, and the
  search for a roomier place never left it: on `4∗2` a scroll was a quarter of what its piece has room for, on `3∗4`
  six pixels (11 Dec 18:30, "a lot of empty space, too much"). Hold such a measure to the geometry's rule in a
  test, off the easy line, and run the print over the catalogue for how much of its room a figure takes
  (`tools/clocks-room.mjs`).
- **The best place leaps; and so does anything read off the list of walls.** A scroll put at the place of most room
  leapt between two nearly equal places of `3333` as a slider moved; put at a balance of weights it moved with the
  shape. The balance's reach was then taken from the farthest wall in the list, and walls come into that list and
  leave it far from the piece's point: 117 of 258 slider sweeps leapt, until the reach was read off the piece's
  shape (11 Dec). A fall-back ("if the balance is outside, the point") is one more best-of-two, and leapt on
  `∗|∗|∗`: go from the one to the other by degrees. And whether a piece is open was first judged by 32 ways out:
  a rosette's narrow wedge fell between them, and its scroll went far out, five times as large (`5•`). A sweep
  that says "not judged" for a class is where the fault was: judge every row, if only that nothing changed. Read
  off the walls exactly instead, it flickered on `ooo`, whose list of walls lacks some: say what the surface is
  (a rosette, a funnel) where the surface knows, and infer nothing from a list that may be short.
- **A law the picture has can still be hidden by where its things stand.** 11 Dec 18:08, of `3∗3` with half a
  period on its mirror: *"the blue jets are correctly offset but the orange jets are not"*. Measured, the picture
  had the law, to 3 parts of 255 where two moments half a period apart differ by 38 (`tools/tc-period.mjs`). But a
  corner's jet ran beside its own image in the mirror, as one plume whose two halves took turns, and every corner
  looked like every other. A thing and its image by a symmetry that costs (a part of the period, a colour) must
  not read as one thing: stand them apart, or beside a symmetry that costs nothing. Measure the law first; then
  look at each thing that stands on, or beside, what a costly symmetry keeps in place.

## 6. Beside other sessions

- Several agent sessions push to `main` within the hour. Work in a worktree of your own, never in a checkout
  that another session is using, and leave alone every file you did not change.
- What worked under four pushes in forty minutes (8 Dec): a local commit without the built files, a rebase onto
  `origin/main`, the built files made again (never merged by hand), the affected sections and the unit suite,
  then the push at once.
- **On a busy machine the suite does not end.** On 12 Dec, with three swarms on the mini (a load of 140), the units took 75
  minutes and the browser checks over two hours; on the laptop, idle at night and on its charger, the same took 2 and 15. Ask
  the laptop first (`pmset -g batt`, the idle time, the load), work there in a clone of your own under `~/Library/Caches`,
  and take it away afterwards.
- **A large change is landed early.** A branch of eight builders waited a day for its reviews while another swarm released
  every twenty minutes; each release cost a join by hand in the same files. Land what is reviewed, and let the rest follow.
- Tell him when `main` itself was broken. He may not have seen it.

## 7. What stayed in the old repository

| There | What it is for |
|---|---|
| `README.md` (1.4 MB) | the reasons for how each part of the page works, feature by feature, with his ask, what was built, what he has not judged. Search it for a feature's name before you change how the feature behaves |
| `REQUESTS.md` | every ask until the move, in his words, with what was built and what was not tried |
| `WHAT-WAS-DRAWN.md` | the page's own account of what each thing on it is, as it stood until 5 Dec |
| in `tools/`: `perf/slider-pop-survey.mjs`, `clocks-drag.mjs`, `shots.mjs`, `wk-touch.mjs`, `jets-gallery.mjs`, `jets-blur-eval.mjs`, `shutter-cost.mjs`, `jitter-profile.mjs`, `jitter-compare.sh`, `jitter-on-mini.sh`, `sync-vs-screen.mjs`, `build-designs.mjs`, `build-blurriness-report.mjs`, `fluid-faithfulness-report.md`, `video/`, `tc-solver/` | the checks, stills, films, reports and measurements that the move left out. The Jets' and the Ripples' slider sweeps, `steady.mjs` and `pen-width.mjs` were left out too, and were brought over on 11 Dec. The Geodesics' sweep stays there with its print |
| `../the-folding`, `../two-features-two-handles`, `../classification-of-surfaces` | the pages whose modules are copied into `src/vendor` here (`folding`; `motion`; `sym`, `zipper`, `psu.js`). The copies and their originals have parted: a fix here does not reach those pages, and a fix there does not arrive |

## 8. A public repository, and his devices

- This repository is public. Quote only what he said about the page: no other part of a note of his, and nobody
  else's name or words. Keep a device's serial number out of it (the phone's tools take `--serial` or
  `ANDROID_SERIAL`).
- His phone was offered for testing his pages (4 Dec). Open one tab of your own and close it. Never ask for the
  list of his tabs, change no setting, and never unlock it: if it is locked, stop and ask.
- A test on his laptop's own screen needs the screen unlocked and him told. Say when windows will appear, and
  close what a script opened.
- His devices answer through the Intel since Sat 12 Dec 2026 (`AGENTS.md`, "His devices, through the Intel", has
  the commands and which ones do). Three things cost a round that evening, and `tools/perf/with-phone.mjs` minds
  them. A script given to `ssh` on its standard input ends at its first `adb shell`, which reads the rest of it, and
  nothing says so: give each `adb shell` its own `</dev/null`. A command run over ssh has no `adb` on its path, and
  the probe said there was none. And the phone's cable was gone within the hour: a computer the phone once allowed by
  cable reaches it over its wireless debugging too, with no pairing.

## Keeping this file

Add a lesson when something costs a round, with the date and what happened. Take one out when the code makes it
impossible, and say so in the commit.
