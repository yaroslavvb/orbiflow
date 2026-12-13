// No unfolding begins with a fade of two shapes. His words, four times: 10 Dec 2026, "Some of the wallpaper groups: the
// transition is a little clunky. Make the transition better"; Fri 11 Dec 2026, 18:27, on 22×, "the initial transition is
// kind of clunky; I need to make sure the transitions are nice at the very beginning"; 20:54, on ∗642, "The transition is
// clunky. I need smooth transitions for all examples"; and a minute later that he had meant the unfolding.
//
// So the class is every first leg there is: the whole catalogue, and of each kind of figure the ones that are typed.
// The sheet starts on the page's own figure and covers it, each marked point on the figure's own, nothing torn, and on
// its way to the folded sheet no part of it goes far or turns over. (What each flat surface and each ball with necks
// does besides is in unfold-lead.test.js; how even the ball is that the sheet makes, in unfold-ball.test.js; the page
// itself is looked at by tools/check.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mapUnfold, mapLead, leadLook, leadSecondsOf, LEAD_SECONDS } from '../src/unfold.js';
import { plateFace } from '../src/unfold-lead-hyp.js';
import { cellOf, evenWithin, inNeedle, paperOf, ringOf, shareAt, turnAbout, turnOnto } from '../src/unfold-cell.js';
import { buildExtendedMesh } from '../src/gl3-mesh.js';
import { HORN_LEN } from '../src/open-end.js';
import { cornerSpots, cupOf, endRows } from '../src/rim.js';
import { CATALOGUE, surfaceOf, keptSurface, slidTo, plainFade, sheetAt, startOnFigure, nearestOf, placeAt, wayOf, sub, dot, len, unit } from './_unfold-start-helpers.js';

/** What is typed, by the kind of the figure. */
const of = (A, B) => A.flatMap((a) => B.map((b) => a + b));
const TYPED = {
  'a ball with two spikes': ['44', '77', '12,12'],
  'a round plate with a cone point': ['3*', '5*', '9*'],
  'a ball with a crown': ['22*2', '23*3', '33*22', '22*ii', '2i*i', '2f*i', 'ff*22', '222*2i', '22*i2i', 'i2*i', 'i5*23'],
  'a tube whose mirrors have corners': ['*2*', '*3*', '*2*2', '*22*3', '*22*22', '*i*', '*2i*', '*ii*i', '*2i*i', '*22i*i', 'f*2', 'f*22', 'f*i', 'f*ii'],
  'a plate with half funnels': ['*|*|*|*'],
  'a plate with a cone point or a cusp, and a corner at infinity': ['3*i', '7*i', '2*ii', '3*ii', '2*iii', '2*2i', '2*3i', '3*33i', 'i*2', 'i*i', 'i*3i', 'i*23', 'i*iii', '3*22i', 'i*22i'],
  'more than six points, or corners': ['2222222', '222222222222', '*2222222'],
  'a plate of mirrors': ['*24i', '*2ii', '*i2i', '*iiii', '*222i', '*2i2i', '*iii2', '*iiiii', '*22222i', '*732', '*999', '*2,2,2,9'],
};
/** The surfaces whose sheet has a start of its own: the catalogue's, and these. */
const MOVING = [...CATALOGUE.filter((s) => { const o = keptSurface(s); return o.S && o.pl.sets; }), ...Object.values(TYPED).flat()];
const frame = { U: [-1, 0, 0], V: [0, 0, 1], N: [0, 1, 0] };

