// "Time + Color" in the Jets on a surface with a cusp or a funnel (his note of Fri 11 Dec 2026, 22:46: "I'm trying to do
// the time plus color modifications for the two three infinity, and it says not yet implemented. implement this
// functionality"). The fluid then runs on the piece of the symmetries that cost nothing, which has cusps and funnels of
// its own. Swept over the class: every surface of the catalogue with a cusp or a funnel, and typed ones, each under parts
// of the period and cycles of colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel } from '../src/model.js';
import { MAX_FLUID_WALLS, buildFluidDomain, tcSigOf, tcSetRetryMs, foldPoint, picToDomMatrix, picToPieceRaw, strokeSplats, strokeEchoes } from '../src/fluid-domain.js';
import { veilAt, veilMap, TIP_INK } from '../src/fluid-veil.js';
import { tcSet, tcClear, tcInfo, tcImages, tcGet } from '../src/tc-store.js';
import { buildJets } from '../src/jets.js';
import { tcGens, tcRows, tcLocate } from '../src/tc-kernel.js';
import { offsetsFit } from '../src/tc-group.js';
import { mul, apply, horo, toDisc } from '../src/hyp.js';
import { precoded } from '../tools/jets-list.mjs';

tcSetRetryMs(0);
const TYPED = ['iix', '2ix', '3*i', 'i*2', '2i*', '*2ii', '*2i3i', '*24i', '*iiii', '34i', '44i', '223i', '2222i', '4ii', '7ii', '23ii', '2*ii', 'i*i', 'xxi', '*222i', 'o2i', 'ix*',
  '24f', '26f', '33f', '34f', '2if', '2fi', '23if', '3f*', '4f*', '2ff', 'fx', 'ffx', 'fi*', 'f*', 'f**', '2fx', '223f', '3fi', 'f2*', '*|*i', '*|*2', '*i|*', '*2|*3', '*2|*i', '*2|*|*', '*i|*i', '*|*|*|*'];

const origin = (M) => [M[2], M[5], M[8]];
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/**
 * A copied piece may have a middle of its own (fluid-domain-kernel.js, openDomainH), where the surface's own point is no good
 * one: `into` brings a symmetry, or a motion, from the frame of the surface's piece to that of the fluid's, and `kindOf`
 * says what a symmetry told in the fluid's frame costs.
 */
const framesOf = (d) => {
  const S = d.mid || I, Si = d.midInv || I;
  return { S, Si, into: (M) => mul(S, M), kindOf: (M) => tcLocate(d.tc, origin(mul(mul(Si, M), S))).vi };
};
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A row of numbers that is the same every time. */
const dice = (seed) => { let t = seed >>> 0; return () => { t = (t + 0x6D2B79F5) | 0; let r = Math.imul(t ^ (t >>> 15), 1 | t); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; }; };

/**
 * The piece inside its walls, clipped here anew in Klein's disc: its corners, and the area that its angles give (a corner
 * on the rim has the angle nothing). A piece with a funnel is not shut by its walls: `open`, and the number is then what
 * the angles give all the same, which a copied piece has as many times over as it has copies.
 */
function pieceOf(walls) {
  let P = [[-2, -2, -1], [2, -2, -1], [2, 2, -1], [-2, 2, -1]];   // (x, y, the wall that the side from here on lies on)
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i].w, f = (p) => p[0] * w[0] + p[1] * w[1] - (w[2] - 1), out = [];
    for (let k = 0; k < P.length; k++) {
      const a = P[k], b = P[(k + 1) % P.length], fa = f(a), fb = f(b), t = fa / (fa - fb);
      if (fa <= 0) out.push(a);
      if (fa <= 0 && fb > 0) out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), i]);
      else if (fa > 0 && fb <= 0) out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2]]);
    }
    P = out;
  }
  const normal = (w) => { const k = 1 / Math.sqrt(2 * (w[2] - 1)); return [w[0] * k, w[1] * k, (w[2] - 1) * k]; };
  let turn = 0, sides = 0;
  const n = P.length;
  for (let k = 0; k < n; k++) {
    const a = P[(k + n - 1) % n][2], b = P[k][2];
    if (b >= 0) sides++;
    if (a < 0 || b < 0) continue;
    const u = normal(walls[a].w), v = normal(walls[b].w);
    turn += Math.acos(Math.max(-1, Math.min(1, -(u[0] * v[0] + u[1] * v[1] - u[2] * v[2]))));
  }
  return { P, open: sides < n, area: (sides - 2) * Math.PI - turn };
}

