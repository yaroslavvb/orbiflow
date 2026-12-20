# Which loops can you choose?

Orbiflow at `efed9a33` · 19 December 2026 · Hub discussion #445

**Give Jets a rhythm selector. Give Draw a route selector.** They answer different questions. A symmetry tells each copy when to follow the original. It leaves the original's choreography open. In two Jets experiments a large change in starting velocity faded. Changing the relative timing of the sources lasted. In Draw there are explicitly several ways to close a path, and Solve currently shows just one.

## Timing the jets

On the [default ∗642](https://yaroslavvb.github.io/orbiflow/#k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1), the six nozzles come from three corners. Each has a partner that fires **three seconds later** in the other colour. Fix the sixfold corner as the reference. You can put the other two flashes anywhere in the six-second cycle, independently, while preserving the partners' delays.

| Preset | Sixfold corner | Fourfold corner | Twofold corner | Effect |
|---|---:|---:|---:|---|
| Original | 0 s | 2.29 s | 4.58 s | Current spacing |
| Together | 0 s | 0 s | 0 s | Three sources together, then their three partners |
| Relay | 0 s | 2 s | 4 s | A source or partner starts every second |

The values are **flash starts**, rounded for display. The [source clock](../../src/jets.js#L1476) shifts each flash by the source index times the golden fraction. The prototype shifts the entire corresponding source clock, including thrust, sway, colour bands and its associated wells. Together aligns the flashes. It preserves the individual directions and shapes of the jets.

For `N` independent source families there are up to `N − 1` relative clock shifts. Every copy of a family gets the same edit. A shift applied to **everything**, including any recorded strokes and the history, just picks a different start on an established cycle. A change relative to a recorded stroke is meaningful.

- **First controls.** Three presets, an optional fine adjustment per family after the first, and a separate well delay from −3 to +3 seconds. Wells add dye. Their timing changes the picture without directly pushing the flow. Keep the original as the default. Save offsets by feature identity in the address if shipped.
- **Next.** Try the phase of the swing relative to the thrust, or pulse width at fixed total push. These alter the forcing. An actual period control should retime the other clocks, recorded strokes and feedback history together. “Period ÷” currently sets the fractions allowed, with [six simulation seconds per period](../../src/tc-store.js#L134).
- **Advanced.** Keep feedback strength in diagnostics. It affects convergence and can change the result in an approximate solver. A stronger pull gives no guarantee of a cleaner loop.

### Which copy offsets are free?

Going around a relation that returns to the starting point must add zero time modulo the period. Applying a mirror twice returns to the original point, so a mirror can add zero or half a cycle. A turn of order `q` allows multiples of `1/q`, subject to the other relations. These examples use the standard generators and count the zero schedule too. Colour and solver capacity can further limit combinations.

| Surface and denominator | Legal time schedules |
|---|---|
| ∗642, halves | All 8 choices of the three mirrors |
| ∗632, halves | 000, 010, 101, 111. The order-three relation ties the first and last mirrors together. |
| 733, thirds | 00, 01, 02. The order-seven turn has to stay at zero in thirds. |
| Torus o, thirds | All 9 choices for the two translations |

Scheduling a *copy* and scheduling a *source* are different edits. Offer the [valid combinations](../../src/tc-group.js#L265) as complete patterns so the user can see when choosing one mirror moves another.

## What the fluid actually does

[The feedback step](../../src/fluid-hold-gl.js#L378) advances one simulation. For each retained generator it looks up a velocity from the earlier time at the corresponding point, transforms the vector back, and nudges today's flow toward their average. The ink follows the flow. The correction is applied [before curl and pressure](../../src/fluid-gl-step.js#L1118). On the flat and hyperbolic grids the history typically has half the spatial resolution in each direction and at most 36 samples. The default rates are 1.2 per second on the plane and 3 on curved surfaces.

This is a feedback simulation. It never enumerates periodic fluid states. A small difference at the end of six seconds and a small difference across a delayed mirror are **separate requirements**. Colour alone can switch on the six-second input clock without any delayed feedback.

### Do different starting flows last?

I used two fresh, paused loads per case. After startup and one manual step, the Jets clock was 1.21667 seconds and the two sampled velocity fields agreed. In the second load I overwrote the current two-component velocity texture once with (0.5, −0.25), leaving the stored history, dye and future forcing alone. This is a stress test. The engine can project away some of that disturbance on the next step.

| Difference between trajectories | First cycle | Cycle 4 | Cycle 8 | Cycle 16 |
|---|---:|---:|---:|---:|
| ∗642, default | 40.36% | 11.75% | 1.49% | 0.085% |
| [733 with thirds](https://yaroslavvb.github.io/orbiflow/#k=733&p=012&c=&print=jets&tc=c3.0.1_t3.0.1) | 58.49% | 19.69% | 2.19% | 0.068% |

The two starts approached the same response in each case. This does not establish uniqueness across all initial conditions, histories, gains or surfaces. A good reason to add a solution picker would be two persistently different responses with identical forcing and small individual repeat errors over several cycles.

By contrast, **Original versus Together** on ∗642 still differed by **47.77% at cycle 12**. Each differed by about **0.16%** from its own preceding cycle. This was a change to the forcing. The first run started 1.25% apart, so I repeated it with matching sampled starting velocities. Both produced the same 47.77% rounded result. The sixfold source remained the reference in both.

**Method.** In a temporary instrumented build I stepped [Jets](../../src/fluid-loop.js#L1905) at 60 fixed updates per second, read both velocity components at every third grid point in each direction once per simulated second, and compared matching times. For each sample I divided the root mean square difference by the larger root mean square speed, then averaged the six ratios in the cycle. This measures the simulation grid including its padding. It is neither a screen percentage nor an area-weighted norm on the surface. No phase search was needed because the forcing clock was fixed.

### Does the image repeat?

I separately ran [the browser check](../../tools/tc-period.mjs) on the unmodified local build `84caca4`, with 14 seconds of warmup and three measured cycles per case. These are mean absolute RGB channel differences on a 0–255 scale. Lower means closer. The last column gives the ordinary change in the scene for context.

| View | After 6 s | Across the delayed generator, with colour correction where needed | After 3 s at the same place |
|---|---:|---:|---:|
| ∗642, mirror c | 1.48 | 6.65 | 39.48 |
| [∗632, all mirrors delayed](https://yaroslavvb.github.io/orbiflow/#k=*632&print=jets&tc=t2.1.1.1), mirror a | 0.86 | 3.26 | 23.63 |
| 733, turn b | 7.47 | 9.50 | 41.00 |

The test uses softened 160-pixel-wide images sampled twice a second, with up to 17 ms of timing error. The curved views cover only the comparable region, about 7% and 13% of grid positions for ∗642 and 733 respectively. The flat full-period measurement uses the interior and the generator check uses the overlap. These are early, real-time image comparisons, separate from the long fixed-step experiment. They do not identify the source of the larger image error on 733. All measurements here used guarded Chromium on the mini at 1705 × 1082 CSS pixels and scale 1. No real-device or Safari result is implied.

## Where the delay can go missing

1. **Coincident dye wells lose a phase.** [The merge](../../src/jets.js#L1218) keeps one timing at a shared site. On dark Glow ∗642 the fourfold and twofold corners keep phase zero. For 22 of 60 sample pairs three seconds apart, the number of emitted well packets differed. At 12.003 seconds the twofold corner adds a dark packet absent at 9.003 seconds. The count agrees six seconds apart in all 60 pairs. For the flat surface ∗632, the [older ∗236 probe](../interactive-time-delay/verify.mjs#L84) still passed its 6,732 schedule cases and 1,015 edits, then failed with 7 versus 8 packets. With wells excluded, all 2,160 jet comparisons across the three nonzero schedules agreed to within 10⁻¹³. Those comparisons exclude particles. For a site fixed by a delayed symmetry, combine its required pulses with the appropriate colour transformations and normalize the total dye. A strict mode should also preserve complete sets of copies when reducing well count. The [∗2223 four-well option](../../test/jet-well-sites.test.js#L104) deliberately keeps only one phase of eight bright wells.
2. **The only delay can be left out.** On [∗2222 with a delay on mirror d](https://yaroslavvb.github.io/orbiflow/#k=*2222&print=jets&tc=c2.1.1.1.0_t2.0.0.0.1), the first three mirrors only exchange colours. Mirror d carries the three-second delay. Both [feedback](../../src/tc-kernel.js#L879) and [measurement](../../src/tc-probes.js#L39) used lags of 0, 0 and 0. Select independent actions first and check coverage of every omitted constraint. Rotate additional checks if necessary. Report an untested delay as untested.

Keep separate diagnostics for full-cycle velocity and dye error, agreement after applying each symmetry and its delay, and how much the picture actually moves. A still picture also repeats perfectly. The [current dye comparison](../../src/tc-discrepancy.js#L23) estimates recolouring from hue and cannot establish all three.

## Draw has a different Solve button

[Draw](../../src/draw-motion.js#L412) searches nearby copies. It adjusts launch position, aim and travel distance until the ball reaches a copy with the matching heading. It ranks candidates by position change, turn weighted by reach and a quarter of the length change. It then times a feasible route and returns the first success. The search is bounded. A user can reasonably prefer another path.

- **Route.** Show the top few distinct closed paths with direction and length. Let the user prefer a small move, a small turn, or a shorter path. The launch point can slide along a closed path. Some geometries also allow a family of parallel paths.
- **Flight time.** With `n` launches per cycle and destination delay `τ` expressed as a fraction of the cycle, the arrival rule is `flight seconds = 6 × (τ + j/n)`, for integer `j` and positive duration. Once route length and flight time are chosen, speed follows. The current policy restricts `j` to 0 through 24 and also limits lifetime, speed and the number of balls in flight. With several shots per cycle, a negative `j` can still give a positive valid arrival. For four shots and a half-cycle offset, the 1.5-second arrival is excluded by both [selection](../../src/draw-motion.js#L78) and [validation](../../src/draw-motion.js#L537).
- **Keep speed.** The current ranking rounds the desired *duration* in firing intervals. For a unit route, one launch per cycle, half-cycle delay and requested speed 1.1 units per cycle, it picks 3 seconds and speed 2. The 9-second flight at speed ⅔ is closer to 1.1. In a synthetic sweep of 3,840 unit routes there were 93 cases with a closer speed among already permitted timings. I used counts 1–8, offsets 0, ¼, ⅓, ½, ⅔, ¾ and requested speeds 0.1 through 8 in steps of 0.1. An explicit preference for speed or duration would make that choice clear.
- **Relative phase.** Offset each cannon's firing instant within its shot interval, or a wheel's starting angle within a spoke interval. An `n`-spoke wheel closes at any integer multiple of `1/n` turns per cycle. Equally spaced identical beads likewise repeat as a set after one bead spacing, though Solve currently rounds to whole traversals.

For a first release I would keep these Draw options separate from Jets. The costs and tolerances of the numerical search can stay internal. Show the choices that change the picture.
