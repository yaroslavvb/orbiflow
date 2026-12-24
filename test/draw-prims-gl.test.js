// draw-prims-gl.js: what a frame of the Draw print hands the graphics chip, and in what order the chip is asked.
// The pictures themselves are compared in the browser (tools/check.mjs, "Draw in motion"); here are the parts that
// need none: the inks, the frame's lists, the two steps each ink is laid in, and the regions some inks are kept to.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAP_STRIDE, TRI_STRIDE, inkRgb, createPrimFrame, primsFor } from '../src/draw-prims-gl.js';
import { uniformNamesOf } from './_gl-mock.js';
import { made } from './support/made.js';

test('an ink of css text is three numbers of 255, whichever way it is written', () => {
  assert.deepEqual(inkRgb('#ff8000'), [255, 128, 0]);
  assert.deepEqual(inkRgb('#f80'), [255, 136, 0]);
  assert.deepEqual(inkRgb('rgb(1, 2, 3)'), [1, 2, 3]);
  assert.deepEqual(inkRgb('rgb(12,200,255)'), [12, 200, 255]);
  assert.deepEqual(inkRgb('rgba(9, 8, 7, 0.5)'), [9, 8, 7]);
  assert.deepEqual(inkRgb('no colour at all'), [128, 128, 128]);
  // (asked again, the same answer: the names are kept)
  assert.equal(inkRgb('#ff8000'), inkRgb('#ff8000'));
});

test('what one flush holds is laid ink by ink in the order of the inks\' names, and the flushes in the order they came', () => {
  const F = createPrimFrame();
  // (a stroke's copies, come to in an order of the walk's own: blue, red, blue)
  F.group('#0000ff').cap(0, 0, 10, 0, 2, 1);
  F.group('#ff0000').cap(0, 5, 10, 5, 2, 1);
  F.group('#0000ff').cap(0, 9, 10, 9, 2, 0.5);
  F.flush();
  // (then a wheel, in an ink whose name comes before both)
  F.group('#00ff00').cap(1, 1, 2, 2, 1, 1);
  F.group('#00ff00').tri(0, 0, 1, 0, 0, 1, 0.25);
  F.flush();
  const d = F.data();
  assert.deepEqual(F.counts(), { caps: 4, tris: 1, inks: 3, regions: 0, off: 0 });
  assert.deepEqual(d.inks.map((k) => [k.r, k.g, k.b, k.c0, k.cn, k.t0, k.tn]), [[0, 0, 1, 0, 2, 0, 0], [1, 0, 0, 2, 1, 0, 0], [0, 1, 0, 3, 1, 0, 3]]);
  // (the blue ink's two stretches lie together, whatever came between them)
  assert.deepEqual(Array.from(d.caps.subarray(0, 2 * CAP_STRIDE)), [0, 0, 10, 0, 2, 2, 1, 0, 9, 10, 9, 2, 2, 0.5]);
  assert.deepEqual(Array.from(d.tris), [0, 0, 0.25, 1, 0, 0.25, 0, 1, 0.25]);
  assert.equal(d.caps.length, 4 * CAP_STRIDE);
  assert.equal(d.tris.length, 3 * TRI_STRIDE);
  // (a flush with nothing in it lays nothing, and a frame begun again is empty)
  F.flush();
  assert.equal(F.data().inks.length, 3);
  F.reset();
  assert.deepEqual(F.counts(), { caps: 0, tris: 0, inks: 0, regions: 0, off: 0 });
  assert.equal(F.data().caps.length, 0);
});

