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
import { tcSet, tcClear, tcParse, tcInfo } from '../src/tc-store.js';
import { buildJets, jetNozzles } from '../src/jets.js';
import { createHoldGL, holdBracket, HOLD_PROGRAMS, HOLD_VEL_FS, HOLD_VEL_H_FS, HOLD_LUT_H_FS, HOLD_VEL_S_SPEC, HOLD_RATE, HOLD_RATE_H, HOLD_RATE_S } from '../src/fluid-hold-gl.js';
import { buildFaceShader } from '../src/fluid-sphere-shaders.js';
import { apply3, mul3, invIso } from '../src/tc-group.js';
import { tcGens, tcLocate } from '../src/tc-kernel.js';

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

test('what the fluid\'s piece hands the hand is the law the jets are laid by', () => {
  for (const [sig, text, entries] of [['*632', 't2.1.0.1', 2], ['o', 't2.1.0', 1], ['*442', 't2.0.0.1', 1], ['333', 't3.1.2', 2], ['2222', 't2.1.0.0', 1], ['**', 't2.1.0.0', 1], ['*632', 'c2.0.1.0_t2.1.0.1', 3], ['*632', 'c2.1.0.1', 2]]) {
    const { d, jets } = lay(sig, text), h = d.tc.hold, m = d.tc.m;
    assert.ok(h && h.list.length === entries, `${sig} ${text}: ${entries} generators cost something (${h ? h.list.length : 0})`);
    assert.ok(Math.abs(h.part - d.tc.period / m) < 1e-12, 'one part of the period');
    const len = (du, dv) => Math.hypot(du * d.e1[0] + dv * d.e2[0], du * d.e1[1] + dv * d.e2[1]), sc = Math.hypot(d.e1[0], d.e1[1]);
    for (const g of h.list) {
      assert.ok(g.M.every(Number.isInteger) && Math.abs(g.M[0] * g.M[3] - g.M[1] * g.M[2]) === 1, 'a shuffle of the torus: whole numbers, one to one');
      assert.ok(g.parts >= 0 && g.parts < m);
      for (const j of jets) {
        // the place that g⁻¹ carries the jet to holds a jet of the same nozzle, `parts` of the period earlier, headed as g⁻¹ heads it
        const u = [g.M[0] * j.uv[0] + g.M[1] * j.uv[1] + g.t[0], g.M[2] * j.uv[0] + g.M[3] * j.uv[1] + g.t[1]];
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
  }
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
  for (const [sig, text, entries] of [['*2223', 't2.1.0.1.0', 2], ['2223', 't2.0.0.1', 1], ['*237', 't2.1.1.1', 3], ['3333', 't3.1.0.0', 1], ['o2', 't2.1.0', 1], ['2223', 'c2.0.1.0_t2.0.0.1', 2]]) {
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

test('the engine is wired for the hand: a flat piece, a hyperbolic one and a sphere ask for it, the loop gives it the jets\' clock, the page can set its strength', () => {
  const gl = read('src/fluid-gl.js'), step = read('src/fluid-gl-step.js'), loop = read('src/fluid-loop.js'), api = read('src/page-api.js'), kern = read('src/tc-kernel.js');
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
  assert.ok(gl.includes("if (d.kind === 'E') return !d.frieze && !d.rosette && !h.kind ? h : null;"), 'a flat piece with an assignment that costs something');
  assert.ok(gl.includes("if (d.kind === 'H') return h.kind === 'H' && Array.isArray(d.walls) && d.walls.length ? h : null;"), 'and a hyperbolic one, with cusps too (his note of Fri 11 Dec 2026, 22:46)');
  assert.ok(gl.includes('return holdGL.step(ctx, dt, h, currentDomain);'), 'the piece itself goes with it: its walls and its box are what a table is baked for');
  assert.ok(step.includes("if (typeof ctx.holdStep === 'function' && ctx.holdStep(effDt2D)) { ctx.setPassState(); runSyncVel(ctx); }"), 'before the flow is worked on (by the time this step advances), and then the piece\'s own symmetries again');
  assert.equal((loop.match(/fluidGL\.setHoldClock\(jetClock\)/g) || []).length, 2, 'the jets\' clock, wherever the fluid is stepped with the jets');
  assert.ok(api.includes('hold: (k) =>'), 'orbiflow.fluid.hold');
  assert.ok(kern.includes('tc.hold = tcHoldOf(gens, images, tc.period / m, inv, E1, E2, uid);'), 'the fluid\'s piece carries it');
  assert.equal((kern.match(/tc\.hold = tcHoldCurved\(kind, gens, images, tc\.period \/ m, uid\);/g) || []).length, 2, 'a hyperbolic piece and a sphere too');
  assert.ok(HOLD_RATE_H >= HOLD_RATE && HOLD_RATE_H <= 4 && HOLD_RATE_S >= HOLD_RATE && HOLD_RATE_S <= 4, 'the stronger hands of the hyperbolic plane and the sphere');
  // the sphere: its own engine steps the hand, with the jets' clock, and leaves its eddies of noise out under an assignment
  const sph = read('src/fluid-sphere-gl.js'), shd = read('src/fluid-sphere-shaders.js');
  for (const w of [1, 3, 6]) {
    const fs = buildFaceShader(HOLD_VEL_S_SPEC, w);
    for (const u of ['uVelocity', 'uPastA0', 'uPastB2', 'uMixW0', 'uG0', 'uG2', 'uRes', 'uCopy', 'uRate']) assert.ok(fs.includes(u), `the sphere's pull, ${w} faces a pass, has ${u}`);
  }
  assert.ok(sph.includes('if (sphereHold.step({ hold, dt: effDt, velCube, simRes: SIM_RES, fmt: vecFmt, mrtW }) && useFold) runSyncVel(ps, mrtW);'), 'before the flow is worked on, and then the piece\'s own symmetries again');
  assert.ok(sph.includes('calm = !!hold && sphereHold.getRate() > 0;') && sph.includes('gl.uniform1f(ps.vorticityP.u.uCalm, calm ? 1 : 0);')
    && shd.includes('if (uCurlStrength > 0.0 && sp0 > 0.05 && uCalm < 0.5) {'), 'no eddies of noise while the hand holds the flow to an assignment (told a strength of 0, the fluid is alone again, eddies and all)');
  assert.ok(step.includes('holdClock: ctx.holdClock,') && step.includes('holdRate: ctx.holdRate,'), 'the jets\' clock and the strength reach the sphere\'s step');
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
    const ctx = { SIM_RES: 160, velFmt: fmt, velFbo: dbl, foldSimFbo: fbo(), blit: bound, setPassState: bound, domainBox: () => ({ cx: 0, cy: 0, hx: 1, hy: 1 }), wallCount: 6, uploadWalls: bound, setDomainModeUniforms: bound, vecFmt: fmt, simFmt: fmt };
    const I = [1, 0, 0, 1], I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const hold = { kind, key: 'k', part: 2, list: kind === 'H' ? [{ G: I3, parts: 1 }] : [{ M: I, t: [0.5, 0], A: I, parts: 1 }] };
    let t = 0;
    const step = () => { t += 1 / 60; hand.setClock(t); const before = made; hand.step(ctx, 1 / 60, hold, kind === 'H' ? { walls: [], domCenter: [0, 0], domHalf: [1, 1] } : null); return made - before; };
    for (let i = 0; i < 30; i++) assert.equal(step(), 0, `${kind}: nothing is made before the programs are there`);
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
