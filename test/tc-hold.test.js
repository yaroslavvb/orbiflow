// "Time + Color", the hand on the fluid (src/fluid-hold-gl.js): the flow drawn towards what the assignment's law
// says it should be, so that the film found is the one that has the law. What is checked here without a GPU: what
// the fluid's piece hands the engine (each generator as a shuffle of the torus's own coordinates, with the part of the
// period it costs) is the law the jets are laid by; the ring of kept pictures gives the right two for a time; and the
// engine is wired for it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeModel } from '../src/model.js';
import { baseFluidDomain, buildFluidDomain, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { tcSet, tcClear, tcParse, tcInfo, tcUid } from '../src/tc-store.js';
import { buildJets, jetNozzles } from '../src/jets.js';
import { createHoldGL, holdBracket, HOLD_PROGRAMS, HOLD_VEL_FS, HOLD_VEL_H_FS, HOLD_LUT_H_FS, HOLD_VEL_S_SPEC, HOLD_RATE, HOLD_RATE_H, HOLD_RATE_S } from '../src/fluid-hold-gl.js';
import { buildFaceShader, SYNC_VEL_SPEC, CURL_SPEC, VORTICITY_SPEC } from '../src/fluid-sphere-shaders.js';
import { MAX_FLUID_WALLS, SYNC_VEL_FS, CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, ADVECT_VEL_FS } from '../src/fluid-shaders-sim.js';
import { createFluidGL } from '../src/fluid-gl.js';
import { holdOf } from '../src/fluid-gl-film.js';
import { createFluidLoop } from '../src/fluid-loop.js';
import { resetFlags } from '../src/flags.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';
import { tcGens, tcLocate } from '../src/tc-kernel.js';
import { EUCLID_FRIEZES, rosetteKey, rosetteStreams } from '../src/euclid-rosette.js';
import { wrapOf } from '../src/fluid-kept-gl.js';
import { ONE_SQUARE } from './_fluid-card.js';

tcSetRetryMs(0);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const wrapD = (x) => x - Math.round(x);

function lay(sig, text) {
  const m = makeModel(sig);
  tcClear();
  tcSet({ ...tcParse(text), sig: tcSigOf(m) });
  const d = buildFluidDomain(m);
  assert.ok(d && d.tc, `${sig} ${text}: the fluid's piece is made (${tcInfo().problem})`);
  return { d, jets: buildJets(m, d).jets };
}

/** Holds a flat piece's hand to the jets that are laid on it: `entries` generators that cost something, each of which carries every jet to its copy, so much of the period later. */
function isTheJetsLaw(sig, text, entries) {
  const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
  assert.ok(h && h.list.length === entries, `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
  assert.equal(holdOf(d), h, `${sig} ${text}: and the engine takes it`);
  assert.ok(Math.abs(h.part - d.tc.period / m) < 1e-12, 'one part of the period');
  const len = (du, dv) => Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]), sc = Math.hypot(d.e1[0], d.e1[1]);
  for (const g of h.list) {
    assert.ok((d.rosette || g.M.every(Number.isInteger)) && Math.abs(Math.abs(g.M[0] * g.M[3] - g.M[1] * g.M[2]) - 1) < 1e-9, 'a shuffle of the torus: whole numbers, one to one (a rosette\'s turns: any)');
    assert.ok(g.parts >= 0 && g.parts < m);
    for (const j of jets) {
      // the place that g⁻¹ carries the jet to holds a jet of the same nozzle, `parts` of the period earlier, headed as g⁻¹ heads it
      // (in a rosette's square, whose own turns are no shuffles either, that place itself and none a whole side off)
      const u = [g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0], g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1]].map((x) => (d.rosette ? x - Math.floor(x) : x));
      const head = [g.A[0] * j.ahead[0] + g.A[1] * j.ahead[1], g.A[2] * j.ahead[0] + g.A[3] * j.ahead[1]];
      const want = (((j.tph || 0) - g.parts / m) % 1 + 1) % 1;
      // (and in the colour that g carries to this jet's: "ink(g x) = σ(g) ink(x)")
      const found = jets.some((o) => o.src === j.src && Math.abs(wrapD((o.tph || 0) - want)) < 1e-9 && g.p[(o.tccNow || 0) % g.p.length] === (j.tccNow || 0) && d.syms.some((s) => {
        const du = wrapD(s.M[0] * u[0] + s.M[1] * u[1] + s.t[0] - o.uv[0]), dv = wrapD(s.M[2] * u[0] + s.M[3] * u[1] + s.t[1] - o.uv[1]);
        if (len(du, dv) > 1e-6 * sc) return false;
        const hx = s.A[0] * head[0] + s.A[1] * head[1], hy = s.A[2] * head[0] + s.A[3] * head[1];
        return Math.hypot(hx - o.ahead[0], hy - o.ahead[1]) < 1e-6;
      }));
      assert.ok(found, `${sig} ${text}: the jet ${j.name} has its copy ${g.parts}/${m} of a period earlier under a generator`);
    }
  }
  return d;
}

test('what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*632', 't2.1.0.1', 2], ['o', 't2.1.0', 1], ['*442', 't2.0.0.1', 1], ['333', 't3.1.2', 2], ['2222', 't2.1.0.0', 1], ['**', 't2.1.0.0', 1], ['*632', 'c2.0.1.0_t2.1.0.1', 3], ['*632', 'c2.1.0.1', 2]]) isTheJetsLaw(sig, text, entries);
  tcClear();
});

// "Only the sources follow the offsets" stood on the picture of every strip until Sun 27 Dec 2026, whose fluid was held to none. ∞∞ with two colours and half a
// period on its translation was his longest view of the day before.
test('all seven strips: every half, third, quarter and colouring that they take is handed to the hand whole, as a shuffle of the strip that leaves its ends where they are', () => {
  let taken = 0, long = 0;
  for (const sig of EUCLID_FRIEZES) {
    const m = makeModel(sig), k = tcGens(baseFluidDomain(m), 0).length;
    let own = 0;
    for (const head of ['t2', 't3', 't4', 'c2', 'c3']) for (let bits = 1; bits < (1 << k); bits++) {
      const parts = Array.from({ length: k }, (_, i) => (bits >> i) & 1), text = `${head}.${parts.join('.')}`;
      tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      if (!buildFluidDomain(m)?.tc) continue;                                     // (an offset that does not fit the group)
      const d = isTheJetsLaw(sig, text, parts.filter(Boolean).length);
      assert.ok(d.frieze && !d.tc.holdProblem, `${sig} ${text}: nothing is left out`);
      // (a strip goes round along itself alone: what a generator does across it is to keep it or to turn it over, about its middle line)
      for (const g of d.tc.hold.list) assert.ok(g.M[1] === 0 && g.M[2] === 0 && Math.abs(g.M[3]) === 1 && Math.abs(wrapD(g.t[1])) < 1e-12, `${sig} ${text}: the ends stay ends (${g.M} | ${g.t})`);
      own++; if (d.tcCells > 1) long++;
    }
    assert.ok(own >= 5, `${sig}: ${own} assignments`);
    taken += own;
  }
  assert.ok(taken >= 50 && long >= 25, `${taken} assignments, ${long} of them on a piece of several strips`);
  tcClear();
});

// (the rosettes the same day: until then theirs was held to none either, and with no hand the flow of 6• in thirds stood 88 % of its strength from its law)
test('every rosette that has a fluid: every half, third, quarter, fifth and colouring that it takes is handed to the hand whole, as a turn or a mirror about the middle of its square', () => {
  let taken = 0, oblique = 0;
  for (const mirror of [false, true]) for (let n = mirror ? 1 : 2; rosetteStreams(rosetteKey(n, mirror)); n++) {
    const sig = rosetteKey(n, mirror).replace(/\d\d/, '($&)'), m = makeModel(sig), k = tcGens(baseFluidDomain(m), 0).length;
    let own = 0;
    for (const head of ['t2', 't3', 't4', 't5', 'c2', 'c3']) for (let bits = 1; bits < (1 << k); bits++) {
      const parts = Array.from({ length: k }, (_, i) => (bits >> i) & 1), text = `${head}.${parts.join('.')}`;
      tcClear(); tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      if (!buildFluidDomain(m)?.tc) continue;                                     // (an offset that does not fit the group)
      const d = isTheJetsLaw(sig, text, parts.filter(Boolean).length);
      assert.ok(d.rosette && !d.tc.holdProblem, `${sig} ${text}: nothing is left out`);
      for (const { M, t } of d.tc.hold.list) {
        assert.ok(Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-9 && Math.abs(M[0] ** 2 + M[1] ** 2 - 1) < 1e-9, `${sig} ${text}: it keeps lengths (${M})`);
        assert.ok([0, 1].every((i) => Math.abs(wrapD(0.5 * (M[2 * i] + M[2 * i + 1]) + t[i] - 0.5)) < 1e-9), `${sig} ${text}: and the middle of the square (${t})`);
        if (!M.every((x) => Math.abs(x - Math.round(x)) < 1e-6)) oblique++;
      }
      own++;
    }
    // (no half fits 3•, no third 4•: of an odd order the parts are few. 7•, 11• take none of these)
    assert.ok(own >= 1 || [7, 11].includes(n), `${sig}: ${own} assignments`);
    taken += own;
  }
  assert.ok(taken >= 30 && oblique >= 15, `${taken} assignments, ${oblique} generators of them no shuffle of a grid`);
  tcClear();
});

// (the hyperbolic plane: a point folded into the fluid's piece over its walls, as the engine's table does it, with the
// motion that did it; the two unit directions of the chart at a point; Minkowski's product)
const onH = (q) => [q[0], q[1], Math.hypot(1, q[0], q[1])];
const mdot = (a, b) => a[0] * b[0] + a[1] * b[1] - a[2] * b[2];
function foldH(d, x) {
  let q = onH(x), M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let s = 0; s < 200; s++) {
    let best = null, bz = q[2] * (1 - 1e-9);
    for (const wl of d.walls) { const zn = q[2] * wl.w[2] - q[0] * wl.w[0] - q[1] * wl.w[1]; if (zn < bz) { bz = zn; best = wl; } }
    if (!best) return { q, M };
    q = onH(apply3(best.gInv, q)); M = mul3(best.gInv, M);
  }
  return null;
}
const frameH = (q) => {
  const zx = q[0] / (1 + q[2]), zy = q[1] / (1 + q[2]), k = 1 / (1 - zx * zx - zy * zy);
  return [[k * (1 + zx * zx - zy * zy), k * 2 * zx * zy, k * 2 * zx], [k * 2 * zx * zy, k * (1 - zx * zx + zy * zy), k * 2 * zy]];
};
/** A direction at q (its two parts in the chart's own frame), carried by the motion M to the point M q: its parts there. */
function carryDir(q, dir, M) {
  const [e1, e2] = frameH(q), v = [0, 1, 2].map((i) => dir[0] * e1[i] + dir[1] * e2[i]);
  const w = apply3(M, v), [f1, f2] = frameH(onH(apply3(M, q)));
  return [mdot(w, f1), mdot(w, f2)];
}

test('the hyperbolic plane: what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['733', 'c3.0.1_t3.0.1', 1], ['*2223', 't2.1.0.1.0', 2], ['2223', 't2.0.0.1', 1], ['*237', 't2.1.1.1', 3], ['3333', 't3.1.0.0', 1], ['o2', 't2.1.0', 1], ['2223', 'c2.0.1.0_t2.0.0.1', 2]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.equal(d.kind, 'H');
    assert.ok(h && h.kind === 'H' && h.list.length === Math.min(3, entries), `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    assert.ok(Math.abs(h.part - d.tc.period / m) < 1e-12, 'one part of the period');
    // every jet, brought into the fluid's piece
    const home = jets.map((j) => { const f = foldH(d, j.q); assert.ok(f, 'a jet folds into the piece'); return { j, q: f.q, dir: carryDir(onH(j.q), j.ahead, f.M) }; });
    for (const g of h.list) {
      assert.ok(g.G.length === 9 && g.parts >= 0 && g.parts < m);
      for (const a of home) {
        // the place that g⁻¹ carries the jet to holds a jet of the same nozzle, `parts` of the period earlier, headed as g⁻¹ heads it
        const f = foldH(d, apply3(g.G, a.q));
        assert.ok(f, 'the place folds into the piece');
        const dir = carryDir(a.q, a.dir, mul3(f.M, g.G));
        const want = (((a.j.tph || 0) - g.parts / m) % 1 + 1) % 1;
        const found = home.some((o) => o.j.src === a.j.src && Math.abs(wrapD((o.j.tph || 0) - want)) < 1e-9 && g.p[(o.j.tccNow || 0) % g.p.length] === (a.j.tccNow || 0)
          && Math.acosh(Math.max(1, -mdot(o.q, f.q))) < 1e-5 && Math.hypot(o.dir[0] - dir[0], o.dir[1] - dir[1]) < 1e-5);
        assert.ok(found, `${sig} ${text}: the jet ${a.j.name} (copy ${a.j.tcv}) has its copy ${g.parts}/${m} of a period earlier under a generator`);
      }
    }
  }
  tcClear();
});

