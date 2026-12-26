// crown-cells.test.js — a crown whose neck runs through cone points.
//
// His question of Wed 2 Dec 2026, with the address of 22*22 in the chainmail: "why does the Voronoi diagram have
// everything the same color, is it a bug?" With two cone points of order 2 and a crown (22*3, 22*22, 22*∞) the pair
// of pants outside the crown's neck is flat: the neck is the segment between the two cone points, there and back, and
// both lie ON it. Measured from its neck, the crown left them no cell: no ring round either, and the crown's band, held
// back by nothing but its own mirror image, filled the collar in the one colour. There the crown is now measured from
// a curve within its collar (collars-h.js, neckDepth), as an open funnel is from one beyond its cuff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, mdot, dist, det, tx, inv as inverse } from '../src/hyp.js';
import { tilesWithin } from '../src/tile-walk.js';
import { geometry } from '../src/tree.js';
import { makeModel, parseSignature, featuresOf, cutsOf, piecesOf, setLen, setTw, encode, decode } from '../src/model.js';
import { scene, rims, neckDepth, NECK_SHARE, FUNNEL_DEEP, RMAX, OVERLAP } from '../src/pattern.js';
import { printOf, CELL_PRINTS, PEBBLE } from '../src/prints.js';
import { crownCells } from '../src/crown-cells.js';
import { sceneByFeature, mirrorCorners } from '../src/scene-by-feature.js';
import { createSceneHelper } from '../src/page-scene.js';
import { inCollar } from '../src/tree.js';

const HIS = 'k=22*22&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0';
const FLAT = ['22*2', '22*3', '22*6', '22*22', '22*23', '22*33', '22*222', '22*∞', '22*2∞', '22*∞∞'];
const modelOf = (text) => makeModel(parseSignature(text));
const neckOf = (m) => cutsOf(m).find((c) => c.crown !== undefined);
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

/**
 * By looking: how far the mirror stands from a crown's neck where it comes nearest. Every line of mirror in every
 * tile within 3.2 of the middle, against the copy of the neck that passes nearest the middle: the nearest of them is
 * a stretch of that neck's own collar, and none of them crosses the neck. (The picture is stood on the flat pair of
 * pants outside the neck: with long arcs the page's own place can be farther from the neck than this looks.)
 */
