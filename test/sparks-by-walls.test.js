// sparks-by-walls.test.js — a spark or a speck of the Jets that stands by a wall of the piece is whole.
//
// His note of Sun 20 Dec 2026, 12:03, of 3333 at 2.2 times: "while zoomed in, and there's still... some things look
// pixelated". The light of the sparks and of the specks is drawn on the piece's own picture, and every copy on the screen reads
// that. A star that stood by a wall was drawn on its own side alone, so on the screen it was cut along the wall, with the stairs
// of the pixels for a side: with some twenty specks to a piece there was one so at nearly every moment. Now a particle is
// drawn once more where its image over the wall stands (SPARK_DRAW_VS, imageAt).
//
// Here the two programs run as the card has them (_glsl-card.js), for one star at a time that stands by a wall, and the light
// they lay at places of the piece is held to that of the whole pattern: the nearest of all the star's copies.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, foldPoint, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { packDomainWalls } from '../src/domain-bake.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { SPARK_SHADERS, SPARK_N, SPARK_EMITTERS } from '../src/fluid-gl.js';
import { twistRgb, turnInk, inkOfCode } from '../src/color-sym.js';
import { sheetsOf } from '../src/tc-inks.js';
import { acrossOf, onSheet, offSheet } from '../src/fluid-sheets.js';
import { shader } from './_glsl-card.js';