test('the sphere: what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*532', 't2.1.1.1', 3], ['332', 't3.1.2', 2], ['422', 't2.1.0', 1], ['*332', 'c2.1.1.1', 3]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.equal(d.kind, 'S');
    assert.ok(h && h.kind === 'S' && h.list.length === entries, `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (const g of h.list) {
      // g⁻¹ is a turn or a mirror of the sphere: its transpose undoes it
      const GGt = mul3(g.G, [g.G[0], g.G[3], g.G[6], g.G[1], g.G[4], g.G[7], g.G[2], g.G[5], g.G[8]]);
      assert.ok(GGt.every((v, i) => Math.abs(v - (i % 4 === 0 ? 1 : 0)) < 1e-9), 'a turn or a mirror');
      for (const j of jets) {
        const c = j.copies[0], q = apply3(g.G, c.p), head = apply3(g.G, c.a);
        const want = (((j.tph || 0) - g.parts / m) % 1 + 1) % 1;
        // (the jet's copies under the symmetries that cost nothing: one of them stands there, headed so)
        const found = jets.some((o) => o.src === j.src && Math.abs(wrapD((o.tph || 0) - want)) < 1e-9 && g.p[(o.tccNow || 0) % g.p.length] === (j.tccNow || 0)
          && d.group.some((k) => dist(apply3(k, o.copies[0].p), q) < 1e-6 && dist(apply3(k, o.copies[0].a), head) < 1e-6));
        assert.ok(found, `${sig} ${text}: the jet ${j.name} (copy ${j.tcv}) has its copy ${g.parts}/${m} of a period earlier under a generator`);
      }
    }
  }
  tcClear();
});

test('no assignment, or one whose every generator costs nothing: no hand', () => {
  const m = makeModel('*632');
  tcClear();
  assert.equal(buildFluidDomain(m).tc, undefined);
  for (const sig of ['*532', '2223']) { tcClear(); assert.equal(buildFluidDomain(makeModel(sig)).tc, undefined, `${sig}: no assignment`); }
  tcClear();
});

test('the ring of kept pictures: the two that stand round a time', () => {
  const times = new Float64Array(6);
  // pictures at 0, 0.1, ..., written round the ring
  let head = 0, count = 0;
  const put = (t) => { times[head] = t; head = (head + 1) % 6; count = Math.min(6, count + 1); };
  assert.equal(holdBracket(times, head, count, 0), null, 'nothing kept');
  put(0);
  assert.equal(holdBracket(times, head, count, 0), null, 'one picture is no pair');
  put(0.1); put(0.2); put(0.3);
  let b = holdBracket(times, head, count, 0.25);
  assert.ok(b && times[b.a] === 0.2 && times[b.b] === 0.3 && Math.abs(b.mix - 0.5) < 1e-9);
  assert.equal(holdBracket(times, head, count, 0.31), null, 'later than the latest');
  assert.equal(holdBracket(times, head, count, -0.01), null, 'earlier than the earliest');
  put(0.4); put(0.5); put(0.6); put(0.7);                   // (the ring has gone round: 0 and 0.1 are written over)
  assert.equal(holdBracket(times, head, count, 0.15), null, 'no longer kept');
  b = holdBracket(times, head, count, 0.62);
  assert.ok(b && Math.abs(times[b.a] - 0.6) < 1e-12 && Math.abs(times[b.b] - 0.7) < 1e-12 && Math.abs(b.mix - 0.2) < 1e-9);
  b = holdBracket(times, head, count, 0.2);
  assert.ok(b && times[b.a] === 0.2 && b.mix === 0, 'the earliest kept, exactly');
});

/**
 * A WebGL2 that draws nothing and keeps what it is asked: each program's fragment shader (`fs`), the uniforms it was
 * last given, and every draw in order, with its program and its uniforms as they stood (`draws`), and the textures
 * then bound at each unit (`tex`, by the unit's number, `gl.TEXTURE0 + n`), each with the size and the format it was
 * made in (`made`). `page()` puts it behind the canvas a fluid engine makes, and `restore()` takes it away.
 */
function recordingGl() {
  let id = 1;
  const draws = [], names = new Map();
  let cur = null, unit = 0;
  // (the texture bound last at each unit, whatever its target: what a sampler of that unit reads at a draw)
  const bound = new Map();
  const store = (loc, v) => { if (loc && loc.p) loc.p.set[loc.name] = v; };
  const known = {
    VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, ACTIVE_UNIFORMS: 0x8b86, FRAMEBUFFER_COMPLETE: 0x8cd5,
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    createShader: (type) => ({ id: id++, type, src: '' }),
    createProgram: () => ({ id: id++, fs: '', uniforms: [], set: {} }),
    shaderSource: (s, src) => { s.src = String(src); s.uniforms = [...s.src.matchAll(/uniform\s+\w+\s+(\w+)(?:\[[^\]]+\])?\s*;/g)].map((m) => m[1]); },
    attachShader: (p, s) => { p.uniforms = [...new Set([...p.uniforms, ...(s.uniforms || [])])]; if (s.type === known.FRAGMENT_SHADER) p.fs = s.src; },
    getProgramParameter: (p, what) => (what === known.ACTIVE_UNIFORMS ? p.uniforms.length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i], size: 1, type: 0 }), getUniformLocation: (p, name) => ({ p, name }),
    checkFramebufferStatus: () => known.FRAMEBUFFER_COMPLETE,
    useProgram: (p) => { cur = p; },
    activeTexture: (u) => { unit = u; },
    bindTexture: (_target, tex) => { bound.set(unit, tex); },
    texImage2D: (_target, _level, internal, w, h, _border, format, type) => { const t = bound.get(unit); if (t) t.made = { internal, format, type, w, h }; },
    drawArrays: () => { draws.push({ p: cur, u: cur ? { ...cur.set } : {}, tex: new Map(bound) }); },
    uniform1f: store, uniform1i: store,
    uniform2f: (loc, ...v) => store(loc, v), uniform3f: (loc, ...v) => store(loc, v), uniform4f: (loc, ...v) => store(loc, v),
    uniformMatrix3fv: (loc, _t, v) => store(loc, Array.from(v)),
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  const canvas = { style: {}, width: 0, height: 0, setAttribute() {}, getAttribute() {}, addEventListener() {}, getContext: (kind) => (kind === 'webgl2' ? gl : null) };
  const before = globalThis.document;
  return {
    gl, draws,
    overlay: { width: 800, height: 600, parentElement: { insertBefore() {} }, setAttribute() {} },
    page() { globalThis.document = { createElement: () => canvas }; },
    restore() { if (before === undefined) delete globalThis.document; else globalThis.document = before; },
  };
}

test('the engine is wired for the hand: a flat piece, a hyperbolic one and a sphere ask for it, the loop gives it the jets\' clock, the page can set its strength', () => {
  const api = read('src/page-api.js');
  assert.ok(HOLD_RATE > 0.05 && HOLD_RATE <= 2, `a hand of ${HOLD_RATE} a second (the model fluid: 0.1 to 1 finds the film, 4 does not settle; the page: the stronger the better, up to the 1.6 tried)`);
  for (const u of ['uVelocity', 'uPastA0', 'uPastB0', 'uPastA1', 'uPastB1', 'uPastA2', 'uPastB2', 'uMixW0', 'uMixW1', 'uMixW2', 'uGM0', 'uGT0', 'uGA0', 'uRes', 'uCopy', 'uRate']) {
    assert.ok(HOLD_VEL_FS.includes(u), `the shader has ${u}`);
  }
  for (const u of ['uVelocity', 'uFoldSim', 'uLut0', 'uLut1', 'uLut2', 'uPastA0', 'uPastB0', 'uPastA2', 'uPastB2', 'uMixW0', 'uMixW2', 'uRate']) {
    assert.ok(HOLD_VEL_H_FS.includes(u), `the hyperbolic pull has ${u}`);
  }
  for (const u of ['uWallCount', 'uMaxFoldSteps', 'uInradiusCosh', 'uDomCenter', 'uDomHalf', 'uRes', 'uPreM', 'uPreDet', 'WallBlock']) {
    assert.ok(HOLD_LUT_H_FS.includes(u), `the table's shader has ${u}`);
  }
  assert.ok(api.includes('hold: (k) =>'), 'orbiflow.fluid.hold');
  assert.ok(HOLD_RATE_H >= HOLD_RATE && HOLD_RATE_H <= 4 && HOLD_RATE_S >= HOLD_RATE && HOLD_RATE_S <= 4, 'the stronger hands of the hyperbolic plane and the sphere');
  for (const w of [1, 3, 6]) {
    const fs = buildFaceShader(HOLD_VEL_S_SPEC, w);
    for (const u of ['uVelocity', 'uPastA0', 'uPastB2', 'uMixW0', 'uG0', 'uG2', 'uRes', 'uCopy', 'uRate']) assert.ok(fs.includes(u), `the sphere's pull, ${w} faces a pass, has ${u}`);
  }

  // The fluid's piece carries the hand: a flat one, and a hyperbolic one and a sphere too, each with one part of the period.
  const piece = (sig, text) => { if (!text) { tcClear(); return buildFluidDomain(makeModel(sig)); } const { d } = lay(sig, text); return d; };
  for (const [sig, text, kind] of [['*632', 't2.1.0.1', undefined], ['*2223', 't2.1.0.1.0', 'H'], ['*23i', 't2.1.0.0', 'H'], ['*532', 't2.1.1.1', 'S']]) {
    const d = piece(sig, text), h = d.tc.hold;
    assert.ok(h && h.list.length > 0 && h.kind === kind && Math.abs(h.part - d.tc.period / d.tc.m) < 1e-12, `${sig} ${text}: the fluid's piece carries it (${h ? h.kind : 'none'}, ${h ? h.part : '-'})`);
    // (with the assignment's number in its key: a new assignment, even in the same words, is another hand, whose past
    // the engine lets go when the key changes, fluid-hold-gl.js; a slider's rewrite of the same one keeps the number)
    const uid = tcUid();
    assert.ok(d.tc.uid === uid && h.key.startsWith(uid + '|') && (kind === undefined || h.uid === uid), `${sig} ${text}: the hand carries the assignment's number ${uid} (${h.key.split('|')[0]}, ${h.uid})`);
    const again = piece(sig, text).tc.hold;
    assert.ok(again.key !== h.key && again.key.startsWith(tcUid() + '|'), `${sig} ${text}: the same words set again are another hand (${again.key.split('|')[0]} after ${h.key.split('|')[0]})`);
  }

  const rec = recordingGl();
  const isPull = (e) => e.p && ((e.p.fs === HOLD_VEL_FS && e.u.uCopy === 0) || e.p.fs === HOLD_VEL_H_FS);
  const is = (fs) => (e) => e.p && e.p.fs === fs;
  try {
    resetFlags(); rec.page();
    const engine = (d) => { const f = createFluidGL(rec.overlay, { gpuClass: 'desktop_high' }); f.setVisible(true); f.setDomain(d, { preserve: false, burst: false, chart: 'disc' }); return f; };
    // (the hand's clock goes a tenth of a second a step, the fluid's a sixtieth: it has a past to pull to within a few dozen steps)
    const run = (f, n, t0 = 0) => { for (let i = 1; i <= n; i++) { f.setHoldClock(t0 + 0.1 * i); f.step(1 / 60); } return t0 + 0.1 * n; };
    // (under a fast drag at a lower quality every other step is left out, and the next one carries its time: the first
    // step whose vorticity is given more than a sixtieth, with the hand's pull in it)
    const halfCadence = (f, t0, pullOf = isPull, vortOf = is(VORTICITY_FS)) => {
      for (let i = 1; i <= 6; i++) {
        rec.draws.length = 0; f.setHoldClock(t0 + 0.1 * i);
        f.step(1 / 60, { motionAlpha: 0.6, tier: 1, movingTouch: true });
        const vort = rec.draws.find(vortOf), pull = rec.draws.find(pullOf);
        if (vort && pull && vort.u.uDt > 1.5 / 60) return { dt: vort.u.uDt, pull };
      }
      return null;
    };

    // Which pieces ask for the hand: a flat piece, a frieze and a rosette too, and a hyperbolic one, with cusps too (his note of Fri 11 Dec 2026,
    // 22:46); not a flat piece handed a curved hand, nor a hyperbolic piece handed a flat one or with no walls.
    const flatHold = piece('*632', 't2.1.0.1').tc.hold, hypHold = piece('*2223', 't2.1.0.1.0').tc.hold;
    const asks = (d) => engine(d).holdStats().on;
    assert.equal(asks(piece('*632', 't2.1.0.1')), true, 'a flat piece with an assignment that costs something');
    assert.equal(asks(piece('2222', 't2.1.0.0')), true, 'another wallpaper');
    for (const [sig, text] of [['*22i', 't2.1.0'], ['ii', 't2.1'], ['2*i', 't2.1.1']]) {
      const d = piece(sig, text);
      assert.ok(d.frieze && d.tc.hold, `${sig} ${text}: a frieze whose piece carries a hand`);
      assert.equal(asks(d), true, `${sig} ${text}: a frieze asks for it`);
    }
    const ros = piece('*5.', 't2.1.1');
    assert.ok(ros.rosette && ros.tc.hold, '*5. is a rosette whose piece carries a hand');
    assert.equal(asks(ros), true, 'a rosette asks for it');
    const flat = piece('*632', 't2.1.0.1');
    assert.equal(asks({ ...flat, tc: { ...flat.tc, hold: { ...flatHold, kind: 'H' } } }), false, 'nor a flat piece handed a curved hand');
    assert.equal(asks(piece('*2223', 't2.1.0.1.0')), true, 'a hyperbolic piece');
    assert.equal(asks(piece('*23i', 't2.1.0.0')), true, 'and one with cusps');
    const hyp = piece('*2223', 't2.1.0.1.0');
    assert.equal(asks({ ...hyp, tc: { ...hyp.tc, hold: { ...hypHold, kind: undefined } } }), false, 'not a hyperbolic piece handed a flat hand');
    assert.equal(asks({ ...hyp, walls: [] }), false, 'nor one with no walls');
    assert.equal(asks({ ...hyp, walls: undefined }), false, 'nor one whose walls are not a list');
    assert.equal(asks(piece('*632', '')), false, 'no assignment, no hand');

    // On a flat and a hyperbolic piece: in a step, the hand pulls before the flow is worked on (curl, vorticity,
    // pressure, advection), by the time this step advances, and then the piece's own symmetries are given again.
    for (const [sig, text, pull] of [['*632', 't2.1.0.1', HOLD_VEL_FS], ['ii', 't2.1', HOLD_VEL_FS], ['*22i', 't2.1.0.0', HOLD_VEL_FS], ['2*i', 't2.1.1', HOLD_VEL_FS], ['*5.', 't2.1.1', HOLD_VEL_FS], ['4.', 't4.1', HOLD_VEL_FS], ['*2223', 't2.1.0.1.0', HOLD_VEL_H_FS], ['*23i', 't2.1.0.0', HOLD_VEL_H_FS]]) {
      const d = piece(sig, text), f = engine(d);
      run(f, 45);
      rec.draws.length = 0;
      f.setHoldClock(4.6); f.step(1 / 60);
      const st = f.holdStats(), step = rec.draws, at = step.findIndex(isPull);
      assert.ok(st.on && st.pulls > 0 && at >= 0 && step[at].p.fs === pull, `${sig} ${text}: the hand pulls (${st.pulls} pulls)`);
      if (d.kind === 'E') assert.equal(step[at].u.uDisc, d.rosette ? 1 : 0, `${sig} ${text}: a rosette's turns keep the disc in its square, and nothing is pulled past it`);
      assert.equal(st.rate, d.kind === 'H' || d.rosette ? HOLD_RATE_H : HOLD_RATE, `${sig} ${text}: as strongly as it opens there`);
      for (const fs of [CURL_FS, VORTICITY_FS, DIVERGENCE_FS, PRESSURE_FS, ADVECT_VEL_FS]) {
        const k = step.findIndex(is(fs));
        assert.ok(k > at, `${sig} ${text}: before the flow is worked on`);
      }
      assert.ok(is(SYNC_VEL_FS)(step[at + 1]) && is(CURL_FS)(step[at + 2]), `${sig} ${text}: and then the piece's own symmetries again`);
      const vort = step.find(is(VORTICITY_FS));
      assert.equal(vort.u.uDt, 1 / 60, `${sig} ${text}: the step's own time`);
      assert.ok(Math.abs(step[at].u.uRate - (1 - Math.exp(-st.rate * Math.min(0.1, vort.u.uDt)))) < 1e-12, `${sig} ${text}: the hand pulls by the time this step advances (${step[at].u.uRate})`);
      assert.ok(Math.abs(st.clock - 4.6) < 1e-12, `${sig} ${text}: on the clock it is told`);
      if (d.kind === 'H') assert.ok(st.tables >= 1, `${sig} ${text}: the generators' tables are baked`);
      // Delayed copies must retain every intermediate pull during the
      // gesture. The sum of two ticks does not describe the same history.
      for (let i = 1; i <= 6; i++) {
        rec.draws.length = 0;
        f.setHoldClock(4.6 + 0.1 * i);
        f.step(1 / 60, { motionAlpha: 0.6, tier: 1, movingTouch: true });
        const tick = rec.draws.find(isPull);
        assert.equal(rec.draws.find(is(VORTICITY_FS))?.u.uDt, 1 / 60, `${sig} ${text}: swipe step ${i}`);
        assert.ok(tick && Math.abs(tick.u.uRate - (1 - Math.exp(-st.rate / 60))) < 1e-12,
          `${sig} ${text}: swipe pull ${i}`);
      }
      // The same generators with a colour swap but no delay can still
      // combine steps. The pull must use the full time carried forward.
      const colour = text.replace(/^t/, 'c'), plain = engine(piece(sig, colour));
      run(plain, 45);
      const late = halfCadence(plain, 4.6);
      assert.ok(late, `${sig} ${colour}: a step carried the time of one left out`);
      assert.ok(Math.abs(late.pull.u.uRate - (1 - Math.exp(-plain.holdStats().rate * Math.min(0.1, late.dt)))) < 1e-12,
        `${sig} ${colour}: the hand pulls by that step's time, ${late.dt}`);
    }
    // (the tables: baked once for the piece, with its walls; a step without the piece would bake none and pull nothing)
    for (const [sig, text] of [['*2223', 't2.1.0.1.0'], ['*23i', 't2.1.0.0']]) {
      const d = piece(sig, text), f = engine(d);
      rec.draws.length = 0;
      run(f, 45);
      const bakes = rec.draws.filter(is(HOLD_LUT_H_FS));
      assert.ok(bakes.length >= 1 && bakes.every((e) => e.u.uWallCount === Math.min(MAX_FLUID_WALLS, d.walls.length)), `${sig} ${text}: the tables are baked for the piece's ${d.walls.length} walls (${bakes.map((e) => e.u.uWallCount).join(', ')})`);
      assert.ok(f.holdStats().pulls > 0, `${sig} ${text}: and the hand pulls with them`);
    }

    // The strength the page sets: the hand pulls by it, and 0 is no hand at all.
    const fs = engine(piece('*632', 't2.1.0.1'));
    run(fs, 45);
    assert.equal(fs.setHold(2.5), 2.5);
    rec.draws.length = 0; fs.setHoldClock(4.6); fs.step(1 / 60);
    const pulled = rec.draws.find(isPull);
    assert.ok(pulled && Math.abs(pulled.u.uRate - (1 - Math.exp(-2.5 / 60))) < 1e-12 && fs.holdStats().rate === 2.5, 'the strength it is given');
    fs.setHold(0);
    rec.draws.length = 0; fs.setHoldClock(4.7); fs.step(1 / 60);
    assert.equal(rec.draws.filter(isPull).length, 0, 'a strength of 0: no pull');

    // The sphere: its own engine steps the hand with the jets' clock and the strength it is told, before the flow is
    // worked on, and then the piece's own symmetries again; and it leaves its eddies of noise out while the hand holds
    // the flow to an assignment (told a strength of 0, the fluid is alone again, eddies and all).
    const sphereFs = (spec) => new Set([1, 2, 3, 4, 5, 6].map((w) => buildFaceShader(spec, w)));
    const S = { hold: sphereFs(HOLD_VEL_S_SPEC), sync: sphereFs(SYNC_VEL_SPEC), curl: sphereFs(CURL_SPEC), vort: sphereFs(VORTICITY_SPEC) };
    const isS = (set) => (e) => !!(e && e.p && set.has(e.p.fs));
    const sPull = (e) => isS(S.hold)(e) && e.u.uCopy === 0;
    const sd = piece('*532', 't2.1.1.1'), sf = engine(sd);
    let t = run(sf, 45);
    rec.draws.length = 0; sf.setHoldClock(t += 0.1); sf.step(1 / 60);
    let sst = sf.holdStats(), sstep = rec.draws, sat = sstep.findIndex(sPull);
    assert.ok(sst.on && sst.kind === 'S' && sst.pulls > 0 && sat >= 0, `the sphere's hand pulls (${sst.pulls})`);
    assert.ok(Math.abs(sst.clock - t) < 1e-12, `with the jets' clock it is told (${sst.clock})`);
    assert.ok(isS(S.sync)(sstep[sat + 1]) && isS(S.curl)(sstep[sat + 2]) && sstep.findIndex(isS(S.vort)) > sat + 2, 'before the flow is worked on, and then the piece\'s own symmetries again');
    let svort = sstep.find(isS(S.vort));
    assert.ok(Math.abs(sstep[sat].u.uRate - (1 - Math.exp(-sst.rate * Math.min(0.1, svort.u.uDt)))) < 1e-12 && svort.u.uDt === 1 / 60, 'by the time this step advances');
    // (on the flow's own grid and in its own format: the pull is drawn at the flow's size and the picture it keeps at
    // the ring's, at most 96 a side; the pictures it pulls towards are cubes of that size, made as the flow's are)
    const kept = sstep.find((e) => isS(S.hold)(e) && e.u.uCopy === 1), grid = svort.u.uRes, spull = sstep[sat];
    assert.ok(kept && spull.u.uRes === grid && kept.u.uRes === Math.min(grid, 96), `the sphere's hand on the flow's grid: the pull at ${spull.u.uRes}, the picture kept at ${kept && kept.u.uRes}, the flow's ${grid}`);
    const madeOf = (e, sampler) => { const tex = e.tex.get(rec.gl.TEXTURE0 + e.u[sampler]); return tex && tex.made; };
    const flowMade = madeOf(spull, 'uVelocity');
    const pasts = sd.tc.hold.list.slice(0, 3).flatMap((g, i) => (g.parts > 0 && (spull.u['uMixW' + i] || [])[1] > 0 ? [`uPastA${i}`, `uPastB${i}`] : []));
    assert.ok(flowMade && flowMade.w === grid && pasts.length >= 2, `the pull reads the flow (${flowMade && flowMade.w} a side) and pictures kept (${pasts.join(', ')})`);
    for (const nm of pasts) {
      const pic = madeOf(spull, nm), say = (x) => (x ? [x.w, x.internal, x.format, x.type].join(' ') : 'none');
      assert.ok(pic && pic.w === kept.u.uRes && pic.internal === flowMade.internal && pic.format === flowMade.format && pic.type === flowMade.type, `the sphere's hand keeps its pictures as the flow is made (${nm}: ${say(pic)}; the flow: ${say(flowMade)})`);
    }
    assert.equal(svort.u.uCalm, 1, 'no eddies of noise while the hand holds the flow');
    assert.match(svort.p.fs, /if\s*\(\s*uCurlStrength\s*>\s*0\.0\s*&&\s*sp0\s*>\s*0\.05\s*&&\s*uCalm\s*<\s*0\.5\s*\)\s*\{/, 'the noise is left out where the vorticity is told to be calm');
    const slate = halfCadence(sf, t += 0.1, sPull, isS(S.vort));
    t += 0.6;
    assert.ok(slate && Math.abs(slate.pull.u.uRate - (1 - Math.exp(-sf.holdStats().rate * Math.min(0.1, slate.dt)))) < 1e-12, `a step that carries the time of one left out: the sphere's hand pulls by it (${slate && slate.dt})`);
    assert.equal(sf.setHold(2.25), 2.25);
    rec.draws.length = 0; sf.setHoldClock(t += 0.1); sf.step(1 / 60);
    sst = sf.holdStats(); sat = rec.draws.findIndex(sPull); svort = rec.draws.find(isS(S.vort));
    assert.ok(sst.rate === 2.25 && Math.abs(rec.draws[sat].u.uRate - (1 - Math.exp(-2.25 / 60))) < 1e-12, 'the strength reaches the sphere\'s step');
    sf.setHold(0);
    rec.draws.length = 0; sf.setHoldClock(t += 0.1); sf.step(1 / 60);
    assert.ok(rec.draws.filter(sPull).length === 0 && rec.draws.find(isS(S.vort)).u.uCalm === 0, 'told a strength of 0: no pull, and the eddies are back');
    sf.setHold(null);
    sf.setDomain(piece('*532', ''), { preserve: false, burst: false, chart: 'disc' });
    rec.draws.length = 0; sf.setHoldClock(t += 0.1); sf.step(1 / 60);
    assert.ok(rec.draws.filter(sPull).length === 0 && rec.draws.find(isS(S.vort)).u.uCalm === 0, 'no assignment: no pull, and the eddies as ever');
  } finally {
    rec.restore();
    resetFlags();
    tcClear();
  }

  // The loop: every step of the fluid with the jets is told the jets' clock first: a step of the jets, a frame and a shot.
  const loopRec = recordingGl();
  try {
    resetFlags(); loopRec.page();
    const m = makeModel('*632');
    tcClear(); tcSet({ ...tcParse('t2.1.0.1'), sig: tcSigOf(m) });
    const loop = createFluidLoop({
      canvas: loopRec.overlay, getModel: () => m, getPrintKind: () => 'jets', getChartKind: () => 'disc', getUhpAngle: () => 0,
      isDark: () => true, isShown2: () => true, isDecomposing: () => false, request: () => {},
      getDisc: () => ({ rect: () => ({ width: 800, height: 600 }), stop: () => {}, paintView: () => ({ W: 800, H: 600, targetPx: 20, originScale: 200 }) }),
    });
    loop.applyOnLoad();
    let told = null;
    const steps = [], f = loop.gl, setClock = f.setHoldClock, step = f.step;
    f.setHoldClock = (c) => { told = c; return setClock.call(f, c); };
    f.step = (...a) => { steps.push({ told, jets: loop.jetsState().clock }); told = null; return step.apply(f, a); };
    assert.equal(loop.jetsStep(4), 4, 'the jets are stepped');
    const byJets = steps.length;
    for (let i = 0; i < 3; i++) assert.equal(loop.stepAndRender(1 / 60), true, 'a frame');
    const byFrames = steps.length - byJets;
    loop.markDirty();
    loop.stepForShot({ width: 800, height: 600 }, 1);
    const byShot = steps.length - byJets - byFrames;
    assert.ok(byJets === 4 && byFrames >= 3 && byShot >= 1, `the fluid was stepped by the jets (${byJets}), by frames (${byFrames}) and for a shot (${byShot})`);
    for (const s of steps) assert.ok(s.told !== null && s.told === s.jets, `each step is told the jets' clock first (${s.told} against ${s.jets})`);
    assert.ok(steps[steps.length - 1].jets > steps[0].jets && steps[0].jets > 0, 'and the clock goes on');
  } finally {
    loopRec.restore();
    resetFlags();
    tcClear();
  }
});

