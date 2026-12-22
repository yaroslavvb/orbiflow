// The Unfold (his note of Sat 5 Dec 2026, 23:29): each of the seventeen flat surfaces opens into The Folding's tile,
// and the tile makes the pattern. src/unfold.js is what stands between The Folding's modules and the renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { UNFOLD_IDS, canUnfold, buildUnfold, mapUnfold, tilingOf, mapTiling, tilingLines, tilingMarkers, layoutOf, wordsAt, seenTop, stateWithLead } from '../src/unfold.js';
import { qmul } from '../src/turn.js';
import { EYE_PACE } from '../src/unfold-eye-way.js';
import { stateOf, journeyOf } from '../src/vendor/folding/journey.js';
import { unfoldLines, unfoldMarkers, paperOf, lineScale, tagOf, labelFade, DAY_LOOK, pageLook, PAGE_MIRROR, PAGE_SEAMS, PRINT_TONE, unfoldPoints } from '../src/unfold-look.js';
import { placeOnFigure } from '../src/unfold-figure.js';
import { rimAlong, fit2, quatOfFrame } from '../src/unfold-fit.js';
import { mapLead, leadLook, leadSecondsOf, LEAD_SECONDS, FADE_SECONDS } from '../src/unfold-first-leg.js';
import { STAND_IN } from '../src/unfold-figure-place.js';
import { frameFor, frameOverPattern, eyeOverPattern, eyeFor } from '../src/unfold-eye.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { makeModel, piecesOf, cutsOf, featuresOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pose } from '../src/figure.js';
import { COLORS } from '../src/signature.js';

const KALEIDO = ['*2222', '*333', '*442', '*632'];
const scenes = new Map();
const sceneOf = (id) => { if (!scenes.has(id)) scenes.set(id, buildUnfold(id)); return scenes.get(id); };
const extent = (pos) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
  return hi.map((h, k) => h - lo[k]);
};
const finite = (a) => { for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) return false; return true; };

// ---- for the page's look and the first leg (his notes of Sun 6 Dec 2026) -------------------------------------------
/** The ball with spikes that becomes the pillow. */
const MORPH = ['2222', '333', '442', '632'];
/** These sheets start on their own figures (unfold-lead.js), the Klein bottle too since Sat 12 Dec 2026 (his note of the evening before, 20:54: "I need smooth transitions for all examples"). */
const ROLL = { '**': 'tube', '*x': 'band', o: 'handle', '22*': 'pouch', '22x': 'crosscap', xx: 'bottle' };
/** The colours page.js hands the Surface's stage by day. */
const THEME = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], ink: [0.13, 0.13, 0.16] };
/** The room the view asks round the picture on a desk (unfoldview.js, roomWanted). */
const ROOM = 1.16;
const figures = new Map(), places = new Map();
/** The page's own figure of a flat surface as the Surface shows it, and its features: what page.js hands the view. */
const figureOf = (id) => {
  if (!figures.has(id)) {
    const m = makeModel(id), view = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) };
    figures.set(id, { pose: pose(build(view), view), feats: featuresOf(m) });
  }
  return figures.get(id);
};
/** The plates with one cone on them: their sheet comes off the plate by a motion of its own. */
const CONE_PLATE = ['2*22', '3*3', '4*2'];
const placeOf = (id) => { if (!places.has(id)) places.set(id, placeOnFigure(sceneOf(id), figureOf(id))); return places.get(id); };
const near = (a, b, eps) => Math.abs(a - b) <= eps;
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** How far two frames are apart, as the eye sees it: the change of size and the shift, as shares of the frame. */
const apart = (p, q) => Math.abs(Math.log(q.r / p.r)) + dist3(p.c, q.c) / q.r;
/** How far the points reach in a frame, as a share of its radius. */
const reachOf = (pl, f, pos, n) => {
  const c = pl.toFold(f.c), R = f.r / pl.sc;
  let m = 0;
  for (let o = 0; o < 3 * n; o += 3) m = Math.max(m, Math.hypot(pos[o] - c[0], pos[o + 1] - c[1], pos[o + 2] - c[2]));
  return m / R;
};
/** The scrubber at j as the view frames it: { f: the frame, pos, n: the points it has to hold (none past the tile), pad }. */
const framedAt = (id, L, j) => {
  const S = sceneOf(id), pl = placeOf(id), st = stateWithLead(L, j), smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  if (st.t === 0 && st.tile > 0) return { f: frameOverPattern(S, pl, ROOM, st.tile), pos: null, n: 0, pad: ROOM, st };
  if (st.w < 1) mapLead(S, pl, st.w); else mapUnfold(S, st.t);
  const pad = 1 + (ROOM - 1) * smooth(st.w);
  return { f: frameFor(pl, S.pos, S.n, pad), pos: S.pos, n: S.n, pad, st };
};

test('the seventeen wallpaper groups, and no other surface, can be unfolded', () => {
  assert.equal(UNFOLD_IDS.length, 17);
  assert.equal(new Set(UNFOLD_IDS).size, 17);
  for (const key of EUCLID_WALLPAPERS) assert.ok(canUnfold(key), `the page's flat surface ${key}`);
  assert.ok(canUnfold('2222'));
  for (const id of ['237', '*532', '2*i', '22i', '5.', '*5.', 'o2', '', null, undefined, '22', 'toString']) {
    assert.equal(canUnfold(id), false, `not ${id}`);
    assert.equal(buildUnfold(id), null, `no scene for ${id}`);
  }
});