const within = (walls, p) => walls.every(({ w }) => p[2] * w[2] - p[0] * w[0] - p[1] * w[1] >= p[2] * (1 - 1e-7));

/** Everything that the piece `d` of the surface `base` must be. */
function checkPiece(base, d, label, rnd) {
  const tc = d.tc, N = tc.N, { P, area, open } = pieceOf(d.walls), one = base.hasFunnel ? pieceOf(base.walls).area : base.area;
  assert.ok(Math.abs(area - N * one) < 2e-3 * (1 + N * one), `${label}: the area is ${N} times the surface's (${area.toFixed(4)}, ${(N * one).toFixed(4)})`);
  if (!base.hasFunnel) { assert.ok(!open, `${label}: every side of the piece is a wall`); for (const p of P) assert.ok(Math.hypot(p[0], p[1]) < 1 + 1e-6, `${label}: the walls close`); }
  const { into, kindOf } = framesOf(d);
  // the copies of a point of the surface are brought into the piece by symmetries that cost nothing, each to a place of its own
  for (let k = 0; k < 3; k++) {
    const r = 1.6 * rnd(), a = 2 * Math.PI * rnd(), p0 = foldPoint(base, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]).q;
    const at = tc.reps.map((R) => foldPoint(d, apply(into(R), p0), 400));
    for (let v = 0; v < N; v++) {
      assert.ok(within(d.walls, at[v].q), `${label}: a copy comes to lie in the piece`);
      assert.equal(kindOf(at[v].M), 0, `${label}: what brings it there costs nothing`);
      for (let u = 0; u < v; u++) assert.ok(Math.hypot(at[u].q[0] - at[v].q[0], at[u].q[1] - at[v].q[1]) > 1e-5, `${label}: no place is had twice`);
    }
  }
  // the cusps
  const ends = d.ends, value = (M) => tcLocate(tc, origin(M)).vi;
  for (const c of base.allCusps || []) {
    const own = ends.filter((e) => e.key.startsWith(c.key + '/'));
    // (the symmetries that keep a cusp's tip: as many copies as they have values lie round one cusp of the piece)
    const round = new Set([0]), steps = [mul(mul(c.F, horo(1)), c.Finv), ...(c.ideal ? [mul(mul(c.F, [-1, 0, 0, 0, 1, 0, 0, 0, 1]), c.Finv)] : [])].map(value);
    for (const x of round) for (const s of steps) round.add(tc.mul[x * N + s]);
    assert.equal(own.length * round.size, N, `${label}: the cusp ${c.key} has ${N / round.size} over it (${own.length})`);
    for (const e of own) {
      const slide = (x) => kindOf(mul(mul(e.F, horo(x)), e.Finv));
      assert.equal(slide(1), 0, `${label}: once round the cusp ${e.key} costs nothing`);
      for (let j = 1; j < e.width; j++) assert.notEqual(slide(j / e.width), 0, `${label}: and no shorter way round it does`);
      assert.equal(e.width * (e.ideal || !c.ideal ? 1 : 2), round.size, `${label}: the cusp ${e.key} is as wide as it has copies round it`);
    }
  }
  // every corner on the rim is a tip that the veil knows
  for (const p of P) if (Math.abs(Math.hypot(p[0], p[1]) - 1) < 1e-7) assert.ok(d.tips.some((l) => Math.abs(l[0] * p[0] + l[1] * p[1] + l[2]) < 1e-3 * (1 + l[2])), `${label}: the veil knows the corner at ${p[0].toFixed(3)}, ${p[1].toFixed(3)}`);
  // the veil goes by the height in the surface's own cusp, the same on every copy; and the grid's box holds what is shown
  const [cx, cy] = d.domCenter, [hx, hy] = d.domHalf, map = N <= 4 ? veilMap(d, 256) : null;
  for (const c of base.allCusps || []) {
    for (let k = 0; k < 8; k++) {
      const s = k < 6 ? 0.3 + 0.9 * rnd() : TIP_INK[k - 6];
      const y = Math.exp(s), x = k < 6 ? rnd() : 0.5, p = apply(c.F, [x / y, (1 - x * x - y * y) / (2 * y), (1 + x * x + y * y) / (2 * y)]);
      const want = 1 - smooth(TIP_INK[0], TIP_INK[1], s);
      for (const R of tc.reps) {
        const q = foldPoint(d, apply(into(R), p), 400).q, z = toDisc(q), u = (z[0] - cx) / hx, v = (z[1] - cy) / hy;
        assert.ok(Math.abs(veilAt(d, q) - want) < 3e-4, `${label}: the ink at the height ${s.toFixed(2)} of the cusp ${c.key} (${veilAt(d, q)}, ${want})`);
        assert.ok(Math.abs(u) < 1 && Math.abs(v) < 1, `${label}: the grid's box holds the height ${s.toFixed(2)} of the cusp ${c.key}`);
        if (map) {
          const i = Math.min(255, Math.floor((u * 0.5 + 0.5) * 256)), j = Math.min(255, Math.floor((v * 0.5 + 0.5) * 256));
          const zx = cx + ((2 * (i + 0.5)) / 256 - 1) * hx, zy = cy + ((2 * (j + 0.5)) / 256 - 1) * hy, r2 = zx * zx + zy * zy;
          if (r2 < 0.95) assert.ok(Math.abs(map[j * 256 + i] / 255 - veilAt(d, [(2 * zx) / (1 - r2), (2 * zy) / (1 - r2), (1 + r2) / (1 - r2)])) < 0.005, `${label}: the veil's map says the same`);
        }
      }
    }
  }
  // in a funnel the ink ends at one distance from the cuff: the same of it is shown on every copy of a place, however far out
  if (base.hasFunnel) {
    assert.ok(d.cuffs.length > 0 && d.flare >= 1 && d.flare <= 3, `${label}: the ink goes ${d.flare} beyond the cuff`);
    const count = { none: 0, all: 0 };
    for (let k = 0; k < 24; k++) {
      const r = 5 * rnd(), a = 2 * Math.PI * rnd(), p = foldPoint(base, [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)]).q;
      let least = 1, most = 0;
      for (const R of tc.reps) {
        const q = foldPoint(d, apply(into(R), p), 400).q, z = toDisc(q), v = veilAt(d, q);
        least = Math.min(least, v); most = Math.max(most, v);
        if (v > 0) assert.ok(Math.abs(z[0] - cx) < hx && Math.abs(z[1] - cy) < hy, `${label}: the grid's box holds all that is shown`);
      }
      assert.ok(most - least < 2e-3, `${label}: the copies of a place ${p[2].toFixed(2)} from the middle show the same of the ink (${least}, ${most})`);
      if (most === 0) count.none++; else if (least === 1) count.all++;
    }
    assert.ok(count.all > 0, `${label}: there is a body to see`);
  }
  assert.ok(d.walls.length <= MAX_FLUID_WALLS && d.cusps.length === 0 && d.hasFunnel === !!base.hasFunnel, `${label}: a piece the fluid can keep`);
}

