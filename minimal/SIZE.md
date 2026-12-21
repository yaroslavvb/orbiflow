# Minimal Slow source size

The standalone viewer has **8,141 lines in 58 files**, down from 44,552 lines in the earlier build. That removes 36,411 lines from the dependency graph, about 82%. Every runtime input is under this directory. The browser loads one HTML file.

| Responsibility | Files | Lines |
| --- | ---: | ---: |
| Signature, catalog, cells, surface constructors and geometry | 14 | 2,011 |
| Controls, styles, page, application state and startup | 10 | 1,869 |
| Generators, group relations, Time + Color and its controls | 10 | 1,692 |
| Four patterns, GPU passes, inks, marks and renderer | 10 | 1,118 |
| Camera, shutter, input, navigation and charts | 9 | 1,062 |
| Frame record, timing, compute selection and telemetry | 5 | 389 |
| **Viewer** | **58** | **8,141** |

The build script adds 63 lines and the two standalone test files add 213. The 8,417 total includes the source for building and testing. Package metadata, dependency lock, documentation and generated output are excluded. esbuild is a development tool. No third-party code ships in the page.

Run `npm run build` for the current count. [build.mjs](build.mjs) reads the complete files in the bundle graph before tree shaking and adds the HTML template once. This includes comments, whitespace, GLSL, CSS and the local SVG definitions. The title rounds the combined number once.

## Earlier audit and design budget

The rest of this note records the starting point and intended design before the rewrite.

[Reference build beb434a](https://github.com/yaroslavvb/orbiflow/commit/beb434a19568274de292625e9128435e864bff58) · 20 Dec 2026

Only **2,911 lines** live in Minimal Slow itself. The other 41,641 come from dependencies and borrowed HTML and CSS. The built file runs by itself, but building it today requires the original Orbiflow source tree.

The new goal is an independent implementation. Preserve the controls, visual behavior, URLs and telemetry format. Own all code, styles, symbols, data, tests and build steps. No imports, extracted snippets, generated tables derived from the old app, links to its runtime or copied source. A separate comparison harness can check observations from both viewers while the work proceeds.

## Measured inputs

| Source, grouped by responsibility | Lines counted | Lines in files emitting zero bytes | JS and CSS bytes attributed by esbuild |
| --- | ---: | ---: | ---: |
| Surface construction, features and geometry | 14,634 | 364 | 204,899 |
| Fluid simulation, graphics and ink helpers | 8,347 | 2,203 | 55,227 |
| Projections and navigation | 6,269 | 94 | 65,459 |
| Timing, telemetry and diagnostics | 5,065 | 1,218 | 41,278 |
| Controls, marks and saved settings, including the 135 borrowed lines | 4,333 | 0 | 52,251 |
| Minimal Slow's own modules, styles and page | 2,911 | 0 | 80,562 |
| Color and time math | 2,827 | 150 | 34,772 |
| Teaching example's GPU and projection helpers | 166 | 0 | 5,189 |
| **Total** | **44,552** | **4,029** | **539,637** |

The [build](build.mjs) uses whole files, including comments, whitespace and unused declarations. Reran esbuild 0.28.2 with its release settings, checked the JS and CSS against the shipped HTML after title substitution and grouped each input once. The 138 files comprise 30 in Minimal including its template, 92 in the main source tree, 14 in collector and reporting tools and two from the teaching example. Add the two excerpts from the original controls. The title omits build scripts, the virtual catalog, tests and generated outputs. The full HTML is 557,957 bytes. The byte column covers only the portions of JS and CSS attributed to real input files.

**Why it grew.** Rebuilding the input lists at 64fcdad5, bf8b93e9 and beb434a gives 36,382 → 41,915 → 44,552. Restoring the original interface, colors and views added 5,533 lines. The next change added 2,637, largely the 2,181-line gesture controller and its helpers.

**Why counting differently won't solve it.** For example, the camera reaches fluid-domain, then fluid-domain-splats, fluid-quality and plan-fluid. The last two add 2,074 lines to the count and zero bytes to the download. All 32 zero-output files combined account for just 9% of the total. A disposable trial pruning likely unused top-level declarations reached 23,950 lines but also changed the emitted program. That estimate proves neither equivalent behavior nor independence. No trial replaced the deployed viewer.

## A budget for the rewrite

Aim for **15,000 lines** across the entire new implementation, including styles, shaders and locally owned data. This is a design target of about 66% less code. Adjust the budget before sacrificing a required behavior. The groups below redistribute the current viewer's own code among the features they implement.

| Area | Target | Design |
| --- | ---: | --- |
| Surfaces | 5,000 | Compile a symbol, decomposition and optional cut parameters into one description of the metric, side pairings, generator words, relations and features. Compute centers, names and nozzle positions from that description. Avoid building a second tiling just to name a generator. |
| Painting | 2,500 | Four field implementations use one fold, projection and shutter pipeline. Retain sharp ribbon ink, exact dye addresses, the color and clock action across seams, marks and independent compute choices. |
| Charts and input | 2,000 | Each chart supplies forward and inverse maps, a valid region and parameter rules. Deliver one combined gesture per frame. Route pointer, wheel and native gestures independently. |
| Color and time | 1,800 | One action per generator describes the entire ink permutation, signed phase and time direction. Solve free choices against the relations. Keep pinned constraints, alternative generator sets, transparent failures and round trips. |
| Controls, URLs and catalog | 2,500 | Reimplement familiar buttons, cards, themes, icons and palette rules from their behavior. Encode the same camera, symmetry, mark and trajectory state. Maintain the catalog within the new project. |
| Timing and telemetry | 1,200 | One frame supplies the shutter, display and skip count. Keep device and load context, episode batching, retry and the wire format. The viewer must also run offline with no collector. |
| **Total** | **15,000** | **Validate the difficult cases before treating this as attainable.** |

## What was actually tried

Three independent prototypes, 204 lines in total, use no app imports. They were tested separately from the production build.

- **122 lines of pointer handling** passed the existing Chromium pen, touch, handoff, pinch, turn, catch and stationary release checks in all 12 projections via a temporary adapter. The prototype also produced equal coasting distances at 60 and 120 Hz. That trial did not implement the old wheel, keyboard, native Safari gestures or view-card actions. It cannot establish identical feel on a real Pencil.
- **52 lines of permutation and clock algebra** agreed with the old evaluator for 9,600 deterministic random words and 806 wall words from 125 catalog entries. The remaining symbol, `1`, has no walls. This checks evaluation, inverses and relation failures. Relation generation, solving for unknowns and selecting bases are still needed.
- **30 lines of mirror-triangle geometry** passed reflection, metric and corner checks on 22 catalog symbols across all three curvatures. Ideal vertices have a parabolic product. General polygons, handles, custom cuts and saved camera conventions require more work.

First render delayed two-color ∗642 end to end, then check ∗532, ∗632, ∗iii, o, ∗∗, 3333, oo and ∗2223. Test the hard cases early, especially cuts and changes of basis. Before switching viewers, require a build in an empty checkout with no access to the original, the 126 supported catalog choices, custom parameters, all four prints and twelve projections, saved links, paused navigation, mirror continuity, failed edits, gesture playback and local telemetry replay. Verify native touch and Safari on hardware. Keep the current app available until those checks pass.