function widthByLooking(m) {
  const flat = m.st.pants.findIndex((pp) => pp.filter((e) => e.f !== undefined).length === 2 && !pp.some((e) => e.k !== undefined || e.twin));
  const st = { ...m.st, root: flat, view: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, geo = geometry(st);
  const top = st.pants.map((pp) => !!pp[1].twin), low = st.pants.map((pp, y) => !top[y] && pp.some((e) => e.k !== undefined));
  const necks = [], walls = [];
  for (const t of tilesWithin(geo, Math.cosh(3.2))) {
    const H = geo.hex[t.y], pp = st.pants[t.y], collar = pp.some((e) => e.k !== undefined || e.twin);
    pp.forEach((e, i) => { if (e.c !== undefined && !e.twin && !collar && st.cuts[e.c].crown !== undefined) necks.push(apply(t.M, H.end[i].n)); });
    if (low[t.y]) for (let k = 0; k < 3; k++) walls.push(apply(t.M, H.w[k]));
    if (top[t.y]) walls.push(apply(t.M, [1, 0, 0]));
  }
  necks.sort((a, b) => Math.abs(a[2]) - Math.abs(b[2]));
  let w = Infinity, crossing = 0;
  for (const l of walls) { const c = Math.abs(mdot(necks[0], l)); if (c < 1 - 1e-9) crossing++; else w = Math.min(w, Math.acosh(Math.max(1, c))); }
  return { w, crossing, walls: walls.length };
}

test('which crowns: one whose neck has a flat pair of pants outside it, and no other; the depth is 0.84 of the way to the mirror, ln 2 at most', () => {
  // every other crown, mirror and funnel is measured as it was
  for (const text of ['33*23', '33*2', '23*2', '222*3', '2222*2', 'o*2', '333*', '33*2∞', '22*2*2', '22f', '2f*23']) {
    const m = modelOf(text);
    for (const id of Object.keys(m.st.cuts)) assert.equal(neckDepth(m, id), 0, `${text}: cut ${id}`);
    const got = rims(m, {});
    for (const x of featuresOf(m)) if (x.kind === 'crown') assert.equal(got[x.key].deep, undefined, `${text}: ${x.name} is measured from its neck`);
  }
  for (const text of FLAT) {
    for (const L of [0.6, 1, 1.7, 2.4, 3.3, 4.5, 6, 7]) {
      const m = modelOf(text), neck = neckOf(m);
      setLen(m, neck.id, L);
      const d = neckDepth(m, neck.id), seen = widthByLooking(m);
      assert.equal(seen.crossing, 0, `${text}, neck ${L}: a line of mirror crosses the neck`);
      assert.ok(seen.walls > 4 && near(d, Math.min(FUNNEL_DEEP, NECK_SHARE * seen.w), 1e-9), `${text}, neck ${L}: measured from ${d} within, and the mirror stands ${seen.w} off the neck`);
      assert.equal(rims(m, {})['c' + neck.id].deep, d, `${text}, neck ${L}: the rim says what it is measured from`);
    }
  }
  // one corner at infinity: sinh(l / 2) sinh w = 1 (test/ideal-corners.test.js); one corner of order 2: cosh 2w = coth^2(l / 2)
  for (const L of [1.2, 2.4, 4]) {
    const a = modelOf('22*∞'), b = modelOf('22*2');
    setLen(a, neckOf(a).id, L); setLen(b, neckOf(b).id, L);
    assert.ok(near(neckDepth(a, neckOf(a).id), Math.min(FUNNEL_DEEP, NECK_SHARE * Math.asinh(1 / Math.sinh(L / 2))), 1e-9), `22*∞, neck ${L}`);
    assert.ok(near(neckDepth(b, neckOf(b).id), Math.min(FUNNEL_DEEP, NECK_SHARE * 0.5 * Math.acosh(1 / Math.tanh(L / 2) ** 2)), 1e-9), `22*2, neck ${L}`);
  }
});

test('the curve a crown is measured from lies inside its collar whatever the arcs behind the neck are: never beyond the mirror', () => {
  // (the page makes every arc 2.4 long; an address may hold any)
  let tried = 0, shorter = 0;
  for (const [sig, arcs] of [['22*22', 1], ['22*23', 1], ['22*222', 2], ['22*2∞', 1], ['22*2222', 3]]) {
    for (const la of [0.6, 1.3, 2.4, 4, 6.5]) for (const lb of [0.9, 2.4, 5]) for (const L of [0.8, 2.4, 5]) {
      const m = modelOf(sig), neck = neckOf(m), ids = Object.keys(m.st.cuts).filter((id) => m.st.cuts[id].arc !== undefined);
      assert.equal(ids.length, arcs, sig);
      ids.forEach((id, j) => setLen(m, id, j % 2 ? lb : la, true));
      setLen(m, neck.id, L);
      const d = neckDepth(m, neck.id), seen = widthByLooking(m);
      assert.equal(seen.crossing, 0, `${sig}, arcs ${la} ${lb}, neck ${L}: a line of mirror crosses the neck`);
      // (to a millionth: with arcs 0.6 long and a neck 5 long the tiles looked at are many and long, and the looking is good to eight digits)
      assert.ok(d > 0 && d <= Math.min(FUNNEL_DEEP, NECK_SHARE * seen.w) + 1e-6, `${sig}, arcs ${la} ${lb}, neck ${L}: measured from ${d} within, and the mirror stands ${seen.w} off the neck`);
      if (d < Math.min(FUNNEL_DEEP, NECK_SHARE * seen.w) - 1e-4) shorter++;
      tried++;
    }
  }
  assert.ok(tried >= 200, tried + ' shapes');
  // (with a long arc the arc itself comes nearer the neck than the mirror's middle line does, and the depth is the more careful of the two)
  assert.ok(shorter >= 1 && shorter < tried / 2, `${shorter} of ${tried} shapes are measured from nearer the neck than the mirror alone would ask`);
});

test('his state, 22*22: three colours. Each cone point has a ring of its own, the two alike, and the crown its ribbon', () => {
  const m = decode(HIS), F = featuresOf(m), got = rims(m, {}), neck = neckOf(m), d = neckDepth(m, neck.id);
  assert.deepEqual(F.map((x) => x.name + ':' + x.kind), ['P2:cone', 'Q2:cone', '∗22:crown']);
  assert.ok(near(d, NECK_SHARE * 0.5 * Math.acosh((Math.cosh(1.2) ** 2 + Math.cosh(1.2)) / Math.sinh(1.2) ** 2), 1e-9), `measured from ${d} within the collar`);
  assert.ok(got.f0.reach > 0.5 && near(got.f0.reach, got.f1.reach, 1e-9), `the cone points' rings reach ${got.f0.reach} and ${got.f1.reach}`);
  // a ring: longer along the neck (to the next cone point, or as far as the crown's curve is off) than across it (half the way to the curve)
  const raw = rims(m, {}, 1, { raw: true, own: 1, make: (info) => info.rs });
  for (const f of ['f0', 'f1']) {
    const rs = raw[f], n = rs.length;
    assert.ok(near(Math.max(...rs), Math.min(d, 2.4 / 4), 1e-9) && near(rs[0], rs[n / 2], 1e-9), `${f}: along the neck ${rs[0]}`);
    assert.ok(near(Math.min(...rs), d / 2, 1e-9) && near(rs[n / 4], d / 2, 1e-9), `${f}: across it ${rs[n / 4]}, half of ${d}`);
  }
  // the crown's rim: within its collar's side of the neck all along, nearest the neck midway between the cone points
  const rim = got['c' + neck.id], hs = rim.pts.map((q) => Math.asinh(q[1]));
  assert.ok(rim.open && rim.pts.length === 65 && hs.every((h) => h < -0.05 && h > -d), `the crown's rim stands ${Math.min(...hs)} .. ${Math.max(...hs)} off its neck`);
  assert.ok(near(rim.reach, -Math.min(...hs), 1e-9));
  // and it is no pair of pants one could cut
  assert.ok(piecesOf(m).every((p) => p.ends.length === 3));
});

/** A rim as points of the picture: laid at the copy of its feature nearest the middle (of a neck: the one whose frame is no mirror image). */
function laid(m, key, rim, sc) {
  const nearest = (list, ok) => { let b = null; for (const r of list) if (ok(r) && (!b || r.p[2] < b.p[2])) b = r; return b; };
  const T = key[0] === 'f' ? nearest(sc.cones, (c) => 'f' + c.f === key).T : nearest(sc.edges, (r) => 'c' + r.c === key && det(r.F) > 0).F;
  return rim.pts.map((q) => apply(T, q));
}
/** How far everything stands from the point y of the picture, as the cells count it: a cone point by the distance, the crown from its curve d within the collar, on either side of every copy of its neck. Sorted. */
function measures(sc, y, neck, d) {
  const out = [];
  for (const c of sc.cones) out.push(dist(c.p, y));
  for (const l of sc.lines) if (String(l.c) === String(neck)) { const s = Math.asinh(mdot(y, l.n)); out.push(Math.abs(s - d), Math.abs(s + d)); }
  return out.sort((a, b) => a - b);
}

test('the cells of 22*N: each point of every rim is as near to its own feature as to the next thing, by the picture\'s own list', () => {
  let rays = 0, tight = 0;
  for (const [text, L] of [['22*3', 2.4], ['22*22', 2.4], ['22*∞', 2.4], ['22*2∞', 1.1], ['22*23', 4], ['22*222', 3.1], ['22*2', 5.5]]) {
    const m = modelOf(text), neck = neckOf(m);
    setLen(m, neck.id, L); setTw(m, neck.id, 0.17);
    const F = featuresOf(m), d = neckDepth(m, neck.id), got = rims(m, {}, 1, { raw: true, own: 1 }), sc = scene(m, 7.4);
    for (const x of F) {
      const rim = got[x.key];
      assert.ok(rim && rim.pts.length >= 20 && rim.pts.every((q) => q.every(Number.isFinite)), `${text}: ${x.name} has a rim`);
      if (x.kind === 'crown') {
        const n = rim.pts.length - 1;
        for (let k = 0; k <= n; k += 4) assert.ok(near(Math.asinh(rim.pts[k][1]), rim.off[k % n] - d, 1e-9), `${text}: point ${k} of the crown's rim`);
        assert.ok(dist(apply(tx(L), rim.pts[0]), rim.pts[n]) < 1e-9, `${text}: a turn of ${L}`);
        assert.ok(rim.off.every((r) => r > 1e-3), `${text}: nowhere pinched onto the curve it is measured from`);
      }
      const line = laid(m, x.key, rim, sc), n = rim.open ? line.length - 1 : line.length;
      for (let k = 0; k < n; k += 2) {
        const ms = measures(sc, line[k], neck.id, d);
        assert.ok(ms[0] > 1e-3 && ms[0] <= RMAX + 1e-6, `${text}: ${x.name}: ray ${k}: ${ms[0]} off`);
        assert.ok(Math.abs(ms[1] - ms[0]) < 2e-6, `${text}, neck ${L}: ${x.name}: ray ${k}: the rim is ${ms[0].toFixed(6)} from its feature, and the next thing ${ms[1].toFixed(6)} from it`);
        rays++; tight++;
      }
    }
    // with no tile dropped from the walk the rims are the same; and so they are as the mail draws them, held back and pushed out
    const all = rims(m, {}, 1, { raw: true, own: 1, everything: true });
    for (const x of F) for (let k = 0; k < got[x.key].pts.length; k += 5) assert.ok(dist(got[x.key].pts[k], all[x.key].pts[k]) < 1e-9, `${text}: ${x.name}: measured, not searched for`);
    const mail = rims(m, {}, OVERLAP, { raw: true }), mailAll = rims(m, {}, OVERLAP, { raw: true, everything: true });
    for (const x of F) for (let k = 0; k < mail[x.key].pts.length; k += 5) assert.ok(dist(mail[x.key].pts[k], mailAll[x.key].pts[k]) < 1e-9, `${text}: ${x.name}: the mail's rim, measured, not searched for`);
  }
  assert.ok(rays > 600 && tight === rays, `${rays} rays tried`);
});

test('both cone points keep their rings however long the neck is: a mirror image of the crown, met from behind, takes nothing from them', () => {
  // (with a neck 4 long the walk of one cone point of 22*22 reached the crown's mirror image across the mirror, took
  // its curve for one that the cone point stood beyond, and that cone point alone lost its whole rim)
  for (const text of FLAT) {
    for (let L = 0.6; L <= 7.001; L += 0.4) {
      const m = modelOf(text), neck = neckOf(m);
      setLen(m, neck.id, L);
      const got = rims(m, {}), d = neckDepth(m, neck.id);
      assert.ok(near(got.f0.reach, got.f1.reach, 1e-7), `${text}, neck ${L.toFixed(1)}: the two rings reach ${got.f0.reach} and ${got.f1.reach}`);
      // (a ring reaches half the way to the curve across the neck, and along it to the next cone point or as far as the curve is off)
      assert.ok(got.f0.reach > 0.5 * Math.max(d / 2, Math.min(d, L / 4)) && got.f0.reach < OVERLAP * d + 1e-9, `${text}, neck ${L.toFixed(1)}: a ring of ${got.f0.reach}, the curve ${d} off`);
    }
  }
});

/** Every rim as numbers that do not depend on how it is laid. */
function profiles(m) {
  const got = rims(m, {}), out = {};
  for (const x of featuresOf(m)) { const rim = got[x.key]; out[x.key] = rim.off ? Array.from(rim.off) : [rim.reach, rim.pts.length]; }
  return out;
}

const apart = (M, A, B = null) => { let worst = 0, where = ''; for (const key of Object.keys(M)) { if (!A[key] || A[key].length !== M[key].length) return { d: Infinity, where: key }; let d = 0; for (let k = 0; k < M[key].length; k++) d = Math.max(d, Math.abs(M[key][k] - (B ? (A[key][k] + B[key][k]) / 2 : A[key][k]))); if (d > worst) { worst = d; where = key; } } return { d: worst, where }; };
const jumps = (addr, set, lo, hi, steps, tol = 0.03, told = profiles) => {
  const shape = (v) => { const m = decode(addr); set(m, v); return told(m); }, found = [];
  const check = (va, A, vb, B, depth) => {
    const vm = (va + vb) / 2, M = shape(vm), off = apart(M, A, B);
    if (off.d <= tol / 2) return;
    if (vb - va < 1e-6 || depth > 22) { found.push(`at ${vm.toFixed(5)} the rim of ${off.where} jumps by ${apart(A, B).d.toFixed(3)}`); return; }
    check(va, A, vm, M, depth + 1); check(vm, M, vb, B, depth + 1);
  };
  let va = lo, A = shape(lo);
  for (let i = 1; i <= steps; i++) { const vb = lo + ((hi - lo) * i) / steps, B = shape(vb); check(va, A, vb, B, 0); va = vb; A = B; }
  return found;
};

test('no cell of 22*N jumps as the neck is made longer or shorter, or turned: over the whole run of both sliders', () => {
  for (const text of ['22*3', '22*22', '22*∞', '22*2∞', '22*2']) {
    const m = modelOf(text), neck = neckOf(m), addr = encode(m);
    assert.deepEqual(jumps(addr, (mm, v) => setLen(mm, neck.id, v), 0.6, 7, 16), [], `${text}: the neck's Length`);
    assert.deepEqual(jumps(addr, (mm, v) => setTw(mm, neck.id, v), -0.5, 0.5, 8), [], `${text}: the neck's Twist`);
  }
  // and the depth itself: hundredth by hundredth of the neck's Length it moves by a hundredth at most
  for (const text of FLAT) {
    let last = null;
    for (let s = 0; s <= 640; s++) {
      const m = modelOf(text), neck = neckOf(m);
      setLen(m, neck.id, 0.6 + 0.01 * s);
      const d = neckDepth(m, neck.id);
      if (last !== null) assert.ok(d <= last + 1e-12 && last - d < 0.012, `${text}, neck ${(0.6 + 0.01 * s).toFixed(2)}: the depth goes from ${last} to ${d}`);
      last = d;
    }
  }
});

test('the other prints of 22*N: a pebble, a ring and ripples for each cone point and for the crown', () => {
  for (const text of ['22*3', '22*22', '22*∞']) {
    const m = modelOf(text), F = featuresOf(m), starts = Object.fromEntries(F.map((x) => [x.key, 0]));
    for (const kind of CELL_PRINTS) {
      const got = printOf(m, starts, kind);
      for (const x of F) {
        const e = got[x.key];
        assert.ok(e && e.strands === true && e.length >= 1 && Number.isFinite(e.reach), `${text}, ${kind}: ${x.name} is drawn`);
        for (const s of e) assert.ok(s.length >= 2 && s.every((q) => q.every(Number.isFinite) && Math.abs(q[0] * q[0] + q[1] * q[1] - q[2] * q[2] + 1) < 1e-6 * q[2] * q[2]), `${text}, ${kind}: ${x.name}: points of the plane`);
      }
    }
  }
});

// ---- the Pebbles past a crown's neck (Fri 25 Dec 2026). A crown's stone ended in a straight cut along its neck, and from there to the mirrors and their
// corners nothing was laid at all: 53 % of the disc was black on 22∗∞, 37 on 333∗∞, 31 on o∗∞. Now it goes on to the mirrors, and each corner has a stone.
const CROWNS = ['22*∞', '333*∞', 'o*∞', '22*22', '22*7', '22*23', '22*234', '22*2∞', '2f*23', '*23*45*67', '3f*∞'];
/** Every stone of the Pebbles whose place is within R, as an outline in Klein's disc, where a side is straight: { key, color, poly, box }. */
function stonesOf(m, R) {
  const F = featuresOf(m), at = new Map(F.map((x) => [x.key, x])), peb = printOf(m, {}, 'pebbles'), sc = sceneByFeature(scene(m, R, { cache: false, skipSegs: true }), m, F, at, F.map(() => null));
  const out = [], all = [...F, ...mirrorCorners(m).map((_, k) => ({ key: 'k' + k, i: F.length + k }))];
  for (const x of all) for (const c of [...sc.cones, ...sc.rims].filter((q) => q.f === x.i)) for (const s of peb[x.key] || []) {
    if (s.look !== 'fill') continue;
    const flip = det(c.T) < 0, poly = s.map((q) => { const p = apply(c.T, q); return [p[0] / p[2], p[1] / p[2]]; });
    out.push({ key: x.key, color: (flip && (s.flipColor || peb[x.key].flipColor)) || s.color || x.color, poly, box: [Math.min(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[0])), Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[1]))] });
  }
  return out;
}
const holds = ({ poly, box }, [x, y]) => {
  if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > y) !== (poly[j][1] > y) && x < poly[i][0] + ((y - poly[i][1]) * (poly[j][0] - poly[i][0])) / (poly[j][1] - poly[i][1])) inside = !inside;
  return inside;
};

