# Orbiflow Quality Guidelines & Perceptual Audit

Standing quality contract for Orbiflow. Every rendering, adaptive-resolution, motion-blur, governor, or HUD change **must** clear all five Quality Gates below using `node tools/perceptual-audit.mjs` before it ships.

---

## 1. Root-Cause Post-Mortem: Why Regressions Kept Repeating One Orbifold at a Time

Live telemetry and interactive reviews across 10 device labels / 14 device-OS builds surfaced recurring blurriness, visual pops, and frame skips on individual orbifolds (`oof`, `of`, `2*32`, `442`, `4*2`, `237`, `*288`, `3333`, `*532`, `22×`, `*537`, `*632`, `222∞`, `o2`, `oooo`). Those failures stemmed from six systemic gaps rather than isolated math bugs:

1. **Per-case reactive patches instead of full-sweep Jacobian + empirical verification:**
   Individual fixes patched one signature or one chart at a time (e.g., bumping `oof` wide-domain `dyeRes` to `1024`, tweaking `*632` `cellScale`, lifting `|G| >= 4` spherical `simRes`, or halving Klein speck radii) without sweeping the full `FAMOUS` (122) + `CHIPS` (20) union (128 unique orbifolds) across all 12 active charts (`disc`, `uhp`, `klein`, `globe`, `stereo`, `peirce`, `plane`, `lambert`, `projdisc`, `proj`, `ring`, `riemann`) at `{1×, 4×}` zoom on both desktop and phone viewports.
2. **Center-only sharpness reporting blind to peripheral & upper-viewport stretching:**
   `fluid-gl.js` computed `fidelityPpt` from center scale (`Rpx` or `G.S`), and `fidelity.js` graded sharpness from that single scalar (`SHARP_MAX = 1.65`, `SOFT_MAX = 2.60`). Because upper half-plane (`uhp`) magnifies linearly with height (`2 * S * y`, `S / max(1e-6, p[2] - ry)`), Klein disc magnifies `2×` at the center and stretches anisotropically toward the rim, Peirce Quincuncial concentrates conformal scale near its `4K`-periodic tile corners/branch points, and spherical cubemaps distort near cube face edges, the top 25% of `of` and `2*32` on `uhp` could render visibly blurry while the top bar still reported `sharp`.
3. **Untested scroll, zoom, and print/orbifold state transitions:**
   Static-frame checks missed transient defects that only appear mid-gesture or across switches:
   - **Voronoi diagonal-stripe collapse (`442`, `4*2`, `print=chain`):** mid-motion blur / shader coordinate transitions collapsing Voronoi bands into directional diagonal stripes.
   - **Unblurred or ghosted mid-scroll frames (`237`, `*288`, `disc`, `print=jets`):** fast drags (`>= 30 px/frame`) hitting fallback or single-step paths with jagged/unblurred frames or discrete multi-imprint ghosting.
   - **Zoom pop & luminance discontinuity (`22×`, `4*2`, `plane`, `print=jets`):** `1× -> 6×` zoom transitions crossing child-grid (`fluid-zoom-gl.js`) activation/span thresholds with visible luminance or sharpness pops.
   - **Phone zoom blur, cold-zoom stutter, and `1×` vs `4×` Draw brush fade (`3333`, `disc`, `print=jets`):** parent `dyeRes = 256` on phone (`390×844@3x`), cold shader compilation / FBO reseed latency on desktop first zoom-in (`fluid-hyp-zoom-gl.js`), and brush radius/ink attenuation mismatch between `1×` and `4×` zoom in `viewSplatRadius` (`fluid-domain-splats.js`) + `applySplatPacket` (`fluid-gl-splats.js`).
   - **3D Surface symmetry regressions (`oooo`):** handle tube geometry / cuff symmetry drift in `figure.js` / `gl3.js`.
4. **Unconditional Tier-0 lock on low-end / high-DPI desktop iGPUs:**
   In `src/governor.js`, assigning `desktop_high` (`locked: true`, `maxTier: 0`) unconditionally whenever `!isTouch` left integrated desktop GPUs (e.g., Windows Intel UHD 630 driving ~5 MP canvases) unable to step down from 14-iteration MacCormack + 8-tap Catmull-Rom + full-resolution shutter.
5. **WebKit `clock` gap blindness & false zoom-in drops in the governor:**
   Counting `dSkips` toward GPU overload only when `curBy === 'shown'` or `(curBy === 'handover' && touchNow)` left iPadOS WebKit `clock` gaps invisible to the adaptive loop, while transient `handover` spikes during `*537` `1× -> 4×` zoom-in could trigger false Tier-2 degradation on `mobile_mid` devices. Meanwhile, Android GPUs (`Adreno 740`, `PowerVR DXT`, `Mali-G715`) exhibit ~3.7×–4.7× higher skip rates during interactive `drag`/`turn` than during `play`.
6. **Coupled rendering/UI loops (`fluid-gl.js` & `page.js`):**
   Projection geometry, FBO allocation, adaptive resolution heuristics, gesture dispatch, telemetry, and canvas HUD rendering interact tightly, making isolated regression checks brittle unless paired with an automated full-sweep perceptual audit.

---

