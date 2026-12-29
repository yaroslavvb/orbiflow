// The corners of a zipped mirror are points of its rim, as on the Surface's own figure (src/zipcrown.js).
// His note of Wed 23 Dec 2026, 12:38, on ∗22∗ (n-1223-123827): "if I do the zip it up, the cones are missing".
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsOf, stepCountOf, phasesOf } from '../src/zipview.js';
import { patchOf } from '../src/zipword.js';
import { addCrown, signsOf } from '../src/zipcrown.js';
import { spikeDims, coneRing, coneDir, roomFor, SCREEN_UP } from '../src/zipspike.js';
import { parseSignature, makeModel, featuresOf, piecesOf, cutsOf } from '../src/model.js';
import { FAMOUS } from '../src/famous-data.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { cornerSpots, conesOf } from '../src/rim.js';
import { Scene } from '../src/vendor/zipper/geo/scene.js';
import { SIZES } from '../src/vendor/zipper/geo/layouts.js';
import { LAYOUT0, buildScene, ballOf, holeRadius, rimKeys, slots } from '../src/vendor/zipper/zipper/view.js';

/** Beside the catalogue: mirrors with corners of every kind, two and three of them, beside a handle, a funnel and a crosscap, and with corners at infinity. */
const TYPED = ['*23*', '*23*45', '33*23', '2*2*2', '2*2*3', '2*3*', '2**3', '*2*3', '*2*3*4', '*3*', 'o*23', 'o*2*3', 'o*22', 'of*2', 'f*i', 'x*i', '*x2', '2*ii', '2*i3', '33*2i', '*i*i', '**i', 'i*i', '2*iii', '333*', 'oo2*', '2x*', '2*2345', '*2345*', '22*23*', '*23*23*23', 'oo*23'];
const modelOf = (sig) => { const s = parseSignature(sig); return s.orders ? makeModel(s) : null; };
const ZIPPED = [...new Set([...FAMOUS.entries.map((e) => e.ascii), ...TYPED])].map((sig) => { const m = modelOf(sig); return m && { sig, m, patch: patchOf(featuresOf(m)) }; }).filter((z) => z && stepCountOf(z.patch));
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} for ${b}`);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** What the Surface's own figure shows: the orders of its cone points and cusps, and of its mirrors' corners. */
function figureOf(m) {
  const view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, cones = [], corners = [];
  for (const p of pose(build(view), view).pieces) {
    for (const e of p.ends || []) { if (e.kind === 'spike') cones.push(e.cusp ? Infinity : 0); if (e.kind === 'crown') corners.push(...e.corners.filter((o) => o === Infinity)); }
    for (const c of conesOf(p) || []) cones.push(c.order === Infinity ? Infinity : 0);
    for (const q of cornerSpots(p, true)) corners.push(q.order);
  }
  return { cones: cones.sort(), corners: corners.sort() };
}

test('zipped to the end, every surface has the points that its own figure has: as many cone points and cusps, and the corners of its mirrors by their orders', () => {
  const bad = []; let corners = 0;
  for (const { sig, m, patch } of ZIPPED) {
    const zips = [...patch.zips.values()], figure = figureOf(m);
    const mine = { cones: zips.filter((z) => z.kind === 'cone' || z.kind === 'cusp').map((z) => (z.kind === 'cusp' ? Infinity : 0)).sort(), corners: zips.flatMap((z) => (z.tips || []).map((t) => t.order)).sort() };
    corners += mine.corners.length;
    if (figure.cones.join() !== mine.cones.join() || figure.corners.join() !== mine.corners.join()) bad.push(`${sig}: the figure has ${JSON.stringify(figure)}, the zip ${JSON.stringify(mine)}`);
  }
  assert.ok(ZIPPED.length > 120 && corners > 50, `${corners} corners on ${ZIPPED.length} surfaces`);
  assert.deepEqual(bad, []);
});

test('a corner stands where a stretch of its mirror ends; none stands on a mirror without corners, on a funnel or on an open end', () => {
  for (const { sig, patch } of ZIPPED) for (const z of patch.zips.values()) {
    if (z.kind !== 'seam') { assert.equal(z.tips, undefined, sig); continue; }
    assert.ok(z.tips.every((t) => Number.isInteger(t.at) && t.at < z.stretches && t.order >= 2 && /^#/.test(t.color)), `${sig}: ${JSON.stringify(z.tips)}`);
    if (z.rim !== 'crown') assert.equal(z.tips.length, 0, `${sig}: a ${z.rim} has no corner`);
    assert.equal(patch.tokens[patch.tokens.indexOf(z.id) + 1], z.first + '!', `${sig}: its first stretch follows the seam's edge`);
  }
});

