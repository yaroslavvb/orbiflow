// jets-between.test.js — the nozzles between a surface's features (src/jet-between.js), and a handle's two set apart: his note of
// Sun 27 Dec 2026, 15:01, of oo in the Jets, "the surface is mostly black. There's not enough contents in it".
//
// The measure is how far a place of the surface is from the nearest nozzle, over places spread evenly by area: `most`, the
// emptiest place, and `rest`, the distance that 95 places of 100 are within. 3333, whose jets he has called good, has 1.00 and
// 0.85 as it opens. One unit of the surface in the middle of the picture is half of its radius.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAMOUS } from '../src/famous-data.js';
import { apply, det, dist, inv, mul, posOf, toDisc, tx } from '../src/hyp.js';
import { bestFoldWall } from '../src/fluid-domain-fold.js';
import { buildFluidDomain, foldPoint, picToDomMatrix, tcSigOf } from '../src/fluid-domain.js';
import { canCutM, decode, doCut, encode, makeModel, pan, parseSignature, piecesOf, rangeOf, setLen, setTw, viewToken } from '../src/model.js';
import { buildJets, carryJets, JET_INKS, jetNozzles, MAX_JETS, TC_MAX_JETS, TUNE } from '../src/jets.js';
import { countOf, shareAt } from '../src/jet-between.js';
import { tcPillowAnew } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { elsewhere } from './_other-browser.js';

const model = (sig, change) => { const m = makeModel(parseSignature(sig)); change?.(m); return m; };
const lay = (m) => { const d = buildFluidDomain(m); return { m, d, set: buildJets(m, d) }; };
const laid = (sig, change) => lay(model(sig, change));
const isBetween = (j) => j.kind === 'cut' || j.kind === 'middle' || j.kind === 'flare';
const between = ({ set }) => set.jets.filter(isBetween), atFeatures = ({ set }) => set.jets.filter((j) => !isBetween(j));
/** What the jets of a surface are, but for their copies: enough to tell one laying from another. */
const told = ({ set }) => set.jets.map((j) => ({ name: j.name, ink: j.ink, index: j.index, at: (j.q || j.uv || j.p).map((x) => +x.toFixed(7)), radius: +j.radius.toFixed(9) }));

/** Even numbers in a row, the same ones at every run. */
const row = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** { most, rest } of how far the places are from the nearest of the points, `near` the way from a place to it. */
const spread = (places, near) => { const ways = places.map(near).sort((a, b) => a - b); return { most: ways[ways.length - 1], rest: ways[Math.floor(0.95 * ways.length)] }; };

/** That for a hyperbolic piece, over what of it is within `far` of its middle. */
function emptiness({ d, set }, far = 2 * Math.atanh(Math.min(0.99, d.rMaxP)) + 0.01, n = 300) {
  const one = d.walls.map((w) => w.g), all = [], seen = new Set(), next = row(1), top = Math.cosh(far) - 1, places = [];
  const put = (g) => set.jets.forEach((j, i) => { const p = g ? apply(g, j.q) : j.q, key = `${i} ${p[0].toFixed(2)} ${p[1].toFixed(2)}`; if (p[2] < Math.cosh(far + 2.5) && !seen.has(key)) { seen.add(key); all.push(p); } });
  put(null); for (const g of one) { put(g); for (const h of one) if (g[6] * h[2] + g[7] * h[5] + g[8] * h[8] < 4 * Math.cosh(far + 2.5)) put(mul(g, h)); }
  for (let k = 0; places.length < n && k < 100 * n; k++) {
    const z = 1 + top * next(), a = 2 * Math.PI * next(), s = Math.sqrt(z * z - 1), q = [s * Math.cos(a), s * Math.sin(a), z];
    if (!bestFoldWall(d.walls, ...q)) places.push(q);
  }
  return spread(places, (q) => { let c = Infinity; for (const p of all) c = Math.min(c, q[2] * p[2] - q[0] * p[0] - q[1] * p[1]); return Math.acosh(Math.max(1, c)); });
}
/** And for a flat one, in the same units of the picture: a unit there is 1/2.35 of its radius. */
function emptinessFlat({ d, set }) {
  const all = [], places = [], plane = (u, v) => [u * d.e1[0] + v * d.e2[0], u * d.e1[1] + v * d.e2[1]];
  for (const { uv } of set.jets) for (const { M, t } of d.syms) {
    const u = M[0] * uv[0] + M[1] * uv[1] + t[0], v = M[2] * uv[0] + M[3] * uv[1] + t[1];
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) all.push(plane(u - Math.floor(u) + a, v - Math.floor(v) + b));
  }
  for (let i = 0; i < 24; i++) for (let k = 0; k < 24; k++) places.push(plane((i + 0.5) / 24, (k + 0.5) / 24));
  return spread(places, (p) => (2 / 2.35) * Math.min(...all.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))));
}

