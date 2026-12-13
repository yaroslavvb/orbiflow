# The older changelog entries of AGENTS.md

*Moved here word for word from [AGENTS.md, "Changelog"](AGENTS.md#changelog) once more than 15 stand
there (his rule, Sat 10 Oct 2026: an agents file says what changed in it and why). Newest first.*

- **2026-12-11 (Fri, week 50)** — Created `orbiflow/AGENTS.md` carrying over website delivery (background GitHub Pages + Spacesheep `@yaroslavvb/orbiflow` mirror gate), perf-branch workflow, Tailscale local preview preference, 60 Hz lock / 60 Hz skip-budget policy, device priority, WebKit `frame-clock.js` / Chromium `DeferRendererTasksAfterInput` / Apple7 Metal MRT / camera-motion invariants, and shared `fn-telemetry` contract from `animated-groups-fable`. *Why:* preference + constraint — Yaroslav's standing delivery/perf/60 Hz preferences and empirically verified Chrome/WebKit/Metal/Android constraints extracted when bootstrapping `yaroslavvb/orbiflow` (re-check: `npm test && npm run test:120hz && node tools/perceptual-audit.mjs --analytic`).
