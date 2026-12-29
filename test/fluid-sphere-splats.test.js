// fluid-sphere-splats.test.js — the jets', the wells' and the finger's spots on the ball (src/fluid-sphere-splats.js).
//
// His ask of Wed 23 Dec 2026: "Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches".
// 432 on the globe lost ten pictures a second on his iPad for five minutes, each of them one that a step of the fluid
// fell into, and two thirds of that step was the ink of copies that lie wholly outside the ball's piece. A copy may be
// left out only if no texel feels it: here the shader's sums are asked at many places of the piece, with what is laid
// and with every copy, and they must be the same numbers. That every pass writes the same is asked of the graphics card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { buildFluidDomain, strokeSplats, tcSigOf, tcSetRetryMs } from '../src/fluid-domain.js';
import { buildJets, jetPackets } from '../src/jets.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { FAMOUS } from '../src/famous-data.js';
import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES, MAX_SPHERE_GROUP, SPLAT_DYE_FS, ADVECT_DYE_FS } from '../src/fluid-sphere-shaders.js';
import { SPLAT_VEL_SPEC, SPLAT_DYE_SPEC, ADVECT_DYE_SPEC } from '../src/fluid-sphere-step-shaders.js';
import { createSphereFolds } from '../src/fluid-sphere-folds.js';
import { createSphereSplats } from '../src/fluid-sphere-splats.js';
import { cubeDirJS } from '../src/fluid-sphere-gl.js';
import { glsl } from './_glsl.js';

const SPHERES = [...FAMOUS.entries.map((e) => e.ascii), '*22(99)', '22(40)', '2*(30)'].filter((s) => makeModel(parseSignature(s)).kind === 'S');
// (a share of a period on a generator, or a colour: the piece is the larger one of the group that keeps both)
const OFFSETS = [['332', 't3.1.2'], ['*532', 't2.1.1.1'], ['422', 't2.1.0'], ['*332', 'c2.1.1.1']];
const SIM = 96, DYE = 512;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const apply = (g, p) => [g[0] * p[0] + g[1] * p[1] + g[2] * p[2], g[3] * p[0] + g[4] * p[1] + g[5] * p[2], g[6] * p[0] + g[7] * p[1] + g[8] * p[2]];
const back = (g, p) => [g[0] * p[0] + g[3] * p[1] + g[6] * p[2], g[1] * p[0] + g[4] * p[1] + g[7] * p[2], g[2] * p[0] + g[5] * p[1] + g[8] * p[2]];

/** What is laid of a list of splats, pass by pass: { of: 'push' | 'ink', packets: [{ copies: [{ p, v }], r, hard }] }. `carry`: the last of the ink is laid by the pass that carries it, by so much at most. */
function laidOf(domain, splats, isFloat = true, carry = 0) {
  const now = {}, passes = [];
  const keep = (u, v) => { now[u] = v.slice ? v.slice() : v; };
  const gl = { useProgram() {}, uniform1i: keep, uniform3fv: keep, uniform4fv: keep };
  const names = new Proxy({}, { get: (_, k) => k });
  const cube = (res) => ({ res, read: { attach: () => 0 }, write: {}, swap() {} });
  const ball = { domain, simRes: SIM, dyeRes: DYE, velCube: cube(SIM), dyeCube: cube(DYE) };
  const blitCube = (_to, { prog }) => {
    const packets = [];
    for (let m = 0; m < now.uPktCount; m++) {
      const [from, to, r, hard] = now.uPktRange.slice(4 * m, 4 * m + 4), copies = [];
      for (let j = from; j < to; j++) copies.push({ p: now.uSplatQ.slice(3 * j, 3 * j + 3), v: prog === 'push' ? now.uSplatV3.slice(3 * j, 3 * j + 3) : null });
      packets.push({ copies, r, hard: hard > 0.5 });
    }
    passes.push({ of: prog, packets });
  };
  const lay = createSphereSplats(gl, ball, {
    folds: { ...createSphereFolds(gl, ball, { formats: { isFloat } }), simTable: () => ({}), dyeTable: () => ({}), bindState() {} },
    programs: { sim: () => ({ splatVelP: { prog: 'push', u: names } }), dye: () => ({ splatDyeP: { prog: 'ink', u: names } }) },
    targets: { blitCube },
  });
  const waits = lay(splats, 6, 6, 1, false, carry);
  if (waits) { lay.tellSpots(names, waits); blitCube(null, { prog: 'ink' }); }
  return passes;
}

