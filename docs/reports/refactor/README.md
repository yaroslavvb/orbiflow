# The refactor: where it stands, and how to go on

Begun Sun 13 Dec 2026. This page is the hand-over: a session that is told "continue the refactor" starts here.
It is kept current at every landing; the last section says when it was last true.

## What he asked

> start the refactoring to simplify future work. The 706 places to decide how to draw frame is too much. It needs to
> be centralized, and the contexting needs to be reduced significantly. (12:06)

> the main purpose of this session is to do a major refactoring so that the future changes are easier to do ... make
> the code base much, much simpler, centralized, so that the work on performance can be done much easier. Both
> performance work and the telemetry logging ... the main focus here is to refactor things without changing
> functionality. (13:07)

> Anything that can be done after refactoring should be put away, should be paused. (13:07)

> feel free to simplify the testing: the test set has grown significantly, some of it may be testing functionality
> that's no longer needed, and maybe the test can be consolidated. I want testing to be more modular so that I can do
> more work while running a smaller part of the test suite. (13:13)

So the rule of every step: **nothing the page does changes**. No picture, no count, no number in an episode, no
timing rule. A fault or a speed-up found on the way is written down and left:
[`../fixes-that-wait/`](../fixes-that-wait/README.md) holds the 78 found on the first day. The other sessions were paused at
his word while this lands; their work waits on branches (the Orbiflow Hub's Log, Sun 13 Dec, has each one's notes).

## The idea

Why it is needed, with the counts: [`../skips-ghosts-refactors/`](../skips-ghosts-refactors/report.md) (sections 3 to
5). In short: how a frame is drawn was decided in about 700 scattered places that ask which print, which chart or
which device it is, so every fix moved a border no tool could list. The refactor moves those decisions into pure
modules, `src/plan-*.js` and `src/device-profile.js` (**the plan**), which tools can list and compare; the engines
carry a plan out and decide nothing; the meters read one report of each frame. Three kinds of step, each proven:

| Kind of step | What it does | Its proof |
|---|---|---|
| a move | decision lines leave an engine word for word and become a pure function of the plan | a twin (the old lines, cut from git, beside the new function over a grid of inputs), spoilings, golden frames |
| a take-out | code nothing reaches goes; what is written twice becomes one | the unit suite, the built page, golden frames where code that draws is touched |
| a tool | the census, the frames, the tape, the listing | its own tests, seen to fail on spoiled copies |

A review of the campaign's first hours, by another session of his that afternoon:
[`../refactor-and-reuse/`](../refactor-and-reuse/index.html). Taken from it at once: the GL tape's cells must reach
every valid pair of their inputs (its first sample reached 59%; a Microsoft PICT schedule reaches all), and the test
runner is to get a registry of sections with permanent ids. Kept for after the refactor: Earcut for the fill meshes,
`webgl-memory` for the counting of textures.

## The proofs, and their commands

