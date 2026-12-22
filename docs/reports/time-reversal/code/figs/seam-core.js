// seam-core.js — the mark across a seam and the two exposures, for the figure "seam" and for code/check.mjs. Pure: no
// DOM, importable from Node.
//
// A wall where time turns round is a door in time (s → τ − s): its two sides agree only at the two moments of a period
// when the lag is nothing. So since ee0f1160 the Jets show the fluid and its film as two exposures of one fluid, both at
// every place, by a mark of two numbers that go by the distance d to the seam (src/tc-turn.js:115-138):
//   a = ½ ∓ ½ r(x),  r(x) = x(3 − x²)/2,  x = min(1, d/ζ)     whose side a place is on (0 the fluid's, 1 the film's)
//   v = 1 − ξ²(3 − 2ξ),  ξ = min(1, d/R)                     how much of the other side's ink it still shows
//   w = smoothstep(0.5, 0.9, a) · g                           how much of the film's flow it takes (fluid-turn-gl.js:182)
// and the picture is turnOverOf(Y, F, a, v, g) (tc-turn.js:309-313, the shader's turnOver in fluid-shaders-common.js).
// ζ (the zone) is 1.5 nozzle radii, held under half a copy's depth δ; R (the reach) is ¾ of δ and never less than ζ.
//
// turnShare, turnVis, turnOverOf, turnZone, turnReach and TURN_ZONE, TURN_REACH are src/tc-turn.js's own (8c6b1a60),
// copied word for word; shaderMark is the mark's last lines in the shader TURN_MASK_FS (fluid-turn-gl.js:149-151),
// written in JS. compareWithApp() imports the real src/ (only when it is called, so the page's bundle never holds the
// app), checks every copy on a grid, and works the 442 piece's own depth, zone and reach out from the real code.

/** How wide the zone is where the two sides change over (tc-turn.js:146). */
export const TURN_ZONE = Object.freeze({ radii: 1.5, depth: 0.5 });
/** How far from the seam the other side's ink is still shown (tc-turn.js:151). */
export const TURN_REACH = Object.freeze({ depth: 0.75 });
/** The mark's value of a at which the film's flow is all there is (fluid-turn-gl.js:61, BAND.edge). */
export const FLOW_EDGE = 0.9;

/** How much of the film a place shows, by its distance to the seam (in zones) and whether its copy runs backwards (tc-turn.js:290-293). */
export function turnShare(dist, zone, back) {
  const x = zone > 0 ? Math.max(0, Math.min(1, dist / zone)) : 1, r = 0.5 * x * (3 - x * x);
  return back ? 0.5 + 0.5 * r : 0.5 - 0.5 * r;
}

/** How much of the other side's ink a place still shows, by its distance to the seam and the reach: 1 at the seam, 0 from the reach on (tc-turn.js:296-300). */
export function turnVis(dist, reach) {
  if (!(reach > 0)) return 0;
  const x = Math.max(0, Math.min(1, dist / reach));
  return 1 - x * x * (3 - 2 * x);
}

/** What a place shows of the two exposures (tc-turn.js:309-313): y the fluid's ink, f the film's, each [r, g, b, a] premultiplied. */
export function turnOverOf(y, f, a, v, g = 1) {
  const ya = Math.max(0, Math.min(1, y[3])), fa = Math.max(0, Math.min(1, g * f[3])), m = 1 + (v - 1) * g, out = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) out[i] = (1 - a) * (y[i] + v * g * f[i] * (1 - ya)) + a * (g * f[i] + m * y[i] * (1 - fa));
  return out;
}

/** How far the other side's ink is shown: TURN_REACH.depth of the way to a copy's middle, and at least the zone (tc-turn.js:316-319). */
export function turnReach(seams, zone = 0, scale = 1) {
  const want = seams && seams.depth > 0 ? TURN_REACH.depth * seams.depth * Math.max(0, scale) : 0;
  return Math.max(0, zone, want);
}

