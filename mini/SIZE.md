# The size of Orbiflow Mini

The standalone viewer has **8,177 lines in 66 files**. Every runtime input is under this directory, and the browser loads one HTML file of about 160,000 characters.

| Responsibility | Files | Lines |
| --- | ---: | ---: |
| Signature, catalog, geometry and surfaces | 16 | 1,851 |
| Names, relations and Time + Color | 9 | 1,037 |
| Camera, paths, projections, shutter and input | 10 | 1,030 |
| Four patterns, inks, marks and renderer | 14 | 1,479 |
| Controls, styles, page, state and startup | 10 | 2,258 |
| Frame record, timing, skips, compute selection and telemetry | 7 | 522 |
| **Viewer** | **66** | **8,177** |

The build script adds 52 lines and the three standalone test files add 661. Package metadata, dependency lock, documentation and generated output are excluded. esbuild is a development tool. No third-party code ships in the page.

Run `npm run build` for the current count. [build.mjs](build.mjs) reads the complete files in the bundle graph before tree shaking and adds the HTML template once. This includes comments, blank lines, GLSL, CSS and the local SVG definitions. The title of the page rounds the number to the nearest thousand. The code keeps the style of Prettier at a width of 110 characters, so a line means the same in every row below.

## How it got here

| Date | Lines | Syntax tokens | What changed |
| --- | ---: | ---: | --- |
| 20 Dec 2026 | 44,552 | | [A viewer](https://github.com/yaroslavvb/orbiflow/commit/beb434a19568274de292625e9128435e864bff58) with 2,911 lines of its own and 41,641 from the full app |
| 20 Dec 2026 | 8,141 | 75,411 | Independent. All code, styles, symbols and tests are its own |
| 21 Dec 2026 | 6,976 | 65,674 | The same viewer with fewer ideas. One construction for the three geometries, one group for every orbit, relation and name, and a declarative interface |
| 21 Dec 2026 | 7,219 | 68,653 | Jets that look like those of the full app. Every feature blows its own, with the rhythm, the inks and the sharpness of the original, and the fluid runs on every surface of the catalog |
| 22 Dec 2026 | 7,634 | 72,667 | Sharp while it moves, with even steps, and a meter that counts each late picture whoever held it up. An exposure of one step in two passes, a clock of refreshes, a hand read between its reports and an account with three witnesses |
| 22 Dec 2026 | 7,758 | 73,922 | The picture folds from its camera, which takes the grain out of cells that reach far, and a link opens the same view in the full app |
| 22 Dec 2026 | 7,888 | 75,000 | Time that runs backwards. A film of the fluid, two exposures at a wall that turns time and a solve with a bar, with the switch of the original and no row of ready-made reversals |
| 22 Dec 2026 | 7,979 | 75,750 | The meter hears from the screen, where a program on the same Mac tells what the screen left out |
| 22 Dec 2026 | 7,964 | 75,679 | Its new name, and the film told in fewer words |
| 22 Dec 2026 | 8,086 | 76,611 | The book of famous surfaces and the generators of the full app |
| 22 Dec 2026 | 8,136 | 77,190 | What eight readers found in the time that runs backwards. Nozzles that stand still in the film, jets that meet their image at a mirror that turns time, and an atlas with no empty rows |
| 22 Dec 2026 | 8,186 | 77,411 | A name starts its surface as it is typed, and a click on the top line counts from zero |
| 22 Dec 2026 | 8,177 | 77,313 | The film without a pass for its nozzles |

The limit is 10,000 lines since 22 December 2026, when Minimal Slow became Orbiflow Mini, a playground for simple code that takes a feature from the full Orbiflow now and then. `npm test` fails above it. The [audit and design budget](https://github.com/yaroslavvb/orbiflow/blob/8c6b1a60/minimal/SIZE.md#earlier-audit-and-design-budget) of the rewrite, which aimed at 15,000, are in the history of this file.