const TYPED = ['ooooo', 'oooooo', 'o22', 'o23', 'o4', 'o6', 'ox', 'oxx', 'oox', 'oo*', 'o**', 'xxxx', 'xxxxx', 'oo33', 'ooo2', 'o3333', '****', '*****', '33333', '333333', '234567', '2222222', '4444', '*4444', '3*3*', '45*', '777', 'x222', '22*22', '3*33', '*2323'];
const SURFACES = [...new Set([...FAMOUS.entries.map((e) => e.ascii), ...TYPED])];

test('every closed hyperbolic surface is filled as it opens: no large part of it is far from every jet', () => {
  // (with the features' jets alone 29 of 78 had more than a twentieth of their area farther off than 1: oo 1.3, ooo 1.4, 333333 1.3. The emptiest place of all was 1.73 from a jet)
  let n = 0;
  for (const sig of SURFACES) {
    const x = laid(sig);
    if (x.m.kind !== 'H' || !x.d || x.d.hasFunnel || x.d.hasIdeal || x.d.allCusps?.length) continue;
    const { most, rest } = emptiness(x);
    assert.ok(rest < 1 && most < 1.25, `${sig}: ${x.set.jets.length} jets, 95 places of 100 within ${rest.toFixed(2)} and the emptiest ${most.toFixed(2)} from one`);
    n++;
  }
  assert.ok(n > 70, `${n} surfaces`);
});

test('and at both ends of every Length', () => {
  // (oo with a waist 7 round: 2.3 and 3.4 with the features' jets alone)
  for (const sig of ['oo', 'ooo', 'o33', 'o4', 'xxx', '***', 'oxx', '33333', '3333', '*4444', '234567', '333*']) {
    const m = model(sig), { lo, hi } = rangeOf(m);
    for (const id of Object.keys(m.st.cuts)) for (const len of [lo, hi]) {
      const { most, rest } = emptiness(laid(sig, (x) => setLen(x, id, len)));
      assert.ok(rest < 1.05 && most < 1.4, `${sig}, cut ${id} ${len} long: 95 places of 100 within ${rest.toFixed(2)} and the emptiest ${most.toFixed(2)} from a jet`);
    }
  }
});

test('a funnel\'s flare is filled as far as two rings of jets go, and a surface that is all flare too', () => {
  // (over what is within 3 of the middle of the piece: 95 places of 100 were within 1.9 on fff and of, 2.7 on 23f, 2.8 on ff)
  for (const [sig, most] of [['fff', 1.1], ['ffff', 1.1], ['of', 1.1], ['off', 1.1], ['oof', 1.1], ['23f', 1.3], ['222f', 1.2], ['ff', 1.5], ['22f', 1.5]]) {
    const x = laid(sig), { rest } = emptiness(x, 3);
    assert.ok(rest < most, `${sig}: ${x.set.jets.length} jets, 95 places of 100 within ${rest.toFixed(2)}`);
  }
});

