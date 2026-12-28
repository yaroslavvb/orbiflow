# One fluid, two directions of time

The sources of [the tutorial](https://yaroslavvb.github.io/orbiflow/reports/one-fluid/). It explains how the Jets of `∗∞∞` run forward and backward in one incompressible fluid. The figures run a small fluid of their own, by the same recipe as Orbiflow's.

| File | What it does |
| --- | --- |
| `engine.js` | the small fluid: `createStrip` has the rules (push, spread, press, mirror, add, carry, rub), `createSolver` the step that the page prints and the rounds of the solve |
| `scenes.js` | the jets of each figure, and Orbiflow's own three |
| `solve.js` | drives the solver a step at a time, takes one step apart, and runs the program backward for the figure that shows why nobody does |
| `films.js`, `worker.js` | films, solved away from the page's own thread, one after another; only the blown half is kept |
| `painter.js` | the ink, in WebGL 2: each pixel is walked back along the wind to the jet that blew it, and ahead to the one that will catch it. One context for all figures |
| `stage.js` | a picture with its mirrors and mouths, the clock, the bar of time |
| `figs/` | the figures, one to a file, and `ui.js`, the controls of the tutorial before this one |
| `page.src.html`, `orbiflow.src.html`, `page.css` | the words and the look |
| `build.mjs` | all of it into `../index.html`, one file beside `assets/` and `media/` |
| `test/engine.test.js` | what the page says of the fluid, and its proof on a flow that is made up |

    node --test docs/reports/one-fluid/code/test/*.test.js      # a quarter of a minute
    npm install --prefix /tmp/katex-env katex@0.16.47           # once
    node docs/reports/one-fluid/code/build.mjs --katex /tmp/katex-env/node_modules/katex --commit <the build of Orbiflow that the page describes>

`media/strip.mp4` is Orbiflow itself: one period of the view, drawn by its own engine with no browser, 60 pictures a second and without sparks. The file holds four pictures above each other, so that they keep step: the whole, the blown ink, the caught ink, and the whole flipped with its frames in the opposite order.

Spacesheep has a copy, `@yaroslavvb/one-fluid`: the same `index.html`, `assets/` and `media/`.