/** The same with every copy laid, as many of a packet as the shaders take, and as many packets to a pass. */
function allOf(domain, splats) {
  const passes = [], f3 = (v) => v && Float32Array.from(v), push = (k) => k.radius || domain.splatRadius || 0.14;
  const lay = (of, list, r, hard) => {
    let pass = null, copies = 0;
    for (const k of list) {
      const its = (k.splats || k.copies).slice(0, MAX_SPHERE_SPLAT_COPIES).map((c) => ({ p: f3(c.p), v: of === 'push' ? f3(c.v) : null }));
      if (!pass || pass.packets.length >= MAX_SPHERE_SPLAT_BATCH || copies + its.length > MAX_SPHERE_BATCH_COPIES) { passes.push(pass = { of, packets: [] }); copies = 0; }
      pass.packets.push({ copies: its, r: Math.fround(r(k)), hard: hard(k) });
      copies += its.length;
    }
  };
  lay('push', splats.filter((k) => !k.inkOnly), push, () => false);
  lay('ink', splats, (k) => k.dyeRadius || push(k), (k) => !!k.inkOnly);
  return passes;
}

/** Places of the piece: some of the whole ball brought home as the fold's table does it, and some along each of its walls. */
function placesOf(domain, count) {
  const group = domain.group.slice(0, MAX_SPHERE_GROUP), images = group.map((g) => apply(g, domain.p0)), out = [];
  const home = (p) => {
    let best = 0;
    for (let k = 1; k < images.length; k++) if (dot(p, images[k]) > dot(p, images[best])) best = k;
    return back(group[best], p);
  };
  for (let i = 0; i < count; i++) {
    const z = 1 - (2 * i + 1) / count, a = i * 2.399963, s = Math.sqrt(1 - z * z);
    out.push(home([s * Math.cos(a), s * Math.sin(a), z]));
  }
  for (const q of images) {
    const n = domain.p0.map((x, i) => x - q[i]), l = Math.hypot(...n);
    if (l < 1e-6) continue;
    const m = [domain.p0[0] + q[0], domain.p0[1] + q[1], domain.p0[2] + q[2]], ml = Math.hypot(...m);
    if (ml < 1e-6) continue;
    const u = m.map((x) => x / ml), w = [(n[1] * u[2] - n[2] * u[1]) / l, (n[2] * u[0] - n[0] * u[2]) / l, (n[0] * u[1] - n[1] * u[0]) / l];
    for (let a = -Math.PI; a < Math.PI; a += 0.05) {
      const p = u.map((x, i) => x * Math.cos(a) + w[i] * Math.sin(a));
      if (images.every((o) => dot(p, domain.p0) >= dot(p, o) - 1e-9)) out.push(p);
    }
  }
  return out;
}

const leastPush = (1.15 * 2) / SIM, leastInk = (0.85 * 2) / DYE; // (minR of the shaders, where a texel is widest)
/** The sums of the shaders at a place of the piece: the push there, or the weight of every spot of ink of the pass. */
function feltAt(q, { of, packets }) {
  const out = of === 'push' ? [0, 0, 0] : [];
  for (const { copies, r, hard } of packets) {
    const r2 = Math.max(r, of === 'push' ? leastPush : leastInk) ** 2;
    let w = 0;
    for (const { p, v } of copies) {
      const arg = ((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2) / r2;
      if (arg >= (hard ? 1 : 14)) continue;
      const f = hard ? 2 - arg : Math.exp(-arg);
      if (v) { const t = dot(v, q); for (let i = 0; i < 3; i++) out[i] += f * (v[i] - t * q[i]); } else w += f;
    }
    if (of === 'ink') out.push(w);
  }
  return out;
}
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const count = (passes) => passes.reduce((n, { packets }) => n + packets.reduce((c, k) => c + k.copies.length, 0), 0);

/** Lays each list, asks every pass at every place, and gives how many copies there were and how many were laid. */
function compare(name, domain, lists) {
  const places = placesOf(domain, 700), n = { listed: 0, laid: 0 };
  for (const splats of lists) {
    const laid = laidOf(domain, splats), all = allOf(domain, splats);
    n.listed += count(all);
    n.laid += count(laid);
    assert.deepEqual(laid.map((p) => p.of), all.map((p) => p.of), `${name}: the same passes`);
    laid.forEach((pass, i) => {
      for (const q of places) assert.ok(same(feltAt(q, pass), feltAt(q, all[i])), `${name}: the ${pass.of} at ${q.map((x) => x.toFixed(3))} is not what it was with every copy laid`);
    });
  }
  return n;
}

test('of a jet\'s copies on the ball those that come into the piece are laid and no others, and push and ink are the same at every place, over the spheres', () => {
  let listed = 0, laid = 0;
  for (const sig of SPHERES) {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), set = buildJets(m, d);
    const n = compare(sig, d, [0, 1, 2, 3].map((i) => jetPackets(set, 0.4 + i * 0.93, 1 / 60)));
    listed += n.listed; laid += n.laid;
    if (sig === '432') assert.ok(n.laid <= 0.25 * n.listed, `432: ${n.laid} of ${n.listed} copies laid`);
  }
  assert.ok(SPHERES.length >= 28, `${SPHERES.length} spheres`);
  assert.ok(laid < 0.4 * listed, `more than half of the listed copies reach nothing (${laid} of ${listed} laid)`);
});