test('no jet on a flare blows over the edge of the fluid\'s ground, where its ink is cut off along a straight line', () => {
  // (the outer ring blew out: half a unit on the streams of ff were 0.11 from the edge and those of xf 0.17 past it, and the picture of ff, fff or 22f ended in blots cut flat. 67, 50 and 48 places of
  // 100 of them were dark after ten seconds, and with the ring that blows back in 50, 40 and 38)
  for (const sig of ['ff', 'fff', 'ffff', 'fffff', '22f', '23f', '2222f', 'ffi', 'of', 'off', 'oof', '*|*|*', 'xf', 'xxf']) {
    const { m, d } = laid(sig), [cx, cy] = d.domCenter, [hx, hy] = d.domHalf, flare = jetNozzles(m, d).filter((nz) => nz.kind === 'flare');
    assert.ok(flare.length > 2, sig);
    for (const nz of flare) {
      const [x, y] = toDisc(foldPoint(d, posOf(mul(nz.J, tx(0.5)))).q), far = Math.min(hx - Math.abs(x - cx), hy - Math.abs(y - cy)) * (2 / (1 - x * x - y * y));
      assert.ok(far > 0.45, `${sig}: ${nz.id}, half a unit on, is ${far.toFixed(2)} from the edge`);
    }
  }
});

test('a cut gives no jet the name of one that stood elsewhere: the places of new pairs of pants come up from nothing, and those that stay go on, under another name too', () => {
  // (each place on a funnel's flare has another name after a cut, for the funnel is in another pair of pants: all of them went out and came up again, the half of them that had not moved too)
  let there = 0, anew = 0, cuts = 0, renamed = 0;
  for (const sig of ['oo', 'ooo', '33333', '4444', 'iiii', 'ffff', '222f']) {
    const { pants, cuts: its } = model(sig).st, ends = pants.flat().filter((e) => e.f !== undefined || (e.c !== undefined && (e.s !== undefined || its[e.c].open)));
    ends.forEach((x, i) => ends.slice(i + 1).forEach((y) => {
      const m = model(sig); if (!canCutM(m, x, y).ok) return;
      const a = lay(m), P = picToDomMatrix(m, a.d).M; a.set.jets.forEach((j) => { j.live = 1; });
      try { doCut(m, x, y); } catch { return; }
      const b = lay(m), Q = inv(picToDomMatrix(m, b.d).M); cuts++;
      carryJets(a.set, b.set);
      for (const j of between(b)) {
        const was = a.set.jets.find((o) => o.name === j.name), q = foldPoint(a.d, apply(mul(P, Q), j.q)).q;
        assert.equal(j.live, was ? 1 : 0);
        if (!was) { anew++; continue; }
        there++;
        assert.ok(Math.min(...was.copies.map((c) => dist(c.q, q))) < 0.3 * j.radius, `${sig} cut about ${JSON.stringify([x, y])}: ${j.name} stands elsewhere`);
      }
      // (as the loop has it, which knows the piece of before: fluid-loop-domain.js, commitDomain)
      carryJets(a.set, b.set, { piece: a.d, M: mul(P, Q) });
      for (const j of between(b)) {
        const q = foldPoint(a.d, apply(mul(P, Q), j.q)).q, own = a.set.jets.some((o) => o.name === j.name), stood = own || between(a).some((o) => o.copies.some((c) => dist(c.q, q) < 0.02));
        assert.equal(j.live, stood ? 1 : 0, `${sig} cut about ${JSON.stringify([x, y])}: ${j.name}`); if (stood && !own) renamed++;
      }
    }));
  }
  assert.ok(cuts > 30 && there > 60 && anew > 60 && renamed > 40, `${cuts} cuts: ${there} jets that stay, ${anew} new ones, ${renamed} that stay under another name`);
});

/** The cuts that can be made of a surface, about any two ends. */
const cutsIn = (m) => piecesOf(m).filter((p) => (p.ends || []).length > 3).flatMap(({ ends }) => ends.flatMap((x, i) => ends.slice(i + 1).map((y) => [x, y])));
const stands = (d) => `${d.kind} ${d.ink} ${d.index}`;