test('round a corner, two jets of two kinds stand a whole wedge apart or more: a corner\'s nozzle leans to a mirror that costs nothing, or stands in the middle of its wedge where both cost', () => {
  // His note of Fri 11 Dec 2026, 18:08, of 3∗3 with half a period on its mirror: "the blue jets are correctly
  // offset but the orange jets are not". The corner's jets had the law. But a corner's nozzle leans to one mirror of
  // its wedge, so that the jet and its image there run as one plume, and where that mirror costs half a period the
  // plume's two halves take turns unseen: every corner looks like every other at every moment.
  const round = (sig, text) => {
    const m = makeModel(sig);
    tcClear();
    if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const d = buildFluidDomain(m), set = buildJets(m, d), out = [];
    const plane = (uv) => [uv[0] * d.e1[0] + uv[1] * d.e2[0], uv[0] * d.e1[1] + uv[1] * d.e2[1]];
    // every image of a place of the torus near the middle: the piece's own symmetries, and slides by whole sides
    const images = (uv) => { const all = []; for (const s of d.syms) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) all.push(plane([s.M[0] * uv[0] + s.M[1] * uv[1] + s.t[0] + i, s.M[2] * uv[0] + s.M[3] * uv[1] + s.t[1] + j])); return all; };
    const corners = set.jets.filter((j) => j.kind === 'corner');
    for (const fi of [...new Set(corners.map((j) => j.fi))]) {
      const mine = corners.filter((j) => j.fi === fi), home = mine[0], w = Math.PI / home.order, p0 = plane(home.uv);
      // the corner the home nozzle stands at: the nearest image of the feature's well, which is on the corner
      const well = set.wells.find((x) => x.name.startsWith(`well:corner:${fi}:`));
      let c = null, cd = Infinity;
      for (const q of images(well.uv)) { const dd = Math.hypot(q[0] - p0[0], q[1] - p0[1]); if (dd < cd) { cd = dd; c = q; } }
      const at = [];
      for (const j of mine) for (const q of images(j.uv)) {
        const r = Math.hypot(q[0] - c[0], q[1] - c[1]);
        if (Math.abs(r - cd) < 0.02 * cd && !at.some((o) => Math.hypot(o.q[0] - q[0], o.q[1] - q[1]) < 1e-6 * cd)) at.push({ q, ang: Math.atan2(q[1] - c[1], q[0] - c[0]), kind: `${j.tph || 0}/${j.tccNow || 0}` });
      }
      at.sort((a, b) => a.ang - b.ang);
      const gaps = at.map((o, i) => { const nx = at[(i + 1) % at.length]; let g = nx.ang - o.ang; if (g <= 0) g += 2 * Math.PI; return { gap: g / w, differ: nx.kind !== o.kind }; });
      out.push({ fi, order: home.order, count: at.length, gaps });
    }
    tcClear();
    return out;
  };
  // [the surface, the assignment, for each corner in turn: how far apart two neighbours of two kinds stand (wedges), or 0 where the corner's jets are all of one kind]
  for (const [sig, text, want] of [
    ['3*3', 't2.1.0', [1]],                  // every mirror costs: the six jets round the corner, evenly, three and three
    ['*333', 't2.1.1.1', [1, 1, 1]],
    ['4*2', 't2.1.0', [1]],
    ['*632', 't2.1.0.1', [1.5, 1, 1.5]],     // the mirror b costs nothing: the corners it runs through keep their pairs across it
    ['*632', 't2.0.1.0', [1.5, 0, 1.5]],     // only b costs: the corner of a and c is of one kind
    ['*442', 't2.1.0.0', [1.5, 1.5, 0]],
    ['*632', 'c2.0.1.0', [1.5, 0, 1.5]],     // a mirror that moves the colours on, likewise
    ['3*3', 't3.0.1', [0]],                  // the turn costs, the mirror does not: the corner is as it was
  ]) {
    const got = round(sig, text);
    assert.equal(got.length, want.length, `${sig} ${text}: its corners`);
    got.forEach((c, k) => {
      assert.equal(c.count, 2 * c.order, `${sig} ${text}: corner ${c.fi} of order ${c.order} has a jet in each of its ${2 * c.order} wedges`);
      const two = c.gaps.filter((g) => g.differ);
      if (!want[k]) { assert.equal(two.length, 0, `${sig} ${text}: corner ${c.fi}: all of one kind`); assert.ok(c.gaps.some((g) => Math.abs(g.gap - 0.5) < 0.02), 'and its jets stand in pairs, as they did'); return; }
      assert.ok(two.length >= 2, `${sig} ${text}: corner ${c.fi} has jets of two kinds`);
      for (const g of two) assert.ok(Math.abs(g.gap - want[k]) < 0.02, `${sig} ${text}: corner ${c.fi}: two neighbours of two kinds are ${want[k]} wedges apart (${g.gap.toFixed(3)})`);
    });
  }
  // (and with no assignment a corner has one jet in the fluid's piece, where it stood)
  const plain = round('3*3', '');
  assert.ok(plain.length === 1 && plain[0].gaps.every((g) => !g.differ));
});

