// src/patterns/paisley.js — "Paisley": a FAMILY of commas per fundamental domain, as on a paisley cloth.
// (Shipped 14 Nov 2026, the pattern round, its table of grown marks added 15 Nov:
// dev/patterns/designs/paisley/design.js but for its imports; test/patterns-shipped.test.js holds the two to the same
// motif in every group. Its lab and notes stay in that folder.)
// The big comma first (the largest one the default tile holds whole), then smaller commas dropped, one after another,
// into the largest bare disc that remains, each turned, and curled or uncurled, to fit the room it finds, down to a floor.
//
// The comma: a round head and a tail that tapers along a curling spine to a point. One family with one knob `e`: at
// e = 0 the tail curls half a turn round the head, more tightly toward its tip (the page's own comma, a little
// fatter); as e grows the same tail uncurls and lengthens, until at e = 1 it is an even arc of 70 degrees — the comma
// of a long room or a thin corner, into which its tip can run. Every comma of the motif has the SAME hand (the tail
// always curls to the left of head -> tail), so in the plane every comma of the other hand is the work of a mirror
// or a glide of the group. No comma has a symmetry of its own and the big one is the only mark of its size,
// so the pattern's symmetry group is the group and no larger one (lab/exact.mjs asks 139 000 other isometries).
//
// How it stays a pattern of the orbifold and never overlaps:
//   * the motif is a list of commas; the print is the union of all their copies under the group (kit.js);
//   * a comma born at the point p lives inside the Dirichlet cell of p (all points nearer p than any copy of p),
//     shrunk by half a channel: its own copies lie in the neighbouring cells, a channel away. The big comma's cell is
//     the page's default tile (so that tile holds it whole);
//   * against the commas already there it keeps the channel by an exact distance between the outlines.
//
// What this file draws: the table (15 Nov 2026, after the WebKit review of the round). The search that places the
// commas (the big one by a small linear program over turns and curls, then round after round the largest bare disc of
// a distance grid, the seats, rooms and fits that end it, and the starts of a few kinds tried and grown) follows the
// LAST BIT of Math.cos, sin, hypot, acos, atan, pow, …, and WebKit's libm (Safari) gives another last bit than V8's for
// 4 to 38 % of their arguments: in WebKit all 17 default tiles grew other marks (in 4*2 one sat 0.28 tile sizes away,
// *632 had another arrangement), and even Chrome 157 grew a mark of *333 elsewhere than node. So the page's 17 default
// tiles DRAW the marks the search grew (GROWN: each mark's place, turn, size, curl, cut and tip, made by
// lab/r3/grown.mjs in node on the mini; node on the Intel grows the same marks): the comma's own outline (shapeOf),
// thinned and placed as the search places a mark, with no search in between — nothing a last bit could tip into
// another mark, so every engine draws the same outlines to rounding (test/patterns-engines.test.js moves the last bit
// of Math and keeps a fingerprint), in a fraction of a millisecond. The search itself stays in the lab: the Unfold asks
// for the 17 groups alone (src/unfold.js), and a group whose default tile is not in the table gets no print (find
// throws; printFor says so once). test/paisley-pinned.test.js holds that every group of GROUPS is in it.
// Everything is computed in a frame of the group itself (origin group.center, x along e1, unit sqrt(domainArea)), so
// a turned, scaled or shifted group gets the turned, scaled, shifted pattern.

import { buildDomain } from '../domain.js';

export const meta = { key: 'paisley', label: 'Paisley', hint: 'a big comma and smaller ones nestled around it, as on a paisley cloth' };

