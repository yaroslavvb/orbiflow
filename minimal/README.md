# Orbiflow Minimal Slow

[Open the viewer](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/) · [Spacesheep](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal-slow) · [Source size](SIZE.md) · [Refactoring blueprint](https://spacesheep.dev/@yaroslavvb/fable-december-refactoring-blueprint)

This directory is a complete 2D viewer. You can move it to an empty folder, run `npm ci && npm test && npm run build` there and open `dist/index.html` offline. The only build dependency is esbuild. The application runs on browser APIs and WebGL 2.

Start with [∗642 Jets](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=*642&tc=c2.0.0.1_t2.0.0.1&print=jets). Open **Layers** to try Clocks, Pebbles or Quotient. Type an orbifold symbol and press Enter, or open the book. Try `oo`, `∗∞∞∞`, `o` and `*532`. The View menu follows the geometry.

Drag with a Pencil, finger or mouse. Lift while moving to glide, then touch again to catch the picture. You can put a finger down before lifting the Pencil and continue from there. A two-finger slide pans, a pinch zooms and a twist turns. Scroll with a trackpad to pan or use a mouse wheel to zoom. Shift + wheel turns. **Space** pauses the pattern while you move the camera. **G** shows generators.

| Control | Press | Hold, right-click or press ↓ on the key |
| --- | --- | --- |
| Play | Start or stop moving | Choose a pace, aim with the dial or follow a named generator. Select it again to release it. |
| Centre | Return to the chosen place, also **R** | Choose a corner, cone or other named place. Select it again to clear it. |
| View | Choose a projection | Adjust Zoom, Reach or Pull where applicable, Turn, Centre and the 0–100 ms Shutter. |

Try [3333 in log-radial view](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=3333&chart=log&print=jets). Its initial Reach is 2.75. The [radial projections](charts.js) choose a starting distance from the area of each surface. Moving the slider sets a personal value for that projection. Return to the marked default to let the surface choose again. Links use `reach` or `pull`.

**Time + Color** appears for Jets and Clocks. Select a tab, then a number and a colored generator chip. The picture and link update immediately. Related offsets can move together to satisfy the group relations. Clear resets the active tab. Try [a saved four-color ∗2223](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_p4.1032.0213.2310_t2.1.1.0) and switch between generator sets to describe the same picture in different ways.

The title shows the source size rounded to the nearest thousand. [The build](build.mjs) counts each source file in the viewer’s dependency graph once, including comments, blank lines and exports that the bundler later drops. The count includes the page template, shaders and styles. Imports outside this directory fail the build. It excludes tests, build scripts and generated bundles. The build log gives the exact count.

## The path from a symbol to a pixel

```mermaid
flowchart LR
  link[Link or controls] --> view[Candidate view]
  view --> surface[Signature + parameters]
  surface --> tile[Cell, walls, features]
  tile --> solver[Generator relations]
  tile --> field[Pattern]
  solver --> field
  tile --> paths[Trajectories]
  paths --> camera
  hand[Gestures] --> camera[Camera path]
  camera --> shutter[One set of sampled poses]
  shutter --> frame[One frame record]
  frame --> draw[Chart → fold → paint → marks]
  field --> draw
  draw --> meter[Timing and episodes]
```

Start in [main.js](main.js). A command constructs a candidate in [view.js](view.js). Only after the surface, constraints and shader validate does the shell adopt it. The chosen pattern, projection and trajectory are resolved together. Each tick samples the camera, prepares a frame, advances the field as needed and draws. A pause freezes the pattern clock while the camera keeps working.

| To change | Start here |
| --- | --- |
| Symbols, domains, named generators | [signature.js](signature.js), [surface.js](surface.js), [presentation.js](solver/presentation.js) |
| Hyperbolic, Euclidean or spherical math | [math.js](math.js) for metrics, [geometry.js](geometry.js) for GPU folding and camera rebasing |
| How the hand moves the picture | [input.js](input.js) connects the [contact tracker](navigation/contacts.js) to the camera. Pan, turn and zoom share one shutter path. |
| Where to look | [paths.js](paths.js), [camera.js](camera.js), [charts.js](charts.js) |
| Popovers and their bindings | [navigation.js](ui/navigation.js), [chart-settings.js](ui/chart-settings.js), [styles](ui/navigation.css) |
| What to paint | [prints/](prints/), [marks.js](marks.js), [render.js](render.js) |
| Color and time constraints | [symmetry.js](symmetry.js), [solver controls](ui/solver.js) |
| How much motion to integrate | [shutter.js](shutter.js) |
| How much work each step does | [compute.js](compute.js), [frame.js](frame.js) |
| Controls and instruments | [shell.js](shell.js), [telemetry.js](telemetry.js) |

The scope is spherical surfaces, Euclidean wallpaper groups and hyperbolic surfaces. The catalog omits rosettes and the seven frieze groups. Hyperbolic cusps such as `*iii` stay available here.

[catalog.js](catalog.js) lists 126 symbols. The search field accepts other signatures through the same pipeline.

```mermaid
flowchart TD
  symbol[Conway signature] --> cost{Curvature from defect}
  cost -->|Positive| sphere[Spherical triangles and solid symmetries]
  cost -->|Zero| flat[Lattice and plane isometries]
  cost -->|Negative| cut[Hyperbolic pieces and cuts]
  sphere --> cell[Cell and paired walls]
  flat --> cell
  cut --> cell
  cell --> loops[Walk vertex cycles to obtain relations]
  loops --> solver[Apply signed clock shifts and ink permutations]
  solver --> output[Wall table for the camera and shaders]
```

The constructors in [sphere.js](sphere.js), [wallpaper.js](wallpaper.js) and [hyperbolic.js](hyperbolic.js) return the same shape of result. Each wall separates the observer from a neighboring image. Its inward isometry folds a point back into the cell. [geometry.js](geometry.js) gives the camera and shaders the same crossing order, limit and signed color and time shifts. Their tolerances differ because shader floats have less precision.

### Parameters for a future cut editor

The surface is a serializable specification. A symbol alone selects a default decomposition. [plan.js](hyper/plan.js) reads the hyperbolic parameters. [wallpaper.js](wallpaper.js) reads flat metrics.

| Key | Meaning | Example |
| --- | --- | --- |
| `sig` (URL `k`) | Conway orbifold signature | `3333` |
| `p` | Pairing and decomposition | `01a.a23` or `02a.a13` |
| `c` | Hyperbolic cut records, including length and twist | `2.8_0.1_0` |
| `e` | Flat metric, specific to the surface | `2` on `**`, `1.7_0.18` on `o` |

[Open a parameterized 3333](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=3333&p=01a.a23&c=2.63392_0_0&print=jets) or [a flat strip](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=**&e=2&print=jets&tc=t6.0.0.1). From the viewer console, try

```js
minimal.change({ sig: '3333', p: '02a.a13', c: '2.8_0_0' })
minimal.change({ c: '2.8_0.1_0' })
minimal.link()
```

A parameter-only patch keeps the other parameters, trajectory and generator assignment, then validates them on the new geometry. A changed generating set can require a new `tc` in the same patch. An invalid edit throws before replacing the previous view. The codec checks the requested values at the model's five-decimal precision. Treat pairing identifiers as text. In `2222`, `12.30` carries four corner labels.

To add a cut editor, submit these same patches from a sheet in [shell.js](shell.js). Keep draft values local until Apply. Keep geometry validation in the constructor for that kind of surface. The current interface has no cut drawing or unfolding.

### What one sample means

```mermaid
flowchart LR
  xy[Screen pixel] --> z[View radii]
  z --> q[Chart point]
  q --> p[Camera isometry]
  p --> fold[Cross walls to the cell]
  fold --> sample[Cell point + scale + copy action]
  sample --> paint[Pattern color]
  paint --> hue[Color shift]
  hue --> mark[Marks and chart rim]
  mark --> light[Mean squared light over poses]
```

A tile crossing changes orientation, color and the clock. The CPU reduces the camera to a nearby tile. The shader reduces each pixel by the same wall actions. A local pixel footprint is measured before the fold, so seams between adjacent texture addresses do not inflate the blur radius.

**Color and time.** Each generator acts on up to eight inks and on a clock with up to twelve divisions. **Any permutation** lets a mirror exchange two colors while keeping a third fixed. A reversal also changes how delays compose. The [editor](ui/solver.js) builds [equations](solver/offsets.js) from vertex cycles and solves modulo each prime power in the clock. A [permutation search](solver/permutations.js) checks noncommuting actions with a bounded search. An impossible choice leaves the last valid view and link intact and explains the problem in the card. A search that reaches its limit reports that no solution was found. It does not prove impossibility.

**Inks.** [The palette](palette.js) defines the two-tone inks, the order for each palette size and the Clocks blend. The ink assignment keeps a feature’s own ink for timing-only symmetries. Each nozzle starts with its feature’s ink. Near a mirror it prefers a color the mirror keeps, when one exists. In the default ∗642, two inks are present in each cell. A crossing of the third mirror swaps both inks and shifts the clock by half a period. Pebbles uses the original feature colors and Quotient uses the original pairs of light and dark tones across cuts.

**Jets.** Time phases and reversals occupy separate tiles in the simulation texture. Dye colors share the same velocity field. The boundary lookup stores full-precision coordinates and carries velocity and dye between neighboring copies. The solver reads the finest dye grid even when adjacent pixels lie far apart in texture memory. Only the final picture uses coarser levels for small details and glow. Each step injects ribbon ink, updates vorticity, projects velocity and advects dye. The camera samples that field at every zoom. Time reversals drive the nozzles backwards. Dissipating dye cannot retrace its entire history. Minimal keeps its own nozzle placement and finite grid, so plume shapes and fine detail can differ from the full viewer.

**Links.** Minimal reads the `v` orientation, `z` and `pan` and saves its complete pose in `camera`. A link records the view and settings. Fluid history, the full app’s deep zoom and extra Peirce offsets are outside this format.

Quotient tests symmetries of the cell and its side pairings. Scalene mirror triangles are already chambers. Where this smaller construction finds no exact subdivision, the menu says **Quotient · fan**.

## Three small experiments

**Add a pattern.** Create a module in [prints/](prints/), import it in [patterns.js](patterns.js) and add it to the `prints` array. The layer list and URL codec read that array.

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

`s.xy` is tangent position in cell inradii, `s.uv` is texture position, `s.phase` is the local six-second clock modulo one, and `s.pixel` is the footprint in inradii. See [render.js](render.js) for the full structure. Provide `setup(scene)` for constant uniforms. A stateful print can implement `create(gpu, scene, run, tc)` returning `advance(frame)` for per-frame textures. GPU resources belong to the renderer. Static prints can omit `animated` and both hooks.

**Add a projection.** A chart maps coordinates in view radii, positive y upward, into model space. Add an entry in [charts.js](charts.js) and a glyph in [icons.js](icons.js). This flat chart doubles the apparent size.

```js
{
  id: 'near', name: 'Closer plane', kind: 'E', ...infinite,
  toModel: ([x,y]) => [x/2,y/2,1],
  fromModel: ([x,y]) => [2*x,2*y],
  glsl: 'return vec3(.5*z,1.);',
}
```

Use `H`, `E` or `S`. For a bounded chart supply matching `edge(z)` and `edgeGLSL` expressions, positive inside. The CPU uses the forward map to anchor gestures, the GPU uses its GLSL equivalent for every pixel. Check the inverse with the round-trip test. A projection can supply a GLSL `prelude` for shared helpers.

**Change the shutter.** [shutter.js](shutter.js) accepts a function from sample index and count to a fraction of elapsed exposure. For more weight near the present try `shutter((i,n) => Math.sqrt((i+.5)/n))` in [camera.js](camera.js). It samples movement before tile rebasing. Marks and patterns share every pose. A stationary camera costs one sample. After 90 moving exposures the shutter can halve the number of samples if more than five pictures were lost, or double it when none were lost. The requested duration stays fixed.

## Choosing an implementation for each step

[compute.js](compute.js) calls `run(stage, input, standard)`. Each step has one built-in implementation. The app uses `compute()` with no overrides. Changing the shutter sample count leaves the display resolution and physics alone.

| Stage | When it runs | What an implementation returns or writes |
| --- | --- | --- |
| `grid` | When Jets allocates the atlas | Square texture widths `simRes` and `dyeRes`, both multiples of the atlas side |
| `force` | Each fluid step | Write velocity impulses into `forced` and dye into `painted` |
| `stir` | Each fluid step | Write the stirred field into `velocity` |
| `pressure` | Each fluid step | Return the pressure and corrected velocity textures in that order |
| `advect` | Each fluid step | Transport `flow` and `painted` into `velocity` and `dye` |
| `shutter` | Each picture | Sample count from 1 to 24, reduced to one at rest |
| `display` | Each picture | Backing pixels per CSS pixel |

The fluid passes share a `write(target, expression, inputs)` helper. Preserve the output textures and never sample from the texture being written. An alternative can replace a pass or reuse the standard implementation with different parameters.

For example, in [main.js](main.js) replace `const run = compute()` with this experiment to choose the number of Jacobi sweeps using an estimated allowance per step. The numbers are illustrative. The browser does not measure GPU FLOPs.

```js
const run = compute({
  available: stage => stage === 'pressure' ? 4_000_000 : Infinity,
  alternatives: {
    pressure: [20, 14, 8].map(iterations => ({
      flops: ({ velocity }) => 10 * iterations * velocity.size ** 2,
      run: (work, project) => project({ ...work, iterations }),
    })),
  },
})
```

The first estimate that fits wins. With a 160-pixel grid the example selects 14 sweeps. If none fits, the working default still runs. The allowance is a selection hint, so include a low-cost option that always fits if you need a strict fallback. The functions can read a fresh allowance every step. When a pass swaps two textures, return them in the documented order even after an odd number of sweeps.

## What one frame records

[frame.js](frame.js) turns the camera path and selected field into one record. [render.js](render.js) reads the poses, sample count, clock and marks from that record and attaches the actual drawing buffer and fluid texture dimensions. [telemetry.js](telemetry.js) adds timing and lost pictures. The status bar and the next shutter decision read that same record.

```mermaid
flowchart LR
  camera[Sampled poses] --> frame[Frame]
  frame --> draw[Draw and attach dimensions]
  draw --> count[Add timing and skips once]
  count --> meter[Status bar]
  count --> next[Next moving shutter]
  count --> log[Episode summary]
```

Inspect `minimal.frame()` in the console. `exposure.samples` equals the number of poses. `gpu.renderW` and `gpu.renderH` are backing pixels. Jets also supplies `gpu.simRes` and `gpu.dyeRes` for the entire atlas. The collector receives an episode summary with the last buffer size and maximum sample count. A grid change starts a new episode. No pose arrays or textures are sent.

## Run and check

Use Node 22 or newer and a browser with WebGL 2 and floating-point color buffers. From this directory run

```sh
npm ci
npm test
npm run build
```

Open `dist/index.html` directly, or serve `dist` with a static file server. For deployment, `node build.mjs --out=public/index.html --build=revision` sets the output path and identifies the revision in visit summaries. The default revision is `standalone`.

[The independent tests](test/) check source isolation, catalog geometry and round trips, cut edits, timing, presentations and constraints. The catalog preserves the generator order for 124 surfaces from the previous release. On `oooo` and `ooooooo` the earlier lists assigned several labels to the same wall. A link with a mismatched list now shows a warning and keeps the supplied address until you choose new settings. Open **Time + Color** to select a replacement assignment.

`minimal.frame()` shows the latest frame, including per-layer exposure, step, timing and skip count. `minimal.episodes()` shows recent completed episodes. The short meter estimates timing from browser callbacks. One shared skip account feeds the bar and collector. Human visits on the two production hosts report under `orbiflow-minimal-slow`. Automated and local checks stay out of the database. Saved reports reopen the starting view without replaying gestures.

The initial view list follows 3,110 pattern-related telemetry episodes from the 24 hours ending around 14:12 Pacific on December 20, 2026, after excluding surface, unfolding and drawing modes. The disc, plane, conformal band, log-radial disc, globe, Klein disc and Peirce projection accounted for 2,988 episodes (96.1%). Upper half-plane, equal area, equidistant, soft disc and stereographic round out the list. These counts measure episodes, not unique people.