test('on the plane, the sphere, the hyperbolic plane and a rosette, under every assignment of two times a surface takes: no corner\'s nozzle stands nearer than half a wedge to a mirror that costs, and where neither of its mirrors costs it stands where it stood', () => {
  const SN = { E: (x) => x, S: Math.sin, H: Math.sinh }, CS = { E: () => 1, S: Math.cos, H: Math.cosh };
  // every corner's nozzle of the surface's own piece under the assignment: where in its wedge it stands (0 on one
  // mirror, 1 on the other), what each of the two mirrors costs a plume that runs along it, and whether the nozzle
  // is the one the surface has with no assignment
  const corners = (sig, text) => {
    const m = makeModel(sig);
    tcClear();
    tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const d = buildFluidDomain(m);
    if (!d || !d.tc) return null;
    const tc = d.tc, K = tc.kind, plain = jetNozzles(m, tc.base), out = [];
    jetNozzles(m, tc.base, null, tc).forEach((z, i) => {
      if (z.kind !== 'corner') return;
      const D = z.wells[0].J, [lo, w] = z.wedge, q = apply3(invIso(K, D), [z.J[2], z.J[5], z.J[8]]);
      const rho = 0.5 * (K === 'E' ? Math.hypot(q[0], q[1]) : K === 'S' ? Math.acos(Math.max(-1, Math.min(1, q[2]))) : Math.acosh(Math.max(1, q[2])));
      const at = (ang) => apply3(D, [SN[K](rho) * Math.cos(ang), SN[K](rho) * Math.sin(ang), CS[K](rho)]);
      const own = tcLocate(tc, at(lo + w / 2)).vi;
      const costs = (ang) => { const v = tc.vals[tc.mul[tc.inv[own] * tc.N + tcLocate(tc, at(ang)).vi]]; return v.t !== 0 || !v.p.some((x, c) => x === c); };
      out.push({ fi: z.fi, order: z.order, at: (Math.atan2(q[1], q[0]) - lo) / w, lo: costs(lo - w / 2), hi: costs(lo + 1.5 * w), same: plain[i].kind === 'corner' && plain[i].J.every((x, k) => Math.abs(x - z.J[k]) < 1e-9) });
    });
    tcClear();
    return { gens: tc.gens.length, corners: out };
  };
  const judge = (sig, text, got) => {
    for (const c of got.corners) {
      const name = `${sig} ${text}: corner ${c.fi} of order ${c.order}`;
      assert.ok(c.at > 0.1 && c.at < 0.9, `${name} stands inside its wedge (${c.at.toFixed(3)})`);
      if (c.lo && c.hi) assert.ok(Math.abs(c.at - 0.5) < 1e-6, `${name}: both mirrors cost, and it stands in the middle (${c.at.toFixed(3)})`);
      else if (c.lo) assert.ok(c.at > 0.55, `${name}: it leans away from the mirror that costs (${c.at.toFixed(3)})`);
      else if (c.hi) assert.ok(c.at < 0.45, `${name}: it leans away from the mirror that costs (${c.at.toFixed(3)})`);
      else assert.ok(c.same && Math.abs(c.at - 0.5) > 0.05, `${name}: neither mirror costs, and it stands where it stands with no assignment (${c.at.toFixed(3)})`);
    }
  };
  let seen = 0, both = 0, one = 0, none = 0;
  // (the last four have a corner at infinity beside those: his note of Fri 11 Dec 2026, 22:46)
  for (const sig of ['3*3', '*333', '4*2', '*632', '*442', '2*22', '*2222', '*532', '*432', '*332', '*226', '2*3', '*237', '*2223', '*3333', '3*4', '2*33', '*5•', '*4•', '*6•', '*2•', '*23i', '*24i', '*33i', '*2ii']) {
    // (how many generators the surface has: the first assignment it takes says)
    let gens = 0;
    for (let k = 1; k <= 6 && !gens; k++) for (const bits of [...Array.from({ length: k }, (_, i) => 1 << i), (1 << k) - 1]) {
      const got = corners(sig, 't2.' + Array.from({ length: k }, (_, i) => (bits >> i) & 1).join('.'));
      if (got) { gens = got.gens; break; }
    }
    assert.ok(gens > 0, `${sig} takes an assignment of two times`);
    let taken = 0;
    for (let bits = 1; bits < (1 << gens); bits++) {
      const text = 't2.' + Array.from({ length: gens }, (_, i) => (bits >> i) & 1).join('.'), got = corners(sig, text);
      if (!got) continue;
      taken++;
      assert.ok(got.corners.length > 0, `${sig} ${text}: its corners have nozzles`);
      judge(sig, text, got);
      for (const c of got.corners) { seen++; if (c.lo && c.hi) both++; else if (c.lo || c.hi) one++; else none++; }
    }
    assert.ok(taken > 0, `${sig}: an assignment of two times was taken`);
  }
  assert.ok(seen > 150 && both > 40 && one > 40 && none > 15, `corners of every sort were met (${seen}: both mirrors cost at ${both}, one at ${one}, neither at ${none})`);
  // A corner at infinity, where two mirrors run up one cusp, and the half funnel between two mirrors: a nozzle there
  // stands halfway between the two, whatever they cost, so no jet runs along one that does. (The two are walls of the
  // copy of the surface's piece that holds the strip: for a corner at infinity it is found from a point far up it,
  // since the lower of its two nozzles may stand beyond the mirror across from the tip. The page lays a nozzle's
  // copies six of its radii apart where there is room.)
  let halfway = 0;
  for (const sig of ['*23i', '*24i', '*33i', '*2ii', '*iii', '22*i', 'o*i', '333*i', '*|*|*', '*|*i', '*|*2', '*2|*3', '*2|*i']) {
    const m = makeModel(sig), gens = tcGens(baseFluidDomain(m), 0).length;
    let met = 0;
    for (let bits = 1; bits < (1 << gens); bits++) {
      tcClear();
      tcSet({ ...tcParse('t2.' + Array.from({ length: gens }, (_, i) => (bits >> i) & 1).join('.')), sig: tcSigOf(m) });
      const d = buildFluidDomain(m);
      if (!d || !d.tc) continue;
      for (const z of jetNozzles(m, d.tc.base, null, d.tc)) {
        const ideal = z.kind === 'ideal-corner';
        if (!ideal && z.kind !== 'halfFunnel') continue;
        // (the way to the tip: the upper nozzle blows up the cusp, the lower one away from it)
        const e = z.up ? 1 : -1, p = [z.J[2], z.J[5], z.J[8]], tip = apply3(z.J, [e, 0, 1]);
        const loc = tcLocate(d.tc, ideal ? apply3(z.J, [e * Math.sinh(3), 0, Math.cosh(3)]) : p);
        const off = [];
        for (const mr of d.tc.mirrors) {
          const M = mul3(loc.g, mul3(mr.M, loc.f)), t = apply3(M, tip), q = apply3(M, p);
          if (ideal && Math.hypot(t[0] - tip[0], t[1] - tip[1], t[2] - tip[2]) > 1e-5 * tip[2]) continue;
          off.push(0.5 * Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1])));
        }
        off.sort((x, y) => x - y);
        const says = `${sig} t2 ${bits.toString(2)}: ${z.kind} ${z.fi}${z.up ? ', the upper nozzle' : ''}`;
        if (ideal) assert.equal(off.length, 2, `${says}: two mirrors run up the cusp (${off.length})`);
        const k = off.findIndex((x, i) => i + 1 < off.length && Math.abs(off[i + 1] - x) < 1e-5);
        assert.ok(k >= 0 && off[k] > 2.5 * z.radius, `${says}: stands halfway between its two mirrors, two and a half radii or more from each (${off.map((x) => x.toFixed(3)).join(', ')}; radius ${z.radius.toFixed(3)})`);
        met++;
      }
    }
    assert.ok(met > 0, `${sig}: a nozzle between two such mirrors was met`);
    halfway += met;
  }
  tcClear();
  assert.ok(halfway > 100, `nozzles at corners at infinity and in half funnels were met (${halfway})`);
  // colours: a mirror that moves every colour on costs; one that keeps a colour does not (the plume along it is given
  // that colour), so the kaleidoscope's three colours, each mirror keeping one, are laid as they were
  for (const [sig, text, want] of [['*632', 'c2.0.1.0', 'one'], ['*632', 'c2.1.0.1', 'both'], ['*333', 'c2.1.1.1', 'both'], ['*333', 'p3.021.210.102', 'none'], ['*532', 'c2.1.1.1', 'both'], ['*2223', 'c2.1.0.1.0', 'both']]) {
    const got = corners(sig, text);
    assert.ok(got && got.corners.length, `${sig} ${text}: taken`);
    judge(sig, text, got);
    const sorts = new Set(got.corners.map((c) => (c.lo && c.hi ? 'both' : c.lo || c.hi ? 'one' : 'none')));
    assert.ok(sorts.has(want), `${sig} ${text}: a corner where ${want} of its mirrors cost (${[...sorts].join(', ')})`);
  }
});

