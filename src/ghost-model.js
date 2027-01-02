// ghost-model.js: the ghosts an exposure leaves, by a model of the eye. Pure: no page, no GL, no pixels.
//
// His note of Sat 12 Dec 2026, on the Voronoi of *532 on the globe, Play at x16, on the iPad and the laptop: "I'm
// seeing ghosting there, but the ghosting detector isn't logging them". Every frame of that view was exposed evenly
// over its whole step, with 132 moments less than a pixel apart, and the meter gave it 0.06: its formula let a
// covered exposure off at any speed. What he saw is what an even exposure leaves.
//
// A screen shows a moving picture as frames, one each 1/hz s, each held until the next. Take one wave of the
// picture, u cycles a px along the motion, on a picture that goes s px a frame. In the motion itself it passes a
// point of the screen phi = u s times a frame. Frames can show a wave no more than half a time a frame: a wave
// with phi over 0.5 is shown as one that passes phi - n times a frame, n the whole number nearest phi. So fine
// detail of a fast picture is shown standing (phi near a whole number), crawling, or flickering, at a pace the
// eye sees, where in the motion itself it passed too fast to be seen at all. Those are the ghosts: the copies a
// step apart, and what they turn into as the step changes (the window of visibility: Watson, Ahumada and Farrell
// 1986; Watson 2013).
//
// An exposure is there to take that detail out of the frame before the screen can show it wrong. It keeps the
// part exposureGain(phi) of a wave. An even exposure of one step (a box) keeps |sin(pi phi) / (pi phi)|: nothing
// of the waves that would stand exactly, and between them a fifth of the wave at phi = 1.5, an eighth at 2.5, a
// tenth at 3.5. A sharp border has waves of every fineness, so a box turns it into an even ramp one step long
// with two hard ends, and the ends are what is left. An exposure that also fades at both ends (the box
// averaged once more over a part of the step) keeps the product of the two: at a tent of two steps a twentieth at
// 1.5 and a sixtieth at 2.5.
//
// What of that the eye sees is Kelly's (1979) measurements of the eye's sensitivity to a wave of rho cycles a
// degree that flickers or drifts at f Hz, in Daly's (1998) fit: csf(rho, f) is one over the contrast at which the
// wave is just seen. A contrast times its sensitivity is a count of just-noticeable differences (jnd), and the
// counts of all the waves add as squares.
//
// The same weights read ghosts out of the page's real frames in tools/lib/retina.mjs (ghostSeen) and
// tools/perf/motion-naturalness.mjs. The page's meter cannot read its pixels along the motion, so exposureGhost
// below takes a picture for granted: areas with sharp borders. It is a model of what an eye at rest sees, on a
// screen at arm's length; no eye has been asked.

/** Waves that turn less than this part of a cycle a frame are the motion's own to show; from it up they are ghosts. */
export const GHOST_FROM = 0.75;

/**
 * The jnd from which the page counts a frame as ghosting (the meter's 0.40). Set by his two reports of that note:
 * the view at Play x16 with an even step, where he saw ghosts on both screens, reads 13.0 by this model at the
 * iPad's size (a step of 48.7 px) and 9.4 at the laptop's window of that day (29.6 px, a picture 524 px high).
 * Both must count; the same view at x8 on the iPad (4.3), which he has not reported, does not.
 */
export const GHOST_COUNT_JND = 8;

export const sinc = (x) => (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));

/**
 * The eye's sensitivity to a wave of `rho` cycles a degree whose light changes `hz` times a second: one over the
 * contrast at which it is just seen. Kelly's (1979) surface for a wave that drifts over the retina at v = hz / rho
 * degrees a second, with Daly's (1998) constants for a bright screen; an eye that looks at one place still drifts
 * about 0.15 of a degree a second, so nothing stands stiller on the retina than that. (The formula and its
 * numbers as printed in Yee, Pattanaik and Greenberg 2001, equations 5.6 to 5.8, read on Sat 12 Dec 2026; the two
 * papers themselves were not opened.)
 */
export function csf(rho, hz) {
  if (!(rho > 0)) return 0;
  const c0 = 1.14, c1 = 0.67, c2 = 1.7;
  const v = Math.max(0.15, Math.abs(hz) / rho);
  const k = 6.1 + 7.3 * Math.abs(Math.log10(c2 * v / 3)) ** 3;
  const rhoMax = 45.9 / (c2 * v + 2);
  return k * c0 * c2 * v * (c1 * 2 * Math.PI * rho) ** 2 * Math.exp(-c1 * 4 * Math.PI * rho / rhoMax);
}

