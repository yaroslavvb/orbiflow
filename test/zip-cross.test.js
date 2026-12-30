// In the zip proof every crosscap is joined as Unfold joins ×'s: the rim loops over itself, lies twice round an oval with both of its edges running the same way,
// and the oval shuts into the seam (src/vendor/zipper/geo/crosscap.js; zipper/moves.js, crosscap).
// His note of Tue 29 Dec 2026, 11:35, on the third step of f× (n-1229-113513): "I think the cross handle is not being merged correctly. It needs to switch
// orientation. So I think, in the unfolding of X, I have, Yeah, I think I've had some correct visualizations, but the zip proof, something's missing".
// (× itself plays the unfolding's own film: zip-unfold.test.js. Here it is made by the zipper's own motion, as it is with the flag zip.unfold off.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepsOf, phasesOf } from '../src/zipview.js';
import { patchOf, sayZip } from '../src/zipword.js';
import { coneRing, coneDir, spikeDims } from '../src/zipspike.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { FAMOUS } from '../src/famous-data.js';
import { ballOf, buildScene, slots, zippedLine } from '../src/vendor/zipper/zipper/view.js';
import { rimsOf, rimWithLoops } from '../src/vendor/zipper/zipper/lie.js';
import { cameraMatrices, makeCamera, viewFromAzEl } from '../src/vendor/zipper/render3d-camera.js';
import { hiddenBehind } from '../src/vendor/zipper/render3d-mesh.js';
import { createSelfCross } from '../src/self-cross.js';
import { PAGE_MIRROR, CROSS_LINE } from '../src/unfold-look.js';
import { crossFilm } from '../src/zip-unfold.js';

/** Beside the catalogue: typed ones, from two features to ten and more, with everything that a ball can carry beside a crosscap. */
const TYPED = ['333x', 'fx', 'fxx', 'xff', 'ix', 'ixx', '2*x', '2*22x', '5x', '222x', '2222x', '23ix', 'iix', '2xx', '22xxx', '*xx', '**xx', '***xx', '*23x', '*23*45xx', 'xxxx', 'xxxxx', 'ox', 'oxx', 'o2x', 'o*x', '22ff**xx', '2222222222x', '*****xx', 'xxxxxxxxxxxx'];
const patchFor = (sig) => { const s = parseSignature(sig); return s.orders ? patchOf(featuresOf(makeModel(s))) : null; };
const colorOf = (id) => (/^x/.test(id) ? [0.1, 0.4, 0.7] : [0.9, 0.5, 0.1]), SLOT = slots(1).list[0];
/** Every zip that makes a crosscap: { sig, patch, steps, e, s: the step, name }. */
const CROSSED = [...new Set([...FAMOUS.entries.map((e) => e.ascii).filter((sig) => sig.includes('x')), ...TYPED])].flatMap((sig) => {
  const patch = patchFor(sig), steps = patch ? stepsOf(patch) : { steps: [] };
  return steps.steps.map((s, e) => ({ sig, patch, steps, e, s, name: `${sig}, zip ${s.id}` })).filter((z) => z.s.info.kind === 'crosscap');
});

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]), unit = (a) => a.map((x) => x / len(a));
const at = (p, i) => [p[3 * i], p[3 * i + 1], p[3 * i + 2]], apartOf = (P, Q) => { let most = 0; for (let i = 0; i < P.length; i += 3) most = Math.max(most, Math.hypot(P[i] - Q[i], P[i + 1] - Q[i + 1], P[i + 2] - Q[i + 2])); return most; };
/** The area that a closed line goes round. */
const roundOf = (p) => { const n = p.length / 3, v = [0, 0, 0], c = [0, 0, 0]; for (let i = 0; i < n; i++) at(p, i).forEach((x, k) => { c[k] += x / n; }); for (let i = 0; i < n; i++) { const a = sub(at(p, i), c), b = sub(at(p, (i + 1) % n), c); v[0] += (a[1] * b[2] - a[2] * b[1]) / 2; v[1] += (a[2] * b[0] - a[0] * b[2]) / 2; v[2] += (a[0] * b[1] - a[1] * b[0]) / 2; } return len(v); };
const EYE = [0, -Math.cos((55 * Math.PI) / 180), Math.sin((55 * Math.PI) / 180)], deg = (a, b) => (180 / Math.PI) * Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/** The phase in which the crosscap of a step is made: the last one with a scene before that which goes over to the next picture. */
function making({ s, patch }) { const row = phasesOf(s, colorOf, patch.zips.get(s.id)).filter((ph) => ph.scene), ph = row[row.findIndex((p) => p.over) - 1]; ph.step(0); ph.scene.finish(); return { ph, over: row.at(-1) }; }
/** What it shows at its moment u: the pair's two edges, point for point, how far they are from one another, the area that one of them goes round, and the ways that their arrowheads point; and how many red lines there are. */
function pairAt({ ph }, { s }, u) {
  ph.step(u); ph.scene.update();
  const lines = ph.scene.lines(), [A, B] = lines.filter((l) => l.edge === s.id).map((l) => l.points);
  // (an edge's arrowhead, if it has one now, is the line after its own: barb, tip, barb)
  const heads = lines.flatMap((l, i) => (l.edge === s.id && lines[i + 1] && !lines[i + 1].edge && lines[i + 1].points.length === 9 ? [lines[i + 1].points] : []));
  return { u, apart: apartOf(A, B), round: roundOf(A), ways: heads.map((p) => unit(sub(at(p, 1), at(p, 0).map((x, k) => (x + at(p, 2)[k]) / 2)))), red: lines.filter((l) => l.cross).length };
}
/** Every crosscap as it is made, at 25 moments. */
const MADE = CROSSED.map((z) => { const M = making(z); return { ...z, seen: Array.from({ length: 25 }, (_, i) => pairAt(M, z, i / 24)) }; });