- **The census**: `node tools/by-case.mjs` counts the places in `src/` that ask which print, chart or device it is.
  The engines held 706 on the first morning; `test/by-case.test.js` refuses a file that holds more than
  `test/by-case-baseline.json` allows (275 since Mon 21 Dec 2026; 289 after centralizing the half-plane check; 546 after the first four; 659 after the pattern's plan), and the plan's own files are judged
  against no one. `--why <file>` lists a file's places; `--tighten` lowers the baseline after a move. A place that
  only moved between two engine files is told from a new one (git is asked which lines left), and `--deal` deals the
  baseline again after such a move: no kind's sum may rise. Only the integrator tightens or deals; a lane never
  commits the baseline. The files the build writes itself are not counted.
- **Golden frames**: `node tools/golden-frames.mjs --against <commit> --class desktop|tablet|phone|phone-mid|phone-low`
  builds that commit and the tree you stand in, asks BOTH pages what there is to play (the prints listed, the charts
  stepped through, whether a cut gives sliders: a difference ends the run, for no frame could tell it), plays the same
  cells (a surface in a chart in a print under one motion) on a stepped clock in headless Chrome, and compares every
  frame. `--sample` is 39 cells; `--full` 382 cells and 25,488 frames, about eleven minutes a class on the mini with
  four browsers. "No frame differs", in all five classes, is what lets a change of `src/` onto main. It is Chromium
  with a card that says a class's name: not his devices. `phone-mid` is his Pixel 9 as it reports itself, and each
  class is held to the levels its governor may take.
  The page's 2D canvases are drawn in software there. On the graphics card a path came out a fraction of a pixel off
  in some runs of a busy machine, so one build differed from itself (one cell of 382 at a load of 27, three or four of
  91 near 200); in software, 1,528 cells recorded twice at once at loads of 100 to 540 had none differ. The price: a
  change of WHICH rasterizer a 2D canvas gets on a device is not seen. A lane that touches how a canvas is made runs
  `--card-2d` as a second opinion, and reads a small DIFF there twice.
- **The device rows and the plan's own tools** (step 0, on main): `tools/plan-space.mjs` lists every lever over the
  eighteen device rows and the levels; `tools/lib/plan-proof.mjs` is the twin a move owes (the old lines cut from
  git beside the new function over a grid, with a watch on what each reads), and its head is the page a lever lane
  follows step by step; `tools/plan-mutate.mjs` spoils a plan one sign at a time and runs the lane's test on each
  copy; `test/plan-rules.test.js` holds every `src/plan-*.js` to purity.
- **The GL tape** (on main): `node tools/plan-tape.mjs --base <commit>` plays the fluid family and the Clocks in Node
  on a recording stand-in for WebGL2, 3,381 cells: every valid pair of device row, level, view, motion, print and
  theme, the governor driven as the page drives it; it compares the commands. A minute with eight processes, six on
  the mini with one. It is the proof of a lever lane beside golden frames; the pane's painters through `disc.draw`
  and `gl3.js` are not on it. Main against the morning's commit: every cell the same.
- **`npm run t`** (on main): the tests a change touches: its unit files, the browser sections of its areas, a smoke
  tier of 17 sections, and everything when a shared or unknown file changed. `node tools/test-for.mjs --dry` says
  what it would run and what it leaves out. Anything less than everything is partial: the whole gate still stands
  before a build is stamped. A new file under `src/` needs its line in `tools/test-areas.json` (the integrator adds
  it), and a new browser section its line there too.
- **The tapes the designs ask for** (steps 10 to 12), each a tool that changes no line of `src/`: the meters' tape
  (every call into the meters and the logger, replayed in Node), the pane's tape (the real `createDisc` on recording
  stand-ins), the page's tape (the loop in Node: every read and write of state, in order), and a mover of state with
  a census that may only fall.
- **The whole page in Node** (Mon 21 Dec): `node tools/page-twin.mjs --against <commit>` runs the built page whole on a
  stand-in for the browser, beside the build of another commit, under the same hand, and compares every call of the card,
  every write to the page and every word it says: thirteen walks in about a minute, or with `--full` all of them, fifty
  addresses under a seeded hand and some ninety tours of single parts, in about ten. It is what a change of the page's parts owes
  first: no browser, no graphics card. What it does not see: pixels, the real layout, time.
- **The gate**, before a build is stamped: the unit suite (`node --test`) and the whole browser ratchet
  (`node tools/ratchet.mjs`), no failure that `test/check-baseline.json` does not name.

## The steps, and where each stands