test('no surface of the catalogue begins with a plain fade, nor any typed one of the kinds that did', () => {
  let with1 = 0;
  for (const s of CATALOGUE) {
    const { S, pl } = keptSurface(s);
    if (!S) continue;
    with1++;
    assert.ok(pl && !plainFade(pl), `${s}: the sheet fades in beside the page's figure`);
    if (pl.sets) assert.equal(leadSecondsOf(pl), LEAD_SECONDS, `${s}: a motion's time`);
    else assert.equal(pl.exact, true, `${s}: the sheet is the page's own figure`);
  }
  assert.ok(with1 >= 130, `the catalogue's unfoldings (${with1})`);
  // (no point, or one, or two, beside one mirror or two, the mirrors with up to two corners)
  let tried = 0;
  const one = (s, { S, pl }) => { if (S) { tried++; assert.ok(pl && !plainFade(pl), `${s}, typed: the sheet fades in beside the page's figure`); } };
  for (const s of [...of(['', '2', 'i', 'f', '22', '2i', '2f'], ['*', '*2', '*i', '*22', '*2i', '*ii', '*23']), ...of(['*2', '*i', '2*', 'f*2'], ['*', '*2', '*i'])]) one(s, surfaceOf(s));
  for (const s of Object.values(TYPED).flat()) one(s, keptSurface(s));
  assert.ok(tried > 95, `typed ones with an unfolding: ${tried}`);
});

test('the sheet starts on the page\'s figure, and covers it', () => {
  // off: how far a point of the sheet is off the figure; bare: how far a point of the figure is from the sheet; in the
  // figure's radius. (A crown's cup stands a gap beyond its neck, and the sheet goes over the gap in one piece. A handle's
  // sheet is laid by rings of its own, unfold-handle.js: it stands near the figure, not on it, and was left as it is.)
  for (const s of MOVING) {
    const o = keptSurface(s), { off, bare } = startOnFigure(o), crown = o.fig.pose.pieces.some((p) => (p.ends || []).some((e) => e.kind === 'crown')), handles = (o.fig.pose.tubes || []).length > 0 && o.pl.kind === 'fade';
    assert.ok(off < (handles ? 0.08 : crown ? 0.045 : 0.02), `${s} (${o.pl.kind}): a point of the sheet starts ${off.toFixed(4)} off the figure`);
    assert.ok(bare < (handles ? 0.08 : 0.04), `${s} (${o.pl.kind}): the sheet leaves a point of the figure bare by ${bare.toFixed(4)}`);
  }
});

/**
 * The figure's own places for its marked points: { order, p: where in the world, far: at infinity, where its open end
 * runs out }: its cone points and cusps, and every corner of its mirrors (rim.js, cornerSpots).
 */
const placesOf = ({ pose: ps, feats }) => {
  const out = [];
  for (const p of ps.pieces) {
    for (const ic of (p.plate && p.plate.interiorCones) || []) out.push({ order: ic.order, far: ic.order === Infinity, p: [0, 1, 2].map((i) => p.c[i] + ic.tip[i]) });
    for (const c of cornerSpots(p, true)) out.push({ order: c.order, far: !!c.end, p: c.at });
    for (const e of p.ends || []) {
      if (e.kind === 'spike') out.push({ order: e.cusp ? Infinity : feats[e.f].order, far: !!e.cusp, p: e.tip });
      if (e.kind === 'crown') { const cup = cupOf(p, e); e.corners.forEach((order, i) => { if (order === Infinity) out.push({ order, far: true, p: cup.past(i, HORN_LEN / Math.hypot(1, cup.lean), 0) }); }); }
    }
  }
  return out;
};

test('each marked point of the sheet starts on one of the figure\'s own of its order, and every one of the figure\'s is taken', () => {
  for (const s of MOVING) {
    const o = keptSurface(s), { S, fig, pl } = o, R = fig.pose.radius;
    if ((fig.pose.tubes || []).length || o.endless) continue;                 // (with handles: unfold-handle.test.js; a frieze: unfold-open.test.js)
    const places = placesOf(fig), taken = new Map();
    mapLead(S, pl, 0);
    for (const c of S.cones) {
      const w = pl.toWorld(c.p), how = (q) => len(sub(w, q.p)) / R;
      // (a point at infinity is never reached: the sheet's end is near the figure's)
      const i = places.findIndex((q) => q.order === c.order && how(q) < (q.far ? 0.05 : 2e-3));
      assert.ok(i >= 0, `${s}: a point of order ${c.order} starts on none of the figure's (${places.filter((q) => q.order === c.order).map((q) => how(q).toFixed(4))})`);
      taken.set(i, (taken.get(i) || new Set()).add(c.cls));
    }
    mapUnfold(S, 1);
    assert.equal(taken.size, places.length, `${s}: ${taken.size} of the figure's ${places.length} marked points have a point of the sheet`);
    // (a class of the sheet is one point of the surface, so it has one place. A corner of the figure is one point too)
    const classes = new Set(S.cones.map((c) => c.cls));
    for (const [i, cls] of taken) assert.equal(cls.size, 1, `${s}: two points of the surface start on the figure's point ${i}`);
    assert.ok(classes.size >= places.length || pl.kind === 'cone-plate', `${s}: ${classes.size} points, ${places.length} places`);
  }
});

