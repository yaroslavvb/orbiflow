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
import { buildJets, jetPackets, TUNE } from '../src/jets.js';
import { tcSet, tcClear, tcParse } from '../src/tc-store.js';
import { FAMOUS } from '../src/famous-data.js';
import { MAX_SPHERE_SPLAT_COPIES, MAX_SPHERE_SPLAT_BATCH, MAX_SPHERE_BATCH_COPIES, MAX_SPHERE_GROUP } from '../src/fluid-sphere-shaders.js';
import { SPLAT_VEL_SPEC, SPLAT_DYE_SPEC } from '../src/fluid-sphere-step-shaders.js';
import { SPLAT_DYE_FS, ADVECT_DYE_FS, MACCORMACK_DYE_FS } from '../src/fluid-sphere-shaders.js';
import { shader } from './_glsl-card.js';
import { createSphereFolds } from '../src/fluid-sphere-folds.js';
import { createSphereSplats } from '../src/fluid-sphere-splats.js';

const SPHERES = [...FAMOUS.entries.map((e) => e.ascii), '*22(99)', '22(40)', '2*(30)'].filter((s) => makeModel(parseSignature(s)).kind === 'S');
// (a share of a period on a generator, or a colour: the piece is the larger one of the group that keeps both)
const OFFSETS = [['332', 't3.1.2'], ['*532', 't2.1.1.1'], ['422', 't2.1.0'], ['*332', 'c2.1.1.1']];
const SIM = 96, DYE = 512;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const apply = (g, p) => [g[0] * p[0] + g[1] * p[1] + g[2] * p[2], g[3] * p[0] + g[4] * p[1] + g[5] * p[2], g[6] * p[0] + g[7] * p[1] + g[8] * p[2]];
const back = (g, p) => [g[0] * p[0] + g[3] * p[1] + g[6] * p[2], g[1] * p[0] + g[4] * p[1] + g[7] * p[2], g[2] * p[0] + g[5] * p[1] + g[8] * p[2]];

/**
 * What is laid of a list of splats, pass by pass: { of: 'push' | 'ink', packets: [{ copies: [{ p, v }], r, hard }] }. `inkFor`: for how long the flow carries the ink from this lay to the next. `told` gets for each pass of the ink
 * { way, kinds }: that time as its program is told it, and how it is told that each packet's ink is laid (inkKind).
 */
function laidOf(domain, splats, isFloat = true, inkFor = 0, told = []) {
  const now = {}, passes = [];
  const keep = (u, v) => { now[u] = v.slice ? v.slice() : v; };
  const gl = { useProgram() {}, uniform1i: keep, uniform1f: keep, uniform3fv: keep, uniform4fv: keep };
  const names = new Proxy({}, { get: (_, k) => k });
  const cube = (res) => ({ res, read: { attach: () => 0 }, write: {}, swap() {} });
  const ball = { domain, simRes: SIM, dyeRes: DYE, velCube: cube(SIM), dyeCube: cube(DYE) };
  const lay = createSphereSplats(gl, ball, {
    folds: { ...createSphereFolds(gl, ball, { formats: { isFloat } }), simTable: () => ({}), dyeTable: () => ({}), bindState() {} },
    programs: { sim: () => ({ splatVelP: { prog: 'push', u: names } }), dye: () => ({ splatDyeP: { prog: 'ink', u: names } }) },
    targets: {
      blitCube: (_to, { prog }) => {
        const packets = [];
        for (let m = 0; m < now.uPktCount; m++) {
          const [from, to, r, hard] = now.uPktRange.slice(4 * m, 4 * m + 4), copies = [];
          for (let j = from; j < to; j++) copies.push({ p: now.uSplatQ.slice(3 * j, 3 * j + 3), v: prog === 'push' ? now.uSplatV3.slice(3 * j, 3 * j + 3) : null });
          packets.push({ copies, r, hard: hard > 0.5 });
        }
        passes.push({ of: prog, packets });
        if (prog === 'ink') told.push({ way: now.uInkWay, kinds: packets.map((_, m) => now.uPktRange[4 * m + 3]) });
      },
    },
  });
  lay(splats, 6, 6, 1, false, inkFor);
  return passes;
}