/** The knobs of the comma's outline; every length is in tile sizes (sqrt(domainArea)) unless it says otherwise. */
export const KNOBS = {
  // the comma, in units of its head's radius: the spine's length and total turn at e = 0 and e = 1; where along the
  // spine it turns (late > 0: more toward the tip; late < 0: by the head, the tail running out straight; 0: a circular
  // arc); the taper's exponent at e = 0 and e = 1 (2: the yin-yang's own; less: a fatter tail); the tip's radius
  shape: { L0: 4.2, L1: 5.8, turn0: 180, turn1: 70, late0: 0.4, late1: 0, taper0: 1.7, taper1: 1.7, tip: 0.08 },
  // the STOUT comma: the same glyph cut for a small size (as type is cut sturdier at small sizes): a shorter spine and
  // a fatter tail that keeps its width nearly to the tip, so its hook still reads where a tile is 120 px across
  stout: { L0: 3.1, L1: 3.9, turn0: 170, turn1: 85, late0: 0.45, late1: 0.25, taper0: 1.3, taper1: 1.3, tip: 0.11 },
  seg: 0.016,              // outline segments are at most this long ...
  segAngle: 7,             // ... and turn at most this many degrees
};

/**
 * The start that won the search, for the default tile of each of the page's 17 groups: [reps, reflections among them,
 * the kind of start and its two numbers (0: the largest comma of curl range a; 1: tip in tile corner a, head at corner
 * b; 2: tip in corner a; 3: the largest made smaller by bigScales[a]; 4: the one in corner a made smaller by
 * pinScales[b]: knobs of the search, in the lab), 1 when its quick family won, then the tile's corners in the group's
 * frame (tile sizes; matched within 0.03)]. Dimensionless; made by dev/patterns/designs/paisley/lab/r3/winners.mjs from
 * the search itself (and to be made again whenever a knob changes). The page draws the marks each start grew into
 * (GROWN, below), and no other tile: find throws for a tile that is not in the table.
 */
const WINNERS = [
  [1, 0, 0, 2, 0, 0, 0.25, -0.74, 0.43, 0.74, -0.25, 0.74, -0.43, -0.74],   // o (L)
  [2, 0, 0, 0, 0, 0, -0.24, -0.93, 0.24, -0.31, -0.24, 0.31, -0.57, 0.31, -1.04, -0.31, -0.57, -0.93],   // 2222 (L)
  [2, 1, 1, 2, 3, 1, 0.35, -0.71, 0.35, 0.71, -0.35, 0.71, -0.35, -0.71],   // ** (P23 quick)
  [2, 1, 0, 0, 0, 0, 0.27, -0.69, 0.27, 0.69, -0.45, 0.69, -0.45, -0.69],   // xx (L)
  [2, 1, 0, 1, 0, 0, 0.47, 0.63, -0.79, 0, -0.47, -0.63, 0.79, 0],   // *x (L)
  [3, 0, 0, 0, 0, 0, -1.4, -0.81, -0.47, -1.34, 0.47, -0.81, -0.47, -0.27],   // 333 (L)
  [4, 2, 0, 0, 0, 0, 0, -0.59, 0, 0.59, -0.85, 0.59, -0.85, -0.59],   // 22x (L)
  [4, 2, 0, 2, 0, 0, 0.9, 0, -0.9, 0, -0.9, -0.55, 0.9, -0.55],   // 22* (L)
  [4, 2, 1, 2, 3, 0, 0, 0, -1.14, 0, -1.14, -0.88, 0, -0.88],   // *2222 (P23)
  [4, 2, 2, 2, 0, 1, 0.65, -0.49, -0.65, 0.49, -1.02, 0, 0.29, -0.98],   // 2*22 (C2 quick)
  [4, 0, 1, 1, 3, 1, 0.5, -1, 0.5, 0, -0.5, 0, -0.5, -1],   // 442 (P13 quick)
  [6, 0, 0, 2, 0, 0, 0.66, -1.14, -0.66, -0.38, -1.97, -1.14],   // 632 (L)
  [6, 3, 0, 0, 0, 1, -1.97, -1.14, 0.66, -1.14, -0.66, -0.38],   // 3*3 (L quick)
  [6, 3, 0, 2, 0, 0, 0, 0, -1.32, -0.76, 0, -1.52],   // *333 (L)
  [8, 4, 1, 2, 0, 1, 0, 0, -1.41, 0, 0, -1.41],   // 4*2 (P20 quick)
  [8, 4, 1, 1, 2, 1, -1.41, -1.41, 0, 0, -1.41, 0],   // *442 (P12 quick)
  [12, 6, 2, 1, 0, 1, -0.93, -1.61, 0, 0, -1.86, -1.07],   // *632 (C1 quick)
];