test('a line is a stretch between each two of its places, as wide at each end as the line is there; one place is a dot; nothing of no width or no strength is kept', () => {
  const F = createPrimFrame(), G = F.group('#123456');
  G.line(Float32Array.from([0, 10, 10]), Float32Array.from([0, 0, 10]), Float32Array.from([2, 4, 8]), 3, 0.5);
  G.line(Float32Array.from([5]), Float32Array.from([6]), Float32Array.from([3]), 1, 1);
  G.line(new Float32Array(4), new Float32Array(4), new Float32Array(4), 0, 1);
  G.cap(0, 0, 1, 1, 0, 1);
  G.cap(0, 0, 1, 1, 1, 0);
  G.cap(0, 0, 1, 1, NaN, 1);
  G.cap(0, 0, 1, 1, 1, 7);
  // (a stretch that comes to a point at one end is kept; one of no width at either, or of a width that is no number, is not)
  G.taper(0, 0, 4, 0, 0, 2, 1);
  G.taper(0, 0, 4, 0, 0, 0, 1);
  G.taper(0, 0, 4, 0, 1, NaN, 1);
  G.taper(0, 0, 4, 0, -1, 2, 1);
  G.taper(0, 0, 4, 0, 1, 2, 0);
  G.tri(0, 0, 1, 0, 0, 1, 0);
  F.flush();
  const d = F.data(), c = (i) => Array.from(d.caps.subarray(CAP_STRIDE * i, CAP_STRIDE * (i + 1)));
  assert.equal(CAP_STRIDE, 7);
  assert.equal(d.nCap, 5);
  // (the line 2, 4 and 8 wide at its three places: 1 to 2 from its middle along the first stretch, 2 to 4 along the second)
  assert.deepEqual(c(0), [0, 0, 10, 0, 1, 2, 0.5]);
  assert.deepEqual(c(1), [10, 0, 10, 10, 2, 4, 0.5]);
  assert.deepEqual(c(2), [5, 6, 5, 6, 1.5, 1.5, 1]);
  // (a strength over 1 is 1)
  assert.deepEqual(c(3), [0, 0, 1, 1, 1, 1, 1]);
  assert.deepEqual(c(4), [0, 0, 4, 0, 0, 2, 1]);
  assert.equal(d.nTri, 0);
});

test('a frame of any size is kept whole: tens of thousands of stretches in one ink, and in many', () => {
  const F = createPrimFrame();
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < 20000; i++) F.group(i % 7 ? '#aaaaaa' : '#bbbbbb').cap(i, f, i + 1, f, 1 + (i % 3), 1);
    for (let i = 0; i < 400; i++) F.group('#aaaaaa').tri(i, 0, i + 1, 0, i, 1, 0.5);
    F.flush();
  }
  const d = F.data();
  assert.equal(d.nCap, 60000);
  assert.equal(d.nTri, 3600);
  assert.equal(d.inks.length, 6);
  let caps = 0, tris = 0;
  for (const k of d.inks) { assert.equal(k.c0, caps); assert.equal(k.t0, tris); caps += k.cn; tris += k.tn; }
  assert.equal(caps, 60000);
  // (the last ink of the last flush: every seventh stretch, as it was handed in)
  const k = d.inks[5], j = CAP_STRIDE * (k.c0 + 3);
  assert.deepEqual([k.r, k.g, k.b].map((x) => Math.round(255 * x)), [187, 187, 187]);
  assert.deepEqual(Array.from(d.caps.subarray(j, j + CAP_STRIDE)), [21, 2, 22, 2, 1, 1, 1]);
});

/** A WebGL 2 context that draws nothing and says what it was asked. */
function fakeGl() {
  const calls = [], lost = [], names = new Set();
  const gl = new Proxy({}, {
    get(_, name) {
      if (name === 'calls') return calls;
      if (name === 'lose') return () => lost.splice(0).forEach((f) => f());
      if (name === 'canvas') return { addEventListener: (what, f) => { if (what === 'webglcontextlost') lost.push(f); } };
      if (typeof name !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) return name;
      return (...a) => {
        calls.push([name, ...a]);
        if (/^create/.test(name)) return { made: name };
        if (name === 'shaderSource') for (const n of uniformNamesOf(a[1])) names.add(n);
        if (name === 'getProgramParameter') return a[1] === 'ACTIVE_UNIFORMS' ? names.size : true;
        if (name === 'getActiveUniform') return { name: [...names][a[1]] };
        if (name === 'getUniformLocation') return a[1];
        if (name === 'isContextLost') return false;
        if (name === 'checkFramebufferStatus') return 'FRAMEBUFFER_COMPLETE';
        if (name === 'getParameter') return 'was:' + a[0];
        return undefined;
      };
    },
  });
  return gl;
}

