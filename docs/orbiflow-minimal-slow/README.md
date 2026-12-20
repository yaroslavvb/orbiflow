# Orbiflow Minimal Slow · the original ∗642 example

[Run the teaching example](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/classic.html) · [Open the generic viewer](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal-slow) · [Extend the generic viewer](../../minimal/README.md)

Six jets and four dye wells paint the entire ∗642 disc. **The simulation covers one tile.** To draw the repeating pattern, the renderer works backwards from each screen pixel to a point in that tile.

![The initial disc with one tile highlighted. The enlarged tile shows six jets, four wells and the open edge between the blue and orange halves.](diagrams/tile.svg)

*The colours identify the two jet families and their relative timing. The diagram on the right recentres the highlighted tile and turns the shared edge BC upright. The numbers beside the letters give the corner orders.*

[Run locally](#run-locally) · [Code map](#code-map) · [Follow a frame](#follow-a-frame) · [Symmetry](#why-two-triangles-suffice) · [Fluid solver](#inside-one-fluid-step) · [Try an edit](#change-one-thing)

## Run locally

From the repository root, serve the files over HTTP so the browser can import the modules.

```sh
python3 -m http.server 8000 --directory docs
```

Open [the example](http://localhost:8000/orbiflow-minimal-slow/classic.html) in a browser with WebGL 2 and `EXT_color_buffer_float`. There are no packages to install or build steps to run.

Drag or scroll on a trackpad to pan. Pinch or use the wheel to zoom. Twist or use Shift and the wheel to turn. **Space** pauses the fluid. **R** or a double-click resets the camera.

## Code map

[classic.html](classic.html) provides the canvas and loads [main.js](main.js). Start with `tick()` at the bottom of that file, then follow the part you want to change.

| Module | Start here | Responsibility |
| --- | --- | --- |
| [main.js](main.js) | `tick` | Sets the simulation sizes and time step. Decides when to advance, refresh and draw. |
| [geometry.js](geometry.js) | `star642` | Builds the tile, its three walls, the reflection across BC and the starting camera matrix. |
| [sources.js](sources.js) | `sources` → `sample` | Places the nozzles and wells once. Samples their colours, widths and impulses at a given time. |
| [domain.js](domain.js) | `images`, `fold` | Reflects nearby jets across walls in JavaScript. Maps samples back inside the tile in the shader. |
| [fluid.js](fluid.js) | `step` → `write` | Updates the velocity, pressure and dye fields. Exposes the dye texture to the display. |
| [projection.js](projection.js) | `stir`, `jacobi`, `correct` | Defines the shader functions for stirring, pressure correction and dye transport shared with the generic viewer. |
| [gpu.js](gpu.js) | `field`, `pass` | Allocates textures and runs a fragment shader over a grid or the canvas. |
| [gestures.js](gestures.js) | `gestures` → `apply` | Maps pointer, wheel and trackpad events to anchor positions, zoom and rotation. |
| [camera.js](camera.js) | `move` → `exposure` | Turns gestures into a path of views. Each view has a centre, radius and transformation matrix. |
| [display.js](display.js) | `refresh`, `draw` | Prepares dye and glow once, then draws a sharp view or a motion exposure. |

## Follow a frame

![Each fixed step samples sources and advances the fluid. Refresh runs once if the dye changed. The camera and the most recent textures feed draw every frame, even on pause.](diagrams/frame.svg)

`requestAnimationFrame` calls `tick(now)` when the browser is ready. A **step** advances the simulation by 1/60 second. A **frame** draws the latest result. The variable `frame` counts simulation steps.

1. **Advance.** Accumulate up to 50 ms of new elapsed time. For each whole step due, `emit` samples the sources and `step` updates the fluid. A display frame can contain zero to three steps.
2. **Refresh.** If any steps ran, build smaller copies of the dye texture (mipmaps) for sampling near the rim. Blur the dye horizontally and then vertically into a separate glow texture.
3. **Draw.** Project the latest dye and glow onto the canvas using the views sampled by `eye.exposure()` at the start of the frame.

Try **Space**, drag the pattern and press **R**. While paused, `tick` stops adding simulation time. The last step still supplies the dye, and the camera still responds. Reset brings back the same frozen picture.

### A 60 ms shutter

Pause the fluid and pan slowly. Imagine holding a finger on one screen pixel. What colours passed under it in the last 60 ms? The renderer samples that pixel at 24 evenly spaced times and combines the results in one draw. For comparison, [try the same pan with the shutter off](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/classic.html?shutter=0).

- **Follow the hand.** Each gesture records how to move its anchor between two input times. Only the first move needs an estimate of its duration, one 60 Hz frame. At a mirror, the camera can switch to an equivalent reflected tile. Sampling the gesture before that switch keeps the path continuous.
- **Average the light.** Every sample draws the current dye, glow, highlights and rim from its own view. The shader approximates light by squaring each colour channel, then takes the square root of the mean. It never feeds an old picture back into the next one.
- **Stop.** After 60 ms without movement the original sharp shader draws a single view. Reset and resize clear the path immediately. Fluid motion alone stays sharp. The shutter adds no solver steps or dye snapshots.

## Why two triangles suffice

The `*` in `*642` denotes mirrors. The numbers divide 180° to give the angles at A, B and C in the [tile diagram](diagrams/tile.svg). They are 30°, 45° and 90°. Reflecting ABC across BC gives A′BC. Together they form one larger triangle with three outer walls. C lies along the wall from A to A′.

**Why simulate both halves?** A plain reflection would repeat the same motion on both sides at the same instant. Solving the two halves together lets the jets run out of phase while fluid crosses BC freely.

- Each half has a jet just inside each corner. A jet pushes the fluid and deposits dye. The orange jets follow their blue partners by half a cycle, three seconds at the default period.
- A well deposits dye only. A and A′ have separate wells. The wells at B and C each alternate between the two palettes, giving four wells in total.
- Near an outer wall, `images` adds reflected copies of a jet so its brush reaches across the edge. `fold` reflects outlying samples back into the tile. A reflection turns velocity vectors and reverses the sign of curl, the local spin. Pressure and dye retain their values.

### From a pixel to the tile

For each pixel inside the disc, [display.js](display.js) subtracts the camera centre, flips the vertical axis and divides by the radius. `lift` turns that 2D disc point into a point on the hyperboloid `x² + y² − z² = −1`. Here a 3×3 matrix can express a hyperbolic pan, rotation or reflection.

After the camera transform, `fold` repeatedly reflects the point across the wall it lies furthest beyond. `project` returns to the disc. The tile sits inside a padded rectangle whose lower corner and dimensions are `low` and `span`. The function `grid` maps that rectangle to texture coordinates between 0 and 1. The solver uses the same fold for samples just outside a wall.

As you pan, `rebase` brings the camera back to an equivalent nearby tile. This keeps the matrix entries small even on a long trip across the disc.

## Inside one fluid step

![The flow grid receives jet forces, saves velocity history, mixes in a reflected sample, stirs, solves for pressure and moves the velocity. The new velocity transports dye from the jets and wells on a finer grid.](diagrams/step.svg)

Read `step` near the end of [fluid.js](fluid.js) from top to bottom. Each `write(destination, formula, inputs)` runs a small GPU program at every point of a grid. The tile supplies the sampling and injection functions in `fluid.js`. [projection.js](projection.js) supplies the shared fluid equations. `write` compiles each formula on first use and reuses it on subsequent steps.

1. **Inject.** Jets push the 160 × 160 velocity grid. Jets and active wells paint the 512 × 512 dye grid. The finer grid lets the colour carry more detail.
2. **Mix in the past.** Save velocity just after the push. Starting at step 181, `hold` looks up the velocity from 180 steps earlier at the point reflected across BC. It reflects the vector too, then mixes about 4.9% of that result into the current velocity.
3. **Stir.** `spin` measures local rotation. `stir` reinforces swirls and blends a little of the neighbouring velocity into each cell.
4. **Reduce divergence.** `spread` measures the net flow out of each cell. Fourteen `jacobi` iterations estimate a pressure field. Subtracting its gradient brings inflow and outflow closer to balance.
5. **Transport.** Trace backwards through the velocity field to find where each sample came from. For dye, a second trace estimates the error in the prediction. `correct` limits the corrected colour to the range of the four nearby source samples to avoid overshoot.

**Why the pattern can vary between cycles.** After the 0.8-second warm-up, the sources repeat every six seconds. The history stores velocity after injection, before stirring and pressure correction. It nudges the flow towards the symmetry. The dye keeps evolving, so two pictures six seconds apart can differ.

### Reading a shader call

```js
write(scalar, 'spread(p)', { velocity });
```

Here `p` is a texture coordinate inside the tile. The shader reads neighbouring velocities, computes divergence and stores it in `scalar`. The previous operation already used the curl stored there, so overwriting it is safe. Pressure needs a different arrangement. Each iteration reads one grid and writes another, then swaps their names. Keep the destination separate from every texture the same pass reads.

## Change one thing

| Experiment | Where to edit |
| --- | --- |
| Give one pair of jets a different rhythm | In [sources.js](sources.js) change `delay` on one row of `corners`. For example, set it to `0.25` on the order-4 row to delay both jets by 1.5 seconds at the default period. The well keeps its timing. |
| Change colours or pulse shapes | Edit `azure`, `vermilion`, `jet` or `well` in [sources.js](sources.js). The two palettes supply colours. The jet and well functions shape their pulses. |
| Double the dye resolution | Set `dyeSize` to 1024 in [main.js](main.js). The flow grid stays at 160. |
| Change the source period | Set `period` in [geometry.js](geometry.js). Choose a whole number of simulation steps per half cycle. The feedback delay follows the sources. |
| Compare pressure solves | Adjust `iterations` in [main.js](main.js) or replace `jacobi` in [projection.js](projection.js). |
| Change highlights and glow | Edit [display.js](display.js). The dye field is the only simulation output the display reads. |
| Try another gesture | In [gestures.js](gestures.js), call `apply(event, from, to, scale, angle)` in `gestures`. Use canvas pixels for the anchors and radians for the turn. |
| Change motion blur | Set the shutter duration in milliseconds in [main.js](main.js). The `samples` constant in [camera.js](camera.js) controls the cost and smoothness of that exposure. |

Changing the surface requires more than editing the corner orders. The placement of the nozzles, the walls in `star642` and the feedback reflection in `hold` all depend on the same geometry. In particular, BC passes through the origin of the centred disc, so a single reflection matrix works for velocities everywhere.

## What became smaller

The [published original](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal) at version `90ab56d95eb2` has 8,312 lines in one HTML file. This example uses ten JavaScript modules and specialises in the starting ∗642 view. The generic viewer imports `gestures.js`, `projection.js` and `gpu.js` directly.

- A fixed clock replaces refresh detection, input prediction and frame scheduling. A slow device can fall behind real time.
- One velocity grid and one dye grid replace additional grids for deep zoom. You can zoom from 0.35× to 128×, with less detail at high magnification.
- Each step computes reflections directly and keeps the last half cycle of velocity fields. At 60 steps per second that history costs about 35 MiB. A production version can cache the reflection maps or sample the history less frequently.
- The camera follows the hand without inertia. The display uses one glow texture and omits particles and multi-level bloom. The picture will differ from the optimized example.

## Check a change

From the repository root, run the focused tests.

```sh
node --test test/orbiflow-minimal-slow.test.js
```

They check the geometry, timing, reflections, pinch anchors, shutter and order of GPU operations. The solver tests use a stand-in for WebGL. With Chrome for Testing and Playwright available, `node test/minimal-shutter.browser.mjs --probe` compares three pan speeds against 64 sharp views of the same frozen dye and checks that the picture settles after 60 ms.
