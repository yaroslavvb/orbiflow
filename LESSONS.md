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
- **Where the address opens something else than he describes, ask what the address leaves out.** On 12 Dec, 21:57 and
  21:59, he saw Riemann's sphere broken off round the plane's infinity, and then black. The episode's address opened a
  whole and bright ball, because it did not say how the ball was turned. Both faults were in sight as soon as the ball was
  turned by hand, and the turn is in the address now (`ball=`). A piece of state that changes the picture and is not in the
  address hides its faults from everyone but him.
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
- **Where he was is in the record, not in his words.** "When I spin the sphere, I see the unevenness" (11 Dec, 20:35) was
  taken for the ball an unfolding starts as. One read of the telemetry showed two other balls up in those minutes, both
  uneven, and the first answer had touched neither.
- **When one hand works and another does not, compare the two views before the hands.** On 17 Dec, 11:51, he said the
  Pencil's hover lit a generator on the iPad and the mouse's did nothing on the laptop. The episodes of those minutes had
  the iPad in the Clocks and the laptop in the Weave: the light was drawn under some prints only, and the hand had
  nothing to do with it. The ask had come back three times in a day, each time answered for the cell he named (a list,
  a hand). A hover is checked over the lists, the hands and the menu's prints together
  (`tools/check/ui/hover-lights-the-generator-in-play-and-reload.mjs`).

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
- **A walk by lot finds only what its acts can do.** Draw open in two tabs was tried by 300 walks that drew, erased and
  stepped back and forward, and all passed. None of them carried a wheel or changed its count, and a second reader soon saw
  a wheel that one tab had carried stand twice in the other (Fri 25 Dec 2026). With those two acts in them 143 walks of 400
  ended so. List what a hand can do to the thing and give the walk every act on the list. Then take the parts of the mend
  out one at a time: six of 23 were still asked by no test.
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
  And compare them where they change places in a zoom as well, on every surface, for that zoom is each surface's own (1.3 to
  6 at the iPad's size), and look at the stills along the way: one mend passed on either side of the change and left a dark
  line inside a band at the zooms between.
- **A flicker is found in the pixels, not in the page's counter.** `tools/lib/frames.mjs` turns the page's clock a frame at a
  time, so the pictures are the same on every run whatever else the machine does. A zoom by hundredths, a drag of one pixel
  a frame, and the forty frames after a stop found every fault of the night of 12 Dec; the counter read 0 for all of them.
- **A share of white is blind to a faint line on a dark ground.** A net of outlines that went at every stop was a percent or
  two of white, and plain to see. Read the same squares in CIELAB (`apart`, the same file): that is nearer to his eye.
- **The state of a thing belongs to its class.** What he can do to a figure before he presses (cut it, twist it, join it
  again) counts as much as which figure it is. 87 of 95 cut states still faded after the whole catalogue had passed.
- **A limit in a search is a place where a list ends without a word.** The unfoldings' search stopped at six cone points.
  Try one past every limit.
- **A ball's light is mended by exact normals, not by finer triangles.** One line of shading did what four times the mesh did
  not. Its outline does need the finer mesh.
- **Look at the frame after a press.** Time + Color on the cusps had its law, its address and its card checked, and a press on
  `fff` still replaced the whole picture in one frame. Set the frame before a press beside the one after it.
- **Read the thing he presses, and open it twice.** Three sections read a hidden element that only stores a key's drawing. And
  a list's form was measured where the list had stood the last time: the first press was right and every later one wrong.
- **Press one spot twice, as a finger does.** A check asks the page where a key is before each press; a finger does not. With one
  view fewer the views' list went from two columns to one on his phone in Spacesheep's frame (23 Dec), the page slid up 61 px for
  it, and "3D globe" came under the finger: the second tap, meant to shut the list, chose the globe. Thirteen new checks had
  passed. And they failed on a busy machine, for they measured the key while the page was still sliding back: measure a thing once
  it has stood still for a few frames.
- **A check that presses and then looks is too late on a busy machine.** Begin the look inside the page before the press, and
  read it afterwards. Give events the check makes a time of their own: by the machine's clock a quick hand was a slow one.
- **The browser can give two frames one time.** After a slow first drawing Chrome called the page twice with the same time. A
  guard that says "drawn at this time already" must leave what was asked for, or the motion stops there (`S.tick`,
  `src/gl3.js`).
- **A stand-in lacks the names added after it.** In a browser without WebGL the Surface's stage is a list of empty answers, and
  twice a name was added to the real stage alone. `test/stage-none.test.js` reads the names off the page's own lines.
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
- **A driven Chromium gives a wheel event half its way at two pixels to the CSS pixel.** `page.mouse.wheel(24, 0)` in a
  context of `deviceScaleFactor: 2` reaches the page as a `deltaX` of 12. A check of two fingers adds up what the events
  themselves said and holds the page to that. And the pauses between them are the machine's: on a busy one they were longer
  than the 180 ms that end a slide, and what lay between two steps of the slider was lost at each, as it would have been for
  a slow hand. That was the page's fault and not the check's (13 Dec; `src/wheel-slide.js` keeps it now).
- **What a print says it drew is a set, not a list.** `orbiflow.clocks().at` gives the copies in the order they were walked,
  which changes with the assignment of Time + Color. A check that compared the first with the first said that the scrolls of
  `∗23∞` had moved, and in ten views of it none had. Match them by place.
- **A test's clock starts from the real one.** Four tests of the guest pane's meter stepped a clock of their
  own from 5000 ms while the tracker's quiet stretch after a load read `performance.now()`. On a quiet machine
  a test process is two seconds old and the two never meet; at a load of 150 it was older than five, every
  frame of the test fell inside the quiet stretch, and the tests failed on main's own tree as on mine. A
  bisect of it pointed at a commit that had nothing to do with it (Sat 12 Dec 2026). Start a made clock at
  `performance.now()` plus the offset; and before a bisect, run the failing test on main's tree twice.
- **`tools/check.mjs` has no `--help`.** Any word it does not know starts the whole suite (thirteen minutes of
  browsers on a quiet mini, far longer on a loaded one). `tools/ratchet.mjs --help` prints the choices of both.
- **A script run with `bash <file>` has the plain `grep`.** The shell of an agent's own calls wraps `grep`;
  a script's does not, and there `^.` does not match the mark node's test runner prints before `pass`. Match
  the words: `grep -E '(pass|fail|skipped) [0-9]'`.
- **A build piped into `head` is cut off.** `npm run build | head -3` ends the build when `head` has its three
  lines, and what stands in `docs/` is the build before: the next check then judged an old page, and passed
  (Sun 13 Dec 2026). Pipe a build through `tail`.
- **The unit suite pins the template and the stylesheet: run all of it after a change to either.** Draw's bar was
  moved before the bench in the template, and a rule for it under a finger was put inside the whole-window layout's
  block. Draw's own tests passed for a day; two pins of other requests had failed all along, one that reads the
  template from the views' note to the bench and one that wants every rule of that block to begin with its class
  (Sun 13 Dec 2026, found by the whole suite before the stamp).
- **Press it twice, and from a view he has moved.** On 17 Dec a sweep pressed Reload a second time with a glide chosen
  on `22×`: the first press centred the glide, the second went home, a third from a dragged view went elsewhere. The
  page had moved the view home and then read the scene it kept from before the move: the scene's key is the
  surface's and has no view in it. A place of Reload's list had landed wrong that way on flat and round surfaces since
  the list shipped the day before, and every check had chosen each place once, from home. Code that moves the view
  and then asks where a thing stands says `scStale = true` first (`centreOn` in `src/page-places.js`).
- **A change in a function everything calls is tried against everything, before its entry says "built".** On 17 Dec
  his note of the day before (*"after I select the two corners and I click cut, it unselects them"*) was answered with
  one line in `choose` (`src/page.js` then, `src/page-cuts.js` now): where no cut is left, a tap chooses nothing. Its own new section passed, 37
  checks on 12 surfaces, and the entry was written. The whole browser suite, run hours later for the batch, failed in
  the older sections: a tap that points a feature out (*"a tap on one still points it out, and the page says that
  nothing is left to cut"*, since 29 Nov), a carved point that stands for its cut, a cut's band lit when it is chosen,
  two taps on a phone. The new section had only asked what the change was written to do. Two things would have
  said so the same hour: `grep` for the function's callers and for the checks that name its state (`sel`, `choose(`),
  and those sections run with `--filter` before the new one was written. And the telemetry of his minutes had the
  answer from the start: Cut had let go of the two, and two later taps chose them again, so the note asked for what
  the page did. The guard came out; the question went under "His to decide".
- **A ball of words is not the group's relations.** Until 19 Dec the Time + Color checker held an assignment
  against the words it had searched: every word of a ball of the group that comes home must leave colour and time as
  they were. On `33∗23` a half of the period on one mirror alone (`tc=t6.3.0.0.0`) passed and was drawn, and a unit
  test had it as its example. The two mirrors meet at the corner of order 3, so the relation that forbids it,
  `(c d a d⁻¹ c⁻¹ b)³`, is eighteen letters long, and the ball did not reach round it. Time reversal found it: the
  ways time can be turned round are read from the relations, and a missing one offered a reversal that the group does
  not have. A law of the group is checked against its presentation, read off the piece's sides (`tcRelations` in
  `src/tc-kernel.js`: a wall with the wall it is paired with, and the walk round each corner of the piece); a sampled
  ball is a second look, never the only one.
- **A class is every check's that names it.** The switch for the way a generator's time runs was given the chips'
  class for its look. A chip of a generator's row had meant a value on offer: the hover section's
  `.tc-gen .tc-chip:first-of-type` then met two elements and threw, and a count of the keys on offer on three funnels
  went from 4 to 6. The card's own new section passed; only a whole run found it (the M5's, 19 Dec). A new control
  takes its look by rules of its own (`.tc-dir`), and before a class is put on a new element, `grep` it in
  `tools/check`, `tools` and `test`.
- **What an answer is kept by is a claim about what it depends on.** An assignment is said by the generators'
  places, and the places are the piece's, not the surface's: on `∗3232` the four mirrors stand in another order once
  its length is past about 3, under one name. The card kept the ways time can be turned round by the name, and went
  on offering the short shape's on the long one; the kernel kept "these words fit" by the name and the generators'
  kinds, so words it could not follow across one jump of the slider passed on the other shape's verdict and the
  Clocks drew what is no symmetry of the group, and words refused on one shape were refused on the other where they
  fit. No check found either: a check opens a fresh page at one shape. A reading of the change by a second pair of
  eyes did (19 Dec). An answer that goes by places is kept with the piece (its relations, its group), and a new one
  is tried along a slider that reorders the generators before it ships.
- **A stepped clock is one rate, and a screen is not.** The Jets' ribbon in a zoom's window (19 Dec) was measured on
  the stepped clock, a sixtieth of a second a frame, in fourteen views with no ribbed line in any, and written up as
  done. A still by this Mac's own WebKit, which draws the view at about 25 pictures a second off the screen, showed a
  notch to a frame: the fluid goes at its own pace, so a slower screen lays ink less often and each lay has further to
  bridge. On a clock of 30 frames a second his own view had 12 ribbed lines. What is laid, carried or stepped once a
  frame is read at 60, 30 and 25 frames a second before it ships (`window.__step.ms` sets the stepped clock's frame,
  `tools/lib/stepped-page.mjs`), and looked at once in an engine that draws slowly and unevenly: frames of uneven
  length are a third case, which a steady clock does not show.
- **A check's assignment is one the group takes.** A check of what ends the Jets' film set `t4.1.0.2` on `∗442`: a
  quarter of the period on a mirror, which no mirror can have. The page said "No solution found", and the check
  failed for that and not for what it was written to try (Sun 20 Dec 2026). A check that sets an assignment reads
  `orbiflow.tc().info.problem` before it reads anything else.
- **The session's record keeps its times in UTC.** A message of his typed Sat 19 Dec, 22:57 Pacific, stands there as
  the 20th, 06:57, and two section names and a comment were dated a day late before the record was read again. His
  day is the Pacific one: turn a time from the record before it goes into an entry, a commit or a check's name.
- **A test that main already fails can hide a failure of your own.** The unit suite failed the same 50 names on
  the tree of the Jets' backward fluid and on clean main, and two of those were worse in that tree: two new files of
  `src/` had no line in `tools/test-areas.json`, and one new line asked the device in a loop, two places more than
  `test/by-case.test.js` allows (Sun 20 Dec 2026). Both tests fail on main for main's own reasons, so the names
  agreed. Set what each failing test says beside what it says on clean main, with the paths, the line numbers and
  the times taken out, before "the same failures" is written anywhere.
- **Two runs each do not tell a check that goes by the clock.** At the same landing two browser checks failed in
  both runs of that tree and passed in both of clean main's: the Safari pinch under the half plane ("3333 UHP: twist
  and pinch both release with inertia") and the top line's "sharp" on the rosette ∗5•. Neither was the change's.
  The pinch sends its events from the page's own frames, and on a busy machine a late frame before the release
  reads as a hand that paused: with three browsers at work beside it the check failed 9 times of 12 on clean
  main's build and 10 of 12 on the tree's, and alone it gave 1.70 on both. The rosette read "sharp" in about 0.7 of
  its looks on both builds, where the check asks 16 of 24. Before a change is taken apart for such a check, run it
  alone on a quiet machine, then run the check's own steps against both builds several times under the same load,
  and set the shares side by side (Sun 20 Dec 2026: a quarter of an hour, where taking the change apart would
  have found nothing).
- **The next such check was the change's.** Three days later a section failed in 2 of 4 runs of a tree and in 0 of 4 of
  clean main's, among some thirty checks that had differed by chance. It was a race: the page wrote its address between
  a visitor's Enter and the browser's `hashchange`, and the words they had typed were gone. A probe of that one step lost
  9 typed addresses of 28, and 0 of 32 once it was mended (Wed 23 Dec 2026). Run a check in doubt until the two shares
  decide, ten times a side or more, before you call it chance.
- **Read back the address the page took before you read its picture.** A look at the reversed Jets under three
  charts handed `#k=…` to a helper that puts the `#` on itself. The page read none of it and opened its opening
  surface, which was the one asked for, with no assignment: "no film under Klein's chart, the band and the half
  plane" was the helper's doing (Sun 20 Dec 2026). `location.hash` and `orbiflow.state.sig` say at once what the
  page took.
- **"At the laptop's size" is the size in `tools/lib/devices.mjs`.** The solve's time, the film's memory and a
  step's cost were first read in a window of 1000 by 800, and written down as the laptop's. The fluid's grids go by
  the picture's size: under the half plane the piece's ink is 512 cells in that window and 1,024 at the laptop's
  1705 by 1082, and the film with it, 512 px or 832. A number or a still that speaks of one of his screens is taken
  at that screen's size.