test('the class: every surface with a crosscap, and every one of its crosscaps', () => {
  const sigs = new Set(CROSSED.map((z) => z.sig));
  assert.ok(sigs.size > 35 && CROSSED.length > 65, `${CROSSED.length} crosscaps on ${sigs.size} surfaces`);
  for (const sig of ['x', '2x', '3x', '22x', 'xx', '23x', '333x', 'xxx', '*x', '**xx', 'fx']) assert.ok(sigs.has(sig), sig);
});

test('the two edges of the pair come to lie on one another, point on matching point, while the rim still goes round an oval: they run the same way round, and each of them all round it', () => {
  // (until Tue 29 Dec 2026 they met in the seam alone: at every moment before that they were as far from one another as the hole was wide, and ran against one another)
  const bad = [];
  for (const { name, seen } of MADE) {
    const together = seen.filter((q) => q.apart < 0.004), widest = Math.max(0, ...together.map((q) => q.round)), first = seen.indexOf(together[0]);
    if (!(widest > 0.1 && first < 20 && seen.slice(first).every((q) => q.apart < 0.004))) bad.push(`${name}: where they lie together they go round ${widest.toFixed(3)}`);
  }
  assert.equal(bad.length, 0, `${bad.length} of ${MADE.length} crosscaps: ${bad.slice(0, 6).join('; ')}`);
});

test('and one sees it by the arrows: at first they point against one another across the hole, and before they go they lie side by side and point the same way', () => {
  const bad = [];
  for (const { name, seen } of MADE) { const [first, last] = [seen[0], seen.filter((q) => q.ways.length === 2).at(-1)].map((q) => dot(...q.ways)); if (!(first < -0.9 && last > 0.99)) bad.push(`${name}: ${first.toFixed(2)}, and at last ${last.toFixed(2)}`); }
  assert.equal(bad.length, 0, `${bad.length} of ${MADE.length} crosscaps: ${bad.slice(0, 6).join('; ')}`);
});