test('every scene stays finite from the surface to the flat tile, and the tile is flat', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    assert.ok(S && S.n >= 10 && S.pos.length === 3 * S.n, `${id}: a mesh`);
    for (const t of [1, 0.9, 0.75, 0.5, 0.25, 0.1, 0]) {
      mapUnfold(S, t);
      assert.equal(S.nonFinite, 0, `${id} at ${t}: no bad point`);
      assert.ok(finite(S.pos), `${id} at ${t}: finite`);
      assert.ok(S.frame.radius > 0.05 && S.frame.radius < 50 && S.frame.center.every(Number.isFinite), `${id} at ${t}: a frame`);
    }
    mapUnfold(S, 0);
    const e = extent(S.pos).sort((a, b) => a - b);
    assert.ok(e[0] < 1e-6 && e[1] > 0.2, `${id}: flat at t = 0 (${e.map((x) => x.toFixed(4))})`);
    if (!KALEIDO.includes(id)) {
      mapUnfold(S, 1);
      const f = extent(S.pos).sort((a, b) => a - b);
      assert.ok(f[0] > 0.02, `${id}: folded, it has depth (${f.map((x) => x.toFixed(3))})`);
    }
  }
});

test('a kaleidoscope has no fold: its tile is its surface, and the journey is the pattern alone', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), { lay, stops } = layoutOf(S);
    if (KALEIDO.includes(id)) {
      assert.equal(S.duration, 0, id);
      assert.equal(lay.a, 0, id);
      assert.ok(S.edges.every((e) => e.mirror), `${id}: mirrors all round`);
    } else {
      assert.ok(S.duration >= 3 && S.duration <= 10, `${id}: ${S.duration} s`);
      assert.equal(lay.a, 0.5, id);
      assert.ok(S.edges.some((e) => !e.mirror), `${id}: a seam`);
    }
    assert.equal(stops[0].t, 0, id);
    assert.equal(stops[stops.length - 1].t, 1, id);
    assert.equal(stops[stops.length - 1].label, 'pattern', id);
    for (let i = 1; i < stops.length; i++) assert.ok(stops[i].t > stops[i - 1].t, `${id}: stops in order`);
    assert.ok(stops.some((s) => Math.abs(s.t - lay.a) < 1e-9 && s.main), `${id}: the tile is a main stop`);
    const mid = stateOf(lay, lay.a);
    assert.ok(mid.t === 0 && mid.tile === 0, `${id}: at the tile`);
    assert.ok(Math.abs(journeyOf(lay, stateOf(lay, 0.8).t, stateOf(lay, 0.8).tile) - 0.8) < 1e-9, `${id}: there and back`);
    if (lay.a > 0) { const s0 = stateOf(lay, 0); assert.ok(s0.t === 1 && s0.tile === 0, `${id}: j = 0 is the surface`); }
    const s1 = stateOf(lay, 1);
    assert.ok(s1.t === 0 && s1.tile === 1, `${id}: j = 1 is the pattern`);
  }
});

test('folded, each point of the orbifold carries one label; flat, the later copies of a point are fainter and tagged', () => {
  const want = { 2222: ['2', '2', '2', '2'], 333: ['3', '3', '3'], 442: ['2', '4', '4'], 632: ['2', '3', '6'], '22x': ['2', '2'], '22*': ['2', '2'], '2*22': ['2', '∗2', '∗2'], '3*3': ['3', '∗3'], '4*2': ['4', '∗2'], '*632': ['∗2', '∗3', '∗6'], '*2222': ['∗2', '∗2', '∗2', '∗2'], o: [], xx: [], '**': [], '*x': [] };
  for (const [id, labels] of Object.entries(want)) {
    const S = sceneOf(id);
    mapUnfold(S, KALEIDO.includes(id) ? 0 : 1);
    const marks = unfoldMarkers(S, 1, DAY_LOOK).filter((m) => m.label);
    const plain = marks.filter((m) => tagOf(m.label) === 0 && (m.labelAlpha === undefined || m.labelAlpha >= 0.999));
    assert.deepEqual(plain.map((m) => m.label).sort(), labels.slice().sort(), `${id} folded`);
    for (const m of marks) if (tagOf(m.label) > 0) assert.ok(m.labelAlpha < 0.05, `${id} folded: a later copy lies on the first, and its label is gone (${m.labelAlpha})`);
    mapUnfold(S, 0);
    const flat = unfoldMarkers(S, 1, DAY_LOOK).filter((m) => m.label);
    assert.ok(flat.length >= labels.length, `${id} flat: at least as many`);
    assert.ok(flat.filter((m) => tagOf(m.label) === 0).length >= labels.length, `${id} flat: the first copies are untagged`);
    for (const m of flat) assert.ok(m.p.every(Number.isFinite), id);
  }
  {
    const S = sceneOf('333'), seen = [];
    for (let t = 1; t >= 0; t -= 0.01) { mapUnfold(S, t); for (const m of unfoldMarkers(S, 1, DAY_LOOK)) if (m.label && tagOf(m.label) > 0) seen.push(m.labelAlpha); }
    assert.ok(seen.some((x) => x > 0.05 && x < 0.95), '333: as the tile opens, the later copy of a point comes up by degrees');
    assert.ok(seen.every((x, i) => i === 0 || x >= seen[i - 1] - 1e-9), '333: and never goes back');
  }
  assert.equal(tagOf('3'), 0);
  assert.equal(tagOf('3​​'), 2);
  assert.equal(labelFade(0), 0);
  assert.equal(labelFade(10), 1);
});

test('the lines: seams in colour, mirrors in ink that can be the night\'s, all finite', () => {
  const night = { ink: [0.9, 0.9, 0.95] };
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    for (const t of [1, 0.5, 0]) {
      mapUnfold(S, t);
      const L = unfoldLines(S, 1.5, DAY_LOOK), N = unfoldLines(S, 1.5, night);
      assert.ok(L.length >= S.edges.length, `${id} at ${t}: a line for every edge`);
      assert.equal(L.length, N.length, id);
      for (const l of L) { assert.ok(l.points.length >= 6 && finite(l.points), `${id}: finite line`); assert.ok(l.width > 0 && l.color.length === 3); }
      const mir = S.edges.some((e) => e.mirror);
      const nm = S.edges.filter((e) => e.mirror).length;
      assert.ok(S.edges.every((e) => (e.color === null) === e.mirror), `${id}: a mirror has no colour of its own`);
      assert.ok(L.filter((l) => l.color.join() === DAY_LOOK.ink.join() && !l.dashed).length >= nm, `${id}: each mirror in ink`);
      assert.ok(N.filter((l) => l.color.join() === night.ink.join() && !l.dashed).length >= nm, `${id}: each mirror in the night's ink`);
      const changed = L.some((l, i) => l.color.join() !== N[i].color.join());
      assert.equal(changed, mir || L.some((l) => l.color.join() === DAY_LOOK.ink.join()), `${id}: only ink turns with the night`);
    }
  }
  assert.ok(lineScale(390, 500) > 0 && lineScale(1280, 700) >= lineScale(390, 500));
});

