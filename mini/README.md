# Orbiflow Mini

[Open the viewer](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/) · [Spacesheep](https://spacesheep.dev/@yaroslavvb/orbiflow-mini) · [Source size](SIZE.md) · [Refactoring blueprint](https://spacesheep.dev/@yaroslavvb/fable-december-refactoring-blueprint)

Orbiflow Mini is a playground for simple code. The [full Orbiflow](https://yaroslavvb.github.io/orbiflow/) is the one to use every day, with many more patterns, projections and tools. Now and then one of its features comes over here, chosen for what it adds to so few lines. The whole viewer stays under 10,000 of them, which [a test](test/viewer.test.js) checks. It was called Minimal Slow until 22 December 2026, and the old addresses lead here.

This directory is a complete 2D viewer. You can move it to an empty folder, run `npm ci && npm test && npm run build` there and open `dist/index.html` offline. The only build dependency is esbuild. The application runs on browser APIs and WebGL 2.

Start with [∗642 Jets](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=*642&tc=c2.0.0.1_t2.0.0.1&print=jets). Open **Layers** to try Clocks, Pebbles or Quotient. Type an orbifold symbol, and its picture starts at the last key, or open the book of famous ones. Try `oo`, `∗∞∞∞∞`, `o` and `*532`. The View menu follows the geometry.

Drag with a Pencil, finger or mouse. Lift while moving to glide, then touch again to catch the picture. You can put a finger down before lifting the Pencil and continue from there. A two-finger slide pans, a pinch zooms and a twist turns. Scroll with a trackpad to pan or use a mouse wheel to zoom. Shift + wheel turns. **Space** pauses the pattern while you move the camera. **G** shows the generators, a turn by the mark of its order and the others by the line of their wall.

| Control | Press | Hold, right-click or press ↓ on the key |
| --- | --- | --- |
| Play | Start or stop moving | Choose a pace, aim with the dial or follow a named generator. Select it again to release it. |
| Centre | Return to the chosen place, also **R** | Choose a corner, cone or other named place. Select it again to clear it. |
| Book | Choose a famous surface | Choose from the whole catalog |
| View | Choose a projection | Adjust Zoom, Reach or Pull where applicable, Turn, Centre and the Shutter, the part of each picture’s time that it stays open. |

Try [3333 in log-radial view](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=3333&chart=log&print=jets). Its initial Reach is 2.75. The [radial projections](charts.js) choose a starting distance from the area of each surface. Moving the slider sets a personal value for that projection. Return to the marked default to let the surface choose again. Links use `reach` or `pull`.

**Time + Color** appears for Jets and Clocks. Select a tab, then a number and a colored generator chip. The picture and link update immediately. Related offsets can move together to satisfy the group relations. In the Time tab the triangle beside a generator says which way time runs in the copy that it leads to, and a press [turns it round](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=*442&tc=t2.0.0.r0&print=jets) where the group allows that. Clear resets the active tab. Try [a saved four-color ∗2223](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_p4.1032.0213.2310_t2.1.1.0) and switch between generator sets to describe the same picture in different ways.

## The path from a symbol to a pixel

```mermaid
flowchart LR
  link[Link or controls] --> view[Candidate view]
  view --> surface[Signature + parameters]
  surface --> cell[Cell, walls, features]
  cell --> solver[Generators and relations]
  solver --> field[Pattern]
  cell --> field
  cell --> paths[Paths and places]
  paths --> camera
  hand[Gestures] --> camera[Camera path]
  camera --> shutter[The instants of one exposure]
  shutter --> frame[One frame record]
  frame --> draw[Chart → fold → paint → marks]
  field --> draw
  draw --> smear[Smear the gaps between instants]
  smear --> meter[Skips and episodes]
```

Start in [main.js](main.js). Every link and every choice hands a patch to `update` in [view.js](viewer/state.js), which builds a candidate. The viewer adopts it only after the surface, the constraints and the shader have all worked, so a mistake never disturbs the picture on the screen. Centre, Zoom and Turn skip this step and go straight to the camera. At every picture the camera then takes one step, and the page prepares a frame, advances the field and draws. A pause freezes the pattern clock while the camera keeps working. Only a solve runs on to its end.

A few objects carry everything between the modules.

| Object | What it holds | Made in |
| --- | --- | --- |
| `scene` | One surface. Its geometry `G`, the center, walls and corners of a cell, its features, generators and places, and the shader code that folds a point into the cell | [surface.js](surface.js), then `kernel` in [geometry.js](fold.js) |
| wall | One side of the cell. Its `normal` and `distance`, the motion `outward` to the neighbor, the inverse `matrix` that folds a point back and `what` kind of motion it is | [cell.js](surface/cell.js) |
| feature | A cone, corner, mirror, crosscap, handle or funnel. Its matrix `frame` stands at its point, and `home` is the same matrix folded into the cell. One that lies on a cut has its `length` | A table for each geometry, below |
| generator | A named motion with its `matrix`, `what` it is, its `word` and the `wall` it crosses | [presentation.js](surface/presentation.js) |
| place | A labeled point or cut that the camera can go to | [names.js](names.js) |
| `tc` | A Time + Color assignment, by generator for the link and by wall for the shader | [symmetry.js](time-color.js) |
| `state` | Everything a link can say, each choice by its id and as the object which that id stands for | [view.js](viewer/state.js) |
| pose | Where the viewer stands. A `matrix` into the tile, the `copy` of the pattern there, `zoom` and `pan`, and the `course`, which keeps its place on the selected path | [camera.js](camera.js) |
| `frame` | One picture, from the instants of its exposure to its timing | [frame.js](viewer/picture.js) |

Points are columns, matrices are row-major and a line is the covector that vanishes on it. This holds on the unit sphere, on the plane z = 1 and on the hyperboloid, so most code never asks which geometry it is in.

| To change | Start here |
| --- | --- |
| Symbols and their cells | [signature.js](surface/signature.js), then the table for its geometry, [sphere.js](surface/sphere.js), [wallpaper.js](surface/wallpaper.js) or [plan.js](surface/hyperbolic/plan.js) |
| Metrics, isometries and folding | [math.js](math.js) for the three spaces, [motions.js](motions.js) to recognize an isometry, [geometry.js](fold.js) for the fold on the CPU and in GLSL |
| Generators, relations and labels | [presentation.js](surface/presentation.js), [basis.js](surface/basis.js), [names.js](names.js) |
| Color and time constraints | [symmetry.js](time-color.js), [solver/](solver/), [its sheet](ui/time-color.js) |
| Where to look and what to follow | [camera.js](camera.js), [paths.js](surface/paths.js), [clock.js](clock.js) |
| Projections | [charts.js](charts.js) |
| How the hand moves the picture | [input.js](input.js), with the [contact tracker](input/contacts.js), the [wheel](input/wheel.js) and the [trail](input/trail.js) both read. Pan, turn and zoom share one path. |
| What to paint | [prints/](prints/), [palette.js](palette.js), [marks.js](render/marks.js), [render.js](render.js) |
| How a picture shows motion | [timing.js](timing.js) for its moment, [shutter.js](shutter.js) for its exposure, [smear.js](render/smear.js) for the second pass |
| How much work a picture takes | [shutter.js](shutter.js), [compute.js](compute.js) and, for the grids of Jets, [fluid.js](prints/jets/fluid.js) |
| Controls | [shell.js](ui.js) for the toolbar, [panels.js](ui/panels.js) for what opens and shuts, [cards.js](ui/cards.js) for what stands in the cards, [style.css](ui/style.css) |
| How a panel is written and kept up to date | [elements.js](ui/elements.js), [controls.js](ui/controls.js) |
| Links | [view.js](viewer/state.js) |
| Instruments | [stopwatch.js](render/stopwatch.js) for the graphics card, [screen.js](meter/screen.js) for the screen, [skips.js](meter/skips.js) for the account, [telemetry.js](meter/telemetry.js), [delivery.js](meter/delivery.js) |

`charts/`, `input/`, `render/` and `surface/` hold the private parts of the module they are named after, and `surface/pants/` those of `surface/hyperbolic.js`. [patterns.js](prints.js) lists the patterns in `prints/`. `solver/` is shared by `surface.js`, `symmetry.js` and the Time + Color sheet.

The scope is spherical surfaces, Euclidean wallpaper groups and hyperbolic surfaces. [catalog.js](catalog.js) lists 126 symbols, and the search field accepts others through the same pipeline. Rosettes and the seven frieze groups are left out. Hyperbolic cusps such as `*iii` stay available here.

The projections were chosen from 3,110 pattern-related telemetry episodes in the 24 hours ending around 14:12 Pacific on December 20, 2026. The disc, plane, conformal band, log-radial disc, globe, Klein disc and Peirce projection accounted for 96.1% of them. These counts measure episodes, not unique people.

### From a symbol to a cell

```mermaid
flowchart TD
  symbol[Conway signature] --> cost{Curvature from defect}
  cost -->|Positive| sphere[Spherical triangles and solid symmetries]
  cost -->|Zero| flat[Lattice and plane isometries]
  cost -->|Negative| cut[Pairs of pants and their cuts]
  sphere --> orbit[Walk the orbit of the center]
  flat --> orbit
  orbit --> cell[Cell and paired walls]
  cut --> cell
  cell --> loops[Walk vertex cycles to obtain relations]
  loops --> solver[Apply signed clock shifts and ink permutations]
  solver --> output[Wall table for the camera and shaders]
```

[sphere.js](surface/sphere.js) and [wallpaper.js](surface/wallpaper.js) are tables with a row for each group or family of groups. A row gives some motions that generate the group, an observer off every axis, the named points and the opening view. [cell.js](surface/cell.js) finds the sides from these motions. [hyperbolic.js](surface/hyperbolic.js) glues pairs of pants and gives the sides directly. Each wall separates the observer from a neighboring image. [geometry.js](fold.js) gives the camera and the shaders the same crossing order, limit and signed shifts. Their tolerances differ because shader floats have less precision.

Four keys describe a surface. A symbol alone selects a default decomposition.

| Key | Meaning | Example |
| --- | --- | --- |
| `sig` (URL `k`) | Conway orbifold signature | `3333` |
| `p` | Pairing and decomposition | `01a.a23` or `02a.a13` |
| `c` | The length, twist, number and tag of each hyperbolic cut | `2.8_0.1_0` or `1.31696_0_1_a0` |
| `e` | Flat metric, specific to the surface | `2` on `**`, `1.7_0.18` on `o` |

[Open a parameterized 3333](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=3333&p=01a.a23&c=2.63392_0_0&print=jets) or [a flat strip](https://yaroslavvb.github.io/orbiflow/orbiflow-mini/#k=**&e=2&print=jets&tc=t6.0.0.1). From the viewer console, try

```js
mini.change({ sig: '3333', p: '02a.a13', c: '2.8_0_0' })
mini.change({ c: '2.8_0.1_0' })
mini.link()
```

A patch with only parameters keeps the others, the path and the generator assignment, then validates them on the new geometry. A changed generating set can require a new `tc` in the same patch. An invalid edit throws before replacing the previous view. Values are kept to five decimals. Treat pairing identifiers as text. In `2222`, `12.30` names the four cones in two pairs.

A cut editor would submit these same patches from a sheet in [shell.js](ui.js), with the draft kept local until Apply. The current interface has no cut drawing or unfolding.

### What one sample means

```mermaid
flowchart LR
  xy[Screen pixel] --> z[View radii]
  z --> q[Point of the model]
  q --> p[Camera isometry]
  p --> fold[Cross walls to the cell]
  fold --> sample[Cell point + scale + copy action]
  sample --> paint[Pattern color]
  paint --> hue[Color shift]
  hue --> mark[Marks and chart rim]
  mark --> light[Mean light over the instants]
```

A tile crossing changes orientation, color and the clock. The CPU reduces the camera to a nearby tile. The shader reduces each pixel by the same wall actions. The footprint of a pixel is measured before the fold, so a seam between two texture addresses does not inflate the blur.

**Color and time.** Each generator acts on up to eight inks and on a clock with up to twelve divisions. **Any permutation** lets a mirror exchange two colors while keeping a third fixed. A reversal also changes how delays compose. The [offsets](time-color/offsets.js) solve linear equations from the vertex cycles, modulo each prime power in the clock. [Permutations](time-color/permutations.js) do not commute, so a bounded search repairs them. An impossible choice leaves the last valid view and link intact and explains the problem in the sheet. A search that reaches its limit reports that no solution was found. It does not prove impossibility.

**Inks.** [The palette](palette.js) defines the two-tone inks and their order for each palette size. Clocks blends the two tones. A symmetry that only shifts time keeps the ink of each feature. Each nozzle starts with its feature’s ink and, beside a mirror, prefers one that the mirror keeps. In the default ∗642, two inks are present in each cell. A crossing of the third mirror swaps both inks and shifts the clock by half a period. Pebbles uses the color of each feature, and Quotient a light and a deep tone of one hue for each piece between cuts.

**Jets.** Every feature has jets. [nozzles.js](prints/jets/nozzles.js) places them, [jets.js](prints/jets.js) says what they emit, [fluid.js](prints/jets/fluid.js) moves it and [stencils.js](prints/jets/stencils.js) says what each texel does. Their places, sizes, speeds and rhythm follow the full viewer. A jet starts beside its cone, corner, mirror or funnel and blows away from it. At a corner it runs along a mirror and makes one plume with its image, unless crossing that mirror would change the time or every ink. A round takes 4.6 to 6.3 seconds. It begins with a white flash, goes on in bands of two tones and ends with black ink, which cuts the next shape out of the last one. With a symmetry in time every round takes the six seconds of the clock.

Ink covers ink. The texture stores an amount beside the color, so an old plume fades to black and keeps its hue. Time phases, reversals and the inks of a color symmetry have pages of their own in the texture, and all inks share one velocity field. A lookup stores where each texel across a wall really lives and how its velocity turns. Each step moves the flow in two halves. A half pushes it, stirs it, removes its divergence and carries it. Then the step lays the ink and carries that. Small differences grow in a fluid, so the flow of each page is pulled toward that of the next page one tick of the clock ago. The sheet of ink grows with the zoom, up to 2048 texels on a side, or 1280 on a touch screen. The sparks of the full viewer, its own fluid inside a cusp, its second grid under a deep zoom and its brighter rim are left out.

**Time that runs backwards.** Where a crossing reverses the clock, the ink of the next copy gathers and runs back into the nozzle. No fluid does that, because this one loses its motion and its ink. So the fluid runs forward everywhere, and copies that run backwards show a film of it.

- *The film* keeps the last period of the flow and the ink, six shots a second. Where the time offsets divide the period into equal ticks, the last tick is enough. The clocks of two copies that run opposite ways have a constant sum. So for each copy there was a moment when the other looked as this one has to look now. The two shots around that moment are carried to it by the flow and mixed. At a nozzle ink comes out on the spot, so there they are mixed as they stand.
- *The wall.* The two sides of a wall that turns time agree only twice in a period. Near it each side shows its own ink over that of the other side, which fades over most of a cell. The ink of the film never goes back into the fluid, where it would be filmed again and leave a new stripe in every period. But behind a mirror that turns time the fluid itself goes as the film does, so a jet that blows at the mirror meets its own image and goes on. The jets of a copy that runs backwards swallow the ink that reaches them.
- *The solve.* A film has to be full before it can run backwards. A view with a reversal therefore starts with a little more than two periods at eight steps to a picture, two to three seconds on an M5, under a bar. After that the flow repeats its film, and the picture comes round exactly every six seconds.

On the screen a copy that runs backwards differs from the mirrored film of its neighbor by 0.2 to 1.4 levels of 255 for `*442`, `*642`, `*632`, `**` and `o`. The film takes up to 160 megabytes, or 48 on a touch screen.

**Links.** A link records the view and settings, with the complete pose in `camera`. The viewer also reads the `v` orientation, `z` and `pan` of a link from the full app. Fluid history, the full app’s deep zoom and extra Peirce offsets are outside this format. A link whose assignment does not match the generators of its surface shows a warning and stays in the address bar until you choose new settings. Open **Time + Color** to select a replacement.

**Quotient** tests symmetries of the cell and its side pairings. Scalene mirror triangles are already chambers. Where it finds no exact subdivision, the menu says **Quotient · fan**.

### How a picture moves

A screen that shows 60 pictures a second shows a moving pattern as a row of copies, unless each picture is blurred over the way to the next. The page follows four rules, taken from the full viewer.

- **Every picture gets the same time.** [timing.js](timing.js) counts the refreshes of the screen and draws at every one or every few of them, for 60 pictures a second or as near as the screen allows. The camera and the pattern go on by one equal step. The moment at which the browser gets round to calling the page moves nothing.
- **An exposure is one step long.** It covers the way since the picture before, behind the picture and never ahead of it. A stop is sharp in the next picture. When a step is longer than a 72nd of the shorter side of the screen, both ends of the exposure fade, and it goes on into the step before. That is where an eye can no longer follow and would see the ends as copies.
- **Two passes close the gaps.** [render.js](render.js) draws up to six instants of the exposure exactly and adds up their light. [smear.js](render/smear.js) spreads that over the gap between two of them, along the way that each point goes. It finds the way from the derivatives of the chart, so no chart needs code of its own for it. At the size of a laptop an M4 draws Jets in 8 ms at rest, 9 at pace 4 and 13 at pace 16, and Pebbles in 3, 6 and 10.
- **The hand is read at the time of the picture.** A trackpad may report 90 times a second. Taking whatever has come by then would move one picture by one report and the next by two. [trail.js](input/trail.js) reads between two reports, as far behind as the last one has been old, usually about 10 ms.

In Chrome each picture is drawn right after the browser has taken the last one. The graphics card then has until the frame after the next for it, and a picture that takes long is still in time. While the picture moves the page leaves the address alone, because each change makes the browser redraw its own bar.

### What the meter counts

`60 fps* · 0 skips` comes from one account in [skips.js](meter/skips.js). While something moves, a new picture is due 60 times a second on most screens. When the old one stays instead, that is a skip, and the rate is the full one less the skips of the last second. So 59 fps means one skip in that second. A longer stop counts for a second at most, and building or solving another picture for nothing.

The browser can call the page evenly and still show a picture late. So three witnesses say when each picture came: the frame that it was drawn for, the moment the browser had it, and the moment the graphics card was done. The latest of them decides, and a delay that two of them saw counts once. [stopwatch.js](render/stopwatch.js) asks the card with a timer query, or with a fence where the browser has no timer, as in Safari. It never waits for an answer, so a picture is judged two or three pictures later. The first four pictures of a motion count for nothing.

The star marks what a page cannot know. A screen can still leave out a picture that came in time. A Mac with two screens does so in spells, about one in six seconds over some minutes and up to one a second in the worst of them. A small program on the same Mac can tell, and [screen.js](meter/screen.js) listens to it. [Start it](https://github.com/yaroslavvb/orbiflow/tree/main/tools/frame-truth) and open the viewer once with `#sync=screen`. Then the star goes, and the line counts the skips of the screen too. Without the program nothing is asked or sent. Rest the pointer on the line to see what the last picture took, and click it to count from zero.

## Three small experiments

`npm test` pins the lists of patterns and projections, so a new one belongs in [viewer.test.js](test/viewer.test.js) too.

**Add a pattern.** Create a module in [prints/](prints/), import it in [patterns.js](prints.js) and add it to the `prints` array. The layer list and the links read that array.

```js
export default {
  id: 'rings', name: 'Rings', animated: true,
  glsl: `
    vec3 paint(Sample s) {
      float d = abs(fract(length(s.xy) - s.phase) - .5);
      float ink = 1. - smoothstep(.04, .04 + max(s.pixel, .001), d);
      return vec3(.14, .78, .74) * ink;
    }`,
}
```

`s.xy` is tangent position in cell inradii, `s.uv` is texture position, `s.phase` is the local six-second clock modulo one, and `s.pixel` is the footprint in inradii. See [render.js](render.js) for the full structure. Provide `setup(scene, tc)` for constant uniforms, as numbers or flat lists. A pattern can say how many `instants` an exposure needs to blur what its clock moves, as [Clocks](prints/clocks.js) does. A pattern with a memory can implement `create(gpu, scene, run, tc)` returning `advance(frame)`, which gives the textures of each frame and may add a `grid` to its record. One that has to be solved first says how far it is with `solved`, from 0 to 1. There `frame.scale` is the number of backing pixels to a unit of length in the middle of the chart. GPU resources belong to the renderer. A static pattern omits `animated`.

**Add a projection.** A chart maps coordinates in view radii, positive y upward, into model space. Add an entry to `charts` in [charts.js](charts.js) and a glyph with the same id to `symbols` in [icons.js](ui/icons.js). This flat chart doubles the apparent size.

```js
{
  id: 'near', name: 'Closer plane', kind: 'E', ...infinite,
  toModel: ([x,y]) => [x/2,y/2,1],
  fromModel: ([x,y]) => [2*x,2*y],
  glsl: 'return vec3(.5*z,1.);',
}
```

Use `H`, `E` or `S`. For a bounded chart supply matching `edge(z)` and `edgeGLSL` expressions, positive inside. The CPU uses the forward map to anchor gestures and the inverse to measure how far a picture goes, the GPU uses the GLSL equivalent for every pixel. Check the inverse with a round trip. The head of [charts.js](charts.js) lists what else a chart can say, such as its own way to follow a drag or a horizon that stays level.

**Change the shutter.** [shutter.js](shutter.js) accepts a function that gives the light at `x` steps back, where `soft` is the part of the step before that the exposure also covers. For more light near the present try `shutter((x, soft) => 1 + soft - x)` in [camera.js](camera.js). Marks and patterns share every instant. A still picture takes one, and a moving one takes one for every six pixels of its way, up to six. When the graphics card needs almost all of a picture’s time, fewer stand further apart, down to three, and the exposure keeps its length. Add `shutter=0` to a link to compare with sharp pictures.

## Choosing an implementation for each stage

The app calls `run(stage, input, standard)` from [compute.js](compute.js) at every stage. Each has one built-in implementation. The app uses `compute()` with no overrides. Changing the number of instants leaves the display resolution and physics alone.

| Stage | When it runs | What an implementation returns or writes |
| --- | --- | --- |
| `grid` | When Jets starts | Width of the flow texture, a multiple of `side`, its pages in a row |
| `sheet` | Each picture of Jets while the fluid runs, and the end of a solve | Width of the ink texture, a multiple of its own `side`. The input also gives the width of the `present` one, 0 at first, and the length of a cell in `pixels` |
| `force` | Each half of a fluid step | Write the velocity, with the push of the jets and the change that the `film` asks for, into `forced` |
| `stir` | Each half of a fluid step | Write the stirred field into `velocity` |
| `pressure` | Each half of a fluid step | Return the pressure and corrected velocity textures in that order |
| `advect` | Each half of a fluid step | Transport `flow` into `velocity` |
| `ink` | Each fluid step | Write the ink, with what the jets lay, into `painted` and transport it into `dye` |
| `shutter` | Each moving picture | Number of instants from 1 to 6. The input has the length of the blur in `pixels` and the `suggested` number |
| `display` | Each picture | Backing pixels per CSS pixel |

The fluid passes share a `write(target, expression, inputs)` helper. Give it the `dt` of the input, which is half a step for the flow. Preserve the output textures and never sample from the texture being written. An alternative can replace a pass or reuse the standard implementation with different parameters.

For example, in [main.js](main.js) replace `const run = compute()` with this experiment to choose the number of Jacobi sweeps using an estimated allowance for each half of a step. The numbers are illustrative. The browser does not measure GPU FLOPs.

```js
const run = compute({
  available: stage => stage === 'pressure' ? 8_000_000 : Infinity,
  alternatives: {
    pressure: [20, 12, 8].map(iterations => ({
      flops: ({ velocity }) => 10 * iterations * velocity.size ** 2,
      run: (work, project) => project({ ...work, iterations }),
    })),
  },
})
```

The first estimate that fits wins. The flow of the landing pattern is 226 texels wide, and there the example selects 12 sweeps, where the standard has 9 in each half of a step. A plain `*642` has 160 texels and gets 20. If none fits, the working default still runs. The allowance is a selection hint, so include a low-cost option that always fits if you need a strict fallback. The functions can read a fresh allowance every time. When a pass swaps two textures, return them in the documented order even after an odd number of sweeps.

## What one frame records

[frame.js](viewer/picture.js) turns the camera path and selected field into one record. [render.js](render.js) reads the instants, the clock and the marks from that record and attaches the drawing buffer, the grids of the fluid and the work of the graphics card. [skips.js](meter/skips.js) adds how long the picture before stood, what was lost and why. The status bar, the next choice of instants and the episodes read that same record.

Inspect `mini.frame()` in the console. `step` is how many pixels the picture went, and `exposure` has the length of its blur in `pixels` and its number of `samples`, which equals the number of `views`. `work.ms`, the time on the graphics card, and `taken.ms`, how late in its frame the browser had the picture, come two or three pictures later, so keep the record and look again. `gpu.renderW` and `gpu.renderH` are backing pixels. Jets also supplies `gpu.simRes` and `gpu.dyeRes`, the widths of the whole atlas of the flow and of the ink, and `solved`. `watched` says whether the screen has a word too. `mini.episodes()` shows recent completed episodes.

The collector receives a summary of the moving pictures of an episode, never poses or textures. What a browser cannot measure is left out. A change of the flow’s grid starts a new episode, a change of the ink’s sheet does not. Human visits on the two production hosts report under `orbiflow-mini`. Automated and local checks stay out of the database. Saved reports reopen the starting view without replaying gestures.

## Run and check

Use Node 22 or newer and a browser from 2023 or later, such as Chrome 111, Safari 16.4 or Firefox 115, with WebGL 2 and floating-point color buffers. From this directory run

```sh
npm ci
npm test
npm run build
```

Open `dist/index.html` directly, or serve `dist` with a static file server. For deployment, `node build.mjs --out=public/index.html --build=revision` sets the output path and identifies the revision in visit summaries. The default revision is `standalone`. An import from outside this directory fails the build.

[The independent tests](test/) check source isolation, catalog geometry and round trips, cut edits, presentations and constraints. They also run the clock, the skip meter and the hand against a simulated screen that knows which pictures it missed.