test('a jet between the features that stands where one stood before a cut has its ink and its beat, after a second cut too; and the link has every jet that the page has', () => {
  // (by its place in the list, which a cut writes anew, 245 of 475 had another ink; and those of a second cut's page, 21 of 52)
  let cuts = 0, stay = 0, other = 0, links = 0;
  for (const sig of ['oo', 'ooo', 'oooo', 'o33', 'oo22', '33333', '333333', '234567', 'xxxxx', 'ooo2', 'o3333', 'ffff', 'off', 'oof', '222f']) {
    for (const pair of cutsIn(model(sig)).slice(0, 6)) {
      const m = model(sig);
      for (let k = 0; k < 2; k++) {
        const ends = k ? cutsIn(m)[0] : pair; if (!ends) break;
        const was = lay(m), P = picToDomMatrix(m, was.d).M; try { if (!doCut(m, ...ends).fresh) break; } catch { break; }
        const now = lay(m), over = mul(P, inv(picToDomMatrix(m, now.d).M)), says = `${sig}, cut about ${JSON.stringify(pair)}${k ? ' and once more' : ''}`; cuts++;
        for (const j of between(now)) {
          const own = was.set.jets.find((o) => o.id === j.id), q = foldPoint(was.d, apply(over, j.q)).q;
          // (its pair of pants stays, and with it all that it has)
          if (own) assert.equal(stands(j), stands(own), `${says}: ${j.name}`);
          const there = between(was).find((o) => o.copies.some((c) => dist(c.q, q) < 0.02)); if (!there) continue;
          stay++; if (there.ink !== j.ink) other++;
        }
        const link = lay(decode(`${encode(m)}&v=${viewToken(m)}`)); links++;
        assert.deepEqual(link.set.jets.map(stands), now.set.jets.map(stands), `${says}: by its link`);
      }
    }
  }
  assert.ok(cuts > 60 && stay > 200 && links === cuts, `${cuts} cuts, ${stay} jets that stand where one stood, ${links} links`);
  // (what is left falls on a place of another pair, by the symmetry of the surface as it opens: it is no place that stays)
  assert.ok(other < 0.05 * stay, `${other} of ${stay} have another ink`);
});

/** The places of a flat piece in the picture: each jet between the features with all of its images there. */
function inPlane({ m, d, set }) {
  const [a, b, c, e, f, g] = m.st.view, round = [-3, -2, -1, 0, 1, 2, 3];
  return between({ set }).map((j) => ({ says: stands(j), at: d.syms.flatMap(({ M, t }) => round.flatMap((h) => round.map((k) => {
    const u = M[0] * j.uv[0] + M[1] * j.uv[1] + t[0] + h, v = M[2] * j.uv[0] + M[3] * j.uv[1] + t[1] + k, x = u * d.e1[0] + v * d.e2[0], y = u * d.e1[1] + v * d.e2[1];
    return [a * x + b * y + c, e * x + f * y + g];
  }))) }));
}
/** Of the places `now` those that stand where one of `was` stood, and that they have what that one had. */
function keptOf(was, now, says) {
  let n = 0;
  for (const j of now) for (const o of was) if (o.at.some(([x, y]) => Math.hypot(x, y) < 3 && j.at.some(([p, q]) => Math.hypot(p - x, q - y) < 0.01))) { n++; assert.equal(j.says, o.says, says); }
  return n;
}

test('the places of a wallpaper whose cell is drawn out keep their ink and their beat wherever a hand has taken the picture, and those of 2222 through a cut', () => {
  // (they were set out from the copy of the first nozzle that is nearest to the picture's middle: a hand, then a step of the slider, and two of them had taken each other's ink)
  const next = row(5), long = (sig) => model(sig, (m) => setLen(m, 0, rangeOf(m).hi - 0.01));
  let moved = 0, cut = 0;
  for (const sig of ['2222', 'o', 'xx', '2*22', '22x', '22*', '**', '*x', '*2222']) for (let k = 0; k < 6; k++) {
    const m = long(sig), was = inPlane(lay(m)), back = m.st.view.slice(); pan(m, [0, 0], [4 * next() - 2, 4 * next() - 2]);
    const now = lay(m); m.st.view = back; assert.ok(was.length > 0, sig); moved += keptOf(was, inPlane(now), `${sig}, moved ${k}`);
  }
  for (const pair of [[0, 2], [0, 3], [1, 2], [1, 3], [2, 3]]) for (const len of [0.5, 0.6, 2.6, 3, 3.4]) {
    const m = model('2222', (x) => setLen(x, 0, len)), was = inPlane(lay(m)), { st } = m; try { doCut(m, ...pair.map((f) => ({ f }))); } catch { continue; } m.st.view = tcPillowAnew(st, m.st, buildFluidDomain(m));
    cut += keptOf(was, inPlane(lay(m)), `2222 cut about ${pair}`);
  }
  assert.ok(moved > 60 && cut > 0, `${moved} places after a hand, ${cut} after a cut`);
});