test('the arrowhead on the half that swings through does not leap round: it is smaller and smaller until its place on the rim runs the other way, and then it grows again, on × too', () => {
  // (it turned right round from one picture to the next, and its ends went .15 of the ball's radius. Where something is left over the pair's ends lie at the foot of the oval, and both heads turn little by little)
  const headsOf = (scene, id) => { const lines = scene.lines(); return lines.flatMap((l, i) => (l.edge === id ? [lines[i + 1] && !lines[i + 1].edge && lines[i + 1].points.length === 9 && lines[i + 1].alpha > 0.02 ? lines[i + 1] : null] : [])); };
  /** The longest way that an end of an arrowhead goes in a sixtieth of a second, and how small the smallest is. */
  const inMotion = (seconds, at) => {
    const N = Math.round(60 * seconds), seen = ({ points: p, alpha }) => alpha * Math.hypot(p[3] - p[0], p[4] - p[1], p[5] - p[2]); let was = null, most = 0, least = Infinity;
    for (let i = 0; i <= N; i++) { const now = at(i / N); now.forEach((p, k) => { const q = was?.[k]; if (p) least = Math.min(least, seen(p) / p.alpha); if (was && (p || q)) most = Math.max(most, p && q ? p.alpha * apartOf(p.points, q.points) : seen(p || q)); }); was = now; }
    return { most, least };
  };
  const rows = CROSSED.filter((z) => ['fx', '2x', 'xx', '333x', '*23*45xx'].includes(z.sig)).map((z) => { const { ph } = making(z); return { name: z.name, turns: !z.s.next, ...inMotion(ph.seconds, (u) => { ph.step(u); ph.scene.update(); return headsOf(ph.scene, z.s.id); }) }; });
  const { radius } = slots(1).frame, fold = crossFilm({ id: 'x', sense: 1, color: () => [0.2, 0.4, 0.6], flat: 0.8 * radius, ball: radius }).row[1]; fold.scene.finish();
  rows.push({ name: '×, by the unfolding\'s film', turns: true, ...inMotion(fold.seconds, (u) => { fold.set(u); fold.scene.update(); return headsOf(fold.scene, 'x'); }) });
  assert.ok(rows.length === 8 && rows.every((r) => r.most < 0.025 && (!r.turns || r.least < 0.001)), rows.map((r) => `${r.name}: ${r.most.toFixed(3)} in a picture at the most, ${r.least.toFixed(3)} long at the least`).join('; '));
});

test('the pair\'s two corners come together as one point and stay so; what is left over hangs on that point', () => {
  for (const z of CROSSED) {
    const M = making(z), [g] = rimsOf(z.s);
    for (const u of [0.8, 0.85]) {
      M.ph.step(u); M.ph.scene.update();
      const dots = M.ph.scene.markers(), cuts = M.ph.scene.cuts();
      assert.equal(dots.length, 2, z.name);
      assert.ok(len(sub(dots[0].p, dots[1].p)) < 0.004, `${z.name} at ${u}: ${len(sub(dots[0].p, dots[1].p)).toFixed(3)} apart`);
      assert.equal(cuts.length, g.loops.length, z.name);
      for (const c of cuts) assert.ok(Math.abs(len(sub(c.p, dots[0].p)) - c.size) < 0.004, `${z.name} at ${u}: the hole that is left touches it`);
    }
  }
});