/** The zone's width for a nozzle of the radius r, held under TURN_ZONE.depth of the way to a copy's middle (tc-turn.js:322-326). */
export function turnZone(seams, radius, scale = 1) {
  const want = TURN_ZONE.radii * Math.max(0, radius) * Math.max(0, scale);
  const most = seams && seams.depth > 0 ? TURN_ZONE.depth * seams.depth : want;
  return Math.max(0, Math.min(want, most));
}

/**
 * The mark as the shader TURN_MASK_FS writes it (fluid-turn-gl.js:146-151), from the distance `near` to the nearest
 * side of the seam: { a, v }. With no zone and no reach, a is the side alone and v is 0.
 */
export function shaderMark(near, back, zone, reach) {
  if (zone <= 0 && reach <= 0) return { a: back ? 1 : 0, v: 0 };
  const x = zone > 0 ? Math.max(0, Math.min(1, near / zone)) : 1, r = 0.5 * x * (3 - x * x);
  const far = reach > 0 ? Math.max(0, Math.min(1, near / reach)) : 1;
  return { a: 0.5 + (back ? 0.5 : -0.5) * r, v: 1 - far * far * (3 - 2 * far) };
}

/** GLSL's smoothstep. */
export function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** How much of the film's flow a place takes: none on the fluid's side of the seam (fluid-turn-gl.js:182, turnWeight). */
export const flowWeight = (a, g = 1, edge = FLOW_EDGE) => smoothstep(0.5, edge, a) * g;

/**
 * The mark against the signed distance d: d < 0 in a copy that runs forwards, d > 0 in one that runs backwards, d = 0
 * on the seam (where a is a half, or, with no zone, the side `atZero` says: 0 the fluid's, 1 the film's).
 */
export function markAt(d, zone, reach, g = 1, atZero = 0.5) {
  const dist = Math.abs(d);
  const a = d === 0 ? (zone > 0 ? 0.5 : atZero) : turnShare(dist, zone, d > 0);
  const v = turnVis(dist, reach);
  return { a, v, w: flowWeight(a, g) };
}

/** The two inks of the swatch (as a separate working first took them): a blue fluid ink and an orange film ink, colour × amount. */
export const INK_Y = Object.freeze([0.1 * 0.6, 0.3 * 0.6, 0.9 * 0.6, 0.6]);
export const INK_F = Object.freeze([0.95 * 0.5, 0.5 * 0.5, 0.1 * 0.5, 0.5]);

/**
 * The 442 piece at t2.0.r0 (his view), worked out from the real src/ by compareWithApp(): the depth δ of a copy (how
 * far its middle is from the seam), the nozzles' radius, and so the zone ζ = min(1.5 r, δ/2) = 0.084 and the reach
 * R = max(ζ, ¾ δ) = 0.50665.
 */
export const PIECE_442 = Object.freeze({ sig: '442', tc: 't2.0.r0', depth: 0.6755352686893058, radius: 0.056 });
export const ZONE_442 = turnZone({ depth: PIECE_442.depth }, PIECE_442.radius);
export const REACH_442 = turnReach({ depth: PIECE_442.depth }, ZONE_442);

/** The picture at the signed distance d: turnOverOf of the fluid's ink y and the film's f by the mark there. */
export function pictureAt(d, zone, reach, g = 1, y = INK_Y, f = INK_F, atZero = 0.5) {
  const { a, v } = markAt(d, zone, reach, g, atZero);
  return turnOverOf(y, f, a, v, g);
}

/**
 * The same place seen from the other side with time turned round: the picture at −d with the two exposures' roles
 * changed (the fluid's ink there is the film's ink here, and the other way round). The law asks that it be the
 * picture at d: P(Y, F, a, v, g) = P(F, Y, 1 − a, v, g), which holds at g = 1 (tc-turn.js:126-131).
 */
export function partnerAt(d, zone, reach, g = 1, y = INK_Y, f = INK_F, atZero = 0.5) {
  const { a, v } = markAt(-d, zone, reach, g, 1 - atZero);
  return turnOverOf(f, y, a, v, g);
}