test('the chip is asked only where it can be: a WebGL 2 context that is not lost, and once for each; and never in the turn that asks for it first', async () => {
  assert.equal(primsFor(null), false);
  assert.equal(primsFor({}), false);
  assert.equal(primsFor({ createVertexArray() {}, isContextLost: () => true }), false);
  const gl = fakeGl();
  // (that turn may be a picture's: his ask of Wed 23 Dec 2026, on the pictures a first use held)
  assert.equal(primsFor(gl), null, 'being made');
  assert.equal(gl.calls.filter((c) => c[0] !== 'isContextLost').length, 0);
  const R = await made(() => primsFor(gl));
  assert.ok(R && typeof R.begin === 'function' && typeof R.lay === 'function' && typeof R.end === 'function');
  assert.equal(primsFor(gl), R);
  assert.equal(gl.calls.filter((c) => c[0] === 'linkProgram').length, 2);
  // (a context that was lost and came back has nothing of the old one: its part is made again)
  gl.lose();
  const R2 = await made(() => primsFor(gl));
  assert.ok(R2 && R2 !== R);
  assert.equal(gl.calls.filter((c) => c[0] === 'linkProgram').length, 4);
});

test('each ink is gathered in the target\'s alpha and then laid once: stretch after stretch of one line adds nothing where they lie on each other', async () => {
  const gl = fakeGl(), R = await made(() => primsFor(gl)), F = createPrimFrame();
  F.group('#0000ff').cap(0, 0, 10, 0, 2, 0.5);
  F.group('#0000ff').cap(10, 0, 20, 0, 2, 0.5);
  F.group('#ff0000').tri(0, 0, 1, 0, 0, 1, 1);
  F.flush();
  F.group('#00ff00').cap(1, 1, 2, 2, 1, 1);
  F.flush();
  gl.calls.length = 0;
  R.begin('dst', 200, 100, [16, 32, 48]);
  assert.ok(R.lay(F, 'dst', 200, 100, 100, 50, false));
  assert.ok(R.end());
  const c = gl.calls, at = (name, from = 0) => c.findIndex((x, i) => i >= from && x[0] === name);
  // (the ground first, whole)
  const g0 = at('clearColor');
  assert.deepEqual(c[g0].slice(1).map((x) => Math.round(255 * x)), [16, 32, 48, 255]);
  // (then the alpha alone to nothing, before the first ink)
  const a0 = at('clearColor', g0 + 1);
  assert.deepEqual(c[a0].slice(1), [0, 0, 0, 0]);
  const maskBefore = c.slice(0, a0).filter((x) => x[0] === 'colorMask').pop();
  assert.deepEqual(maskBefore.slice(1), [false, false, false, true]);
  // (each ink: gathered with the blend MAX in the alpha alone, then the same things again, laid by what was gathered, the alpha back to nothing)
  const draws = [];
  let mask = null, blend = null;
  for (const x of c.slice(a0)) {
    if (x[0] === 'colorMask') mask = x.slice(1).join(',');
    if (x[0] === 'blendEquationSeparate') blend = 'gather:' + x.slice(1).join(',');
    if (x[0] === 'blendFuncSeparate') blend = 'lay:' + x.slice(1).join(',');
    if (x[0] === 'drawArraysInstanced') draws.push(['caps', x[4], mask, blend]);
    if (x[0] === 'drawArrays') draws.push(['tris', x[3], mask, blend]);
  }
  const GATHER = ['false,false,false,true', 'gather:FUNC_ADD,MAX'], LAY = ['true,true,true,true', 'lay:DST_ALPHA,ONE_MINUS_DST_ALPHA,ZERO,ZERO'];
  assert.deepEqual(draws, [
    ['caps', 2, ...GATHER], ['caps', 2, ...LAY],
    ['tris', 3, ...GATHER], ['tris', 3, ...LAY],
    ['caps', 1, ...GATHER], ['caps', 1, ...LAY],
  ]);
  // (and at the end the alpha is whole again, every colour may be written, and the blend is off)
  const clears = c.filter((x) => x[0] === 'clearColor');
  assert.deepEqual(clears[clears.length - 1].slice(1), [0, 0, 0, 1]);
  assert.deepEqual(c.filter((x) => x[0] === 'colorMask').pop().slice(1), [true, true, true, true]);
  const en = c.map((x, i) => (x[0] === 'enable' && x[1] === 'BLEND' ? i : -1)).filter((i) => i >= 0).pop();
  const dis = c.map((x, i) => (x[0] === 'disable' && x[1] === 'BLEND' ? i : -1)).filter((i) => i >= 0).pop();
  assert.ok(dis > en);
  // (the inks are laid in their own colours)
  const inks = c.filter((x) => x[0] === 'uniform4f' && x[5] === 1).map((x) => x.slice(2, 5).join(','));
  assert.deepEqual(inks, ['0,0,1', '1,0,0', '0,1,0']);
});