test('a wallpaper whose cell a slider draws out is filled at both ends of it', () => {
  // (o was 0.83 of the picture's radius from a jet at its emptiest, ** 1.06, ∗2222 1.00)
  let n = 0;
  for (const sig of SURFACES) {
    const x = laid(sig);
    if (x.m.kind !== 'E' || !x.d || x.d.frieze || x.d.rosette) continue;
    if (x.m.euclid && !(x.m.st.dim > 0)) continue;
    const { lo, hi } = rangeOf(x.m);
    for (const len of [lo, hi]) { const { most } = emptinessFlat(laid(sig, (m) => setLen(m, 0, len))); assert.ok(most < 1.2, `${sig}, ${len} long: the emptiest place is ${most.toFixed(2)} from a jet`); }
    n++;
  }
  assert.ok(n >= 5, `${n} wallpapers with a slider`);
});

test('a ball of few features has twelve nozzles or so on the whole of it, and none of them beside its own image', () => {
  let n = 0;
  for (const sig of [...SURFACES, '44', '55', '66', '*44', '3*', '4x']) {
    const x = laid(sig);
    if (x.m.kind !== 'S' || !x.d) continue;
    assert.ok(x.set.jets.length * x.d.group.length >= 10, `${sig}: ${x.set.jets.length} jets, ${x.d.group.length} times over`);
    for (const j of between(x)) {
      const near = Math.max(...x.d.group.filter((g) => g[0] + g[4] + g[8] < 3 - 1e-9).map((g) => { const p = apply(g, j.p); return p[0] * j.p[0] + p[1] * j.p[1] + p[2] * j.p[2]; }), -1);
      assert.ok(Math.acos(Math.min(1, near)) > 0.5 * TUNE.ball - 1e-9, `${sig}: ${j.name} is ${Math.acos(near).toFixed(2)} from its own image`);
      n++;
    }
  }
  assert.ok(n > 25, `${n} nozzles between the features of balls`);
  assert.equal(laid('1').set.jets.length, 12);
  assert.equal(laid('532').set.jets.length, 3);
});

test('a strip, a rosette and a wallpaper of one shape are filled like the others', () => {
  // (∗632 had 0.96 to its emptiest place, 4∗2 0.89, ∞∞ 0.94 and the plain plane 1.6, in halves of the picture's radius: 632, which he has called good, has 0.58)
  for (const [sig, n] of [['*632', 1], ['*442', 1], ['*333', 1], ['4*2', 1], ['3*3', 1], ['ii', 2], ['ix', 1], ['i*', 1], ['.', 4], ['2.', 2], ['3.', 1], ['5.', 1], ['*.', 2]]) {
    const x = laid(sig);
    assert.equal(between(x).length, n, `${sig}: ${x.set.jets.map((j) => j.name).join(' ')}`);
    if (!x.d.frieze && !x.d.rosette) { const { most } = emptinessFlat(x); assert.ok(most < 0.9, `${sig}: the emptiest place is ${most.toFixed(2)} from a jet`); }
    // (in the strip that the fluid runs on, and in sight round a rosette's point)
    for (const { uv } of between(x)) assert.ok(x.d.frieze ? Math.abs(uv[1] - 0.5) * 2 * x.d.stripHalf < 1 : !x.d.rosette || Math.hypot(uv[0] - 0.5, uv[1] - 0.5) * x.d.e1[0] < 2.5, `${sig} at ${uv}`);
  }
});