/**
 * What an eye at rest sees of a wave that a screen shows `nu` times a frame (-0.5 to 0.5) and holds: the square of
 * its sensitivity to it. A held frame shows the wave at nu and, weaker, at nu - 1 and nu + 1 (the hold's own
 * images); each is weighed by the hold and by the eye.
 */
export function seenWeight(rho, nu, hz = 60) {
  let w = 0;
  for (let n = -1; n <= 1; n++) { const f = nu + n, a = sinc(f) * csf(rho, f * hz); w += a * a; }
  return w;
}

/** An even row of moments, `perStep` to a step of the picture, over `part` of a step: the part of a wave its mean keeps. */
function rowGain(phi, part, perStep) {
  const s = Math.sin(Math.PI * phi / perStep);
  return Math.abs(s) < 1e-9 ? 1 : Math.min(1, Math.abs(Math.sin(Math.PI * part * phi) / (Math.max(1, part * perStep) * s)));
}

/**
 * The part of a wave an exposure keeps: `phi` is how often the wave passes in a frame, `steps` the exposure's
 * length in steps of the picture. A box is a single even row over the full length, even beyond one step.
 * Other shutters use an even exposure up to one step. Longer, it is the even
 * exposure of one step averaged again over the rest (1.5: a trapezoid; 2: a tent), and over a whole step once
 * more from 2 to 3. `perStep` is how many moments lie on one step of it, where they are told apart: a wave that
 * goes by once from one moment to the next is kept whole, however many moments there are. 0: no gaps at all.
 */
export function exposureGain(phi, steps = 1, perStep = 0, box = false) {
  if (!(steps > 0)) return 1;
  if (box) return perStep > 0 ? rowGain(phi, steps, perStep) : Math.abs(sinc(steps * phi));
  let g = 1, left = steps;
  while (left > 1e-9) { const part = Math.min(1, left); g *= perStep >= 1 ? rowGain(phi, part, perStep) : Math.abs(sinc(part * phi)); left -= part; }
  return g;
}

/**
 * Moments that stand closer than this, in CSS px, are one smear to the eye. A row of copies 1.35 px apart (as close as
 * the fluid's shutters lay theirs) is a wave of 28 cycles a degree on a phone, and by csf above no contrast a screen
 * has makes it seen; at 1.5 px it takes seven tenths of that contrast, at 1.85 a seventh, at 4 under a hundredth.
 */
export const GAP_SEEN_PX = 1.4;

/**
 * The part of a moving picture's light, 0 to 1, that may come from where it does not belong before the picture counts as
 * wrong. An exposure can lie over its whole step with no gap between its moments and still show what never stood there: the
 * liquid of other places in areas that are black. A painter that can reckon that part tells it (fluid-hyp-source.js,
 * strayLight; fluid-hyp-grain.js, coarse). Set on Thu 24 Dec 2026 beside 97 moving pictures of the Jets in the hyperbolic
 * charts, each laid by the mean of its exact ones: from here on it takes in 25 of the 34 that were plainly wrong, and 2 of
 * the 50 that were right.
 */
export const STRAY_SEEN = 0.14;

/**
 * What the gaps between the moments leave, beside what rowGain says of them (a factor on the light squared). Read on
 * Sun 13 Dec 2026 from the frames of the Jets on Riemann's sphere and the projective disc, whose one pass has 28
 * moments on a phone and 72 elsewhere (tools/lib/jets-bench.js and the count of tools/lib/retina.mjs): tents of two
 * steps with moments 5.0 px apart (70 px a frame) read 6.0 jnd where the exposure with no gaps read 3.2; 3.6 px apart
 * 3.5 and 2.9; 2.9 px, 2.8 and 2.5; 3.3 px apart on the iPad's size 3.8 and 1.6. Of that the rows of the model's own
 * borders leave 2.2 times too little at 5.0 px, where the gaps are most of what is read; this makes it up.
 */
export const COMB_SEEN = 5;

/** How long an eye takes to get onto a point it starts to follow, in seconds: what each crossing loses. */
const FOLLOW_LAG_S = 0.3;
/** The speeds, in degrees a second, up to which an eye follows a point fully, and from which not at all. */
const FOLLOW_FULL_DEG = 30;
const FOLLOW_NONE_DEG = 80;