test('where the sheet passes through itself it is red, from the moment that it does until the seam pales into the gray of a finished one; and the line is where a search of the sheet finds it', () => {
  const near = (P, Q) => { let most = 0; for (let i = 0; i < P.length; i += 3) { let d = Infinity; for (let j = 0; j < Q.length; j += 3) d = Math.min(d, Math.hypot(P[i] - Q[j], P[i + 1] - Q[j + 1], P[i + 2] - Q[j + 2])); most = Math.max(most, d); } return most; }, long = (p) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l; };
  let searched = 0;
  for (const z of MADE) {
    const { ph, over } = making(z), red = (u) => { ph.step(u); ph.scene.update(); return ph.scene.lines().filter((l) => l.cross); }, shows = z.seen.map((q) => q.red), first = shows.indexOf(1);
    // (the last moment too: it stands for a fifth of a second before the seam takes over, and the line was gone for so long)
    assert.ok(first > 4 && first < 12 && shows.slice(first).every((n) => n === 1) && shows.slice(0, first).every((n) => n === 0), `${z.name}: ${shows.join('')}`);
    const [line] = red(0.78);
    assert.ok(line.color === PAGE_MIRROR && line.width === CROSS_LINE.width && line.xray === CROSS_LINE.xray && line.alpha === 1, `${z.name}: as Unfold draws it`);
    assert.ok(long(line.points) > 0.45 && long(line.points) < 0.6, `${z.name}: from the top of the oval it goes down behind its foot (${long(line.points).toFixed(3)})`);
    // the seam takes over from it: as red as it, and then gray
    over.step(0); over.scene.finish();
    const seam = () => over.scene.lines().at(z.s.after.comps[0].o * 1 + z.s.after.comps[0].x - 1), was = seam();
    assert.deepEqual([was.color, was.alpha, was.width], [[...PAGE_MIRROR], 1, CROSS_LINE.width], `${z.name}: the seam begins as the red line`);
    over.step(1); over.scene.update();
    const gray = zippedLine('crosscap');
    assert.ok(seam().color.every((x, i) => Math.abs(x - gray.color[i]) < 1e-9) && Math.abs(seam().alpha - gray.alpha) < 1e-9 && Math.abs(seam().width - gray.width) < 1e-9, `${z.name}: and ends as a finished one's`);
    if (!['fx', 'xx', '333x', '*23*45xx'].includes(z.sig)) continue;
    const X = createSelfCross(ph.scene.indices, ph.scene.count);
    for (const u of [0.1, 0.3, 0.45, 0.5, 0.6, 0.7, 0.78, 0.86, 0.94]) {
      const mine = red(u), found = X.at(ph.scene.positions).filter((l) => long(l) > 0.1);
      if (!mine.length || long(mine[0].points) < 0.12) { assert.equal(found.length, 0, `${z.name} at ${u}: nothing that is not told`); continue; }
      searched++;
      // (a search strays a little at the line's lower end, and misses parts of it, where the two halves meet at an angle too small to tell)
      const off = Math.max(...found.map((l) => near(l, mine[0].points))), all = found.reduce((sum, l) => sum + long(l), 0);
      assert.ok(found.length && off < 0.06 && all > 0.45 * long(mine[0].points) && all < 1.1 * long(mine[0].points), `${z.name} at ${u}: ${found.length} found, ${off.toFixed(3)} off, ${all.toFixed(3)} long and ${long(mine[0].points).toFixed(3)}`);
    }
  }
  assert.ok(searched >= 30, `${searched} moments searched`);
});

test('a crosscap that has just been made is seen from the side, and into its cleft: never end on, and the last one as far aside as ×\'s own figure', () => {
  // (2×, 22×, 23× and 333× ended 8 degrees from the eye's line, end on; f× and ∗× 38)
  const bad = [];
  for (const z of CROSSED) {
    const [look] = z.s.looksAfter, L = ballOf(SLOT, 20, look), { site } = L.sites[look.caps.at(-1)], aside = deg(site.n, EYE), axis = look.axes.get(look.caps.at(-1));
    // (the cleft looks along the ball, both ways, a quarter of a turn from where the seam is highest)
    const cleft = [0, 1, 2].map((k) => Math.sin(axis) * site.e1[k] - Math.cos(axis) * site.e2[k]), eye = unit(sub(EYE, site.n.map((x) => x * dot(EYE, site.n)))), into = Math.abs(dot(cleft, eye));
    if (z.s.next ? !(aside > 42 && aside < 85 && into > 0.6) : !(Math.abs(aside - 60) < 1 && into > 0.999)) bad.push(`${z.name}: ${aside.toFixed(0)} degrees aside, its cleft to the eye by ${into.toFixed(2)}`);
  }
  assert.equal(bad.length, 0, `${bad.length} of ${CROSSED.length} crosscaps: ${bad.slice(0, 8).join('; ')}`);
});