const RES = 1024;
let seed = 0;
const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const onH = (z) => { const k = 1 / (1 - z[0] * z[0] - z[1] * z[1]); return [2 * z[0] * k, 2 * z[1] * k, (1 + z[0] * z[0] + z[1] * z[1]) * k]; };
const inDisc = (q) => [q[0] / (1 + q[2]), q[1] / (1 + q[2])];
const apply = (M, q) => { const x = M[0] * q[0] + M[1] * q[1] + M[2] * q[2], y = M[3] * q[0] + M[4] * q[1] + M[5] * q[2]; return [x, y, Math.hypot(1, x, y)]; };
const farH = (a, b) => { const e = [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; return 2 * Math.asinh(0.5 * Math.sqrt(Math.max(0, e[0] * e[0] + e[1] * e[1] - e[2] * e[2]))); };

/** A surface's piece, with an assignment of "Time + Color" where one is named. */
function pieceOf(sig, tc = '') {
  const m = makeModel(parseSignature(sig));
  tcClear();
  if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  return buildFluidDomain(m);
}

/** What the engine tells the two programs of the piece `d` (fluid-sparks-gl.js, drawPoints), for one speck of the radius rho. (Of the picture's RES texels the piece has as many as a square of its sheets, where it has any: fluid-sheets.js) */
function programsOf(d, rho) {
  const H = d.kind === 'H', across = acrossOf(sheetsOf(d)), [hx, hy] = H ? d.domHalf.map((x) => across * x) : [0, 0];
  let [ta, tb, tc, td] = [(2 * hx) / RES, 0, 0, (2 * hy) / RES];
  if (!H) [ta, tb, tc, td] = [d.e1[0] / RES, d.e1[1] / RES, d.e2[0] / RES, d.e2[1] / RES];
  const det = Math.abs(ta * td - tb * tc), s = 0.5 * (ta * ta + tb * tb + tc * tc + td * td), sigma = Math.sqrt(s - Math.sqrt(Math.max(0, s * s - det * det)));
  const four = (f, from) => Array.from({ length: MAX_FLUID_WALLS }, (_, i) => Array.from(f.subarray(4 * (from * MAX_FLUID_WALLS + i), 4 * (from * MAX_FLUID_WALLS + i) + 4)));
  const walls = H ? packDomainWalls(d).buf : null, syms = d.syms || [{ M: [1, 0, 0, 1], t: [0, 0] }], basis = d.colorSym?.basis;
  const cols = (m) => [0, 1, 2].map((c) => [...m.slice(3 * c, 3 * c + 3)]);
  const said = {
    uMode: H ? 0 : 1, uRes: RES, uMany: 1, uSpeckFrom: SPARK_N, uFirst: SPARK_N, uDomCenter: H ? d.domCenter : [0, 0], uDomHalf: [hx, hy], uSheets: sheetsOf(d), uSigma: sigma, uTexel: [ta, tb, tc, td],
    uScale: 1, uGain: 1, uSpecks: 1, uSpeckLife: 40, uSpeckHalo: 0, uSpeckRad: rho, uTime: 0, uRosette: d.rosette ? [0.5 * d.rosette.rim, 0.5 * d.rosette.fade, 0.03] : [0, 0, 0], uFrieze: d.frieze ? 1 : 0,
    uSymCount: syms.length, uSymM: syms.map((y) => [...y.M]), uSymT: syms.map((y) => [...y.t]), uTint: Array.from({ length: SPARK_EMITTERS }, () => [1, 1, 1, 1]), uRad: new Array(SPARK_EMITTERS).fill(rho), uLife: 1,
    ...(walls ? { uWallW: four(walls, 0), uWallInv0: four(walls, 1), uWallInv1: four(walls, 2), uWallInv2: four(walls, 3) } : null),
    uColorSym: H && basis ? d.colorSym.mode : 0, ...(H && basis ? { uInk: cols(basis.M), uInkInv: cols(basis.Minv) } : null),
  };
  const vs = shader(SPARK_SHADERS.SPARK_DRAW_VS), fs = shader(SPARK_SHADERS.SPARK_DRAW_FS);
  vs.set(said); fs.set(said);
  return { vs, fs, images: H ? 1 + d.walls.length : 4 * syms.length };
}

/** The squares that a star at uv is drawn as: where each one's middle is, how far it reaches (in texels), and what its corners hand on. */
function squaresOf({ vs, images }, uv, tint = [1, 1, 1]) {
  vs.set({ uState: () => [uv[0], uv[1], 10, 0], uSpeckTint: [...tint, 1] });
  const out = [];
  for (let i = 0; i < images; i++) {
    const at = [0, 2].map((c) => vs.run({ gl_VertexID: 6 * i + c }));
    if (at[0].gl_Position[0] === 2) continue;
    const uvOf = (v) => [0.5 * (v.gl_Position[0] + 1), 0.5 * (v.gl_Position[1] + 1)], a = uvOf(at[0]), b = uvOf(at[1]);
    out.push({ image: i, at: [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1])], reach: 0.5 * RES * (b[0] - a[0]), corner: at[0], half: at[1].vAt[0] });
  }
  return out;
}
/** The light that the squares lay at the texel (in uv) `p`: the greatest of them, as the card's blending has it. */
function lightAt({ fs }, squares, p) {
  let best = [0, 0, 0, 0];
  for (const s of squares) {
    const x = (p[0] - s.at[0]) * RES, y = (p[1] - s.at[1]) * RES;
    if (Math.abs(x) > s.reach || Math.abs(y) > s.reach) continue;
    const o = fs.run({ gl_FragCoord: [p[0] * RES, p[1] * RES, 0, 1], vCol: s.corner.vCol, vInvRho: s.corner.vInvRho, vWhole: s.corner.vWhole, vAt: [x, y], vOn: s.corner.vOn })?.o;
    if (o) best = best.map((v, i) => Math.max(v, o[i]));
  }
  return best;
}

const HYPERBOLIC = [['3333'], ['732'], ['2223'], ['23∞'], ['642'], ['oo'], ['o2'], ['4∗3'], ['2∗32'], ['3∗3'], ['22×'], ['∗642'], ['∗3333'], ['344', 'c4.2.2'], ['3∗4', 'c2.1.0']];
const FLAT = [['632'], ['442'], ['333'], ['2222'], ['o'], ['××'], ['∗632'], ['4∗2'], ['22∗'], ['∞∞'], ['22∞'], ['2∗∞'], ['5•'], ['632', 't6.1.2'], ['2222', 't2.r0.r1.0']];