test('the flow that the hand keeps is read past a piece\'s sides as the fluid\'s own is: round a torus, round a strip along itself and no farther than its ends across', () => {
  const made = [], noop = () => {}, u = new Proxy({}, { get: (_, k) => k }), both = (wrap) => (Array.isArray(wrap) ? wrap : [wrap, wrap]);
  const gl = new Proxy({ NEAREST: 'nearest', LINEAR: 'linear', REPEAT: 'round', CLAMP_TO_EDGE: 'end' }, { get: (t, k) => (k in t ? t[k] : noop) });
  const hand = createHoldGL({ gl, program: (name) => ({ prog: name, u }), createFbo(w, h, _internal, _format, _type, _filter, wrap) { made.push({ w, wrap }); return { tex: {}, fbo: {}, attach: (unit) => unit }; } });
  const fmt = { internal: 1, format: 2, type: 3 }, source = { attach: (unit) => unit };
  const ctx = { ...ONE_SQUARE, SIM_RES: 448, velFmt: fmt, lutFmt: fmt, foldSimFbo: source, velFbo: { read: source, write: {}, swap: noop }, domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), inradiusCosh: 1, blit: noop };
  let clock = 0;
  /** The pictures that a step on the piece makes for the ring. */
  const ringOf = (sig, text) => {
    const { d } = lay(sig, text);
    made.length = 0;
    hand.setClock(clock += 10);
    hand.step(ctx, 1 / 60, d.tc.hold, d);
    return { d, ring: made.filter(({ w }) => w === 224) };
  };
  try {
    for (const [sig, text, wrap, more = 1] of [['o', 't2.1.0', ['round', 'round']], ['ii', 't2.1', ['round', 'end']], ['*632', 't2.1.0.1', ['round', 'round'], 0], ['*22i', 'c2.0.0.1_t2.0.0.1', ['round', 'end'], 0], ['*2223', 't2.1.0.1.0', ['end', 'end']]]) {
      const { d, ring } = ringOf(sig, text);
      assert.deepEqual(both(wrapOf(gl, d)), wrap, `${sig} ${text}: how the fluid's own pictures are read`);
      // (one picture is made, for the first step keeps one; none where the last piece but one was read alike and left its own)
      assert.deepEqual(ring.map((x) => both(x.wrap)), Array(more).fill(wrap), `${sig} ${text}: and those the hand keeps`);
    }
  } finally { hand.dispose(); tcClear(); }
});