/** As the view opens: the camera, and how far down on the screen a point is from the ball's middle, in the ball's radii there. */
const M = cameraMatrices(viewFromAzEl().q, 1, [0, 0, 0], 1.42, 1, makeCamera()), downTo = (p) => -(M.pv[1] * p[0] + M.pv[5] * p[1] + M.pv[9] * p[2] + M.pv[13]) / (M.pv[3] * p[0] + M.pv[7] * p[1] + M.pv[11] * p[2] + M.pv[15]), RADIUS = downTo([0, -Math.sin((55 * Math.PI) / 180), -Math.cos((55 * Math.PI) / 180)]);
/** The tips of the cone points and cusps that a picture of a patch has after its first k steps. */
function tipsOf(patch, { hist, steps }, k) {
  const ring = coneRing(patch), { site } = ballOf(SLOT, 20, hist[k].looks[0]).sites[0], made = new Set(steps.slice(0, k).map((s) => s.id));
  return [...patch.zips.values()].filter((z) => made.has(z.id) && (z.kind === 'cone' || z.kind === 'cusp')).map((z) => { const far = 1 + spikeDims(z.kind === 'cusp' ? Infinity : z.order, 1, ring.k).h; return coneDir(site, ring, z.index, z.of).map((x) => far * x); });
}
/** Are they hidden in that picture? */
const hiddenIn = (patch, all, k, points) => { const { scene } = buildScene(all.hist[k].state, all.hist[k].looks, { colorOf }), { positions, indices } = scene.finish(); return hiddenBehind(positions, scene.count, indices, indices.length / 3, M.pv, points); };

test('and it is clear of the keys under the view on a phone, all the way: what is zipped is never cut off', () => {
  // (on the Pixel the keys begin 1.27 of the ball's radii under its middle, on the iPad 1.33, on the laptop 1.46. The first crosscap of ×× reached down to 1.35 and more, and the oval with its red line was half under them)
  const bad = [];
  for (const z of CROSSED) {
    // (of twelve crosscaps one is always down there: the one that is being made counts)
    const { ph } = making(z), [look] = z.s.looksAfter, { site } = ballOf(SLOT, 20, look).sites[look.caps.at(-1)];
    for (const u of [0.78, 1]) {
      ph.step(u); ph.scene.update();
      const P = ph.scene.positions; let low = 0;
      for (let i = 0; i < P.length; i += 3) { const p = [P[i], P[i + 1], P[i + 2]]; if (dot(p, site.n) > 0.9 * len(p)) low = Math.max(low, downTo(p) / RADIUS); }
      if (low > 1.27) bad.push(`${z.name} at ${u}: ${low.toFixed(2)}`);
    }
  }
  assert.equal(bad.length, 0, `${bad.length} of ${2 * CROSSED.length}: ${bad.slice(0, 12).join('; ')}`);
});

test('nor does it hide what stands on the ball already: a cone point beside a mirror, a funnel or another crosscap is seen after every step, and of three crosscaps the other two are on the side of the ball that one sees', () => {
  // (behind the crosscap that had just been made stood one of the two points of 22∗× and of 22f×, and the one point of 2××××; and of ×××, the second crosscap was 96 degrees from the eye's line)
  const bad = [];
  for (const sig of ['22*x', '22fx', '333*x', '2*x', '2*xx', '2xx', '22xx', '222xx', '333xx', '2xxx', '22xxx', '2xxxx', 'ixxxx', '22*xx', '22*23x', '2**x', '2**xx', '22ff**xx']) {
    const patch = patchFor(sig), all = stepsOf(patch);
    all.steps.forEach((s, e) => { if (s.info.kind !== 'crosscap') return; const n = hiddenIn(patch, all, e + 1, tipsOf(patch, all, e + 1)).filter(Boolean).length; if (n) bad.push(`${sig}, zip ${s.id}: ${n} hidden`); });
  }
  for (const sig of ['xx', 'xxx', '*xx', '**xx', 'fxx']) { const [look] = stepsOf(patchFor(sig)).hist.at(-1).looks, { sites } = ballOf(SLOT, 20, look), far = look.caps.map((q) => deg(sites[q].site.n, EYE)); if (!far.every((x) => x < 70)) bad.push(`${sig}: its crosscaps ${far.map((x) => x.toFixed(0)).join(', ')} degrees from the eye's line`); }
  assert.equal(bad.length, 0, `${bad.length}: ${bad.slice(0, 12).join('; ')}`);
});