test('a star by a wall is whole on both sides of it, on every kind of piece', () => {
  tcSetRetryMs(0);
  try {
    let stars = 0, cut = 0, looked = 0, corners = 0;
    for (const [sig, tc] of [...HYPERBOLIC, ...FLAT]) {
      const d = pieceOf(sig, tc), name = `${sig} ${tc || ''}`.trim(), H = d.kind === 'H';
      assert.equal(!!d.tc, !!tc, `${name}: the assignment`);
      seed = 11;
      // (a glint's ring, the largest that is drawn: four times a speck's radius)
      const rho = 0.045, P = programsOf(d, rho), size = 0.8;
      let mine = 0;
      for (let tries = 0; tries < 4000 && mine < 12; tries++) {
        // a star of the piece that stands nearer to a wall than it is wide
        let uv = [rnd(), rnd()], near;
        if (H) {
          const z = [0, 1].map((i) => d.domCenter[i] + (2 * uv[i] - 1) * d.domHalf[i]);
          if (z[0] * z[0] + z[1] * z[1] > 0.6) continue;
          const q = foldPoint(d, onH(z)).q;
          near = d.walls.filter(({ w, flip }) => !flip && Math.asinh((q[2] * w[2] - q[0] * w[0] - q[1] * w[1] - q[2]) / Math.sqrt(2 * (w[2] - 1))) < 0.6 * size * rho);
          uv = inDisc(q).map((v, i) => (v - d.domCenter[i]) / (2 * d.domHalf[i]) + 0.5);
          if (d.walls.every((w) => w.flip)) near = [1];
        } else {
          if (d.frieze && (uv[1] < 0.2 || uv[1] > 0.8)) continue;
          if (d.rosette && Math.hypot(uv[0] - 0.5, uv[1] - 0.5) > 0.3) continue;
          near = [1];
        }
        if (!near.length) continue;
        mine++; stars++;
        const squares = squaresOf(P, uv), first = squares.filter((s) => s.image === 0);
        assert.equal(first.length, 1, `${name}: the star itself`);
        // all its copies about the piece: over one wall, and over two
        const q0 = H ? onH([0, 1].map((i) => d.domCenter[i] + (2 * uv[i] - 1) * d.domHalf[i])) : null, once = [], twice = [];
        if (H) for (const a of d.walls) { const qa = apply(a.gInv, q0); once.push(qa); for (const b of d.walls) twice.push(apply(b.gInv, qa)); }
        const flat = H ? null : (d.syms || [{ M: [1, 0, 0, 1], t: [0, 0] }]).flatMap(({ M, t }) => { const u = M[0] * uv[0] + M[1] * uv[1] + t[0], v = M[2] * uv[0] + M[3] * uv[1] + t[1], out = []; for (let i = -2; i <= 2; i++) for (let j = d.frieze || d.rosette ? 0 : -2; j <= (d.frieze || d.rosette ? 0 : 2); j++) out.push([u - Math.floor(u) + i, d.frieze ? v : v - Math.floor(v) + j]); return out; });
        for (let n = 0; n < 40; n++) {
          // a place of the piece about the star, or about where it is seen across the wall
          let p, truth, corner = false;
          if (H) {
            const from = n % 2 ? once[Math.floor(rnd() * once.length)] : q0, z0 = inDisc(from), r = 0.5 * rho * (1 - z0[0] * z0[0] - z0[1] * z0[1]) * Math.sqrt(rnd()), a = 2 * Math.PI * rnd();
            const q = onH([z0[0] + r * Math.cos(a), z0[1] + r * Math.sin(a)]);
            if (foldPoint(d, q).steps) continue;
            p = inDisc(q).map((v, i) => (v - d.domCenter[i]) / (2 * d.domHalf[i]) + 0.5);
            const one = Math.min(farH(q, q0), ...once.map((x) => farH(q, x))), two = Math.min(...twice.map((x) => farH(q, x)));
            corner = two < one - 1e-6;
            truth = Math.min(one, two);
          } else {
            const from = flat[Math.floor(rnd() * flat.length)], e = [rnd() - 0.5, rnd() - 0.5].map((v) => 2 * v * rho);
            p = [from[0] + d.inv[0] * e[0] + d.inv[1] * e[1], from[1] + d.inv[2] * e[0] + d.inv[3] * e[1]];
            if (!(p[0] >= 0 && p[0] < 1 && p[1] >= 0 && p[1] < 1) || (d.rosette && Math.hypot(p[0] - 0.5, p[1] - 0.5) > 0.45)) continue;
            truth = Math.min(...flat.map((x) => { const u = p[0] - x[0], v = p[1] - x[1]; return Math.hypot(u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]); }));
          }
          // (where four pieces meet at one corner the star of the one across is not drawn on this: a sliver, seldom)
          if (corner) { corners++; continue; }
          looked++;
          const want = 1 - smooth(0.66, 1, truth / (size * rho)), got = lightAt(P, squares, p)[3], alone = lightAt(P, first, p)[3];
          // (a square's own texels are as long everywhere, and the disc's are shorter on its far side: a hundredth or two of the radius)
          const slack = H ? 0.16 : 0.01;
          assert.ok(Math.abs(got - want) <= slack, `${name}: at ${p.map((v) => v.toFixed(4))}, ${(truth / (size * rho)).toFixed(3)} radii from the nearest copy: ${got.toFixed(3)} for ${want.toFixed(3)}`);
          if (want - alone > 0.5) cut++;
        }
      }
      assert.equal(mine, 12, `${name}: ${mine} stars`);
    }
    assert.ok(stars >= 300 && looked > 2500, `${stars} stars, ${looked} places`);
    // (the test's own worth: drawn on its own side alone, as until 26 Dec, a star lacks half of its light or more at two hundred of these places)
    assert.ok(cut > 150, `${cut} places dark without the images`);
    assert.ok(corners < 0.02 * looked, `${corners} corners`);
  } finally { tcClear(); tcSetRetryMs(400); }
});