test('a target kept upside down is laid upside down, and an empty frame asks the chip for nothing', async () => {
  const gl = fakeGl(), R = await made(() => primsFor(gl)), F = createPrimFrame();
  F.group('#ffffff').cap(0, 0, 1, 1, 1, 1);
  F.flush();
  const scaleOf = (flip) => { gl.calls.length = 0; R.lay(F, null, 300, 200, 150, 100, flip); return gl.calls.find((x) => x[0] === 'uniform2f').slice(2); };
  const up = scaleOf(false), down = scaleOf(true);
  assert.ok(Math.abs(up[0] - 2 / 150) < 1e-12 && Math.abs(up[1] + 2 / 100) < 1e-12);
  assert.ok(Math.abs(down[0] - 2 / 150) < 1e-12 && Math.abs(down[1] - 2 / 100) < 1e-12);
  // (two pixels of the target to one of the picture)
  assert.deepEqual(gl.calls.find((x) => x[0] === 'uniform1f').slice(2), [2]);
  const E = createPrimFrame();
  gl.calls.length = 0;
  assert.ok(R.lay(E, null, 300, 200, 150, 100, false));
  assert.equal(gl.calls.length, 0);
});

test('a frame names regions, and the inks flushed while clip is on are the ones kept to them', () => {
  const F = createPrimFrame();
  F.poly([0, 0, 10, 0, 10, 10]);
  F.poly([20, 0, 30, 0, 30, 10, 20, 10]);
  // (a line of two places is no region)
  F.poly([0, 0, 1, 1]);
  F.group('#111111').cap(0, 0, 1, 1, 1, 1);
  F.flush();
  F.clip(true);
  F.group('#222222').cap(0, 0, 1, 1, 1, 1);
  F.group('#333333').tri(0, 0, 1, 0, 0, 1, 1);
  F.flush();
  F.clip(false);
  F.group('#444444').cap(0, 0, 1, 1, 1, 1);
  F.flush();
  const d = F.data();
  assert.deepEqual(F.counts(), { caps: 3, tris: 1, inks: 4, regions: 2, off: 0 });
  assert.deepEqual(d.inks.map((k) => k.clip), [false, true, true, false]);
  // (each region: its first corner and how many; every corner as a corner of full strength)
  assert.deepEqual(d.spans, [0, 3, 3, 4]);
  assert.deepEqual(Array.from(d.polys), [0, 0, 1, 10, 0, 1, 10, 10, 1, 20, 0, 1, 30, 0, 1, 30, 10, 1, 20, 10, 1]);
  // (and every side as a stretch, the last corner joined to the first)
  assert.equal(d.nRim, 7);
  const side = (i) => Array.from(d.rims.subarray(CAP_STRIDE * i, CAP_STRIDE * i + 4));
  assert.deepEqual([side(0), side(1), side(2)], [[0, 0, 10, 0], [10, 0, 10, 10], [10, 10, 0, 0]]);
  assert.deepEqual(side(6), [20, 10, 20, 0]);
  assert.ok(d.rims[4] > 0 && d.rims[5] === d.rims[4] && d.rims[6] === 1);
  // (a frame begun again has no region, and keeps nothing to one)
  F.reset();
  F.group('#555555').cap(0, 0, 1, 1, 1, 1);
  F.flush();
  assert.deepEqual(F.counts(), { caps: 1, tris: 0, inks: 1, regions: 0, off: 0 });
  assert.equal(F.data().inks[0].clip, false);
  assert.equal(F.data().spans.length, 0);
});

