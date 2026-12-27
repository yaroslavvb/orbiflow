# Reverse Flow Lab

[Open it](https://yaroslavvb.github.io/orbiflow/reverse-flow-lab/) · [on Spacesheep](https://spacesheep.dev/@yaroslavvb/reverse-flow-lab)

Half of the jets blow and the other half catch, in one fluid. The lab shows the same jets at the same moment, solved in several ways, two of them side by side under a line that you drag. It opens on `432` where time turns round about the 4-fold axes, on Peirce's chart, 4.6 times zoomed.

It answers a typed ask of Sun 27 Dec 2026: *"reverse flow looks jittery … it's not smooth as forward flow, you can see it around the 4-fold rotation center. Can you prototype various ways of solving for forwards+reverse tenet'like turbulence where both reverse and forward motions look fluid"*.

## What was wrong

Orbiflow finds one wind for both kinds of jets, and that part is right. The ink that is going to be caught is another matter: it is a film of the forward ink, six pictures a second, played backwards. Between two pictures each one is carried on and the two are faded into one another.

- **It is carried along the wrong flow.** The flow used is that of the blowing jets alone. The wind that really moved the ink has the catching jets in it too, and round the 4-fold centre, where the two kinds stand side by side, the two differ the most. So the ink drifts off for a sixth of a second and is put right at the next picture.
- **A fade shows both pictures**, so an edge that they disagree on is there twice.
- **The rule for who has a place** looks at a neighbourhood, so a place changes hands in jumps.

Nothing in the page saw it. His visit has 19 episodes of that view, each at 60 frames a second with 1 to 5 skips. The check of the film's beat (`tools/check/helpers/turn-beat.mjs`) reads the light at fixed places and says 0.000 %.

## Two measures

**Slip**: carry the last frame on by the wind for a sixtieth of a second and compare it with the next one. What is left, as a part of the whole change, is the slip. 0 is a fluid. At 1 the wind explains nothing of the motion.

**Jitter** knows nothing of the wind: small patches of the picture are followed from frame to frame, and it is the change of a patch's step from one frame to the next, as a part of the step. All pictures are made equally soft first. A pattern that is carried exactly by this wind reads .12 to .17, for the wind itself is unsteady.

| His view, round the 4-fold centre | Slip | Jitter | Jitter when the film changes its picture |
| --- | ---: | ---: | ---: |
| Orbiflow today | 1.12 | .27 | .57 |
| Its forward ink alone | .83 | .10 | no beat |
| The same film, moved by the whole wind, in Orbiflow's own engine | | .18 | .26 |
| One picture and the new ink laid on the way, in Orbiflow's own engine | .68 | .18 | no beat |
| Traced, in the lab | .48 | .16 | no beat |

The forward ink's slip is that high because a zoomed view has a finer flow of its own, which the measure does not know. By jitter it is as smooth as it looks.

The beat is not of this ball alone. On `442`, three times zoomed, the jitter is .32 when the film changes its picture and .11 in between, and .09 for the forward ink. On `2222` it is .30 and .13.

## The ways

Two questions are kept apart: how the flow is found, and how the ink is found in it.

<!-- ways -->

## How it works

- **A flow is a few numbers.** A flow that neither gathers nor spreads comes out of one function on the ball. Of the ball's harmonics the surface's symmetry leaves few, and the law of time halves them ([harmonics.js](harmonics.js), [flows.js](flows.js)). A period of the app's own flow is 100 kB.
- **The ink is found by walking.** Each pixel goes back along the wind to the jet that its ink came from. What will be caught is not another matter: by the law it is what stands at the partner's place at the mirrored moment, so the same function is asked ([ink.js](ink.js), [painter.js](painter.js)).
- **A long walk is made once.** Eight times a second a sheet of ink is traced, and each frame takes one short walk from it, with the new ink laid on the way.
- **No place has two inks.** It belongs to the ink whose claim is the stronger, and a claim only fades with age. Both are carried with the fluid, so no place changes hands in a jump.

| File | What it does |
| --- | --- |
| [scene.js](scene.js), [bake/scene.json](bake/scene.json) | the jets, their inks through a period, and his view, as Orbiflow has them |
| [harmonics.js](harmonics.js), [flows.js](flows.js), [flows/](flows) | a flow as numbers, its file, and the flows |
| [glsl.js](glsl.js), [ink.js](ink.js), [painter.js](painter.js) | the traced ink |
| [film.js](film.js) | Orbiflow's film of today, by its own programs, and its two mends |
| [drops.js](drops.js) | drops that go with the wind |
| [ways.js](ways.js), [words.js](words.js) | the ways, and what is said of them |
| [stage.js](stage.js), [panel.js](panel.js), [slices.js](slices.js), [main.js](main.js), [page.html](page.html), [style.css](style.css) | the page |
| [bake/](bake) | how the flows were made: [dump.mjs](bake/dump.mjs) and [app.mjs](bake/app.mjs) take the app's, the others solve for their own |
| [SOURCES.md](SOURCES.md) | where the ideas come from, 37 papers |

## Try it, build it

    python3 -m http.server 8080                  # in the folder above this one: http://localhost:8080/reverse-lab/page.html
    node reverse-lab/build.mjs                   # docs/reverse-flow-lab/index.html
    node reverse-lab/check/page-check.mjs        # the built page in a headless browser, every control, at five sizes

Commit the sources first and build after: the page names itself by the commit.

The two tools that need Orbiflow's engine without a browser, [bake/dump.mjs](bake/dump.mjs) and the measures of the engine's own picture, ran in a harness that is not in this repository.
