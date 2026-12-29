// clocks-ball.test.js — the Clocks of a flat surface on Riemann's sphere, worked out at every pixel (src/clocks-ball-gl.js).
//
// His notes of Sat 12 Dec 2026 on ∗2222, from the iPad: 21:57, "I just zoomed in on Riemann sphere and, the rendering quality
// is quite bad around the edges, so maybe I need a custom solution"; 21:59, "zooming out, it just disappears sometimes, so the
// whole Riemann sphere is rendered completely dark". What the pixel reads, a cell of the plane with its scrolls in it, is held
// here to the print's own law at any place of the plane (clocks.js, clockAt), without a screen; the pixels themselves are read
// in tools/check.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, decode } from '../src/model.js';
import { baseFluidDomain, tcPlanOn, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { tcSet, tcClear, tcParse, tcInfo } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { SCROLL, buildClocks, clockAt, inScroll, alongScroll, frameAt } from '../src/clocks.js';
import { bakeScroll, edgeAt, flatCell, cellAt, frontAt, momentsOf, scaleOf, BAKE_HALF, createBallPainter } from '../src/clocks-ball-gl.js';
import { ballOf, fromAnchor } from '../src/ball-near.js';
import { softEnd, exposureSteps } from '../src/exposure.js';
import { shaderCompile } from '../src/shader-compile.js';
import { createProxyMockGl } from './_gl-mock.js';
import { made } from './support/made.js';

tcSetRetryMs(0);
function lay(model, text) {
  const m = typeof model === 'string' ? makeModel(model) : model;
  tcClear();
  if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const base = baseFluidDomain(m), grp = tcGroup(base), plan = text ? tcPlanOn(m, base) : null;
  if (text) assert.ok(plan && plan.tc, `${text}: ${tcInfo().problem}`);
  const flat = base.kind === 'E' && !base.rosette ? { e1: base.e1, e2: base.e2, inv: base.inv, frieze: !!base.frieze, stripHalf: base.stripHalf || 0 } : null;
  return buildClocks(grp, plan ? plan.tc : null, flat, !!(base.rosette || base.hasFunnel));
}
/** Places all over the plane, and some far out on it: the same on every run. */
const places = (n, far, at = [0, 0]) => Array.from({ length: n }, (_, i) => { const r = far * Math.sqrt(((i * 0.7548776662466927) % 1)), a = 2 * Math.PI * ((i * 0.5698402909980532) % 1); return [at[0] + r * Math.cos(a), at[1] + r * Math.sin(a), 1]; });

test('the scroll is baked as it is: what is inside it, how far along its band a place lies, and the cuts its fronts make', () => {
  const B = bakeScroll(), off = [];
  assert.equal(bakeScroll(), B, 'once');
  for (let i = 0; i < 4000; i++) {
    const x = -1.05 + 2.1 * ((i * 0.618034) % 1), y = -1.05 + 2.1 * ((i * 0.381966 + 0.11) % 1), d = edgeAt(x, y);
    if (Math.abs(d) > 0.004 && (d < 0) !== inScroll(x, y)) off.push([x, y, d]);
  }
  assert.deepEqual(off, [], 'inside where the outline says so, to 1/250 of its reach');
  // (a place of the bake: its own distance, and the part of the band; and the way across it, at twice its angle and as long
  // as the band is wide from its middle line: from the place by so much one way stands the edge, and back over the middle line the other edge)
  for (let k = 0; k < B.n * B.n; k += 97) {
    const x = BAKE_HALF * ((2 * ((k % B.n) + 0.5)) / B.n - 1), y = BAKE_HALF * ((2 * (Math.floor(k / B.n) + 0.5)) / B.n - 1), [d, s, nx, ny] = B.px.subarray(4 * k, 4 * k + 4);
    if (d < 0 && d > -0.1) assert.ok(Math.abs(s - alongScroll(x, y)) < 0.006, `at ${x} ${y}: ${s}`);
    const h = Math.hypot(nx, ny), w = Math.atan2(ny, nx) / 2, way = [Math.cos(w), Math.sin(w)], off = (t) => edgeAt(x + t * way[0], y + t * way[1]);
    if (d < -0.02 && d > -0.1 && s > 0.1 && s < 0.9) assert.ok(h > 0.1 && h < 0.2 && Math.min(Math.abs(off(-d)), Math.abs(off(d))) < 0.006 && Math.min(Math.abs(off(2 * h + d)), Math.abs(off(-2 * h - d))) < 0.02, `at ${x} ${y}: ${h} from the middle line to the edge`);
  }
  // a front is a cut across the band at its place: the band's middle is on it, and what is farther along is before it
  for (const s of [0.1, 0.35, 0.6, 0.9]) {
    const [x, y, dx, dy] = frontAt(s);
    assert.ok(Math.abs(alongScroll(x, y) - s) < 2e-3 && edgeAt(x, y) < -0.09 && Math.abs(Math.hypot(dx, dy) - 1) < 1e-9, `the front at ${s}`);
    assert.ok(alongScroll(x + 0.03 * dx, y + 0.03 * dy) > s && alongScroll(x - 0.03 * dx, y - 0.03 * dy) < s);
  }
});

test('the bake takes a few ms of a turn where the pictures are in time, and more of it where they come late: so slow a machine waits for no more of them', async () => {
  const real = performance.now, turns = async (name, gap) => {
    const { bakeStep } = await import(`../src/clocks-ball-gl.js?${name}`);      // (a page of its own: the bake is made once)
    let t = 0, asked = 0, n = 1;
    performance.now = () => (asked++ ? (t += 1) : t);                            // (four of its 256 rows to a ms)
    for (; bakeStep(); n++) { t += gap; asked = 0; }
    return n;
  };
  try { assert.deepEqual([await turns('in-time', 16), await turns('late', 50)], [16, 3]); } finally { performance.now = real; }
});

test('the cell says of every place of the plane what the print\'s law says of it: all seventeen wallpapers, with and without an assignment', () => {
  const cases = ['2222', ...EUCLID_WALLPAPERS].map((sig) => [sig, '']).concat([
    ['*2222', 'c2.1.0.0.0'], ['*2222', 't2.1.0.0.1'], ['*632', 'c2.0.1.0_t2.1.0.1'], ['*442', 't2.0.0.1'], ['o', 't2.1.0'], ['o', 't3.1.2'], ['333', 'c3.1.2'], ['333', 't3.1.2'], ['632', 'c2.1.0_t2.1.0'],
  ]);
  for (const [sig, text] of cases) {
    const set = lay(sig, text), cell = flatCell(set), name = `${sig} ${text}`;
    assert.ok(cell && cell.periodic && cell.crowd === 0, `${name}: a cell, and no place of it with more scrolls near than it has room to tell (${cell && cell.crowd})`);
    // (as many scrolls stand in it as pieces of the surface do)
    const size = Math.abs(cell.a[0] * cell.b[1] - cell.a[1] * cell.b[0]); let inside = 0; const wrong = [];
    for (const far of [4, 60, 2000]) for (const x of places(700, far * set.scale)) {
      const law = clockAt(set, tcLocate, x, 1.1), got = cellAt(cell, x);
      if (law.inside) inside++;
      if (got && Math.abs(got.d) < 0.01) continue;                                  // (on the edge itself)
      if (!!(got && got.inside) !== law.inside || (law.inside && got.vi !== law.vi)) wrong.push([x, law, got]);
    }
    assert.deepEqual(wrong.slice(0, 1), [], `${name}: ${wrong.length} places of 2100 are wrong`);
    assert.ok(inside > 200, name);
    assert.ok(cell.copies % set.N === 0 && cell.copies >= set.N && size > 0, `${name}: ${cell.copies} scrolls of ${set.N} kinds`);
  }
  tcClear();
});

test('the cell of a surface that has been stretched, and of a rosette, whose scrolls stand once', () => {
  for (const hash of ['k=*2222&e=3', 'k=*2222&e=0.4']) {
    const set = lay(decode(hash)), cell = flatCell(set), wrong = [];
    for (const x of places(1500, 40)) { const law = clockAt(set, tcLocate, x, 1.1), got = cellAt(cell, x); if (!(got && Math.abs(got.d) < 0.01) && !!(got && got.inside) !== law.inside) wrong.push(x); }
    assert.ok(cell.crowd === 0 && wrong.length === 0, `${hash}: ${wrong.length} places wrong, ${cell.crowd} crowded`);
  }
  for (const sig of ['5.', '*5.', '4.', '2.', '*3.', '.']) {
    const set = lay(sig), cell = flatCell(set), wrong = [];
    assert.ok(cell && !cell.periodic && cell.copies === (sig === '.' ? 1 : sig.startsWith('*') ? 2 * Number(sig[1]) : Number(sig[0])), `${sig}: ${cell && cell.copies} scrolls`);
    for (const x of places(2500, 4 * (Math.hypot(set.q[0], set.q[1]) + set.r))) { const law = clockAt(set, tcLocate, x, 1.1), got = cellAt(cell, x); if (!(got && Math.abs(got.d) < 0.01) && !!(got && got.inside) !== law.inside) wrong.push(x); }
    assert.deepEqual(wrong, [], sig);
  }
  // no cell where there is none: the sphere, the hyperbolic plane, a frieze (it has no such chart)
  for (const sig of ['532', '3333', '22i']) assert.equal(flatCell(lay(sig)), null, sig);
});

test('a moving picture is exposed as the rule says: the moments are its way, whole, with the soft end from the step of Play x4', () => {
  const sinc = (x) => (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
  // (what the moments leave of a wave of the picture that goes by `turns` of its own lengths in a step)
  const keeps = ({ at, light }, turns) => { let re = 0, im = 0; light.forEach((l, j) => { const k = l * sinc(turns * (at[j] - at[j + 1])), a = Math.PI * turns * (at[j] + at[j + 1]); re += k * Math.cos(a); im += k * Math.sin(a); }); return Math.hypot(re, im); };
  for (const span of [375, 864, 1300]) for (const before of [Infinity, 12, 0]) for (let far = 3; far < 160; far *= 1.13) {
    const soft = softEnd(far, 2, before, span), cut = momentsOf(far, 1, soft), what = `${far.toFixed(1)} px a step, ${before} the step before, a picture of ${span}`, n = cut.light.length;
    assert.ok(n >= 1 && n <= 7 && cut.at.length === n + 1, `${what}: ${n} moments`);
    assert.ok(Math.abs(cut.light.reduce((a, b) => a + b, 0) - 1) < 1e-12 && cut.light.every((l) => l > 0), `${what}: all of the light`);
    for (let j = 0; j < n; j++) assert.ok(cut.at[j] > cut.at[j + 1], `${what}: one after another`);
    // (behind the frame's own time, never ahead of it, and no further back than the exposure is long)
    assert.ok(cut.at[n] >= 0 && cut.at[0] <= exposureSteps(far, 2, before, span) + 1e-12, `${what}: from ${cut.at[0]} steps back to ${cut.at[n]}`);
    assert.ok(Math.max(...cut.light.map((_, j) => far * (cut.at[j] - cut.at[j + 1]))) < Math.max(6.2, 0.35 * far), `${what}: no moment is long`);
    // (nothing is left of the copies a resting eye would see standing a step apart; and of what stands between them no more than the exact exposure leaves, near enough)
    for (const turns of [1, 2, 3, 4]) assert.ok(keeps(cut, turns) < 1e-9, `${what}: ${keeps(cut, turns)} of the wave of ${turns}`);
    for (const turns of [0.25, 0.5, 1.5, 2.5]) assert.ok(Math.abs(keeps(cut, turns) - Math.abs(sinc(turns) * sinc(turns * soft))) < 0.02, `${what}: ${keeps(cut, turns)} of the wave of ${turns}, and ${Math.abs(sinc(turns) * sinc(turns * soft))} of it under the rule`);
  }
  // and what it costs is bounded: from three moments on a large picture is drawn smaller, never under a pixel to the css pixel, less where frames come late; a phone's never
  for (const [w, h, dpr] of [[2752, 1788, 2], [3410, 2000, 2], [896, 1750, 2], [1376, 894, 1]]) for (const tier of [0, 1, 2]) for (let n = 1; n <= 7; n++) {
    const part = scaleOf(w, h, n, dpr, tier), what = `${w} by ${h}, ${n} moments, quality ${tier}: ${part}`;
    assert.ok(part <= 1 && part >= 1 / dpr - 1e-12 && (part === 1 || part <= 0.82), what);
    assert.ok(part === 1 / dpr || n * w * h * part * part <= 16.01e6, what);
    if (tier) assert.ok(part <= scaleOf(w, h, n, dpr, tier - 1), what);
    if ((n < 3 && !tier && w < 3000) || dpr === 1 || (w < 1000 && !tier)) assert.equal(part, 1, what);
  }
  // a short shutter is a short exposure of the way's end
  const short = momentsOf(10, 0.5, 0);
  assert.deepEqual([short.at[0], short.at.at(-1)], [0.5, 0]);
});

test('with no page there is no painter, and the Clocks are drawn as they were', () => {
  const ball = createBallPainter(null);
  assert.equal(ball.draw({ W: 400, H: 300, dpr: 2 }), false);
  assert.equal(ball.isShown(), false);
  assert.deepEqual([ball.taps(), ball.steps()], [0, 0]);
  ball.hide(); ball.forget();
  assert.ok(SCROLL.total > 3 && frameAt('E', [0, 0, 1]).length === 2);
});

test('where there is no WebGL2 the old painter draws the ball, and up to 8 times it is not dark with the far point in the middle of the picture', async (t) => {
  const { createClocksView } = await import('../src/clocks-view.js');
  const { euclidChartGeom, unprojectEuclid, projectEuclid } = await import('../src/euclid-chart.js');
  for (const [key, value] of Object.entries({ requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} })) {
    const old = globalThis[key];
    t.after(() => { if (old === undefined) delete globalThis[key]; else globalThis[key] = old; });
    globalThis[key] = value;
  }
  const m = decode('k=*2222'), base = baseFluidDomain(m), none = () => {};
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : none), set: (o, k, v) => { o[k] = v; return true; } });
  // (how far from the middle of the picture the far point stands, as an angle of the ball: at it, close by, farther, on the limb, behind)
  for (const z of [0.35, 1, 2, 8]) for (const off of [0, 0.004, 0.03, 0.07, 0.4, Math.PI / 2, Math.PI]) {
    const a = Math.PI - off, R = [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)];
    const G = euclidChartGeom('riemann', 936, 864, { subtype: 'wallpaper', zoom: z, riemannView: R });
    const disc = { euclidChart: 'riemann', zoom: z, riemannView: R, euclidGeom: () => G, rect: () => ({ width: 936, height: 864 }), toPoint: (x, y) => unprojectEuclid(G, x, y), toScreen: (p) => projectEuclid(G, p) };
    const view = createClocksView({ canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null, getDisc: () => disc });
    view.setOn(true); view.sync();
    const s = view.state();
    assert.ok(!s.ball && s.drawn + s.dots > 4, `zoom ${z}, the far point ${off.toFixed(3)} from the middle: ${s.drawn} scrolls and ${s.dots} dots of ${s.copies} copies`);
    view.setOn(false);
  }
  // Projective disc fallback without WebGL2 across wallpapers and zooms
  for (const sig of ['o', '*2222', '632']) {
    const ms = decode(`k=${sig}`), bs = baseFluidDomain(ms);
    for (const z of [0.35, 1, 2, 8]) {
      const G = euclidChartGeom('proj', 443, 771, { subtype: 'wallpaper', zoom: z });
      const disc = { euclidChart: 'proj', zoom: z, euclidGeom: () => G, rect: () => ({ width: 443, height: 771 }), toPoint: (x, y) => unprojectEuclid(G, x, y), toScreen: (p) => projectEuclid(G, p) };
      const view = createClocksView({ canvas: { getContext: () => ctx }, getModel: () => ms, getBase: () => bs, getPlan: () => null, getDisc: () => disc });
      view.setOn(true); view.sync();
      const s = view.state();
      assert.ok(!s.ball && s.drawn + s.dots >= (z >= 8 ? 1 : 4), `${sig} proj zoom ${z}: ${s.drawn} scrolls and ${s.dots} dots of ${s.copies} copies`);
      view.setOn(false);
    }
  }
});