test('the regions are made as a picture: each fan turns the alpha over and is then kept in the colour, and a band along every side closes what two regions leave between them', async () => {
  const gl = fakeGl(), R = await made(() => primsFor(gl)), F = createPrimFrame();
  // (no region: no picture, and the chip is not asked)
  gl.calls.length = 0;
  assert.equal(R.mask(F, 200, 100, 100, 50, false), null);
  assert.equal(gl.calls.length, 0);
  F.poly([0, 0, 10, 0, 10, 10]);
  F.poly([20, 0, 30, 0, 30, 10, 20, 10]);
  gl.calls.length = 0;
  const tex = R.mask(F, 200, 100, 100, 50, false);
  assert.ok(tex && tex.made === 'createTexture');
  const c = gl.calls;
  // (its own picture, as large as the target, cleared to nothing)
  assert.deepEqual(c.find((x) => x[0] === 'texImage2D').slice(3, 6), ['RGBA8', 200, 100]);
  assert.deepEqual(c.find((x) => x[0] === 'clearColor').slice(1), [0, 0, 0, 0]);
  const draws = [];
  let mask = null, blend = null, ink = null;
  for (const x of c) {
    if (x[0] === 'colorMask') mask = x.slice(1).join(',');
    if (x[0] === 'blendFuncSeparate') blend = x.slice(1).join(',');
    if (x[0] === 'blendFunc') blend = x.slice(1).join(',');
    if (x[0] === 'uniform4f') ink = x.slice(2).join(',');
    if (x[0] === 'drawArrays') draws.push([x[1], x[2], x[3], mask, blend, ink]);
    if (x[0] === 'drawArraysInstanced') draws.push(['sides', x[4], mask, blend, ink]);
  }
  const TURN = ['false,false,false,true', 'ZERO,ONE,ONE_MINUS_DST_ALPHA,ZERO', '0,0,0,0'], KEEP = ['true,true,true,true', 'DST_ALPHA,ONE,ZERO,ZERO', '1,1,1,1'];
  assert.deepEqual(draws, [
    ['TRIANGLE_FAN', 0, 3, ...TURN], ['TRIANGLE_FAN', 0, 3, ...KEEP],
    ['TRIANGLE_FAN', 3, 4, ...TURN], ['TRIANGLE_FAN', 3, 4, ...KEEP],
    ['sides', 7, 'true,true,true,false', 'ONE,ONE', '1,1,1,1'],
  ]);
  // (while it is made the programs read the one-pixel picture, never the one that is drawn into; the host's own is put back)
  const binds = c.filter((x) => x[0] === 'bindTexture').map((x) => x[2]);
  assert.ok(!binds.slice(binds.indexOf(tex) + 1, -1).includes(tex));
  assert.equal(binds[binds.length - 1], 'was:TEXTURE_BINDING_2D');
  assert.deepEqual(c.filter((x) => x[0] === 'activeTexture').pop().slice(1), ['was:ACTIVE_TEXTURE']);
  // (the same size again: the picture is not made anew)
  gl.calls.length = 0;
  assert.equal(R.mask(F, 200, 100, 100, 50, false), tex);
  assert.equal(gl.calls.filter((x) => x[0] === 'texImage2D').length, 0);
  // (another size: made anew)
  assert.equal(R.mask(F, 300, 100, 100, 50, false), tex);
  assert.equal(gl.calls.filter((x) => x[0] === 'texImage2D').length, 1);
});

