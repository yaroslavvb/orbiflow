// window-ink-tiles.test.js: the finer window's ink is laid by tiles, and a tile that lies over a wall of the piece names the copies that come near it, as every other does (fluid-hyp-zoom-shaders.js, vAll). Until
// Sun 27 Dec 2026 its texels asked every copy there is, and in his default view under Play, where the window comes and goes, that one pass was the dearest of a picture (his note of that day, 20:29: "a significant
// number of hitches"). What a tile leaves out must be ink that has no weight on any of its texels: the program's own text is run here for a texel with the tile's list and with all of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { nearbySplatCopies } from '../src/fluid-domain-copies.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { packHypWallBuf } from '../src/fluid-gl-programs.js';
import '../src/fluid-gl.js';   // (the flags that the tiles go by)
import { HYP_ZOOM_INK_SHADERS } from '../src/fluid-hyp-zoom-gl.js';
import { createFluidInk, INK_COPIES, INK_INKS, INK_TILE } from '../src/fluid-gl-ink.js';
import { inkHome } from '../src/color-sym.js';
import { shader } from './_glsl-card.js';

/** (the helper knows no unsigned numbers: a list of 255s is a row of -1) */
const plainInts = (t) => t.replace(/0xffffffffu/g, '-1').replace(/uvec4/g, 'ivec4').replace(/\buint\b/g, 'int').replace(/\b(\d+)u\b/g, '$1');
const corner = shader(plainInts(HYP_ZOOM_INK_SHADERS.HYP_ZOOM_INK_VS)), texel = shader(plainInts(HYP_ZOOM_INK_SHADERS.HYP_ZOOM_INK_FS));
const fours = (f, at, n) => Array.from({ length: n }, (_, i) => Array.from(f.subarray(at + 4 * i, at + 4 * i + 4)));
const boost = (d, th) => { const [c, s, h, z] = [Math.cos(th), Math.sin(th), Math.cosh(d), Math.sinh(d)]; return [1 + (h - 1) * c * c, (h - 1) * c * s, z * c, (h - 1) * c * s, 1 + (h - 1) * s * s, z * s, z * c, z * s, h]; };

/** The piece of `sig`, its walls as the card has them, and the ink of a step `t` seconds in. */
function pieceOf(sig, tc) {
  tcSetRetryMs(0); tcClear();
  const m = makeModel(parseSignature(sig)); if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(m) });
  const d = buildFluidDomain(m); assert.equal(!!d.tc, !!tc, `${sig} takes ${tc}`);
  const set = buildJets(m, d), rows = new Float32Array(4 * MAX_FLUID_WALLS * 4), { count, inradiusCosh } = packHypWallBuf(d.walls, MAX_FLUID_WALLS, 4 * MAX_FLUID_WALLS, rows), sent = [];
  const gl = { UNIFORM_BUFFER: 1, DYNAMIC_DRAW: 2, createBuffer: () => ({}), bindBuffer() {}, bufferData() {}, bindBufferBase() {}, bufferSubData: (_t, _at, data) => sent.push(data.slice()) }, ink = createFluidInk(gl);
  return {
    d, walls: { uWallTex: ([x, y]) => Array.from(rows.subarray(4 * (MAX_FLUID_WALLS * y + x), 4 * (MAX_FLUID_WALLS * y + x) + 4)), uWallCount: count, uInradiusCosh: inradiusCosh, uMaxFoldSteps: 40, uColorSym: 0, uInkFrom: d.colorSym ? inkHome(d.colorSym) : [0, 1, 2] },
    stepInk(t, least) { return this.inkOf(jetPackets(set, t, 1 / 60), least); },
    inkOf(queue, least) { sent.length = 0; ink.pack(queue, d, { least }); return Array.from({ length: ink.count() }, (_, i) => { ink.upload(i); const f = sent.pop(); return { uInkCount: ink.copiesOf(i), uInkAt: fours(f, 0, INK_COPIES), uInkCol: fours(f, 4 * INK_COPIES, INK_INKS), uInkHow: fours(f, 4 * (INK_COPIES + INK_INKS), INK_INKS) }; }); },
  };
}