test('every surface with a cusp or a funnel, under parts of the period and cycles of colours: the piece, its cusps and cuffs, its veil', () => {
  const rnd = dice(23), seen = new Map();
  for (const sig of [...precoded(), ...TYPED]) {
    const m = makeModel(sig);
    if (!m || m.kind !== 'H') continue;
    tcClear();
    const base = buildFluidDomain(m);
    if (!base || !(base.hasFunnel || (base.allCusps && base.allCusps.length))) continue;
    const gens = tcGens(base, 0), rows = tcRows(base, 0), k = gens.length, had = { built: 0, large: 0 };
    for (const [kind, q] of [['t', 2], ['t', 3], ['t', 4], ['t', 6], ['c', 2], ['c', 3], ['c', 4]]) {
      // (the first that fits, and the one half-way through the list)
      const list = [];
      for (let x = 1; x < q ** k; x++) {
        const off = Array.from({ length: k }, (_, i) => Math.floor(x / q ** i) % q);
        if (offsetsFit(rows, off, q)) list.push(off);
      }
      for (const off of new Set([list[0], list[list.length >> 1]])) {
        if (!off) continue;
        tcClear();
        tcSet({ sig: tcSigOf(m), set: 0, n: kind === 'c' ? q : 1, generic: false, col: kind === 'c' ? off : [], perms: [], m: kind === 't' ? q : 1, time: kind === 't' ? off : [] });
        const d = buildFluidDomain(m), label = `${sig} ${kind}${q}.${off.join('.')}`;
        if (d.tc) { had.built++; checkPiece(base, d, label, rnd); } else {
          had.large++;
          assert.match(tcInfo().problem, new RegExp(`^The piece of surface that \\d+ copies make (is too large for the fluid|has more than ${MAX_FLUID_WALLS} walls)\\.$`), `${label}: a piece that is not made says why, for that assignment alone`);
        }
      }
    }
    seen.set(sig, had);
  }
  tcClear();
  assert.ok(seen.size >= 70, `the class is swept (${seen.size} surfaces)`);
  // (what he asked for and its neighbours have all that the card offers)
  for (const sig of ['23i', '*23i', '24i', '25i', '26i', '33i', '2ii', '3ii', '222i', '22*i', '*iii', '23f', '22f', '222f', '*|*|*']) assert.ok(seen.get(sig).built > 0 && seen.get(sig).large === 0, `${sig}: every one of them (${JSON.stringify(seen.get(sig))})`);
  const none = [...seen].filter(([, h]) => h.built === 0).map(([sig]) => sig);
  assert.ok(none.every((sig) => ['ffff', 'oof', 'off'].includes(sig)), `no other surface is left with none (${none.join(' ')})`);
});