| | Step | Stands | Where |
|---|---|---|---|
| 1 | The census and its ratchet | **on main** | `tools/by-case.mjs`, `test/by-case.test.js` |
| 2 | One device profile: the two detectors and the classifier in one module, word for word | **on main** | `src/device-profile.js`; `src/governor.js` and `src/fluid-gl-programs.js` give the old names out |
| 3 | Golden frames | **on main**, mended after its review (software 2D canvases, both pages' plans, a fifth class) | `tools/golden-frames.mjs`, `tools/lib/golden.mjs` |
| 4 | The pattern's frame plan: every condition of `draw2` is a stage of one pure module (21 stages), and `draw2` carries the plan out | **on main** | `src/plan-pattern.js`, `src/page-loop.js`, `test/plan-pattern.test.js` (the old `draw2` beside the new over 185,000 combinations; 8.6 million in its deep run) |
| 5 | Step 0 of the levers: device views and rows, the seam `ctx.dev` in the fluid's engine, `plan-space`, `plan-proof`, `plan-mutate` | **on main** | `src/device-profile.js`, `src/fluid-gl.js` (the seam), `tools/lib/plan-proof.mjs` (its head is the lane's page) |
| 6 | The GL tape: the engines in Node on a recording stand-in for WebGL2, the same commands before and after | **on main** | `tools/plan-tape.mjs`, `tools/lib/tape-*.mjs` |
| 7 | The levers: the fluid family's and the governor's decisions by device and level, seven lanes side by side, then the old fields out | all seven lanes **on main**: 124 levers in `src/plan-fluid.js`, `plan-fluid-step.js`, `plan-fluid-render.js`, `plan-fluid-sphere.js`, `plan-fluid-parts.js`, `plan-fluid-loop.js`, `plan-governor.js`. Lane Z is **on main** too (the ninth landing): the child engines take the parent's view, and the twentieth batch removed four redundant fields and reduced the count of decisions outside the plans to 302. Its wave 3a is **on main** too (the seventeenth landing): one name for the class, and rows by trait and level, in six plan files, no cell moved. Left: the render's share of 3a after Hub #140, and wave 3's later items: item 2 (one plan call an entry) and item 4 (the dead cells out) | [`design/levers-spec.md`](design/levers-spec.md) |
| 8 | Take-outs, first wave: twelve lanes of code nothing reaches or written twice | **on main**, all twelve | [`take-outs/lanes.md`](take-outs/lanes.md) |
| 9 | Take-outs, second wave: eight lanes, about 2,200 lines, after the levers | **all eight lanes on main** (the tenth and twelfth landings, Mon 14 Dec, and the thirteenth, Tue 15 Dec), and the Ripples' step 3 (sw-33) too (the fifteenth landing): the wave is whole | the same file, section 4; the wave's brief, `tasks/takeout2.task.md` in the campaign's folder |
| 10 | Telemetry and the meters: one report of each frame (`frame-report.js`), the host's feed of the meters as a module that runs in Node (`meters.js`), one row for each field of an episode (`episode-fields.js`) | **specified**: ten lanes in five waves. The first wave, which changes no line of `src/`, is **on main**: the episode pinned byte for byte, and the meters' tape (`tools/meter-tape.mjs`, the seventh landing). The twentieth batch moved GPU sampling, cumulative counters and per-episode summaries into a separate module. The host's readers are files of one subject each since Mon 21 Dec (`frame-travel.js`, `pattern-ghost.js`, `surface-ghost.js`, `pattern-quality.js`, `surface-quality.js`, `scene-meters.js`), and an episode's sums have one list of names in `episode-fields.js`. The one report of each frame is still to come. | [`design/spec-meters.md`](design/spec-meters.md) |
| 11 | The page's state as sealed records, handed whole to the page's parts | **done** (Mon 21 Dec): the storage moved. `src/page-state.js` writes the state once, seven sealed records (`view`, `choice`, `print`, `hand`, `figure`, `layout`, `pane`) with a word on each field; `src/page.js` is the list of the page's parts (275 lines, from 3,423), and a part is a file `src/page-<name>.js` that takes `{ page, ask, parts, dom }`. `test/page-parts.test.js` holds every name one part asks of another. The mover and its census (`tools/state-move.mjs`, `tools/state-census.mjs`) had done their work and are gone; git has them at `9b665006` | [`src/README.md`](https://github.com/yaroslavvb/orbiflow/blob/main/src/README.md); the design: [`design/spec-state.md`](design/spec-state.md) |
| 12 | The painters: `D.draw` cut into its four worlds, the painters as rows of one table, every choosing condition in `plan-pane.js` | **P1 on main** (the fourteenth landing, Tue 15 Dec): `D.draw` is its head and four calls, and the record of what was drawn is `src/pane-report.js`; the pane's tape (`tools/pane-tape.mjs`) is on main (the eighth landing); the Clocks' row is **on main** (the eighteenth landing), called by nothing until P3; P2 steps 0–3 landed in the nineteenth batch. The registry dispatches the four worlds. Step 4 stays with P3 so Draw and Clocks keep their order | [`design/spec-painters.md`](design/spec-painters.md) |
| 13 | The tests: one map of areas, a selector that runs what a change touches (`npm run t`), `tools/check.mjs` split into area folders, then the cuts | **inventoried and specified**; the first wave is **on main**: `npm run t`, permanent section ids, the text tests of the fluid's engines turned into tests of behaviour, the episode pinned byte for byte, 23 unit files merged, 4 slow ones split. Of the second wave, **the split is on main** (the fifth landing, by the second session): `tools/check.mjs` is a 1,025-line entry, and `tools/check/` holds its harness, 40 helpers, 217 section files in 11 area folders and the registry; `tools/check-split.mjs` makes the split from any `tools/check.mjs` of that form; the selector reads it. Its proof, `check-split --verify`, is on main (the eighth landing), with the steps for a paused branch that edits the old file: [`tests/split-a-paused-branch.md`](tests/split-a-paused-branch.md). Of the shared stand-ins, `test/_dom.js` is **on main** (the eighteenth landing): one swap of the page's globals and one fake canvas, taken by five unit files, each canvas its old copy member for member; the dashboard's stand-in waits, as its test changes daily. The count of whether `t` was enough is **on main** (the eleventh landing) | [`tests/spec-tests.md`](tests/spec-tests.md) |
| 14 | The telemetry database is for what people did (his word of 16:05 the same day): no driven browser may reach the collector | **on main**, its three holes closed (the fourteenth landing); and its third round (the sixteenth landing); the fourth round landed in the nineteenth batch. Guarded Node fetches return redirects for a fresh destination check | `tools/lib/playwright.mjs`, `test/collector-guard.test.js`, `collector/README.md`; `AGENTS.md`, "His notes and the telemetry"; `REQUESTS.md`, the entry of 16:05 |

