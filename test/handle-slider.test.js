// A cut's slider on oo and ooo, with the Surface printed: the body stays as it is and only the pattern moves on it, so each
// frame works out where the pattern lies and nothing else (handle-domain.js, double-mesh.js, gl3-printed.js, gl3.js). On Wed 23
// Dec 2026 his laptop lost 64 pictures in 74 seconds of these sliders on ooo, and every frame of them made the closed body
// anew, laid it twice on the card and mapped each hexagon that had not changed onto itself. Held here: what is kept from one frame
// to the next gives what is worked out from nothing, whatever the order of the sliders, and it is not sent again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toDisc } from '../src/hyp.js';
import { makeModel, setLen, setTw } from '../src/model.js';
import { whole } from '../src/in-steps.js';
import { onOpening, openingSheet } from '../src/handle-domain.js';
import { DOUBLE, doubleDomain } from '../src/double-domain.js';
import { TRIPLE, tripleDomain } from '../src/triple-domain.js';
import { bodyOf } from '../src/double-mesh.js';
import { printedUnfold } from '../src/printed-unfold.js';
import { makeOpen, openShape } from '../src/open-unfold.js';
import { modelPose } from '../src/gl3-model.js';
import { skinPrint } from '../src/skin-print.js';
import { nearCopies } from '../src/printed-near.js';
import { createStage3 } from '../src/gl3.js';
import { shaderCompile } from '../src/shader-compile.js';
import { createMotionPacer } from '../src/vendor/motion/motion-60hz.js';

const FAMILIES = [['oo', DOUBLE, doubleDomain, 'double'], ['ooo', TRIPLE, tripleDomain, 'triple']];
/** The surface with its cuts moved: { cut: [Length, Twist] }, either of them null for as it opens. */
function moved(sig, by = {}) {
  const m = makeModel(sig);
  for (const [c, [len, tw]] of Object.entries(by)) { if (len !== null) setLen(m, +c, len); if (tw !== null) setTw(m, +c, tw); }
  return m;
}
/** It on its way open. */
const opening = (m, closed) => { whole(makeOpen(m)); return openShape(m, closed); };
const farthest = (a, b) => { assert.equal(a.length, b.length); let most = 0; for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i])); return most; };

test('the sheet, laid once, has each point where it is by itself, however the sliders were moved before', () => {
  // (Lengths before Twists and after them: what a point brings to the map is kept from the first Length on)
  const WAYS = [{ 1: [null, 0.21] }, {}, { 2: [2.7, null] }, { 1: [null, 0.21] }, { 1: [2.4, -0.16], 2: [1.7, 0.23], 3: [3.3, -0.11] }, { 3: [null, 0.4] }, {}];
  for (const [sig, family, domainOf] of FAMILIES) {
    const { sheet } = whole(bodyOf(family));
    for (const by of WAYS) {
      const d = domainOf(moved(sig, by)), uv = d.uv(sheet);
      for (let i = 0; i < sheet.n; i += 23) {
        const p = toDisc(d.point(sheet.U.subarray(3 * i, 3 * i + 3), sheet.piece[i]));
        assert.ok(Math.hypot(uv[2 * i] - p[0], uv[2 * i + 1] - p[1]) < 1e-6, `${sig} ${JSON.stringify(by)}, point ${i}: ${uv.subarray(2 * i, 2 * i + 2)} for ${p}`);
      }
    }
  }
});