test('an ink that is kept to the regions is gathered inside them only, and laid as any other; without the regions\' picture it is laid wherever it falls', async () => {
  const gl = fakeGl(), R = await made(() => primsFor(gl)), F = createPrimFrame();
  F.poly([0, 0, 10, 0, 10, 10]);
  F.clip(true);
  F.group('#0000ff').cap(0, 0, 10, 0, 2, 1);
  F.flush();
  F.clip(false);
  F.group('#ff0000').cap(0, 0, 10, 0, 2, 1);
  F.group('#ff0000').tri(0, 0, 1, 0, 0, 1, 1);
  F.flush();
  const kept = (regions) => {
    gl.calls.length = 0;
    assert.ok(R.lay(F, 'dst', 200, 100, 100, 50, false, regions));
    const out = [];
    let clip = null;
    for (const x of gl.calls) {
      if (x[0] === 'uniform1f' && x[1] === 'uClip') clip = x[2];
      if (x[0] === 'drawArraysInstanced' || x[0] === 'drawArrays') out.push(clip);
    }
    return { out, bound: gl.calls.filter((x) => x[0] === 'bindTexture').map((x) => x[2]) };
  };
  const tex = R.mask(F, 200, 100, 100, 50, false);
  // (blue: gathered kept, laid; red's stretch and red's corner: gathered and laid, not kept)
  const a = kept(tex);
  assert.deepEqual(a.out, [1, 0, 0, 0, 0, 0]);
  assert.equal(a.bound[0], tex);
  assert.equal(a.bound[a.bound.length - 1], 'was:TEXTURE_BINDING_2D');
  const b = kept(null);
  assert.deepEqual(b.out, [0, 0, 0, 0, 0, 0]);
  assert.ok(b.bound[0] && b.bound[0] !== tex && b.bound[0].made === 'createTexture');
});

test('an ink at two strengths is two lists, each laid once and the one over the other, in the order they were first asked for', () => {
  const F = createPrimFrame();
  // (a wheel in one ink: its rim at full strength, the wedge a spoke swept at a quarter, the rim again)
  F.group('#0088ff', 16).cap(0, 0, 10, 0, 2, 1);
  F.group('#0088ff', 4).tri(0, 0, 1, 0, 0, 1, 0.25);
  F.group('#0088ff', 16).cap(10, 0, 20, 0, 2, 1);
  // (and another ink, whose name comes first)
  F.group('#0000aa', 16).cap(0, 5, 1, 5, 1, 1);
  F.flush();
  const d = F.data();
  assert.deepEqual(d.inks.map((k) => [Math.round(255 * k.b), k.cn, k.tn]), [[170, 1, 0], [255, 2, 0], [255, 0, 3]]);
  // (asked for with no strength, an ink is one list whatever its stretches' strengths)
  const P = createPrimFrame();
  P.group('#0088ff').cap(0, 0, 10, 0, 2, 1);
  P.group('#0088ff').cap(0, 0, 10, 0, 2, 0.25);
  P.flush();
  assert.equal(P.data().inks.length, 1);
  assert.equal(P.data().inks[0].cn, 2);
});

test('what the canvas fills and what it strokes are two lists of one ink at one strength, the one over the other', () => {
  const F = createPrimFrame();
  // (the wedge a fast spoke swept, filled; a faded line of ink that hides, stroked, at the same strength; and a
  // dot, filled, which goes with the wedge)
  F.group('#0088ff', 4, true).tri(0, 0, 1, 0, 0, 1, 0.25);
  F.group('#0088ff', 4).cap(0, 0, 10, 0, 2, 0.25);
  F.group('#0088ff', 4, true).cap(5, 5, 5, 5, 2, 0.25);
  F.group('#0088ff', 4).cap(10, 0, 20, 0, 2, 0.25);
  F.flush();
  const d = F.data();
  assert.deepEqual(d.inks.map((k) => [k.cn, k.tn]), [[1, 3], [2, 0]]);
  assert.deepEqual(Array.from(d.caps.subarray(0, CAP_STRIDE)), [5, 5, 5, 5, 2, 2, 0.25]);
  // (asked for again after a flush, both lists are empty)
  F.group('#0088ff', 4, true).cap(1, 1, 1, 1, 1, 0.25);
  F.flush();
  assert.deepEqual(F.data().inks.map((k) => [k.cn, k.tn]), [[1, 3], [2, 0], [1, 0]]);
});