// (of two to eight spots that are images of one another the last digit of a sine chose one until Wed 30 Dec 2026, and another browser took another: src/jet-between.js, ALIKE. The jets of these eight blew another way on the surface there, and a kept flow of theirs was not found)
test('where no slider moves the surface its nozzles stand at the same spots in every browser, and those of the eight that have equal ones to choose from where a Mac\'s Chrome had them', () => {
  const at = ({ set }) => set.jets.map((j) => [j.name, ...[...(j.uv ?? j.p), ...(j.ahead ?? []), ...(j.left ?? [])].map((x) => Math.round(1e5 * x))]);
  let n = 0;
  for (const sig of SURFACES) {
    const m = model(sig); if (m.kind === 'H' || (m.kind === 'E' && (!m.euclid || m.st.dim > 0))) continue;
    const here = at(lay(m));
    for (let s = 1; s <= 6; s++) assert.ok(elsewhere(6151 * s, () => at(laid(sig))).every(([name, ...xs], i) => name === here[i][0] && xs.every((x, k) => Math.abs(x - here[i][k + 1]) < 2 || Math.abs(Math.abs(x - here[i][k + 1]) - 1e5) < 2)), `${sig}: in another browser, ${s}`);
    n++;
  }
  assert.ok(n > 55, `${n} surfaces`);
  for (const [sig, ...want] of [['*632', 0.9375, 0.7708], ['*442', 0.6458, 0.2292], ['*333', 0.3542, 0.6458], ['4*2', 0.6458, 0.2708], ['3*3', 0.2708, 0.6458], ['ix', 0.4792, 0.8035], ['i*', 0.4792, 0.3549], ['ii', 0.4792, 0.4868, 0.5208, 0.8035]]) {
    const got = between(laid(sig)).flatMap(({ uv }) => [...uv]);
    assert.ok(got.length === want.length && got.every((x, i) => Math.abs(x - want[i]) < 1e-3), `${sig}: ${got.map((x) => x.toFixed(4))}`);
  }
});

test('no place stands on a mirror or beside it, nor by a point that the surface turns about: its own images are clear of it', () => {
  // (a jet and its image on one spot are one jet, twice as strong; and under Time + Color, where the mirror moves the colour or the time, one of two inks)
  // (a mirror or a glide, or a turn about a point, whose trace is under 3: on the hyperbolic plane what slides brings no point as near to itself as that, and a step out and back, which is none, is not told from it on a large piece)
  const brings = (g) => det(g) < 0 || g[0] + g[4] + g[8] < 2.99;
  let n = 0;
  for (const sig of [...SURFACES, '*22x', '*23*', '*3*', '22**', '*2*2', '*45*67', '*22*2', '*22*33', '*ii*', 'o*22', '4*56', '33*23', '23*i']) {
    const x = laid(sig), { d } = x;
    if (!d) continue;
    for (const j of between(x)) {
      let near = Infinity;
      if (d.kind === 'H') { const one = d.walls.map((w) => w.g); for (const g of [...one, ...one.flatMap((a) => one.map((b) => mul(a, b)))]) if (brings(g)) near = Math.min(near, dist(j.q, apply(g, j.q))); }
      else if (d.kind === 'S') { for (const g of d.group) if (brings(g)) near = Math.min(near, Math.acos(Math.max(-1, Math.min(1, apply(g, j.p).reduce((c, v, i) => c + v * j.p[i], 0))))); }
      else for (const { M, t } of d.syms) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        const u = M[0] * j.uv[0] + M[1] * j.uv[1] + t[0] - j.uv[0], v = M[2] * j.uv[0] + M[3] * j.uv[1] + t[1] - j.uv[1], w = [u - Math.round(u) + a, v - Math.round(v) + b];
        if (Math.abs(M[0] - 1) + Math.abs(M[3] - 1) + Math.abs(w[0]) + Math.abs(w[1]) > 1e-9) near = Math.min(near, Math.hypot(w[0] * d.e1[0] + w[1] * d.e2[0], w[0] * d.e1[1] + w[1] * d.e2[1]));
      }
      assert.ok(near > 2.4 * j.radius, `${sig}: ${j.name} is ${(near / j.radius).toFixed(2)} of its radii from its own image`);
      n++;
    }
  }
  assert.ok(n > 300, `${n} places`);
});

test('what was well filled has the jets that it had, to the last nozzle', () => {
  for (const sig of ['3333', '2223', '222222', '22222', '2233', '2333', '237', '642', '*642', '*237', '*2223', '*22222', '23i', '2222', '632', '333', '442', 'o', 'xx', '2*22', '222', '332', '*532', '6.', '*4.', '*ii', '22i']) {
    const x = laid(sig);
    assert.equal(between(x).length, 0, `${sig}: ${x.set.jets.map((j) => j.name).join(' ')}`);
  }
});

