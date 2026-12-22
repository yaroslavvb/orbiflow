# Tenet: jets that run both ways in time

Jets of coloured ink share one fluid. Some run forward in time (▶), some backward (◀), some do both (◀▶), and they push on
each other. This folder makes two pages. Each is one file and asks nobody else for anything; the tutorial's pictures lie
beside it.

- [The tutorial](https://yaroslavvb.github.io/orbiflow/tenet/): seven design choices, live, with the one to take.
- [The app](https://yaroslavvb.github.io/orbiflow/tenet/play/): move, aim and turn round the jets, change every choice, stir, copy a link.

## How it works

A backward jet cannot be run, it has to be found. The engine marches the forward jets from the start of the film to its end
and the backward jets from the end to the start, each through the last film of the other, until the films stop changing.
It keeps the flow and not the ink: a table of vortex blobs, a row for each of 192 slices of 6 seconds. The painter walks
each pixel along that flow to the mouth its ink came from, so both kinds of ink are sharp at any zoom.

## The files

| File | What it does |
| --- | --- |
| `engine/vortex.js` | the flow: `solve(jets, choice)`, `sendBack(jets, choice)`, `flowAt(film, slice, x, y)`. No DOM and no clock |
| `view/painter.js` | the ink, in WebGL 2 |
| `gas/` | the lattice gas: its rule, which can be undone to the last bit, and the same rule on the graphics chip |
| `stage/model.js` | what a stage shows: inks, choices, ready arrangements, and the link that carries all of it |
| `stage/stage.js`, `stage/controls.js` | the stage and its gestures; the rows of choices and the deck |
| `stage/pace.js` | how finely the ink is drawn, so that every picture comes in time |
| `stage/solver.js`, `worker.js`, `make-worker.js` | films solved away from the page's own thread |
| `app/` | the app; `app/try.mjs` tries it as a visitor would |
| `tutorial/` | the tutorial: its text (`index.src.html`), live figures, charts, and `posters.mjs`, which makes `posters/` |
| `lab/measure.mjs` | every number the tutorial quotes, kept in `lab/numbers.json`; `lab/spectral.mjs` is the grid solver it compares with |
| `test/` | the tests: the engine, the links, the gas, the pace, and that the tutorial's sentences say what `lab/numbers.json` says |
| `build.mjs` | the two pages, each in one file |

## Try it

    python3 -m http.server 8080      # in the folder above this one

Open `http://localhost:8080/tenet/app/` or `http://localhost:8080/tenet/tutorial/index.src.html`. Nothing has to be built.

## Test, measure, build, publish

    node --test tenet/test/*.test.js     # a quarter of a minute
    node tenet/app/try.mjs               # the app in a headless browser at several screens, under a minute
    node tenet/gas/check-gl.mjs          # the gas on the chip against the gas on the processor, bit for bit, a quarter of a minute
    node tenet/lab/measure.mjs           # all numbers, a minute or two; name parts to measure only those: measure.mjs home odds
    node tenet/tutorial/posters.mjs      # the made pictures, half a minute
    node tenet/build.mjs                 # docs/tenet/index.html, docs/tenet/play/index.html and docs/tenet/posters/

A change of the engine asks for all of them in this order, a change of the look for the last two. Commit the sources first and
build after it: the build names itself by the commit, and says `@dirty` when it was made before. Then commit `docs/tenet`
and push. GitHub Pages serves `docs/`. The build refuses a page that would ask for anything but its own pictures, and says
when the numbers came from another engine.

## What the engine promises

- **No side is preferred.** Turn every jet's time round, play the film backwards, and it is the same film to 1e-15.
- **A film, for few jets.** All of 40 random arrangements of two to six jets settle, in water and in the ideal fluid, as a rule
  in five or six sweeps and .15 to .3 seconds. So do the six ready ones, in every fluid, shape of time and coupling.
- **A draft is the same film.** While a jet is dragged the film has half the slices. Three seconds after it left, the ink is at
  most .012 from where the full film has it, a sixteenth of a jet's width, so nothing jumps when the full film takes over.
- **Cause runs both ways.** When the two kinds do not feel each other, a stir changes forward ink only after it and
  backward ink only before it, exactly.
- **Its parts are right.** A pair of blobs runs at the speed theory gives, to a thousandth. A blob widens by 4νt and fades as
  e^(−λt). A loop ends as it began. The Star and the Wheel have both of their symmetries.
- **Honey, the ideal fluid and the gas come home.** Honey and the gas exactly, the ideal fluid to .0004, a five-hundredth of a
  jet's width. Water ends .66 away, more than three jet widths.

## What it does not promise

- **It is not a Navier–Stokes solver.** The blobs stay round, where real vortices stretch and merge. Beside a grid of 256 × 256
  that starts from the same puff, the flow differs by about 70% after 3 s, and the puff has gone half as far again.
- **The two kinds do not feel each other sharply,** but through a flow smoothed over about two jet widths. Without that only
  one arrangement in six settles.
- **Many jets may not settle.** With seven to twelve, about one stage in five keeps changing after 24 sweeps, and a film
  takes seconds. The app then says "Not settled" and shows the best film it had.
- **It does not foretell.** A nudge of every blob grows 40-fold in 6 s in the ideal fluid and 80-fold in water, and in the worst
  of twenty films more than a thousandfold.
- **The two gases do not feel each other.** A lattice gas with data at both ends is an open puzzle.

The numbers here are rounded from `lab/numbers.json`, where all of them are.