test('a hexagon whose Lengths stand as they were goes the short way, to where the long one leads', () => {
  for (const [sig, family, domainOf] of FAMILIES) {
    const { sheet } = whole(bodyOf(family));
    const mapped = [], told = { ...sheet, shares(h) { mapped.push(h); return sheet.shares(h); } };
    for (const tw of [0, 0.17, -0.38]) {
      const twists = Object.fromEntries([1, 2, 3].map((c) => [c, [null, tw * (4 - c) / 3]])), at = domainOf(moved(sig, twists)).uv(told);
      assert.deepEqual(mapped, [], `${sig}, twisted by ${tw}: no Length has changed, and no hexagon is mapped`);
      // (every Length longer by a hair, which no number of the mesh is fine enough to hold: and the whole map is made)
      const m = moved(sig, twists);
      for (const c of Object.keys(m.st.cuts)) setLen(m, +c, m.st.cuts[c].len + 1e-9);
      assert.ok(farthest(at, domainOf(m).uv(told)) < 1e-6, `${sig}, twisted by ${tw}`);
      assert.deepEqual(mapped.splice(0), [...new Set(sheet.hex)].sort());
    }
    // (the Length of one handle is its own hexagon's business: for the points of the others nothing is worked out)
    const fresh = onOpening({ ...sheet }, openingSheet(family));
    domainOf(moved(sig, { 2: [2.6, null] })).uv(fresh);
    const { w } = fresh.shares(1);
    assert.ok(fresh.hex.every((h, i) => w.subarray(6 * i, 6 * i + 6).some((x) => x > 0) === (h === 1)), sig);
  }
});

test('one closed body for every Length and Twist, and only the pattern lies elsewhere on it', () => {
  for (const [sig] of FAMILIES) {
    const of = (by) => printedUnfold(moved(sig, by), { disc: true }).mesh.at(1), A = of({}), B = of({ 1: [null, 0.3], 2: [2.6, null] });
    assert.ok(A.body && A.body === B.body && A.pos === B.pos && A.norm === B.norm && A.tri === B.tri, sig);
    assert.ok(A.pos === A.body.pos && A.norm === A.body.norm, `${sig}: what the card keeps is what it is told`);
    assert.ok(farthest(A.uv, B.uv) > 0.05, `${sig}: the pattern lies elsewhere on it`);
  }
});

/** A stage on a card that draws nothing and says what it is told: sent = the arrays, in turn; read = where each part of a print begins, in bytes. */
function stageOf(sent, read) {
  const gl = new Proxy({}, { get(o, k) {
    if (k in o || typeof k === 'symbol') return o[k];
    if (/^[A-Z][A-Z\d_]*$/.test(k)) return (o[k] = [...k].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 65521, 7));
    if (k === 'bufferData' || k === 'bufferSubData') return (...a) => { const data = a.find((x) => ArrayBuffer.isView(x)); if (data) sent.push(data); };
    if (k === 'vertexAttribPointer') return (slot, ...a) => { if (slot === 3) read.push(a[4]); };
    if (k === 'getProgramParameter' || k === 'getShaderParameter') return (_, what) => what !== gl.ACTIVE_UNIFORMS && 1;
    if (k === 'checkFramebufferStatus') return () => gl.FRAMEBUFFER_COMPLETE;
    if (k === 'getParameter') return (what) => (what === gl.MAX_TEXTURE_SIZE ? 4096 : 0);
    if (k === 'getExtension') return () => null;
    return /^(create|getUniformLocation)/.test(k) ? () => ({}) : () => 0;
  } });
  const canvas = { width: 800, height: 600, style: {}, addEventListener() {}, setAttribute() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }), getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  gl.canvas = canvas;
  return createStage3(canvas, { appendChild() {}, removeChild() {}, style: {} }, { pacer: createMotionPacer({}), loop: { request() {} } });
}