/** A spot of ink beside each corner that the walls of the piece make with one another, laid with all its copies as a brush lays it. */
function besideCorners(P, r) {
  const out = [];
  for (const a of P.d.walls) for (const b of P.d.walls) {
    // (where the two walls' lines meet: the place as far from the middle as from both of its images, if it is one)
    const u = [a.w[0], a.w[1], a.w[2] - 1], v = [b.w[0], b.w[1], b.w[2] - 1], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], -(u[0] * v[1] - u[1] * v[0])], n = c[2] * c[2] - c[0] * c[0] - c[1] * c[1];
    if (a === b || !(n > 1e-6)) continue;
    const s = Math.sign(c[2]) / Math.sqrt(n), z = [c[0] * s * 0.97, c[1] * s * 0.97], q = [z[0], z[1], Math.hypot(1, z[0], z[1])];
    if (P.d.walls.every(({ w }) => q[2] * w[2] - q[0] * w[0] - q[1] * w[1] > q[2] - 1e-9)) out.push({ kind: 'H', copies: nearbySplatCopies(P.d, q, [0, 0], r), color: [0.4, 0.6, 0.8], radius: r, dyeRadius: r });
  }
  return out;
}

test('a tile of the finer window over a wall names every copy with weight on its texels, and those that are left with no copy have no ink', () => {
  const still = Object.assign(() => [0, 0, 0, 1], { size: [160, 160] }); let inked = 0, most = 0;
  // (his view, as its window lies: 1536 texels a side, out to 0.92 of the disc; one without colors and times; a genus two; a funnel; a corner of order seven; and the half-plane's window and the band's. `every`: so many tiles apart)
  for (const [sig, tc, mode, center, half, side, every] of [
    ['*642', 'c2.0.0.1_t2.0.0.1', 0, [0, 0], [0.92, 0.92], 1536, 19], ['*642', 'c2.0.0.1_t2.0.0.1', 0, [0.1, -0.05], [0.42, 0.42], 288, 1], ['*642', '', 0, [0, 0], [0.5, 0.5], 192, 1], ['3333', '', 0, [0.2, 0.1], [0.5, 0.35], 192, 1], ['oo', '', 0, [0, 0], [0.794, 0.794], 1280, 19],
    ['22f', '', 0, [-0.1, 0.2], [0.6, 0.6], 192, 1], ['237', '', 0, [0, 0], [0.4, 0.4], 192, 1], ['*237', '', 0, [0, 0], [0.6, 0.6], 768, 7], ['3333', '', 1, [0.1, 1.2], [0.8, 0.8], 192, 1], ['*642', '', 2, [0, 0.1], [0.9, 0.9], 192, 1],
  ]) {
    const P = pieceOf(sig, tc), M = boost(0.35, 0.8), cam = [0, 1, 2].map((c) => [0, 1, 2].map((r) => M[3 * r + c])), across = side / INK_TILE, own = { all: 0, listed: 0, empty: 0 }, what = `${sig} ${tc}, chart ${mode}, ${side} texels`;
    for (const draw of [...P.stepInk(0.7, 0.004), ...P.inkOf(besideCorners(P, 0.05), 0.004)]) {
      const u = { ...P.walls, ...draw, uMNow: cam, uRes: side, uRes2: [side, side], uWinMode: mode, uWinCenter: center, uWinHalf: half, uInkFlow: still, uInkGap: 0, uInkLate: 1 };
      corner.set(u); texel.set(u);
      for (let tile = 0; tile < across * across; tile += every) {
        const v = corner.run({ gl_VertexID: 6 * tile + 2 }), isGone = v.gl_Position[0] === 2;
        if (v.vAll === 0) continue;
        if (v.vAll === 1) { own.all++; continue; }
        own[isGone ? 'empty' : 'listed']++;
        // (its corners, its middle, and between)
        for (const [i, j] of [[0, 0], [15, 0], [0, 15], [15, 15], [7, 8], [3, 11], [12, 4]]) {
          const at = { gl_FragCoord: [INK_TILE * (tile % across) + i + 0.5, INK_TILE * Math.floor(tile / across) + j + 0.5, 0, 1], vHome: v.vHome, vInk: v.vInk, vList: v.vList }, whole = texel.run({ ...at, vAll: 1 }).o, got = isGone ? [0, 0, 0, 0] : texel.run({ ...at, vAll: 2 }).o;
          assert.deepEqual(got, whole, `${what}, tile ${tile}, texel ${i},${j}: ${isGone ? 'not drawn' : 'by its list'}`);
          if (whole[3] > 0.01) { inked++; most = Math.max(most, whole[3]); }
        }
      }
    }
    assert.ok(own.listed + own.empty > 20, `${what}: ${JSON.stringify(own)}`);
  }
  assert.ok(inked > 300 && most > 0.2, `${inked} of the texels had ink, ${most} at the most`);
  tcClear(); tcSetRetryMs(400);
});