test('a count of parts that is too many for the fluid is refused in a moment, also in eighths and twelfths on a surface with a handle', () => {
  // (processor time, which a busy machine lengthens little: on o∞ and o with a funnel a press on twelfths took 340 to 540
  // ms of it to say "too large", and a slider asks again every third of a second. LESSONS.md, section 5: a third of a
  // second is too long)
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  for (const [sig, q] of [['oi', 8], ['oi', 12], ['of', 12], ['oii', 12]]) {
    const m = makeModel(sig); tcClear();
    const k = tcGens(buildFluidDomain(m), 0).length, took = [];
    for (let i = 0; i < 4; i++) {
      tcSet({ sig: tcSigOf(m), set: 0, n: 1, generic: false, col: [], perms: [], m: q, time: Array.from({ length: k }, (_, g) => (g ? 0 : 1)) });
      const t0 = cpu(), d = buildFluidDomain(m);
      took.push(cpu() - t0);
      assert.ok(!d.tc && /too large for the fluid/.test(tcInfo().problem), `${sig} in ${q} parts is refused (${tcInfo().problem})`);
    }
    const least = Math.min(...took);
    assert.ok(least < 200, `${sig} in ${q} parts: refused in ${least.toFixed(0)} ms of processor time`);
  }
  tcClear();
});

/** The surfaces of the class, each with its model and its own piece. */
function* theClass() {
  for (const sig of [...precoded(), ...TYPED]) {
    const m = makeModel(sig);
    if (!m || m.kind !== 'H') continue;
    tcClear();
    const base = buildFluidDomain(m);
    if (base && (base.hasFunnel || (base.allCusps && base.allCusps.length))) yield { sig, m, base };
  }
}
/** The first `most` lists of offsets, one for each of the k generators, that fit the surface's relations. */
function fitting(rows, k, q, most) {
  const out = [];
  for (let x = 1; x < q ** k && out.length < most; x++) { const off = Array.from({ length: k }, (_, i) => Math.floor(x / q ** i) % q); if (offsetsFit(rows, off, q)) out.push(off); }
  return out;
}