test('createBallPainter supports proj and riemann, caches cell draws when unchanged, folds large translations in Float64, and keeps pure spin drift-free', async (t) => {
  const { euclidChartGeom } = await import('../src/euclid-chart.js');
  const uniforms = new Map();
  let drawCalls = 0, mipmaps = 0, texUploads = 0, links = 0;
  const fakeGl = {
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, LINK_STATUS: 3, ACTIVE_UNIFORMS: 4,
    TEXTURE_2D: 5, TEXTURE0: 100, TEXTURE4: 104,
    LINEAR: 10, NEAREST: 11, LINEAR_MIPMAP_LINEAR: 12, CLAMP_TO_EDGE: 13, REPEAT: 14,
    TEXTURE_MIN_FILTER: 20, TEXTURE_MAG_FILTER: 21, TEXTURE_WRAP_S: 22, TEXTURE_WRAP_T: 23,
    RGBA: 30, RGBA8: 31, SRGB8_ALPHA8: 32, RGBA16F: 33, RGBA32F: 34, RGBA16UI: 35, RGBA_INTEGER: 36,
    FLOAT: 40, UNSIGNED_BYTE: 41, UNSIGNED_SHORT: 42, UNPACK_ALIGNMENT: 43,
    FRAMEBUFFER: 50, READ_FRAMEBUFFER: 51, DRAW_FRAMEBUFFER: 52, COLOR_ATTACHMENT0: 53, FRAMEBUFFER_COMPLETE: 54,
    COLOR_BUFFER_BIT: 60, BLEND: 61, TRIANGLES: 62,
    getExtension: () => null,
    createProgram: () => ({ id: Math.random() }),
    createShader: () => ({}),
    shaderSource() {}, compileShader() {}, attachShader() {}, deleteShader() {}, linkProgram() { links++; }, deleteFramebuffer() {},
    getProgramParameter: (_, p) => (p === 3 ? true : 22),
    getActiveUniform: (_, i) => ({
      name: ['uScroll', 'uPose', 'uKind', 'uGrid', 'uO', 'uA', 'uB', 'uN', 'uTotal', 'uGround', 'uTint', 'uGroundL', 'uEmptyL', 'uEmpty', 'uLineA', 'uSrgb', 'uSide', 'uCell', 'uLi', 'uMid', 'uDpr', 'uStereo', 'uReach', 'uPeriodic', 'uChart', 'uTaps', 'uLight', 'uAt', 'uRim', 'uR', 'uV', 'uT', 'uSpine', 'uDPhi', 'uBack', 'uBackA', 'uBackB', 'uGrow'][i] || `u${i}`,
    }),
    getUniformLocation: (_, name) => name,
    createVertexArray: () => ({}), bindVertexArray() {},
    createFramebuffer: () => ({}), bindFramebuffer() {}, framebufferTexture2D() {},
    checkFramebufferStatus: () => 54,
    createTexture: () => ({}), deleteTexture() {}, bindTexture() {}, activeTexture() {}, texParameteri() {}, texParameterf() {},
    pixelStorei() {}, texStorage2D() {},
    texImage2D() { texUploads++; },
    generateMipmap() { mipmaps++; },
    useProgram() {}, disable() {}, viewport() {}, blitFramebuffer() {},
    drawArrays() { drawCalls++; },
    isContextLost: () => false,
    uniform1i(loc, v) { uniforms.set(loc, v); },
    uniform1f(loc, v) { uniforms.set(loc, v); },
    uniform2f(loc, a, b) { uniforms.set(loc, [a, b]); },
    uniform3f(loc, a, b, c) { uniforms.set(loc, [a, b, c]); },
    uniform4f(loc, a, b, c, d) { uniforms.set(loc, [a, b, c, d]); },
    uniform1fv(loc, v) { uniforms.set(loc, Array.from(v)); },
    uniform2fv(loc, v) { uniforms.set(loc, Array.from(v)); },
    uniform3fv(loc, v) { uniforms.set(loc, Array.from(v)); },
    uniform4fv(loc, v) { uniforms.set(loc, Array.from(v)); },
    uniformMatrix3fv(loc, _t, v) { uniforms.set(loc, Array.from(v)); },
  };
  fakeGl.getProgramParameter = (_, p) => (p === 3 ? true : 38);
  const oldDoc = globalThis.document;
  t.after(() => { if (oldDoc === undefined) delete globalThis.document; else globalThis.document = oldDoc; });
  const parent = { insertBefore() {} };
  const under = { parentElement: parent, nextSibling: null };
  globalThis.document = {
    createElement: () => ({
      width: 0, height: 0, hidden: true, className: '',
      setAttribute() {}, addEventListener() {},
      getContext: (kind) => (kind === 'webgl2' ? fakeGl : null),
    }),
  };

  const set = lay('o', 'c2.1.0');
  const cell = flatCell(set);
  const kinds = [{ ink: [0.95, 0.55, 0.2], ph: 0.5 }, { ink: [0.25, 0.7, 0.95], ph: 0.5 }];
  const Gproj = euclidChartGeom('proj', 443, 771, { subtype: 'wallpaper', zoom: 1 });
  const Griem = euclidChartGeom('riemann', 443, 771, { subtype: 'wallpaper', zoom: 1 });
  // (its first picture asks for the painter, which is made in the turns after it: nothing is linked in a picture)
  const drawing = { set, W: 443, H: 771, dpr: 2, G: Gproj, V: [1, 0, 0, 0, 1, 0, 0, 0, 1], kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 0 };
  let steps = 0;
  const P = createBallPainter(under, { scrolls: () => { steps++; return { set, kinds }; } });
  assert.equal(P.draw(drawing), false);
  assert.equal(P.stats().programs + links, 0);
  await shaderCompile.whenIdle();
  assert.deepEqual([P.stats().programs, links, steps, P.stats().cellDraws, P.isShown()], [2, 2, 3, 1, false], 'made and rehearsed, a turn to each thing that the driver builds, and nothing of it is shown');
  assert.deepEqual([P.taps(), P.steps()], [0, 0]);
  const rehearsed = P.stats().cellDraws, cellDraws = () => P.stats().cellDraws - rehearsed;
  mipmaps = 0;

  // 1) Projective disc draw sets uChart=1, uStereo=projR, and folds huge translation (-50000, 12345) into 1 cell
  const Vhuge = [1, 0, -50000.25, 0, 1, 12345.75, 0, 0, 1];
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: Vhuge, kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 0 }), true);
  assert.equal(uniforms.get('uChart'), 1);
  assert.equal(uniforms.get('uStereo'), Gproj.projR);
  assert.equal(cellDraws(), 1);
  assert.equal(mipmaps, 1);
  const uT0 = uniforms.get('uT');
  const cellSpan = Math.hypot(...cell.a) + Math.hypot(...cell.b) + Math.hypot(...cell.o);
  assert.ok(Math.hypot(uT0[4], uT0[5]) <= cellSpan + 1e-6, `folded uT stays bounded: (${uT0[4]}, ${uT0[5]})`);

  // 2) Second still-Scrolls frame with motion skips cell rebake + generateMipmap (SC10)
  const drawsBefore = drawCalls, mipsBefore = mipmaps, uploadsBefore = texUploads;
  const Vpan = [1, 0, -50000.25 + 0.15, 0, 1, 12345.75, 0, 0, 1];
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: Vpan, kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 16.7 }), true);
  assert.equal(cellDraws(), 1, 'still Scrolls reuses cached cell texture');
  assert.equal(mipmaps, mipsBefore, 'no redundant generateMipmap');
  assert.equal(texUploads, uploadsBefore, 'no redundant T.kind upload');
  assert.equal(drawCalls - drawsBefore, 1, 'only the main pass runs');
  assert.ok(P.taps() > 0 && P.steps() >= 1, 'shutter activates on projective disc pan');

  // 3) Pure spin at |V|=184 around screen center keeps uT constant across exposure (zero center drift)
  const x0 = -10.986, y0 = -184.021;
  P.forget();
  P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: [1, 0, x0, 0, 1, y0, 0, 0, 1], kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 100 });
  const ang = 0.08, ca = Math.cos(ang), sa = Math.sin(ang);
  P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: [ca, -sa, ca * x0 - sa * y0, sa, ca, sa * x0 + ca * y0, 0, 0, 1], kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 116.7 });
  const uTspin = uniforms.get('uT');
  assert.ok(Math.hypot(uTspin[0] - uTspin[4], uTspin[1] - uTspin[5]) < 1e-4, `pure spin at |V|=184 keeps center fixed: ${uTspin.join(',')}`);
  assert.ok(P.taps() > 0, 'pure spin engages shutter');

  // 4) Switching chart from proj -> riemann does not blur across chart switch
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: [1, 0, 0, 0, 1, 0, 0, 0, 1], kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 133.4 }), true);
  assert.equal(uniforms.get('uChart'), 2);
  assert.equal(uniforms.get('uStereo'), Griem.stereoR);
  assert.equal(P.taps(), 0, 'chart switch draws sharp with no smear');
  assert.equal(cellDraws(), 1, 'chart switch on same surface still reuses cell texture');

  // 5) Changing clock phase or theme invalidates cell cache and rebakes once
  const kindsMoved = [{ ink: [0.95, 0.55, 0.2], ph: 0.72 }, { ink: [0.25, 0.7, 0.95], ph: 0.22 }];
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: [1, 0, 0, 0, 1, 0, 0, 0, 1], kinds: kindsMoved, still: false, dark: true, ground: [19, 19, 23], shutter: 2, at: 150 }), true);
  assert.equal(cellDraws(), 2, 'changing Clocks phase rebakes cell');
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Gproj, V: [1, 0, 0, 0, 1, 0, 0, 0, 1], kinds: kindsMoved, still: false, dark: false, ground: [255, 255, 255], shutter: 2, at: 166.7 }), true);
  assert.equal(cellDraws(), 3, 'changing theme rebakes cell');

  // 6) Resting Clocks phase sweep engages shader front blur while keeping spatial camera meters sharp (P.taps() === 0, scale === 1)
  const kRest1 = [{ ink: [0.95, 0.55, 0.2], ph: 0.30 }, { ink: [0.25, 0.7, 0.95], ph: 0.80 }];
  const kRest2 = [{ ink: [0.95, 0.55, 0.2], ph: 0.303 }, { ink: [0.25, 0.7, 0.95], ph: 0.803 }];
  const V0 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  P.forget();
  P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: V0, kinds: kRest1, still: false, dark: true, ground: [19, 19, 23], shutter: 2, open: 0, period: 6, at: 200 });
  uniforms.clear();
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: V0, kinds: kRest2, still: false, dark: true, ground: [19, 19, 23], shutter: 2, open: 0.0167, period: 6, at: 216.7 }), true);
  assert.ok(uniforms.get('uTaps') >= 1, `rest phase sweep enables shader taps (${uniforms.get('uTaps')})`);
  assert.ok(uniforms.get('uDPhi') > 0, `rest phase sweep passes positive uDPhi (${uniforms.get('uDPhi')})`);
  assert.ok(uniforms.get('uBackA') > 0, `cell bake receives uBackA (${uniforms.get('uBackA')})`);
  assert.equal(P.taps(), 0, 'rest phase sweep keeps spatial camera shutter meter taps === 0');
  assert.equal(P.steps(), 0, 'rest phase sweep keeps spatial camera shutter steps === 0');
  assert.equal(P.stats().scale, 1, 'rest phase sweep keeps full 1:1 resolution');

  // 6b) and on the inverted plane, whose ball is 128 times larger, the fronts go by the scale that the picture has, and not by that at the far side of the ball: they took all seven moments there at rest
  const Ginv = euclidChartGeom('inverted', 443, 771, { subtype: 'wallpaper', zoom: 1 }), rest = { set, W: 443, H: 771, dpr: 2, G: Ginv, V: V0, still: false, dark: true, ground: [19, 19, 23], shutter: 2, period: 6 };
  P.forget(); P.draw({ ...rest, kinds: kRest1, open: 0, at: 200 }); P.draw({ ...rest, kinds: kRest2, open: 0.0167, at: 216.7 });
  assert.ok(uniforms.get('uTaps') >= 1 && uniforms.get('uTaps') < 7, `${uniforms.get('uTaps')} moments`);
  P.forget(); P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: V0, kinds: kRest2, still: false, dark: true, ground: [19, 19, 23], shutter: 2, open: 0, period: 6, at: 217 });

  // 7) Coupled camera pan + phase sweep populates trailing uBack array and uDPhi alongside P.taps() > 0
  uniforms.clear();
  const kRest3 = [{ ink: [0.95, 0.55, 0.2], ph: 0.306 }, { ink: [0.25, 0.7, 0.95], ph: 0.806 }];
  const Vpan3 = [1, 0, 0.12, 0, 1, 0, 0, 0, 1];
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: Vpan3, kinds: kRest3, still: false, dark: true, ground: [19, 19, 23], shutter: 2, open: 0.0167, period: 6, at: 233.4 }), true);
  assert.ok(P.taps() > 0 && uniforms.get('uTaps') >= 1, 'coupled pan + phase sweep drives taps');
  assert.ok(uniforms.get('uDPhi') > 0, 'coupled pan + phase sweep keeps uDPhi > 0');
  assert.ok(uniforms.get('uBack').some((v) => v > 0), 'coupled pan + phase sweep passes non-zero trailing uBack');

  // 8) A zoom about a place far from the ball's own middle, a hundred times in: the middle goes by hundreds of px in the exposure, and that place stands in all of it
  const at = [300, 200], about = (zoom) => euclidChartGeom('riemann', 443, 771, { subtype: 'wallpaper', zoom, panX: (at[0] - 443 / 2) * (1 - zoom), panY: (at[1] - 771 / 2) * (1 - zoom) });
  const look = { set, W: 443, H: 771, dpr: 2, V: V0, kinds: kRest3, still: true, dark: true, ground: [19, 19, 23], shutter: 2 };
  P.forget(); P.draw({ ...look, G: about(100), at: 300 }); P.draw({ ...look, G: about(103), at: 316.7 });
  // (told from the ball's anchor: how much larger the picture is than it was at each of the three times, and how far that took the anchor's own place)
  const grow = uniforms.get('uGrow'), radii = [3, 7, 11].map((i) => uniforms.get('uV')[i]), d = fromAnchor(ballOf(about(103)), ...at), places = [0, 1, 2].map((j) => d.map((v, i) => v + grow[3 * j] * v + grow[3 * j + 1 + i]));
  assert.ok(P.taps() > 0 && radii[0] < 0.98 * radii[2] && grow[0] > 0.02 && grow[6] === 0, `the ball grew: ${radii}, ${grow}`);
  for (const p of places) assert.ok(Math.hypot(p[0] - d[0], p[1] - d[1]) < 0.05, `it is at ${places}, and stood at ${d}`);

  // 9) shutter=0 disables both spatial and phase sweeps
  uniforms.clear();
  assert.equal(P.draw({ set, W: 443, H: 771, dpr: 2, G: Griem, V: [1, 0, 0.24, 0, 1, 0, 0, 0, 1], kinds: kRest3, still: false, dark: true, ground: [19, 19, 23], shutter: 0, open: 0.0167, period: 6, at: 250 }), true);
  assert.equal(uniforms.get('uTaps'), 0);
  assert.equal(uniforms.get('uDPhi'), 0);

  // 10) on the inverted plane Play goes on the plane, and far out it brings that back by whole cells (play-laps.js): a step has its exposure, and the leap back has none
  const far = { set, W: 443, H: 771, dpr: 2, G: euclidChartGeom('inverted', 443, 771, { zoom: 1 }), kinds: kRest3, still: true, dark: true, ground: [19, 19, 23], shutter: 2 }, stood = (x) => [1, 0, x, 0, 1, 0, 0, 0, 1];
  P.forget(); P.draw({ ...far, V: stood(31.99), at: 400 }); P.draw({ ...far, V: stood(32.01), at: 416.7 });
  assert.ok(P.taps() > 0, 'a step of Play');
  P.draw({ ...far, V: stood(0.01), at: 433.4 });
  assert.equal(P.taps(), 0, 'a leap is no motion');
});

