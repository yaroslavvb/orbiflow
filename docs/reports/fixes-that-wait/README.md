# Fixes that wait for the refactor

Sun 13 Dec 2026. Six readers went through the frame path at `df5c945` to `e5c5ecf` and the morning's telemetry and
ranked the performance and meter fixes they found: 78 in all. None is built. His word that afternoon, to the session
that had begun on some of them:

> The focus here is to refactor things for performance without changing functionality. Anything that can be done
> after refactoring should be put away, should be paused. For now, just focus on the major refactoring steps here.

So they are put away here, for whoever takes them up once the refactor has landed. The refactor moves the decisions
these fixes change into `src/plan-*.js` and `src/device-profile.js`; read each "Where" again at that time, since the
line numbers are of the day they were read.

| File | Area | Fixes | Its first |
|---|---|---|---|
| [scrolls-clocks-script.md](scrolls-clocks-script.md) | the script of a frame of the Scrolls and the Clocks | SC1 to SC15 | with marks shown, the whole scene is walked for the marks at every moving frame |
| [quality-controllers.md](quality-controllers.md) | what lowers a frame's cost, and what brings it back | qc-1 to qc-11 | the recovery at rest is asked for once, 3.3 s too early, so no device gets its level back |
| [meters-readbacks.md](meters-readbacks.md) | what the meters cost and what they miss | mr-01 to mr-12 | in WebKit a picture whose frame began late is never counted |
| [fluid-tablet-phone.md](fluid-tablet-phone.md) | the fluid on the tablet and the phone | FTP-01 to FTP-13 | one step plan for both solvers: the globe's flow ignores the tablet's and the phone's limits |
| [compile-warm-boot.md](compile-warm-boot.md) | programs compiled in a gesture, the first frames, the load | cw-01 to cw-15 | one warm(view), run by frames from the plan, in place of five warm-ups run by timers |
| [cusp-band.md](cusp-band.md) | the cusp's neck: the band where its grid follows the surface's | cb-1 to cb-4 | decided: bake the coupling tables over the whole band their passes read |
| [gpu-targets-pools.md](gpu-targets-pools.md) | targets made and freed in motion, and the hand-made pools | T1 to T12 | the meter's "fboAlloc" is three things under one name, and sees no texture |
| [integrator-probes.md](integrator-probes.md) | what the session's own probes on the M5 showed, with what it withdrew | | on a phone or tablet the pop meter counts fast steady motion as pops |
| [found-while-simplifying.md](found-while-simplifying.md) | faults met while the page's code was simplified, Mon 21 Dec | fs-1 to fs-37 | opening some triangle groups (`777`, `999`) freezes the tab |

Each `.json` holds its report's list as data. (The last two have none.)

**How they were made, and what they are not.** Each reader says at its head what it ran and what it did not. Most
counts are from the code run in Node on a stand-in for WebGL2, some from headless Chromium and Playwright's WebKit on
the M5, and the telemetry is the morning's episodes of builds `98330b1` and `0bb4a9c`. Nothing ran on his iPads or
phones: no figure here is a time on a device of his, and every "gain" is a count or a model until a device says so.
The counting scripts were the session's own and are not kept.

**Requests of his that these answer, and that were let go with them:** `n-1213-085353` (the Scrolls of 3333 jerk on
the iPad), `n-1213-085638` (the half-plane falls to 45; its pops are the meter's count of motion: `integrator-probes.md`),
`n-1213-091017` (the skip count stands still under Play on the iPad: mr-01, mr-02, mr-03, mr-08), and the audit's
fix 3 (qc-1).

## Decided by him since

His answers of Mon 14 Dec 2026 to the three questions of the audit ([`../faster-and-leaner/`](../faster-and-leaner/)),
typed as *"1. sure 2. make an intelligent choice 3. yes, modify the doctrine to allow this and can do this in the
future"*. They decide three fixes here; none is built, and each waits, like the rest, for the refactor's last landing.

- **cw-11, the boot on the iPad:** at the page's own rate the boot flip stops; `?rate=native` still flips. The change,
  its checks and what to read on his iPad are under cw-11 in [compile-warm-boot.md](compile-warm-boot.md).
- **cb-1, the cusp's neck:** his choice was left to the agent, and the choice is to bake the coupling tables over the
  whole band their passes read ([cusp-band.md](cusp-band.md), with three older faults found beside it, cb-2 to cb-4).
- **cw-16, the script as a file of its own:** allowed; `AGENTS.md`, "Website delivery", says what the change must
  keep, and cw-16 in [compile-warm-boot.md](compile-warm-boot.md) is the plan.