test('over a wall that changes the inks a spark has the colour that its copy has there', () => {
  const d = pieceOf('∗238c'), c = d.colorSym;
  assert.ok(c && d.walls.some((w) => w.colorSwap) && d.walls.some((w) => !w.colorSwap), 'a surface whose mirrors change the inks, and some do not');
  const P = programsOf(d, 0.02), tint = [0.9, 0.4, 0.2];
  let seen = 0;
  d.walls.forEach((wall, i) => {
    // a star a hair inside this wall: the middle of the piece moved to the wall's own middle, and back by a little
    const w = wall.w, half = Math.acosh(w[2]) / 2, way = Math.hypot(w[0], w[1]), t = Math.tanh((half - 0.004) / 2), z = [t * w[0] / way, t * w[1] / way], q = onH(z);
    if (foldPoint(d, q).steps) return;
    const uv = z.map((v, k) => (v - d.domCenter[k]) / (2 * d.domHalf[k]) + 0.5), over = squaresOf(P, uv, tint).find((s) => s.image === i + 1);
    assert.ok(over, `the image over the wall ${i}`);
    const perm = wall.colorSwap === 1 ? [1, 0, 2] : wall.colorSwap === 2 ? [0, 2, 1] : [0, 1, 2], want = twistRgb(tint, perm, c.basis), got = over.corner.vCol.slice(0, 3).map((v) => v / over.corner.vCol[3]);
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(got[k] - want[k]) < 1e-3, `the wall ${i}: ${got} for ${want}`);
    seen++;
  });
  assert.ok(seen >= 2, `${seen} walls`);
});

// The colours of an assignment stand round a wheel, and the walls of the piece turn it (tc-inks.js, since Sun 27 Dec 2026). A wall that goes a third of the way on has a way back that goes a third back, where ∗238c's mirrors are each
// their own way back: so of three colours and more the half of a star that lay over a wall was in the third colour, neither the star's nor its copy's.
const TURNED = [['oo', 'c2.1.0.0.0'], ['oo', 'c3.1.0.0.0'], ['oo', 'c5.0.1.0.0'], ['o33', 'c3.1.0.0'], ['∞∞∞∞', 'c4.1.0.0'], ['o∗', 'c3.0.1.0']];
const near3 = (a, b, eps = 2e-3) => a.every((v, i) => Math.abs(v - b[i]) < eps);
/** A place a little inside the wall's own middle, `by` from it (less: past it). */
const byWall = ({ w }, by) => { const t = Math.tanh((Math.acosh(w[2]) / 2 - by) / 2), k = t / Math.hypot(w[0], w[1]); return onH([k * w[0], k * w[1]]); };