test('beside one crosscap no cone point stands behind it in the end, however many there are', () => {
  for (const sig of ['2x', '3x', '5x', '22x', '23x', 'ix', '222x', '333x', '23ix', '2222x', '22222x', '2222222222x', '22222222222222x']) {
    const patch = patchFor(sig), all = stepsOf(patch), tips = tipsOf(patch, all, all.steps.length);
    if (!tips.length) continue;
    assert.equal(coneRing(patch).under, true, sig);
    assert.deepEqual(hiddenIn(patch, all, all.steps.length, tips), tips.map(() => false), sig);
  }
  // (with a handle, a mirror or another crosscap beside it the points are where they were)
  for (const sig of ['2*x', '2xx', 'o2x', 'o33', '237', '2*32']) assert.equal(coneRing(patchFor(sig)).under, false, sig);
});

test('the sheet of a crosscap: sewn to the ball without a gap and one way round, its triangles\' sides kept short all the way; its rim is drawn without corners; the red line lies on both of its halves; and beside the oval none of its inside is seen', async () => {
  const { addCrosscap, capAt, putOnCap, crossingOf, rimOf } = await import('../src/vendor/zipper/geo/crosscap.js'), { addFoot } = await import('../src/vendor/zipper/geo/features.js'), { Scene } = await import('../src/vendor/zipper/geo/scene.js');
  const L = ballOf(SLOT, 40, { kind: 'ball', rims: new Map(), tubes: [], caps: [], aim: [0] }), scene = new Scene(), cap = capAt(L.sites[0].site, { axis: 0.7, rh: 0.27 });
  let moment = { folded: 0, drawn: 0 };
  const rim = addCrosscap(scene, { n: 40, rim: addFoot(scene, L, 0, cap).rim, now: () => ({ cap, moment }) }), { indices } = scene.finish(), sides = new Map();
  for (let t = 0; t < indices.length; t += 3) for (let k = 0; k < 3; k++) { const a = indices[t + k], b = indices[t + ((k + 1) % 3)]; const key = a + '>' + b; assert.ok(!sides.has(key), 'no side is gone along twice the same way'); sides.set(key, [a, b]); }
  const open = [...sides.values()].filter(([a, b]) => !sides.has(b + '>' + a)), onRim = new Set(Array.from({ length: rim.n }, (_, j) => rim.ring(j)));
  assert.equal(open.filter(([a, b]) => onRim.has(a) && onRim.has(b)).length, rim.n, 'its rim is open');
  assert.equal(open.length, rim.n + 40, 'and nothing else but the outline of the ball\'s piece round its foot');
  let most = 0;
  for (let i = 0; i <= 60; i++) { moment = { folded: Math.min(1, i / 40), drawn: Math.max(0, (i - 40) / 20) }; scene.update(); for (const [a, b] of sides.values()) most = Math.max(most, len(sub(scene.point(a), scene.point(b)))); }
  assert.ok(most < 0.14, `the longest side ${most.toFixed(3)}`);
  // The line that the pair is drawn on runs through the rim's points and has more between them, so that the oval is round to the eye
  for (let i = 0; i <= 10; i++) {
    moment = { folded: Math.min(1, i / 7), drawn: Math.max(0, (i - 7) / 4) }; scene.update();
    const line = rimOf(cap, moment), by = line.n / rim.n, piece = (j) => unit(sub(line.point((j + 1) % line.n), line.point(j)));
    for (let j = 0; j < rim.n; j++) assert.ok(len(sub(line.point(j * by), scene.point(rim.ring(j)))) < 1e-6, `at ${i}, ${j}`);
    const bend = Math.max(...Array.from({ length: line.n }, (_, j) => deg(piece(j), piece((j + 1) % line.n))));
    // (as the loop is born the rim has a true corner for a moment, and the seam has one at either end)
    if (moment.folded > 0.7 && moment.drawn < 0.6) assert.ok(bend < 7, `at ${i}: a corner of ${bend.toFixed(1)} degrees`);
  }
  // The red line lies where two points of the sheet are, one of each half, all the way until the oval has shut
  for (let i = 1; i <= 30; i++) {
    moment = { folded: Math.min(1, i / 20), drawn: Math.max(0, (i - 20) / 11) };
    const line = crossingOf(cap, moment);
    if (!line) { assert.ok(i < 10, `at ${i}`); continue; }
    for (let k = 0; k < line.length / 3; k++) {
      const p = sub(at(line, k), cap.site.c), x = dot(p, cap.X);
      assert.ok(Math.abs(dot(p, cap.Y)) < 1e-6 && x <= 1e-6, `at ${i}: it lies in the plane between the two halves, behind the oval`);
      // (found again on the sheet: the point of the half on the left that is nearest to it, and its mirror image)
      if (k % 8 || i % 5) continue;
      let near = Infinity; for (let t = 0; t < 1; t += 0.01) for (let a = Math.PI / 2; a <= Math.PI; a += 0.02) { const o = [0, 0, 0], m = [0, 0, 0]; putOnCap(cap, t, a, moment, o, 0); putOnCap(cap, t, -a, moment, m, 0); near = Math.min(near, Math.max(len(sub(o, at(line, k))), len(sub(m, at(line, k))))); }
      assert.ok(near < 0.012, `at ${i}, ${k}: ${near.toFixed(3)} from both`);
    }
  }
  // The ridge from the top of the oval down either side (a = a quarter of a turn) stands outside the oval: or one sees the far half's inside past it
  const { n } = cap.site, seen = (t, a) => { const o = [0, 0, 0]; putOnCap(cap, t, a, moment, o, 0); return [dot(o, cap.Y), dot(o, n)]; };
  for (let i = 0; i <= 10; i++) {
    moment = { folded: 1, drawn: i / 10 };
    const ridge = Array.from({ length: 200 }, (_, k) => seen(k / 200, Math.PI / 2));
    for (let k = 1; k < 40; k++) { const [y, z] = seen(0, Math.PI / 2 - (k * Math.PI) / 160), q = ridge.find((r) => r[0] >= y); assert.ok(q && q[1] > z - 1e-3, `drawn ${i / 10}: at ${y.toFixed(3)} the oval stands ${z.toFixed(3)} high, the ridge ${q?.[1].toFixed(3)}`); }
  }
});