test('under a colouring or a share of a period the piece is a larger one, with walls of its own', () => {
  tcSetRetryMs(0);
  try {
    for (const [sig, text] of OFFSETS) {
      const m = makeModel(parseSignature(sig));
      tcClear();
      const whole = buildFluidDomain(m);
      laidOf(whole, jetPackets(buildJets(m, whole), 0.4, 1 / 60));
      tcSet({ ...tcParse(text), sig: tcSigOf(m) });
      const d = buildFluidDomain(m), set = buildJets(m, d), lists = [0, 1, 2].map((i) => jetPackets(set, 0.4 + i * 0.93, 1 / 60));
      assert.ok(d.tc && d.group.length < whole.group.length, `${sig} takes ${text}`);
      compare(`${sig} ${text}`, d, lists);
      // (made as tc-kernel.js makes it, but from a piece whose walls have been asked: they are not carried along)
      compare(`${sig} ${text}, copied`, { ...whole, group: d.group }, lists);
    }
  } finally {
    tcClear();
    tcSetRetryMs(400);
  }
});

test('a finger\'s stroke on the ball pushes and inks as it did, wherever it is', () => {
  for (const sig of ['432', '*532', '3*2', 'x', '22']) {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), lists = [];
    for (let i = 0; i < 12; i++) {
      const z = 1 - (2 * i + 1) / 12, s = Math.sqrt(1 - z * z), at = (a) => [s * Math.cos(a), s * Math.sin(a), z];
      lists.push(strokeSplats(m, d, { p: at(2.4 * i) }, { p: at(2.4 * i + 0.06) }, [0.3, 0.8, 0.8], { inkScale: 0.4 }));
    }
    assert.ok(lists.every((l) => l.length > 0 && l.every((k) => k.splats.length > 0 && Math.hypot(...k.splats[0].v) > 0)), `${sig}: every stroke has its copies, and pushes`);
    compare(sig, d, lists);
  }
});

test('a spot narrower than a texel is laid as wide as the shaders lay it, and is asked at that width whether it comes in', () => {
  // The shaders' own least radius: read from their text, that the two do not part.
  assert.match(SPLAT_VEL_SPEC.evalBody, /float minR = 1\.15 \* \(2\.0 \/ float\(uRes\)\) \* invLen;/);
  assert.match(SPLAT_DYE_SPEC.evalBody, /float minR = 0\.85 \* \(2\.0 \/ float\(uRes\)\) \* invLen;/);
  assert.match(ADVECT_DYE_SPEC.evalBody, /laySpots\(cur, pPrev, 0\.85 \* \(2\.0 \/ float\(uRes\)\) \* invLen\);/);
  const d = buildFluidDomain(makeModel(parseSignature('432'))), q = apply(d.group.find((g) => Math.hypot(...apply(g, d.p0).map((x, i) => x - d.p0[i])) > 1e-6), d.p0);
  const n = d.p0.map((x, i) => x - q[i]), l = Math.hypot(...n), mid = d.p0.map((x, i) => x + q[i]), ml = Math.hypot(...mid);
  // a place so far beyond a wall, over the middle of it
  const beyond = (s) => mid.map((x, i) => (x / ml) * Math.sqrt(1 - s * s) - (n[i] / l) * s);
  const spot = (s, more) => [{ kind: 'S', copies: [{ p: beyond(s), v: [0.1, 0, 0] }], color: [1, 1, 1], radius: 1e-4, dyeRadius: 1e-4, ...more }];
  const cut = Math.sqrt(14), laid = (of, s, more) => count(laidOf(d, spot(s, more)).filter((p) => p.of === of));
  assert.deepEqual([0.98, 1.05].map((f) => laid('push', f * cut * leastPush)), [1, 0], 'the push of a thin spot');
  assert.deepEqual([0.98, 1.1].map((f) => laid('ink', f * cut * leastInk)), [1, 0], 'the ink of a thin spot');
  assert.deepEqual([0.98, 1.1].map((f) => laid('ink', f * leastInk, { inkOnly: true })), [1, 0], 'the ink with an edge of a thin spot');
});