test('the Pebbles go on past a crown\'s neck to its mirrors, and each of its corners has a stone: no wide place is bare, and no two stones lie on each other', () => {
  for (const text of CROWNS) for (const L of [null, 0.7, 4]) {
    const m = modelOf(text);
    if (L) for (const c of cutsOf(m)) if (c.crown !== undefined) setLen(m, c.id, L);
    const said = `${text}${L ? ', neck ' + L : ''}`, laid = stonesOf(m, 4.6), geo = m.geo, open = (m.st.F || 0) > 0;
    // places spread evenly over the plane within 1.8 of the middle, and each asked what lies on it
    let bare = 0, all = 0;
    for (let i = 0; i < 700; i++) {
      const r = Math.acosh(1 + (Math.cosh(1.8) - 1) * ((i + 0.5) / 700)), a = i * 2.399963229728653, p = [Math.tanh(r) * Math.cos(a), Math.tanh(r) * Math.sin(a)];
      // (the two sides of a handle's waist go a hair over it, each its own ink)
      const on = laid.filter((s) => holds(s, p)), kinds = new Set(on.map((s) => s.key.replace(/[+-]$/, '')));
      assert.ok(kinds.size <= 1, `${said}: at ${p.map((v) => v.toFixed(3))} lie the stones of ${[...new Set(on.map((s) => s.key))].join(' and ')}`);
      if (on.length > 1 && /^[ck]\d+$/.test(on[0].key)) assert.ok(new Set(on.map((s) => s.color)).size === 1, `${said}: at ${p.map((v) => v.toFixed(3))} two inks lie on each other`);
      all++; if (!on.length) bare++;
    }
    // (an open funnel's far side has no stone, as on every surface with one)
    if (!open) assert.ok(bare / all < 0.46, `${said}: ${((100 * bare) / all).toFixed(0)} % of the plane about the middle is bare`);
    // and past every neck: a little way along its row, and of the way to the mirror a third and two thirds
    for (const id of Object.keys(m.st.cuts)) {
      if (m.st.cuts[id].crown === undefined) continue;
      const sd = geo.sides[id].find((x) => x && !inCollar(m.st.pants[x.y])), cells = crownCells(m, id, sd), len = m.st.cuts[id].len;
      const e = scene(m, 4.6, { cache: false, skipSegs: true }).edges.filter((q) => String(q.c) === id).sort((a, b) => a.p[2] - b.p[2])[0];
      for (let k = 0; k < 24; k++) for (const share of [0.33, 0.66]) {
        const u = -len / 2 + (len * (k + 0.5)) / 24, r = share * cells.inside(u), p = apply(e.F, [Math.sinh(u) * Math.cosh(r), -Math.sinh(r), Math.cosh(u) * Math.cosh(r)]);
        if (r > neckDepth(m, id) && p[2] < Math.cosh(3)) assert.ok(laid.some((s) => holds(s, [p[0] / p[2], p[1] / p[2]])), `${said}: bare ${r.toFixed(2)} past the neck, ${u.toFixed(2)} along it`);
      }
    }
  }
});