const maxDiff = (p, q) => Math.max(...p.map((c, i) => Math.abs(c - q[i])));

/**
 * The largest difference, over n places from −span to span (the seam itself included) and the four channels, between
 * the picture and its partner: 0 (to round-off) at g = 1, more below it.
 */
export function swapGap(zone, reach, g = 1, span = 0.7, n = 1401, y = INK_Y, f = INK_F) {
  let worst = 0, at = 0;
  for (let i = 0; i < n; i++) {
    const d = -span + (2 * span * i) / (n - 1);
    const e = maxDiff(pictureAt(d, zone, reach, g, y, f), partnerAt(d, zone, reach, g, y, f));
    if (e > worst) { worst = e; at = d; }
  }
  return { worst, at };
}

/** How much the picture steps at the seam: the largest channel of |P(0⁺) − P(0⁻)| (0 wherever the zone is not nothing). */
export function seamStep(zone, reach, g = 1, y = INK_Y, f = INK_F) {
  const eps = 1e-12;
  return maxDiff(pictureAt(eps, zone, reach, g, y, f), pictureAt(-eps, zone, reach, g, y, f));
}

/** Where the film's flow becomes whole: the distance into the backward copy at which a reaches FLOW_EDGE (0.6084 zones). */
export function flowWholeAt(zone, edge = FLOW_EDGE) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 80; i++) { const mid = 0.5 * (lo + hi); if (0.5 + 0.5 * (0.5 * mid * (3 - mid * mid)) < edge) lo = mid; else hi = mid; }
  return { zones: 0.5 * (lo + hi), dist: 0.5 * (lo + hi) * zone };
}

/** The numbers a page may quote for 442's mark (a separate working's table, worked again here). */
export function seamNumbers(zone = ZONE_442, reach = REACH_442) {
  const onSeam = turnOverOf(INK_Y, INK_F, 0.5, 1, 1);
  const whole = flowWholeAt(zone);
  const rows = [-0.5, -0.084, -0.042, 0, 0.01, 0.042, whole.dist, 0.084, 0.6].map((d) => {
    const m = markAt(d, zone, reach, 1);
    return { d, a: m.a, v: m.v, w: m.w, shown: pictureAt(d, zone, reach, 1) };
  });
  return {
    zone, reach, depth: PIECE_442.depth, onSeam, flowWholeZones: whole.zones, flowWholeDist: whole.dist,
    slopeA: 0.75 / zone, steepestV: -1.5 / reach,
    swapAt1: swapGap(zone, reach, 1).worst, swapAtHalf: swapGap(zone, reach, 0.5).worst,
    hardStep: seamStep(0, reach, 1), hardStepNoReach: seamStep(0, 0, 1), rows,
  };
}

/**
 * The copies above against the app's own src/tc-turn.js (and the shader's text in fluid-turn-gl.js and
 * fluid-shaders-common.js), on a grid of inputs; and 442's depth, zone and reach worked out by the real code. Node
 * only. Resolves to { ok, cases, worst, lines }.
 */