test('nothing is torn: the two sides of every seam lie on each other from the start to the closed sheet', () => {
  for (const s of MOVING) {
    const o = keptSurface(s), { S, fig, pl } = o, R = fig.pose.radius;
    for (const w of [0, 0.5, 0.75]) {
      mapLead(S, pl, w);
      for (const e of S.edges) {
        if (!(e.seam >= 0)) continue;
        const n = e.out.length / 3, others = S.edges.filter((x) => x !== e && x.seam === e.seam), at = (L, i) => [L.out[3 * i] * pl.sc, L.out[3 * i + 1] * pl.sc, L.out[3 * i + 2] * pl.sc];
        // (a seam that is one side of the tile folded on itself about a cone point of order 2: its one half lies on its other)
        const off = (i) => {
          const p = at(e, i), far = (L, flip) => { let best = Infinity; const m = L.out.length / 3; for (let j = 0; j + 1 < m; j++) { const a = at(L, j), d = sub(at(L, j + 1), a), q = sub(p, a), f = Math.max(0, Math.min(1, dot(q, d) / (dot(d, d) || 1))); if (flip && Math.abs(j + f - i) < 0.25 * m && Math.abs(i - m / 2) > 0.2 * m) continue; best = Math.min(best, len(sub(q, [f * d[0], f * d[1], f * d[2]]))); } return best; };
          return others.length ? Math.min(...others.map((L) => far(L, false))) : far(e, true);
        };
        let worst = 0;
        for (let i = 0; i < n; i += Math.max(1, Math.floor(n / 12))) worst = Math.max(worst, off(i));
        assert.ok(worst < 0.02 * R, `${s} at ${w}: a seam is open by ${(worst / R).toFixed(4)} of the figure's radius`);
      }
    }
    mapUnfold(S, 1);
  }
});

test('from its start to the folded sheet no part goes farther than it must, and nothing turns inside out', () => {
  // (a plate closes by a turn of about a right angle (fittedTurn, unfold.js), so its points go round and not across, and
  //  the farthest twice the plate's radius and more: 9∗'s sheet is a narrow sector of the globe, to which a whole plate
  //  has to come. On straight chords they went a third less far and pinched its triangles flat: unfold.test.js. And a tube
  //  stands with its corner at infinity to the eye, where the sheet has it at its side: it goes a quarter of the way round.)
  for (const s of MOVING) {
    const o = keptSurface(s), w = wayOf(o), book = o.pl.kind === 'cone-plate', bottle = o.pl.kind === 'bottle', [most, mean] = book ? [2.3, 1] : o.pl.kind === 'tube' ? [1.3, 0.7] : bottle ? [1.2, 0.56] : [1.1, 0.56];
    assert.ok(w.most < most && w.mean < mean, `${s} (${o.pl.kind}): the longest way ${w.most.toFixed(3)}, the mean ${w.mean.toFixed(3)} of the figure's radius`);
    assert.ok(w.turned < (book ? 0.012 : bottle ? 0.03 : 0.005), `${s} (${o.pl.kind}): ${(100 * w.turned).toFixed(2)} % of the sheet's area turns over on the way`);
    // it lies still while it comes up, and ends as the folded sheet
    assert.ok([0, 0.1, 0.2].every((x) => leadLook(o.pl, x).shape === 0) && leadLook(o.pl, 0.28).guest === 1, s);
    const { S, pl } = o;
    mapLead(S, pl, 1);
    const end = Float32Array.from(S.pos);
    mapUnfold(S, 1);
    let off = 0;
    for (let i = 0; i < end.length; i++) off = Math.max(off, Math.abs(end[i] - S.pos[i]));
    assert.ok(off < 1e-6, `${s}: the leg ends in the folded sheet (${off})`);
  }
});