/** The same with every copy laid, as many of a packet as the shaders take, and as many packets to a pass. */
function allOf(domain, splats) {
  const passes = [], f3 = (v) => v && Float32Array.from(v), push = (k) => k.radius || domain.splatRadius || 0.14;
  const lay = (of, list, r, hard) => {
    let pass = null, copies = 0;
    for (const k of list) {
      const its = (k.splats || k.copies).slice(0, MAX_SPHERE_SPLAT_COPIES).map((c) => ({ p: f3((of === 'ink' && c.ink) || c.p), v: of === 'push' ? f3(c.v) : null }));
      if (!pass || pass.packets.length >= MAX_SPHERE_SPLAT_BATCH || copies + its.length > MAX_SPHERE_BATCH_COPIES) { passes.push(pass = { of, packets: [] }); copies = 0; }
      pass.packets.push({ copies: its, r: Math.fround(r(k)), hard: hard(k) });
      copies += its.length;
    }
  };
  // (the ink first: a narrow nozzle's asks for the flow as it was before this step's pushes)
  lay('ink', splats, (k) => k.dyeRadius || push(k), (k) => !!k.inkOnly);
  lay('push', splats.filter((k) => !k.inkOnly), push, () => false);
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

// His ask of Mon 28 Dec 2026, about 16:54: the size of the Jets' nozzles is a row of the menu (src/nozzle.js). A narrow one's ink is laid along the way of the fluid past it, which may be as long as a spot of the full size reaches.
// (A jet beside a mirror lays it nearer to that, jet-packets.js, inkPlaces: which of its copies come into the piece goes by where their ink is, and those that are left out no place of the piece feels.)
test('of a jet with a narrow nozzle the same copies are laid as at the full size, and only its ink is laid faster, along a way that the pass is told', () => {
  const was = TUNE.ink; let copies = 0, wells = 0, pairs = 0, left = 0;
  try {
    for (const sig of ['432', '*532', '3*2', '222', '22(40)']) {
      const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), piece = placesOf(d, 300), at = (size) => { TUNE.ink = size; const set = buildJets(m, d), told = [], lists = [0, 1, 2, 3].map((i) => jetPackets(set, 0.4 + 0.93 * i, 1 / 60)); return { told, jets: lists.flatMap((l) => set.jets.map((j, k) => ({ j, pkt: l[k] }))), passes: lists.flatMap((l) => laidOf(d, l, true, 1 / 60, told)) }; };
      const own = at(1), jets = (passes, told) => passes.filter((p) => p.of === 'ink').flatMap((p, i) => p.packets.filter((_, k) => told[i].kinds[k] <= 0).map((k) => k.copies)), ownJets = jets(own.passes, own.told);
      assert.ok(own.told.every(({ way, kinds }) => way === 0 && kinds.every((k) => k === 0 || k === 1)), `${sig}: the full size`);
      for (const size of [0.5, 0.2, 0.1]) {
        const { passes, told, jets: list } = at(size), mine = jets(passes, told);
        assert.equal(mine.length, list.length, `${sig} at ${size}: every jet`);
        list.forEach(({ j, pkt }, k) => {
          if (!j.off) { assert.deepEqual(mine[k], ownJets[k], `${sig} at ${size}: the copies of the jet ${j.name}`); return; }
          const places = pkt.copies.map((c) => Float32Array.from(c.ink)), at = mine[k].map(({ p }) => places.findIndex((q) => q.every((x, i) => x === p[i]))), r = Math.max(pkt.dyeRadius * pkt.inkRate, leastInk);
          assert.ok(at.length && at.every((i) => i >= 0), `${sig} at ${size}: the copies of the jet ${j.name}, beside a mirror`); pairs++;
          places.forEach((p, i) => { if (!at.includes(i)) { left++; assert.ok(piece.every((q) => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2 >= 14 * r * r), `${sig} at ${size}: a copy of ${j.name} that is left out reaches no place of the piece`); } });
        });
        assert.deepEqual(passes.filter((p) => p.of === 'push'), own.passes.filter((p) => p.of === 'push'), `${sig} at ${size}: and the pushes`);
        for (const { way, kinds } of told) { assert.equal(way, 1 / 60, `${sig}: for how long`); for (const k of kinds) { assert.ok(k === 1 || Math.abs(k + 1 / size) < 1e-5, `${sig} at ${size}: ${k}`); wells += k === 1; } }
        copies += mine.flat().length;
      }
    }
  } finally { TUNE.ink = was; }
  assert.ok(copies > 300 && wells > 20 && pairs > 20 && left > 100, `${copies} copies, ${wells} wells, ${pairs} jets beside a mirror, ${left} copies of those left out`);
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

// ---- where the ink of a step is worked out: since Mon 28 Dec 2026 under its window of finer ink too a ball takes a step in every picture, and the six faces were asked for the spots of the jets at every texel, of every copy of the piece.
// The pass that carries the ink brings each place home first. So what is laid in the other copies is read nowhere, but in a rim about the piece.

/** What the ink's programs are told of a ball, a picture of the fold and one of the group by the same rule as fluid-sphere-folds.js; `home(p)`: a place brought home; `texel(p, res)`: the texel of a face that it lies in. */
function foldOf(domain) {
  const group = domain.group.slice(0, MAX_SPHERE_GROUP), l = Math.hypot(...domain.p0), p0 = domain.p0.map((x) => x / l), images = group.map((g) => apply(g, p0)), id = images.findIndex((q) => dot(q, p0) > 1 - 1e-9);
  const copyOf = (p) => { let best = 0; for (let k = 1; k < images.length; k++) if (dot(p, images[k]) > dot(p, images[best])) best = k; return best; };
  const dir = (face, res, [i, j]) => { const x = (2 * (i + 0.5)) / res - 1, y = (2 * (j + 0.5)) / res - 1, n = Math.hypot(1, x, y); return [[1, -y, -x], [-1, -y, x], [x, 1, y], [x, -1, -y], [x, -y, 1], [-x, -y, -1]][face].map((v) => v / n); };
  const texel = (p, res) => {
    const a = p.map(Math.abs), k = a.indexOf(Math.max(...a)), face = 2 * k + (p[k] < 0), s = [[-p[2], -p[1]], [p[2], -p[1]], [p[0], p[2]], [p[0], -p[2]], [p[0], -p[1]], [-p[0], -p[1]]][face];
    return { face, at: s.map((v) => Math.min(res - 1, Math.floor((v / a[k] * 0.5 + 0.5) * res))) };
  };
  return { id, dir, texel, copyOf, home: (p) => back(group[copyOf(p)], p), uGroup: ([x, k]) => (x < 3 ? [...group[k].slice(3 * x, 3 * x + 3), 0] : [...images[k], 1]), uFold: (face, res) => (ij) => [copyOf(dir(face, res, ij)), 0, 0, 0] };
}
const BESIDE = (dt) => { const far = 28 * dt + 0.05; return far < Math.PI / 2 ? Math.sin(far) : 2; };   // (readBeside of fluid-sphere-step.js, which test/fluid-sphere-gl.test.js holds to this)
const RES = 256, BALLS = ['432', '*532', '2*2', '3*2', '22', 'x', '*33'];
/** A program of one face, its fold's fetch written out. */
const ofFace = (fs) => shader(fs.replace(/#define FETCH_FOLD.*\n/, '').replaceAll('FETCH_FOLD(face, ij)', 'texelFetch(uFoldFace, ij, 0)'));

test('the pass that carries the ink of the ball reads it in the piece and in a rim about it, as wide as the spots are laid there, however fast the flow is', () => {
  let most = 0;
  for (const sig of BALLS) for (const dt of [1 / 60, 1.85 / 60, 1 / 30]) {
    const F = foldOf(buildFluidDomain(makeModel(parseSignature(sig)))), rim = Math.asin(BESIDE(dt)), asked = [];
    for (const [fs, name] of [[ADVECT_DYE_FS, 'the first pass'], [MACCORMACK_DYE_FS, 'the second']]) for (const sharp of [0, 1]) {
      const sh = ofFace(fs), size = [RES * 3, RES * 3], ink = Object.assign((d) => { asked.push(d); return [0.2, 0.1, 0.3, 0.5]; }, { size });
      for (let n = 0; n < 24; n++) {
        const face = n % 6, at = [(37 * n + 11) % RES, (91 * n + 5) % RES], axis = [Math.sin(n), Math.cos(2.3 * n), Math.sin(1.7 * n + 1)], q = F.home(F.dir(face, RES, at));
        // (a flow as fast as any may be, 28 a second, this way at one texel and that way at another)
        const wind = (d) => { const l = Math.hypot(...d), p = d.map((x) => x / l), v = [axis[1] * p[2] - axis[2] * p[1], axis[2] * p[0] - axis[0] * p[2], axis[0] * p[1] - axis[1] * p[0]], s = Math.hypot(...v) || 1; return [...v.map((x) => (28 * x) / s), 1]; };
        asked.length = 0;
        sh.set({ uFace: face, uRes: RES, uFuseFold: 1, uIdIdx: F.id, uGrpTex: F.uGroup, uFoldFace: F.uFold(face, RES), uVelocity: wind, uDye: ink, uDyeHat: () => [0, 0, 0, 0], uDt: dt, uDissip: 1, uSharp: sharp, uSeepRate: 0.5, uSeepCap: 0.9, uReachCS: [Math.cos(Math.PI / 256), Math.sin(Math.PI / 256)] });
        sh.run({ gl_FragCoord: [at[0] + 0.5, at[1] + 0.5, 0, 1] });
        assert.ok(asked.length >= 5, `${sig}: ${name} reads the ink`);
        for (const d of asked) { const off = Math.acos(Math.min(1, dot(d, q) / Math.hypot(...d))); most = Math.max(most, off / rim); assert.ok(off <= rim, `${sig}, ${name}, steps of ${dt.toFixed(4)} s: it reads ${off.toFixed(3)} from home, and the rim is ${rim.toFixed(3)}`); }
      }
    }
  }
  assert.ok(most > 0.9, `it reads as far as ${most.toFixed(2)} of the rim`);
});

test('the spots of ink are laid in the piece and in that rim as they were laid everywhere, and beyond it a texel keeps what it had', () => {
  const share = {};
  for (const sig of BALLS) for (const dt of [1 / 60, 1.85 / 60]) {
    const m = makeModel(parseSignature(sig)), d = buildFluidDomain(m), F = foldOf(d), sh = ofFace(SPLAT_DYE_FS), n = { of: 0, laid: 0 }, was = [0.3, 0.2, 0.1, 0.4], rim = Math.asin(BESIDE(dt));
    const [pass] = laidOf(d, jetPackets(buildJets(m, d), 1.3, 1 / 60)).filter((p) => p.of === 'ink'), spots = pass.packets.flatMap((k) => k.copies.map((c) => [...c.p])); let from = 0;
    sh.set({ uRes: RES, uUseFold: 1, uIdIdx: F.id, uGrpTex: F.uGroup, uTarget: () => was, uInkWay: 0, uSplatQ: Array.from({ length: 64 }, (_, i) => spots[i] || [0, 0, 0]), uPktCount: pass.packets.length, uPktRange: Array.from({ length: 8 }, (_, i) => { const k = pass.packets[i]; return k ? [from, from += k.copies.length, k.r, k.hard ? 1 : 0] : [0, 0, 0, 0]; }), uPktColor: Array.from({ length: 8 }, (_, i) => [1, i / 8, 0]) });
    const inkAt = (face, at, beside) => { sh.set({ uFace: face, uFoldFace: F.uFold(face, RES), uBeside: beside }); return sh.run({ gl_FragCoord: [at[0] + 0.5, at[1] + 0.5, 0, 1] }).o; };
    // (from places of the piece as far as the ink is read, every way: the texel there has all of its ink)
    for (const q of placesOf(d, 40).slice(0, 90)) for (let a = 0; a < 5; a++) {
      const u = [Math.sin(3 * a + 1), Math.cos(5 * a), Math.sin(a)], t = u.map((x, i) => x - dot(u, q) * q[i]), l = Math.hypot(...t), far = (rim - 0.012) * [1, 0.6, 1, 0.3, 1][a], { face, at } = F.texel(q.map((x, i) => Math.cos(far) * x + (Math.sin(far) * t[i]) / l), RES);
      assert.deepEqual(inkAt(face, at, BESIDE(dt)), inkAt(face, at, 2), `${sig}: the ink ${far.toFixed(2)} from a place of the piece`);
    }
    for (let face = 0; face < 6; face++) for (let i = 5; i < RES; i += 23) for (let j = 9; j < RES; j += 23) {
      const full = inkAt(face, [i, j], 2), now = inkAt(face, [i, j], BESIDE(dt)), isLaid = full.some((x, k) => Math.abs(x - was[k]) > 1e-6);
      if (!isLaid) continue;
      n.of++; if (now.every((x, k) => x === full[k])) n.laid++; else assert.deepEqual(now, was.map(Math.fround), `${sig}: beyond the rim a texel keeps its ink`);
    }
    share[`${sig} ${dt > 1 / 50 ? 'stereographic' : 'globe'}`] = n.laid / n.of;
  }
  // (of the texels that a spot reaches, so many are worked out)
  assert.ok(share['432 globe'] < 0.4 && share['432 stereographic'] < 0.75 && share['*532 globe'] < 0.35 && share['2*2 globe'] < 0.45, JSON.stringify(share));
});