// (∗237 has three corners, blue, orange and green on the Surface. With all of them blue here no test failed: found on Mon 28 Dec 2026, when such a mirror could first be zipped)
test('a corner wears the colour that it has on the Surface: its own where the mirror stands alone, and that of its crown where the Surface has one name for them all', () => {
  const names = (list) => list.map(({ order, color }) => order + ' ' + color).sort().join(', '); let own = 0;
  for (const { sig, m, patch } of ZIPPED) {
    const its = featuresOf(m).flatMap((x) => (x.kind === 'corner' || x.kind === 'ideal-corner' ? [x] : x.kind === 'crown' ? x.orders.map((order) => ({ order, color: x.color })) : []));
    assert.equal(names([...patch.zips.values()].flatMap((z) => z.tips || [])), names(its), sig);
    own += new Set(its.map((c) => c.color)).size > 1 ? 1 : 0;
  }
  assert.ok(own > 35, `${own} surfaces with corners of several colours`);
});

/** The crown of a mirror with corners, as zipview.js puts one on its hole; the crowns of a scene go to `list`: [{ id: the mirror's seam's, crown }]. */
const crownsTo = (patch, list) => (scene, rim, hole) => {
  const z = rim.some((e) => e.s) ? null : [...patch.zips.values()].find((q) => q.first === rim[0].id);
  if (!z?.tips.length) return null;
  const crown = addCrown(scene, { ...hole, stretches: rim.length, corners: z.tips.map((t) => ({ ...t, rgb: [0, 0, 0] })) });
  list.push({ id: z.id, rim, crown });
  return crown;
};
const angle = (a, b) => (180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / Math.hypot(...a) / Math.hypot(...b))));