test('over a wall that turns a wheel of inks the light of a star is in the colour of the copy it falls on, whichever way the wall turns', () => {
  tcSetRetryMs(0);
  try {
    for (const [sig, tc] of TURNED) {
      const d = pieceOf(sig, tc), P = programsOf(d, 0.02), tint = [0.9, 0.4, 0.2], name = `${sig} ${tc}`;
      assert.ok(d.times && d.colorSym.mode === d.tc.n, `${name}: its walls carry the colours`);
      let seen = 0, turns = 0;
      d.walls.forEach((wall, i) => {
        const q = byWall(wall, 0.004);
        if (foldPoint(d, q).steps) return;
        const uv = inDisc(q).map((v, k) => (v - d.domCenter[k]) / (2 * d.domHalf[k]) + 0.5), over = squaresOf(P, uv, tint).find((s) => s.image === i + 1);
        if (!over) return;                                                     // (out by the rim the box of the grid ends)
        // where the light falls over the wall, a place that is the piece's own again: its copy's colours there are what the light is shown in, and that must be the star's
        const at = apply(wall.gInv, q), want = turnInk(d.colorSym, tint, foldPoint(d, at).colorPerm), got = over.corner.vCol.slice(0, 3).map((v) => v / over.corner.vCol[3]);
        assert.ok(near3(got, want), `${name}: over the wall ${i} ${got} for ${want}`);
        seen++; if (wall.colorSwap) turns++;
      });
      assert.ok(seen >= 4 && turns >= 1, `${name}: ${seen} walls, ${turns} of them in another colour`);
    }
  } finally { tcClear(); tcSetRetryMs(400); }
});

test('a spark that goes over a wall goes on in the colour that it has', () => {
  tcSetRetryMs(0);
  try {
    for (const [sig, tc] of [...TURNED, ['3333', ''], ['3333', 'c3.1.0.0']]) {
      const d = pieceOf(sig, tc), sym = d.colorSym, name = `${sig} ${tc}`, up = shader(SPARK_SHADERS.SPARK_UPDATE_FS), P = programsOf(d, 0.02), tint = [0.9, 0.4, 0.2];
      const uvOf = (q) => inDisc(q).map((v, k) => (v - d.domCenter[k]) / (2 * d.domHalf[k]) + 0.5), codeOf = (perm) => (sym ? perm[0] + sym.mode * perm[1] : 0);
      // (the table of the fold: what each texel of the ink is at home, and in whose colours; BAKE_FOLD_LUT_FS)
      const table = (ij) => { const z = [0, 1].map((k) => d.domCenter[k] + (2 * ((ij[k] + 0.5) / RES) - 1) * d.domHalf[k]), f = foldPoint(d, onH(z)); return f.steps ? [...uvOf(f.q), 0, sym ? codeOf(f.colorPerm) / 64 : 0] : [-1000, 0, 1, 0]; };
      const said = { uMode: 0, uRes: RES, uDomCenter: d.domCenter, uDomHalf: d.domHalf, uDt: 1 / 60, uLife: 5, uKickTau: 0.25, uKick: new Array(SPARK_EMITTERS).fill(0), uSpeckFrom: SPARK_N, uVelocity: () => [0, 0, 0, 0], uFoldSim: () => [1, 0, 0, 0], uFoldDye: table, uColorSym: sym ? sym.mode : 0 };
      P.vs.set({ uSpeckFrom: SPARK_N, uFirst: 0, uMany: 1, uTint: Array.from({ length: SPARK_EMITTERS }, () => [...tint, 1]), uLife: 5 });
      const shown = (state) => { P.vs.set({ uState: () => state }); const v = P.vs.run({ gl_VertexID: 0 }); return v.vCol.slice(0, 3).map((x) => x / v.vCol[3]); };
      let seen = 0;
      for (const wall of d.walls) for (const heading of [0.4, 5.9]) {
        const q = byWall(wall, -0.03), f = foldPoint(d, q), uv = uvOf(q);
        if (f.steps !== 1 || !uv.every((v) => v > 0.01 && v < 0.99)) continue;
        // a spark of the emitter 3 that has gone over the wall in this step, in its emitter's own colour, or in that of a wall that it went over before
        for (const was of sym ? [0, 1, 2 * sym.mode - 1] : [0]) {
          const before = 1024 * was + 8 * 3 + heading;
          up.set({ ...said, uState: () => [...uv, 0.5, before] });
          const s = up.run({ gl_FragCoord: [7.5, 0.5, 0, 1] }).o, look = [s[0], s[1], s[2], s[3]];
          assert.ok(Math.hypot(...uvOf(f.q).map((v, k) => v - s[k])) < 3 / RES, `${name}: it is at home`);
          assert.equal(Math.floor(s[3] / 8) % 64, 3, `${name}: it keeps its emitter`);
          assert.ok(Math.abs((s[3] % 8) - heading) < 2e-3 || Math.floor(s[3] / 8) % 128 >= 64, `${name}: and its heading, where it has one still`);
          if (!sym) { assert.ok(s[3] < 1024, `${name}: a piece without colours has none beside it`); continue; }
          const inked = turnInk(sym, tint, inkOfCode(sym, was)), now = turnInk(sym, shown(look), f.colorPerm);
          assert.ok(near3(shown([...uv, 0.5, before]), inked), `${name}: the colour that its number says`);
          assert.ok(near3(now, inked), `${name}: over the wall it is seen as ${now}, and it was ${inked}`);
        }
        seen++;
      }
      assert.ok(seen >= 6, `${name}: ${seen} places`);
    }
  } finally { tcClear(); tcSetRetryMs(400); }
});