test('the paper: The Folding\'s print; in the page\'s look the side the closed surface shows is the figure\'s outside', () => {
  const look = pageLook(THEME, false), night = pageLook(THEME, true);
  assert.deepEqual(look.outside[0], THEME.front);
  assert.deepEqual(look.inside[0], THEME.back);
  for (const pair of [look.outside, look.inside]) pair[1].forEach((c, i) => assert.ok(near(c, pair[0][i] * PRINT_TONE, 1e-12), 'the second tone is the first, a little darker'));
  assert.ok(PRINT_TONE > 0.8 && PRINT_TONE < 0.95, 'a quiet print');
  assert.deepEqual(look.mirror, PAGE_MIRROR);
  assert.equal(look.ink, THEME.ink);
  assert.equal(look.seams.length, PAGE_SEAMS.length);
  // (a flat surface has four features at most, and they take the palette's first four colours)
  for (const seam of PAGE_SEAMS) for (const c of COLORS.slice(0, 4)) assert.ok(dist3(seam, rgbOf(c)) > 0.15, 'no seam in a colour that a feature has');
  for (const seam of PAGE_SEAMS) for (const c of [THEME.front, THEME.back]) assert.ok(dist3(seam, c) > 0.2, 'every seam stands off the sheet');
  assert.ok(night.seams.every((c, i) => c.every((x, k) => x >= look.seams[i][k])), 'by night the seams are lighter');
  const sand = [];
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    assert.ok(S.print && S.print.kind === 'shapes', `${id}: Paisley`);
    // with no look: The Folding's own paper, teal in front and sand behind
    const a = paperOf(S, 1), b = paperOf(S, 0);
    for (const p of [a, b]) {
      assert.ok(p.key && p.style.print && p.style.opacity > 0.9, id);
      assert.ok(p.style.printFront.length === 2 && p.style.printBack.length === 2, id);
      for (const c of [...p.style.printFront, ...p.style.printBack]) assert.ok(c.length === 3 && c.every((x) => x >= 0 && x <= 1), id);
    }
    assert.ok(b.style.printFront[0][2] > b.style.printFront[0][0], `${id}: The Folding's flat tile is teal in front`);
    // with the page's look: whichever side of the sheet the closed surface shows is teal, as the page's figure is
    assert.ok(S.seenTop < 0.1 || S.seenTop > 0.9, `${id}: the closed surface shows one side of its sheet (${S.seenTop})`);
    mapUnfold(S, 1);
    assert.equal(seenTop(S), S.seenTop, `${id}: measured on the closed surface`);
    const c1 = paperOf(S, 1, look, 1), c0 = paperOf(S, 0, look, 1);
    const shown = S.seenTop > 0.5 ? c1.colours.printFront : c1.colours.printBack, hidden = S.seenTop > 0.5 ? c1.colours.printBack : c1.colours.printFront;
    assert.deepEqual(shown[0], THEME.front, `${id}: closed, the side that shows is the figure's outside`);
    assert.deepEqual(hidden[0], THEME.back, `${id}: and the other side its inside`);
    assert.ok(near(shown[1][0], THEME.front[0] * PRINT_TONE, 1e-12), `${id}: the print's second tone`);
    if (dist3(c0.colours.printFront[0], THEME.back) < 1e-12) sand.push(id);
    else assert.deepEqual(c0.colours.printFront[0], THEME.front, `${id}: a flat tile is teal or sand`);
    // the print comes in by degrees: none of it at tone 0, and the print itself is handed over once
    const plain = paperOf(S, 1, look, 0), half = paperOf(S, 1, look, 0.5);
    assert.deepEqual(plain.colours.printFront[0], plain.colours.printFront[1], `${id}: one colour at tone 0`);
    assert.ok(new Set([plain.key, half.key, c1.key, c0.key, a.key]).size >= 4, `${id}: a key for each look`);
    assert.ok(plain.printKey === c1.printKey && c0.printKey === c1.printKey && c1.style.print, `${id}: one print`);
    mapUnfold(S, 0);
    assert.equal(seenTop(S), 1, `${id}: a flat tile shows its top`);
  }
  // The tile of a surface that closes over the top of its sheet lies inside up: the seams open toward the eye.
  assert.deepEqual(sand.sort(), ['o', '2222', '**', 'xx', '333', '22*', '2*22', '442', '632', '3*3', '4*2'].sort());
  assert.equal(buildUnfold('2222', { pattern: 'none' }) && buildUnfold('2222', { pattern: 'none' }).print, null);
  assert.ok(paperOf(buildUnfold('2222', { pattern: 'none' }), 1, look, 1).style.print === null, 'with no print the page\'s two colours still');
});

test('the pattern: the tile\'s copies, at most The Folding\'s sixty-four, finite all the way', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), T = tilingOf(S);
    assert.ok(T.copies.length >= 9 && T.copies.length <= 65, `${id}: ${T.copies.length} copies`);
    assert.ok(T.plan.T > 1 && T.plan.T < 12, `${id}: ${T.plan.T} s`);
    for (const u of [0, 0.3, 0.7, 1]) {
      mapTiling(S, u);
      assert.ok(finite(T.pos), `${id} at ${u}: finite`);
      assert.ok(T.frame.radius > 0, id);
      for (const l of tilingLines(S, u, 1, DAY_LOOK)) assert.ok(finite(l.points), `${id}: finite line`);
      for (const m of tilingMarkers(S, 1, DAY_LOOK)) assert.ok(m.p.every(Number.isFinite), `${id}: finite mark`);
    }
    mapTiling(S, 1);
    const big = T.frame.radius;
    mapTiling(S, 0);
    assert.ok(big > 1.5 * T.frame.radius, `${id}: the pattern is wider than its tile`);
    assert.equal(tilingOf(S), T, `${id}: made once`);
  }
});