test('no corner and no sign of one stands on anything else, in any picture that its mirror is in: not on a cone point, in another hole, on a handle or a crosscap, or on the corner of another mirror; and for those of the catalogue the ball is hardly smaller', () => {
  // (a corner of each mirror looked back at where its seam came from: on 3∗4 it lay on the cone point, and on ∗23∗45 the two mirrors' points ran through each other)
  const deg = (x) => (180 * x) / Math.PI, book = new Set(FAMOUS.entries.map((e) => e.ascii)), least = { book: [Infinity, ''], typed: [Infinity, ''] }, small = []; let seen = 0;
  for (const { sig, patch } of ZIPPED) {
    const zips = [...patch.zips.values()], ring = coneRing(patch);
    if (!zips.some((z) => z.tips?.length)) continue;
    stepsOf(patch).hist.forEach(({ state, looks: [look] }, k) => {
      if (look.kind !== 'ball') return;
      const crowns = [], { scene } = buildScene(state, [look], { colorOf: () => [0, 0, 0], crown: crownsTo(patch, crowns) }), { sites } = ballOf(slots(1).list[0], 20, look), at = (s) => sites[s].site.n, [comp] = state.comps, keys = rimKeys(comp);
      scene.finish();
      /** What stands on this ball: [what, the direction of its middle, half its width as an angle, the rim that it is]. */
      const things = [
        ...zips.filter((z) => z.kind === 'cone' || z.kind === 'cusp').map((z) => ['a cone point', coneDir(sites[0].site, ring.psi, z.index, z.of), spikeDims(z.kind === 'cusp' ? Infinity : z.order, 1, ring.k).th0]),
        ...comp.rims.map((rim, i) => ['a hole', at(look.rims.get(keys[i])), holeRadius(rim.length), rim]), ...look.caps.map((s) => ['a crosscap', at(s), SIZES.rc]),
        ...look.tubes.flatMap(({ a, b }) => [['a handle', at(a), SIZES.rt + SIZES.f], ['a handle', at(b), SIZES.rt + SIZES.f], ['a handle\'s arch', at(a).map((x, i) => x + at(b)[i]), SIZES.rt]]),
        ...crowns.flatMap(({ rim, crown }) => crown.points.map((p) => ['a corner', p.tip(), 0.1, rim])),
      ];
      for (const { rim, crown } of crowns) for (const p of crown.points) for (const q of [p.tip(), p.sign()]) for (const [what, dir, wide, own] of things) {
        if (own === rim) continue;
        const d = angle(q, dir) - deg(wide), of = book.has(sig) ? 'book' : 'typed';
        if (d < least[of][0]) least[of] = [d, `on ${sig} after ${k} zips a corner of order ${p.order} is ${d.toFixed(1)} degrees from ${what}`];
      }
      const need = roomFor(crowns.flatMap(({ crown }) => crown.points.map((p) => { const q = p.sign(), far = Math.hypot(...q); return { dir: q.map((x) => x / far), far: far + 0.05 }; }))) / roomFor([]);
      if (need > (book.has(sig) ? 1.06 : 1.3)) small.push(`${sig}: ${need.toFixed(2)} times the room of the bare ball`);
      seen += crowns.length;
    });
  }
  assert.ok(seen > 60, `${seen} crowns`);
  assert.ok(least.book[0] > 35, 'catalogue: ' + least.book[1]);
  assert.ok(least.typed[0] > 2, 'typed: ' + least.typed[1]);
  assert.deepEqual(small, []);
});

test('where the corners have the choice they lie as on the Surface\'s own figure, the first one to the right: 3∗2 as a drop, 2∗32 as a lemon; and beside two cone points, which are left and right, a corner looks up', () => {
  const tipsOf = (sig) => { const patch = patchOf(featuresOf(modelOf(sig))), { hist } = stepsOf(patch), { state, looks } = hist.at(-1), list = [], { scene } = buildScene(state, looks, { colorOf: () => [0, 0, 0], crown: crownsTo(patch, list) }); scene.finish(); return list[0].crown.points.map((p) => { const v = p.tip().map((x, i) => x - p.foot()[i]); return [v[0], v[1] * SCREEN_UP[1] + v[2] * SCREEN_UP[2]]; }); };
  for (const sig of ['3*2', '2*2', '2*3', '4*2', '3*3', '3*4', '4*3', '2*32', '2*22', '2*ii']) { const [[x, y], other] = tipsOf(sig); assert.ok(x > 0.1 && Math.abs(y) < 0.1 * x, `${sig}: ${x.toFixed(2)}, ${y.toFixed(2)}`); if (other) assert.ok(other[0] < -0.1, `${sig}: the second to the left`); }
  const [[x, y]] = tipsOf('22*i'); assert.ok(y > 0.4 && Math.abs(x) < 0.02, `22∗∞: ${x.toFixed(2)}, ${y.toFixed(2)}`);
});