test('its last moment is the picture that it lands on, sheet and all, and every moment is drawn the same whatever was drawn before it', () => {
  const key = (p) => p.map((x) => Math.round(x * 500)).join();
  for (const z of CROSSED.filter((q) => ['fx', '2x', '333x', 'xx', '**xx', 'o2x'].includes(q.sig))) {
    const { ph, over } = making(z), sheet = (scene) => { const has = new Set(), P = scene.positions; for (let i = 0; i < P.length; i += 3) for (const dx of [0, 1, -1]) for (const dy of [0, 1, -1]) for (const dz of [0, 1, -1]) has.add([Math.round(P[i] * 500) + dx, Math.round(P[i + 1] * 500) + dy, Math.round(P[i + 2] * 500) + dz].join()); return has; };
    ph.step(0.4); ph.scene.update(); const once = Float32Array.from(ph.scene.positions);
    ph.step(1); ph.scene.update(); const end = Float32Array.from(ph.scene.positions);
    ph.step(0.4); ph.scene.update(); assert.deepEqual(ph.scene.positions, once, `${z.name}: 0.4 of it`);
    over.step(0); over.scene.finish();
    const there = sheet(over.scene), left = []; for (let i = 0; i < end.length; i += 3) if (!there.has(key([end[i], end[i + 1], end[i + 2]]))) left.push(i / 3);
    // (the hole that is left over stands in the sheet as a cut while it goes, and the site that it comes from and goes to is drawn whole)
    assert.ok(left.length === 0, `${z.name}: ${left.length} of ${end.length / 3} points of the sheet are not where the next picture has any`);
  }
});

test('what is said of it is this motion, on × and on every other surface', () => {
  for (const sig of ['x', 'fx', '333x', 'xx']) { const z = [...patchFor(sig).zips.values()].find((q) => q.kind === 'cross'); for (const first of [true, false]) assert.match(sayZip(z, first), /Two edges with matching arrows are zipped crosswise, each point to the opposite one: the rim closes twice round an oval, and the oval shuts into the seam of a crosscap\.$/); }
});