test('a piece with no other copies of itself has no walls, and takes every spot', () => {
  const d = buildFluidDomain(makeModel(parseSignature('1')));
  const copies = [[0, 0, -1], [0, 0, 1], [1, 0, 0]].map((p) => ({ p, v: [0, 0, 0] }));
  assert.equal(count(laidOf(d, [{ kind: 'S', copies, color: [1, 1, 1], radius: 0.05, dyeRadius: 0.02 }])), 6);
});

test('a card that draws in bytes brings no texel home, and there every copy is laid', () => {
  const m = makeModel(parseSignature('432')), d = buildFluidDomain(m), splats = jetPackets(buildJets(m, d), 0.4, 1 / 60);
  assert.deepEqual(laidOf(d, splats, false), allOf(d, splats));
});

// ---- the last batch of the ink, laid by the pass that carries it (since Mon 28 Dec 2026: a pass over the six faces takes as long as that whole one)

test('of the ink that is laid by the pass that carries it, every copy is there that is felt where the ink comes from, outside of the piece too', () => {
  for (const sig of ['432', '*532', '2*2', '222', '33', '3*2', '1']) {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), set = buildJets(m, d), places = placesOf(d, 300);
    // (carried as far as in a sixtieth of a second on the globe, and in a thirtieth in the stereographic chart: four spots of *532 wide)
    for (const [at, carry] of [[0.4, 4 / 60], [1.33, 4 / 60], [2.26, 4 * 1.85 / 30]]) {
      const splats = jetPackets(set, at, 1 / 60), laid = laidOf(d, splats, true, carry), all = allOf(d, splats), last = laid.at(-1);
      assert.deepEqual(laid.map((p) => p.of), all.map((p) => p.of), `${sig}: the same batches`);
      for (const q of places) {
        const away = q.map((x, i) => x * dot(q, d.p0) - d.p0[i]), l = Math.hypot(...away);
        const from = l > 1e-6 ? q.map((x, i) => x * Math.cos(carry) + (away[i] / l) * Math.sin(carry)) : q;
        assert.ok(same(feltAt(from, last), feltAt(from, all.at(-1))), `${sig}, carried by ${carry.toFixed(3)}: the ink at ${from.map((x) => x.toFixed(3))}`);
      }
    }
  }
});

/** The ball's six faces as a card reads them: `texel(face, i, j)` of `res` a side, and between four of the face that x looks at. */
function cubeOf(res, texel) {
  const kept = new Map(), cell = (f, i, j) => { const k = 6 * (res * j + i) + f; if (!kept.has(k)) kept.set(k, texel(f, i, j)); return kept.get(k); };
  const faces = [0, 1, 2, 3, 4, 5].map((f) => {
    const c = cubeDirJS(f, 0.5, 0.5), edge = (s, t) => { const x = cubeDirJS(f, s, t), k = 1 / dot(x, c); return x.map((v, i) => v * k - c[i]); };
    return { c, u: edge(1, 0.5), v: edge(0.5, 1) };
  });
  const at = (x) => {
    let f = 0;
    faces.forEach(({ c }, k) => { if (dot(c, x) > dot(faces[f].c, x)) f = k; });
    const { c, u, v } = faces[f], y = x.map((a, i) => a / dot(c, x) - c[i]);
    const [a, b] = [u, v].map((e) => Math.max(0, Math.min(res - 1.0001, res * (0.5 + (0.5 * dot(y, e)) / dot(e, e)) - 0.5)));
    const i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j;
    const s = [cell(f, i, j), cell(f, i + 1, j), cell(f, i, j + 1), cell(f, i + 1, j + 1)], w = [(1 - p) * (1 - q), p * (1 - q), (1 - p) * q, p * q];
    return [0, 1, 2, 3].map((n) => s.reduce((sum, o, k) => sum + w[k] * o[n], 0));
  };
  return { size: [res, res], at };
}