test('the places by the shape: one beside each cut, on either side of it, and one in the middle of each hexagon', () => {
  const kinds = (sig) => between(laid(sig)).map((j) => j.kind).join(' '), pair = 'cut middle middle';
  assert.equal(kinds('oo'), `${pair} ${pair}`);
  assert.equal(kinds('ooo'), `cut cut cut middle middle ${pair} ${pair} ${pair}`);   // (the pair of pants in the middle has three cuts and no feature)
  assert.equal(kinds('o33'), pair);                                                  // (the pair with the two cones is as full as 3333: it has its cones' jets alone)
  assert.equal(kinds('xxx'), 'middle middle');
  assert.equal(kinds('777'), 'middle middle');
  assert.equal(kinds('*4444'), 'cut middle cut middle');                             // (its seams are mirrors: the one hexagon is the other's image)
  assert.equal(kinds('fff').split(' ').filter((k) => k === 'flare').length, 18);     // (two in a ring round each cuff, and four in one twice as far out)
});

test('a place has as much of a nozzle as it is bare, and comes and goes by degrees', () => {
  assert.equal(shareAt(TUNE.full), 0);
  assert.equal(shareAt(TUNE.bare), 1);
  let last = 0;
  for (let gap = 0.5; gap < 1.5; gap += 0.001) { const s = shareAt(gap); assert.ok(s >= last && (s === 0 || s >= 0.2) && countOf(s) >= countOf(last) && countOf(s) - countOf(last) < 0.02, `${gap}: ${last} to ${s}`); last = s; }
  // 3333 with its cut drawn out: four places fill one after the other, and the jets at the cones give way to them
  const seen = [];
  for (let len = 2.8; len < 7; len += 0.1) { const x = laid('3333', (m) => setLen(m, 1, len)); seen.push([between(x).length, x.set.jets[0].radius]); }
  assert.equal(seen[0][0], 0);
  assert.equal(seen[seen.length - 1][0], 4);
  seen.forEach(([n, r], i) => { if (i) assert.ok(Math.abs(r / seen[i - 1][1] - 1) < 0.08, `at ${(2.8 + 0.1 * i).toFixed(1)}: ${n} places, a cone's jet ${r.toFixed(4)} wide after ${seen[i - 1][1].toFixed(4)}`); });
});

test('a slider there and back, and the surface opened again, give the jets that were there', () => {
  for (const [sig, id] of [['oo', 1], ['oo', 3], ['ooo', 1], ['o33', 2], ['xxx', 2], ['of', 2], ['*4444', 1], ['33333', 2]]) {
    const first = told(laid(sig)), m = model(sig), { len, tw } = m.st.cuts[id];
    assert.deepEqual(told(laid(sig)), first, `${sig}, opened again`);
    for (let k = 1; k <= 20; k++) { setLen(m, id, len + 0.1 * k); setTw(m, id, tw + 0.02 * k); lay(m); }
    for (let k = 19; k >= 0; k--) { setLen(m, id, len + 0.1 * k); setTw(m, id, tw + 0.02 * k); }
    const back = lay(m), was = laid(sig);
    // (the picture is carried along by the way, and with it the piece of the surface that the jets are told in: what stays is how they stand to one another)
    assert.deepEqual(told(back).map(({ name, ink, index }) => [name, ink, index]), first.map(({ name, ink, index }) => [name, ink, index]), sig);
    const ways = ({ set }) => set.jets.map((a) => set.jets.map((b) => Math.min(...a.copies.flatMap((x) => b.copies.map((y) => dist(x.q, y.q))))));
    const A = ways(back), B = ways(was);
    A.forEach((r, i) => r.forEach((x, k) => assert.ok(Math.abs(x - B[i][k]) < 1e-5, `${sig}: ${first[i].name} and ${first[k].name} are ${x} apart, and were ${B[i][k]}`)));
  }
});