test('on every such surface the jets, the law the hand holds the fluid to, the pencil\'s copies and the picture go by the assignment, whatever middle the piece has', () => {
  const rnd = dice(7), onH = (p) => [p[0], p[1], Math.hypot(1, p[0], p[1])];
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) / (1 + a[2]), part = (x) => Math.abs(x - Math.round(x));
  // (two places in the piece are one place of the surface also where they lie on its edge, one across a wall or a corner from the other)
  const same = (d, a, b, deep = 2) => apart(a, b) < 1e-5 || (deep > 0 && d.walls.some((w) => { const z = a[2] * w.w[2] - a[0] * w.w[0] - a[1] * w.w[1]; return z < a[2] * (1 + 1e-6) && same(d, apply(w.gInv, a), b, deep - 1); }));
  let pieces = 0, moved = 0, laid = 0;
  for (const { sig, m, base } of theClass()) {
    const gens = tcGens(base, 0), rows = tcRows(base, 0), k = gens.length;
    for (const [n, q] of [[1, 2], [1, 3], [2, 2], [3, 1]]) {
      const time = q > 1 ? fitting(rows, k, q, 4).pop() : [], col = n > 1 ? fitting(rows, k, n, 2).pop() : [];
      if (!time || !col) continue;
      tcClear();
      tcSet({ sig: tcSigOf(m), set: 0, n, generic: false, col, perms: [], m: q, time });
      const d = buildFluidDomain(m), label = `${sig} c${n}.${col.join('.')} t${q}.${time.join('.')}`;
      if (!d.tc) continue;
      pieces++; if (d.mid) moved++;
      const { S, Si, into } = framesOf(d), tc = d.tc, images = tcImages(tcGet(), k), js = buildJets(m, d);
      assert.ok(js.jets.length >= tc.N && js.jets.length % tc.N === 0, `${label}: whole sets of copies (${js.jets.length} jets, ${tc.N} copies)`);
      // the jets: a generator carries each into a copy of the same nozzle, in the colour and at the time that it gives
      const homes = js.jets.map((j) => foldPoint(d, j.q, 400).q);
      const onto = (j, M) => { const q = foldPoint(d, apply(M, j.q), 400).q, hit = js.jets.filter((o, i) => o.src === j.src && same(d, q, homes[i])); assert.equal(hit.length, 1, `${label}: the jet ${j.name} comes onto one copy of its nozzle (${hit.length})`); return hit[0]; };
      for (let g = 0; g < k; g++) {
        const M = mul(into(gens[g].M), Si);
        for (const j of js.jets) {
          const o = onto(j, M);
          if (n > 1) assert.equal(o.tccNow, images[g].p[j.tccNow], `${label}: ${gens[g].name} gives the jet ${j.name} its colour`);
          assert.ok(part((o.tph || 0) - (j.tph || 0) - images[g].t / q) < 1e-9, `${label}: ${gens[g].name} sets the jet ${j.name} back by its part of the period`);
        }
      }
      // the hand: where the inverse of a generator takes a place, its law finds the picture so many parts earlier
      assert.ok(tc.hold && tc.hold.list.length >= 1, `${label}: the hand has a law to hold the fluid to`);
      for (const h of tc.hold.list) for (const j of js.jets) assert.ok(part((j.tph || 0) - (onto(j, h.G).tph || 0) - h.parts / q) < 1e-9, `${label}: the hand's law is the jets' own`);
      // the pencil: a stroke across the middle of the picture is laid again in every other kind of copy, at the same place of the surface, after the wait that the copies' values say
      const sp = strokeSplats(m, d, { p: onH([0.05, 0.02]) }, { p: onH([0.17, 0.09]) }, [0.9, 0.5, 0.1], { targetPx: 0, zoom: 1 }), plan = strokeEchoes(d, sp);
      assert.ok(sp.length >= 1 && plan.length === (tc.N - 1) * sp.length, `${label}: a copy of each splat in every other kind (${plan.length} of ${sp.length})`);
      const placeOf = (s) => { const at = tcLocate(tc, apply(Si, s.src.q)); return { vi: at.vi, q: apply(at.f, apply(Si, s.src.q)) }; }, ways = sp.map(placeOf);
      for (const e of plan) {
        const to = placeOf(e.s);
        assert.ok(to.vi === e.kind && within(d.walls, e.s.src.q), `${label}: laid in the copy it is said to be in`);
        assert.ok(ways.some((w) => same(base, to.q, w.q) && w.vi !== to.vi && part(e.wait / tc.period - (tc.vals[to.vi].t - tc.vals[w.vi].t) / q) < 1e-9), `${label}: at the stroke's own place of the surface, after the wait between the two copies`);
        laid++;
      }
      // the picture: a place of it shows the same place of the surface, whatever the assignment
      const P = picToDomMatrix(m, d), P0 = picToPieceRaw(m, base);
      for (let i = 0; i < 4; i++) {
        const x = onH([1.6 * (rnd() - 0.5), 1.6 * (rnd() - 0.5)]), a = foldPoint(base, apply(mul(Si, P.M), x), 400).q, b = foldPoint(base, apply(P0, x), 400).q;
        assert.ok(same(base, a, b), `${label}: the picture shows the surface where it was`);
      }
      assert.ok(S === I || Math.abs(d.C0[8] - mul(S, base.C0)[8]) < 1e-9, `${label}: the piece's own frame`);
    }
  }
  tcClear();
  assert.ok(pieces >= 150 && moved >= 15 && laid > 500, `the class is swept (${pieces} pieces, ${moved} with a middle of their own, ${laid} copies of splats)`);
});