// (an iPad takes the contexts of a page that was put away. This one is there before its first picture, so it can be taken before it too:
// the ball was then never drawn again until the page was opened anew. Of a ball that nobody saw nothing is waited for: the next picture opens another canvas, rooms.js)
test('its context taken away: the ball that nobody saw is opened anew by the next who asks; the one in sight is given back, the page is asked for its picture each time, and the ball is there again', async (t) => {
  const { euclidChartGeom } = await import('../src/euclid-chart.js');
  let taken = false, asked = 0, opened = 0, cv = null;
  const canvasOf = () => {
    opened++;
    const card = createProxyMockGl(), gl = new Proxy(card, { get: (o, k) => (k === 'isContextLost' ? () => taken && gl === cv.gl : o[k]) }), it = Object.assign(new EventTarget(), { setAttribute() {}, remove() { it.isRemoved = true; }, getContext: () => gl, gl });
    return (cv = it);
  };
  const old = globalThis.document;
  t.after(() => { if (old === undefined) delete globalThis.document; else globalThis.document = old; });
  globalThis.document = { createElement: canvasOf };
  const set = lay('*2222'), kinds = [{ ink: [0.95, 0.55, 0.2], ph: 0.5 }];
  const P = createBallPainter({ parentElement: { insertBefore() {} } }, { scrolls: () => ({ set, kinds }), ready: () => { asked++; } });
  const drawn = () => P.draw({ set, W: 443, H: 771, dpr: 2, G: euclidChartGeom('riemann', 443, 771, { subtype: 'wallpaper', zoom: 1 }), V: [1, 0, 0, 0, 1, 0, 0, 0, 1], kinds, still: true, dark: true, ground: [19, 19, 23], shutter: 2, at: 0 });
  assert.ok(await made(P.prepare));
  const first = cv;
  taken = true; first.dispatchEvent(new Event('webglcontextlost'));
  taken = false;
  assert.deepEqual([first.isRemoved, await made(P.prepare), opened, cv !== first], [true, true, 2, true]);
  for (let n = 0; n < 2; n++) {                          // (and while it shows one, more than once)
    assert.deepEqual([drawn(), P.isShown()], [true, true]);
    const before = P.stats(), was = asked;
    taken = true; cv.dispatchEvent(new Event('webglcontextlost'));
    assert.deepEqual([await made(P.prepare), drawn(), P.isShown(), cv.hidden, asked > was], [false, false, false, true, true], 'the scrolls are laid meanwhile');
    taken = false; cv.dispatchEvent(new Event('webglcontextrestored'));
    assert.ok(await made(P.prepare), 'made anew');
    assert.deepEqual([drawn(), P.isShown(), P.stats().cells > before.cells, opened], [true, true, true, 2], 'and what stood on the card is laid there again');
  }
});