/** The lines that go round each end of a tube or of a ball with necks, its mirrors and waists: the least of how wide they are on the way, over how wide at its narrower end. */
const narrowest = (o, steps = 12) => {
  const { S, pl } = o, lines = S.edges.filter((e) => e.mirror || e.open), wide = [];
  for (let i = 0; i <= steps; i++) {
    mapLead(S, pl, placeAt(pl, i / steps));
    wide.push(lines.map((e) => { let w = 0; const n = e.out.length / 3, at = (j) => [e.out[3 * j], e.out[3 * j + 1], e.out[3 * j + 2]]; for (let a = 0; a < n; a += 3) for (let b = a + 3; b < n; b += 3) w = Math.max(w, len(sub(at(a), at(b)))); return w * pl.sc; }));
  }
  mapUnfold(S, 1);
  return Math.min(...lines.map((_, j) => Math.min(...wide.map((w) => w[j])) / Math.min(wide[0][j], wide[steps][j])));
};

test('an end that has to turn does not draw together on its way: it keeps six tenths of its width, and goes round where it starts turned further', () => {
  const ringed = (o) => ['tube', 'necks'].includes(o.pl.kind);
  let n = 0;
  for (const s of MOVING) { const o = keptSurface(s); if (!ringed(o)) continue; n++; const w = narrowest(o); assert.ok(w > 0.6, `${s} (${o.pl.kind}): an end draws together to ${w.toFixed(2)} of its width`); }
  assert.ok(n > 25, `ends that go round: ${n}`);
});

test('with the Twist and the Length of a cut moved: still no plain fade, the sheet on the figure as it stands then, and no end drawn together', () => {
  // (the Twist turns one end of a tube, or a crown, up to half a turn either way: past a third of a turn these began with
  //  a fade of two shapes, or were wrung through themselves)
  for (const s of ['*2*2', '*22*3', '*2i*', '*i*i', '*2i*i', '22*2', '22*i', '22*ii', '2f*i']) for (const [twist, longer] of [[0.12, 0], [0.25, -1.2], [0.37, 1.6], [0.5, 0], [-0.25, 0], [-0.37, 0]]) {
    const o = slidTo(s, twist, longer), name = `${s}, Twist ${twist}${longer ? `, Length ${longer > 0 ? '+' : ''}${longer}` : ''}`;
    assert.ok(!plainFade(o.pl) && o.pl.sets, `${name}: the sheet fades in beside the page's figure`);
    const { off, bare } = startOnFigure(o, 300), w = wayOf(o), thin = narrowest(o);
    assert.ok(off < (o.pl.kind === 'necks' ? 0.05 : 0.02) && bare < 0.04, `${name}: off the figure by ${off.toFixed(4)}, bare by ${bare.toFixed(4)}`);
    assert.ok(w.turned < 0.01, `${name}: ${(100 * w.turned).toFixed(2)} % of the sheet's area turns over on the way`);
    assert.ok(thin > 0.55, `${name}: an end draws together to ${thin.toFixed(2)} of its width`);
  }
});

// ---- by the kind of the figure -------------------------------------------------------------------------------------------

/** The points of an edge, or of any line, at their start, in the world. */
const lineAt = ({ S, pl }, e) => { mapLead(S, pl, 0); const out = []; for (let i = 0; i < e.out.length; i += 3) out.push(pl.toWorld([e.out[i], e.out[i + 1], e.out[i + 2]])); return out; };
/** Where a world point is on a plate: [u, v, height] from its middle. */
const onPlate = (p, w) => [-(w[0] - p.c[0]), w[2] - p.c[2], w[1] - p.c[1]];

/**
 * The line that the two leaves of a ball's closed sheet join along, at the start, from the ball's middle: how far out of the
 * picture's plane it is (the sine of the angle) at each angle round it. A: the sheet's points there (sheetAt).
 */