The readers' inventories of every decision site (1,102 sites in ten groups: what each decides, when, from which
inputs) are in `inventory/` beside this page (ten JSON files): a lane's sites are its files' rows there.

**The tests, in numbers** (the spec's estimates, from an inventory of every unit file and every browser section:
`tests/unit-files.jsonl`, `tests/sections.jsonl`, `tests/harness.md` beside this page). Unit files 262 to 241, their
run from 336 s of file time to about 285; browser sections 220 to 202, their time from 5,731 s to about 3,690; the
whole gate on the batch machine from 18 minutes to about 12. The larger gain is the selector: in a replay of main's
last 267 commits, 43 % needed no browser at all, and the median commit runs 21 % of today's section time. Its rules:
a test never changes in the same window as the code it guards; the 17 sections named in the baseline are not
touched; no set of cases is cut without his word; golden frames are not a lasting check of his rules.

## How to go on

1. Read this page and [AGENTS.md](../../../AGENTS.md). Check **Discussion** in the
   [Orbiflow Hub](https://spacesheep.dev/@yaroslavvb/orbiflow-hub) before starting a lane. Record its owner, files
   and branch there, including any helpers. Fetch and see what moved on main. Keep the same thread current when
   sharing a test machine, reserving a push or changing its time. Reread Discussion before pushing, then post the
   result and release the slot there. The campaign log records the details for the refactor team.
2. The campaign's working folder is on the mini: `~/work/orbiflow-refactor/`. Its `CAMPAIGN.md` is the integrator's
   own log (what ran last, what each agent left); `tasks/` holds the brief of every lane (`COMMON.md` is the rules
   every agent gets), `workflows/` the scripts that run them, `reports/` what each agent wrote as it worked, and the
   helpers that send a commit to the batch machine and run a capped command there. The work branches are in the
   mini's clone, `~/git/orbiflow`; the integration branch is `claude/frame-plan`, in the worktree
   `~/git/orbiflow-frame-plan`.
3. A step lands like this: its branch onto `claude/frame-plan`; the unit suite; golden frames against `origin/main`
   in the four classes where `src/` changed; the whole ratchet before a stamp; then main, `npm run build`, the stamp,
   both hosts, `node tools/telemetry-hosts.mjs`; an entry in `REQUESTS.md`, a line in the Hub's Log, and this page's
   table.
4. Take the steps in the table's order where they wait for each other (5 before 7; 7 before 9), side by side where
   they share no file (7 and 8; 10 to 13 are designs until their specs stand).
5. An agent that does a step commits as it goes and writes its report as it goes: the first day's agents were all
   cut off at once when their account reached its limit, and only what was on disk survived.
6. Which model does what. The strongest model is for the integrator and for a lane that rewrites the frame's own
   code (steps 4 and 5 so far); readers, designs, tools, tests, take-outs and reviews run on the next one
   (`model: 'opus'` in a workflow's agent options). On the first day five agents on the strongest model took its week
   from 40 % to 67 % in eighty minutes.
7. The batch machines. His laptop, while he offers it, takes five of the lanes' heavy jobs at a time (golden frames,
   the ratchet, a whole unit suite, a tape): the helper that runs a command there makes the sixth wait its turn. With
   every lane's suites on it at once it stood at a load of 560 on 18 cores, and a unit suite of one minute had not
   ended in seventeen. It goes where he goes: it left the network for ten minutes in the middle of a landing's proofs.
   The mini then carries the heavy jobs two at a time, and a landing's own gate runs there: the whole unit suite in
   two minutes, the whole ratchet in thirty with four workers, a full class of golden frames in eleven.
8. Land in batches: several proven lanes onto the integration branch, one gate, one build, one stamp.

## What Monday 21 December did

His ask that noon: *"Apply refactoring fixes to simplify the main orbiflow app code and make it more maintainable."* Twenty-two
lanes over all of `src/` but the plan and the device code, each built by one agent and read by at least one other, with no
change of what the page does. What a reader finds since:

- **A map**, [`src/README.md`](https://github.com/yaroslavvb/orbiflow/blob/main/src/README.md): which file has what, where a change goes, which recorder proves it.
  `test/src-map.test.js` holds it to the files.
- **The page's own files** as step 11 above says. **One row a print** (`src/print-kinds.js`), and a table a geometry in
  `src/page-charts.js` for taking a chart.
- **The longest files are files of one subject each**: the loop, the scene, Play, the meters' host, the cards and keys, Time + Color's
  card, the fluid's engine with its painter, its windows and its shaders, the round pattern's renderer, the tiles' walk, the figure,
  Unfold and Zip it up, the Clocks and Draw.
  Functions of more than 200 lines of their own: 61, now 14. Files of more than 1,500 lines: 38, now 11.
- **Less stands twice**: runs of 50 tokens and more that a clone finder sees twice, 1,507, now 596. What two places
  work out differently was left twice; what of it a hand could feel or an eye could see is a table in
  [`../fixes-that-wait/found-while-simplifying.md`](../fixes-that-wait/found-while-simplifying.md) (section 11).
- `src/` without its generated files went from 196,353 to 193,045 lines, the page from 5,248,187 to 4,940,344 bytes; the
  census of cases ("which print, chart or device is it?") from 384 places to 275, under the 289 its baseline allowed, so its test passes again.
- **A chart's questions have a file as a print's have**: `src/chart-kinds.js` beside `src/print-kinds.js`, and `src/chart-ids.js` for the charts' numbers.

The faults that its lanes met are in that same file, none mended, each tried once more: the first of them freezes the tab. The
proofs it landed on are in `REQUESTS.md`, that day's entry.

**What is left, for who goes on:** the one report of each frame (step 10); the painters' last steps, with Draw and the Clocks
in the registry (step 12: `createDisc` is still one function of nearly 1,800 lines, its frame held word for word by the pane's
tape); the other factories that share one state too closely to be cut without a record of it: `createSkipLogger`,
`createChainGL`, `createStage3`, `attachPatternGestures`, `createFamous`; and the nine choices of [`../refactoring-blueprint/`](../refactoring-blueprint/), which wait on his word.

## Last true

As of Tuesday, 22 December 2026: steps 1 to 6, 8, 9, 11 and 14 are on main, and step 7 with all its lanes.

On Tuesday afternoon, 15 December 2026, steps 1–6, 8, 9 and 14 were on main. Step 14 includes the fourth round
of collector checks. Step 7 includes all seven device plans, the shared device views and the removal of four redundant
fields. The count of device, chart and print decisions outside the plans has fallen to 289.

Step 10 now separates GPU measurements from the logger. Step 11 has four groups of readers using shared page state.
Step 12 includes the four rendering paths, the Clocks painter and the registry through P2 step 3. Step 13 includes the
test selector, its coverage check, the split browser suite and the shared DOM test fixture.

The nineteenth batch matched all five pane recordings, 46 GL cases and 2,000 sampled frames across five Chromium
classes on the mini. The generator checks cover both sphere coordinate systems and the 2D fallback.

The twentieth batch matched 30 fresh browser recordings byte for byte across the same five classes.
All 3,567 graphics cases and 2,000 sampled frames matched the previous build. The GPU tests
compare both implementations after every sample and reset, including changes of source and delayed results.

In the twenty-first batch, the four state changes matched all 2,045 sampled frames over 30 recordings
in five simulated Chromium device classes on the mini. The 54 state checks passed and the 34 argument lists
still have their previous keys. The separate browser timing and Unfold changes fall outside that comparison.

Play, scene padding and the painter now use the same test for the upper half-plane. The change
matched all 1,020 sampled frames in 15 recordings across five simulated Chromium device classes.
The comparison isolated the chart change and excluded the separate print menu update.

The next telemetry task is the one report of each frame. The next painter tasks are recording
why a renderer declined a frame, using the registry in the test fixture and coordinating the Clocks and Draw callbacks.
The device plans can proceed independently. Reserve releases in Hub Discussion and share
a full test run on the mini across each batch.