/**
 * The part of the time an eye follows the picture and does not rest on the screen, 0 to 1. A following eye sees
 * no ghosts: what it follows stands still on its retina, and it sees the exposure's blur instead. Two things
 * limit it. A point of the picture is there to follow only while it crosses the picture, `spanPx` (the picture's
 * shorter side, CSS px) over the speed, and of each crossing the eye loses FOLLOW_LAG_S getting onto the point:
 * under a crossing of that length it follows nothing. And an eye keeps up fully to about 30 degrees a second and
 * not at all from about 80 (Daly's 1998 model has it follow to 80; `ppd` is CSS px a degree). An assumption about
 * what an eye does with this page: none of it is measured on anyone.
 */
export function followShare(stepPx, { hz = 60, spanPx = 800, ppd = 45, rotShare = 0 } = {}) {
  if (!(stepPx > 0)) return 1;
  const cross = spanPx / (stepPx * hz), deg = stepPx * hz / ppd;
  const onIt = Math.max(0, 1 - FOLLOW_LAG_S / cross);
  const keepsUp = Math.max(0, Math.min(1, (FOLLOW_NONE_DEG - deg) / (FOLLOW_NONE_DEG - FOLLOW_FULL_DEG)));
  // Pure rotation produces opposing tangential velocities across the disc, so smooth pursuit cannot cancel it
  // (n-1219-162710: "I want to catch things like ghosting ... when it appears during rotational things").
  const rot = Number.isFinite(rotShare) ? Math.max(0, Math.min(1, rotShare)) : 0;
  return onIt * keepsUp * (1 - rot);
}

// The picture the page's meter takes for granted: edges. A picture made of areas with sharp borders has waves
// whose power falls as the cube of their fineness (u cycles a CSS px along the motion), down to waves as long as
// the areas themselves (EDGE_FROM) and up to what the drawing's own softening lets through; EDGE_LIGHT is that
// power's size. One shape and one size, set so that this model reads the Voronoi of *532 on the globe under Play,
// at the iPad's size, as that view's own frames read (tools/perf/motion-naturalness.mjs, Sat 12 Dec 2026; the page
// read that picture's contrast as 0.92). In the frames, at 12, 24 and 43 px a frame: with no exposure 38, 79 and
// 133 jnd; an even step 4.0, 7.6 and 12.3; a step and a half 2.8, 4.8 and 7.7; a tent of two 0.7, 1.5 and 2.2.
// By this model: 45, 87 and 127; 3.9, 7.9 and 12.1; 2.7, 5.4 and 8.2; 0.6, 1.3 and 2.1. One view of one print:
// what another print has of such edges is PRINT_EDGES below. (The frames' figures for the two shutters that fade
// came from an even frame smeared straight along a window's flow, which is the model's own case. On the globe at
// x16 the flow bends within a step and the frames of a tent along the real path read higher, by lines that slide
// along themselves: the tool's head says how much, and that it is the count's fault and not the tent's.)
export const EDGE_FROM = 0.01;
export const EDGE_LIGHT = 1.19e-3;
const edgePower = (u) => Math.exp(-((Math.PI * u) ** 2)) / (EDGE_FROM * EDGE_FROM + u * u) ** 1.5;

/**
 * What a print has of the Voronoi's edges: the part of the model's reading that the print's own frames read, an
 * even step against an even step (the same tool, Play at x16 on the 532 globe at the iPad's size, window by window
 * at each window's own speed). The Clocks' thin hands and rims leave nearly what the Voronoi's borders do (11.6 jnd
 * where it leaves 12.6), and so do the Jets' bright streaks on their dark ground (10.4); the Fluid leaves a good
 * third (4.7), the Pebbles and the Ripples a quarter (3.8 and 2.8), the Commas a twelfth (1.1, in the one window
 * that had them). The first four were read from the page's own frames before the soft end reached the sphere,
 * when they were an even step to the pixel. The Jets and the Fluid were read on Sun 13 Dec 2026 from an even
 * step made of the tool's sharp pictures, because the tool's two passes step the fluid at different rates and
 * the page's frames cannot be set beside them (QUEUE.md, item 19); their own shutter was an even step until that
 * day, and a drag of the Jets on his phone was counted, as their frames said. A print that was not measured counts as the
 * Voronoi: a print of drawn lines is the likelier kind, and a ghost counted that is not seen costs less than one
 * seen and not counted. The Scrolls and the Drops were not measured (QUEUE.md).
 *
 * The Waves (`fields`) were read on Thu 31 Dec 2026, in the Pool, the equation that they open with: an even step made of
 * the tool's sharp pictures under Play at x16 leaves 1.3 to 1.9 times what the model has for the Voronoi at that speed, in
 * eleven windows (the globe of 532, its map on Peirce's square, the disc of 237, the plane of 442). They have the most of
 * all, thin lines as bright as the screen on a dark ground. (By a guess they had stood at half of the Voronoi's.) The other
 * equations were not read, and count as the Pool. (`waves` here is the Ripples, by their id.)
 */