const joinOf = (S, A, ball) => {
  const L = [];
  for (let v = 0; v < S.n; v++) if (Math.abs(S.pos[3 * v + 2]) < 1e-6) { const d = unit([A[3 * v] - ball.c[0], A[3 * v + 1] - ball.c[1], A[3 * v + 2] - ball.c[2]]); L.push([Math.atan2(d[2], d[0]), d[1]]); }
  L.sort((a, b) => a[0] - b[0]);
  return (az) => { const i = L.findIndex((q) => q[0] >= az), a = L[(i < 0 ? L.length : i) - 1] || L[L.length - 1], b = L[i < 0 ? 0 : i], w = b[0] > a[0] ? (az - a[0]) / (b[0] - a[0]) : 0.5; return a[1] + w * (b[1] - a[1]); };
};

test('a ball: the leaf toward the eye starts on the half toward the eye, the one behind on the other', () => {
  let n = 0;
  for (const s of MOVING) {
    const o = keptSurface(s), ps = o.fig.pose, ball = ps.pieces[0], { S, pl } = o;
    // (a crown's neck may be wrung, so that its points come to the sheet's corners: there a leaf goes round to the other half)
    if (ps.pieces.length !== 1 || ball.shape || (ps.tubes || []).length || !['morph', 'necks', 'spindle'].includes(pl.kind) || ball.ends.some((e) => e.kind === 'crown')) continue;
    n++;
    const A = sheetAt(o, 0), side = S.sides;
    // (of more than ten points every other one stands before the picture's plane and the next behind it, 222222222222: the
    //  leaves join along a line that goes with them, and each keeps to its own side of it)
    const line = ball.ends.some((e) => Math.abs(e.dir[1]) > 1e-3) ? joinOf(S, A, ball) : null;
    let wrong = 0;
    for (let v = 0; v < S.n; v++) {
      const z = S.pos[3 * v + 2], sd = side && side.has(S.M.cell[v]) ? side.get(S.M.cell[v]) : Math.abs(z) > 1e-3 ? Math.sign(z) : 0, d = [0, 1, 2].map((i) => A[3 * v + i] - ball.c[i]);
      if (sd * (d[1] - (line ? line(Math.atan2(d[2], d[0])) * len(d) : 0)) < -1e-5 * ball.R) wrong++;
    }
    assert.equal(wrong, 0, `${s}: ${wrong} points start on the other half`);
  }
  assert.ok(n > 40, `balls: ${n}`);
});

test('a mirror starts on the figure\'s: along a plate\'s rim from corner to corner, round a tube\'s rim, round a crown\'s cup', () => {
  let plates = 0, tubes = 0, crowns = 0;
  for (const s of MOVING) {
    const o = keptSurface(s), { S, fig, pl } = o, p = fig.pose.pieces[0], mirrors = S.edges.filter((e) => e.mirror);
    if (p.shape === 'plate' && !p.plate.round) {
      // the page's own red rails: the sheet's mirrors within them, to the rail's own thickness
      plates++;
      const X = buildExtendedMesh({ pieces: [p] }), V = X.verts, rail = (v) => V[12 * v + 11] === 3 && V[12 * v + 10] === 0, P = [], T = [];
      for (let v = 0; v < V.length / 12; v++) P.push(V[12 * v], V[12 * v + 1], V[12 * v + 2]);
      for (let i = 0; i < X.idx.length; i += 3) if (rail(X.idx[i])) T.push(X.idx[i], X.idx[i + 1], X.idx[i + 2]);
      const off = nearestOf(P, T, 0.1);
      for (const e of mirrors) { const W = lineAt(o, e); for (let i = 0; i < W.length; i += 4) { const d = off(...W[i]); assert.ok(d < 0.05, `${s}: a mirror starts ${d.toFixed(4)} off the plate's`); } }
    } else if (p.shape === 'tube' && p.tube.variant === 'annulus') {
      tubes++;
      const X = buildExtendedMesh({ pieces: [p] }), V = X.verts, rail = (v) => V[12 * v + 11] === 3 && V[12 * v + 10] === 0, P = [], T = [];
      for (let v = 0; v < V.length / 12; v++) P.push(V[12 * v], V[12 * v + 1], V[12 * v + 2]);
      for (let i = 0; i < X.idx.length; i += 3) if (rail(X.idx[i])) T.push(X.idx[i], X.idx[i + 1], X.idx[i + 2]);
      const off = nearestOf(P, T, 0.1);
      for (const e of mirrors) { const W = lineAt(o, e); for (let i = 0; i < W.length; i += 4) { const d = off(...W[i]); assert.ok(d < 0.05, `${s}: a mirror starts ${d.toFixed(4)} off the tube's rim`); } }
    } else if ((p.ends || []).some((e) => e.kind === 'crown')) {
      // the rim of the cup, and up either side of its open ends
      for (const e of p.ends.filter((x) => x.kind === 'crown')) {
        crowns++;
        const cup = cupOf(p, e), { rim } = cup, P = [], T = [], run = (pts) => pts.forEach((q, i) => { P.push(...q); if (i) T.push(P.length / 3 - 2, P.length / 3 - 1, P.length / 3 - 1); });
        for (let i = 0; i < rim.k; i++) {
          const a = rim.mid(i) + (rim.far[i] ? rim.wide[i] : 0), b = rim.mid(i + 1) - (rim.far[(i + 1) % rim.k] ? rim.wide[i] : 0);
          run(Array.from({ length: 241 }, (_, j) => cup.at(1, a + ((b - a) * j) / 240)));
          if (rim.far[i]) for (const x of [-1, 1]) run(endRows(rim.half[i]).map((w) => cup.past(i, w.up / Math.hypot(1, cup.lean), x * w.half)));
        }
        const off = nearestOf(P, T, 0.1);
        for (const m of mirrors) {
          const W = lineAt(o, m), near = W.filter((w) => dot(sub(w, p.c), e.dir) > 0.6 * len(sub(w, p.c)));
          for (const w of near) { const d = off(...w); assert.ok(d < 2e-3, `${s}: a mirror starts ${d.toFixed(4)} off the cup's rim`); }
        }
      }
    }
    mapUnfold(S, 1);
  }
  assert.ok(plates > 30 && tubes > 8 && crowns > 6, `plates ${plates}, tubes ${tubes}, crowns ${crowns}`);
});