test('hyperbolic holds bake only the assigned generators and reuse the grid after a shorter list', () => {
  const made = [], tables = [], baked = [], freedTex = [], freedFbo = [], units = [], uniforms = {};
  const noop = () => {}, u = new Proxy({}, { get: (_, k) => k });
  const gl = new Proxy({
    NEAREST: 1, LINEAR: 2,
    uniform1i: (name, value) => { uniforms[name] = value; },
    deleteTexture: t => freedTex.push(t), deleteFramebuffer: f => freedFbo.push(f),
  }, { get: (t, k) => k in t ? t[k] : noop });
  const hand = createHoldGL({
    gl, program: name => ({ prog: name, u }),
    createFbo(_w, _h, _internal, _format, _type, filter) {
      const id = made.length + 1;
      made.push(id);
      if (filter === gl.NEAREST) tables.push(id);
      return { tex: id, fbo: id, attach(unit) { units[unit] = id; return unit; } };
    },
  });
  const fmt = { internal: 1, format: 2, type: 3 }, source = { attach: unit => unit };
  const ctx = {
    ...ONE_SQUARE, SIM_RES: 160, velFmt: fmt, lutFmt: fmt, foldSimFbo: source, velFbo: { read: source, write: {}, swap: noop },
    domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), inradiusCosh: 1,
    blit(target) { if (tables.includes(target)) baked.push(target); },
  };
  try {
    const one = lay('*642', 'c2.0.0.1_t2.0.0.1').d;
    const two = lay('*2223', 't2.1.0.1.0').d, three = lay('*237', 't2.1.1.1').d;
    for (const [d, n, res, allocated] of [
      [one, 1, 160, 1], [two, 2, 160, 2], [three, 3, 160, 3], [one, 1, 160, 3], [three, 3, 160, 3],
      [one, 1, 192, 4], [one, 1, 224, 5],
    ]) {
      const h = d.tc.hold;
      ctx.SIM_RES = res;
      const step = t => { hand.setClock(t); return hand.step(ctx, 1 / 60, h, d); };
      baked.length = 0;
      assert.equal(step(0), false);
      assert.equal(baked.length, 0, 'wait for the delayed picture');
      assert.equal(step(h.part), true, 'pull on the first eligible step');
      assert.equal(tables.length, allocated);
      assert.equal(baked.length, n);
      assert.deepEqual(hand.stats().weights, [0, 1, 2].map(i => i < n ? 1 : 0));
      for (let i = 0; i < 3; i++) assert.equal(units[uniforms['uLut' + i]], baked[i] ?? baked[0]);
      assert.equal(step(h.part + 1 / 60), true);
      assert.equal(baked.length, n, 'no more bakes while panning');
    }
    const d = lay('*2223', 't2.1.1.1.1').d;
    const h = d.tc.hold;
    baked.length = 0;
    hand.setClock(0);
    hand.step(ctx, 1 / 60, h, d);
    const visited = new Set();
    for (let i = 0; i < 4; i++) {
      hand.setClock(h.part + i / 60);
      assert.equal(hand.step(ctx, 1 / 60, h, d), true);
      assert.equal(baked.length, 4, 'bake once for all four constraints');
      const first = hand.stats().firstGenerator;
      visited.add(first);
      for (let j = 0; j < 3; j++) assert.equal(units[uniforms['uLut' + j]], baked[(first + j) % 4]);
    }
    assert.equal(visited.size, 4);
  } finally { hand.dispose(); tcClear(); }
  assert.deepEqual(freedTex.sort((a, b) => a - b), made);
  assert.deepEqual(freedFbo.sort((a, b) => a - b), made);
});