// Where each time of "Time + Color" has a sheet of the piece's pictures to itself (src/fluid-sheets.js) what lies over a wall is a place on another sheet, and beside a square of the picture lies the next one.
test('on a piece with a sheet for each time a star by a wall is whole on the sheet that the wall leads to, and nothing of it is on any other; and a speck that goes over a wall goes on there', () => {
  tcSetRetryMs(0); let sides = 0;
  try {
    for (const [sig, tc] of [['oo', 't3.1.0.0.0'], ['ooo', 'c2.0.0.1.0.0.0.0_t2.1.0.0.0.0.0.0'], ['o33', 't4.0.1.0'], ['oi', 't8.1.0']]) {
      const d = pieceOf(sig, tc), N = sheetsOf(d), rho = 0.05, P = programsOf(d, rho), name = `${sig} ${tc}`, uvOf = (q) => inDisc(q).map((v, k) => (v - d.domCenter[k]) / (2 * d.domHalf[k]) + 0.5), up = shader(SPARK_SHADERS.SPARK_UPDATE_FS), [hx, hy] = d.domHalf.map((x) => acrossOf(N) * x);
      assert.ok(N > 1, `${name} has sheets`);
      const four = (from) => { const { buf } = packDomainWalls(d); return Array.from({ length: MAX_FLUID_WALLS }, (_, i) => Array.from(buf.subarray(4 * (from * MAX_FLUID_WALLS + i), 4 * (from * MAX_FLUID_WALLS + i) + 4))); };
      up.set({ uMode: 0, uRes: RES, uDomCenter: d.domCenter, uDomHalf: [hx, hy], uSheets: N, uColorSym: d.colorSym.mode, uDt: 1 / 60, uLife: 5, uSpeckFrom: SPARK_N, uSpecks: 40, uSpeckLife: 1e3, uVelocity: () => [0, 0, 0, 0], uFoldDye: () => [0.5, 0.5, 0, 0], uWallCount: d.walls.length, uWallW: four(0), uWallInv0: four(1), uWallInv1: four(2), uWallInv2: four(3) });
      let seen = 0, on = 0, other = 0, moved = 0;
      d.walls.forEach((wall, i) => {
        const q = byWall(wall, 0.004), past = byWall(wall, -0.004), s = i % N, uv = uvOf(q);
        if (foldPoint(d, q).steps || !uv.every((v) => v > 0.02 && v < 0.98)) return;
        const f = foldPoint(d, past, 400, [0, 0, s]), to = f.colorPerm[2], squares = squaresOf(P, onSheet(N, s, ...uv)), over = squares.find((x) => x.image === i + 1), [u, v, sheet] = over ? offSheet(N, ...over.at) : [];
        if (f.steps !== 1 || !over) return;
        assert.ok(sheet === to && Math.hypot(u - uvOf(apply(wall.gInv, q))[0], v - uvOf(apply(wall.gInv, q))[1]) < 1e-4, `${name}: over the wall ${i} it stands on the sheet ${sheet}, and the wall leads from ${s} to ${to}`);
        // (light by light: beside the star itself, and beside its image, on every sheet)
        for (let k = 0; k < N; k++) for (const [at, mine] of [[uv, s], [uvOf(f.q), to]]) {
          const light = lightAt(P, squares, onSheet(N, k, ...at))[3];
          if (k === mine) { assert.ok(light > 0.5, `${name}: the wall ${i}, on the sheet ${k}: ${light}`); on++; }
          // (the two ends of a wall may be one place of the disc on two sheets, and near one another)
          else if (!(k === s && farH(f.q, q) < 2 * rho) && !(k === to && farH(f.q, q) < 2 * rho)) { assert.equal(light, 0, `${name}: the wall ${i}, on the sheet ${k}`); other++; }
        }
        // a speck that is past the wall, on the sheet s: the next step has it at home, on the sheet that the wall leads to
        const got = offSheet(N, ...up.run({ gl_FragCoord: [SPARK_N + 3.5, 0.5, 0, 1], uState: () => [...onSheet(N, s, ...uvOf(past)), 10, 0] }).o);
        if (uvOf(past).every((x) => x > 0.01 && x < 0.99)) { assert.ok(got[2] === to && Math.hypot(got[0] - uvOf(f.q)[0], got[1] - uvOf(f.q)[1]) < 1e-3, `${name}: the speck past the wall ${i} is on ${got[2]}, and ${to} is asked`); moved++; }
        seen++;
      });
      assert.ok(seen >= 6 && on >= 12 && other >= 6 && moved >= 4, `${name}: ${seen} walls, ${on} places with light, ${other} without, ${moved} specks`);
      // (and a large star by the side of its square, whose own picture goes on over that, lays nothing on the next one)
      const large = programsOf(d, 0.4);
      for (let k = 0; k < N; k++) for (const [at, past] of [[[0.004, 0.5], [-0.004, 0.5]], [[0.996, 0.5], [1.004, 0.5]], [[0.5, 0.004], [0.5, -0.004]], [[0.5, 0.996], [0.5, 1.004]]]) {
        const squares = squaresOf(large, onSheet(N, k, ...at)).filter((x) => x.image === 0), over = onSheet(N, k, ...past); if (!squares.length || !over.every((x) => x > 0 && x < 1) || lightAt(large, squares, onSheet(N, k, ...at))[3] < 0.05) continue;
        assert.equal(lightAt(large, squares, over)[3], 0, `${name}: past the side of the sheet ${k}`); sides++;
      }
    }
    assert.ok(sides >= 8, `${sides} sides of a square with light`);
  } finally { tcClear(); tcSetRetryMs(400); }
});

