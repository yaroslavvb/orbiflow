# Minimal Slow source size

The standalone viewer has **6,976 lines in 59 files**. Every runtime input is under this directory, and the browser loads one HTML file of about 133,000 characters.

| Responsibility | Files | Lines |
| --- | ---: | ---: |
| Signature, catalog, geometry and surfaces | 16 | 1,751 |
| Names, relations and Time + Color | 9 | 1,065 |
| Camera, paths, projections, shutter and input | 9 | 908 |
| Four patterns, inks, marks and renderer | 10 | 990 |
| Controls, styles, page, state and startup | 10 | 1,967 |
| Frame record, timing, compute selection and telemetry | 5 | 295 |
| **Viewer** | **59** | **6,976** |

The build script adds 52 lines and the two standalone test files add 213. Package metadata, dependency lock, documentation and generated output are excluded. esbuild is a development tool. No third-party code ships in the page.

Run `npm run build` for the current count. [build.mjs](build.mjs) reads the complete files in the bundle graph before tree shaking and adds the HTML template once. This includes comments, blank lines, GLSL, CSS and the local SVG definitions. The title of the page rounds the number to the nearest thousand. The code keeps the style of Prettier at a width of 110 characters, so a line means the same in every row below.

## How it got here

| Date | Lines | Syntax tokens | What changed |
| --- | ---: | ---: | --- |
| 20 Dec 2026 | 44,552 | | [A viewer](https://github.com/yaroslavvb/orbiflow/commit/beb434a19568274de292625e9128435e864bff58) with 2,911 lines of its own and 41,641 from the full app |
| 20 Dec 2026 | 8,141 | 75,411 | Independent. All code, styles, symbols and tests are its own |
| 21 Dec 2026 | 6,976 | 65,674 | The same viewer with fewer ideas. One construction for the three geometries, one group for every orbit, relation and name, and a declarative interface |

The [audit and design budget](https://github.com/yaroslavvb/orbiflow/blob/8c6b1a60/minimal/SIZE.md#earlier-audit-and-design-budget) of the rewrite are in the history of this file. They aimed at 15,000 lines.
