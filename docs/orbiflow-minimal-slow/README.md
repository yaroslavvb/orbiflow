# Orbiflow Minimal Slow

[Run on GitHub Pages](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/) · [Run on Spacesheep](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal-slow) · [Compare with Orbiflow Minimal](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal)

One ∗642 disc, six jets and four dye wells. The page shows only the animation. The browser loads the modules directly, with no packages or build step.

From the repository root, run `python3 -m http.server 8000 --directory docs` and open [the example](http://localhost:8000/orbiflow-minimal-slow/). It needs WebGL 2 and floating-point colour buffers. Opening the file directly can prevent the browser from importing modules.

Drag or use a trackpad to pan. Pinch or use the mouse wheel to zoom. Twist or use Shift and the wheel to turn. Space freezes the fluid while the camera stays live. R or a double-click restores the view.

## Follow a frame

[main.js](main.js) keeps two clocks. The fluid advances in fixed steps. The camera can move between steps.

1. `step(emit(++frame * dt, dt))` samples the jets and wells and advances the fluid. Only jets push. Both can paint.
2. `refresh()` builds the filtered dye and glow once if the fluid changed, even after several steps.
3. `draw(eye.view())` projects the result. This is the only drawing work while paused.

## Change one thing

| Experiment | Where to edit |
| --- | --- |
| Give one pair of jets a different rhythm | In [sources.js](sources.js) change `delay` on one row of `corners`. For example, set it to `0.25` on the order-4 row to delay both jets by 1.5 seconds. |
| Change colours or pulse shapes | Edit `azure`, `vermilion`, `jet` or `well` in [sources.js](sources.js). The two palettes supply colours. The jet and well functions shape their pulses. |
| Double the dye resolution | Set `dyeSize` to 1024 in [main.js](main.js). The flow grid stays at 160. |
| Change the repeat time | Set `period` in [geometry.js](geometry.js). Choose a whole number of simulation steps per half cycle. The feedback delay follows the sources. |
| Compare pressure solves | Adjust `iterations` in [main.js](main.js) or replace `jacobi` in [fluid.js](fluid.js). |
| Change highlights and glow | Edit [display.js](display.js). The dye field is the only simulation output the display reads. |
| Try another gesture | In [camera.js](camera.js), map a new input to `move(from, to, scale, angle)` in `gestures`. Use canvas pixels for the anchors and radians for the turn. |

## Why two triangles suffice

The base triangle has corners of orders 6, 4 and 2. Reflection across one side changes both colour and time. [Geometry](geometry.js) joins two copies along that side, giving the flow a single continuous region. The blue and orange partners fire three seconds apart. A well on the shared side keeps both arrivals.

[Domain](domain.js) reflects jets across nearby walls and folds screen pixels into the same region. Every grid pass applies this rule directly. A reflected velocity turns with the mirror. The curl changes sign. Pressure and dye keep their values.

Read `step` at the end of [fluid.js](fluid.js) first. Each line of the form `write(destination, formula, inputs)` names a grid, the equation for one point and the fields it reads. [GPU](gpu.js) runs the equation across the grid. The curl grid becomes the divergence grid after stirring. Each pressure iteration leaves one free grid for the next calculation.

The example is specialized to ∗642. In particular the dividing mirror passes through the centre of the simulation disc. A different triangle needs matching wall normals, nozzle frames and a check of how that mirror carries velocity.

## What became smaller

The [published original](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal) at version `90ab56d95eb2` has 8,312 lines in one HTML file. This version has 741 lines across the HTML and eight JavaScript modules, including comments and blank lines. The reduction includes deliberate omissions.

- A fixed clock replaces refresh detection, input prediction and frame scheduling. A slow device can fall behind real time.
- One velocity grid and one dye grid replace additional grids for deep zoom. You can zoom from 0.35× to 128×, with less detail at high magnification.
- Each step computes reflections directly and keeps the last half cycle of velocity fields. At 60 steps per second that history costs about 35 MiB. A production version can cache the reflection maps or sample the history less frequently.
- Direct gestures, simple glow and filtered texture sampling replace inertial motion, motion blur, particles and the multi-level bloom pipeline. The picture will differ from the optimized example.

Run `node --test test/orbiflow-minimal-slow.test.js` from the repository root to check geometry, phase relationships, reflections, pressure, feedback timing, paused redraws and pinch anchors.