test('a plate with half funnels: every waist starts on a mouth of the plate, and its collar covers the skirt, out to its edge', () => {
  for (const s of ['*|*|*', '*|*|*|*']) {
    const o = keptSurface(s), { S, fig } = o, p = fig.pose.pieces[0], face = plateFace(fig.pose, p, frame), A = sheetAt(o, 0), q = [0, 0, 0];
    assert.equal(face.skirts.length, (p.plate.halfFunnels || []).length, s);
    const waists = S.edges.filter((e) => e.open);
    assert.equal(waists.length, face.skirts.length, `${s}: a waist for each mouth`);
    const taken = new Set();
    for (const e of waists) {
      const W = lineAt(o, e).map((w) => onPlate(p, w)), i = face.skirts.findIndex((sk) => W.every((w) => { let d = Infinity; for (let k = 0; k <= 200; k++) { sk(k / 200, 0, q); d = Math.min(d, Math.hypot(w[0] - q[0], w[1] - q[1])); } return d < 0.01; }));
      assert.ok(i >= 0, `${s}: a waist starts on no mouth`);
      taken.add(i);
    }
    assert.equal(taken.size, waists.length, `${s}: one mouth each`);
    // the collar's outer rim on the skirt's
    const out = face.skirts.map(() => 0);
    let rim = 0;
    for (let v = 0; v < S.n; v++) {
      if (!(S.M.fade[v] > 0.999)) continue;
      rim++;
      const w = onPlate(p, [A[3 * v], A[3 * v + 1], A[3 * v + 2]]);
      let d = Infinity, at = -1;
      face.skirts.forEach((sk, i) => { for (let k = 0; k <= 200; k++) { sk(k / 200, 1, q); const x = Math.hypot(w[0] - q[0], w[1] - q[1], w[2] - q[2]); if (x < d) { d = x; at = i; } } });
      assert.ok(d < 0.01, `${s}: the collar's rim starts ${d.toFixed(4)} off the skirt's`);
      out[at]++;
    }
    assert.ok(rim > 20 && out.every((x) => x > 5), `${s}: every skirt's rim is met (${out})`);
    mapUnfold(S, 1);
  }
});

