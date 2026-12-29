# Tenet: jets that run both ways in time

Jets of coloured ink in one fluid. Some run forward in time (▶), some backward (◀), some do both (◀▶). One rule holds: no two
things can be in one place. So they push each other aside, turn each other round and catch each other's ink. This folder makes
two pages. Each is one file and asks nobody else for anything; the tutorial's pictures lie beside it.

- [The tutorial](https://yaroslavvb.github.io/orbiflow/tenet/): what "backward" means for a fluid, what the two kinds may do to each other, and seven choices, each with the one to take and why, live.
- [The app](https://yaroslavvb.github.io/orbiflow/tenet/play/): move, aim and turn round the jets, change every choice but the first, stir, copy a link.

## How it works

At every point there is one velocity, and all the ink there moves with it, whichever way its time runs. A backward jet cannot be
run, it has to be found. The engine marches the forward jets from the start of the film to its end, through the last film of the
backward ones, then the backward jets from the end to the start, through that new film, until the films stop changing. Where a turn
or a mirror swaps the two kinds both go through the last films, so that neither comes first.

It keeps the flow and not the ink: a table of vortex blobs, a row for each of 192 slices of 6 seconds. The painter walks each pixel
along that flow to the mouth its ink came from, so both kinds of ink are sharp at any zoom. A drop that came out of a forward
mouth and will go into a backward one is claimed by both. It belongs to the one that is nearer in time, so no place ever shows two inks.

## The files

| File | What it does |
| --- | --- |
| `engine/vortex.js` | the flow: `solve(jets, choice)`, `flowAt(film, slice, x, y)`. No DOM and no clock |
| `view/painter.js` | the ink, in WebGL 2 |
| `stage/model.js` | what a stage shows: inks, choices, ready arrangements, and the link that carries all of it |
| `stage/stage.js`, `stage/controls.js` | the stage and its gestures; the rows of choices and the deck. A wheel, a pinch, and one finger or two over a slider go by Orbiflow's own rules (`src/wheel-kind.js`, `src/release.js`, `src/wheel-slide.js`, `enhanceRange` in `src/vendor/folding/timeline.js`) |
| `stage/glide.js` | how the picture goes on after a flick or a notch of a wheel, as Orbiflow's does (`src/release.js`) |
| `stage/beat.js` | which of the browser's frames get a picture: sixty a second, by Orbiflow's own rule (`src/vendor/motion/motion-60hz.js`) |
| `stage/pace.js` | how finely the ink is drawn, so that every picture comes in time |
| `stage/solver.js`, `worker.js`, `make-worker.js` | films solved away from the page's own thread |
| `app/` | the app; `app/mine.js` says what waits under "My jets"; `app/try.mjs` tries it as a visitor would |
| `tutorial/` | the tutorial: its text (`index.src.html`), live figures, the balls (`bounce.js` is their law, `particles.js` their start and their figure), the chart; `posters.mjs` makes `posters/`, and `try.mjs` tries the page as a reader would |
| `lab/measure.mjs` | every number the tutorial quotes, kept in `lab/numbers.json`; `lab/spectral.mjs` is the grid solver it compares with |
| `lab/bounce-search.mjs` | finds a start from which hard balls make the film of the tutorial's box: seconds on one core for ten of each colour, a fraction of a second for six |
| `test/` | the tests: the engine, the solver's queue, the links, the beat, the glide, the pace, the particles, what waits under "My jets", the made pictures' names and shapes, and that the tutorial's sentences say what `lab/numbers.json` says |
| `build.mjs` | the two pages, each in one file |

## Try it

    python3 -m http.server 8080      # in the folder above this one

Open `http://localhost:8080/tenet/app/` or `http://localhost:8080/tenet/tutorial/index.src.html`. Nothing has to be built, but the
links from one page to the other lead somewhere only in the built ones.

## Test, measure, build, publish

    node --test tenet/test/*.test.js     # ten seconds
    node tenet/app/try.mjs               # the app in a headless browser at several screens, under a minute
    node tenet/tutorial/try.mjs          # and the tutorial; --page docs/tenet/index.html tries the built one
    node tenet/lab/measure.mjs           # all numbers, some eight minutes; name parts to measure only those: measure.mjs odds stir
    node tenet/tutorial/posters.mjs      # the made pictures, half a minute
    node tenet/build.mjs                 # docs/tenet/index.html, docs/tenet/play/index.html and docs/tenet/posters/

A change of the engine asks for all of them in this order, and for the tests once more after the numbers: until those are measured
again one test fails, and says so. A change of the look asks for the last two and then for the first, which sees when a picture is
missing or was made for another cut. Commit the sources first and build after it: the build names itself by the commit, and says
`@dirty` when it was made before. Then commit `docs/tenet` and push. GitHub Pages serves `docs/`. The build refuses a page that
would ask for anything but its own pictures, and says when the numbers came from another engine.

## How the balls were found

A start of hard balls after which one colour comes together by itself is very rare, and `lab/bounce-search.mjs` anneals towards one. All times are of one
core of an Intel Mac, on 29 Dec 2026, for balls of 0.045 at a speed of 0.33.

| Way | Six of each | Ten of each |
| --- | --- | --- |
| Pair by pair, a new pair weightless at first and then heavier; a throw that cannot be mended is thrown away | 1.9 s a film | 1 film in 162 s |
| Pair by pair at full weight, where it spoils least, and then **annealed** (this one) | 0.2 s | 15 films in 108 s, 7 s a film |

Fifteen of each came once in seven tries of about a minute. What did not do, and why:

- **To pull any film towards the triangle by its slope.** It stands still where a knock comes or goes, for there the film it follows ends. Only a shake gets it past.
- **To anneal all balls at once from any film.** Good for six (often under half a second), but none of 24 tries came for ten: too many knocks have to fall into place together.
- **To begin with small balls and let them swell.** Small balls scatter each other more wildly, not less.
- **To begin with a film of no length and draw it out.** It always comes, by a trick: the balls slow down until red and blue never meet. With their energy held it is slow.
- **To measure a step in the middle of the film alone.** One too small to see there throws everyone about at the ends. It is measured over the whole film.

## What the engine promises

- **One flow for both kinds.** At every point there is one velocity. Every ready arrangement has such a film in water, as a loop and as
  a take, and so have 111 of 120 films of random arrangements of two to six jets. For the other nine each kind feels the other through a
  flow blurred over a fifth of the plane's unit, one jet's width, or a little more. The app then says "Approximate".
- **No two in one place.** The flow neither gathers nor spreads the fluid. A small triangle of drops keeps its area to half a percent
  over the whole film, while it is drawn out up to a thousandfold.
- **No side is preferred.** Turn every jet's time round, play the film backwards, and it is the same film to 1e-15.
- **A symmetry is kept.** Where a turn or a mirror of the plane swaps the two kinds, so does the film, to a ten-thousandth: the Star, the Wheel, the
  Pair, the Mill and the Mirror.
- **A stir changes what it causes.** A stirred film is followed up from the calm one. In the Pair one hard stir in the middle moves the forward
  blobs 8 times as far after it as before it, and the backward ones the other way round; gentle ones elsewhere from 1 to 25 times,
  half of them about 4 or more. Where one kind is alone, nothing changes on the other side.
- **A draft is the same film, where it is sharp.** It has half the slices, and the film that takes its place goes on from it. It is sought for only
  a moment, and one that had to be blurred is no more than a first look: the whole film is sought anew.
  In 3 of 35 (the seven ready arrangements, in every fluid and with each time) it had to be blurred, and the whole film is another.
- **Its parts are right.** A pair of blobs runs at the speed theory gives, to a thousandth. The square of a blob's width grows by 4νt, and it fades as e^(−λt). A loop ends as it began.

## What it does not promise

- **It is not a Navier–Stokes solver.** The blobs stay round, where real vortices stretch and merge. Beside a grid of 256 × 256 that starts from
  the same puff, the flow differs by about 40% after 3 s, and the puff has gone a quarter farther.
- **It does not always find one flow.** There is at least one such film for all jets, but the search can miss it. It ends after some seconds.
- **There can be several films.** Looked for in five ways, four of the seven ready arrangements gave a second one. The same address gives the same film
  in the same browser. Another browser rounds a last digit otherwise, and where several films lie close it may come to another one.
- **A drag shows less exact films.** Each goes on from the last one and may still move by a fifth of a jet's width. When the hand lets go the film is
  looked for anew, and can change.
- **It does not foretell.** A nudge of every blob grows 13-fold in 6 s in the ideal fluid and 38-fold in water, and in the worst of twenty films more
  than a thousandfold.

The numbers here are rounded from `lab/numbers.json`, where all of them are.