test('the words for a reader: only where The Folding has some', () => {
  assert.match(wordsAt(sceneOf('xx'), { t: 1, tile: 0 }), /sewn through the wall/);
  assert.equal(wordsAt(sceneOf('2222'), { t: 1, tile: 0 }), '');
  assert.equal(wordsAt(sceneOf('2222'), { t: 0, tile: 0 }), '');
  assert.match(wordsAt(sceneOf('2222'), { t: 0, tile: 0.5 }), /half-turn/);
  assert.match(wordsAt(sceneOf('*632'), { t: 0, tile: 0.25 }), /reflection/);
});

// ---- the first leg: the page's figure becomes the surface that is cut (his note of Sun 6 Dec 2026, 17:23) ----------

test('the marks of the page stand at the points of the surface: one for a point, a later copy by degrees', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id);
    mapUnfold(S, 1);
    const folded = unfoldPoints(S), classes = new Set(S.cones.map((c) => c.cls));
    assert.equal(folded.length, classes.size, `${id}: folded, one mark for each point of the orbifold`);
    assert.ok(folded.every((m) => m.alpha === 1 && m.p.every(Number.isFinite) && m.order >= 2), id);
    mapUnfold(S, 0);
    const flat = unfoldPoints(S);
    assert.ok(flat.length >= folded.length && flat.length <= S.cones.length, `${id}: flat, the copies of a point part`);
    assert.ok(flat.every((m) => m.alpha > 0 && m.alpha <= 1), id);
    for (let i = 0; i < flat.length; i++) for (let j = 0; j < i; j++) if (flat[i].cls === flat[j].cls) assert.ok(dist3(flat[i].p, flat[j].p) >= 2e-3 * S.size, `${id}: no two marks of one point on each other`);
  }
});

test('fit2 finds the turn, the scale and the shift that take points onto points; a mirror image does not fit', () => {
  const a = [[0, 0], [2, 0], [2, 1], [0.5, 3]], T = (p) => [1.5 + 2.5 * (Math.cos(0.7) * p[0] - Math.sin(0.7) * p[1]), -4 + 2.5 * (Math.sin(0.7) * p[0] + Math.cos(0.7) * p[1])];
  const f = fit2(a, a.map(T));
  assert.ok(near(f.s, 2.5, 1e-12) && near(f.turn, 0.7, 1e-12) && f.err < 1e-12);
  assert.ok(fit2(a, a.map((p) => [-p[0], p[1]])).err > 0.3);
  assert.equal(fit2([[1, 1], [1, 1]], [[0, 0], [1, 0]]), null);
  // (a frame's quaternion, and one turn after another)
  const q = quatOfFrame([0, 1, 0], [-1, 0, 0], [0, 0, 1]);
  assert.ok(near(q[2], Math.SQRT1_2, 1e-12) && near(q[3], Math.SQRT1_2, 1e-12) && near(q[0], 0, 1e-12));
  const half = qmul(q, q);
  assert.ok(near(Math.abs(half[2]), 1, 1e-12) && near(half[3], 0, 1e-12), 'two quarter turns are a half turn');
});