test('the Klein bottle: the sheet closes along the two pinched lines of the page\'s caps, whole', () => {
  const o = keptSurface('xx'), { S, fig } = o, ball = fig.pose.pieces[0], A = sheetAt(o, 0), caps = ball.ends, toSheet = nearestOf(A, S.M.tri);
  assert.equal(caps.length, 2);
  for (const e of caps) for (let i = 0; i <= 40; i++) {
    // (the line runs along the cap's axis, from ball.R + H − k to + k: emitCrosscap)
    const h = ball.R + e.H + e.k * (i / 20 - 1), d = toSheet(...[0, 1, 2].map((j) => ball.c[j] + h * e.dir[j]));
    assert.ok(d < 0.015 * ball.R, `a point of a cap's line is ${d.toFixed(4)} from the sheet`);
  }
  // the two caps share the ball evenly
  let right = 0;
  for (let v = 0; v < S.n; v++) if (A[3 * v] < ball.c[0]) right++;
  assert.ok(right > 0.4 * S.n && right < 0.6 * S.n, `half of the points on either side (${right} of ${S.n})`);
});

test('a corner at infinity: the sheet\'s needle goes up the horn to its end, its two sides on the horn\'s two edges', () => {
  let n = 0;
  for (const s of MOVING) {
    const o = keptSurface(s), p = o.fig.pose.pieces[0], horns = (p.shape === 'plate' && p.plate.horns) || [];
    if (!horns.length || o.pl.exact || !o.S.hyp) continue;
    // (the sheet as it is seen from over the plate)
    const { S } = o, A = sheetAt(o, 0), P = [];
    for (let v = 0; v < S.n; v++) { const w = onPlate(p, [A[3 * v], A[3 * v + 1], A[3 * v + 2]]); P.push(w[0], w[1], 0); }
    const near = nearestOf(P, S.M.tri, 0.1);
    for (const h of horns) {
      n++;
      // at the horn's end, and half way up either edge, there is sheet
      const rows = h.rows, end = rows[rows.length - 1], mid = rows[rows.length >> 1];
      for (const [name, q] of [['its end', [(end.a[0] + end.b[0]) / 2, (end.a[1] + end.b[1]) / 2]], ['one edge', mid.a], ['the other edge', mid.b]]) {
        const d = near(q[0], q[1], 0);
        assert.ok(d < 0.01, `${s}: the sheet is ${d.toFixed(3)} from ${name} of a horn`);
      }
    }
  }
  assert.ok(n > 25, `horns: ${n}`);
});

// ---- what the starts are made of --------------------------------------------------------------------------------------------

test('the inside laid out from a rim: points that stay where they are stay, a ring that bows in too, and nothing is thrown outside', () => {
  // (a ring with a bay: the weight of a place seen from behind is below 0. Held above 0 it threw the points of ∗∞∞∞∞∞∞
  //  outside the figure by half its radius)
  const ring = [];
  for (let i = 0; i < 90; i++) { const a = (2 * Math.PI * i) / 90, r = 0.6 * (1 - 0.35 * Math.exp(-40 * (1 - Math.cos(a)))); ring.push([r * Math.cos(a), r * Math.sin(a), r * Math.cos(a), r * Math.sin(a)]); }
  const at = evenWithin(ring), q = [0, 0];
  for (let i = 0; i < 400; i++) {
    const a = i * 2.4, r = 0.6 * Math.sqrt(i / 400) * 0.97, k = 1 - 0.35 * Math.exp(-40 * (1 - Math.cos(a)));
    if (r > 0.96 * 0.6 * k) continue;
    const x = r * Math.cos(a), y = r * Math.sin(a), w = 1 / Math.sqrt(1 - x * x - y * y);
    at([x * w, y * w, w], q);
    assert.ok(Math.hypot(q[0] - x, q[1] - y) < 1e-9, `(${x}, ${y}) went to (${q})`);
  }
  // a cell's sides carried onto a circle, the mouth of the needle at each corner at infinity to one place of it: every
  // point of the cell lands within it
  const { S } = keptSurface('*iiii'), cell = cellOf(S.hyp), all = cell.sides.length, needles = cell.needlesOn({ side: 0, sides: all }), at1 = { P: [0, 0, 0], Q: [0, 0, 0], f: 0 };
  const round = (x, o) => { const a = (2 * Math.PI * x) / all; o[0] = Math.cos(a); o[1] = Math.sin(a); };
  const even = evenWithin(ringOf(cell.sides, (sd, dth, o) => round(cell.sides.indexOf(sd) + shareAt(sd, dth), o), needles, (nd, w, o) => round(nd.j, o)));
  let far = 0, tried = 0;
  for (let v = 0; v < S.n; v++) {
    paperOf(S.M.xy[2 * v], S.M.xy[2 * v + 1], 0, at1);
    if (needles.some((nd) => inNeedle(nd, at1).t < 1)) continue;              // (within a needle the starts go by the needle)
    even(at1.P, q); far = Math.max(far, Math.hypot(q[0], q[1])); tried++;
  }
  assert.equal(needles.length, 4);
  assert.ok(tried > 1000 && far > 0.8 && far < 1 + 1e-6, `the farthest of ${tried} at ${far}`);
});