// "I'm scrolling on 33333 and it's actually quite slow right now. It's jerky." (Sat 12 Dec 2026, 08:30; his iPad
// compiled three programs and made 44 framebuffers within 125 ms of the assignment's change, episode 13068)
test('the hand starts unseen: it waits for its programs while the card makes them, and makes one place of its ring in a step at most', () => {
  assert.deepEqual(Object.keys(HOLD_PROGRAMS), ['flat', 'table', 'plane']);
  for (const kind of ['E', 'H']) {
    let made = 0, ready = false;
    const asked = new Set(), bound = () => {}, u = new Proxy({}, { get: (_, k) => String(k) });
    const gl = new Proxy({ LINEAR: 1, REPEAT: 2, NEAREST: 3 }, { get: (t, k) => (k in t ? t[k] : bound) });
    const fbo = () => ({ fbo: {}, tex: {}, attach: (i) => i });
    const hand = createHoldGL({ gl, program: (name) => { asked.add(name); return ready ? { prog: name, u } : null; }, createFbo: () => { made++; return fbo(); } });
    const dbl = { read: fbo(), write: fbo(), swap: bound }, fmt = { internal: 1, format: 2, type: 3 };
    const ctx = { ...ONE_SQUARE, SIM_RES: 160, velFmt: fmt, velFbo: dbl, foldSimFbo: fbo(), blit: bound, setPassState: bound, domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), wallCount: 6, uploadWalls: bound, setDomainModeUniforms: bound, vecFmt: fmt, simFmt: fmt };
    const I = [1, 0, 0, 1], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const hold = { kind, key: 'k', part: 2, list: kind === 'H' ? [{ G: I3, parts: 1 }] : [{ M: I, t: [0.5, 0], A: I, parts: 1 }] };
    let t = 0;
    const step = () => { t += 1 / 60; hand.setClock(t); const before = made; hand.step(ctx, 1 / 60, hold, kind === 'H' ? { walls: [], domCenter: [0, 0], domHalf: [1, 1] } : null); return made - before; };
    for (let i = 0; i < 30; i++) assert.equal(step(), 0, `${kind}: nothing is made before the programs are there`);
    // (the line under the picture would show for a moment at every opening: Sun 20 Dec 2026)
    assert.equal(hand.stats().problem, '', `${kind}: and nothing is said of programs the card is still making`);
    const broken = createHoldGL({ gl, program: () => { throw new Error('no program'); }, createFbo: fbo });
    broken.setClock(1);
    broken.step(ctx, 1 / 60, hold, kind === 'H' ? { walls: [], domCenter: [0, 0], domHalf: [1, 1] } : null);
    assert.equal(broken.stats().problem, 'Loop feedback is unavailable.', `${kind}: a program the card could not make is said`);
    assert.deepEqual([...asked].sort(), kind === 'H' ? ['flat', 'plane', 'table'] : ['flat'], `${kind}: all that it needs is asked for at once`);
    ready = true;
    let most = 0;
    for (let i = 0; i < 60; i++) most = Math.max(most, step());
    const st = hand.stats();
    assert.equal(most, 1, `${kind}: one place of the ring in a step`);
    assert.ok(st.shots > 10 && st.kept === st.shots && made === st.kept, `${kind}: ${st.kept} pictures kept in a second, each in its own place`);
    assert.ok(st.slots > st.kept, 'and the rest of the ring is not made before it is wanted');
  }
});

