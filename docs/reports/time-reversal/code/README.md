# How to run time backwards in a symmetric animation: the code

The page is `../index.html`. This folder builds it and checks it. Every script runs from a clone of Orbiflow, with
nothing but Node.

## Run it

```sh
git clone https://github.com/yaroslavvb/orbiflow && cd orbiflow && npm install
# KaTeX, for the check that the page is what its source builds to
npm install --prefix /tmp/katex-env katex@0.16.47
# every check of the page, one line each (about 20 s)
node docs/reports/time-reversal/code/check.mjs
# the figures' simulations, headless: every number the page quotes from them, set against code/sims.json
node docs/reports/time-reversal/code/sims.mjs --check
# the same with the small Jets' fluid run again (under a minute)
node docs/reports/time-reversal/code/sims.mjs --check --full
# the surfaces' groups, read from src/ and set against code/groups.json
node docs/reports/time-reversal/code/groups.mjs --check
# one of the models written for this page: the numbers it gives the page, and what each means
node docs/reports/time-reversal/code/models/clocks.mjs
# the page's copy of the time law is still the app's
node docs/reports/time-reversal/code/vendor-law.mjs --check
# the page is what its source builds to (it writes nothing)
node docs/reports/time-reversal/code/build.mjs --check --katex /tmp/katex-env/node_modules/katex
```

The page's section "Run it yourself" holds the same lines. None of them writes a file of this folder.

To build the page after a change to `page.src.html`, `page.css` or a figure, run from the repository's root
`node docs/reports/time-reversal/code/build.mjs --katex /tmp/katex-env/node_modules/katex`. It writes `../index.html`.

## What it needs

- Node 20 or later.
- `npm install` at the repository's root. The checks import the app's own modules from `src/`, and the build takes
  esbuild from the root's `node_modules`. The figures' script is compared byte for byte only with the esbuild that
  bundled it, 0.28.2, which `index.html` names. With another version, `check.mjs` checks the rest of the page and says
  skip for the script. `ESBUILD=<folder of the package>` picks an esbuild, for instance one installed with
  `npm install --prefix /tmp/katex-env esbuild@0.28.2`.
- KaTeX 0.16.47, for `build.mjs` (and so for the check that the page is what its source builds to). The lines above
  install it in `/tmp/katex-env`, where `check.mjs` looks for it; anywhere else, name its folder with `--katex`.
  Without it, `check.mjs` says "skip" on that line and runs the rest.
- Nothing else: no browser, no network, no account.

The checks read the `src/` of the clone they are in, so they set the page against the app as that checkout has it. The
page was written from commit 8c6b1a60, and every link into the code is pinned there. At a later commit, a check that
fails names the claim the app has moved away from: since Fri 25 Dec 2026 the Jets have one flow for both directions of time, and
the seam and the solve's length are no longer as the page has them. To set the page against the app it describes:

```sh
git worktree add --detach /tmp/orbiflow-then 8c6b1a60
cp -R docs/reports/time-reversal /tmp/orbiflow-then/docs/reports/
ln -s "$PWD/node_modules" /tmp/orbiflow-then/node_modules
node /tmp/orbiflow-then/docs/reports/time-reversal/code/check.mjs
```

## The scripts

Each exits 1 on any failure and writes nothing unless it says so.