test('the cells past a crown\'s neck, by the picture\'s own list: the crown\'s ends at the mirrors, and between it and a corner, and between two corners, halfway', () => {
  for (const text of CROWNS) for (const L of [null, 0.7, 4]) {
    const m = modelOf(text);
    if (L) for (const c of cutsOf(m)) if (c.crown !== undefined) setLen(m, c.id, L);
    const sc = scene(m, 6.8, { cache: false }), said = `${text}${L ? ', neck ' + L : ''}`;
    for (const id of Object.keys(m.st.cuts)) {
      if (m.st.cuts[id].crown === undefined) continue;
      const sd = m.geo.sides[id].find((x) => x && !inCollar(m.st.pants[x.y])), { inside, corners } = crownCells(m, id, sd), len = m.st.cuts[id].len;
      assert.deepEqual(corners.map((c) => c.key).sort(), m.st.crowns.find((c) => c && String(c.neck) === id).corners.map((k) => 'k' + k).sort(), `${said}: a cell for each corner`);
      const e = sc.edges.filter((q) => String(q.c) === id).sort((a, b) => a.p[2] - b.p[2])[0], Fi = inverse(e.F);
      const walls = sc.segs.map(([p, q]) => apply(Fi, [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[1] * q[0] - p[0] * q[1]]));
      const places = sc.corners.filter((c) => m.st.crowns.find((x) => x && String(x.neck) === id).corners.includes(c.k)).map((c) => (c.ideal ? { X: apply(Fi, apply(c.T, [0, -2, 2])) } : { p: apply(Fi, c.p) }));
      for (let k = 0; k < 41; k++) {
        const u = -len / 2 + (len * k) / 40, r = inside(u), x = [Math.sinh(u) * Math.cosh(r), -Math.sinh(r), Math.cosh(u) * Math.cosh(r)];
        // to the nearest line of mirror straight in, or as far from a corner as from the neck
        const wall = walls.reduce((d, n) => { const t = -(n[0] * Math.sinh(u) - n[2] * Math.cosh(u)) / n[1]; return t < -1e-9 && t > -1 ? Math.min(d, Math.atanh(-t)) : d; }, RMAX);
        const off = places.reduce((d, c) => Math.min(d, c.p ? dist(c.p, x) : Math.log(-mdot(c.X, x))), Infinity);
        assert.ok(near(r, wall, 1e-5) || near(r, off, 1e-5) || r === RMAX, `${said}: ${u.toFixed(2)} along the neck its ground ends ${r.toFixed(4)} in: the mirror is ${wall.toFixed(4)} in, a corner ${off.toFixed(4)} off`);
        assert.ok(r <= wall + 1e-5 && off >= r - 1e-5, `${said}: ${u.toFixed(2)} along the neck its ground goes over the mirror or into a corner's`);
      }
      // a corner's cell, in the copy nearest the middle: each point of its rim is as far from the corner as from the nearest neck or other corner of all that are listed
      const necks = sc.edges.filter((q) => m.st.cuts[q.c].crown !== undefined).map((q) => apply(q.F, [0, 1, 0]));
      const ends = sc.corners.map((q) => (q.ideal ? { at: apply(q.T, [0, -2, 2]), off: (x) => Math.log(-mdot(apply(q.T, [0, -2, 2]), x)) } : { at: q.p, off: (x) => dist(q.p, x) }));
      for (const c of corners) {
        const own = sc.corners.filter((q) => 'k' + q.k === c.key).sort((q, r) => q.p[2] - r.p[2])[0], here = own.ideal ? apply(own.T, [0, -2, 2]) : own.p;
        const rest = ends.filter((q) => !q.at.every((v, i) => Math.abs(v / q.at[2] - here[i] / here[2]) < 1e-7));
        for (let k = 0; k < c.n; k++) {
          const r = c.rs[k], x = apply(own.T, c.pt(k, r)), off = Math.min(...necks.map((n) => Math.abs(Math.asinh(mdot(n, x)))), ...rest.map((q) => q.off(x)));
          if (x[2] < Math.cosh(4.4)) assert.ok(near(r, off, 1e-4) || (r === RMAX && off > r - 1e-4), `${said}: ${c.key}, ray ${k}: its cell ends ${r.toFixed(4)} from it, and ${off.toFixed(4)} from the next thing`);
        }
      }
    }
  }
});