- **Say in the first line what was not tried.** Principle 11 has why.
- A check of a colour names the ground it means: `orbiflow.shot()` lays the pane on white in both themes, and a check that looked for the theme's ground passed on a page that was all ground. It was seen because the check was run on main first.
- **A still opened at its address is not the end of a play.** Since Sun 20 Dec 2026 a play of Unfold in the band ended on a torn picture, and every check opened the pattern by its address, where it was whole. Compare "opened at 1" with "played to 1" in every chart, and ask a map for the same place twice.
- **When a reason to draw a frame sharp is taken away, try every jump again** (a key, the round key, an address, the page's bars), at rest, in a coast and in a play. Each new picture of the Jets had broken the shutter's chain, and that had hidden three jumps that would otherwise have been smeared (Unfold's sheet, Wed 23 Dec 2026).
- **Time the first press of a visit, on a page where nothing was asked before.** It was the worst one on the way home, 56 to 75 ms, and repeated presses hide it. And when a cost leaves one act, compare whole visits: it may have moved to another act (Wed 23 Dec 2026).
- **A check that takes any ink passes with the thing gone.** From 17 to 23 Dec 2026 the generators' marks over a ball that turned
  under the Clocks lay on a canvas that the Clocks' own covered, until he said that they disappear. Three things had
  said that all was well. The browser section on those marks asked for ink in the picture, and the scrolls have ink. The
  marks' painter told the meter "drawn, exposed", which they were. And the sweep of 108 views that had looked at that very
  canvas was a tool in no gate: the commit that hid the marks does not name it among its checks, and three days later it
  was deleted as dead code. Ask for the light that the thing adds, the same motion with it and without
  (`tools/check/helpers/marks-light.mjs`), and give a sweep its place among the sections.
- **A name that is used and never declared passes a syntax check, the build and most tests.** The boot catches what an
  address throws and opens the page's own surface, so for some hours of Thu 24 Dec 2026 every address of another surface
  with `unf=` in it opened `∗642` without a word. `tools/undeclared.cjs` finds such names, and `test/undeclared.test.js`
  asks it. The marks of a merge that was not ended are no fault of syntax either where they stand in a comment.
- **Run the whole page in Node when its parts pass and the page does not.** The built page (`--no-minify`) on a stand-in
  for the document and the card, as `tools/lib/page-tape.mjs` has one, opens an address in a second or two. So hundreds of
  random walks through presses, prints and addresses fit into a quarter of an hour, where a browser takes half a minute for
  one. It found work that never ended under an open Unfold, a leap at a second press of the key, and a link whose Pattern
  came up out of the hand's reach. The readers of the code had seen none of the three.
- **Look at the first picture beside the closed one.** Thirty films of surfaces that open had said that nothing changes
  at the press. The colours of 23 did, and it showed only with the still of before the press in the same row.
- **A guard is asked what one sees.** One that was to keep a tile from opening where its copies lie on one another
  counted pairs of copies too near, and refused `oo` for two pairs that stood within the last pixel of the disc's rim.
  It asks a hundred places of the picture on how many copies each lies. And the test before it had asked only whether
  the numbers fit into a card: a tile with 294 of 400 places on no copy had passed.
- **When a thing is replaced, list what the old one did, and look for each in the new one.** The shape that is cut took
  the place of the bare figure on Thu 24 Dec 2026, and all that had been built for it passed. What it had lost was found
  last, by the old browser checks and by a reader with the live page beside it: a tap on the very point of a cone, the
  line of a handle's Twist, the colours of the tips under Plain, the names of six funnels, and two meters of the
  telemetry that had gone silent. A silent meter reads as a page without faults.
- **A check that finds nothing to measure must fail.** Thirty sections still asked for the balls and the tubes that were
  gone. Some of them passed: the most that a point had turned was minus infinity, which is under any limit, and one had
  looked for months at a figure that never changed, on a stage that was not in sight.
- **A colour on its way is no colour to be read.** The pane's ground was given half a second to go over from one colour to
  another, for one print, by a rule for the whole page. The Clocks, the Scrolls and Draw ask once what ground is behind
  them, and by day they asked in that half second: they had a dark ground for good (`src/print-canvas.js`). Only the light
  theme shows it.
- **A solver can look right in every picture and be held up by the motion around it.** On Thu 24 Dec 2026 the far pressure of Mini's
  Jets was live for nine hours while it grew by 6 % a step in sharp corners, and only the wind of the jets hid it. Run such a
  part alone, on noise in a fluid at rest, with its drag, over every link of the catalog, and ask whether anything grows.
  That took ten minutes for 559 links, and it threw out two versions that looked fine.
- **A number that counts in texels has a direction where a texel is longer than wide.** Mini's fluid was up to seven times
  thicker along a long page than across it, and no reader of the first round saw it. Ask of each blur, spread and
  threshold what it is on the surface.
- **Some cards cut a half float off where others round it.** Software drawing does, and so does the card of an M4 under OpenGL. A flow that
  is only handed on lost up to 5 % of its strength in 240 passes, so of two versions the one with more passes looked
  calmer and nearer to a reference that had more passes still. Compare fluids in full floats.
- **A test's stand-in that says a thing by itself cannot see that the page no longer says it.** The helper for a hand on the open
  tile told the stage itself that the tile has its first copies, which is for the print to tell. With the print's line taken
  out the tile stood still under a finger, and all 59 tests passed; of ten faults planted in lines that the helper has copies
  of none was seen (Fri 25 Dec 2026). Plant faults in the lines beside the ones that you test, and run the built page too: the
  page twin has no copies.
- **A bound of our own on a hand is felt as a hand that is stuck** (his note of Sun 27 Dec 2026, 20:31). Ask first what is lost without it. On the plane a picture that is slid away is gone; a ball comes round again, and needs none. And
  hold the two panes against each other under one hand before a gesture ships: the globe of the Pattern beside the open ball, twenty orientations each, showed in a minute what the wall's own tests had taken for right.
- **A card that asks nothing hides what a browser refuses.** On Mon 28 Dec 2026 half of the reversed Jets' ink was
  black in every browser on a print that stood, and right in the engine's lab, on its stills of all 368 reversals and
  in 8,304 unit tests. The sampler of a table that hyperbolic pieces alone read had been left on the unit of the very
  picture that was written. WebGL makes no such draw, throws nothing, and tells the console alone ("Feedback loop
  formed between Framebuffer and active Texture"). Both cards ask now (`readTheirTarget` in `test/_fluid-card.js`,
  `test/fluid-reads-no-target.test.js`). So before a sweep of stills: the built page in a browser, a view of each
  kind, running and stopped, each layer by itself, and a warning in the console counts as a failure.
- **A machine can draw wrongly.** Of 92 rented machines that drew in software two tore every picture that they made,
  the live page's as well as the change's, and a small graphics card shared by several jobs gave empty ones (the same
  day). Lay the reference beside every still, and draw an outlier again on another machine before you believe it.
- **A test of one pass is no test of the shutter** (Mon 28 Dec 2026). The first pass laid the disc's edge as it should, the second cut it off again, and every test was green. Read the picture that comes out at the end.
- **WebGL 2 promises a shader sixteen textures, and his Pixel 10 has thirteen** (Tue 29 Dec 2026). Orbiflow Mini read
  sixteen where time turns round. Its stand-in card allowed sixteen, every Mac drew them, and the phone refused the
  opening view for five days: the page said so to him alone, and its report was that of a good visit. Give a stand-in
  card the smallest number that one of his devices has told, not the one that the standard promises, and have a page
  that falls back say so in its report. To see a view as such a phone does, answer `LINK_STATUS` with false for a
  program that reads more, in an init script.
- **A stand-in card counts by the length of a program's text, and a real one does not** (Mon 28 Dec 2026). The time offsets made the fluid's texts an eighth longer, and on the tape the first picture came 0.3 s later. An M4 that never saw them builds the 27 programs that differ in 2.6 and 1.3 s, where it was 3.0 and 1.4. Give the texts to a real card before a mend is built for the tape.
- **A new program is tried in a browser, and in the first seconds of a visit** (Thu 31 Dec 2026, Hub #669). The page makes a program's first draw ahead, with all its uniforms nought. In a new one a loop began at the whole part of something over nothing, and the card hung in Chrome; a bare context makes no such draw, and all was well there. So no loop may take
  its start from a division by a uniform. And two new programs that were begun as soon as a film was there held its first pictures: on the tests' phone 50 were lost for 8. `test/first-second.test.js` tells that, and names no source file, so a search for the tests that name what was changed does not find it: run it whenever a picture is drawn with one program more.
- **A clean merge can make a program that no card builds, and nothing says so** (Mon 28 Dec 2026). One lane gave a shared part of the strands' shaders a call of `proj`, another had taken that part into a program without it. Git saw no clash, no error was logged,
  and every print of the joined page was painted on the 2D canvas. `test/painter-texts.test.js` reads all the texts now. After a join look at `orbiflow.disc.renderPath()` before you look at a picture.
- **Rehearse a join with git's memory off**: `git -c rerere.enabled=false merge`. The worktrees share one `.git`, so what a rehearsal settles in haste is laid into everybody's next merge without a word.
- **Two lanes that are right alone can be wrong together, where one takes for its own a state that the other lends for a moment** (Thu 31 Dec 2026). The picture that a shape on the Surface wears is painted from a place of its own, and the page's view is another one meanwhile. What keeps a flat strip level read that view, took each such picture for a strip that lies aslant,
  and the Surface of `22∞` painted them without end. Whoever reads `page.view` outside of the pattern's own turn asks whose view it is (`isAway`, `src/torus-print.js`).
- **A finger of a test comes down on the thing under it, and not on the window** (Thu 31 Dec 2026, Hub #680). One lane's test sent the two fingers of an iPad's pinch to the window, and passed. Another lane had made the page ask what each finger came down on, for one that slides the picture goes on with it while the other rests on a key. Joined, the
  iPad's cases heard nothing, and that fault was the test's own. Sent to the thing itself the same fingers found a real one: over a key of Unfold the sheet took all that the browser told the key, and the tile leapt (`ON_GLASS`, `test/keys-after-a-press.test.js`).
- **What rests has to be told so by whoever empties it too** (Thu 31 Dec 2026, Hub #686). Where nobody sees the Jets' own ink it is not carried any more, and what reads it again has it made anew first. A zoom's window that another surface had emptied went on resting, and no test of the ways out saw it, for none of them began with clean ground.
- **A mixture by nothing is no copy** (Thu 31 Dec 2026, Hub #686): a card works out `mix(a, b, 1.0)` with a rounding of its own, so a comparison to the bit begins by taking that rounding out of the old tree too.
- **What is dealt out by a number in a list is a coin toss for the eye.** The strands of the Weave had their colors by the numbers of their lines, and three surfaces were looked at on the way through Unfold. On `∗2222`, which had been right before, the
  two diagonals had traded theirs for nothing, and 99 % of the ink of `532` took another color in the fold where 39 % do now. Ask of every surface how much changes, and beside it how little could (`test/weave-strands.test.js`; Tue 29 Dec 2026).

- **Of two that are equally near the last digit takes one, and Node takes another than Chrome** (Tue 29 Dec 2026). On the solids the Quotient's light triangle was the nearer of two mirror images that are equally near. A test in Node had the page and Orbiflow Mini alike on `∗532`,
  and on the two pages in Chrome light and deep had changed places. Choose by a sense or a side, never by a tie, and ask as another browser does: `elsewhere` (`test/_other-browser.js`) gives every sine another last digit. A comparison with the built page comes before a list of exceptions.
- **Two ways to draw one picture can be held to each other in plain Node (Tue 29 Dec 2026).** `test/_soft-card.js` takes the buffers and the programs' own texts and draws a picture of a hundred pixels in a second or less. It had the class of the flat Quotient within 2 of 255 while no browser was to be had, and Chrome and WebKit said the same afterwards.* *Hold the two to each other at both ends of every slider and from the least zoom: "stones never touch" had been read off the shapes that the pages open with, and was wrong at a Length of .8 and of 5.
- **The page moves a second time.** A twentieth to a fifth of a second after the scissors are put on and the figure stands, it moves once more for as long, and while anything moves the names are in its picture and not beside it. A check that looked once, six frames after the first rest, found them or not by how fast the machine was, and laid that to a
  commit that had nothing to do with it (Wed 30 Dec 2026). Ask for a thing until it is there, with an end to the asking, and before you bisect trace the state frame by frame on both builds.
- **The budgets' own sample is worth a run after a mend too.** A second reader's mend of a rim had the ball of the inverted plane looked at in 6,300 places a picture, at twice `main`'s calls. No test told it and no picture showed it (the same day).
- **What a check's browser sends is not what a hand sends** (Wed 30 Dec 2026). The harness makes a trackpad's slide of every wheel that a check drives (`tools/check.mjs`), so a pinch that is sent there is none: `window.__fnWheelAsIs = true` lets the wheel come as it is. And in Chrome a finger's tap leaves a key lit for a sixth of a second: Space that comes up within
  that time presses the lit key once more, though the page has taken it as it went down. That was a fault of the page as well, found by the section itself (`tools/check/ui/after-a-click-the-keyboard-goes-on.mjs`): so press Space right after the tap as well as when the key has gone out.
- **A test that works a chart out by hand can make the mistake of the code that it holds** (Wed 30 Dec 2026). The window of finer ink over a ball's picture lay beside its place for an hour, with a line across `532`, and its test passed: both took the globe to be seen from far off, where that
  picture is a stereographic one. The eye found it. The test runs the window's own shader now (`test/coat-place.test.js`).
- **The two sides of a seam can have one color and not one sharpness** (the same day). When all the counts were through, `f×` had a line where fine ink met coarse. The steepest edge within 14 px on either side told it: at 38 % of the places one side had under three fifths of the other's, and at none before. And `22∞` had a line
  across a stream, alone of nineteen flat shapes with a seam. Where three dozen shapes have such a window, look at all of them.
- **A pass that leaves out what one reader does not see has other readers** (the same day). The ink was carried over the piece alone, for no closed shape reads the cells beside it. The Pattern does: its small copies are the mean of many cells, and those of `237` were darker along their sides by up to 88 of 255. Before a pass is cut
  short, ask who else reads what it writes.
- **A late card is a case of its own** (the same day). One change was right on the highest level of the quality alone. On the lower ones two shapes lost their window of finer ink, `3333` had edges a third to a half wider, and the top line counted pixels that the engine no longer drew. No test had a level but the first: a rule that goes
  by the level is asked on all four (`test/plan-surface.test.js`).
- **Count the pictures, over all surfaces, before a release that touches a clock, the loop, or what a shape wears** (Thu 31 Dec 2026, Hub #628). A print that ran at half its pace, and one that stood and was painted without end, were told by none of 5,245 browser checks and none of some 8,000 unit tests. Counting what every view asks for found them
  (`node tools/perf/budget.mjs --all`: `pictures given`, and what is asked at rest), and the whole page played in Node on a screen of 120 Hz showed them in seconds (`test/shape-keeps-pace.test.js`). A budget that says 12 pictures in 24 frames is a fault in the budget's own words: that morning's count of all views had set it for the closed `23∞`
  in the Swirls on a phone, where 24 had stood since the budgets were made, and nobody read it so. And ask the other way round too: the mend for the first had a drawing that stands painted sixty times a second, and only a second reader saw it.

**"Main fails it too" is no answer until the numbers stand side by side.** (Wed 30 Dec 2026.) A change of the sliders went live with a check of the specks failing. It failed on `main` as well, on the same machine and in the same words, and so it was booked as main's. The numbers in its brackets
were not read. Main's said "0 measures": the page of a slow machine had gone down to its lowest quality in the middle of the section, where there are no specks, so nothing was counted. The new page's said .13 of a unit where .005 may be. It was the check's ruler that was of before, and the page was right; but that
was luck, and another session had to ask. So:

- Of each failure that main has too, set what it says here beside what it says there. The same numbers are the same failure. Nothing counted, a section that threw before it came to its checks, or a time that ran out is no failure of main's: it is a check that did not judge, on either side. Have it judge (another machine, a level of quality that is
  held: `window.orbiflow.perf.tier(0)`), or say that it was not tried.
- A check that can end without having counted anything says so, and fails by that word.
- Where a law of the page changes, look for the checks that hold it to the law of before: `grep` their words, not the names of the functions. This one names no function that was changed.
- **A check is first asked what it can no longer see.** On Thu 31 Dec 2026 a check that failed on one chip for a question of no cost was told to let every question pass that came before the first draw of a picture. The fault that it was written for comes there too, and it passed. The fault that is put back to prove a check has to be the one that happens, at the place where it happens. Two days later two more of the kind were found: a list of what to look at that was taken from the page's own rule hides what the rule leaves out (so the rule is held by a unit test), and a check that waits for a thing passes over what happens until then (so it tells that).
- **"The programs are made" is not "the picture is painted by them".** `waitShaders` is done a moment before the canvas painter's picture has given way. What is to be compared with a later picture waits for the painter (`tools/check/helpers/painter-came.mjs`).
- **A check that runs the fluid by itself (`jetsAlone`, `tools/check/helpers/jets-alone.mjs`) takes it from the folder that `tools/check.mjs` is run in, and not from `--serve-dir`.** So it is set beside clean `main` only in a folder of `main`. Two runs of it from one branch, with two built pages, were put down as 'fails on both' (Hub #687, Fri 1 Jan 2027), and were twice the same fluid.
- **A mean taken from the last mipmap is the mean only where both sides are powers of two** (the Waves' Pool, Sat 2 Jan 2027). Of a side that is odd a card leaves out the last texel at each level, and the last copy of 122 by 122 came from a small part beside the middle: a sixth of the true mean under one law, and right under another. Nothing in a test of the shader's text sees it, for a stand-in card has no levels. Lay the grid into the corner of a picture of 128 by 128, nothing beside it, and divide by how much of it was there.
- **A look that suits the middle of the catalog is no look for the catalog** (the same). The water stood about as high on every surface, and how far its light was spread went from .02 to .1: what three nets make together is not what one makes. Ask the picture's own quantity, over all surfaces, laws and moments, before a strength is chosen by eye; and let the card measure it where it changes by the surface.
- **A look can be tried without a card** (the same). The water of a surface steps in plain Node in one to thirteen seconds and is kept; four hundred pictures of it by a look that is a function of twenty lines take twelve. Thirty looks were seen in an hour while the browsers' door was shut, and the shader that was written from the last one gave the same picture at once.
- **The tone that stands for many copies is not the tone of a calm place** (the same). Both were still water's, because that is the mean of the picture: but what lies beside the tip of a cusp is open water, which is as far under the mean as the light is spread, and the tip was a coin. Ask of each even tone what it lies next to.
- **What one look of a shader shares with the others is theirs too** (the same). The place of one more read was told from `p`, by which every look reads its field, and the card then rounded `p` otherwise: 39 of 128 pictures of four other equations had a pixel that differed by one step of 255, however the rest was written. Told from `z`, none has. Draw the other looks beside the old painter in one page after any change of the shared text, and an identical copy beside it, which shows that the comparison has no noise of its own.

## 3. Measuring motion

`AGENTS.md` has the invariants and the commands. These are the ways a measurement went wrong.

- **With the page's clock turned by hand (`steppedInit`), take two stills and keep the second.** The browser shows a canvas
  when it is asked for a picture, and the first one after frames that nobody looked at is an older one. Two stills in a row
  then differ, and the page seems to leap (Fri 25 Dec 2026).
- **When a picture leaps, draw over it where the page's own numbers have its corners.** Four probes that compared whole
  pictures and logged what the stage was told said no more than that a fifth of the pane had changed. With the corners
  marked it was seen at once that the edges stood and the print had leapt, so that the painter was wrong and not the hand.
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
- **A meter that reads the picture makes the skips it counts.** Until Sun 13 Dec 2026 the page read 32 px of the
  Ripples, the Surface and the Clocks five times a second, and stood still for 8 to 36 ms each time (WebKit, the
  iPad's size). What costs the page nothing is not the same in each engine: the table at the top of
  `src/canvas-probe.js`. Chromium hands the picture to a worker; in WebKit the handing over itself waits, and the
  card makes the copy. `getError` waits for the card in both. And a look that comes later is told in its turn:
  the first version let it go when a newer one was there, and so lost the one picture in which the Clocks change
  painters, under a hand that turns back.
- **A small copy of a picture is not its mean.** `drawImage` of 2752 px on 32 picks single pixels, in Chromium
  and on any 2D canvas that the card keeps, whatever `imageSmoothingQuality` says: the edges of the Ripples read
  0.056, where the mean of every pixel has 0.031. The card's mips are the mean, and so is a copy drawn four times
  as fine and averaged by the page.
- **On a Mac with two screens the skips that no page can see come in spells.** At 60 Hz each, the M5's panel and
  the Dell refresh 3.4 thousandths of a hertz apart, so one slides past the other in 296 s. While the Dell's
  refresh falls 0 to 4 ms after the panel's a window on the panel loses 0.02 pictures a second, and 0.1 to 0.7 in
  the rest of the cycle (22 Dec 2026, ten minutes, nothing else running). He watched Chrome in a bad stretch and
  Safari a minute later in the good one, and it looked like a fault of Chrome's. Compare two browsers, or two
  builds, over a whole cycle or at the same place in it. `tools/frame-truth` counts these skips with no recording
  and tells the page (`sync=screen`). It came over from the old repository that day. The recorder, which reads a
  page off the screen, and `sync-vs-screen.mjs` are still there.
- **A window of our own does not stand for the browser's.** The squares of `tools/frame-truth` lost one picture in two
  seconds while a page's canvas beside them lost five in one (28 Dec 2026, the M5's panel, 43 of 539), and for six days
  the line at the top went without its star on their word. No number of the page tells a lost picture from a shown one:
  the script had ended after 1 to 2 ms in both, and the card was through after 6 to 8 ms with most of the lost ones too.
  Look at the picture itself (`--picture`). To check a meter against the screen, stamp the frame's number into the
  canvas that is in question: a strip in a canvas of its own came through whole while the picture under it did not.
- **A test window on his laptop takes the focus from his game**, also one that a script opens. `open -g`, no startup
  window and a target made in the background keep it (28 Dec 2026). But a game that fills the screen has a Space of its
  own, where nothing else is drawn or can be recorded: such a check waits until he is done.
- **A stall on a beat is another clock's.** Fold the times of one browser's lost pictures by half a second, a second
  and five before you look for their cause in the page. On the M5's Chrome 14,338 of 34,297 stood within 50 ms of
  one beat of 500 ms, and for two weeks each had been read as a fault of the print it fell on. It was an extension
  that reads the whole document at every new address (23 Dec 2026, `src/page-url.js`). The same browser inside
  Spacesheep's frame has no beat, which is a quick control. And the page pays for whatever follows it: an address
  or a title written in the middle of a motion is not free, however little it costs the page's own script.
- **A test browser on the machine he looks at makes its screens skip.** While headless browsers of reviewing agents
  ran on the M5, out of sight and at a low priority, both its screens lost about two pictures a second. A sweep of
  the same session ran there from 12:15 to 12:21 on 22 Dec, across the visit in which he counted skips. Keep such
  runs off the machine he is using, or one at a time, tell him, and look up what ran there before reading a
  complaint about motion.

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
  So a rule in milliseconds between two frames reads a late frame and the one on time after it as "too close", and no
  headless browser shows it. Drive such a rule with each engine's beats: `tools/pacer-beats.mjs`.
- **A harness that leaves out the beginning passes a rule that fails at every beginning.** The first table of the pacer left
  out six pictures of each run and had no rests. 34 of 40 motions lost their second picture, and every row read 0.
- **A count that is right in the sum can still leap.** Where each drawing is longer than a refresh, one step in nine under a
  hand was half as long again, and no picture was lost. Read the steps, not only the sum.
- **What the record puts down to the graphics card is a guess.** An episode books a late picture there whenever the page's own
  script took under 4 ms, which is also what a picture refused by the pacer looks like. His scroll of 12 Dec, 08:30, was read
  as the card's for a day.
- **A rule for when to draw, written twice, draws in two sets of frames.** Unfold, Zip it up and the Clocks each had their own,
  and at 120 Hz Unfold's sheet and the figure under it changed by turns. `pictureDue(t)` is the one to ask.
- **What is free in Chrome may wait for the card in Safari.** The globe's first pass told the card to forget the frame before
  it drew (`invalidateFramebuffer`): nothing in Chrome, 36 ms a frame in the laptop's Safari, 26 pictures a second for 60.
  Found by taking commits out, one half at a time, in the Safari itself.
- **Late pictures at an even spacing are a steady load.** One refresh of 120 Hz lost in every seven pictures is a picture of
  17.9 ms, one after another: there is no spike to look for, there is 1.2 ms a picture to save.
- **Chrome's `gl.finish()` is only a flush.** A graphics time not ended by reading a pixel back measures nothing. On a shared
  machine take each frame of a stepped hand's round at its best over ten rounds (`tools/perf/frame-passes.mjs`).
- **A yardstick must go the way the picture went.** The tool made its tent of two steps by smearing an even
  frame along one straight flow. On the globe at ×16 the picture's way bends about 18° inside two steps, so
  the straight tent read 2.5 jnd of ghost in the middle of the picture where a tent along the real path reads
  4.2 to 4.6; the page, which was that tent to half a percent, read 5.2 and looked twice as bad as its mark
  (Sat 12 Dec 2026). The globe's shutter was searched for a fault it did not have. Before a shutter
  is blamed for standing above its yardstick, fit the frame (`--fingerprint`): if the fit says the exposure
  is right, the yardstick is wrong.
- **A count of what stands still counts a line that slides along itself.** The reading of ghosts
  (`ghostSeen`) takes the waves along one flow for a window, and a mirror line that turns about its own pole
  shows the same picture at every pace: a floor of 3 to 4.5 jnd in the middle of the globe at ×16 under any
  exposure, and near the rim nothing is told apart. A number that does not move when the exposure changes is
  the measure's.
- **The mark to reach depends on the complaint.** The first measure scored the distance from the motion, blur
  and all, and a one-frame camera was its mark; he then saw ghosts in exactly those frames. For "I see
  ghosting" the reading is of ghosts alone, where a one-frame camera leaves a tenth of what no shutter
  leaves and a tent a sixth of that. Name what a measure counts against the page before taking its mark.
- **A real-time look on a loaded machine shows the rest rule, not the shutter.** With the mini at a load over
  100, one frame in twelve of the Clocks came more than 60 ms late and was exposed as after a rest. Read the
  shutter's own word for each frame (its moments and its length) and not the average of four seconds.
- **A count that looks like a false alarm is read before it is discounted.** The new count put the Jets and the
  Fluid at ×16 at 0.54 on every frame where the old one had said 0.08, and an estimate from the page's
  sharpness reading had both at a third of the Voronoi's edges: a false alarm, to be turned down. Their frames
  were read first (Sun 13 Dec 2026): the Fluid leaves 4.7 jnd with its even step, which was the false alarm,
  and the Jets 10.4, which is the Voronoi's fault in another print and stays counted.
- **The page's own photograph is not what the screen showed.** `orbiflow.shot()` draws the picture again
  without its exposure, to read it, in either engine. In Chromium the next frame covers that at once; in this
  Mac's WebKit a still taken after it showed the globe sharp at ×16 while the shutter's own word said two steps
  of exposure, and for twenty minutes that looked like WebKit drawing no exposure at all (Sun 13 Dec 2026). Take
  the still of a moving picture first, with nothing asked of the page before it; and to see an exposure, look
  at the engine's still and never at `shot()`.
- **The quality the machine fell to is part of what was measured.** That WebKit view ran 25 frames a second on
  the loaded mini, the governor took it down a tier, and every number read there was the lower tier's (the top
  line says "MQ"). It was the useful tier to read: his iPad ended half its Voronoi episodes on it that
  afternoon. `tier=0` or `tier=1` in the address holds a tier; say which one a reading is of.
- **A better picture at one quality is a step between two.** The pane got its soft end at the full quality
  alone, and the lower one went into the queue as "not built". The sixteen sections the change's own words
  had chosen passed. The whole run then failed his note of Fri 11 Dec, 17:57 (*"When the quality setting
  drops, and the meter flags ghosting, well, this should be fixed"*) on seven prints: in the frame in which
  the quality steps down in a fast drag the picture was 10 to 24 % sharper (Sun 13 Dec 2026). What a frame
  looks like is changed at every quality or it is a new fault at the step between them: the qualities
  (`tier=0`, `tier=1`, `tier=2`) are one of the lists of principle 0, and
  `--filter 'When the quality setting drops'` runs with any change to a shutter. And the whole run is not a
  formality after the sections: it found what the change's own words had not named.
- **A view that was set is not travel.** The ghost meter measures a sphere's travel between the view at the last
  frame it looked at and the view now. An address opened in the tab, another surface or a chart's first view sets
  the view with no hand on it and no frame in motion after; the whole jump was then charged to the first frame of
  the next Play: one ghost frame of 261 px on `532` in the stereographic chart, where a second of Play travels
  3.8 px a frame (Sun 13 Dec 2026, found by `tools/draw-sweep.mjs`, whose "reload" was an address opened in the same
  tab). A meter that keeps a state between frames must be told when that state was set and not moved
  (`camAcc.atRest`, `test/meter-rest.test.js`: every chart the meter measures between two states).
- **Two ways of drawing are compared on one fluid.** A check that asked which of two shutters stood nearer the mean
  of the sharp pictures called the bench once for each, and each call grew a fluid of its own. The older shutter
  against itself then differed by up to 0.24 % of white between two runs, more than the difference being judged, and
  the check failed in one run and passed in the next (Mon 14 Dec 2026; the ratchet's second try hid it as "flaky").
  `movingAgainstSharp` of `tools/lib/jets-bench.js` takes `beside`, a second set of flags, and draws each frame both
  ways on the same fluid against the same sharp pictures: the difference left was the shutters' own, 0.12 % at the
  most. A first guess had blamed the new shutter's eight-bit target; sixteen bits changed nothing. Measure the
  measure against itself before reading a difference off it.
- **A sum of differences does not see a blur.** The total variation of a picture, its pixel-to-pixel differences
  added up, is the same for an edge spread over n pixels as for the sharp edge. On Mon 14 Dec 2026 a check of the new
  shutter on Riemann's sphere read 100 % of the sharp frame's with the shutter plainly on. Squared, the differences
  fall by 1/n. And read them along the motion and across it apart: an edge that lies along the motion stays as sharp
  as it was (his view of `442`: 57 % along the motion, up the screen, and 84 % across).
- **On Riemann's sphere a slide turns the sphere, not the plane.** Play's slide and the hand there change the
  sphere's view (`stepRiemannView`), and the plane stands. A frame's motion made from the plane's step alone had
  none, so no shutter ran, while the ghost meter, which measures between two views, counted every ghost (Mon 14 Dec
  2026, n-1214-204840). A chart that moves by a view of its own carries that view's change into the frame's motion
  (`buildFrameMotion`, `motion.omega`).
- **Far in on that ball its own middle and its edge are not in the picture.** Since Thu 24 Dec 2026 a zoom about a
  pointer takes them up to half a million px away. Ten things still went by them, and all ten were right at a zoom of 1:
  the shutters of the Jets, the Clocks and Ripples, the meters, the Jets' window of finer ink, a lit generator's marks,
  Draw's first drawing, the keys' zoom, a turn with Shift, and the canvas's lines in 72 straight pieces round the ball.
  Whoever asks a flat chart for `cx`, `Rpx` or `originScale` tries it at 1,000 times about a pointer beside infinity
  (`test/zoom-end.test.js`, `test/far-in.test.js`).
- **Two passes need their moments past the screen's edge.** The second pass fills between the first's moments only
  where it has all of its own. Near the edge the picture moves toward, a pixel's trail lies past the edge, and a
  shutter that left those moments out, in both passes, drew an outline there in copies a first pass's pitch apart, a
  comb (the shutter on Riemann's sphere as first written, his view of `442` at zoom 5 and ×16, Tue 15 Dec 2026). The
  page's meter graded those frames "mild", like the mended ones. The frames themselves showed it: look at a moving
  frame at the screen's own pixels, near each edge, before a shutter ships. Such a moment is taken at the edge, as the
  plane's pass takes it.
- **A period is read on the page's own clock, from small stills.** Sun 20 Dec 2026, to see whether the Jets under a
  time reversal had slowed (n-1220-184108): stills of the whole page at the M5's size and pixel ratio, 3,160 by 1,926
  pixels and about 650 ms each in headless Chrome on the mini, made the picture change four times slower than at a
  pixel ratio of 1, on the old build as on the new, with no period inside 16 s. Stills of the middle of the page (half
  its width and height) at CSS scale, with `orbiflow.jetsTurn().clock` read beside each, gave the clock at 1.000 of
  the wall and the 6 s period on both builds. The first run had not read the clock. Read it beside every still and
  take the lags on it. On his devices the same reading is each episode's `jetMotion`: `clockMs` against `wallMs`.
- A pool that gives an entry back while the frame that asked for it is not drawn yet fills it anew before the draw: things go missing and nothing throws. Count what a frame makes on the card: a moving frame should make nothing. (The Quotient at Klein's shape lost 1400 of its 8207 lines so, until Tue 22 Dec 2026.)
- In WebKit frames on time say nothing of the card. A fence asked in every frame does.
- **A question to the card waits for everything that was begun before it.** Wed 23 Dec 2026: the first press of Unfold asked after each of eight programs whether it had linked, and stood for 60 to 136 ms. `LINK_STATUS`, a uniform block's index, an extension that is not on yet and `canvas.width =` are all questions. Ask them first, begin every program together, and then ask only `COMPLETION_STATUS_KHR`. In WebKit all the page's contexts share one queue, and `fenceSync`, `getError`, `getParameter(VIEWPORT)` and `getBufferSubData` wait for it too. A canvas read from another context costs its whole drawing time there, 12 to 20 ms for the Jets at the iPad's size. Have the pixels copied into a buffer and fetch them with the next picture.
- **A count of late runs does not say how late a card is.** Late pictures side by side are one run. A card that lost three of four pictures had a share of 16 to 20 %, and a rule that waited for more never came true (`src/plan-late.js`, `tierCeiling` in `src/plan-governor.js`). Count the pictures that were lost, less those that the screen's own rate takes away: on 90 and 100 Hz a picture that is drawn sixty times a second has to wait now and then. (Since 24 Dec 2026 the page's own account leaves those out: `screenHz` in `src/clock-rate.js`.)
- **A loss that ends may have ended with the hand.** On his iPad the losses ended as the page went to a lower level, and I took the level for the cure. The drag had ended at the same moment (Wed 23 Dec 2026). Compare the same hand on both sides of a change, or time both ways by turns.
- **On a phone, split the late pictures before looking for a cause**: the page called late by the browser, handed over in time and shown late, or a beat of the clock that never came; and whether a finger was on the glass. On his Pixel the three have different causes, and in the Spacesheep frame only the first is much more frequent, eight times (Wed 23 Dec 2026).
- **A thing made anew with every picture costs a tile and a new list of layers, even at 8 px by 8.** Element Timing also tells of a text that is turned away from the screen, and then there is no tile. But a mark that is never drawn changes nothing on the screen: for a frame in which nothing else changes, Chrome gives as its `presentationTime` the moment it found that out, which is earlier than any showing. Two marks made in one frame get one time, so a twin beside the new mark proves nothing about it. Run it alone, and count `EarlyOut_NoDamage` in the trace.
- **The time from the page's frame to the screen moves by whole refreshes and stands where it settled as the page opened** (25, 40 or 56 ms on the mini). One opening of each of two builds tells nothing about a delay. Settle one page again and again, with the two versions dealt by chance, and compare a hundred settlings of each.
- **A page's own count can say none while the screen misses many.** The iPad app of Mini counted 0 skips in a pinch in which the screen got no new picture 142 times in eight seconds, and I believed the count (Wed 23 Dec 2026). WebKit has no timer for the graphics chip. `node mini-ipad/screen.mjs` records the screen of the iPad with Apple's Instruments. Count by the numbers of the swaps, because a hole in the recording looks like a loss.
- **Record the screen again after every change of a shader.** A `break` out of a loop of four passed all checks in a browser and cost 27 to 54 refreshes in the same eight seconds. Record both versions by turns in the hardest view. How long the chip is busy tells them apart only near the limit, because it slows its clock when it has time to spare.
- **At 120 Hz in WebKit, draw right after the frame and not in it** (`ahead` in `mini/timing.js`). In the frame the same pictures came too late 49 times in 4.6 s, and after it at most twice.
- **Compare where a picture goes after the fingers lift**, and not only how it follows them. The same flick ran on more than twice as far in Mini as in the full app, and two fingers four times as far. He felt it at once, and no check had looked. `node tools/mini-feel.mjs` sends the same fingers through the code of both.
- **A slide on an iPad's trackpad ends without momentum, and no page hears of its end.** WebKit's code for iPads always gives the momentum phase as none, and keeps an event back that goes nowhere. In an app a pan recognizer for scrolls (`allowedScrollTypesMask`) tells of the end. It says `.changed` for every frame, also while the fingers stand, so take the time that they stood from the page's own `wheel` events.
- **What waits for time left over after a picture may wait for ever.** The page's queue of small work ran only in a beat without a picture. On a screen of 120 Hz a print that comes late leaves no such beat, and a figure, a painter's programs and a card's row never came while anything moved. Three lanes met it, each by itself (Thu 24 Dec 2026). Give the work a turn of its own after a bounded wait (`soon` in `src/loop.js`: 50 ms).
- **A picture read back from a canvas that the card draws waits for all the card has in hand.** `toDataURL` on the key's 26 px picture held a letter for 2 to 6 ms, and once for 64 under the Jets. A small picture that is read back belongs in the page's own memory (`willReadFrequently`).
- **A picture that fades over one that moves is seen beside it.** The stage can lay its last picture over the next ones, and that is right for a figure that stands. As the Weave changed its colors in the middle of the fold it was used on a sheet that goes on
  under the thumb: the two outlines stood 30 to 90 px apart for a fifth of a second, and a hand that turned the figure put an end to the fade, so that all colors changed at a stroke. The builder had looked at the places before and after, at rest. Now the two
  pictures are mixed on the sheet itself (`recolour`, `src/gl3.js`). What tells it by the pixels is the same way in a print that does not change: seen twice, the sheet fills more of the picture (Tue 29 Dec 2026).
  And that mend had the next faults: a quick thumb was among the copies within the fifth of a second, a press leaped there at once, another print came, and each found the old picture at places not its own. What takes time has to say what
  it does with all that can happen in that time. Two walks in one page, the new part put off in the second, show such ink with no other page beside.
- **A draw of one pixel on a canvas in sight wipes the picture that stands there.** The browser shows what was drawn since the last picture, and that was the one pixel: at the first rest of a visit the pattern was gone for 40 to 135 ms, in 11 of 12 runs. Warm a program up on a target of its own.
- **Mending one question to the card only moves the wait to the next one.** After the first draws of twenty programs were sent, the page stood for a second in whatever it asked next: `LINK_STATUS`, then a limit, then a uniform block's index. Cut the row of draws, and list every question asked meanwhile. `tools/page-twin.mjs` with a card that keeps count of its work lists them in plain Node.
- **Ask for what a press will need in the first picture at rest, not in a timer after it.** A probe of first uses must also give each load shaders that the card has never met: the system keeps what it built, and a second load says nothing.
- **Sort the frames of a cycle before believing it.** On a quiet card every resting frame of the Jets takes the same time to 0.1 ms, and the uneven ones noted on 22 Dec were another job's. Put the frames in rows by their place in a cycle of 2, 3, 4, 6 and 8, each behind a fixed draw of its own.
- **A level that halves the pixels of a step and doubles what the step lays does not make the heavy frame lighter.** At level 2 a globe's step laid the copies of two pictures: 0.44 of the texels, twice the copies, 0.89 of the work. Count the copies and the texels of the heaviest frame at every level.
- **A failure that main is known to have can hide one of the join.** Run the same sections on the live build on the same machine, and set the two lists side by side by name and by words.
- **A check whose screen goes by its own clock gives the card and the workers their real time**, and counts only what its own hand asked for. Four checks failed for this alone when the machine was busy (Thu 24 Dec 2026).
- **A check of one noisy pair fails by chance.** The film of the backwards Jets was compared with the fluid at one moment. Over eleven periods both builds were the same, and both failed at some of them. Measure the noise on both builds first.
- **Follow the ink, and not the place.** He saw the backward Jets jitter, and no meter did. The check of their film's beat read the light of fixed places over a whole period: nothing. An edge that goes a pixel
  or two off its way and is put right six times a second is at another place each time, and the sum of a period has nothing of it left. Small patches of the picture, followed from step to step, had it at
  once: in one step of ten they went half as far again (`tools/check/helpers/turn-even.mjs`; Sun 27 Dec 2026). Read the ink that is not in doubt at the same steps too. On `2222` all jets flash together,
  and the whole picture leaps by itself.
- **A picture that is filled out of itself keeps its old faults.** The finer ink of a disc read its own last picture wherever that covered a place, however coarse it lay there, and a fast scroll brought the coarse ink of its corners over the middle (Wed 23 Dec 2026, Hub #560). Ask of each point how coarse the old picture is there, and take the layer under it where that is finer (`src/fluid-hyp-grain.js`).
- **A smear made of one sharp picture is taken from the middle of the way**, and that picture has to hold everything the way passes (`src/fluid-hyp-source.js`). From the end of the way, the light of the far half lay a few pixels wide at the rim. Judge a smear by the exact average of many sharp pictures along its own way, in points of a thousand that are plainly off, and not by its look.
- **A still taken as a page comes to rest may be the stand-in's.** Until a painter's programs are made, the 2D canvas draws its picture, with other edges. A check that compares its first still with a later one waits for `orbiflow.waitShaders()` first. Peirce's failed for this when the programs moved out of the first picture, and it looked like a fault of the page (Thu 24 Dec 2026).
- **"Mini does not have this" may mean that Mini lacks the part.** The liquid came from a finer picture of the ink that only the full version draws. Find the cause in the full version before you port anything.
- **A pop is one picture that steps out of its own motion on both sides.** Two looks that stand seven pictures apart measure the motion between them. The old meter had 291 of its 321 pops from that (Thu 24 Dec 2026). Look at pictures that come one after the other, and try a meter in the rhythm in which a phone or an iPad looks as well, not only with every picture looked at.
- **A recording made to try a rule on holds the looks of its hour.** When the look changes, record again before you explain a pop.
- **A pop is told some twenty pictures after it happened. Read its own time (`t`), not the picture in which the count goes up.** The meter waits
  for the pictures after it, and for the card. Three readers took the picture of the telling for the picture of the pop (Sat 26 Dec 2026):
  so a leap of 45 of 255 was put down as not counted, and its pop, 25 pictures on, as one where nothing leaps.
- **Record what the page tells its meter, and tell it again in Node.** With the small pictures of the flow (64 by 64) and every call to the
  tracker written down, its count comes out the same to the last digit, any rule can be tried on 26,000 pictures in a minute, and a step
  can be put in anywhere on purpose. `test/support/meter-card.js` makes what the meter's shaders make.
- **A clock of the page's own has no late pictures. Try a rule of the meter where the machine is late, too.** A form that counted nothing in
  33 sessions on such a clock counted a pop in five of six visits in this Mac's WebKit, where a picture came every 40 ms. Leave pictures
  out of a recording by lot, and play the page in WebKit, before you call a rule quiet (Sat 26 Dec 2026).
- **A script's hand is even, and a real one brakes before it turns.** A form of that rule that was quiet under forty such hands counted ten times
  as many pops as the page before as Playwright's own mouse rubbed the picture to and fro in real time (48 and 5 in eleven rounds each). Rub the
  picture, by turns with the page before, tap it and stroke it with the pencil, and record that too: the count was the rule's and not the machine's.
- **Let a finger stop a quick picture dead and stay down, and hold the page up for a tenth of a second.** None of three readers' hands did either.
  Two old sections of the browser suite did, and the new rule counted a pop at each. A picture that a stopped finger holds stands and is smeared
  over a whole step; and after a hold-up it is not the late picture that has the lost time in it but the next one, a few ms later: the page's own
  step (`dtMs`) says so, and the wall clock does not (Sat 26 Dec 2026).
- **An exposed picture stands behind its camera, by half of the way that its shutter was open for.** Whoever holds two of them against each other
  carries the older one over by the step, less half of the newer one's exposure, and half of the older one's more. For a hand that brakes the step
  alone was 12 px off. The painter says how many steps long it exposed (`flowTaps.coveredSteps`). The place where two pictures were the least
  unlike each other lay within 3 px of that in each of nineteen pairs tried.
- **A moving picture that is painted smaller weighs its averages by the window's pixels** and not by its own, or its light changes with its size. Measure the light with the glow off as well: a glow held down in motion hid half of it.
- **A change to a page's first seconds is timed on the visit after as well**, for every painter. A wait that costs nothing beside a first draw costs a picture's time at each step once the card knows them all.
- **A list of known failures hides the next one, so read each of its entries for its own cause.** The night's release of 28 Dec 2026 put 33 failing checks of `main` on the list, all but two for one reason. They had five, and one was a fault of the page that nobody had seen: every soft edge over bare ground had lost light in Chrome on a Mac since that evening. A sheet of four pictures said it at once: the page, the light it should be, the page sharp, and the first two apart (`tools/check/helpers/light-of-way.mjs`).
- **A filter that changes nothing changes what is brighter than it covers.** The rim of a smear is laid by its light, so on a clear canvas its colour is more than its alpha. A CSS filter divides by the alpha and cuts there. Lay the ground under it, and look at motion as well as at rest: eight stills with the filter on and off had been the same (Tue 29 Dec 2026).
- **A stand-in card has to say that a fence has passed.** One that answered with an empty object let every first draw wait out its limit of eight seconds, and one file of tests took fifteen minutes. A file that is suddenly slow is read before the suite is run again.
- **The card's time for one pass needs that pass alone.** A timer round a whole frame also counts the wait for the frame before, and passes that overlap twice: on an M4 it said 165 ms where the passes took 52 (Thu 24 Dec 2026). Draw the pass some forty times into its own target, read one pixel back after each, and take the least. The least of 80 repeats to about a tenth on a machine full of other work.
- **A shutter pays for a sine as many times as it has moments.** Work out where a pixel's point stood at five moments and lay a polynomial through them: the picture is the same, and Riemann's sphere took a third of the card's time (`chartWay`, `src/e-chart-motion.js`). Whether the way leaves the picture is asked once of the pixel, not of each moment.
- **A test calls a part in the page's own order, or it tests another page.** `disc.setChart` before every picture forgot what a zoom had moved the middle by, so for ten days no zoom about a pointer had an exposure on a round chart. The test for exactly that drew without the call, and passed (Thu 24 Dec 2026). Look up in `src/page-loop.js` what the page says to the part before it draws, and say it in the test.
- **A zoom and the slide beside it are one motion.** Exposed by itself, the slide that brings the place under the hand back there smears the one place that stands still. Judge a zoom by the 60 px round the hand as well as by the whole picture.
- **The truth of a motion is the mean, as light, of sharp pictures at the poses in between**, and the page can be put at each of them (`tools/check/pane/a-zoom-is-exposed-about-the-place-under-the-hand.mjs`). Three things made it lie at first: the wheel's tail goes on for forty pictures and has to run out before a pose is put back; the view, the slide of a map and the middle of the chart all have to be put back; and a picture must be read at the screen's own pixels and averaged as light. Read at half its size through a 2D canvas, a sharp thin line loses up to a tenth of its light, and a blurred one does not.
- **What lies past the rim has to count for something.** Left out of the mean, it leaves the bright line of the rim alone in it, and a zoom drew a glowing band 10 px wide round the Ripples' disc.
- **A probe's hand has to tremble.** Two fingers that slide always zoom a little too, in and out by turns, and turn by a third of a degree. A rule that asks whether there is a zoom, or which way it goes, then changes its answer from picture to picture: the Jets' blur was two steps long and one by turns, and the globe went from one shutter to the other. No check with a steady hand sees that. Four readers with hands of their own did (Thu 24 Dec 2026).
- **A change of the document made in an event is on the screen one picture before the canvas that is drawn for it.** The
  page draws after the browser has taken its picture (`src/ahead.js`), so a pane that changed its size at the press showed
  the old drawing stretched for one picture. Make such a change in the same task as the drawing.
- **A painter that is lent takes its own state along.** The disc paints what the figure wears, and for that while it has
  to put its own offset and zoom aside (`placed`, `putAside`, `takeBack` in `src/disc.js`); else the Pattern stood
  elsewhere when it came back.
- **A number of the surface in the text of a shader gives every surface a program of its own.** Going through the 124
  surfaces of its catalog Mini had 1,364 programs built, and now 204 (Thu 24 Dec 2026). Hand such numbers over as
  uniforms, and give the lists room to spare. The loops may go on to a constant: up to five walls of zeros more cost the card
  nothing that could be measured, a dozen cost a third of the pass. A program that is shared keeps what the surface before
  gave it, so a shorter list is filled up with zeros or brings its count, **in every place that hands it over**: one of two
  did not, and Mini was live for a quarter of an hour with walls of the surface before. No comparison of mine had gone from a
  surface with many walls to one with few. Go through a catalog there and back in one visit.
- **Ask for the lines back in the same change.** The lessons that came over to Mini took some hundred lines. Three readers,
  a third of the viewer each, found as many that said something twice, and each cut was proved: every number of 742
  surfaces, and 264 pictures, the same to the last bit.
- **When the lessons are all in, take each one out again and look.** A reader who did that for Mini found three
  that did harm where nobody had measured them: a pass of the blur less went over the limit at the density of his
  laptop, a test in every chart's shader cost the disc, where nine tenths of his pictures are, more than it gave the two
  charts that it was for, and a rule that went by the focus of the page would have hidden real stalls in Spacesheep's frame
  (Thu 24 Dec 2026). So measure at his own screen, on what the change is not for as well, and one against the others.
- **Ask who else uses a module before you change what it gives.** `git grep -l "mini/" -- blur-lab tools test` names them for
  Mini. The Motion Blur Lab could not have been built for an hour, and its own tests, which never saw a shader, passed.
- **A layer that nobody has thought of is found in the picture, and in no list.** Every meter asks the painters that it knows,
  so twenty-five of his notes each named one more layer. `tools/sharp-layers.mjs` takes one still of all that the pane shows in the
  middle of a motion, and asks what in it is finer along the way than in the mean of the sharp pictures. In its first night (Sat 26 Dec 2026)
  it found by itself the copies that stay sharp at the disc's side when what lies open is zoomed. What made it lie at first: read in all directions, the side of a smear is as
  sharp as a line; one straight edge tells how far it goes across itself, and not which way, so a place is read with the places round it;
  with the hand beside the middle of a disc, one long step and many short ones do not go the same way; ten steps of a
  zoom are nearly four times, and the names have left the window; and a zoom that met its end does not come home, so Play gets a page of its own.
- **A loss "in the first 100 ms" of a drag may be the end of it.** On 23 Dec 285 of 491 drags on his phone were said to lose a picture as the finger came
  down. His flicks are 75 ms long, and the loss was at the lift (27 Dec 2026). Split a count by how long the thing lasted before you name the moment.
- **A browser's clock has its reasons in its source.** Chrome's scheduler is public. An hour with it said why the phone's frames come as they do, and a
  stand-in by its rules lost the same pictures as the phone, a whole and a half one, by the same milliseconds (`tools/lib/phone-clock.mjs`).
- **What is measured at the middle of a chart is measured out of the window once somebody zooms in by the rim** (Mon 28 Dec 2026). A slow hand there was taken for a flick, for the disc's middle went ten and thirty times as far as what was seen (`stepAtMiddle`, `src/chain-gl-kept.js`).
- **Before a hitch is looked for in the page, ask how busy the Mac's own compositor was.** On Tue 29 Dec 2026 the page took 1 ms a picture and the screen left out one in twenty. Another program kept the compositor at 85 % of a core. `cpuPeak` said "nominal", for it is of the whole machine. An episode says it since that day (`compositor` in `loadContext`), and macOS's own record goes back three days (`tools/frame-truth/README.md`, "When hitches are the Mac's").
- **A check that is not judged on a busy machine passes with the fault put back.** The section "sync mark" was green on the live page, which had none of what it was to see, for each loss that it told of fell beside a late picture of the page's own. What does not hang on the machine's clock is a check by itself, and a loss is told once the page has been in time for ten pictures (`leftOut`, `tools/check/meters/sync-mark.mjs`).
- **A limit that was measured in one browser is that browser's.** A picture was called late from a third of its time on: Chrome's limit, measured beside a recording of a Mac's screen, and asked of WebKit too. WebKit shows what has come by the next refresh. So of the 377 losses that his iPad kept one by one in an evening with nobody at it 345 were none (Thu 31 Dec 2026), and in the week before others had looked for their cause in the page. A limit says where it was measured, and another engine gets its own (`inTimeMs`, `src/vsync.js`).
- **Ask the other app first.** Orbiflow Mini had had WebKit's limit for a week, from recordings of the iPad's screen (`tolerance`, `mini/timing.js`), and nobody had carried it over. What one app has learnt about a browser or a card is true in both: `git grep` the other one for it before you measure, and when you have learnt something, put it into both.
- **The times between the losses say who it was.** On his laptop seven in eight of the losses that lay close together stood nine or ten pictures apart, or a multiple of that (1 Jan 2027; by chance little more than half). No card and no script goes by such a clock. What did was the line at the top that counts them, painted every 150 ms. (Seen the same day: since it is painted with a picture that laptop loses 0.9 of 1,000 for 19.9.) Lay the distances out before you look for a cause in the sums, and say what chance would give.
- **A screen that is played in a test knows only what it has been told can happen.** Until 1 Jan 2027 every hand-over of the tests' screen took .6 ms, so nobody had asked what a slow one does. And the first rule that I wrote passed there although it would have hidden real losses: the screen took any frame that began late for a harmless one. Write down the browser's whole way from its source first, with what it does where a picture misses, and then the rule.
- **Time the card with everything else held still.** The same shader read 50 to 160 % of itself while six pages drew at once, and while each page chose its own size because its card was late. One page draws and the others stand, the size is fixed, and they take turns.
- **Beside planted faults goes a copy with none.** Twenty spoiled copies of the tree each failed, for the copies lacked a folder, and no test had run. A later copy with no fault in it showed that a test of mine could not see the very fault that it was written for.
- **What a shader costs is read in the card's own words** (Fri 1 Jan 2027). Chrome gives the Metal text that it makes of a shader (`WEBGL_debug_shaders`, `getTranslatedShaderSource`). There each `%` and `/` of whole numbers is a guarded division of some thirty steps; a list that is written at a place the picture tells is memory; a loop that ends at a part of a vector, `b < uFamilies.y`, gets a `volatile` guard, and one that goes to a constant and breaks gets none; and a variable outside of the functions lies in a struct in memory, so that the weights of a soft read, kept there, were no quicker than worked out again, and handed on as parameters they took a tenth off. An inner walk that goes round once cost the Pool 8 % of what it took before, and four lanes that nobody used 6 %.
- **Two programs are told apart in one drawing context, by turns, and not on two pages.** At one draw of the built page the other program is given the same textures and numbers, and both draw short bursts of whole passes by turns; the least of fifty of them was steady to 2 % even at a load of 30, where pages beside each other told 5 %. Say how light the picture is with each number: a first reading of the Quantum was of an empty one. And look at every look after a change in one: loops in the others moved the Quantum by 7 %.
- **"The same picture" has a measure.** The old text with one pair of brackets set otherwise differs from itself: on the Pool with a beat in 715 of 59 million numbers by more than 1 of 255, where the new text had 461. A card's filter has 256 steps between two texels, and the last digit of a place decides which one is taken.
- **The angle of nothing is no number on an Apple chip** (Fri 1 Jan 2027). `atan(0, 0)` is left open by the card's language, and a field is nought before its first wave has come by and at the tip of a cusp. A picture that looks right there may hang on what the one chip makes of it after that. Ask for it a hair beside nothing (`atan(y, x + 1e-9)`), and hold the text in plain Node to a card on which it is none (`test/fields-picture.test.js`).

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
- **Mirror a piece by a word in its first mirrors, never in a line through its own carried corners.** The triangles
  of `∗238` were walked by mirroring each triangle in the line through two of its corners as the last mirroring had
  left them. The line's normal is as large as the line is far, so each step squares the error: corners were 4e-11 off
  the plane at 3 from the middle, 5e-9 at 4 and 2e-6 at 4.8; there the same triangle came back as a new one and the
  walk filled its 60 000 with copies (Sun 20 Dec 2026). Keep the word's matrix, a product of the three mirrors of the
  first triangle in its own frame, and take the next triangle as that matrix times one mirror
  (`trianglesWithin`, `src/famous-shapes.js`): 1e-11 at 5.
- **What the half-plane may leave out is asked of what hangs on a place, and not of the place.** Past its rim the Pebbles' stone at a cusp is
  one disc about the cusp's own point, and a point beside the picture was left out with its disc: black corners on the band of `∞ff`, zoomed
  in (Fri 25 Dec 2026). A cure that only took the length of the stone's strips out of the reckoning was tried in eight views and lacked
  nothing there. In views stood on purpose, with the cusp's point beside the picture and its disc many times as large, it had opened
  holes on four surfaces. Stand the picture where the thing is at its worst, and ask places of the picture, not copies of the list
  (`test/cusp-stones.test.js`). And have the truth from another source than the list: on `2∞3` a strip was missing from both, and the two agreed.
- **What a window leaves out is told by the camera that draws the picture.** Past 16 times the half-plane's picture stands in a frame of that
  camera's own, upright, and its list was still cut by the chart's window, which is turned as the chart is: as the zoom passed 16 a stone of
  `222∞` went, with a fifth of the pane, and a ring of `∞∞f` (Fri 25 Dec 2026). A sweep over eight surfaces, four charts and 1,110 looks had
  found nothing, for none of the eight stands turned in the half-plane. The ones with a cusp often do (`defaultUhpAngle`, `src/chart.js`), and
  some with a funnel: take `222∞` and `∞∞f` into every sweep of that chart.
- **The Jets' window past 16 times cost two looks that nobody had taken** (Sat 26 Dec 2026). Just after a zoom the window has the ink that it
  brought along, and the sides of the streams were two to five times as steep as before. After two seconds of rest it has what flowed in from
  beyond its border, which is soft unless a nozzle stands in the window, and they were no better than with no window at all. Measure the
  sides by how long the picture has rested, on both builds with one hand. And the way of a slide through the shutter's passes was right to
  0.02 px by the page's own functions, while the card read a strip of 94 px along the rim from one line: ask the shader's own words
  (`test/_glsl-card.js`), at places by the rim too. The cure of a third fault, the piece's ink where the flow comes in over the window's border, was clean on
  the laptop's card and laid a comb of stripes at the iPad's, below 16 times too, for there that ink is brought in at every other step and
  is a step old. Look at both kinds of card, at the same moments of the page's own clock.
- **When the third thing goes round the same trouble, mend the trouble.** Past 16 times the camera counted from a place by the disc's rim, up to
  four units below the window. The names, the marks, the Jets' fine window, the shutter, the meter and the walk of the tiles each had a cure of
  its own for that (22 to 26 December), every one of them right. Play had none, and raced at ten times its pace from 16 to 50 times: nobody had
  looked at Play there. It came to light on Sun 27 Dec 2026, as a changed pane was to keep the picture's middle and Play lost its laps by that.
  The camera counts from the picture's own middle now (`standHigh`, `src/hyp-deep-zoom.js`): a dozen lines, 576 pairs of stills alike, and all of
  those cures have nothing left to do but by the rim. When you write a function that brings something back from a frame, ask who else lives there.
- **A walk needs a way in.** The tiles of a picture are found one from the next, from the one under its own middle, through those that the
  window lets in. Past 16 times that middle stood up to four units from the window, in the half-plane and on the band. Where it was deep in
  a cusp none of the tiles round it led on, and the pane was empty: one such view in ten, but one in a thousand of those taken by chance, so
  that sweeps had passed it by (Fri 25 Dec 2026). The walk sets out from the window's own tile too (`startInWindow`, `src/tile-walk.js`).
  Stand the picture's middle deep in a cusp on purpose.
- **Deep in a cusp a product of motions keeps the place and loses the way** (Wed 30 Dec 2026). Which way the cusp lies in the picture stands in the view's last digits: what is wrong with them counts e to twice the depth, ten thousand million times at 11.5, and in
  a walk round the cusp the square of the rounds as well. A finger's step may be multiplied there. A walk of a thousand copies may not, and the page made one each time that it stood anew: it turned the picture by up to half a turn a step, and no swipe led out of the
  cusp of `9∞9`. Tell a tile down there by where the cusp lies, how deep the middle is and how far along the horocycle, and go that way along at the middle's own depth (`roundCusp`, `src/tile-locate.js`): up at the horocycle of length 1 the square of the rounds is in it
  again. Nor is there a digit left of its determinant: whether it turns the plane over is told by its two ways, there and back (`flipOf`, `src/hyp.js`).
- **One look at a deep view shows none of that, for the pane has one color. Go in by a hand's steps, about in there, and out again; and by a quick hand's too** (Wed 30 Dec 2026). Slow straight strokes on `∞∞∞` and `9∞9`, whose hexagons have round numbers, were turned from eight
  deep on, and the first mend began at seven. On `25∞`, `4∞∞` and `××∞` steps of a fifth of a unit to a whole one, a little to the side, had turned the picture from four and a half deep on, where the pattern still shows at the foot of the half-plane. Make a link down there and open it, put a
  slider's place beside the middle, and have colors on: each had a fault of its own (`test/cusp-deep.test.js`).
- **Between two points that nearly meet there is no direction, only rounding.** A motion made from the direction of a step of a millionth turned the whole picture by up to 125 px, and more the further it had come from where it opened (Thu 24 Dec 2026). A short step is two half turns, about its middle and about its end, and those need no direction (`slideTwice`, `src/hyp.js`). Try steps down to 1e-12, and with the picture 8 units from home.
- **What Unfold and Cut on one shape cost** (Wed 23 and Thu 24 Dec 2026). Each of these showed on a few surfaces of the
  hundreds, and only once a sweep asked all of them.
  - Walk by each hexagon's own middle (`geo.hc[y].verts`, `geo.nb[y][par][k].Mc`). In a frame whose origin lies at the
    distance d every step loses e^(2d) · 1e-16, and after a cut far out the walk found no way at all.
  - A tile is known again by its middle within a share of its height (`TileSet.slack`). Within a fixed 1e-6 a far one was
    listed twice, and within the thousandth that cured that, two steps of a cusp were one.
  - Two long ways to one copy differ by more than any slack. Tell the motion exactly, from the group's own words, before
    you ask whether the copy is there (`src/open-exact.js`).
  - To find the nearest copy ask all of them. A walk from neighbour to neighbour stops where each neighbour is farther,
    8.6 from the nearest one on `ooo`.
  - A sheet that is told in one piece from a far corner has no digits at its other end. Lay it about its own middle.
  - A turn that begins just where an arc begins may be passed over by the last digit. Give the comparison a hair of slack.
  - A mesh is cut by lines, so a new point may fall on an edge that is there, and both sides of a waist have to choose the
    same place for it.
  - A hexagon with a mirror along its middle stands in the pattern in both hands. Its place is not enough: ask its hand too.
  - Do not probe at the middle of a triangle, for on a symmetric surface it lies on a line of the pattern. Take weights
    that nobody would choose, 0.4, 0.33 and 0.27.
  - The root of a surface's tree changes under a hand that drags the pattern. What is numbered from it changes with it: go
    by the root that the surface opens with (`homeRoot`).
- **What a hand on the open tile cost** (night of Thu 24 Dec 2026).
  - Of two motions in the hyperbolic plane the first is seen through the second. The eye's own way of Unfold came first and
    the hand's part after it, so half a unit that was left of that way was as long as all that the hand had gone: after a
    flick of three units on `oo` the picture went six by itself, and after a strong one a thousand px in every picture. What
    is left of a way comes last (`src/printed-unfold.js`, `eyeLeft`).
  - A step home that undid what the picture had come to and did what was to be left had the last step's error twice. After
    forty pictures, from three to five units away, that was all of the way. Tell what is left outright.
  - The plain product of many motions keeps twelve digits at eight units. Made a true motion again at each step it kept three.
  - From twelve units on the way between two motions has no digits: it came out twice too long at 14 and nineteen times at
    15. Do not let a hand go there (`src/page-open-hand.js`, `isTooFar`, stops it at eleven, and `src/open-wall.js` what is
    thrown at seven).
  - What a product of motions lacks of a true one grows by the square of the next step's length. One finger that goes over
    the disc makes ten units, in one picture if it is quick, and a dozen such strokes left no digit. Make a long step in
    strides (`src/page-camera.js`, `inStrides`), each of them a true motion to its last digit, and take the error off while
    the picture is near.
  - **What a hand holds is under the hand, and so in the pane. Do not have a wall hold it too.** The wall that kept the open
    tile in sight pushed it back at each step of a finger as well. Every fault that a reader then found of it came of that:
    two fingers lost what was between them, by the disc's rim the picture whirled, and one way on `∗442` a drag did nothing.
    Let the hand have it, hold what is thrown, and bring in what was let go of out of sight (`stepIn`).
  - **A sheet for tests that plays every frame does not see a page that sleeps.** The page's loop stops while a finger
    rests, and plays no frame that has no work (`src/frame-state.js`, `gate`). So what waited for the first step after a
    lift waited for ever, and 300 tests passed. The sheet has the same rule now (`test/_open-hand-helpers.js`, `frames`).
    What only a lift, a press or a timer brings about has to ask for its frame, and to say that something moves.
  - To see whether the picture stands, compare its cameras. A place that is read off the screen and looked up again is
    itself 5 to 30 px off at eleven units, and looks like a picture that creeps.
  - **The card has seven digits, and `cosh 7` is 548.** What is told from a tile seven units off and seen by an eye that undoes
    that is off by up to a tenth of the radius. Three faults of one kind were found in one hour, each by a picture and none by
    a test, for the page's own numbers were right: the edges of the copies flew apart as splinters, and Plain's tiles with
    them; the print lay 40 px beside its tile while the hand slid and leapt there as it rested; copies on their way read their
    ink at the rim of the picture and were a blur. So tell the card where a thing stands from where the picture stands
    (`src/open-landed.js`, `createStand`), paint from near the tile that the pattern is told from (`src/torus-print.js`,
    `drawnFrom`), and read where the picture is finest (`src/open-picture.js`, `inkOf`). A test can have it: do the card's
    arithmetic with `Math.fround` on what it is handed, as `test/open-plain.test.js` does.
  - **Where several things are equally near, say which comes first.** An open tile's copies come the nearest first, and most of
    a pattern's are tied. Their last digits chose, and the last digit of half a turn chose which way round it goes: in the
    page that a link opened, or once the Pattern had been slid, half of `22222`'s copies were on their way from other sides.
    Round the distance and keep the order of finding (`src/open-copies.js`), and send half a turn one way
    (`src/three-planes.js`). More digits in the address had hidden it on the surfaces that were tried.
  - A view that is stood elsewhere for a moment is another picture, and no other name of this one. What is counted on by a
    change of name (`src/tc-kernel.js`, `tcToldAnew`) has to be put back as it was (`tcStandAgain`).
  - A test of a word of the address that does by hand what the page does with it passes with the page's own line gone. Make
    the link on the built page, and open it (`test/open-hand-link.test.js`).
- **What a long cut cost** (Sat 26 Dec 2026). A cut may be 12 long, and the tiles beside it are thin and reach three units and
  more from their middles. The Pattern then drew each tile some 250 times, and one later cut in six was refused, "the shape is too
  stretched". All of it was lost digits:
  - The root: the third end of a hexagon was found from the two seams that it joins, and those run on beside each other for six and
    farther. It was right to nine places where the rest is right to fourteen, and every step from tile to tile is told by it. Go to
    it along a seam (`hexagon(ends, exact)`, `src/pants.js`). Five causes farther on were mended before anybody saw this one. What
    showed it was the same sums done in seventy digits (whole numbers, `BigInt`) beside the page's, one hexagon at a time. Begin there.
  - A step across the cut went from in-foot to in-foot, a product of motions as long as the cut: at 14.5 its fourth place was
    wrong. Go from the foot of one middle on the cut's line to the foot of the other (`acrossLong`, `src/tree.js`).
  - The origin of a long tile's own frame lies three to four units off the tile. Walk by its middle, and make its motion true again by
    what stands in the picture's middle (`neatTile`).
  - Two ways to one tile come out apart, more so the farther out the ways led. A walk that knows its tiles again to a millionth
    lists them for ever (`knownWithin`, `src/tile-set.js`). Its cells must be as wide as what it lets pass: it looks one cell on.
  - From 15 units on a distance comes out as 0, and a search that takes the nearest first follows it for ever. Say too how near
    a thing can be at the least, by its middle (`gapTo`, `src/carve.js`). And never tell how far apart two far places are by the
    `acosh` of their product: an error in the twelfth place reads as a tenth. Compare them in the disc.
  - What is left beside a long cut and is cut by the nearest end may get a hidden cut of 17. Look for the end that leaves a
    short one before you refuse.
  - A Length slider held the line of its own cut in place, and beside a long one that is up to 11 off the middle: all that was in
    sight flew away. Hold what is nearest to the middle, and choose that once, for all sliders, until something else moves the picture
    (`src/slider-hold.js`). Chosen anew at every step, or at every stroke, the picture was not back when the slider was. And the middle
    is that of the pane: zoomed in about another place, the disc's own is thousands of px away, and a count made in the plane's unit
    does not see it.
  - What goes along with the view has more than one door to hear of. A hand and Play move the picture (`moveView`), Play puts it on its
    line anew as it goes (`standAt`), the page has it told from another tile (`settle`), and four places try a way on the surface itself
    and take it back (`snapGeoPose`, `src/play-cusp.js`). The ink that a slider had left behind heard of none of them, and stood aside as
    the slider was let go of. A test that only pans sees one door of the four: lead the page's own Play too (`test/_pattern-hand.js`).
  - What two parts of the page do together may be nothing that a hand can ask for. The ink was mended under a slider while Play runs, and
    counted, before a still of the built page showed that Play rests under the scissors, where alone the sliders are. Ask the built page
    for the state first (`o.goOn(true)` says whether it goes).
  - A surface that nobody has cut is told as it always was (`asOpened`, `src/tree.js`). Twenty cone points have a hidden cut of 8.3 as
    they open, and the offsets of a link hang on the last digit of such a one.
  - Once a cause was cured, parts of the mend before it looked needless and were taken out. One was not, and no sweep said so:
    two addresses in a reader's notes did. Ask such cases again before you take a part out.
  - A test that tells cuts one after another by their numbers tells others once a tie is broken otherwise, by another lane's rule
    or by WebKit's last digit. Try it on the joined tree, and in WebKit's own engine, which every Mac has without a browser
    (`jsc -m`, as in `test/color-address.test.js`).
- **Two pieces of lines on the hyperbolic plane may be nearest between their ends, both of them** (Tue 29 Dec 2026). `polyGap` (`src/weave.js`) measures from corners. That is right where every kind of tile starts the search, and wrong for a search round one long line: the Weave lost
  lines at some Lengths and had them again at the next. Give the long line points along its way.
- **A bound on the numbers of a cusp is a ratio** (Mon 28 Dec 2026). Deep in a cusp all of them are small, so a cusp six degrees off the top of the half-plane passed a test for "at the top" that asked for less than a fixed number, and its strips lay up to 16 px
  beside their tiles' (`putDisc`, `src/chain-gl-cusps.js`). Ask how far out the foot lies beside how wide the picture is.

## 5. Adding a print

Principle 1 says what a new print must pass. These bit each time one was added.

- **The list of prints is written out in the checks.** Its length and order stood in about 25 browser checks
  and three unit tests when the ninth print went in (11 Dec). Search for the joined list before you add or
  remove a row.
- **A field that is held to a law at the walls must not be forced to be a line there** (the Waves, 30 and 31 Dec 2026; his word: *"I want to avoid the visible boundary that defines fundamental domain"*). With two colors in one
  wave's phase, a mirror that swaps them makes it nothing all along the mirror; with a wave that is turned over where time turns round, such a mirror makes it real, and one as strong everywhere is then of one phase there: every
  crest comes to the mirror at once. Either way the tiles stand outlined. So each color is a field of its own over the whole surface, and so are the waves of the copies that run backwards, and a wall exchanges them: they pass
  through one another. And a look adds what the colors give. One that picks the strongest at a place draws the mirror again. An offset of half a period on a mirror does the same with no color at all, for a field is its own opposite there
  (found by a reader: the sweep had asked only of mirrors that change colors or turn time round). So a new law is asked first where a place is carried onto itself, and what that makes of the value there.
- **Several moments of one standing wave, shown at once, are a picture that stands** (the Waves with a beat that moves the colors on, Thu 31 Dec 2026). Each color shows the one field so many beats later, and what one color leaves dark the next
  one lights: from three colors on the Pool was one net that never moved and only changed its colors, and between its lines lay cells of one color, which look like tiles. So each color has its net for its own beat alone, and there are two waters, half a
  beat apart. For the same reason a wave longer than a piece is a board of cells under a law that changes the colors at every wall: there a slider must not lengthen it as far as elsewhere (`longerBy`, `src/fields.js`). Look at such a law at both ends of
  every slider, and at the surfaces with the most mirrors.
- **What is dimmed or let go out near a wall must depend on nothing that the wall changes.** The Pool's light was dimmed by how many texels wide a cusp is at a place, and by the texels about it: both change across the piece, and
  the walls showed as spokes. By the height up the cusp, which every symmetry keeps, there are none.
- **The texels beside a piece are found by rings about it**, and not by how far each lies beyond it on its way out of the middle. A wall in a corner of 30° runs nearly that way: there the next texel but one was nobody's, read as nothing,
  and every such corner had a star. It had been put down to the way that a texel is read, and that was changed twice.
- **A wave on a grid whose outer texels are only read from home grows.** The first ring beside the walls takes the equation's own step, and is pulled a quarter of the way to what it is at home: with that the Pool stands on every
  surface of the catalogue, and before it the water rose on half of them. In a cusp between two mirrors, where the piece is a texel or two wide, it has to be let run out as well (`src/field-start.js`, `hornsOf`).
- **A sweep in the size that a print opens with says nothing of the other sizes.** The Pool stood on all 155 surfaces, and rose without end on thirty of them at the far end of its own slider; brought back, it stayed dark, for what goes on under a slider
  goes on from what is there. Sweep a slider at both of its ends (`tools/fields-sweep.mjs --sizes 0.5,2`), and the surface's own as well (`--ends`): a long Length brings two mirrors to within two texels of one another, and there the water rose too.
- **A bright line that a shader tells at the middle of a pixel has to be told as its mean over the pixel**, and not made dimmer where it is thin. The Pool's nets were softened by how quickly the light changes from pixel to pixel: a line of a pixel's width had a fifth of
  its light and was a row of dots. Where what makes the line changes evenly over a pixel, the mean has a form of its own (`gathered`, `src/field-look.js`). The proof is the same view with sixteen times the pixels, laid small.
- **What a card goes on from, the card has to know.** The loop makes sets faster than programs are linked, and a set that said "I go on" went on from one the card had never taken. Such a word names what it goes on from (`born`, `src/fields.js`), and the card
  compares it with what it holds: after a lost context that is nothing.
- **A piece of the surface is known again by where it stands, not by its name.** A cut calls every wall and every copy otherwise and moves nothing (`sign`, `src/field-piece.js`). The numbers made from it differ from the thirteenth digit on, so whatever is
  compared is rounded first: without that the card ran two fifths of its steps again.
- **A test of the shaders' text that takes its numbers from the set cannot see a wrong number.** Two of the four waves of a view were never shown, every test of the law passed, and the picture was cut along each mirror. The one that
  finds it reads the finished field through the finished picture, a step to either side of every wall (`test/fields-law.test.js`).
- **The list must fit a phone.** Eight rows did not fit one column on a phone on its side, and a ninth made the
  list too tall for a phone held upright until its rows touched.
- **The fluid has limits that live in more than one file**: packets in the queue, copies in a batch. See 9 Dec,
  above.
- **A walk over the copies begins in more than one place.** It goes on from copies that are wanted, and one that begins
  among copies too small to draw ends there: a black picture, with everything else in order (12 Dec, 21:59, Riemann's
  sphere with infinity in the middle). Where a chart has a place at which the copies vanish, put that place in the middle
  of the test's picture, and begin the walk at places one of which lies in every part of it (`walkPlaces`, `src/clocks.js`).
- **A limit on the count is a hole in the picture, and says nothing.** The Clocks stopped at 2400 scrolls, the largest
  first. Zoomed in on infinity, that cut off scrolls 18 pixels across (12 Dec, 21:57). Where copies crowd without end, ask
  each pixel what is under it and read the small ones off one cell with its averages (`src/clocks-ball-gl.js`): no copy
  comes or goes, and the cost does not grow.
- **What a shutter tells the meter is how its smear is made.** A shutter of separate pictures says how many they are, and
  the meter looks for the gaps between them. One whose moments are smears themselves has no gaps at any pace. The ball's
  said "96 at most", as the others do, and a fast glide was counted as a ghost in every frame (13 Dec).
- **Average a smear as light, and let a moment begin at nothing.** The ball's first shutter averaged the stored values: it
  was 4 to 11 % too dark in a stroke, and nobody would have said so. Cut into even moments, its edge changed by 7 % of
  white in the one frame that brought another moment. The moments have one length now, and the last is what is left over.
  Both were found by setting a moving picture beside the mean of 64 sharp ones along its way.
- **Measure a print with what he will make in it, not with what it comes with.** Draw comes with one stroke, and
  that was all its cost was read from. Every stroke is kept as a part for each piece it crosses and was laid into
  every copy point by point: on `∗237`, where a short line crosses ten walls and the disc shows 1400 copies, six short strokes were
  88 000 lines and 42 ms a frame, and a dozen stopped the page (Sun 13 Dec 2026). What every copy shows is one
  picture: make it once and lay it by the graphics chip (`src/draw-tile.js`). A print whose cost is the copies
  times what was made needs a number for ten times its first drawing before it ships.
- **Try a new print on a surface that opens with the scissors on.** Fourteen of the catalogue's surfaces have a cut
  that was made, and open in the cut view (`decByDefault`, `src/page-address.js`: `∗2222`, `∗22222`, `×××`, …).
  Draw's bar was hidden there and its hand off, by a rule of its own that gave the cut view the window to itself:
  a print with nothing to press and nothing drawn by the hand. It had been tried on triangle groups and on surfaces
  of handles, which open without, and the fault was found by chance on `∗2222` (Sun 13 Dec 2026). The checks read
  that list from the catalogue now, and the print's sweep has three of its surfaces.
- **A row of a subgrid has to be named.** In the phone's cut view the window is a subgrid of the page's rows. Draw's
  bar and the bench both took "the next row", which a subgrid does not make: they lay on each other, with one
  rectangle (Sun 13 Dec 2026). Give a new child of the window a row of its own, in the page's template of rows too.
- **Ink that lets the ground through shows how a line was laid.** A line whose width changes was stroked as paths a
  width's step apart, with round ends: a bead at every step, twice as strong; towards the edge of the picture,
  where every stretch is a path of its own, a line mixed at 0.50 came out at 0.89. Small copies were laid fainter,
  as paths of another strength: where two crossed, 0.75. And two copies' tiles added up along their common wall.
  The same three times: wherever one thing is laid as several pieces that lie over each other, see-through ink
  counts the pieces (Sun 13 Dec 2026). Lay a line as one path that is filled once (`src/draw-outline.js`), make a
  small copy's line thinner and not fainter, and where two pictures of the same ink meet keep the stronger of the
  two and add nothing. Measure the strongest pixel of a half-strong ink; an opaque one hides all of it.
- **A mesh is not flat because its ends agree.** How finely a copy's tile is laid was judged by the two ends of a
  line through the copy. At the middle of a chart that bends alike to either side (the globe's, Klein's) the ends
  say nothing of the bend: a piece reaching half a radian was laid as a flat square, 5 px off between its middle
  and its rim (Sun 13 Dec 2026; `test/draw-tile.test.js`, "is not taken for flat"). Ask the chart half-way out too.
- **Paint in an order the view cannot change.** The copies were painted in the order the walk met them, which
  begins under the middle of the screen: where two inks crossed, which one lay on top changed as the picture was
  slid. The paths are sorted by their colour before they are laid (`flush`, `src/draw-view.js`).
- **A first drawing has to be where the picture shows it.** The drawing a surface comes with was stood at the
  piece's roomiest place, where the Clocks' scroll stands: the right place while the pieces are small in the
  picture. On `1•` its wheel was 500 px wide and half above the picture's top, and on the spheres `22`, `∗` and `1`
  the drawing lay on the limb, edge on (Sun 13 Dec 2026). Its place is looked for from the middle of the picture,
  and it asks for no more than a part of the picture (`startPlace`, `test/draw-start.test.js`).
- **A loop written from another print's has that print's holes, and its mends pass it by.** Draw's wheels turn in a
  loop of the view's own, written on Sun 13 Dec from the Clocks'. The Clocks' loop asked the browser for its frames
  and told no meter of them, so a minute of either print at rest was no frame to the top line and none to the
  telemetry. Another session mended the Clocks' on Mon 14 Dec, in a file Draw's branch had not touched: the rebase was
  clean and said nothing. After a rebase, read what `main` did to every file yours was written from, not only where
  the two met (`test/draw-own-motion.test.js` holds both loops to one clock and one count now).
- **A number one module makes and another reads back has one owner.** Solve gave a slow ball a life of 50 periods
  and more; the store read back 48 at most; so a cannon that Solve had closed stood open after a reload (Mon 14 Dec
  2026, found by a second reader). The limits stand in one place now (`CANNON`, `PULSE` in `src/draw-motion.js`), and
  Solve, the model and the bar's keys all go by them.
- **The record of what is on the screen is not a scratch sheet.** Draw warms its graphics up at rest by drawing a
  frame nobody sees, and that rehearsal wrote over the record of the frame on the screen: 450 ms after a held page
  was opened again it said no time and no copies drawn, and "Space pauses Play" read it (Mon 14 Dec 2026).
- **A check for pops says which looks it counts.** "No copy popped" failed now and then on the globe after a drag to
  and fro. Every pop stood between two looks through a shutter, in a late frame's longer step on a busy machine, and
  was the pane's under any print. The check counts from the last moving frame on; the pops in motion have an item
  of their own (`QUEUE.md`, item 23).
- **A limit read off two of his screens is a pinned case at the third.** Draw's sweep let the graphics chip's frame
  stand 2.5 of 255 from the canvas's in the mean: a limit read off the laptop and the iPad, where the densest chart
  reads 1.4. At his phones' sizes the same chart read 2.51 and failed both sweeps with nothing wrong in the frame.
  The difference was the smoothing of edges, and the same drawing in a picture under half as wide has more edge to
  the pixel. A limit on a number that grows with something of the screen (edge to the pixel, pixels to a frame,
  copies in sight) goes by that thing. It was found on Mon 14 Dec 2026 only because the sweep ran at all five sizes
  before the landing (`tools/draw-sweep.mjs`, "the chip").
- **A size on the screen is asked at the place, not of the copy.** The chosen thing's two marks were first sized by a
  copy's own scale, and were specks on a sphere, whose copies have no one size: the sweep's check of the chip beside
  the canvas said so (105 of 255, where 40 is allowed). They are sized by the chart's scale at the mark's own place.
- **A reach of so many pixels is measured on the screen.** Turned into a length of the surface at the press, a reach of
  22 px took the chosen thing from 560 px away at the rim of the disc, and from 630 at the horizon of a plane's
  projective chart: there a pixel is a long way of the surface. Turned at both ends, and kept within a share of the
  piece's room, it left a phone's small copies no place that took them. The hand asks the picture where the press and
  the place stand, and measures between the two; the section asks the whole picture, every 11 px, which places take
  the thing.
- **A check's tap is on the copy it means only where the page says so.** Copies of a pattern overlap, and a tap goes
  to the copy whose middle is nearest it: on the globe of ∗532 the section's tap at 0.8 of a wheel's radius marked a
  mirrored copy 50 px away, and its next tap, meant to let the wheel go, chose it again. The page says where the copy
  stands that a tap would mark (`drawDo('copy', …)`), and the checks tap where it says the copy they mean.
- **A handle on every copy is a trap on a pattern of many copies.** With the chosen thing's two places on every copy,
  a stroke meant to stand a second thing landed on some copy's handle and carried the first (the pencil's check, by the
  whole ratchet: one wheel where three were asked), and on a phone no copy had the room to show them. One copy shows
  them: the one the hand last touched. A check that pins one view, or one copy, would not have seen either.
- **With the scissors on, a tap belongs to the cut view first.** The cut view takes a tap within reach of its marks,
  about a quarter of ∗2222's opening picture: a tap on a wheel near a mirror chose the mirror. The section's views had
  no surface with the scissors on, and the sweep's first tap on a thing found it on the four of them it had reached.
  A tap on a thing of the tool in hand is the thing's now. A new tap of a print is tried where another print's marks
  lie under it, and a check that taps a place knows what else answers a tap there: the scissors check's mark lay on
  the opening drawing's cannon at four of nine screens, and pinned which of the two won without saying so.
- **Sweep the sliders before the print ships.** The Clocks' scroll was turned about its place to the best of
  twelve turns. At a step of a slider another turn won, and every scroll of the picture turned over at once. No
  note of his said so; `tools/clocks-slide.mjs`, written a day late, found it in its first run (11 Dec). Whatever
  is placed by taking the best of a few choices flips under a slider. Place it by a rule that goes with the shape.
- **Choose a new print from the list, in a picture that a hand has moved.** Every check opened the Triskele by its address, which makes the surface anew, and it was right each time. By the list, after one drag in another layer, it was in
  pieces on every hyperbolic surface, and went live so (Sat 2 Jan 2027): the list had asked for it as the page opened, and it had kept places of the picture of then. What is kept for a surface is told in the features' own frames, or
  asked anew when the picture has moved. `tools/check/pane/a-layer-chosen-after-the-pattern-was-moved.mjs` walks that way over every layer that stands still, a new one too.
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
- **A strand's points are laid for the curve the painters draw through them.** The painters lay a smooth curve
  through a strand's points and take every step between two as equally long (`src/smooth.js`). The Pants layer's first
  filled pieces had one more point 0.02 from each corner, between steps of 0.4: the curve ran past each corner and back,
  the mesh maker no longer saw the whole piece from its middle, cut it by its corners instead, and took the cut of
  another piece with as many points: sides came out as straight chords, in the first still (Sat 19 Dec 2026). No step
  may be more than four times its neighbour (`fillStrand`, `src/pants-print.js`: the points close in on a corner by a
  quarter at a time). Before the first still of a new kind of strand, make its mesh in Node and set its area beside the
  piece's in Klein's disc, where straight sides are straight (`test/pants-layer.test.js`, "the mesh of a piece is the
  piece").
- **Whatever a print finds by a search is swept under the surface's own sliders, each kind of slider by itself.** A
  ready-made cut of the Pants layer is made by the scissors, and made afresh at every step of a twist slider it came
  and went: on `ooo` the scissors refuse a cut round two handles' ends between a quarter and a third of a turn of a
  waist, and again near two fifths. A sweep of 61 steps a slider said so in a minute; nothing in the picture at rest
  did. A twist is the same twist in any pairs of pants that have the cut, so the cut is now made once on the
  untwisted shape and the twists are given back to it (`src/pants-cuts.js`, `untwisted`). A length slider still
  makes it again at each step: see the entry in `REQUESTS.md`.
- **A sum that every tiling passes says nothing of which tiling it is.** The pieces a ready-made cut lays in one of
  the surface's own tiles add up to the tile wherever the cut stands, so that sum holds the cutting and not the cut's
  place. That it is the surface's own pattern is another question, asked of the group: the motions that carry the
  surface's root tile onto its copies must carry each tile of the cut onto a tile of the cut of the same kind, middle
  onto middle (`offPattern`, `test/pants-layer.test.js`).
- **A walk goes through a tile that has no area.** A pair of pants with two cone points of order 2 is squeezed onto a
  segment, and beyond it lies the same neighbour again, turned about the segment. The walk that lays a cut's tiles in
  the surface's own skipped such tiles as having nothing to lay, and `22222` cut `cross` lost three tenths of a tile.
  The sum of the pieces found it; no still had that surface in that cut.
- **A search that nobody asked for has a budget.** The scissors walk up to 80 000 tiles for the nearest copy of an
  end before they refuse a cut: 35 s on `oooo` between two ends too far apart. A hand that asked for that cut waits;
  a list of cuts tried one by one does not (`WALK_MAX`, `src/carve.js`; `PANTS_WALK`, `src/pants-cuts.js`).
- **A print is listed by what the surface has, not by which engine holds it.** The Pants were listed where a surface
  is hyperbolic, because the layer read the hyperbolic tree of pairs of pants. `∗2222` has two pairs of pants and no
  tree, and his note came within the hour: *"why don't I have this view showing up for \*2222? Pairs of pants should
  apply here no?"* (Sat 19 Dec 2026). Before a predicate ships, say it in words about the surface ("a cut parts it
  into pairs of pants") and go down the page's own lists of surfaces, the flat and the round ones too, asking where
  the words are true (`hasPants`, `src/pants-cuts.js`; the flat ones are made in `src/pants-flat.js`).
- **Two fills that only touch have a hair of ground between them, and two lines that end on each other a nick.** The
  flat painters paint one feature's entry at a time and smooth every edge on its own. Where two fills of one colour
  meet, and where a line's stretch in one cell ends on the next cell's, the ground shows through: the first still of
  `2222` under the Pants had a nick in the cut at every wall. A fill reaches a little over the wall into a neighbour
  of its own colour and tone, and never into another's; a line runs on a little past both ends; where two tones meet
  inside one entry, the one is painted under the other (`LAP`, `src/pants-flat.js`).
- **`mirrorDouble` is four things, and two of them are a mirror's polygon.** A surface built as a mirror's double
  (`src/tree.js`) is a polygon, a half-funnel, a cone point in a crown, or two borders. In the first two every seam
  lies on a mirror (`allMirSeams`, `src/pattern.js`); round a cone point in a crown the seams between the cone point
  and its image do not. The Pants' thin lines for mirrors were first drawn along every seam of all four, and on
  `2∗33` three ran where no mirror is. A unit test that named a crown said so before any still was taken.
- **A zoom's window is a second fluid, and there are two of them.** What the fluid's piece is made to show after its
  step (a film in half of its copies, Sat 19 Dec 2026) a zoom's window does not show unless it is told: the flat
  window and the hyperbolic one each carry a finer ink of their own and work it forwards everywhere. At the home view
  the picture had the law to 3 parts of 255. Seven notches of zoom in, the copies that run backwards stood dim beside
  the others, and no check said so, for none zoomed. Whatever is laid into the piece's ink or flow is laid into both
  windows too (`src/fluid-zoom-gl.js`, `src/fluid-hyp-zoom-gl.js`), and it is looked at under a zoom, on a flat
  surface and on a hyperbolic one, before its first still is believed.
- **What runs when a program is ready runs at once where programs are made at once.** Chrome makes shaders in the
  background, so a callback of a window's set-up ran after the lines below it. Node's stand-in for the card runs it
  inside the call, and so does a browser without the background compile: two names declared further down were used
  before they were made (Sun 20 Dec 2026). Thirty unit tests of the windows said so, and no browser run could. After
  a change to a window's set-up, run the windows' unit files before the browser.
- **The meters count what the page does on purpose, unless they are told.** A solve that runs the fluid on at
  several steps a frame is a jump to the pop meter: one to three at each solve, on a page that had done nothing
  wrong (Sun 20 Dec 2026). What the page does on purpose it says to the meter where it begins and where it ends
  (`fidelity.suppress`, the governor's `suppressMotionAdaptation`), and a new thing of that kind is run with
  `orbiflow.fidelity.get()` read before and after.
- **A pace that falls when a frame is late must know what late is on that screen.** The solve took one step fewer
  after a frame longer than 1.6 pictures' time. On a screen that gives 30 pictures a second every frame is that
  long, whatever the page does: the pace fell to one step a frame, and the solve took 39 s where a screen of 60 took
  3, half as fast as the fluid running by itself (Sun 20 Dec 2026; found by reading section 2's lesson on slow
  screens and then running the tool at every second refresh). A frame is judged beside the shortest frame of the
  same run (`createTurnPace`, `src/tc-turn.js`). Anything that adapts to late frames is run once on a slow screen.
- **A measure across copies is coarser far from the middle.** The law of a symmetry is read by setting a copy against
  the home piece. Where the copy stands near the rim, a blur of the same width covers four times as much of the
  surface there as in the middle, and the number is the larger for it: three funnels gave 11 against 35 where the
  other surfaces gave 2 to 6, and 7 against 44 read three times finer, which is what `∗642` gives read so. Before a
  larger number is called a fault of the picture, read it finer (`tools/jets-turn.mjs --px=480`).
- **What is laid into the piece's ink is looked at under every chart.** The half plane and the band have a zoom's
  window from their opening view: the window carries the picture there, and the piece's own ink is only what feeds
  it. The film of the reversed Jets is as fine as the piece's ink, so its copies stood out of focus beside the
  window's in those two charts at once, where the disc and Klein's chart showed nothing of it until they were zoomed
  (Sun 20 Dec 2026, found after the checks had passed). A thing that lives in the piece's grid is opened in the half
  plane and in the band before it is called sharp.
- **Two layers that ought to touch are one simulation, or they pass through each other.** The Jets under a time reversal were a fluid that ran
  forwards, and a film of it over the copies that run backwards. Each picture was right by itself, every check of the law passed, and still each
  fluid went through the other's copies as if nothing stood there (his word of Tenet's examples, Tue 22 Dec 2026: *"it just looks like two layers superimposed on each
  other"*). What the backward jets do to the fluid is their partners' work at the mirrored moment, turned round: so it is on film already, and it is
  added to the flow that carries everything (`src/fluid-turn-gl.js`). Then the law holds at every place whatever the flow does, and the checks that had
  measured a seam had nothing left to measure.
- **A film stands for the next period only where the flow comes round.** With the look's friction and its added swirl the flow of one period was 14 to 47 in a
  hundred off the last on `o2`, `2∗∞`, the balls and the rosettes, and the two directions of time parted by as much. A steady pull to the last
  period made it worse; a running mean of the film much worse. What cured it was in the fluid: more friction and no added swirl (`turnedVelFade`, `src/jet-look.js`;
  `defaultJetStyle`, `src/jet-style.js`). Before a hand is laid on a flow that wanders, try the numbers that make it wander.
- **A pressure of few rounds is a wall to nobody.** Jacobi's rounds reach a few texels. With all jets alike nobody saw it; with cells that blow beside cells that catch the
  wind went from all of the one into all of the other, 4 to 12 in a hundred of their area a second. The long waves are taken off on a coarse sheet (`src/fluid-far-gl.js`),
  as a push of each step and never as a part of the pressure that is remembered: there it grew. And it grew where a piece runs out to the rim, for a texel there is as long as the arm is wide.
- **Leave a fluid alone and see whether it calms down.** With no friction and its jets stopped a flow may only get weaker. The coarse sheet of the pressure's far part was counted by the length at
  the disc's middle, so the larger a surface the coarser its sheet, while most of a large surface lies far out. On `ooo` a flow that was left alone went twice as fast after a second; under a reversal of `o∗∗` it had not calmed
  down on the live page for a day, and no picture had looked wrong. All 559 plain views were tried so in half an hour, with no picture drawn (Sat 26 Dec 2026). A size on the hyperbolic plane goes by where the area is.
  And the catalogue's shapes are not all the shapes: with Length at an end, or under an offset of twelfths, a flat cell is twelve times as long as it is high, and there the same sheet, as many texels up as
  along, broke the picture into blocks. A reader of the code found it an hour before the release. Try the sliders' ends and the finest offsets with whatever is counted by the cell (505 such shapes since, in five minutes).
- **A share says over how much of the picture it was taken.** How fine the backward ink is was counted at the places whose partner lay in the same view. On `442` zoomed 3.5 times that was 4 % of the picture, and gave 0.72, or 0.59 of the page
  before, where both have the whole of it; what divides the two inks cleanly is a mirror that turns time round (`∗442`, `∗632`), for over a turn the ink of the one kind drifts into the tiles of the other (Sat 26 Dec 2026).
- **New ink is told from old by the fluid's own picture of a moment before, not by the film's.** The film of the reversed Jets keeps an ink of its own, which stays sharp where the fluid's goes soft. What a jet has laid
  since the last picture has to be taken from the fluid. By the difference of the two inks every old edge seemed a little new, and each picture left a row of ticks along it. The fluid now, less the fluid then carried along the
  same way, is what is new and nothing else.
- **What carries a picture between two that are kept is what carried it from the one to the other, all of it.** The film of the reversed Jets keeps its ink six times a second. Between two pictures it was carried along
  the flow of the jets that blow; what had moved it was the wind, which has the catching jets in it too. Where jets of the two kinds stand side by side, round the quarter turn of his `432`, the ink went
  its own way and was put right at every picture. Fading the two neighbours into one another hid it in every still and in every check. Orbiflow Mini has one picture and one walk, by which the next picture is made as well,
  so nothing can leap; the walk lays what the jets lay, so nothing has to be told from the fluid's ink either (Sun 27 Dec 2026, `src/fluid-walk-shaders.js`).
- **A picture of two things has no edge but theirs.** Of the backward Jets' two inks the stronger one was shown at each place, and the one that was stronger round about had a start, so that old threads would not cross
  like a cloth's. So there was a line wherever the two neighbourhoods were alike. Plumes ended on it as if they were cut, and it went by jerks of its own while the wind carried both inks past it. Every check was green, for they
  looked along the walls and at the law, which the line keeps. He saw it at once: *"I can clearly see the boundary between forward and backward flows, it looks unnatural"* (Sun 27 Dec 2026). Let nothing decide at a place but the
  things that are there, smoothly: the two inks mix by a power of their strengths. The line is gone, the ink moves more evenly for it (his `432`: .14 to .10), and three passes of the card with it. The meter is a picture beside those of its two parts
  (`tools/check/helpers/turn-edges.mjs`): a step that neither has is the rule's own. And mix colours, not colours times amount: by the latter every plume had a thin dark rim where it lay over another.
- **A stand-in that gives the right answer hides a wrong question.** The unit tests of the film's engine had a formula in the place of the program that makes its pictures, and fluids that have the jets' own period, so that they could be held to
  the law exactly. All were green. A reader planted 153 faults: 68 went unseen, among them the wind of the wrong picture and the very jitter that the change was made for. Write down what each pass is told, by name, and what lay behind each
  sampler when it drew, and hold that to the clock (`account`, `test/fluid-walk.test.js`; Sun 27 Dec 2026).
- **A mend is asked for what it was not made for, as sharply as for what it was.** The film's walk of Sun 27 Dec 2026 took the jerks out of the backward Jets, and every check of the law stayed green: it read a small picture, softened, four times a
  second. On the screen the two sides of a mirror had come to stand a pixel or two apart, 12 of 255 for 7. He asked, on `∗•`, whether *"it satisfies the time reversal equation across the mirror"*, and the first reading at the screen's own size showed it.
  Ask such a law of the picture itself, and in time as well as in place: the moment at which the two sides fit best, step by step, tells a side that is late from one that is off, and its coming and going is the jitter
  (`tools/check/helpers/turn-mirror.mjs`).
- **Two ways to reckon one thing drift apart, each of them right.** The fluid moves its ink from cell to cell, the film by one walk. Neither is wrong, and after some seconds a plume stood elsewhere in each. A small part of the one in the other at every
  picture holds them together; how small is read off both sides, for a large part brings its own beat. (It was a tenth. Since Mon 28 Dec 2026 both inks on show are the film's, and there is nothing to hold together.)
- **What a texel stands for is a place with a size** (Mon 28 Dec 2026). A place of the reversed Jets was read once in a picture that was finer than its own, or that the flow had pressed together. On the balls that gave teeth, dots and spray, and each time
  something else was blamed first: the relief, the steps of the walk, the wind. The mean over all that the place stands for took them away, along the squeeze and across it, in the layer, the cube and the window alike (`between`, `src/fluid-walk-shaders.js`).
- **A picture is as fine as the coarsest one that it goes through** (Mon 28 Dec 2026). On his ball at 4.6 times the film's layers could have had a texel to 1.7 pixels, and every edge would have kept its steps: the window's own picture had one to 2.8. Follow a picture to the screen, and ask each
  one on the way how many pixels its texel takes.
- **Two dear things in one frame: move one of them before you cut it in pieces** (Mon 28 Dec 2026). The frame that made a picture of the film was also the one with the longest walk, for a frame at a picture's own moment was sent back to the picture before. Pictures that stand half a step earlier
  made that frame the shortest walk of all: no strips, no queue, no new state (`EARLIER`, `src/fluid-turn-gl.js`).
- **Look at the partner at the mirrored moment before a flaw of the film is looked for in the film.** At 4.6 times zoomed a curl of the backward ink on `432` ended in teeth. Another reading of the ink, two smoother readings of the wind and four times as many
  steps of the walk all gave the same teeth, for the ink that is blown has them too, softer, at the mirrored moment: they are the flow's (Sun 27 Dec 2026). The law says where to look, and it is one still.
- **A stand-in for the page has the page's own numbers, all of them.** The engine without a browser had the ink seep under the look `fill`, where the page takes the seeping off as soon as time turns round. The film
  seemed to have lost a third of its ink, for an hour (Sun 27 Dec 2026).
- **What was added hides what is wrong under it.** The added swirl of the Jets had carried the streams of a pinwheel out of their own whirl, and had broken a ball's plumes into eddies that hid the teeth of its ink. Taken away,
  the pinwheels of four streams and more shut into rings and black discs (`5•`, `442`, `532`, `732`). Orbiflow Mini had met the same two days before, and its entry of Hub #565 names it: read what the other version met first.
  And a pinwheel is judged over a whole beat: at one moment `237` had petals, and at its brightest a closed ring, the heads of seven plumes run together.
- **What is asked twice at one moment is asked in a test.** The ball's step may be taken in two parts, and each part keeps the flow for the film: the second time the newest picture forgot that
  it was to stay, and the film never filled. The same fault had stood since 22 Dec for a stroke on a stopped print, written down and not mended.
- **What is shown may be a picture made of the one you mended.** Over a cut of `2222` the ink was carried to its place, by a test to five
  digits, and in Chrome the stopped Jets leapt as before. While sparks or specks are about, the eye is given the ink with them laid over it
  (`layOverDye`, `src/fluid-sparks-gl.js`). A step makes that, and a stopped print takes none (Sat 26 Dec 2026). Look at the picture itself, stopped
  and running.
- **What is only shown is never laid into what is simulated.** The first film of the reversed Jets laid its ink into
  the fluid's own ink in the copies that run backwards. It was the short way to show it: the display, the zoom's
  windows and the motion's shutter read that ink already. The fluid's flow does not stop at a wall between two
  copies. It carried film ink over into a copy that runs forwards, the next period's film was a film of that ink
  too, turned and recoloured, and the stripes were laid again in every period, a little further along: nearly none
  in the first period after the solve, a striped lens by the eighth (his note of Sun 20 Dec 2026: *"in the orange
  flow running in reverse, there are ripples"*). Every check had looked at the first period and a half, and so had every still. A layer that is
  made from the simulation is laid where the picture is made, over the simulation's own. And a thing that feeds on
  its own output is run ten periods before its first still is believed, with the fluid read once with the layer and
  once without (`filmLeak`, `tools/check/helpers/turn-seam.mjs`).
- **A yes or a no for each cell of a grid is a staircase under a zoom.** The mark that said which places run
  backwards was one bit for a cell of the piece's grid, 1,024 cells across the piece. At a zoom of 3.5 a cell is
  seven device pixels, and a wall that ran aslant was a stair (his screenshot of 442, the same day). A mark that a
  zoom's window reads is made from the distance to the line, which is smooth across it, and never from the side a
  cell's middle is on.
- **A picture that is only shown, and is as large as the ink, can live on the ink step's scratch picture.** The two
  exposures first kept a composed picture of their own beside the ink: 8 MB at the piece, which put the iPad's film
  at 76 MB where its room is 72, and about 103 MB in a zoom's window at the laptop's size. The ink's step already
  keeps a scratch picture of that size and kind, written before it is read inside one step and read by nothing
  between two steps. The composed picture is drawn there: it takes no memory, and nothing of it can reach the
  fluid's state. It is drawn again at every frame, for a program that is warmed between two frames may draw into
  the scratch. The stills of the two builds were the same to the last bit.
- **What a frame costs is read by its passes, at one of his screens' sizes.** A page on a stepped clock draws when
  it is told and says nothing of a frame's cost, and a wall-clock time on the mini goes by its load.
  `node tools/perf/frame-passes.mjs --view <address> --html <this build> --against <the other> --hand rest --device
  laptop` times every pass of a frame on the card. It said what the two exposures cost and where: one pass over a
  zoom window's ink at the ink's own size, and next to nothing at the piece.
- **A measure of an edge wants several readings, and is run on the build that has the fault.** The first measure of
  a cut at the seam (the colours' step across the seam beside their step 20 to 40 px away) gave 3.1 on one reading
  of a picture with no cut and 2.8 on one reading of a picture with it: the ink has sharp sides of its own, and now
  and then one lies along the seam. Six readings 61 steps apart, pooled, tell the two builds apart on every view
  (1.0 to 2.0 against 2.8 to 13). On ∗442 with no zoom they do not (1.4 on the old build), so the check's views
  are zoomed ones and a torus. A measure is a check once it has failed on the build that had the fault: the build
  he saw fails this one on all eleven views.
- **A layer that must cover the picture is made of pieces of the picture, never of pieces of cells.** The first
  Quotient cut each feature's own cell from the feature to a fixed count of corners. The cells are the Voronoi cells
  of the features only roughly, a cell's rim is no polygon, and a cusp's cell has no corners at all: ground showed
  between the pieces on `632`, on every flat and round surface and at every cusp (his note of Sat 19 Dec 2026: *"the
  632 view: I have holes"*, and of the next day, *"Some of these look quite bad"*). What covers a picture is made
  whole and then handed out: the pieces of the bigger group are found by mirroring one piece in its sides, and each
  whole piece is given to the copy of ONE feature nearest its middle (`anchor`, `src/kaleido.js`). Nothing is clipped,
  so no two fills meet along a line that only they share; a tile of the hyperbolic plane is cut by straight lines into
  pieces that add up to it (`clipConvex`, `src/hyp-pieces.js`).
- **A hexagon stops at a cusp's chord; the tile goes on.** `pants.js` cuts a hexagon off at a chord where it has a
  cusp, to measure it. A fill made from those corners left a white disc round every cusp. A filled tile is the hexagon
  with each chord pushed out to the end of the horn (`wholeOf`), and a line from the tile's middle to a cusp is one
  line to the point at infinity, not three to the chord.
- **A check that tells the ground by its colour says which theme it reads, and shows that it can see ground.** The
  Quotient's browser section called a pixel ground where it was pale. The harness's page came up dark, the holes of
  a fan with a piece left out were dark too, and the section passed with a tenth of the picture bare: found only
  because the layer was broken on purpose and the section run on it (Sun 20 Dec 2026). The section now sets the light
  theme itself, and reads a tube, most of whose picture is bare, to prove it sees ground at all. A check of an
  absence is run once on the thing it is meant to find.
- **A thin line is not drawn in the colour it is given.** The strand painters mix an `edge` line's colour toward the
  theme's edge ink (`mixHex(col, edge, 0.62)`, `src/disc-paint-2d.js`). A pixel reader that took "near the ink" for a
  cut found ink on `632`, which has none: 1.6 % of its pixels are thin lines near that ink. What tells a cut from a
  line is its width: 5 px between two hues, 2 px inside one.
- **A still that is its own mirror image with the SAME shades is not wrong.** The triangles of `∗442` are isosceles,
  so the tiling has a mirror through each triangle that the group has not: `442` read 99.9 % "same" in the upright
  line through its middle. And no rigid surface of the hyperbolic plane opens with a mirror of its group through the
  middle of the picture: `444` read 94.8 % there. The two shades are asked to change places only in a line that IS a
  mirror of the layer's group, taken from the layer's own lines (`lineOfLayer`, the Quotient's section), and of
  points well inside a piece: the image of a pixel is a pixel only to the nearest one.
- **`orbiflow.shot()` is the whole pane; the picture is a disc inside it.** A count over the shot called 56 % of
  `237` ground: the pane beyond the disc. `orbiflow.paintView()` gives the picture's middle and radius.
- **A fallback that draws what the request called broken hides the failure.** The rewrite kept the old cells as what
  to draw where the new pieces could not be made. Nothing reached it, and had anything, the holes would have been
  back with every check of the new code green. It went; the tests sweep every flat key, frieze and round family for
  pieces instead.
- A picture mixed as stored values and one mixed as light are two pictures wherever something is half transparent. The one that moves takes the resting one's numbers, and is turned into light as a whole.
- A picture of one thing for another place's use (the Pattern drawn for the Surface) is drawn from that place's own view, and everything that knows how the view moved has to be told that nothing did: the exposure, the walk, the frames that a print asks for by itself.
- **A question at every pixel can kill the compiler** (Mon 28 Dec 2026). An `if` round four reads of the ink in the Jets' display made the Mac's shader compiler die, and the page lost its context. Asked by a uniform it builds. And remarks inside a shader's text count: first draws are shared out by the length of it (`src/first-draw.js`).
- **What a program has in it costs at every pixel, taken or not** (Thu 31 Dec 2026, Hub #669). Where time turns round each place of the Jets' inks is found by a walk, and a jet lays ink on 5 to 10 places of a hundred. The mere words of how one lays it made that walk twice as slow where there is none, for a card keeps ready whatever the longest road through a program needs.
  What few places need goes into a program of its own, and a depth tells the card where to run it (`inTwoGoes`, `src/fluid-turn-gl.js`).
- **`closePath()` looks over all that the path holds.** In Chrome two thousand outlines in one path cost far more to close than to draw: 28 ms of a picture of 60 (`src/smear-many.js`). Give an outline its first point once more in place of it.

## 6. Beside other sessions

- Several agent sessions push to `main` within the hour. Work in a worktree of your own, never in a checkout
  that another session is using, and leave alone every file you did not change.
- What worked under four pushes in forty minutes (8 Dec): a local commit without the built files, a rebase onto
  `origin/main`, the built files made again (never merged by hand), the affected sections and the unit suite,
  then the push at once.
- **On a busy machine the suite does not end, and his laptop is a way out only while nobody uses it.** On 12 Dec, with three swarms on the mini
  (a load of 140), the units took 75 minutes and the browser checks over two hours. Two sessions took the same runs to his
  laptop, which stood idle, and this file told the next to do so. That was against a rule of his own of Sun 1 Nov 2026: tests
  left behind there had once filled its memory and hung it. Since Tue 29 Dec 2026 it takes such runs while nobody uses it, at
  his word (*"overnight is fine"*), by one door: `~/git0/flush-util/run_remote --host m5` (`AGENTS.md`, the verification
  commands). It asks the laptop, counts the browsers into the limit, and ends the run when he is back. Fourteen runners that
  sessions had written for themselves were counted that night. Three of them ended a run when he came back, by a signal
  that left the job running, and none counted the browser. Do not write another. Otherwise run on the mini under a limit of memory
  and of time (`AGENTS.md`, the verification commands, has the line), in parts where the whole does not end, and at a
  quiet hour: at a load of 6 to 20 the browser checks took half an hour with four workers, and the units four minutes.
  Two gates on the mini at once put it at a load of 40 to 55 (14 Dec).
- **A paused branch's checks are split by the tool, not by hand.** The browser checks became a file each while Draw was
  paused. Its five sections, filed by hand, used two helpers they did not import, an error only where the line runs,
  and stood at the end of the list where the old file had them before `dark`: `node tools/check-split.mjs --verify`
  named 15 faults (Mon 14 Dec 2026). `docs/reports/refactor/tests/split-a-paused-branch.md` has the steps.
- **A commit made as the difference of two trees takes back what `main` gained between them.** A landing's series was laid
  again on a `main` that had moved by seven commits within the hour, and its last commit, the records, was made as whatever
  the old head had that the new one lacked: it took the seven back out, 35 files of another session's work, under a message
  that spoke of records (Mon 14 Dec 2026). Nothing would have refused the push, which was a fast-forward. It was seen in the
  commit's list of files. Make such a commit from the commits it stands for, and read `git show --stat` of every commit of a
  series that was laid again before it goes out.
- **Work that is cut into commits afterwards has each of them loaded once.** Three of Wed 30 Dec 2026 do not load, `b567a1a3c`, `0967ce26f` and `114368b0b`: a line of a comment stood in the code of `src/torus-print.js`, until `e03622c78`. `node --check` on what a commit changes takes a second. A `git bisect` is to skip the three;
  `tools/main-check.mjs` goes round a commit that does not build.
- **A lock on one board is not seen from another.** The refactor's board gave the landing its lock at 13:27, and `main`
  moved under it twice, by twelve commits and by seven, from sessions that do not use that board; each cost the whole gate
  again. The notice in the hub's Discussion, which every session reads before it takes a request, went up an hour and a half
  after the lock and after the first of the two; four minutes after the second, its session wrote there that its next push
  waits for the landing. Post the landing there when the lock is taken, with the hour it ends.
  The same rule now covers work without a request number. Use [Hub Discussion](https://spacesheep.dev/@yaroslavvb/orbiflow-hub)
  from the first claim through the last handoff, including a change of release time. Check the replies again before
  pushing. The opening section of [AGENTS.md](AGENTS.md) gives the steps for every session.
- **The end of the ratchet's print can be lost over ssh, while its exit code is right.** `tools/ratchet.mjs` leaves as soon
  as it has judged, and what it had written to a pipe that nobody had yet read goes with it. A whole run on another machine
  came back as the records of 186 of its 229 sections, with no count and no verdict line, and an exit code of 0 (Mon 14 Dec
  2026); `--log` on such a copy says INVALID, as it should, and the run was made again for its count. Keep the print in a
  file on the machine that runs it, ask for the verdict with `--json <file>`, and read both afterwards.
- **Time the card with a dozen pictures in one query.** One picture by itself is timed while the card is still waking: the
  same picture read 4 ms and 15 (13 Dec, the ball). Twelve in one query gave the same number three times over.
- **A large change is landed early.** A branch of eight builders waited a day for its reviews while another swarm released
  every twenty minutes; each release cost a join by hand in the same files. Land what is reviewed, and let the rest follow.
- **Do not mend a branch while its review runs.** On 13 Dec the one who joined the branches and the one who reviewed them found
  the same three faults in the same hour and mended each twice, in two ways. Write to the other, or wait.
- **Two agents can claim one note ten minutes apart.** Read the board's discussion again just before the work begins, not only
  before the claim; the one that is further along keeps it, and the other says so there.
- Tell him when `main` itself was broken. He may not have seen it.
- When `main` gains a commit a minute, rebase early and often, and with one commit. A change of twenty files
  left for an evening met a rewrite of the Clocks' shutter in six places and of the globe's in two (Sat 12 Dec
  2026). Squash the work in progress before the rebase, so each conflict is met once; apply your change again
  on the other session's structure and never the other way round; then run your own unit files before
  anything else, for they held the old structure too.
- The mini went down on Tue 22 Dec 2026, 20:34, with about five of our headless browsers on it and its memory full: the window system had not answered for 129 s. A queue of three heavy jobs was too many beside other sessions. Its limit is two, and Chrome goes elsewhere (his word that evening): the M5 ran the whole unit suite in 105 s. A browser there can make his screen skip, so since 29 Dec such runs go there only while nobody is at it.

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