| script | what it does | time |
|---|---|---|
| `check.mjs` | Every check below that is quick, one line each (`ok`, `FAIL` or `skip`): the page's copies of the app (`law.js`, `groups.json`, `figs/kaleido-scroll.js`), every figure's core against `src/` and against brute force, the numbers against `sims.json`, every model of `models/` against `models.json` and the page's numbers from the models against it, and the page itself (it builds to `index.html`; `assets/katex/` is KaTeX's own files and licence; no marker left; its links and pictures are in the folder; links into the code are pinned to 8c6b1a60). After a failure its last line names the commit the page was written against, 8c6b1a60, and the one the clone is at. `--deep` also runs 40 sequences of random presses a surface on the app's card instead of 12, and the small Jets' fluid again. `--katex <folder>` says where KaTeX is (or `KATEX_DIR`; by default `/tmp/katex-env/node_modules/katex`). | about 20 s |
| `sims.mjs` | Runs each figure's core as the figure runs it and writes every number the page quotes from a figure's own model to `sims.json`, with what it is and the call that made it. `--check` compares instead of writing, `--print` prints every number and writes nothing, `--full` runs the small Jets' fluid too. | 1 s; `--full` under a minute |
| `groups.mjs` | Reads each surface's generators, relations, rows and turnings off the app's own functions and writes `groups.json`, the only data the card figure has. Then presses the figure's card and the app's own card (`src/tc-ui.js`) side by side and compares everything the Time tab shows. `--check` writes nothing; `--quick` presses less. | about 10 s; 4 s with `--quick` |
| `vendor-law.mjs` | Copies the pure functions of the time law, word for word, from `src/tc-group.js` and `src/tc-offset-solve.js` into `law.js`. `--check` says whether `law.js` is still what they hold. | under 1 s |
| `kaleido-scroll.mjs` | Reads what the hero figure takes from the app (∗442's piece and walls, the address `t4.r1.0.r2` as the app reads it, the Clocks' scroll) and writes `figs/kaleido-scroll.js`. `--check` says whether it is current. | under 1 s |
| `build.mjs` | Builds `../index.html` from `page.src.html`: the formulas set by KaTeX into HTML and MathML, `page.css` inline, and the figures bundled by esbuild into one script. `--check` builds and compares with `index.html`. | under 1 s |
| `kaleido-check.mjs` | The hero figure: ∗442's eight values, the phase table, the walk across walls, each copy against the Clocks' own copies, and the picture point by point against the Clocks' `clockAt`. | a few seconds |
| `dial-check.mjs` | The period's circle: products of values against the app's `valMul`, the mirror moments, the values a and c make. | under 1 s |
| `lag-check.mjs` | The film's clock (`figs/lag-core.js`) against `src/tc-turn.js`: ring, lag, fade and the solve's steps. | under 1 s |
| `seam-check.mjs` | The mark across a seam (`figs/seam-core.js`) against `src/tc-turn.js` and the shader's text, and 442's zone and reach. | under 1 s |
| `jets-check.mjs` | The small Jets (`figs/jets-core.js`): every function it copies from the app, the solve's 1,150 steps, the mark on the strip. `--numbers` also runs its experiments (about 30 s). | a few seconds |
| `heat-check.mjs` | The heat figure's two small models against a separate working of the same models. | about 1 s |
| `models/<name>.mjs` | A model written for this page (the next section). With no argument it prints each number it gives the page, with what it means; `--check` sets them against `models.json`; `--write` writes them there. | under a second each; `surfaces.mjs` about 5 s |