test('the page has a stone for every feature and behind them, where the scene lists the corners, one for every corner past a crown\'s neck', () => {
  for (const text of CROWNS) {
    const m = modelOf(text), feats = featuresOf(m), ends = mirrorCorners(m), page = { view: { m, feats }, print: { kind: 'pebbles', theta: feats.map(() => 0) } };
    const chain = createSceneHelper(new Proxy({ page, fluidy: () => false }, { get: (o, k) => o[k] ?? (() => null) })).chainOf(), made = printOf(m, {}, 'pebbles');
    assert.equal(chain.length, feats.length + ends.length, `${text}: ${feats.length} features and ${ends.length} corners`);
    [...feats.map((x) => x.key), ...ends.map((_, k) => 'k' + k)].forEach((key, f) => assert.deepEqual(chain[f]?.map((s) => Array.from(s)), made[key].map((s) => Array.from(s)), `${text}: the ${f + 1}. of them is the stone of ${key}`));
  }
});

test('nothing past a crown\'s neck jumps while its Length or its Twist goes from end to end, and its inks stay', () => {
  for (const text of ['22*∞', '333*∞', 'o*∞', '22*23', '22*2∞']) {
    const base = modelOf(text), neck = neckOf(base), addr = encode(base), inks = new Set();
    const told = (m) => {
      const sd = m.geo.sides[neck.id].find((x) => x && !inCollar(m.st.pants[x.y])), { inside, corners } = crownCells(m, neck.id, sd), len = m.st.cuts[neck.id].len;
      return { inside: Array.from({ length: 33 }, (_, k) => inside(-len / 2 + (len * k) / 32)), ...Object.fromEntries(corners.map((c) => [c.key, c.rs])) };
    };
    assert.deepEqual(jumps(addr, (m, v) => setLen(m, neck.id, v), 0.6, 6, 14, 0.03, told), [], `${text}: the neck's Length`);
    assert.deepEqual(jumps(addr, (m, v) => setTw(m, neck.id, v), -0.5, 0.5, 6, 0.03, told), [], `${text}: the neck's Twist`);
    for (const L of [0.5, 0.9, 1.6, 2.4, 3.6, 5]) {
      const m = decode(addr); setLen(m, neck.id, L);
      const peb = printOf(m, {}, 'pebbles');
      const crown = featuresOf(m).find((x) => x.kind === 'crown'), second = peb[crown.key].flipColor, theirs = mirrorCorners(m).map((_, k) => peb['k' + k].map((s) => s.color));
      assert.ok(second && second !== crown.color, `${text}, neck ${L}: the crown's stone is ${crown.color} on this side of a mirror and ${second} on the other`);
      theirs.forEach((of, k) => assert.ok(of.every((c) => c && c === of[0] && c !== second && c !== crown.color), `${text}, neck ${L}: the stone of corner ${k} has an ink of its own, ${of.join(' and ')}`));
      inks.add([second, ...theirs.map((of) => of[0])].join());
    }
    assert.equal(inks.size, 1, `${text}: the crown's second ink and its corners' are the same at every shape: ${[...inks].join(' | ')}`);
  }
});