export async function compareWithApp(src = null) {
  const base = src || new URL('../../../../../src/', import.meta.url).href;
  const app = await import(base + 'tc-turn.js');
  let cases = 0, worst = 0;
  const lines = [], bad = [];
  const same = (name, a, b, tol = 0) => {
    cases++;
    const d = Math.abs(a - b);
    if (!(d <= tol)) { worst = Math.max(worst, Number.isFinite(d) ? d : Infinity); if (bad.length < 8) bad.push(`${name}: ${a} against the app's ${b}`); }
  };
  same('TURN_ZONE.radii', TURN_ZONE.radii, app.TURN_ZONE.radii);
  same('TURN_ZONE.depth', TURN_ZONE.depth, app.TURN_ZONE.depth);
  same('TURN_REACH.depth', TURN_REACH.depth, app.TURN_REACH.depth);
  const dists = [];
  for (let i = 0; i <= 400; i++) dists.push((1.2 * i) / 400);
  const zones = [0, 0.01, 0.03005, 0.084, 0.2, 0.3378, 1], reaches = [0, 0.05, 0.10905, 0.37760, 0.50665, 0.7];
  for (const z of zones) for (const dist of dists) for (const back of [0, 1, false, true]) {
    same(`turnShare(${dist}, ${z}, ${back})`, turnShare(dist, z, back), app.turnShare(dist, z, back));
  }
  for (const R of reaches) for (const dist of dists) same(`turnVis(${dist}, ${R})`, turnVis(dist, R), app.turnVis(dist, R));
  // the shader's mark is the same as turnShare and turnVis wherever the zone or the reach is set
  for (const z of zones) for (const R of reaches) for (const dist of dists.filter((_, i) => i % 8 === 0)) for (const back of [0, 1]) {
    if (z <= 0 && R <= 0) continue;
    const m = shaderMark(dist, back, z, R);
    same(`shaderMark a(${dist}, ${z})`, m.a, app.turnShare(dist, z, back));
    same(`shaderMark v(${dist}, ${R})`, m.v, R > 0 ? app.turnVis(dist, R) : 0);
  }
  // turnOverOf on random inks (a fixed stream, so the check is the same every time)
  let s = 12345;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let k = 0; k < 3000; k++) {
    const ya = rnd(), fa = rnd(), y = [rnd() * ya, rnd() * ya, rnd() * ya, ya], f = [rnd() * fa, rnd() * fa, rnd() * fa, fa];
    const a = rnd(), v = rnd(), g = k % 5 === 0 ? 1 : rnd();
    const p = turnOverOf(y, f, a, v, g), q = app.turnOverOf(y, f, a, v, g);
    for (let i = 0; i < 4; i++) same(`turnOverOf #${k}[${i}]`, p[i], q[i]);
    if (k < 500) { const p1 = turnOverOf(y, f, a, v), q1 = app.turnOverOf(y, f, a, v); for (let i = 0; i < 4; i++) same(`turnOverOf (g default) #${k}[${i}]`, p1[i], q1[i]); }
  }
  for (const depth of [0, 0.1454, 0.50346, 0.62458, 0.67554, 2]) {
    for (const radius of [0, 0.01748, 0.02003, 0.0483, 0.056, 0.3]) for (const scale of [undefined, 0.5, 1, 2]) {
      const seams = { depth };
      const z1 = scale === undefined ? turnZone(seams, radius) : turnZone(seams, radius, scale);
      const z2 = scale === undefined ? app.turnZone(seams, radius) : app.turnZone(seams, radius, scale);
      same(`turnZone(${depth}, ${radius}, ${scale})`, z1, z2);
      for (const zone of [0, z1, 0.084, 1]) {
        same(`turnReach(${depth}, ${zone}, ${scale})`, scale === undefined ? turnReach(seams, zone) : turnReach(seams, zone, scale), scale === undefined ? app.turnReach(seams, zone) : app.turnReach(seams, zone, scale));
      }
    }
    same('turnZone(null)', turnZone(null, 0.056), app.turnZone(null, 0.056));
    same('turnReach(null)', turnReach(null, 0.084), app.turnReach(null, 0.084));
  }
  // the shader's text: the mark's two numbers and turnOver are what the copies above say
  try {
    const gl = await import(base + 'fluid-turn-gl.js');
    const common = await import(base + 'fluid-shaders-common.js');
    const flat = (t) => t.replace(/\s+/g, ' ');
    const mask = flat(gl.TURN_MASK_FS), over = flat(common.TURN_OVER_GLSL);
    const want = [
      [mask, 'float x = uZone > 0.0 ? clamp(near / uZone, 0.0, 1.0) : 1.0, r = 0.5 * x * (3.0 - x * x);'],
      [mask, 'float far = uReach > 0.0 ? clamp(near / uReach, 0.0, 1.0) : 1.0;'],
      [mask, 'o = vec4(0.5 + (back > 0.5 ? 0.5 : -0.5) * r, 1.0 - far * far * (3.0 - 2.0 * far), 0.0, 1.0);'],
      [over, 'return (1.0 - a) * (y + v * f * (1.0 - ya)) + a * (f + mix(1.0, v, g) * y * (1.0 - fa));'],
    ];
    for (const [text, line] of want) { cases++; if (!text.includes(line)) { worst = Infinity; bad.push(`the shader no longer says: ${line}`); } }
  } catch (e) {
    bad.push(`the shader modules could not be read: ${e.message}`);
  }
  // BAND.edge is not exported: read it from the source text
  try {
    const fs = await import('node:fs');
    const text = fs.readFileSync(new URL(base + 'fluid-turn-gl.js'), 'utf8');
    const m = /const BAND = \{ edge: ([0-9.]+),/.exec(text);
    cases++;
    if (!m || Number(m[1]) !== FLOW_EDGE) { worst = Infinity; bad.push(`BAND.edge in fluid-turn-gl.js is ${m ? m[1] : 'not found'}, not ${FLOW_EDGE}`); }
    if (!text.includes('float turnWeight(vec2 uv) { return smoothstep(0.5, uEdge, turnShare(uv)) * uGain; }')) { worst = Infinity; bad.push('turnWeight is no longer smoothstep(0.5, uEdge, a) · gain'); }
  } catch (e) {
    bad.push(`fluid-turn-gl.js could not be read: ${e.message}`);
  }
  // 442 t2.0.r0, worked out by the real code: its depth, its nozzles' radius, its zone and reach
  try {
    const { makeModel } = await import(base + 'model.js');
    const { buildFluidDomain, tcSigOf } = await import(base + 'fluid-domain.js');
    const { tcSet, tcClear, tcParse } = await import(base + 'tc-store.js');
    const { buildJets } = await import(base + 'jets.js');
    const m = makeModel(PIECE_442.sig);
    tcClear();
    tcSet({ ...tcParse(PIECE_442.tc), sig: tcSigOf(m) });
    const d = buildFluidDomain(m), turn = app.turnFor(d), js = buildJets(m, d), radius = js && js.radius > 0 ? js.radius : 0;
    const s0 = app.turnSeams(turn, 0), zone = app.turnZone(s0, radius), reach = app.turnReach(s0, zone);
    tcClear();
    same('442 depth', PIECE_442.depth, s0.depth, 1e-12);
    same('442 nozzle radius', PIECE_442.radius, radius, 1e-12);
    same('442 zone', ZONE_442, zone, 1e-12);
    same('442 reach', REACH_442, reach, 1e-12);
    lines.push(`442 ${PIECE_442.tc} by the real code: depth ${s0.depth}, nozzle radius ${radius}, zone ${zone}, reach ${reach}`);
  } catch (e) {
    bad.push(`442 could not be laid out by the real code: ${e.message}`);
  }
  const ok = bad.length === 0;
  lines.unshift(`seam-core against src/tc-turn.js and the shaders: ${cases} cases, ${ok ? 'all equal' : `${bad.length}+ differ`} (largest difference ${worst})`);
  for (const b of bad) lines.push('  ' + b);
  const n = seamNumbers();
  const own = [
    ['on the seam, a = ½, v = 1', n.onSeam.map((x) => +x.toFixed(4)).join(' '), '0.3775 0.31 0.44 0.8'],
    ['the film’s flow is whole from (zones)', n.flowWholeZones.toFixed(4), '0.6084'],
    ['swap gap at g = 1 below 1e-15', String(n.swapAt1 < 1e-15), 'true'],
  ];
  for (const [name, got, want] of own) { cases++; const good = got === want; if (!good) bad.push(`${name}: ${got}, not ${want}`); lines.push(`  ${good ? 'ok  ' : 'FAIL'} ${name}: ${got}`); }
  return { ok: bad.length === 0, cases, worst, lines };
}