## 2. The Five Mandatory Quality Gates

### Gate 1 — Viewport-Worst-Case Sharpness (`worstPpt`)
- **Metric:** Evaluate the Jacobian `J = d(texel) / d(phys_px)` across a visible `9×9` viewport sample grid (plus center) over every valid chart pixel, taking `pptMax = 1 / sigmaMin(J)` at each sample and reporting `centerPpt` and `worstPpt = p95(pptMax)`.
- **Scope:** ALL unique `FAMOUS` + `CHIPS` orbifolds (128 orbifolds) × ALL active charts (`disc`, `uhp`, `klein`, `globe`, `stereo`, `peirce`, `plane`, `lambert`, `projdisc`, `proj`, `ring`, `riemann`) × `{zoom: 1, zoom: 4}` × `{desktop 1280×800@2x, phone 390×844@3x}`.
- **Thresholds:**
  - **Sharp:** `worstPpt <= 1.45`
  - **Soft:** `1.45 < worstPpt <= 1.95`
  - **Blurry (fail):** `worstPpt > 1.95`
- **Command:** `node tools/perceptual-audit.mjs --analytic`

### Gate 2 — Honest Instrumentation & Zero-Jitter Top Bar
- **Honest Sharpness Grade:** `fidelity.js` / `fluid-gl.js` must compute and report `worstPpt` (including peripheral / UHP top-25% / Klein / Peirce stretch) to drive the top-bar grade (`sharp` / `soft` / `blurry`). A view whose top 25% is empirically blurry (`of`, `2*32` on `uhp`) must never claim `sharp`.
- **Zero-Jitter Tabular Top Bar:** `#fps-c` (`meterFace` / `paintLatency` in `src/page-meter.js`) must use fixed-width padded tabular columns so dynamic transitions (`60 Hz <-> 120 Hz`, `0 <-> 99 skips`, `0 <-> 9 pops`) produce **0 px** horizontal shift in `--fps-tab` / drawn width.

### Gate 3 — Temporal Continuity & Gesture Invariants
- **Zero Pops:** `fidelity.pops === 0` and no luminance jump spikes across smooth `1× -> 6×` zoom transitions (`22×`, `4*2` on `plane`, `print=jets`).
- **Zero Unblurred Mid-Scroll Frames or Ghosts:** Fast drags (`>= 30 px/frame` on `237`, `*288` on `disc`, `print=jets`) must produce continuous directional motion blur without unblurred/jagged mid-scroll frames or discrete multi-imprint ghosting.
- **Zero Voronoi Stripe Collapse:** `442` and `4*2` (`print=chain`) must maintain balanced axis vs diagonal gradient structure mid-drag and across `442 -> 4*2` switches.
- **Zero Cold-Zoom Stutters & Phone Zoom Crispness:** `3333` (`disc`, `print=jets`) must maintain `4×` phone sharpness, low cold zoom-in latency (`maxHandoverMs`, `skips`), and consistent `1×` vs `4×` Draw brush stroke intensity.
- **3D Surface Handle Symmetry:** `oooo` in Surface 3D view (`gl3.js` / `figure.js`) must maintain 4-handle geometric symmetry and non-degenerate handle tubes.

### Gate 4 — Motion-Surrogate Frame Budget & Governor Stability
- **Decoupled Motion Budget:** Interactive `drag`/`turn` motion rendering must stay within the frame budget (`16.67 ms` at 60 Hz, `8.33 ms` at 120 Hz) without starving input or introducing visual pops.
- **Closed-Loop Governor Sanity:**
  - `*537` (`disc`, `print=jets`) `1× -> 4×` zoom-in must **not** falsely drop to low quality (Tier 2).
  - Desktop iGPUs (e.g., Intel UHD 630) and iPadOS WebKit `clock`-gap episodes must be accounted for cleanly rather than silently accumulating skips at Tier 0.

### Gate 5 — Live Telemetry Regression Loop
- **Monitor:** Pull live episodes via `node tools/perceptual-audit.mjs --telemetry` (queries `https://fn-telemetry.mathornament.workers.dev/api/episodes?limit=200`) to rank skips by device, action (`drag`, `turn`, `play`, `paint`), cause (`clock`, `handover`, `shown-held`, `shown-lost`), and `sig|chart|print`.
- **Reproduce & Gate:** Replay top-skipping live episodes locally via `node tools/repro-episode.mjs <episodeId>` and verify fixes against both `--analytic` and `--live`.

---

## 3. Running the Perceptual Audit Suite

```bash
# 1. Pure-JS full analytic Jacobian sweep (128 orbifolds x active charts x {1x,4x} x {desktop,phone})
node tools/perceptual-audit.mjs --analytic --json /tmp/orbiflow-analytic.json

# 2. Live headless Chrome Metal WebGL2 regression battery against built docs/index.html
node tools/perceptual-audit.mjs --live

# 3. Live telemetry summary from fn-telemetry.mathornament.workers.dev
node tools/perceptual-audit.mjs --telemetry

# 4. Run all three together (full baseline / verification)
node tools/perceptual-audit.mjs --analytic --live --telemetry

# 5. Unit tests for audit math & detectors (no browser required)
node --test test/perceptual-audit.test.js
```