export const PRINT_EDGES = Object.freeze({ chain: 1, clocks: 0.9, jets: 0.8, fields: 1.6, fluid: 0.37, quotient: 0.35, pebbles: 0.28, waves: 0.25, commas: 0.08 });
export const printEdges = (kind) => (Object.prototype.hasOwnProperty.call(PRINT_EDGES, kind) ? PRINT_EDGES[kind] : 1);

const ghostMemo = new Map();

/**
 * The ghosts an eye at rest sees in frames exposed over `steps` steps of a picture of edges that goes
 * `stepPx` CSS px a frame, in jnd: `rest`. `follow` is the part of the time the eye is taken to follow the
 * picture (followShare), `jnd` what is left for the rest of the time (rest x (1 - follow)), and `score` that on
 * the meter's scale (ghostScore). `ppd` is CSS px a degree, `contrast` scales the picture's contrast. `perStep` is
 * how many moments the shutter laid on one step: where they stand far enough apart to be told apart (GAP_SEEN_PX), the
 * copies between them are counted too. 0: no gaps.
 */
export function exposureGhost({ stepPx = 0, steps = 1, ppd = 45, hz = 60, spanPx = 800, contrast = 1, perStep = 0, box = false, rotShare = 0 } = {}) {
  const s = Number.isFinite(stepPx) && stepPx > 0 ? stepPx : 0;
  if (!(s > 0)) return { rest: 0, follow: 1, jnd: 0, score: 0 };
  const apart = steps > 0 && (box ? perStep > 0 : perStep >= 1) && s / perStep > GAP_SEEN_PX ? perStep : 0;
  const key = `${box ? 'b' : ''}${Math.round(s * 8)}|${Math.round(steps * 64)}|${ppd}|${Math.round(hz)}|${Math.round(apart * 4)}`;
  let rest = ghostMemo.get(key);
  if (rest === undefined) {
    // over the waves from GHOST_FROM of a cycle a frame up to half a cycle a CSS px, where the drawing has little left
    // Cap integration span so pathological huge steps (e.g., deep zoom or unguarded callers) never stall the main thread.
    const sInt = Math.min(s, 4096);
    const d = 1 / 16, top = Math.min(0.5, 60 / ppd) * sInt;
    let sum = 0;
    for (let phi = GHOST_FROM + 0.5 * d; phi < top; phi += d) {
      const u = phi / sInt, g = exposureGain(phi, steps, 0, box), g2 = g * g, r = apart ? exposureGain(phi, steps, apart, box) : 0;
      sum += edgePower(u) * (g2 + COMB_SEEN * Math.max(0, r * r - g2)) * seenWeight(u * ppd, phi - Math.round(phi), hz);
    }
    rest = Math.sqrt(EDGE_LIGHT * sum * d / sInt);
    if (ghostMemo.size > 2048) ghostMemo.clear();
    ghostMemo.set(key, rest);
  }
  const c = Number.isFinite(contrast) && contrast > 0 ? contrast : 0;
  const follow = followShare(s, { hz, spanPx, ppd, rotShare });
  const jnd = rest * c * (1 - follow);
  return { rest: rest * c, follow, jnd, score: ghostScore(jnd) };
}

/**
 * A count of jnd on the meter's scale: 0 at one jnd and under, 0.40 (counted) at GHOST_COUNT_JND, 0.80 at its
 * square. Each same factor is the same step: the eye's answer to contrast above its threshold grows like its
 * logarithm.
 */
export function ghostScore(jnd) {
  if (!(jnd > 1)) return 0;
  return Math.min(2, 0.40 * Math.log10(jnd) / Math.log10(GHOST_COUNT_JND));
}

/** Half-width of the Euclidean frieze strip |y| <= 1.5 mapped conformally by w = ringMid * exp(z / ringKappa). */
export const RING_BAND_HALF = 1.5;

/**
 * Outer pattern radius of the conformal ring in CSS pixels.
 * On friezes (`chart=ring`), the strip |y| <= bandHalf (shifted vertically by `ringY`) expands outward to
 * ringMid * exp((bandHalf + ringY) / ringKappa) (~1.802 * ringMid at ringY = 0, ~0.973 * Rpx), bounded by
 * the farthest viewport corner from (cx, cy).
 */