test('hyperbolic LUTs bind uFoldSim and skip re-baking when only hold.key or parts change; single-shot pull attaches once per generator', () => {
  const tables = [], baked = [], uniforms = {};
  let attached = [];
  const noop = () => {}, u = new Proxy({}, { get: (_, k) => k });
  const gl = new Proxy({
    NEAREST: 1, LINEAR: 2, REPEAT: 3,
    uniform1i: (name, value) => { uniforms[name] = value; },
    uniform2f: (name, x, y) => { uniforms[name] = [x, y]; },
  }, { get: (t, k) => (k in t ? t[k] : noop) });
  let nextId = 1;
  const makeFbo = (isTable) => {
    const id = nextId++;
    if (isTable) tables.push(id);
    return { tex: id, fbo: id, attach(unit) { attached.push([unit, id]); return unit; } };
  };
  const hand = createHoldGL({
    gl, program: name => ({ prog: name, u }),
    createFbo(_w, _h, _internal, _format, _type, filter) { return makeFbo(filter === gl.NEAREST); },
  });
  const fmt = { internal: 1, format: 2, type: 3 };
  const foldSim = makeFbo(false), velRead = makeFbo(false);
  const ctx = {
    ...ONE_SQUARE, SIM_RES: 160, velFmt: fmt, lutFmt: fmt, foldSimFbo: foldSim, velFbo: { read: velRead, write: {}, swap: noop },
    domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), inradiusCosh: 1,
    blit(target) { if (tables.includes(target)) baked.push(target); },
  };
  try {
    const d1 = lay('*642', 't2.0.0.1').d;
    const d2 = lay('*642', 'c2.0.0.1_t2.0.0.1').d; // new hold.key, identical generator G
    const h1 = d1.tc.hold, h2 = { ...d2.tc.hold, key: h1.key + '-alt', list: h2ListWithSameG(d2.tc.hold.list) };
    function h2ListWithSameG(list) { return list.map(g => ({ ...g, parts: 2 })); }
    hand.setClock(0); hand.step(ctx, 1 / 60, h1, d1);
    hand.setClock(h1.part);
    assert.equal(hand.step(ctx, 1 / 60, h1, d1), true);
    assert.equal(baked.length, 1, 'initial bake happens once');
    assert.equal(uniforms.uHasFoldSim, 1, 'ensureLuts passes uHasFoldSim=1 when foldSimFbo is present');
    assert.equal(hand.stats().res, 80, 'hyperbolic ring runs at half SIM_RES (80 on 160)');

    // Exact bracket match (clock - delay === shot time) binds one past texture slot (>= 5 on H) instead of two
    attached = [];
    hand.setClock(h1.part);
    assert.equal(hand.step(ctx, 1 / 60, h1, d1), true);
    const pastAttachCount = attached.filter(([unit]) => unit >= 5).length;
    assert.equal(pastAttachCount, 1, 'single-bind fast path attaches only one past slot when mixAB <= 0');

    // Changing only hold.key / parts on the same generator G and domain does not re-bake the LUT
    baked.length = 0;
    hand.setClock(0); hand.step(ctx, 1 / 60, h2, d2);
    hand.setClock(h2.part * 2);
    hand.step(ctx, 1 / 60, h2, d2);
    assert.equal(baked.length, 0, 'LUT slot cache keyed by G + domain avoids re-baking across key/parts changes');
  } finally { hand.dispose(); tcClear(); }
});

test('a rotating hold retains every mirror, sizes history for the last one and reports unavailable storage', () => {
  const noop = () => {}, u = new Proxy({}, { get: (_, k) => k });
  const used = [], fmt = { internal: 1, format: 2, type: 3 };
  const gl = new Proxy({ uniform1i(name, unit) { if (name.startsWith('uPastA') && unit) used.push(name); } },
    { get: (t, k) => t[k] || noop });
  const fbo = () => ({ attach: i => i });
  const ctx = { ...ONE_SQUARE, SIM_RES: 160, velFmt: fmt, velFbo: { read: fbo(), write: {}, swap: noop }, blit: noop };
  const deps = { gl, program: () => ({ prog: {}, u }), createFbo: fbo };
  try {
    const h = lay('*2222', 'c2.1.1.1.0_t2.0.0.0.1').d.tc.hold;
    assert.deepEqual(h.list.map(g => g.parts), [0, 0, 0, 1]);
    const ctl = createHoldGL(deps), seen = [0, 0, 0, 0];
    for (let frame = 0; frame < 184; frame++) {
      ctl.setClock(frame / 60);
      assert.ok(ctl.step(ctx, 1 / 60, h));
      const { slots, firstGenerator, generators, weights, problem } = ctl.stats();
      assert.equal(generators, 4);
      assert.equal(slots, 35);
      assert.equal(problem, '');
      if (frame < 180) continue;
      for (let i = 0; i < weights.length; i++) seen[(firstGenerator + i) % 4] += weights[i];
    }
    assert.deepEqual(seen, [3, 3, 3, 3]);
    assert.deepEqual(new Set(used), new Set(['uPastA0', 'uPastA1', 'uPastA2']));
    const before = ctl.stats();
    ctl.setRate(0);
    for (let i = 184; i < 900; i++) {
      ctl.setClock(i / 60);
      assert.equal(ctl.step(ctx, 1/60, h), false);
    }
    assert.equal(ctl.stats().pulls, before.pulls);
    assert.ok(ctl.stats().shots - before.shots > before.slots, 'replace all history across a long break');
    assert.match(ctl.stats().problem, /off/);
    ctl.setRate(null);
    used.length = 0;
    for (let i = 0; i < 4; i++) {
      ctl.setClock(15 + i / 60);
      ctl.step(ctx, 1/60, h);
    }
    assert.equal(ctl.stats().problem, '');
    assert.equal(used.length, 3, 'resume with real delayed samples');
    const broken = createHoldGL({ ...deps, createFbo: () => null });
    assert.equal(broken.step(ctx, 1/60, h), false);
    assert.match(broken.stats().problem, /history is unavailable/);
  } finally { tcClear(); }
});
