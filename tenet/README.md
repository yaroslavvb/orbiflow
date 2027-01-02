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
| `tutorial/` | the tutorial: its text (`index.src.html`), live figures, the box of balls (`bounce.js` is their law, `balls.js` how its three films begin, `particles.js` the figure, `table.js` the billiard table it is drawn as), the chart; `posters.mjs` makes `posters/`, and `try.mjs` tries the page as a reader would |
| `lab/measure.mjs` | every number the tutorial quotes, kept in `lab/numbers.json`; `lab/spectral.mjs` is the grid solver it compares with |
| `lab/break.cpp` | finds the first film of the tutorial's box of balls, a billiard break beside one that runs backward |
| `lab/grow.cpp`, `lab/film.hpp` | find the other two films of the tutorial's box of balls, in which red begins as a triangle and blue ends as one: the search, and the solver under it. `lab/judge.mjs` runs what they find by the page's own law, and writes `tutorial/balls.js` |
| `test/` | the tests: the engine, the solver's queue, the links, the beat, the glide, the pace, the particles, what waits under "My jets", the made pictures' names and shapes, and that the tutorial's sentences say what `lab/numbers.json` says |
| `build.mjs` | the two pages, each in one file |

## Try it

    python3 -m http.server 8080      # in the folder above this one

Open `http://localhost:8080/tenet/app/` or `http://localhost:8080/tenet/tutorial/index.src.html`. Nothing has to be built, but the
links from one page to the other lead somewhere only in the built ones.