test('a place keeps its number, its ink and its beat whichever others have a nozzle', () => {
  const by = new Map();
  for (let len = 0.6; len <= 7; len += 0.2) {
    const x = laid('234567', (m) => setLen(m, 2, len)), names = atFeatures(x).length;
    for (const j of between(x)) {
      const said = `${j.ink} ${j.index}`;
      assert.equal(by.get(j.name) ?? said, said, `${j.name} at ${len.toFixed(1)}`);
      by.set(j.name, said);
      assert.ok(j.index >= names, `${j.name} has the number ${j.index} of ${names} jets at the features`);
    }
  }
  assert.ok(by.size > 8, `${by.size} places had a nozzle somewhere`);
  assert.equal(new Set([...by.values()].map((s) => s.split(' ')[1])).size, by.size, 'no two have one beat');
});

test('the jets of a surface are told apart: no two of one pair of pants have one ink while there are inks left', () => {
  for (const sig of ['oo', 'ooo', 'o33', 'xxx', '33333', '777', '4444', 'xxxx']) {
    const inks = laid(sig).set.jets.map((j) => j.ink), most = Math.max(...JET_INKS.map((_, k) => inks.filter((c) => c === k).length));
    assert.ok(inks.every((k) => k >= 0 && k < JET_INKS.length) && most <= Math.ceil(inks.length / JET_INKS.length) + 1, `${sig}: ${inks.join(' ')}`);
  }
  // (a pair of oo: its handle's two, the cut's and the two in the middle)
  const oo = laid('oo').set.jets, of = (names) => names.map((k) => oo.find((j) => j.fi === k).ink);
  assert.equal(new Set(of([0, 1, 4, 5, 6])).size, 5);
  assert.equal(new Set(of([2, 3, 7, 8, 9])).size, 5);
});

test('a handle has a jet on either side of its waist, in either hexagon of its pair of pants, however long the waist is', () => {
  // (both stood in the one: with a waist 7 round of oo a jet came within 2.3 of 95 places of 100, and the other half of the picture was black)
  for (const len of [0.6, 2, 3.5, 7]) for (const sig of ['oo', 'o33', 'o4']) {
    const m = model(sig, (x) => setLen(x, 1, len)), { d, set } = lay(m), own = set.jets.filter((j) => j.kind === 'port' || j.kind === 'round').slice(0, 2);
    assert.equal(own.length, 2);
    const { rest } = emptiness({ d, set: { jets: atFeatures({ set }) } });
    assert.ok(rest < 2, `${sig}, a waist ${len} round: with the features' jets alone 95 places of 100 within ${rest.toFixed(2)}`);
  }
});

test('under an assignment a place is a source as any feature is: its copies all or none, and its turn whether it has a nozzle or not', () => {
  const under = (sig, text, change) => { const m = model(sig, change); tcSet({ ...tcParse(text), sig: tcSigOf(m) }); return lay(m); };
  try {
    for (const [sig, text] of [['oo', 'c2.1.1.1.1'], ['xxx', 'c2.1.1.0'], ['3333', 'c3.1.1.1'], ['of', 'c2.1.0']]) {
      const { d, set } = under(sig, text), sets = new Map();
      assert.ok(d.tc, `${sig} ${text}`);
      for (const j of set.jets) sets.set(j.src, (sets.get(j.src) || 0) + 1);
      for (const [src, n] of sets) assert.equal(n, d.tc.N, `${sig} ${text}: source ${src} has ${n} of ${d.tc.N} copies`);
      assert.ok(set.jets.length <= d.tc.N * Math.max(MAX_JETS, Math.floor(TC_MAX_JETS / d.tc.N)));
    }
    // (a beat goes by the source's number: it may not pass to another when a place fills)
    const turns = (len) => new Map(under('3333', 'c3.1.1.1', (m) => setLen(m, 1, len)).set.jets.map((j) => [`${j.kind}:${j.fi}`, j.src]));
    const short = turns(2.8), long = turns(6);
    assert.equal(short.size, 4);
    assert.ok(long.size > 6);
    for (const [name, src] of short) assert.equal(long.get(name), src, name);
  } finally { tcClear(); }
});

test('the engine is told of a surface with many jets, whose steps may wait two at a time', () => {
  for (const [sig, many] of [['3333', false], ['oo', false], ['ooooooo', true], ['ffff', true]]) {
    const { d, set } = laid(sig);
    assert.equal(d.jetPacketsPerStep, many ? set.jets.length + set.wells.length : undefined, sig);
  }
});
