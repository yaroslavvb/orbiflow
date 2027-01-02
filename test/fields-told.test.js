// fields-told.test.js — what the painter of the Waves (src/fields-gl.js) tells the card for a picture, on a stand-in card that keeps every number it is given: all that the picture's text asks for, as the set has it (src/fields.js, pictureOf), and the
// rows of the walls. One painter is led from one surface, law, equation and hour of the day to the next, as a visit leads it. test/fields-picture.test.js holds what the text makes of the numbers, and hands them to it by itself.
//
// A reader's test of Fri 1 Jan 2027, of "fix so that things are faster, reduce skips": the walls are told only when the piece is another one. With them told once for good, or with the night's inks told by day, each unit file that runs the painter
// passed, for none looked at what it says.
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix, tcPlanOn, tcSigOf } from '../src/fluid-domain.js';
import { chartGeom } from '../src/chart.js';
import { sphereChartGeom } from '../src/sphere-chart.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { MAX_FLUID_WALLS } from '../src/domain-capacity.js';
import { wallFours } from '../src/field-piece.js';
import { FIELD_FS } from '../src/field-shaders.js';
import { PLACE } from '../src/pixel-place.js';
import { buildFields, carryFields, pictureOf } from '../src/fields.js';
import { createFieldsGL } from '../src/fields-gl.js';
import { createProxyMockGl, uniformNamesOf } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';

afterEach(() => tcClear());

const W = 800, H = 600, TAU = 2 * Math.PI;
/** A card that draws nothing and keeps what it is told: `told`, the numbers of the picture's own program by their names, since it was emptied; `slot`, at which number each block of a program stands; `at(n)`, what lies in the rows that are bound there. */
function card() {
  const gl = createProxyMockGl(), told = {}, slots = new Map(), base = {}, lies = new Map();
  let bound = null, isPicture = false;
  const keep = (where, v) => { if (where && isPicture) told[where.name] = v; };
  Object.assign(gl, {
    shaderSource: (sh, src) => { sh.uniforms = uniformNamesOf(src); sh.src = src; },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...(p.uniforms ?? []), ...sh.uniforms])]; p.src = (p.src ?? '') + sh.src; },
    useProgram: (p) => { isPicture = !!p && /vec4 shown\(/.test(p.src); },
    getUniformBlockIndex: (_, name) => name, uniformBlockBinding: (p, name, n) => { if (/vec4 shown\(/.test(p.src)) slots.set(name, n); },
    bindBuffer: (_, b) => { bound = b; }, bindBufferBase: (_, n, b) => { bound = b; base[n] = b; }, bufferSubData: (_, from, data) => { assert.equal(from, 0); lies.set(bound, Array.from(data)); },
  });
  for (const [name, many] of [['uniform1i', 0], ['uniform1f', 0], ['uniform2f', 2], ['uniform2i', 2], ['uniform3f', 3], ['uniform3i', 3], ['uniform4f', 4], ['uniform4i', 4]]) gl[name] = (where, ...v) => keep(where, many ? v : v[0]);
  for (const name of ['uniform2fv', 'uniform3fv', 'uniform3iv', 'uniform4fv', 'uniform4iv']) gl[name] = (where, v) => keep(where, Array.from(v));
  gl.uniformMatrix3fv = (where, _, v) => keep(where, Array.from(v));
  return { gl, told, slot: (name) => slots.get(name), at: (n) => lies.get(base[n]) };
}
const DOC = { createElement: () => ({ style: {}, setAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? DOC.gl : null) }) };
/** What a text asks for by itself: not the place of a pixel, which every print of its kind is told (pixel-print.js). */
const asks = (kind) => { const place = new Set([...uniformNamesOf(PLACE[kind].told), 'uDark', 'uDpr', 'uSize', 'uInvPxScale', 'uCenter', 'uRpx', 'uWallCount', ...(kind === 'E' ? [] : ['uRound'])]); return uniformNamesOf(FIELD_FS[kind]).filter((name) => !place.has(name)); };

test('for every picture the card is told all that its text asks for, as the set has it at that moment and by that light, and the walls of the piece that it has now: on one painter that goes from surface to surface, law to law and day to night', () => {
  const { gl, told, slot, at } = card(), swap = swapGlobals({ document: DOC }); DOC.gl = gl;
  try {
    const waves = createFieldsGL({ parentElement: { insertBefore() {} } });
    assert.ok(waves.setVisible(true));
    for (const [sig, law, equation, dark] of [['632', '', 'crystal', true], ['632', '', 'crystal', false], ['4*2', 'g0.1_c3', 'pool', true], ['*442', 'c2.1.1.1_t2.r0.r0.r0', 'spirals', false], ['332', '', 'storm', true], ['*432', 't2.1.1.1', 'pool', false], ['6*32', 'c2.1.1.0', 'crystal', true],
      ['3333', 't3.1.1.1', 'quantum', false], ['oo', '', 'pool', true], ['*ii', 'c2.1.1_t2.r0.r0', 'crystal', false], ['5.', '', 'spirals', true], ['632', 'g0.2_c6.1.2', 'crystal', false], ['632', '', 'crystal', true]]) {
      const says = `${equation} on ${sig} ${law || 'without a law'}, ${dark ? 'by night' : 'by day'}`, m = makeModel(parseSignature(sig)), domain = baseFluidDomain(m); tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(m) });
      const tc = law ? tcPlanOn(m, domain)?.tc : null, set = carryFields(null, buildFields(m, domain, tc, { equation, size: 1, shape: null })), P = set.piece, kind = P.kind, clock = 0.3 * set.period; set.model = m; assert.ok(!law || tc, says);
      const view = kind === 'H' ? { chart: 'disc', geom: chartGeom('disc', W, H) } : kind === 'S' ? { chart: 'globe', sphereGeom: sphereChartGeom('globe', W, H) } : { chart: 'plane', cx: W / 2, cy: H / 2, Rpx: 280, scaleE: 120 };
      for (const name of Object.keys(told)) delete told[name];
      assert.equal(waves.render({ W, H, dpr: 1, dark, set, domain, picToDom: picToDomMatrix(m, domain), view, tier: 0, clock }), true, `${says}: ${waves.stats().failed || 'drawn'}`);
      for (const name of asks(kind)) assert.ok(name in told, `${says}: ${name} is not told`);
      for (const [name, v] of Object.entries(pictureOf(set, dark))) { const flat = [v].flat(2); assert.deepEqual([told[name]].flat().slice(0, flat.length), flat, `${says}: ${name}`); }
      assert.deepEqual(told.uPhase, [Math.cos(0.3 * TAU), Math.sin(0.3 * TAU)], says);
      // (each block has a number of its own, and there lie the walls of this piece, in both in the same order: the one tells which wall a place is beyond, and the other the way back over it)
      assert.deepEqual([slot('WallBlock') ?? 0, slot('FourBlock')], [0, 1], says);
      assert.deepEqual(at(1), Array.from(wallFours(P)), `${says}: the walls by fours`);
      assert.equal(told.uWallCount, P.walls.length); P.walls.forEach(({ w, gInv, vi }, i) => assert.deepEqual([at(0).slice(4 * i, 4 * i + 3), at(0).slice(4 * (2 * MAX_FLUID_WALLS + i), 4 * (2 * MAX_FLUID_WALLS + i) + 4)], [Array.from(new Float32Array(w)), Array.from(new Float32Array([gInv[1], gInv[4], gInv[7], vi]))], `${says}: wall ${i}`));
    }
  } finally { swap.restore(); }
});