/** A crown on a hole of radius r about site 0 of the unit ball, as it stands when it has risen so far. */
function crownOf(orders, { r = 0.27, grow = 1, turn = 0.2 } = {}) {
  const scene = new Scene(), { site } = LAYOUT0.sites[0];
  const crown = addCrown(scene, { put: site.toWorld, r: () => r, turn: () => turn, stretches: Math.max(1, orders.length), corners: orders.map((order, at) => ({ at, order, color: '#0072B2', rgb: [0, 0.45, 0.7] })), grow: () => grow });
  scene.finish();
  /** A point in the hole's own chart: how far out, in what direction, how high. */
  const seen = (p) => { const l = Math.hypot(...p), d = p.map((x) => x / l), c = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return { far: Math.acos(Math.min(1, c(site.n))), at: Math.atan2(c(site.e2), c(site.e1)), up: l - 1 }; };
  return { scene, crown, seen, edge: Array.from({ length: crown.n }, (_, j) => seen(scene.point(crown.ring(j)))) };
}

test('a corner is as long as the spike of a cone point of its order is high, its sides run straight out to it and meet at no more than its own angle, pi / order, while there is room for that, and its sign stands beyond it', () => {
  for (const order of [2, 3, 4, 7, 12, Infinity]) {
    const { crown, seen, edge } = crownOf([order]), [p] = crown.points, tip = seen(p.tip()), foot = seen(p.foot()), sign = seen(p.sign());
    near(Math.hypot(tip.far - 0.27 - 0.025, tip.up), spikeDims(order, 1).h, 1e-6, `order ${order}: its length, from the lip round the hole`);
    near(foot.far, 0.27, 1e-6, `order ${order}: its foot is on the hole`);
    assert.ok(Math.max(...edge.map((e) => e.far)) <= tip.far + 1e-5 && Math.max(...edge.map((e) => e.up)) <= tip.up + 1e-5, `order ${order}: nothing of the edge is beyond the point`);
    assert.ok(sign.far > tip.far + 0.02 && sign.up > tip.up + 0.02, `order ${order}: its sign is further out and higher`);
    near(sign.at, tip.at, 1e-6, `order ${order}: in the same direction`);
    if (order === Infinity) continue;
    // (the angle at the point, seen from over the hole: between the edge a little to either side of it)
    const k = edge.findIndex((e) => Math.abs(e.far - tip.far) < 1e-5), xy = (e) => [e.far * Math.cos(e.at), e.far * Math.sin(e.at)], [a, b, c] = [edge.at(k - 4), edge[k], edge[(k + 4) % edge.length]].map(xy);
    const angle = Math.acos(((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (Math.hypot(a[0] - b[0], a[1] - b[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])));
    // (from order 4 on a corner has no room to go out as far as that angle asks: those are alike, as the spikes are)
    assert.ok(angle < (order > 3 ? Math.PI / 3 : Math.PI / order) + 0.03 && angle > 0.4, `order ${order}: it comes to an angle of ${(angle * 180 / Math.PI).toFixed(0)} degrees`);
  }
  // (a sharper corner is a higher one, and further out)
  const tips = [2, 3, 4].map((o) => { const { crown, seen } = crownOf([o]); return seen(crown.points[0].tip()); });
  assert.ok(tips[0].up < tips[1].up && tips[1].up < tips[2].up && tips[0].far < tips[1].far && tips[1].far <= tips[2].far);
});

test('the signs of the corners are where the room is kept for them: as the crown itself has them', () => {
  const { site } = LAYOUT0.sites[3];
  for (const orders of [[2], [3, 7], [2, 3, 4], [Infinity, 2]]) {
    const scene = new Scene(), mirror = { stretches: orders.length, corners: orders.map((order, at) => ({ at, order })) }, r = 0.3, turn = 0.15;
    const crown = addCrown(scene, { put: site.toWorld, r: () => r, turn: () => turn, ...mirror });
    scene.finish();
    signsOf(mirror, { site, r, turn }).forEach(({ dir, far }, i) => near(dist(dir.map((x) => x * (far - 0.05)), crown.points[i].sign()), 0, 1e-5, `${orders.join()}: the sign of order ${orders[i]}`));
  }
});

test('between its corners the edge is a low lip round the hole; a crown that has not risen is the hole\'s plain edge; every order and number of corners gives a crown', () => {
  const flat = crownOf([2, 3], { grow: 0 });
  for (const e of flat.edge) { near(e.far, 0.27, 1e-6, 'on the hole'); near(e.up, 0, 1e-6, 'on the ball'); }
  assert.equal(flat.scene.markers().length, 0, 'no bead yet');
  for (const orders of [[2], [3, 2], [2, 2], [2, 3, 5], [2, 2, 2, 2, 2], [Infinity], [Infinity, Infinity], [2, Infinity, 3], [2, 3, 4, 5, 6, 7]]) {
    const { scene, crown, edge } = crownOf(orders, { r: 0.24 + 0.03 * Math.min(orders.length, 6) });
    assert.ok(scene.positions.every(Number.isFinite), orders.join());
    assert.ok(edge.every((e) => e.up > 0.04 && e.up < 0.7), `${orders.join()}: the whole edge stands over the ball`);
    assert.ok(Math.min(...edge.map((e) => e.up)) < 0.4, `${orders.join()}: and comes down between two corners`);
    const beads = scene.markers();
    assert.equal(beads.length, orders.length, `${orders.join()}: a bead at each corner`);
    beads.forEach((b, i) => near(dist(b.p, scene.point(crown.ring(((i + 1) * crown.n) / orders.length))), 0, 1e-6, `${orders.join()}: bead ${i} is on the edge where stretch ${i} ends`));
  }
});

test('the corners rise in the step that zips the mirror\'s seam, while its hole goes to its place, and stand from then on; the mirror\'s line runs along the crown\'s edge', () => {
  let risen = 0;
  for (const sig of ['*22*', '3*2', 'o*23', '2*2*3', '333*i']) {
    const patch = patchOf(featuresOf(modelOf(sig))), { steps, hist } = stepsOf(patch), colorOf = () => [0.2, 0.4, 0.6];
    const crowns = [], crown = crownsTo(patch, crowns), zipped = new Set();
    steps.forEach((s, e) => {
      crowns.length = 0;
      const row = phasesOf(s, colorOf, patch.zips.get(s.id), crown).filter((ph) => ph.scene), own = patch.zips.get(s.id).tips?.length ? s.id : null, over = row[row.length - 1];
      const has = [...zipped].filter((id) => patch.zips.get(id).tips?.length).length;
      assert.equal(crowns.length, row.filter((ph, i) => i > 0 || s.looks0[0].kind === 'ball').length * has + (own ? 1 : 0), `${sig}, zip ${s.id}: a crown for each mirror zipped before, in every picture of the ball, and its own on the way over`);
      if (own) {
        const { crown: c } = crowns.find((q) => q.id === own), height = (u) => { over.step(u); if (over.scene.positions) over.scene.update(); else over.scene.finish(); return dist(c.points[0].tip(), c.points[0].foot()); };
        const up = [0, 0.25, 0.5, 0.75, 1].map(height);
        assert.ok(up[0] === 0 && up[1] < 1e-6 && up[2] > 0.02 && up[2] < up[3] && up[3] < up[4], `${sig}: it rises (${up.map((x) => x.toFixed(2)).join(', ')})`);
        const line = over.scene.lines().find((l) => l.edge === patch.zips.get(own).first).points, ends = [0, line.length - 3].map((k) => dist([line[k], line[k + 1], line[k + 2]], c.points[c.points.length === 1 ? 0 : k ? 0 : c.points.length - 1].tip()));
        assert.ok(Math.max(...ends) < 1e-5, `${sig}: the mirror's first stretch goes from corner to corner (${ends.join(', ')})`);
        risen++;
      }
      zipped.add(s.id);
      crowns.length = 0;
      buildScene(hist[e + 1].state, hist[e + 1].looks, { colorOf, crown });
      assert.equal(crowns.length, has + (own ? 1 : 0), `${sig}, after zip ${s.id}`);
    });
  }
  assert.ok(risen >= 6, `${risen} crowns`);
});