test('the first leg: The Folding\'s surface stands on the page\'s figure, corner on feature', () => {
  assert.equal(placeOnFigure(sceneOf('2222'), null), null);
  assert.equal(placeOnFigure(sceneOf('2222'), { pose: null, feats: [] }), null);
  assert.equal(leadSecondsOf(null), 0);
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), fig = figureOf(id), pl = placeOf(id), one = fig.pose.pieces[0];
    const want = MORPH.includes(id) ? 'morph' : KALEIDO.includes(id) ? 'plate' : CONE_PLATE.includes(id) ? 'cone-plate' : ROLL[id];
    assert.equal(pl.kind, want, id);
    assert.equal(leadSecondsOf(pl), LEAD_SECONDS, id);
    assert.equal(pl.id, id);
    // one similarity: there and back, its scale, a turn
    const p = [0.3, -0.2, 0.1];
    assert.ok(dist3(p, pl.toFold(pl.toWorld(p))) < 1e-9, `${id}: there and back`);
    assert.ok(near(dist3(pl.toWorld([0, 0, 0]), pl.toWorld([0, 1, 0])), pl.sc, 1e-9) && pl.sc > 0, `${id}: its scale`);
    assert.ok(near(Math.hypot(...pl.q), 1, 1e-9), `${id}: a turn`);
    assert.deepEqual(pl.home, { c: [...fig.pose.centre], r: fig.pose.radius }, `${id}: the page's own frame`);
    // The Folding's z, the side its seams open on, is the figure's side toward the eye at home (the world's y)
    const up = pl.toWorld([0, 0, 1]), at = pl.toWorld([0, 0, 0]);
    assert.ok(near((up[1] - at[1]) / pl.sc, 1, 1e-9), `${id}: the seams open toward the eye`);
    // every point the surface marks is a feature of its own kind and order, and no two are one feature
    mapUnfold(S, 1);
    const classes = new Map(), taken = new Set();
    for (const c of S.cones) if (!classes.has(c.cls)) classes.set(c.cls, c);
    for (const [k, c] of classes) {
      const f = fig.feats.find((x) => x.i === pl.match.get(k));
      assert.ok(f && !taken.has(f.i), `${id}: the point of class ${k} is a feature of its own`);
      taken.add(f.i);
      assert.equal(f.order, c.order, `${id}: of its order`);
      assert.equal(f.kind, c.onMirror ? 'corner' : 'cone', `${id}: of its kind`);
    }
    assert.ok(pl.err < 0.1, `${id}: the corners fit the features (${pl.err})`);
    assert.ok(pl.sets && pl.sets.length >= 2 && pl.sets[0].arr === S.pos, id);
    // at the start of the leg every point of the sheet is on the page's figure, each corner on its feature
    mapLead(S, pl, 0);
    assert.ok(finite(S.pos), id);
    for (const c of S.cones) {
      const f = pl.match.get(c.cls), w = pl.toWorld(c.p);
      if (want === 'morph' || want === 'pouch' || want === 'crosscap') {
        const e = one.ends.find((x) => x.kind === 'spike' && x.f === f);
        assert.ok(e && dist3(w, e.tip) < 1e-4 * one.R, `${id}: a corner starts on the tip of its spike`);
      } else if (want === 'cone-plate') {
        if (c.onMirror) {
          const cornerFeats = fig.feats.filter((x) => x.kind === 'corner');
          const cp = one.plate.cornerPts.find((x, i) => (cornerFeats[x.idx] || cornerFeats[i]).i === f);
          assert.ok(cp && dist3(w, [one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]]) < 1e-4 * one.R, `${id}: mirror corner starts on its plate corner`);
        } else {
          const ic = one.plate.interiorCones.find((x) => x.f === f);
          assert.ok(ic && dist3(w, [one.c[0] + ic.tip[0], one.c[1] + ic.tip[1], one.c[2] + ic.tip[2]]) < 1e-4 * one.R, `${id}: interior cone starts on its spike tip`);
        }
      } else {
        const cornerFeats = fig.feats.filter((x) => x.kind === 'corner');
        const cp = one.plate.cornerPts.find((x, i) => (cornerFeats[x.idx] || cornerFeats[i]).i === f);
        assert.ok(cp && dist3(w, [one.c[0] + cp.p[0], one.c[1] + cp.p[1], one.c[2] + cp.p[2]]) < 1e-4 * one.R, `${id}: a corner starts on its corner of the plate`);
      }
    }
    if (want === 'morph') {
      const top = one.R + Math.max(...one.ends.map((e) => e.h));
      for (let o = 0; o < 3 * S.n; o += 3) {
        const d = dist3(pl.toWorld([S.pos[o], S.pos[o + 1], S.pos[o + 2]]), one.c);
        assert.ok(d > one.R * (1 - 1e-4) && d < top * (1 + 1e-4), `${id}: on the ball or on a spike (${d})`);
      }
    }
    // the sheet lies still on the figure while it comes up, and ends as the surface The Folding cuts
    const start = Float32Array.from(S.pos);
    mapLead(S, pl, 0.2);
    assert.deepEqual(S.pos, start, `${id}: it comes up before it moves`);
    mapLead(S, pl, 0.6);
    assert.ok(finite(S.pos) && S.nonFinite === 0, id);
    mapLead(S, pl, 1);
    const end = Float32Array.from(S.pos);
    mapUnfold(S, 1);
    let worst = 0;
    for (let i = 0; i < end.length; i++) worst = Math.max(worst, Math.abs(end[i] - S.pos[i]));
    assert.ok(worst < 1e-6, `${id}: the leg ends in the folded surface (${worst})`);
  }
  // a sheet on a figure that is not its own has no motion: the folded surface stands in the figure's place, a little smaller than its frame, and fades in
  {
    const S = sceneOf('**'), pl = placeOnFigure(S, figureOf('*x'));
    assert.equal(pl.kind, 'fade');
    assert.equal(leadSecondsOf(pl), FADE_SECONDS);
    assert.equal(pl.sets, null);
    assert.ok(dist3(pl.toWorld(S.frame.center), pl.home.c) < 1e-9 && near(S.frame.radius * pl.sc, STAND_IN * pl.home.r, 1e-9), 'in the figure\'s place');
    mapLead(S, pl, 0.3);
    assert.equal(S.t, 1, 'a stand-in is the folded surface throughout');
    assert.deepEqual({ ...leadLook(pl, 0), shape: 0 }, { shape: 0, guest: 0, page: 1, tone: 1 }, 'at its start the page\'s figure alone');
    assert.equal(leadLook(pl, 0.5).shape, 1, 'a stand-in does not move');
  }
  // a stand-in is turned so that its points stand as near the figure's features as a turn brings them
  assert.equal(placeOf('**').turn, Math.PI / 2, 'the tube stands upright, as the page\'s does');
  // (22∗ stood in this list until Thu 10 Dec 2026: its turn is now the one that suits its mouth too, test/unfold-lead.test.js)
  for (const id of ['22x', '3*3', '4*2']) {
    const S = sceneOf(id), fig = figureOf(id), pl = placeOf(id), where = new Map();
    for (const piece of fig.pose.pieces) {
      for (const e of piece.ends || []) if (e.kind === 'spike' && Number.isInteger(e.f)) where.set(e.f, e.tip);
      if (!piece.plate) continue;
      const cornerFeats = fig.feats.filter((x) => x.kind === 'corner');
      piece.plate.cornerPts.forEach((cp, i) => where.set((cornerFeats[cp.idx] || cornerFeats[i]).i, [piece.c[0] + cp.p[0], piece.c[1] + cp.p[1], piece.c[2] + cp.p[2]]));
      for (const ic of piece.plate.interiorCones || []) where.set(ic.f, [piece.c[0] + ic.tip[0], piece.c[1] + ic.tip[1], piece.c[2] + ic.tip[2]]);
    }
    mapUnfold(S, 1);
    const off = (turn) => {
      // (the plane the figures stand in: the world's -x and z; a turn of the stand-in about its middle)
      let sum = 0;
      const seen = new Set();
      for (const c of S.cones) {
        if (seen.has(c.cls) || !where.has(pl.match.get(c.cls))) continue;
        seen.add(c.cls);
        const w = pl.toWorld(c.p), u = -(w[0] - pl.cw[0]), v = w[2] - pl.cw[2], k = Math.cos(turn), q = Math.sin(turn);
        const u2 = u * k - v * q, v2 = u * q + v * k, g = where.get(pl.match.get(c.cls));
        sum += (-(g[0] - pl.cw[0]) - u2) ** 2 + (g[2] - pl.cw[2] - v2) ** 2;
      }
      return sum;
    };
    for (const d of [-0.3, -0.05, 0.05, 0.3, Math.PI]) assert.ok(off(0) <= off(d) + 1e-9, `${id}: no other turn brings its points nearer (${d})`);
  }
});