test('a point on the paper\'s rim, as a corner at infinity can be to the last digit, has a place: far out that way, and at the end of its needle', () => {
  // (∞5∗23's is 1, 1.1e-15 on the disc: its one point had no number for a start, and two triangles of the needle's tip went with it)
  for (const [x, y] of [[1, 0], [1, 1.1e-15], [-0.6, 0.8], [0, -1.0000000000000002]]) {
    const at = paperOf(x, y, 0, { P: [0, 0, 0], Q: [0, 0, 0], f: 0 }), near = paperOf(x * (1 - 1e-9), y * (1 - 1e-9), 0, { P: [0, 0, 0], Q: [0, 0, 0], f: 0 });
    assert.ok(at.P.every(Number.isFinite) && at.P[2] > 1e7, `${x}, ${y}: ${at.P}`);
    for (const i of [0, 1]) assert.ok(Math.abs(at.P[i] / at.P[2] - near.P[i] / near.P[2]) < 1e-6, `${x}, ${y}: not where its neighbours go`);
    assert.equal(inNeedle({ n1: [0, 1, 0], n2: [0, -1, 0], mouth: 0.6 }, at).t, 0, 'the end of the needle');
  }
});

test('a point turned round an axle: right-handed, the axle itself still, and back again', () => {
  const at = (p, axle, a) => turnAbout(axle, a, p.slice());
  const near3 = (a, b) => assert.ok(len(sub(a, b)) < 1e-12, `${a} is not ${b}`);
  near3(at([1, 0, 0], { o: [0, 0, 0], d: [0, 0, 1] }, Math.PI / 2), [0, 1, 0]);
  near3(at([3, 2, 5], { o: [2, 2, 0], d: [0, 0, 1] }, Math.PI), [1, 2, 5]);
  const axle = { o: [0.3, -1, 2], d: [2 / 3, 1 / 3, 2 / 3] };
  near3(at([0.3 + 2, -1 + 1, 2 + 2], axle, 1.1), [2.3, 0, 4]);
  near3(at(at([1, 2, 3], axle, 0.7), axle, -0.7), [1, 2, 3]);
});

test('the corners of a mirror on the marks of a rim: by their orders, by the least turn, or not at all', () => {
  const mk = (list) => list.map((order, i) => ({ turn: (2 * Math.PI * (i + 0.5)) / list.length, order }));
  assert.equal(turnOnto([], []), 0);
  assert.equal(turnOnto(mk([2]), mk([3])), null);
  assert.equal(turnOnto(mk([2, 3]), mk([2, 3])), 0);
  assert.ok(Math.abs(Math.abs(turnOnto(mk([2, 3]), mk([3, 2]))) - Math.PI) < 1e-12);
  assert.ok(Math.abs(turnOnto(mk([2, 2, 3]), mk([3, 2, 2])) - (2 * Math.PI) / 3) < 1e-12 || Math.abs(turnOnto(mk([2, 2, 3]), mk([3, 2, 2])) + (4 * Math.PI) / 3) < 1e-12);
  assert.equal(turnOnto(mk([2, 3, 4]), mk([2, 4, 3])), null, 'the other way round');
});