test('a step gives the ink the same whether its spots are laid in a pass before the one that carries it or by that one, by the shaders\' own texts', () => {
  const RES = 72, splat = glsl(SPLAT_DYE_FS), carry = glsl(ADVECT_DYE_FS), looks = (f, i, j) => cubeDirJS(f, (i + 0.5) / RES, (j + 0.5) / RES), unit = (p) => p.map((x) => x / Math.hypot(...p));
  for (const [sig, dt] of [['222', 1 / 60], ['222', 1 / 30], ['1', 1 / 60]]) {
    const d = buildFluidDomain(makeModel(parseSignature(sig))), K = d.group, images = K.map((g) => apply(g, d.p0)), uIdIdx = K.findIndex((g) => Math.abs(g[0] + g[4] + g[8] - 3) < 1e-9);
    // (an ink and a flow with the symmetries of the group: a plume and an eddy, with all their copies)
    const plume = [0.36, 0.48, 0.8], eye = [0.6, -0.64, 0.48];
    const ink = (x) => { const a = 0.7 * Math.min(1, K.reduce((s, g) => s + Math.exp(-9 * (1 - dot(x, apply(g, plume)))), 0)); return [0.9 * a, 0.4 * a, 0.1 * a, a]; };
    const flow = (x) => [...K.reduce((v, g) => {
      const e = apply(g, eye), k = 5 * Math.exp(-3 * (1 - dot(x, e)));
      return [v[0] + k * (e[1] * x[2] - e[2] * x[1]), v[1] + k * (e[2] * x[0] - e[0] * x[2]), v[2] + k * (e[0] * x[1] - e[1] * x[0])];
    }, [0, 0, 0]), 1];
    // (two spots, one of them with an edge)
    const spots = [{ p: unit([0.2, 0.55, 0.81]), r: 0.24, hard: 0, color: [0.1, 0.5, 0.9] }, { p: unit([-0.35, 0.3, 0.887]), r: 0.2, hard: 1, color: [1, 0.9, 0.3] }];
    const told = {
      uSplatQ: spots.flatMap(({ p }) => K.flatMap((g) => apply(g, p))), uPktColor: spots.flatMap((s) => s.color), uPktRange: spots.flatMap(({ r, hard }, m) => [m * K.length, (m + 1) * K.length, r, hard]),
      uGrpTex: { fetch: ([col, k]) => [...K[k].slice(3 * col, 3 * col + 3), 0] }, uIdIdx, uRes: RES,
    };
    const nearest = (x) => { let k = 0; images.forEach((o, n) => { if (dot(o, x) > dot(images[k], x)) k = n; }); return k; };
    const table = (f) => ({ fetch: ([i, j]) => [nearest(looks(f, i, j)), 0, 0, 0] });
    const step = (uDye, uPktCount, f, i, j) => carry({
      ...told, uVelocity: { size: [RES, RES], at: flow }, uDye, uFoldFace: table(f), uFuseFold: 1, uFace: f, uDt: dt, uDissip: 0.99, uSeepRate: 0.05, uSeepCap: 0.5, uReachCS: [Math.cos(0.012), Math.sin(0.012)], uSharp: 1, uPktCount,
    }, [i + 0.5, j + 0.5]).o;
    const before = cubeOf(RES, (f, i, j) => ink(looks(f, i, j)));
    const laid = cubeOf(RES, (f, i, j) => splat({ ...told, uTarget: before, uFoldFace: table(f), uUseFold: 1, uFace: f, uPktCount: 2 }, [i + 0.5, j + 0.5]).o);
    let most = 0, total = 0, n = 0, seen = 0;
    const apart = (a, b) => Math.max(...a.map((x, k) => Math.abs(x - b[k])));
    for (let f = 0; f < 6; f++) for (let i = 3; i < RES; i += 9) for (let j = 4; j < RES; j += 9) {
      const two = step(laid, 0, f, i, j), off = apart(step(before, 2, f, i, j), two);
      most = Math.max(most, off); total += off; n++;
      seen = Math.max(seen, apart(step(before, 0, f, i, j), two));
    }
    // (the pass before leaves its ink on texels, between which the next one reads; this one works the spots out where they are)
    assert.ok(seen > 0.5 && most < 0.02 && total / n < 0.0015, `${sig}, a step of ${dt.toFixed(3)} s: the spots are ${seen.toFixed(2)} at the most, and ${most.toFixed(4)} apart, ${(total / n).toFixed(5)} in the mean`);
  }
});