test('while a slider moves, the card is sent where the pattern lies and nothing of the body; another figure is laid whole', async () => {
  const were = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  globalThis.document = { addEventListener() {}, createElement: () => ({ style: {}, getContext: () => null, addEventListener() {}, setAttribute() {}, remove() {} }) };
  try {
    const sent = [], read = [], stage = stageOf(sent, read);
    let at = 1000;
    /** What is sent for one picture of the closed figure (t: under 1 it is on its way open, by a shape of its own; parts: read off the nearest copies). */
    const show = (sig, by, t = 1, parts = false) => {
      const m = moved(sig, by), closed = printedUnfold(m, { disc: true }), shape = t < 1 ? opening(m, closed) : closed, { uv, tri } = shape.mesh.at(t);
      const near = parts ? nearCopies(m, skinPrint(m, 'quotient'), { uv, tri }, shape.home) : null;
      sent.length = read.length = 0;
      stage.setTorusUnfold({ t, tile: 0, shape, view: m.st.view, near });
      stage.setPose(modelPose(FAMILIES.find((f) => f[0] === sig)[3]));
      stage.render(at += 17);
      return { uv, tri, near, body: sent.filter((a) => a !== uv), all: sent.length };
    };
    // (the first figure that wears a print asks for the print's program, and is laid once that has come)
    show('oo', {});
    do await new Promise((r) => setTimeout(r, 20)); while (shaderCompile.getState().active);
    for (const sig of ['oo', 'ooo']) {
      const first = show(sig, {});
      assert.ok(sent.includes(first.uv) && sent.includes(first.tri) && first.body.length > 3, `${sig} is laid: ${first.all} arrays`);
      for (const by of [{ 1: [null, 0.05] }, { 1: [null, 0.1] }, { 2: [2.3, null] }, { 2: [2.4, 0.1] }]) {
        const { uv, all } = show(sig, by);
        assert.ok(all === 1 && sent[0] === uv, `${sig} ${JSON.stringify(by)}: ${all} arrays sent`);
      }
    }
    // (open a little and shut again: it opens by a sheet of its own, and the body comes back)
    assert.ok(show('ooo', {}, 0.9).body.length > 1);
    assert.ok(show('ooo', {}, 1).body.length > 1);
    assert.equal(show('ooo', { 1: [null, 0.2] }).all, 1);
    // (the bare figure between: what is lit under the pattern is laid again)
    stage.setTorusUnfold(null);
    stage.render(at += 17);
    assert.ok(show('ooo', { 1: [null, 0.2] }).body.length > 1);
    // (and where the pattern is read in parts, each is read from where its own places begin)
    for (const tw of [0.3, 0.1]) {
      const { near } = show('ooo', { 1: [null, tw], 2: [null, -0.2] }, 1, true);
      assert.ok(sent.includes(near.places) && sent.includes(near.tri));
      assert.deepEqual(read.slice(0, near.parts.length), near.parts.map((part) => 12 * part.from));
    }
  } finally { Object.assign(globalThis, were); }
});

test('how sound the mesh of the figure is is said of the one that stands, whoever asks and whenever, and of the last one where none stands', async () => {
  const were = { window: globalThis.window, document: globalThis.document };
  globalThis.window = { devicePixelRatio: 1, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) };
  globalThis.document = { addEventListener() {}, createElement: () => ({ style: {}, getContext: () => null, addEventListener() {}, setAttribute() {}, remove() {} }) };
  try {
    const stage = stageOf([], []), m = moved('oo'), whole = printedUnfold(m, { disc: true }), { pos, ...mesh } = whole.mesh.at(1);
    let at = 1000;
    /** The figure with so many of its places no place at all, laid whole. (Nobody asks how sound it is meanwhile: a slider lays one in every picture, and an episode asks now and then) */
    const show = (many) => {
      const own = pos.slice();
      for (let i = 0; i < many; i++) own[3 * i] = NaN;
      stage.setTorusUnfold({ t: 1, tile: 0, shape: { ...whole, mesh: { at: () => ({ ...mesh, pos: own, body: own }) } }, view: m.st.view, near: null });
      stage.setPose(modelPose('double'));
      stage.render(at += 17);
    };
    show(0);
    do await new Promise((r) => setTimeout(r, 20)); while (shaderCompile.getState().active);
    show(0);
    const sound = stage.meshStats();
    assert.equal(sound.nonFiniteVerts, 0);
    show(3); show(5);
    assert.equal(stage.meshStats().nonFiniteVerts, 5);
    assert.deepEqual(stage.meshStats(), stage.meshStats());
    show(2); show(0);
    assert.deepEqual(stage.meshStats(), sound);
    show(4); stage.setPose(null); stage.render(at += 17);
    assert.equal(stage.meshStats().nonFiniteVerts, 4, 'nothing has come in its place');
  } finally { Object.assign(globalThis, were); }
});