test('a star smaller than a texel is drawn at a texel\'s size, and by that size over the wall too', () => {
  const d = pieceOf('3333'), P = programsOf(d, 1e-5), w = d.walls[0].w, half = Math.acosh(w[2]) / 2, way = Math.hypot(w[0], w[1]);
  // (the half of a texel inside the wall, on the surface)
  const texel = (2 * Math.min(...d.domHalf)) / RES, z = Math.tanh((half - texel) / 2), uv = [z * w[0] / way, z * w[1] / way].map((v, k) => (v - d.domCenter[k]) / (2 * d.domHalf[k]) + 0.5);
  assert.deepEqual(squaresOf(P, uv).map((s) => s.image), [0, 1]);
});

test('of the ring that the sparks are kept in the draw takes those alone that may be alive, over its seam too', () => {
  const vs = shader(SPARK_SHADERS.SPARK_DRAW_VS), asked = [];
  vs.set({ uMode: 1, uRes: RES, uSpeckFrom: SPARK_N, uFirst: SPARK_N - 2, uMany: 5, uSymM: [[1, 0, 0, 1]], uSymT: [[0, 0]], uSigma: 1, uState: (at) => { asked.push(at[0]); return [0.5, 0.5, 1e6, 0]; }, uLife: 1, uTint: Array.from({ length: SPARK_EMITTERS }, () => [1, 1, 1, 1]), uRad: new Array(SPARK_EMITTERS).fill(1) });
  for (let v = 0; v < 6 * 5; v += 6) vs.run({ gl_VertexID: v });
  assert.deepEqual(asked, [SPARK_N - 2, SPARK_N - 1, 0, 1, 2]);
  // (a program that is drawn with ahead is told nothing: no particle, and nothing is divided by it)
  assert.equal(shader(SPARK_SHADERS.SPARK_DRAW_VS).run({ gl_VertexID: 0, uState: () => [0, 0, 0, 0], uSymM: [[1, 0, 0, 1]], uSymT: [[0, 0]], uRad: [1], uTint: [[1, 1, 1, 1]] }).gl_Position.length, 4);
});