/**
 * What the start of WINNERS grew into, row by row (the same 17 tiles in the same order): [the dark share, the largest
 * bare disc, why the growing stopped, the big comma's scale, the marks], each mark [x, y, turn, head radius s (tile sizes,
 * the group's frame), curl in sixteenths (e = k / 16), cut (0 slender, 1 stout), tip (TIP_STEPs blunter)], the numbers
 * exactly as the search left them. Made by lab/r3/grown.mjs from the search itself, in node 24 on the mini (arm64; node
 * 25 on the Intel, x86, grows the same marks to 1e-16); to be made again, with WINNERS, whenever a knob changes
 * (test/patterns-engines.test.js's fingerprint then says so). The page draws these: the search follows
 * the last bit of Math, which differs between engines (WebKit, and Chrome's V8 against node's); the drawing does not.
 */
const GROWN = [
  [0.555, 0.356, 'goals', 1, [   // o (flaw -0.006)
    [0.1382284332936506, 0.4598009161156992, 2.330287259108054, 0.20700784166920327, 16, 0, 2],
    [0.17917877787644793, -0.36962387707252786, 2.6179938779914944, 0.15443785106437052, 2, 0, 5]]],
  [0.567, 0.265, 'goals', 1, [   // 2222 (flaw 0.023)
    [-0.25485612408285485, -0.0846142754914, 1.6294284813540811, 0.20238533201648748, 6, 0, 2],
    [-0.2752104220975836, -0.6000552428170389, 2.72707695624114, 0.16573011884156127, 0, 0, 5],
    [-0.5524756959736086, 0.2557518971240574, 1.2708178616083712, 0.09768959010232395, 0, 1, 10]]],
  [0.561, 0.326, 'goals', 1, [   // ** (flaw 0.024)
    [-0.06450760847085346, -0.40381217357229443, 5.5714182216006485, 0.23647992387836866, 10, 0, 1],
    [0.22829036571098824, 0.7093377355250535, 2.2689280275926285, 0.09514655336821087, 0, 1, 11],
    [-0.46396181976932654, 0.26616945234414624, 2.443460952792061, 0.08004453458377593, 9, 1, 14]]],
  [0.541, 0.364, 'goals', 1, [   // xx (flaw -0.004)
    [-0.020976611091733467, 0.36527376668727635, 2.3575580286704656, 0.2393975142923022, 8, 0, 1],
    [0.15561061695229939, -0.18438423335498527, 3.1525009614147574, 0.10900784048138576, 16, 1, 8]]],
  [0.539, 0.406, 'three', 1, [   // *x (flaw 0.139)
    [0.3900659379538133, 0.1228728605876939, 1.3226323237769526, 0.2364910731234273, 10, 0, 1],
    [0.006387798484206164, -0.26739258851317027, 1.5653421728824144, 0.0810887278258273, 16, 1, 14],
    [-0.5971228071963293, -0.028634450108206703, 2.0943951023931953, 0.0821669067758885, 0, 1, 14]]],
  [0.594, 0.295, 'goals', 1, [   // 333 (flaw 0.021)
    [-0.1419420742449383, -0.828408864397713, 0.6217735460229799, 0.2310909082010642, 6, 0, 1],
    [-0.7392766547773155, -0.9768077464740439, 3.2124966544520626, 0.13218722011631107, 0, 0, 8],
    [0.36916465527742515, -0.9941698920036851, 3.7033705065754674, 0.09928568098574556, 0, 1, 10]]],
  [0.599, 0.238, 'goals', 1, [   // 22x (flaw 0.02)
    [-0.46410228417009225, 0.3004206586110354, 2.4939118764825228, 0.23551384329937877, 6, 0, 1],
    [-0.17178828746231264, -0.08856707840895796, 3.08705111446497, 0.12437468777795192, 0, 0, 9],
    [-0.7328785667555385, -0.601328400718847, 0.08726646259971647, 0.09835341582730596, 0, 1, 10]]],
  [0.492, 0.406, 'goals', 1, [   // 22* (flaw 0.063)
    [0.430566842872758, -0.30649925512278586, 1.127646321405711, 0.1922245701960854, 16, 0, 3],
    [-1.14264998496283, 0.16951858115577925, 4.406956361285682, 0.14730297030527817, 0, 0, 6]]],
  [0.512, 0.438, 'max', 1, [   // *2222 (flaw 0.484)
    [-0.27050515704300737, -0.5408400994831419, 0.8017606251348951, 0.2183073238362934, 6, 0, 2],
    [-1.371360269230319, 0.12378477506221376, 4.537856055185257, 0.09180959920140161, 0, 1, 11],
    [-0.21657387871306125, 0.11610329408115093, 4.423318823023129, 0.0821694702799962, 0, 1, 14],
    [-0.8013985817911196, -0.9968316380522737, 3.932444970899723, 0.08901921827080803, 5, 1, 12]]],
  [0.531, 0.381, 'goals', 1, [   // 2*22 (flaw -0.003)
    [0.23435189851161808, -0.5853721519261691, 0.5917756995043274, 0.225476943610322, 18, 0, 1],
    [-0.8829211207406792, 0.41564238965867306, 5.781403147231217, 0.10562982468376497, 0, 1, 8]]],
  [0.51, 0.398, 'goals', 1, [   // 442 (flaw -0.001)
    [-0.22090812986965172, -0.7193039265605238, 4.619668363872491, 0.19912861290440276, 10, 0, 3],
    [-0.3884325589411559, -0.18906249999999988, 3.7699111843077517, 0.1630309984835526, 0, 0, 5]]],
  [0.498, 0.406, 'goals', 1, [   // 632 (flaw 0.063)
    [-0.3424794331749947, -0.8702461285851529, 1.1276463214057113, 0.21497356210102914, 16, 0, 2],
    [-1.9280560219095852, -1.4169462359315137, 2.628902185816459, 0.10818739964223881, 8, 1, 8]]],
  [0.541, 0.406, 'three', 1, [   // 3*3 (flaw 0.088)
    [-0.36501895790327293, -0.8718046831687336, 0.7867617018755688, 0.2119148177160933, 8, 0, 2],
    [-1.5308018204408522, -1.5577523298613352, 5.825036378531075, 0.13973981438570604, 0, 0, 7],
    [-0.93800658541529, -1.2445168610339787, 4.014257279586958, 0.07442498528756937, 9, 1, 16]]],
  [0.485, 0.376, 'max', 1, [   // *333 (flaw 0.062)
    [-0.22541282506171245, -0.7723675057188711, 0.8767552414315264, 0.1733469009601544, 14, 0, 4],
    [0.3335671426188806, -1.155307492856099, 1.4508049407202865, 0.11346554820312127, 10, 1, 7],
    [-0.29685878350493244, -0.3342912876227658, 4.554218516922703, 0.10361895576584529, 8, 1, 9],
    [-0.8744895305802475, -1.1761202001261133, 3.305217270964261, 0.10729866750871034, 0, 1, 8]]],
  [0.519, 0.366, 'three', 1, [   // 4*2 (flaw 0.078)
    [-0.24116461322738258, -0.23625399745601142, 2.6998061866787286, 0.1840931787480952, 16, 0, 3],
    [-1.3235721595673577, -0.7549485725103454, 5.105088062083414, 0.1564792019358809, 1, 0, 5],
    [-0.8838225740658805, -0.6879093980239135, 3.076142806640006, 0.07907872246016373, 0, 1, 15]]],
  [0.481, 0.387, 'three', 1, [   // *442 (flaw 0.082)
    [-1.1779595649170829, -0.2411646132273819, 4.270602513473625, 0.18409317874809505, 16, 0, 3],
    [-0.9437131401140189, -0.7154085536986589, 1.8980455615438334, 0.12643158838828086, 16, 0, 8],
    [-1.511700081795485, -0.6398263852394173, -0.02181661564992912, 0.06690207496323776, 0, 1, 19]]],
  [0.489, 0.42, 'three', 1, [   // *632 (flaw 0.235)
    [-0.96297420754547, -0.7928203823747565, 5.004186214702492, 0.16744518476364786, 20, 0, 4],
    [-1.5037401452532024, -0.5886022393886117, 1.7889624832941875, 0.12750716738440268, 15, 1, 5],
    [-0.8633855146014907, -1.183344269443389, 1.418080017245393, 0.12347908519866217, 0, 0, 9]]],
];

const TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------------------------------
// The comma. Unit = the head's radius; the head's centre is the origin, the tail leaves upward (+y) and curls left.
// It is the union of the discs of radius w(t) along the spine, w falling from 1 at the head to `tip` at the end.
// ---------------------------------------------------------------------------------------------------------------
const SHAPES = new Map();
const E_STEPS = 16, E_TOP = 20, TIP_STEP = 0.01;   // curls in sixteenths, up to e = 1.25 (a straighter tail, only for thin corners)
function shapeOf(e, st = 0, tq = 0) {
  const ek = Math.max(0, Math.min(E_TOP, Math.round(e * E_STEPS))), key = ek + (E_TOP + 1) * ((st ? 1 : 0) + 2 * tq);
  let S = SHAPES.get(key);
  if (S) return S;
  e = ek / E_STEPS;
  const K = st ? KNOBS.stout : KNOBS.shape, L = K.L0 + (K.L1 - K.L0) * e, Th = ((K.turn0 + (K.turn1 - K.turn0) * e) * Math.PI) / 180, m = K.late0 + (K.late1 - K.late0) * e, q = K.taper0 + (K.taper1 - K.taper0) * e;
  const cEnd = Math.acos(Math.pow(K.tip, 1 / q));               // the cut's own profile w0, w0(1) = tip ...
  // ... lifted toward a blunter tip: w = tipB + (w0 - tip) (1 - tipB) / (1 - tip), so w(0) = 1 and w(1) = tipB. A blunter
  // comma holds a sharper one of the same spine (w only grows with tipB)
  const tipB = Math.min(0.6, K.tip + TIP_STEP * tq), lift = (1 - tipB) / (1 - K.tip);
  const w = (t) => tipB + lift * (Math.pow(Math.cos(cEnd * t), q) - K.tip), dw = (t) => -lift * q * cEnd * Math.sin(cEnd * t) * Math.pow(Math.cos(cEnd * t), q - 1);
  const th = (t) => Math.PI / 2 + Th * ((1 - m) * t + m * t * t);
  const N = 360, sub = 2, P = new Float64Array(2 * (N + 1));
  for (let i = 1; i <= N; i++) {
    let x = P[2 * i - 2], y = P[2 * i - 1];
    const t0 = (i - 1) / N, dt = 1 / N / sub;
    for (let k = 0; k < sub; k++) {
      const a = th(t0 + k * dt), b = th(t0 + (k + 0.5) * dt), c = th(t0 + (k + 1) * dt);
      x += (L * dt * (Math.cos(a) + 4 * Math.cos(b) + Math.cos(c))) / 6; y += (L * dt * (Math.sin(a) + 4 * Math.sin(b) + Math.sin(c))) / 6;
    }
    P[2 * i] = x; P[2 * i + 1] = y;
  }
  const right = new Float64Array(2 * (N + 1)), left = new Float64Array(2 * (N + 1));
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = th(t), wt = dw(t) / L, ww = w(t), s = Math.sqrt(Math.max(0, 1 - wt * wt)), tx = Math.cos(a), ty = Math.sin(a);
    // where the disc at t touches the envelope: tilted forward by the taper
    right[2 * i] = P[2 * i] + ww * (-wt * tx + s * ty); right[2 * i + 1] = P[2 * i + 1] + ww * (-wt * ty - s * tx);
    left[2 * i] = P[2 * i] + ww * (-wt * tx - s * ty); left[2 * i + 1] = P[2 * i + 1] + ww * (-wt * ty + s * tx);
  }
  const d = [];
  const arc = (cx, cy, r, a0, a1, n) => { while (a1 < a0) a1 += TAU; for (let i = 1; i < n; i++) { const f = a0 + ((a1 - a0) * i) / n; d.push(cx + r * Math.cos(f), cy + r * Math.sin(f)); } };
  d.push(left[0], left[1]);
  arc(0, 0, 1, Math.atan2(left[1], left[0]), Math.atan2(right[1], right[0]), 120);                   // round the head's back
  for (let i = 0; i <= N; i++) d.push(right[2 * i], right[2 * i + 1]);                                // up the tail's outer side
  const ex = P[2 * N], ey = P[2 * N + 1];
  arc(ex, ey, w(1), Math.atan2(right[2 * N + 1] - ey, right[2 * N] - ex), Math.atan2(left[2 * N + 1] - ey, left[2 * N] - ex), 22);  // round the tip
  for (let i = N; i > 0; i--) d.push(left[2 * i], left[2 * i + 1]);                                   // back down the hollow
  const dense = Float64Array.from(d);
  let A = 0, reach = 0;
  for (let i = 0, n = dense.length / 2; i < n; i++) { const j = (i + 1) % n; A += dense[2 * i] * dense[2 * j + 1] - dense[2 * j] * dense[2 * i + 1]; reach = Math.max(reach, Math.hypot(dense[2 * i], dense[2 * i + 1])); }
  // its length: the largest distance between two points of the outline (on a thinned copy)
  const thin = decimate(dense, 1, 0.5, 20);
  let span = 0;
  for (let i = 0; i < thin.length; i += 2) for (let j = i + 2; j < thin.length; j += 2) span = Math.max(span, Math.hypot(thin[i] - thin[j], thin[i + 1] - thin[j + 1]));
  // how wide the tail is along the spine (in head radii, at t = 0.5, 0.7, 0.85), and the tip's radius
  S = { e, st: st ? 1 : 0, tq, L, turn: Th, dense, area: A / 2, reach, span, wAt: [w(0.5), w(0.7), w(0.85)], tipR: w(1) };
  SHAPES.set(key, S);
  return S;
}
/** For the lab: the outline of the unit comma (head radius 1) of curl e, slender (st 0) or stout (st 1), and its sizes. */
export function glyph(e, st = 0, tq = 0) { const S = shapeOf(e, st, tq); return { pts: S.dense, span: S.span, area: S.area, reach: S.reach, wAt: S.wAt, tipR: S.tipR }; }