`check.mjs` runs what each of them runs (`lag-check.mjs`'s through the same two calls), but not `--full` or
`--numbers`. The fluid runs take half a minute to a minute on a desktop; run them on a machine that is not busy.

## sims.json

`sims.json` holds every number the page quotes from a figure's model. On the page each one stands in a
`<span data-sim="key">`, and `check.mjs` compares every one with this file. Each entry gives `text` (what the page
shows), `value` (the number as computed, to 12 figures), `level`, `what` and `from` (the call that made it).

- Level `quick`: every core but the small Jets' fluid. `sims.mjs --check` runs them again each time.
- Level `full`: the small Jets' fluid, 8 periods of each design and 24 of the app's. `sims.mjs --check` does not run
  them again. It checks that they were made by the `figs/jets-core.js` of this folder (`made.full.cores`, a hash) and
  that each `text` is still how this script writes its `value`. `--full` runs them again.

With swirl confinement on, the small Jets' fluid is chaotic. Two JavaScript engines part in the third figure from
about the 13th period, so the numbers of periods 15 to 24 are given to two figures. The heat figure's error for
N = 128 is round-off multiplied by 1.69e70. Its second figure depends on the engine, so it is given to one.

## The models

The numbers the page marks *a model* and takes from no figure come from the small programs of `models/`, written for
this page. Most call the app's own functions from `src/`; none needs a browser, and each is seeded where it draws at
random. On the page each number stands in a `<span data-model="<model>.<key>">`, and `check.mjs` sets every one against
`models.json`, which `node models/<name>.mjs --write` writes. `models/lib.mjs` is what they share: how a number is
written, the seeded generator, and `--check` and `--write`.

| model | what it gives the page |
|---|---|
| `law-algebra.mjs` | Section 2 and the twisted rows: valMul in both orders, the delay between the four addresses of one animation, the row of (ca)⁴ and the rows of ∗642, ∗333, o and 33∗23, a commutator's value on the torus; twistSums against the Fox derivative worked out symbolically, and the corner rule and the rows against brute force on a corner and on the app's polygons of mirrors. |
| `spacetime-1d.mjs` | The 13 space-time groups of one dimension, each named by brute force from its generators, the group of each setting of two walls, the 8 a timing reaches and the 5 it never does, a standing wave and Xu and Wu's example. |
| `surfaces.mjs` | The turnings of each surface (tcTurnings); ∗642's triangle at m = 4 and 6 and its fits (solvedRows); what offsetsNear answers for 1.1.2; offsetsWith against the fewest changes, on 20,000 random sets of rows and on every turning of twelve real surfaces; the hole the piece's relations closed on 33∗23 and o33; the words of two refusals. |
| `clocks.mjs` | The Clocks under the law (clockAt), read as the law says and read forwards, on ∗642, ∗442, o and ∗333; the words a to bc; when a point of a scroll is inked at home and across a and c; the shutter (fillSweep, fillSweepBack); a pencil stroke's copies and a Draw wheel in a copy that turns time. |
| `fluid.mjs` | The Jets' fluid at the page's defaults, read from `src/jets.js`, `src/fluid-quality.js` and `src/plan-fluid.js`: the push, the confinement, the Jacobi sweeps, the viscosity, and what a step keeps of the flow and of the ink, as a rate and over a period. |
| `heat-back.mjs` | A drop on a ring of N cells under the heat equation, run back exactly in Fourier: the growth of the highest mode, the error with exact and with noisy data; Hadamard's data; the film played backwards against the forward law and the anti-diffusion equation. |
| `film.mjs` | The film's cube root (the shader's lines, checked in `src/fluid-turn-gl.js`), the size of an ink picture on a desk and under a finger (turnInkRes), the fade's weight, the table of τ = 1.5 (turnTimes), and the carry: one moving blob read between pictures, carried or faded, and the midpoint step against Euler's. |
| `solve.mjs` | The solve's steps split into the first film, the ramp and the sweeps, at T = 6 s and at other periods (turnSolveSteps, turnNeed); its pace with a mouse, under a finger and under the first rule on a screen of 30 a second (createTurnPace); the bar's figures partway (createShaderProgressUI). |
| `ring.mjs` | Ink on a ring under friction: how much a period shrinks the difference of two runs, against e^(−γT); the method run as the page runs it, its change per period and the law's error; the jump at a seam where the flow runs out of the wall and where it runs in. |
| `pieces.mjs` | The two exposures on the app's own pieces (tc-turn.js): the zone and the reach on flat pieces and on ∗642, the swap's identities on nine views, the cusp's list of sides, the walls of o2 and 222222, a turn's matrix on 442, and a one-dimensional toy of the hard mark's jump. |

A number that sits at round-off is quoted as a bound ("under 1e−15"), and `heat-back.mjs` gives grid 128's error from
exact data to one figure, as the heat figure does.

## The folder

```
index.html             the page (built; do not edit)
assets/katex/          KaTeX 0.16.47's stylesheet with its woff and ttf sources taken out (the page loads woff2 alone), its woff2 fonts, and LICENSE, KaTeX's MIT licence
assets/stills/         the app's own pictures, and stills.json: each one's address, build, moment and how it was taken
code/page.src.html     the page's source: its words, with LaTeX between \( \) and \[ \]
code/page.css          its styles
code/law.js            the app's time law, copied by vendor-law.mjs (do not edit)
code/groups.json       the surfaces' groups, written by groups.mjs (do not edit)
code/sims.json         the figures' numbers, written by sims.mjs (do not edit)
code/dev.src.html      the figures alone, for building them one at a time (not published)
code/figs/main.js      starts each figure while it is on screen
code/figs/ui.js        what the figures share: controls, canvas, colours, the frame loop
code/figs/<name>.js    a figure: what it draws and its controls
code/figs/<name>-core.js   its logic, with no DOM, so that Node runs it (sims.mjs and the checks)
code/figs/kaleido-scroll.js   what the hero takes from the app, written by kaleido-scroll.mjs (do not edit)
code/models/<name>.mjs    a model written for this page: the numbers it gives the page, each with what it means
code/models/lib.mjs       what the models share: how a number is written, a seeded generator, --check and --write
code/models/models.json   the models' numbers, written by each model's --write (do not edit)
code/*.mjs             the scripts above
```

The nine figures are `kaleido` (the hero), `wall`, `dial`, `corner`, `card`, `heat`, `lag`, `jets` and `seam`. The page
loads nothing of the app when it runs: the figures import `law.js`, `groups.json` and `figs/kaleido-scroll.js`, and
the build puts them into the page.
