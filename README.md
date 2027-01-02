# Orbiflow

Explore surfaces using Conway's Orbifold notation.
- **GitHub Pages:** https://yaroslavvb.github.io/orbiflow/
- **How it was made:** https://yaroslavvb.github.io/orbiflow/making-of/
- **[Orbiflow Mini](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/)** is a from-scratch rewrite aimed to keep under 10,000 lines.

# For agents

(todo: add picture of unfolding of x)
(todo: add picture of Dehn twist/Fenchel-Nielsen decomposition)

- **[Orbiflow Mini](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/)** is a small viewer of its own, a playground for simple code in under 10,000 lines. It has Jets, Clocks, Pebbles and Quotient. [Read the extension guide](mini/README.md), [study the original ∗642 example](docs/orbiflow-mini/README.md) or [compare the optimized version](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal).

- **Surfaces in Orbiflow** on [GitHub Pages](https://yaroslavvb.github.io/orbiflow/surfaces/) and [Spacesheep](https://spacesheep.dev/@yaroslavvb/surfaces-in-orbiflow) is a wall of all the famous models that the app has of its surfaces, each with its story and a link that opens it there.
- **Historical surfaces** on [GitHub Pages](https://yaroslavvb.github.io/orbiflow/historical-surfaces/) and [Spacesheep](https://spacesheep.dev/@yaroslavvb/historical-surfaces) traces twelve milestones from Euclid to Costa, with illustrated orbifold symbols and links into the app.
- **Tutorial:** [One fluid, two directions of time](https://yaroslavvb.github.io/orbiflow/reports/one-fluid/) takes the Jets of `∗∞∞` apart: how jets that blow and jets that catch share one Navier–Stokes fluid, and which rule acts on what, with a small fluid that is solved in the page. The sources are in [`docs/reports/one-fluid/code/`](docs/reports/one-fluid/code/README.md).
- **Tutorial:** [How to run time backwards in a symmetric animation](https://yaroslavvb.github.io/orbiflow/reports/time-reversal/) works through the time reversal of Time + Color at the level of the equations (the law, how the solver picks the reversals and the offsets, the Clocks, and the Jets' film, solve and seam), with nine live figures and the scripts that check it against the code (Mon 21 Dec 2026).
- **Tutorial and app:** [Jets that run both ways in time](https://yaroslavvb.github.io/orbiflow/tenet/) says what "backward" means for a fluid, how to model it, and which seven choices a Tenet-style animation has, live, and in [its app](https://yaroslavvb.github.io/orbiflow/tenet/play/) you mix all but the first. Coloured jets, some forward in time and some backward, share one fluid: no two can be in one place, so they push each other aside and catch each other's ink. The sources are in [`tenet/`](tenet/README.md) (Tue 22 Dec 2026).
- **[Motion Blur Lab](https://yaroslavvb.github.io/orbiflow/motion-blur-lab/)** shows live Jets under two kinds of motion blur at once, sliding or spinning, at 60 and 120 frames a second. Change the blur, look for ghosts, and see what a model of the eye expects. The sources are in [`blur-lab/`](blur-lab/README.md) (Wed 23 Dec 2026).
- **[Pattern Lab](https://yaroslavvb.github.io/orbiflow/pattern-lab/)** compares eight simple patterns by whether they show which hand a surface has, live on every surface of Orbiflow Mini, with what Conway and others drew. The sources are in [`pattern-lab/`](pattern-lab/README.md) (Fri 1 Jan 2027).
- **[Drawn flat, worn anywhere](https://yaroslavvb.github.io/orbiflow/pattern-transfer/)** has ten patterns drawn once for wallpaper and carried live to 120 surfaces by the averaging of arXiv 2507.07569, and a pen of your own. The sources are in [`pattern-transfer/`](pattern-transfer/README.md).
- **Telemetry:** https://fn-telemetry.mathornament.workers.dev/
- **Reports:** [Why you find the problems before the checks do](https://yaroslavvb.github.io/orbiflow/reports/why-you-find-problems-first/) (a meta-analysis, Fri 11 Dec 2026); [Why 60 Hz ghosts, and what a natural blur is](https://yaroslavvb.github.io/orbiflow/reports/ghosting-at-60hz/) (an investigation of the ghosting, Sat 12 Dec 2026); [What to make faster, and what to take out](https://yaroslavvb.github.io/orbiflow/reports/faster-and-leaner/) (an audit of the code for speed and for what can go, Sat 12 to Sun 13 Dec 2026)

For agents:

## Repository Layout

```text
orbiflow/
├── package.json              # npm scripts and esbuild devDependency
├── AGENTS.md                 # What to read first; delivery, 60 Hz/120 Hz, and rendering invariants
├── CLAUDE.md                 # Link to AGENTS.md (the name Claude Code reads)
├── DESIGN_PRINCIPLES.md      # Twelve rules for changing the page, each with the requests behind it
├── LESSONS.md                # What building the page taught: his notes, checks, measuring, numerics
├── REQUESTS.md               # His asks as he made them, since the move to this repository
├── QUALITY_GUIDELINES.md     # Five mandatory perceptual quality gates
├── data/                     # Orbifold catalogs & supported-surface fixtures
│   ├── famous-orbifolds.json
│   ├── famous-own.json
│   └── supported-surfaces.json
├── cards/                    # Surface story/history cards (*.json, links.json, BRIEF.md)
├── src/                      # Application source (ES modules, CSS, HTML templates, COI SW)
│   ├── README.md             # What is where in src/, where a change goes, and what proves that nothing changed
│   ├── page.js               # Main entry: the list of the page's parts (frame-clock.js MUST stay first import)
│   ├── orbiflow-coi-sw.js    # Optional ?coi=1 COOP/COEP service worker for iPadOS CriOS
│   └── vendor/               # Self-contained vendored math, motion, sym, zipper & folding modules
├── tools/                    # Build pipeline, browser checks, perceptual audit, and perf harnesses
│   ├── build.mjs             # The page's bundler (esbuild, no MathJax): one HTML file, its script inline until it is split (AGENTS.md, "Website delivery")
│   ├── lib/                  # Shared esbuild & Playwright resolvers; devices.mjs, the one table of his screens
│   ├── check.mjs             # Full headless Chrome end-to-end verification suite
│   ├── ratchet.mjs           # The same, held: a failure that test/check-baseline.json does not name is refused
│   ├── contact-sheet.mjs     # A still of every print at each of his screens (tools/lib/devices.mjs), both themes
│   ├── webkit-sweep.mjs      # Every print in this Mac's own WebKit at the iPad's size: does it draw, does it throw
│   ├── first-draws.mjs       # A first visit in this Mac's WebKit or Chrome, on a card new to every program: when the first picture comes, what stands after it, and what each first draw takes (by hand)
│   ├── jitter-120hz-check.mjs
│   ├── perceptual-audit.mjs
│   ├── jets-sweep.mjs        # Every slider of every surface, end to end: does a jet jump? (no browser)
│   ├── waves-sweep.mjs       # The same for the Ripples' pebbles
│   ├── fields-sweep.mjs      # Every equation of the Waves on every surface, on this machine's own card: does it stand, does a wall show?
│   ├── clocks-slide.mjs      # The same for the Clocks' scroll (hyperbolic surfaces). The page calls the Clocks Swirls
│   ├── clocks-room.mjs       # The Clocks on every pre-coded surface: has a scroll the room its piece has? (no browser)
│   ├── clocks-sweep.mjs      # The Clocks in a browser: at rest, dragged fast and slowly, let go, under Play
│   ├── steady.mjs            # The same for the Voronoi's rims, on one address
│   ├── tc-period.mjs         # Time + Color in a browser: has the Jets' film the law of its assignment? (by hand)
│   ├── jets-turn.mjs         # The same under a time reversal: do the copies that run backwards show the film? (by hand)
│   ├── pen-width.mjs         # The pencil's width on the screen, surface by surface
│   ├── notes-telemetry.mjs   # His spoken notes for the page, each with the telemetry episodes around it
│   ├── telemetry-hosts.mjs   # After a publish: does the live page report as Orbiflow from both hosts?
│   ├── jerk-daily/           # The state of jerk, daily: Play at 4x each night, his devices scored each morning
│   └── perf/                 # Desktop, Safari, iOS, Android, stepped-cost & fleet benchmarks; budget.mjs: what a frame of every view asks for, held to data/budgets.json
├── collector/                # The telemetry collector (Cloudflare Worker + D1) the page reports to
├── tenet/                    # Jets that run both ways in time: engine, stage, app, tutorial and tests of its own
├── blur-lab/                 # Motion Blur Lab: shutters side by side on live Jets, with tests of its own
├── pattern-lab/              # Pattern Lab: patterns that show handedness, on Mini's surfaces, with tests of its own
├── pattern-transfer/         # Drawn flat, worn anywhere: wallpaper patterns carried to any surface, with tests of its own
├── test/                     # Node built-in unit tests (node --test)
└── docs/                     # Canonical built output served by GitHub Pages
    ├── index.html
    ├── orbiflow-coi-sw.js
    ├── surfaces/             # Surfaces in Orbiflow: every model of a surface, each a link into the app (node tools/build-surfaces-page.mjs)
    ├── historical-surfaces/  # Illustrated timeline with links to Orbiflow models
    ├── tenet/                # The tutorial and the app of tenet/ (node tenet/build.mjs)
    ├── motion-blur-lab/      # The page of blur-lab/ (node blur-lab/build.mjs)
    ├── pattern-lab/          # The page of pattern-lab/ (node pattern-lab/build.mjs), with its stills
    ├── pattern-transfer/     # The page of pattern-transfer/ (node pattern-transfer/build.mjs), with its stills
    ├── making-of/            # The making of Orbiflow and its replay files (generated in gyroscope, never by hand)
    └── .nojekyll
```

## Requirements

- **Node.js >= 20** (ESM, `node:test`, zero runtime npm dependencies)
- **esbuild** for bundling (`npm install` or cached `npx` esbuild)
- **Playwright + Google Chrome** for browser verification (`check.mjs`, `test:120hz`, `audit:perceptual`, `perf:desktop`) — resolved via `PLAYWRIGHT_MJS`, local `node_modules/playwright`, or `~/.cache/codex-runtimes/...`

## Common Commands

```bash
# Build canonical docs/{index.html,orbiflow-coi-sw.js}
npm run build

# Fast incremental build of the page for perf branches (default: /tmp/orbiflow-app.html)
npm run build:app -- --out /tmp/orbiflow-app.html

# Unit tests (pure Node, no browser needed)
npm test

# End-to-end browser verification suite (supports --filter <substr>, --list, --jobs <n>, --url <url>)
npm run check

# What a frame of a view asks of the browser, held to its budget; and another build beside this one, view by view
npm run budget
node tools/perf/budget.mjs --against <commit>

# Check the standalone timeline at every screen size and open each hash in the local app
node tools/check-historical-surfaces.mjs

# "Surfaces in Orbiflow", after a change of a model, its name or its story: the app first, for the page takes them from it; the pictures of new models (--only <id>: of one that looks different now); the page; a visit at every screen; each of its links in the app; its space
npm run build
node tools/surface-pictures.mjs
node tools/build-surfaces-page.mjs
node tools/check-surfaces-page.mjs
node tools/check-surfaces-page.mjs --links
spacesheep deploy docs/surfaces --space https://spacesheep.dev/@yaroslavvb/surfaces-in-orbiflow -m "what has changed"

# 120 Hz smoothness, layout-thrash, and CriOS COOP audit
npm run test:120hz

# Five perceptual quality gates (analytic Jacobian sweep, live Metal audit, live telemetry)
npm run audit:perceptual -- --analytic --live --telemetry

# Performance benchmarks
npm run perf:desktop
npm run perf:safari -- --trace core
npm run perf:safari:stepped -- --trace all
npm run perf:ios
npm run perf:android
```

### Checking the status bar on a Mac

The bar shows the frame rate, **hitches** and **pops**. It adds **ghost risks** when motion could leave a double image. One hitch is one affected draw, even if WebKit starts it late and multiple pictures are missed. Pops flag abrupt image changes or renderer transitions. A pop or ghost warning needs visual confirmation. [Compare the captured frames](docs/reports/reading-the-meter/).

`fps*` means the page estimated the rate from its own timing. A picture can still miss the display after handover. Hover or focus the bar for refresh rate, quality, sharpness, skipped pictures and late starts. The separate measurements can overlap. Earlier builds lack the per-frame information needed to reconstruct hitches.

Mac Safari draws paused Jets directly in the animation callback during automatic camera playback. The usual scheduling resumes when Play stops, the fluid runs or the hand takes over. The frame pacer still controls the rate. For paired runs, add `&sync=ahead` or `&sync=direct` to the hash. An explicit scheduling setting takes precedence.

An episode stores the current calculation in `markFace` and the last visible canvas reading in `ui.paintedLine`. These can differ between paints. The `ui` fields retain timing scope, refresh rate, late starts when measured, screen skips, quality, sharpness and cumulative ghosts. Canvas paint alone cannot confirm delivery to the display.

With permission to use Screen Recording on a Mac, run `node tools/display-check.mjs --read-strip --seconds=12`. This opens a temporary WebKit window on the local build with Jets paused and Mirror Play moving. Add `--pebbles` for the reported 4× Orbit 6 view at its original viewport. Use `--safari --jets-orbit` for paused Jets with generators at 1554 × 994 in a dedicated local Safari automation window. This requires Safari's Allow Remote Automation setting and Screen Recording permission. The reader compares Play progress and available GPU draw counters with the compositor marker. Pass a quoted `k=…` hash without the leading # to replay another moving view. The reader samples only a 208 × 8 point marker in that window. It sends no images, saves none and has no telemetry endpoint. It feeds missing frame numbers back to the test meter only across adjacent compositor timestamps. Repeats alone and gaps in capture provide no such evidence. The check requires at least 30 adjacent advances. The marker measures the compositor's copy of the strip and cannot verify the WebGL layer or physical scanout. A normal visit cannot start it.

## Runtime Console API

The page exposes `window.orbiflow` (with a compatibility alias `window.fn = window.orbiflow`) for inspection, scripted gestures, sync/fidelity meters, and perf traces (`window.orbiflow.state()`, `window.orbiflow.sync.get()`, `window.orbiflow.fidelity`, `window.orbiflow.perf`, `window.orbiflow.skipLog`).

## Deployment

Pushes to `main` touching `docs/**` deploy automatically via `.github/workflows/pages.yml` (`docs/.nojekyll` disables Jekyll). See [AGENTS.md](AGENTS.md) for full delivery, Spacesheep mirroring, and performance invariants.

## Before changing the page

Read [DESIGN_PRINCIPLES.md](DESIGN_PRINCIPLES.md): twelve rules, each with the requests that kept coming back as its reason, and a table of what a new print, chart, surface, pane, control or gesture must have before it ships. [LESSONS.md](LESSONS.md) has what building the page taught (reading his notes, checking a change, measuring motion, the hyperbolic numerics). [REQUESTS.md](REQUESTS.md) records his asks as he makes them; a spoken note goes in with the telemetry of its minutes, which `node tools/notes-telemetry.mjs` writes ([AGENTS.md](AGENTS.md), "His notes and the telemetry").

[AGENTS.md](AGENTS.md), "Working without him", has the rules that keep him out of the loop: a change may not add a failing browser check (`node tools/ratchet.mjs`, against `test/check-baseline.json`), a commit says what it ran and what it answers (`npm install` turns the hook on), and a check stands at one of his screens (`tools/lib/devices.mjs`; `node tools/contact-sheet.mjs` for the stills). [QUEUE.md](QUEUE.md) is the work that waits for no word of his, in order, and what waits on his word.

The slider sweeps need no browser: `node tools/jets-sweep.mjs [--only 3333,oo]` and `node tools/waves-sweep.mjs` take every slider of every pre-coded surface end to end and exit 1 if something jumped; `node tools/steady.mjs '<address>'` does the same for the Voronoi's rims on one surface.

## History

Until Fri 11 Dec 2026 this was the Fenchel–Nielsen page of [animated-groups-fable](https://github.com/yaroslavvb/animated-groups-fable) (`standalone/fenchel-nielsen`). It was frozen that evening: all work goes on here. That folder's README holds the reasons for how each part works, and its `REQUESTS.md` every ask until the move. [LESSONS.md](LESSONS.md), section 7, lists what stayed there.

## The making of Orbiflow

[The making of Orbiflow](https://yaroslavvb.github.io/orbiflow/making-of/) tells how this app was made under both its names: every prompt and voice note of his in time order, each with the agent session that took it and the commits it led to. Beside it, [`prompts.json`](https://yaroslavvb.github.io/orbiflow/making-of/prompts.json) and [`prompts.md`](https://yaroslavvb.github.io/orbiflow/making-of/prompts.md) hold the same asks for a model to replay, and the page's "Rebuild it" section says how. His reason, Fri 11 Dec 2026: "in a year, when new models come out, I want to point it to this page, and it will rerun all the prompts to make a better app from scratch." `docs/making-of/` is generated: never edit it by hand ([AGENTS.md](AGENTS.md), "The making of Orbiflow").