test('the first leg\'s look: one picture gives way to the other, and the ground never shows through both', () => {
  assert.deepEqual(leadLook(null, 0.3), { shape: 1, guest: 1, page: 0, tone: 1 });
  for (const id of ['2222', '*333', 'o', ...CONE_PLATE]) {
    const pl = placeOf(id);
    assert.deepEqual({ ...leadLook(pl, 0), shape: 0 }, { shape: 0, guest: 0, page: 1, tone: pl.kind === 'fade' ? 1 : 0 }, `${id}: at its start the page's figure alone`);
    assert.deepEqual(leadLook(pl, 1), { shape: 1, guest: 1, page: 0, tone: 1 }, `${id}: at its end the sheet alone`);
    let prev = leadLook(pl, 0);
    for (let i = 1; i <= 100; i++) {
      const l = leadLook(pl, i / 100);
      assert.ok(l.guest >= prev.guest && l.page <= prev.page && l.shape >= prev.shape && l.tone >= prev.tone, `${id}: one way`);
      if (id === '4*2' || id === '3*3') assert.ok(l.shape === 0 || l.page === 0, `${id}: only one rim moves`);
      assert.ok((1 - l.guest) * (1 - l.page) < 0.06, `${id} at ${i / 100}: the ground does not show through the two (a sixteenth of it at most)`);
      for (const k of ['guest', 'page', 'shape', 'tone']) assert.ok(Math.abs(l[k] - prev[k]) < 0.06, `${id}: ${k} does not leap`);
      prev = l;
    }
    if (pl.kind === 'fade') { assert.equal(leadLook(pl, 0.5).shape, 1, 'a stand-in does not move'); continue; }
    assert.equal(leadLook(pl, 0.2).shape, 0, `${id}: the sheet comes up on the figure before it moves`);
    assert.ok(leadLook(pl, 0.28).guest === 1 && leadLook(pl, 0.4).page === 0, `${id}: then the figure is gone from under it`);
    assert.equal(leadLook(pl, 0.5).tone, 0, `${id}: the print comes last, when the motifs are no longer stretched`);
  }
});

test('the scrubber with a first leg: the page\'s figure, the surface that is cut, the tile, the pattern', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), pl = placeOf(id), L0 = layoutOf(S), L = layoutOf(S, leadSecondsOf(pl)), a = L.lay.a, kal = KALEIDO.includes(id);
    assert.equal(L0.lam, 0, id);
    for (const j of [0, 0.3, 0.5, 0.8, 1]) assert.deepEqual(stateWithLead(L0, j), { ...stateOf(L0.lay, j), w: 1 }, `${id}: with no leg, The Folding's journey`);
    assert.equal(a, 0.5, `${id}: the tile in the middle (a kaleidoscope's too: its plate becomes its tile)`);
    assert.ok(near(L.lay.fold, S.duration + leadSecondsOf(pl), 1e-9), `${id}: the leg is added to the fold`);
    assert.ok(kal ? L.lam === 1 : L.lam > 0.1 && L.lam < 0.45, `${id}: the leg's share of the surface's half (${L.lam})`);
    assert.deepEqual(L.stops.filter((x) => x.main).map((x) => `${x.label}@${x.t}`), ['surface@0', 'tile@0.5', 'pattern@1'], id);
    assert.ok(L.stops.every((x, i) => i === 0 || x.t >= L.stops[i - 1].t + 0.06 - 1e-9), `${id}: no two stops nearer than the thumb can tell`);
    if (!kal && L.lam * a >= 0.06) assert.ok(L.stops.some((x) => near(x.t, a * L.lam, 1e-9) && x.label === S.group.shape), `${id}: a stop where the figure has become the ${S.group.shape}`);
    assert.deepEqual(stateWithLead(L, 0), { t: kal ? 0 : 1, tile: 0, w: 0 }, id);
    assert.deepEqual(stateWithLead(L, a), { t: 0, tile: 0, w: 1 }, id);
    assert.deepEqual(stateWithLead(L, 1), { t: 0, tile: 1, w: 1 }, id);
    if (!kal) assert.deepEqual(stateWithLead(L, a * L.lam), { t: 1, tile: 0, w: 1 }, `${id}: the surface that is cut`);
    let prev = stateWithLead(L, 0);
    for (let i = 1; i <= 240; i++) {
      const st = stateWithLead(L, i / 240);
      assert.ok(st.w >= prev.w && st.t <= prev.t && st.tile >= prev.tile, `${id}: one way`);
      assert.ok(Math.abs(st.w - prev.w) + Math.abs(st.t - prev.t) + Math.abs(st.tile - prev.tile) < 0.1, `${id}: no leap at ${i / 240}`);
      assert.ok(!(st.w < 1 && (st.tile > 0 || (!kal && st.t < 1))), `${id}: the leg is over before the fold begins`);
      assert.ok(!(st.t > 0 && st.tile > 0), `${id}: a tile that is not flat has no copies`);
      prev = st;
    }
  }
});

