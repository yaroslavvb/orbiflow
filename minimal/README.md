# Orbiflow Minimal Slow

[Open the viewer](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/) · [Spacesheep](https://spacesheep.dev/@yaroslavvb/orbiflow-minimal-slow) · [The original ∗642 example](../docs/orbiflow-minimal-slow/README.md) · [Refactoring blueprint](https://spacesheep.dev/@yaroslavvb/fable-december-refactoring-blueprint)

Start with [∗642 Jets](https://yaroslavvb.github.io/orbiflow/orbiflow-minimal-slow/#k=*642&tc=c2.0.0.1_t2.0.0.1&print=jets). Open **Layers** to try Clocks, Pebbles or Quotient. Type an orbifold symbol and press Enter, or open the book. Try `oo`, `∗∞∞∞`, `o` and `*532`. The View menu follows the geometry.

Drag or scroll to move. Pinch or use the wheel to zoom. Twist or use Shift + wheel to turn. Choose a trajectory to center it, then press Play to move along it. **R** recenters. **Space** freezes the pattern clock. Camera gestures and Play remain available. **G** shows generators. **View → Shutter** controls camera blur from 0 to 100 ms.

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
| Symbols, domains, named generators | [surface.js](surface.js), adapter to the full viewer's parser, model and group |
| Hyperbolic, Euclidean or spherical math | [geometry.js](geometry.js), shared metric, GPU fold and camera rebasing |
| Where to look | [paths.js](paths.js), [camera.js](camera.js), [charts.js](charts.js) |
| What to paint | [prints/](prints/), [marks.js](marks.js), [render.js](render.js) |
| Color and time constraints | [symmetry.js](symmetry.js), [solver controls](ui/solver.js) |
| How much motion to integrate | [shutter.js](shutter.js) |
| How much work each step does | [compute.js](compute.js), [frame.js](frame.js) |
| Controls and instruments | [shell.js](shell.js), [telemetry.js](telemetry.js) |

The scope is spherical surfaces, Euclidean wallpaper groups and hyperbolic surfaces. Rosettes and the seven frieze groups open in [full Orbiflow](https://yaroslavvb.github.io/orbiflow/). Hyperbolic cusps such as `*iii` stay available here.

[catalog.js](catalog.js) picks the supported names at build time. [surface.js](surface.js) uses the original parameter codec, group construction and feature positions. [geometry.js](geometry.js) is the single geometry interface for the viewer. It gives the camera, paths, patterns and generator labels the same metric and wall table. JavaScript and GLSL use the same crossing order, limit and signed color and time shifts. Their tolerances differ because shader floats have less precision. The teaching example contributes only gesture handling, WebGL utilities and the fluid equations.

### Parameters for a future cut editor

The surface is a serializable specification. A symbol alone picks the full viewer's default decomposition. The optional strings use [the existing model codec](../src/model.js).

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

To add a cut editor, submit these same patches from a sheet in [shell.js](shell.js). Keep draft values local until Apply. The surface adapter is the only place that needs to translate a new parameter into the full model. The current interface has no cut drawing or unfolding.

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

**Time + Color** accepts up to eight cyclic colors and twelve time steps. Integers pin values and Auto lets the shared relation solver fill a column. Reverse changes how time offsets compose. An impossible assignment leaves the previous solution in place and displays the error. General color permutations and the special intrinsic coloring `*238c` remain in the full viewer.

Jets simulates a finite tile atlas, one tile per required time phase and direction. The boundary lookup transports velocity and dye to the adjoining copy. Each step injects the original ribbon ink, updates vorticity, projects velocity and advects dye. The camera samples that field at every zoom. Time shifts and reversals drive the nozzles. A dissipative fluid does not retrace its previous states exactly. Very high magnification can still show the grid's limits. Links save the view, not fluid history. Minimal uses its own `camera` record, and accepts `z` and `pan` but does not import the original viewer's `v` pose.

Quotient tests symmetries of the cell and its side pairings. Scalene mirror triangles are already chambers. Where this smaller construction finds no exact subdivision, the menu says **Quotient · fan**. The full viewer has additional constructions for famous shapes.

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

The first estimate that fits wins. With a 160-pixel grid the example selects 14 sweeps. If none fits, the working default still runs. The allowance is a selection hint, so include a low-cost option that always fits if you need a strict fallback. The functions can read a fresh allowance every step. The [compute test](../test/minimal-compute.test.js) changes it between steps and checks texture reuse, including odd sweep counts.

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

Build the single-file viewer from the repository root. Serve `docs` and open [the local page](http://localhost:8000/orbiflow-minimal-slow/) in a browser with WebGL 2 and floating-point color buffers.

```sh
node minimal/build.mjs
python3 -m http.server 8000 --directory docs
```

```sh
node --test test/minimal-*.test.js test/orbiflow-minimal-slow.test.js
node test/minimal-view.browser.mjs --probe
```

`minimal.frame()` shows the latest frame, including per-layer exposure, step, timing and skip count. `minimal.episodes()` shows recent completed episodes. The short meter estimates timing from browser callbacks. One shared skip account feeds the bar and collector. Human visits on the two production hosts report under `orbiflow-minimal-slow`. Automated and local checks stay out of the database. Saved reports reopen the starting view without replaying gestures.

The initial view list follows 3,110 pattern-related telemetry episodes from the 24 hours ending around 14:12 Pacific on December 20, 2026, after excluding surface, unfolding and drawing modes. The disc, plane, conformal band, log-radial disc, globe, Klein disc and Peirce projection accounted for 2,988 episodes (96.1%). Upper half-plane, equal area, equidistant, soft disc and stereographic round out the list. These counts measure episodes, not unique people.