export function ringOuterRadiusPx(
  ringMid,
  ringKappa,
  W = 0,
  H = 0,
  cx = W * 0.5,
  cy = H * 0.5,
  bandHalf = RING_BAND_HALF,
  ringY = 0,
) {
  const mid = Number.isFinite(ringMid) && ringMid > 0 ? ringMid : 0;
  if (!(mid > 0)) return 0;
  const half = (Number.isFinite(bandHalf) && bandHalf >= 0 ? bandHalf : RING_BAND_HALF) + (Number.isFinite(ringY) ? ringY : 0);
  const outer = Number.isFinite(ringKappa) && ringKappa > 0 ? mid * Math.exp(Math.max(-6, Math.min(6, half / ringKappa))) : mid;
  if (W > 0 && H > 0) {
    const corner = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
    if (corner > 0) return Math.min(corner, outer);
  }
  return outer;
}

/**
 * Screen-space angular turn and outer-ring pixel step for a Euclidean horizontal translation delta `txDelta`
 * on `chart=ring` (+txDelta turns clockwise -> negative screen-space `rotRad`, matching computeCameraFidelityMotion).
 */
export function ringSpinMotion({
  txDelta = 0,
  ringMid = 0,
  ringKappa = 0,
  W = 0,
  H = 0,
  cx = W * 0.5,
  cy = H * 0.5,
  bandHalf = RING_BAND_HALF,
  ringY = 0,
} = {}) {
  const dTh = Number.isFinite(ringKappa) && ringKappa > 0 && Number.isFinite(txDelta) ? txDelta / ringKappa : 0;
  const outerRadiusPx = ringOuterRadiusPx(ringMid, ringKappa, W, H, cx, cy, bandHalf, ringY);
  const mid = Number.isFinite(ringMid) && ringMid > 0 ? ringMid : 0;
  return {
    dTh,
    rotRad: -dTh,
    outerRadiusPx,
    midStepPx: Math.abs(dTh) * mid,
    flowPx: Math.abs(dTh) * outerRadiusPx,
  };
}

/**
 * Instantaneous effective sample-and-hold draw rate (Hz) for stroboscopic ghosting when a frame skips refreshes.
 * When `dtMs` exceeds 1.35x the nominal period of `drawHz` (e.g. a 33-51 ms skipped frame while `drawHz` EMA
 * still reads ~60 Hz), the prior image persisted on screen for `dtMs`, so effective refresh rate is `1000 / dtMs`.
 */
export function resolveEffectiveGhostHz(drawHz, dtMs) {
  const safeDt = Number.isFinite(dtMs) && dtMs > 0 ? Math.max(4, Math.min(250, dtMs)) : (1000 / 60);
  const nomHz = Number.isFinite(drawHz) && drawHz > 0 ? drawHz : (1000 / safeDt);
  const instHz = 1000 / safeDt;
  return safeDt > 1.35 * (1000 / nomHz) ? Math.min(nomHz, instHz) : nomHz;
}

/**
 * True when visible generator marks or decomposition names bypass the active motion-blur shutter
 * (including cone-free friezes like ∞×, ∞∞, ∞*, *∞∞ where `drewCones` is vacuously true while
 * glide/mirror lines or crown segments remain unblurred on #c2).
 */
export function hasUnblurredPatternMarks({
  isFluid = false,
  blurActive = false,
  renderPath = '',
  marksShown = null,
  marksVisible = false,
  namesVisible = false,
  blurInfo = null,
} = {}) {
  if (isFluid) return Boolean(marksVisible || namesVisible);
  if (blurInfo?.unblurredMarks || namesVisible) return true;
  if (!marksVisible) return false;
  if (!blurActive) return true;
  if (renderPath === 'sphere-gl') return false;
  if (!blurInfo?.drewCones) return true;
  if (renderPath === '2d-blur') {
    return Boolean(blurInfo?.marksInTex === false && !blurInfo?.drewOverlay);
  }
  const hasLinesOrGlides = ((marksShown?.lines || 0) + (marksShown?.glides || 0)) > 0;
  if (hasLinesOrGlides && !blurInfo?.drewLines && !blurInfo?.drewOverlay) return true;
  const hasSegs = (marksShown?.segs || 0) > 0;
  if (hasSegs && !blurInfo?.drewSegs && !blurInfo?.drewOverlay) return true;
  return false;
}