test('the frame the camera holds: the page\'s own on its figure, every point in it, and no jump along the scrubber', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), pl = placeOf(id), L = layoutOf(S, leadSecondsOf(pl)), a = L.lay.a;
    const at = (j) => framedAt(id, L, j);
    assert.deepEqual(at(0).f, pl.home, `${id}: on the page's figure the frame is the page's own, to the last digit`);
    // the points' order is nothing to it (the sheet and the pattern are two meshes of one tile)
    mapUnfold(S, 0.4);
    const back = new Float32Array(S.pos.length);
    for (let o = 0; o < S.pos.length; o += 3) back.set(S.pos.subarray(o, o + 3), S.pos.length - 3 - o);
    assert.deepEqual(frameFor(pl, back, S.n, ROOM), frameFor(pl, S.pos, S.n, ROOM), `${id}: in whatever order`);
    // it holds every point, with the room that was asked
    for (const j of [a * L.lam * 0.5, a * L.lam, a * (L.lam + (1 - L.lam) * 0.3), a * (L.lam + (1 - L.lam) * 0.7), a]) {
      const q = at(j);
      assert.ok(reachOf(pl, q.f, q.pos, q.n) <= (1 + 1e-6) / q.pad, `${id} at ${j}: every point in the frame, with its room`);
    }
    // no jump: the largest step of a sweep is a step of a slope (a hundred times finer, it is a hundred times less)
    let prev = at(0).f, worst = 0, where = 0;
    for (let i = 1; i <= 300; i++) { const f = at(i / 300).f, d = apart(prev, f); if (d > worst) { worst = d; where = i / 300; } prev = f; }
    assert.ok(worst < 0.25, `${id}: the largest of 300 steps (${worst} at ${where})`);
    let fine = 0;
    prev = at(where - 1 / 300).f;
    for (let i = 1; i <= 60; i++) { const f = at(where - 1 / 300 + i / 18000).f, d = apart(prev, f); if (d > fine) fine = d; prev = f; }
    assert.ok(fine < worst / 12 + 1e-6, `${id}: a jump at ${where} (${worst}, and ${fine} sixty times finer)`);
    // above all where one mesh or one rule gives way to the next: at the surface that is cut, and at the tile
    for (const j of [a * L.lam, a]) {
      if (!(j > 0)) continue;
      assert.ok(apart(at(j - 1e-7).f, at(j + 1e-7).f) < 1e-4, `${id}: no jump at ${j}`);
    }
  }
});

test('over the pattern the eye backs away along one line: never forward, at a pace with a limit, and every copy in sight', () => {
  for (const id of UNFOLD_IDS) {
    const S = sceneOf(id), pl = placeOf(id), T = tilingOf(S), E = eyeOverPattern(S, pl, ROOM), G = E.g.length - 1;
    assert.equal(eyeOverPattern(S, pl, ROOM), E, `${id}: made once for a place and a room`);
    assert.notEqual(eyeOverPattern(S, pl, 1.3), E, `${id}: and again for another room`);
    eyeOverPattern(S, pl, ROOM);
    assert.ok(E.rho > 2, `${id}: the pattern is some times wider than its tile (${E.rho})`);
    assert.ok(E.g[0] === 0 && E.g[G] > 0.9 && E.g[G] <= 1 + 1e-6, `${id}: from the tile's frame to the pattern's (${E.g[G]})`);
    let pace = 0;
    for (let i = 1; i <= G; i++) {
      assert.ok(E.g[i] >= E.g[i - 1], `${id}: never forward`);
      pace = Math.max(pace, (E.g[i] - E.g[i - 1]) * G);
    }
    assert.ok(pace <= Math.max(EYE_PACE, E.pace) * 1.001 + 1e-3, `${id}: its pace (${pace})`);
    assert.ok(E.pace < 14, `${id}: the pace the first copies ask (${E.pace})`);
    // at the tile it is the frame the fold ends in
    mapUnfold(S, 0);
    assert.ok(apart(frameFor(pl, S.pos, S.n, ROOM), frameOverPattern(S, pl, ROOM, 0)) < 1e-9, `${id}: it sets out from the tile's frame`);
    // each frame holds the one before, and what is shown (a copy in the air may use the room; the pattern has all of it)
    let prev = null;
    for (let i = 0; i <= 48; i++) {
      const u = i / 48, f = frameOverPattern(S, pl, ROOM, u);
      mapTiling(S, u);
      const reach = reachOf(pl, f, T.pos, T.pos.length / 3);
      assert.ok(reach <= (i === 0 || i === 48 ? 1 / ROOM + 2e-3 : 1), `${id} at ${u}: the picture is in the frame (${reach})`);
      if (prev) assert.ok(f.r >= prev.r - 1e-9 && dist3(f.c, prev.c) <= f.r - prev.r + 1e-9, `${id} at ${u}: it holds the frame before`);
      prev = f;
    }
    // in a play at sixty frames a second no frame changes the picture's size or place by more than a twentieth
    const frames = Math.round(L_tile(S, pl) * 60);
    let worst = 0;
    prev = frameOverPattern(S, pl, ROOM, 0);
    for (let i = 1; i <= frames; i++) { const f = frameOverPattern(S, pl, ROOM, i / frames); worst = Math.max(worst, apart(prev, f)); prev = f; }
    assert.ok(worst < 0.05, `${id}: the most a frame of a play changes (${worst})`);
  }
});
/** How long the pattern's half of the journey takes, seconds. */
function L_tile(S, pl) { return layoutOf(S, leadSecondsOf(pl)).lay.tile; }

test('one eye for both pictures: the renderer sees The Folding\'s point where the page\'s camera sees the figure\'s', () => {
  // (a renderer that fits a frame in 1.1 of its sphere at 14 degrees of half angle: render3d.js)
  const RN = { fovY: (28 * Math.PI) / 180, margin: 1.1, zoomMin: 0.4, zoomMax: 6 };
  const pl = placeOf('2222'), unit = (q) => { const l = Math.hypot(...q); return q.map((x) => x / l); };
  for (const aspect of [695 / 623, 1, 0.7]) {
    for (const zoom of [1, 1.7]) {
      const cam = { q: unit([0.1, -0.2, 0.05, 0.97]), target: [0.2, -0.1, 0.3], radius: 1.7, zoom, fov: 0.5, margin: 1.02 };
      const e = eyeFor(pl, cam, aspect, RN);
      assert.deepEqual(e.q, qmul(cam.q, pl.q), 'the page\'s turn, carried into The Folding\'s axes');
      assert.equal(e.zoom, zoom);
      assert.ok(dist3(e.center, pl.toFold(cam.target)) < 1e-12, 'it looks at the point the page looks at');
      // both show the plane through that point at one scale
      const fit = Math.max(1, 1 / Math.min(1, aspect));
      const distP = (cam.radius * fit * cam.margin) / Math.sin(cam.fov / 2) / zoom, halfP = distP * Math.tan(cam.fov / 2);
      const fitHalf = Math.min(RN.fovY / 2, Math.atan(Math.tan(RN.fovY / 2) * aspect));
      const distR = ((e.radius * RN.margin) / Math.sin(fitHalf) / zoom) * pl.sc, halfR = distR * Math.tan(RN.fovY / 2);
      assert.ok(near(halfP, halfR, 1e-9 * halfP), `at ${aspect} and ${zoom}: one scale (${halfP}, ${halfR})`);
      // and at zoom 1 a point a radius nearer the eye, at the picture's edge, is within a hundredth of the picture's half height
      if (zoom === 1) assert.ok(Math.abs(distP / (distP - cam.radius) - distR / (distR - cam.radius)) < 0.012, `at ${aspect}: the two angles differ by little`);
    }
  }
  assert.equal(eyeFor(pl, { q: [0, 0, 0, 1], target: [0, 0, 0], radius: 1, zoom: 100, fov: 0.5, margin: 1.02 }, 1, RN).zoom, RN.zoomMax, 'within the renderer\'s own zoom');
});