test('where the picture is known, what lies off it is left out: a stretch by its width and a pixel, a triangle by its corners; with no picture named, and after a reset, all is kept', () => {
  const F = createPrimFrame();
  const lay = (G) => {
    G.cap(-40, 50, -9, 50, 2, 1);          // left of the picture: its end is 9 from the edge, its half width and a pixel 3
    G.cap(-40, 50, -2, 50, 2, 1);          // its round end reaches the picture
    G.cap(-40, 50, 300, 50, 2, 1);         // across the whole picture, both ends off it
    G.taper(110, -30, 110, -8, 1, 6, 1);   // above the picture, but 6 half wide at the nearer end and a pixel: 7 < 8, off
    G.taper(110, -30, 110, -6, 1, 6, 1);   // the same a little nearer: kept
    G.cap(50, 140, 60, 131, 3, 1);         // under the picture
    G.cap(205, 20, 230, 90, 3, 1);         // right of it
    G.cap(50, 50, 50, 50, 3, 1);           // a dot in it
    G.tri(-30, 10, -10, 40, -2, 90, 1);    // left of it, every corner
    G.tri(-30, 10, -10, 40, 5, 90, 1);     // one corner in
    G.tri(10, 300, 100, 150, 190, 300, 1); // under it
    G.tri(-500, -500, 900, -500, 100, 900, 1); // round the whole picture, no corner in it
  };
  F.box(200, 100);
  lay(F.group('#111', 16));
  F.flush();
  assert.deepEqual(F.counts(), { caps: 4, tris: 2, inks: 1, regions: 0, off: 6 });
  const d = F.data(), c = (i) => Array.from(d.caps.subarray(CAP_STRIDE * i, CAP_STRIDE * (i + 1)));
  assert.deepEqual(c(0), [-40, 50, -2, 50, 2, 2, 1]);
  assert.deepEqual(c(1), [-40, 50, 300, 50, 2, 2, 1]);
  assert.deepEqual(c(2), [110, -30, 110, -6, 1, 6, 1]);
  assert.deepEqual(c(3), [50, 50, 50, 50, 3, 3, 1]);
  // (a reset forgets the picture: a frame that names none keeps everything, as the lists did before)
  F.reset();
  lay(F.group('#111', 16));
  F.flush();
  assert.deepEqual(F.counts(), { caps: 8, tris: 4, inks: 1, regions: 0, off: 0 });
  // (a picture of no size is no picture)
  F.reset(); F.box(0, 100);
  lay(F.group('#111', 16));
  F.flush();
  assert.equal(F.counts().caps, 8);
});

test('a place that is no number is no place: it is left out and counted, with a picture named or without', () => {
  const bad = [NaN, Infinity, -Infinity];
  for (const box of [true, false]) {
    const F = createPrimFrame();
    if (box) F.box(200, 100);
    const G = F.group('#111', 16);
    let asked = 0;
    // every argument that is a place, in turn, of each of the three things a list takes
    for (const b of bad) {
      for (let k = 0; k < 4; k++) { const a = [50, 50, 60, 60]; a[k] = b; G.cap(a[0], a[1], a[2], a[3], 2, 1); asked++; }
      for (let k = 0; k < 4; k++) { const a = [50, 50, 60, 60]; a[k] = b; G.taper(a[0], a[1], a[2], a[3], 1, 3, 1); asked++; }
      for (let k = 0; k < 6; k++) { const a = [50, 50, 60, 60, 55, 70]; a[k] = b; G.tri(a[0], a[1], a[2], a[3], a[4], a[5], 1); asked++; }
    }
    // (two places that are far apart and whole are places still)
    G.cap(-1e30, 50, 1e30, 50, 2, 1);
    G.cap(50, 50, 60, 60, 2, 1);
    G.tri(50, 50, 60, 60, 55, 70, 1);
    F.flush();
    const n = F.counts();
    assert.equal(n.off, asked, `${box ? 'with a picture' : 'with none'}: each of the ${asked} is left out and counted (${n.off})`);
    assert.equal(n.caps, 2, 'the whole stretches are kept');
    assert.equal(n.tris, 1, 'and the whole triangle');
    const d = F.data();
    for (let i = 0; i < CAP_STRIDE * n.caps; i++) assert.ok(Number.isFinite(d.caps[i]), 'nothing that is no number is in the list');
  }
});