/** A closed outline thinned: between two kept points the path is at most `step` long (after scaling) and turns at most `deg` degrees. */
function decimate(d, scale, step, deg) {
  const n = d.length / 2, out = [d[0], d[1]], lim = (deg * Math.PI) / 180;
  let len = 0, turn = 0, last = 0;
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n, dx = d[2 * j] - d[2 * k], dy = d[2 * j + 1] - d[2 * k + 1], l = Math.hypot(dx, dy) * scale, dir = Math.atan2(dy, dx);
    let dt = 0;
    if (len > 0) { dt = Math.abs(dir - last); if (dt > Math.PI) dt = TAU - dt; }
    if (len > 0 && (len + l > step || turn + dt > lim)) { out.push(d[2 * k], d[2 * k + 1]); len = l; turn = 0; } else { len += l; turn += dt; }
    last = dir;
  }
  return Float64Array.from(out);
}

/** The unit points placed: scaled by s, turned by al, the head's centre at (cx, cy). */
function place(unit, cx, cy, al, s, out) {
  const ca = Math.cos(al) * s, sa = Math.sin(al) * s, n = unit.length;
  out = out || new Float64Array(n);
  for (let i = 0; i < n; i += 2) { const x = unit[i], y = unit[i + 1]; out[i] = cx + ca * x - sa * y; out[i + 1] = cy + sa * x + ca * y; }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// find: the motif of the group's default tile, the marks of its row of GROWN
// ---------------------------------------------------------------------------------------------------------------
export function find(group) {
  const K = KNOBS;
  const u = Math.sqrt(group.domainArea), l1 = Math.hypot(group.e1[0], group.e1[1]);
  const ex = group.e1[0] / l1, ey = group.e1[1] / l1, Ox = group.center[0], Oy = group.center[1];
  const toLocal = (x, y) => [((x - Ox) * ex + (y - Oy) * ey) / u, (-(x - Ox) * ey + (y - Oy) * ex) / u];

  // ---- the tile of the big comma: the page's default tile ---------------------------------------------------------
  const tile = buildDomain(group).poly.map((p) => toLocal(p[0], p[1]));
  /** A mark of the local frame, out in world coordinates: { pts: [[x, y], ...], hole: false }. */
  const toWorld = (mk) => {
    const pts = [];
    for (let i = 0; i < mk.pts.length; i += 2) pts.push([Ox + u * (mk.pts[i] * ex - mk.pts[i + 1] * ey), Oy + u * (mk.pts[i] * ey + mk.pts[i + 1] * ex)]);
    return { pts, hole: false };
  };
  /** What find tells of a motif: the marks' sizes, curls and cuts, and the numbers that made them. */
  const infoOf = (marks, more) => ({
    seated: 'tile', ...more, marks: marks.length,
    long: marks.map((m) => +(m.s * shapeOf(m.e, m.st, m.tq).span).toFixed(2)), head: marks.map((m) => +(2 * m.s).toFixed(2)), e: marks.map((m) => +m.e.toFixed(2)), st: marks.map((m) => m.st || 0),
    tip: marks.map((m) => +(2 * m.s * shapeOf(m.e, m.st, m.tq).tipR).toFixed(3)),
    // (GROWN's marks: x, y, turn, s, curl in sixteenths, cut, tip)
    grown: marks.map((m) => [m.x, m.y, m.al, m.s, Math.round(m.e * E_STEPS), m.st || 0, m.tq]),
  });

  // ---- the page's own tiles: the start that won the search (WINNERS) and the marks it grew into (GROWN) --------------
  const nRefl = group.reps.filter((r) => r.a * r.d - r.b * r.c < 0).length;
  const hitAt = WINNERS.findIndex((w) => w[0] === group.reps.length && w[1] === nRefl && w.length === 6 + 2 * tile.length && tile.every((p, i) => Math.abs(p[0] - w[6 + 2 * i]) < 0.03 && Math.abs(p[1] - w[7 + 2 * i]) < 0.03));
  if (hitAt < 0 || !GROWN[hitAt]) throw new Error(`paisley: the default tile of the group ${group.id} is not in the table`);
  const hit = WINNERS[hitAt];
  // drawn as the search's addMark draws a mark: the comma of that curl, cut and tip, thinned at that size, placed
  const [cover, bare, stop, f, rows] = GROWN[hitAt];
  const marks = rows.map(([x, y, al, s, k, st, tq]) => {
    const S = shapeOf(k / E_STEPS, st, tq);
    return { x, y, al, s, e: S.e, st, tq, pts: place(decimate(S.dense, s, K.seg, K.segAngle), x, y, al, s) };
  });
  return { shapes: marks.map(toWorld), info: infoOf(marks, { stop, cover, bare, scale: f, tried: [], looked: true, pinned: true, won: hit.slice() }) };
}