test('coming off a plate, the cone pouch never pinches a triangle flat between its two shapes', () => {
  // A closed pouch is narrower than a plate. Measure each triangle against the smaller of its
  // two sizes, so a triangle near the tip can be as small as the construction calls for.
  const pinch = [];
  for (const id of CONE_PLATE) {
    const S = sceneOf(id), pl = placeOf(id), tri = S.M.tri, p = S.pos;
    const twiceArea = (i) => {
      const a = 3 * tri[i], b = 3 * tri[i + 1], c = 3 * tri[i + 2];
      const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2];
      const u = p[c] - p[a], v = p[c + 1] - p[a + 1], w = p[c + 2] - p[a + 2];
      return Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);
    };
    const least = new Float64Array(tri.length / 3).fill(Infinity);
    for (const w of [0, 1]) {
      mapLead(S, pl, w);
      for (let j = 0; j < least.length; j++) least[j] = Math.min(least[j], twiceArea(3 * j));
    }
    let worst = 1;
    for (let k = 1; k < 50; k++) {
      mapLead(S, pl, k / 50);
      for (let j = 0; j < least.length; j++) if (least[j] > 1e-9) worst = Math.min(worst, twiceArea(3 * j) / least[j]);
    }
    mapUnfold(S, 1);
    if (worst < 0.1) pinch.push(`${id} shrank to ${(100 * worst).toFixed(2)}%`);
  }
  assert.deepEqual(pinch, []);
});

test('the rim of a plate along a direction: the nearest crossing from the middle', () => {
  // an ellipse of half-axes 2 and 0.5, in 180 points
  const N = 180, ell = Array.from({ length: N }, (_, i) => ({ u: 2 * Math.cos((2 * Math.PI * i) / N), v: 0.5 * Math.sin((2 * Math.PI * i) / N) }));
  for (const th of [0, 0.3, 1, Math.PI / 2, 2, Math.PI, 4, 5.5]) {
    const want = 1 / Math.hypot(Math.cos(th) / 2, Math.sin(th) / 0.5), got = rimAlong(ell, th);
    assert.ok(Math.abs(got - want) < 2e-3 * want, `at ${th}: ${got} for ${want}`);
  }
  // (until Wed 9 Dec 2026 the rim was taken as 1 at the least, and the farthest crossing was kept: a disc)
  assert.ok(rimAlong(ell, Math.PI / 2) < 0.51, 'the narrow way of a lens is its own, not 1');
  assert.equal(rimAlong([], 1), 1, 'no rim: 1');
});

test('2∗22, 4∗2 and 3∗3: the sheet starts within the plate\'s own rim, its mirror on the rim, its two leaves on the two halves of the plate', () => {
  for (const id of CONE_PLATE) {
    const S = sceneOf(id), fig = figureOf(id), pl = placeOf(id), one = fig.pose.pieces[0], contour = one.plate.contour;
    assert.equal(pl.kind, 'cone-plate', id);
    mapUnfold(S, 1);
    const end = Float32Array.from(S.pos);
    mapLead(S, pl, 0);
    let over = 0, onRim = 0;
    const at = [];
    for (let o = 0; o < 3 * S.n; o += 3) {
      const w = pl.toWorld([S.pos[o], S.pos[o + 1], S.pos[o + 2]]), u = -(w[0] - one.c[0]), v = w[2] - one.c[2], r = Math.hypot(u, v);
      const rim = rimAlong(contour, Math.atan2(v, u));
      over = Math.max(over, r / rim);
      if (r > 0.999 * rim) onRim++;
      at.push({ u, v, z: end[o + 2] });
    }
    assert.ok(over < 1 + 1e-4, `${id}: no point of the sheet starts outside the rim (${over})`);
    assert.ok(onRim >= 4, `${id}: its mirror starts on the rim (${onRim} points)`);
    // (and the sheet covers the plate all round: of twelve sectors about the plate's middle none is without a point near the rim)
    const sectors = new Set();
    for (const p of at) { const r = Math.hypot(p.u, p.v); if (r > 0.6 * rimAlong(contour, Math.atan2(p.v, p.u))) sectors.add(Math.floor(((Math.atan2(p.v, p.u) + Math.PI) / (2 * Math.PI)) * 12) % 12); }
    assert.equal(sectors.size, 12, `${id}: the sheet reaches the rim all round (${sectors.size} of 12 sectors)`);
    if (id === '2*22') { mapUnfold(S, 1); continue; }
    // (one cone and one corner: the zip is the line from the cone to the corner's tip, and a leaf starts on one side of it)
    const cp = one.plate.cornerPts.find((x) => !x.ideal), ic = one.plate.interiorCones[0], tx = cp.u - ic.u, ty = cp.v - ic.v;
    let plus = 0, minus = 0;
    for (const p of at) {
      const sideOfLine = tx * (p.v - ic.v) - ty * (p.u - ic.u);
      if (Math.abs(sideOfLine) < 0.02 || Math.abs(p.z) < 1e-9) continue;
      if (sideOfLine * p.z > 0) plus++; else minus++;
    }
    assert.ok((plus === 0) !== (minus === 0) && plus + minus > 20, `${id}: each leaf on its own half (${plus} one way, ${minus} the other)`);
    mapUnfold(S, 1);
  }
});