## Test, measure, build, publish

    node --test tenet/test/*.test.js     # a quarter of a minute; the search for films of balls is tried where there is a C++ compiler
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

**The break** (`lab/break.cpp`, 1 Jan 2027). Fifteen red balls lie still until a cue ball hits them, so nobody's speed is free as it is below. What is free is where each ball of the rack
stands, by a hundredth of its radius: that decides all that comes later. The blue half is the red one turned half round and played backward. The offsets are shaken until no red ball runs through a blue
one. Where the two are to knock together, one offset is tuned until they would just graze, and then the knock may be as hard as one likes: that is all that momentum and energy ask of two balls
whose pasts and futures are both bound. The film on the page: `--r 0.026 --speed 1.3 --seed 118 --hits 9 --secs 70`, the liveliest of 24 tries of 70 s on a lab machine (16 gave a film; a clock ends each, so another machine finds
others). 90 knocks, 12 of red and blue. `judge.mjs` tries it as it does the others.

**The two larger films**, whose triangles fly apart by themselves, are older:

A start of hard balls after which one colour comes together by itself is very rare, and a bad thing to search by: an error in it grows, in
the larger films, by as many as fourteen digits until the end. `lab/grow.cpp` looks for the film instead.

- **A film is its list of knocks** (`lab/film.hpp`): who meets whom, in which order. For a given list, and given speeds with which the balls
  fly on after their last knocks, there is at most one film, the least of a convex function. From one that is nearly it, it is found in two or three steps, however
  wildly the balls would throw an error about. What can go wrong: the list has no film (two knocks are pressed into one moment), a knock lies in a wall, or two balls run
  through each other that do not meet in the list.
- **It grows from its middle.** Red from its triangle to the middle, and blue from its own, backward, are two ordinary runs. The two are never there at
  the same time, so together they are a film already. Then red goes on forward and blue backward, through each other. Two that touch bounce, or a few
  balls are turned a little so that they miss: the turn that stirs least what is settled, by linear algebra.
- **It undoes only what hangs on a mistake.** Where nothing helps, a knock before gets another angle. What came of that knock goes, and all the rest stays.
- **In the end red and blue are made to meet more often** (`--more`). Two that just missed are made to bounce, and what hangs on that grows again.

On one thread of a 32-core machine at Modal, 29 Dec 2026, built as the head of `grow.cpp` says, 60 tries each:

| Balls | Radius | Speed | Home | Films | Within | Seconds a film | Red with blue |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 10 and 10 | 0.045 | 0.33 | 0.62 | 60 | 5 s | 0.1 | 6 |
| 28 and 28 | 0.03 | 0.22 | 0.62 | 56 | 10 s | 2 | 6 |
| 36 and 36 | 0.03 | 0.2 | 0.62 | 42 | 15 s | 11 | 6 |
| 78 and 78 | 0.01 | 0.2 | 0.62 | 60 | 20 s | 2 | 12 |
| 78 and 78 | 0.0125 | 0.18 | 0.45 | 54 | 60 s | 25 | 18 |
| 78 and 78 | 0.02 | 0.17 | 0.62 | 24 | 40 s | 71 | 5 |
| 171 and 171 | 0.01 | 0.15 | 0.62 | 51 | 60 s | 28 | 7 |

"Home" is how far from the middle the triangles stand, and "Red with blue" how often the colours knock together in such a film, before `--more`. (Measured at `c7f277ad3`. What was
mended since has done it some good: 145 films in 176 tries where that one had 133.)

What makes it hard is not the number of balls as such, but how often each of them has to get past the other colour. That grows with their number, their size and
their speed, and the nearer the triangles stand to each other. A run glides through or gets lost, and several short ones do better than a long one.

Ten and ten take 0.09 s on one core of the Intel, where the two ways before this one took 162 s (pair by pair, `7f0b9f7a0`) and 7 s (annealed, `5165050a2`). But their films
were fuller: red and blue met 14 times in an annealed one, and do so 6 times in one of these. Where they are to meet as often as that, annealing is still the quicker way for few
balls: some 11 s a film, and 25 with `--more`. It came no further than fifteen and fifteen.

What made it fast, once it worked:

- **To give up soon.** Of the time spent on turns 95 % had gone into ones that came to nothing. Most of those that succeed do so within three rounds, and how much stir the first asks for tells most of it.
- **To solve only round a change,** with an exact factor, and to take more in only where the rim is still pulled.
- **To try a trouble that was in vain before less and less often.** More than half of the failures were an encounter that had come back as it was.
- **To let red and blue bounce, and not only dodge.** That alone gives two to three times as many films.
- **To forget what was promised for a way that is no more.** Two balls that have just missed each other have to keep clear for a moment longer. While that was held against them after one of them had gone another
  way, right films were called wrong in one step out of five, and half as many came of the hard ones.

What did not do, so that nobody tries it again without a new idea: to walk from film to film, a knock more or less at a time (slow, and the colours hardly
meet); to weigh the lists as nature would (a hard knock is hardly ever drawn); to take a natural film and draw its ends home (the ways tangle); to let balls overlap
and push them apart (good for ten and ten, one in four for fifteen); to rate hundreds of soft turns by how the film would give way (no better than a few at random); to
keep a colour away from where the other one gathers (no difference).

**The page's larger films**, and one of ten and ten that stood there until 1 Jan 2027. `--n 10 --r 0.045 --speed 0.36 --seed 29 --secs 5 --more 50 --each 2`, `--n 78 --r 0.0125 --speed 0.18 --home 0.45 --seed 8 --secs 200 --more 380`
and `--n 171 --r 0.01 --speed 0.15 --seed 10 --secs 250 --more 330 --each 8`, the best of 60 tries (30 seeds at each of two speeds), of 15 and of 16, for 34 cents in all. A clock ends each try, so another machine finds other films.
`lab/judge.mjs` runs each from its start alone, by the page's own law in whole numbers of 38 digits: every knock of the list happens, and no other, and blue
misses its places by a billionth of a radius at most. It also picks the red ball to be nudged, the one that spoils most: in these films all of the blue balls, where the middle
one of the red spoils 10 of 10, 74 of 78 and 163 of 171. In a browser's own 16 digits the middle film gets one knock too many and blue ends up to 0.4 radii
askew, and in the large one up to 1.3.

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
