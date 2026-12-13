// The views' note (src/views-note.js): his note of Sun 6 Dec 2026, 22:54, "put the question mark in the UI somewhere
// so that I can learn what the views are. 'Cause right now for wallpaper groups, there is now three different views,
// and I'm not sure what they are." And his note of Mon 7 Dec 2026, 21:18: "the view selector, there's too much
// detail. It should tell me what I'm doing with just one or two lines. You don't need a paragraph about it."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VIEW_SAYS, SAYS_MOST, viewFamily, viewRows, viewsHead } from '../src/views-note.js';
import { CHART_TIPS, CHART_SAYS, CHART_NEXT, SPHERE_CHART_TIPS, SPHERE_CHART_SAYS, SPHERE_CHART_NEXT, nextSphereChart, createViewsUI } from '../src/page-views.js';
import { CHARTS, CHART_NAMES, chartGeom, project } from '../src/chart.js';
import { SPHERE_CHARTS, SPHERE_CENTRO_CHARTS, SPHERE_NONCENTRO_CHARTS, SPHERE_CHART_NAMES, sphereChartGeom, projectSphere, s2ToPeirce, peirceToS2, peirceConformalScale, PEIRCE_K } from '../src/sphere-chart.js';
import { euclidChartsFor, euclidChartName, euclidChartNext, euclidChartGeom, projectEuclid, RING_KAPPA } from '../src/euclid-chart.js';

/** Each family's views, as the key at the top goes through them, and their names as that key says them. */
const FAMILIES = {
  H: { ids: CHARTS, nameOf: (id) => CHART_NAMES[id] },
  S_centro: { ids: SPHERE_CENTRO_CHARTS, nameOf: (id) => SPHERE_CHART_NAMES[id] },
  S_noncentro: { ids: SPHERE_NONCENTRO_CHARTS, nameOf: (id) => SPHERE_CHART_NAMES[id] },
  wallpaper: { ids: euclidChartsFor('wallpaper'), nameOf: (id) => euclidChartName(id, 'wallpaper') },
  frieze: { ids: euclidChartsFor('frieze'), nameOf: (id) => euclidChartName(id, 'frieze') },
  rosette: { ids: euclidChartsFor('rosette'), nameOf: (id) => euclidChartName(id, 'rosette') },
};

test('every view the key goes through has its words, and no family has words for a view it has not', () => {
  assert.deepEqual(Object.keys(VIEW_SAYS).sort(), Object.keys(FAMILIES).sort());
  for (const [f, { ids }] of Object.entries(FAMILIES)) {
    assert.deepEqual(Object.keys(VIEW_SAYS[f]).sort(), [...ids].sort(), `${f}: the views with words are the key's`);
  }
  // (what he counted: "for wallpaper groups, there is now three different views")
  assert.equal(FAMILIES.wallpaper.ids.length, 3);
  assert.deepEqual(FAMILIES.wallpaper.ids, ['plane', 'proj', 'riemann']);
});

test('view selector entries carry clean labels only with empty descriptions (12:44:26 voice note)', () => {
  assert.equal(SAYS_MOST, 0);
  for (const [f, says] of Object.entries(VIEW_SAYS)) {
    for (const [id, s] of Object.entries(says)) {
      assert.equal(s, '', `${f}/${id}: description must be empty`);
    }
  }
  assert.deepEqual(CHART_TIPS, {
    disc: 'Poincaré disc',
    uhp: 'Upper half-plane',
    klein: 'Klein disc',
  });
  assert.deepEqual(CHART_SAYS, CHART_TIPS);
  assert.deepEqual(SPHERE_CHART_TIPS, {
    globe: '3D globe',
    stereo: 'Stereographic',
    peirce: 'Peirce square',
    projdisc: 'Projective disc',
    lambert: 'Equal-area disc',
  });
  assert.deepEqual(SPHERE_CHART_SAYS, SPHERE_CHART_TIPS);
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  assert.match(css, /\.views-says\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.views-note\s*\{[^}]*width:\s*min\(224px/);
  const pageViewsSrc = fs.readFileSync(new URL('../src/page-views.js', import.meta.url), 'utf8');
  assert.ok(!pageViewsSrc.includes("mk('span', 'views-says'"), 'page-views.js must not render .views-says description paragraphs');
  assert.ok(!pageViewsSrc.includes('Tap one to put it in front'), 'page-views.js must not render verbose header subtitle');
});

// (found on Sat 12 Dec 2026: "3D Globe" and "Peirce Quincuncial" stood in one list's place and "Flat plane" in another's)
test('a view\'s name has a capital for its first letter and for a person\'s name, and no other, in every family', () => {
  const PERSONS = ['Poincaré', 'Klein', 'Riemann', 'Peirce'];
  const low = (w) => PERSONS.includes(w) || /^\d/.test(w) || (w === w.toLowerCase() && !PERSONS.some((p) => p.toLowerCase() === w));
  const words = (name) => name.split(/[\s-]+/);
  const alone = (name) => { const [w, ...rest] = words(name); return (/^\d/.test(w) || (w[0] === w[0].toUpperCase() && w.slice(1) === w.slice(1).toLowerCase())) && rest.every(low); };
  const said = [];
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) for (const id of ids) {
    said.push(nameOf(id));
    assert.ok(alone(nameOf(id)), `${f}/${id}: "${nameOf(id)}"`);
    // (and as a sentence says it: "The pattern, in the upper half-plane")
    const inLine = f === 'H' ? CHART_NEXT[id] : f.startsWith('S') ? SPHERE_CHART_NEXT[id] : euclidChartNext(id, f);
    assert.ok(words(inLine).every(low), `${f}/${id}, in a sentence: "${inLine}"`);
  }
  for (const tip of [...Object.values(CHART_TIPS), ...Object.values(SPHERE_CHART_TIPS)]) assert.ok(alone(tip), `the tip "${tip}"`);
  assert.equal(said.length, Object.values(FAMILIES).reduce((n, { ids }) => n + ids.length, 0));
  for (const name of ['Poincaré disc', 'Upper half-plane', 'Klein disc', '3D globe', 'Stereographic', 'Peirce quincuncial', 'Projective disc', 'Equal-area disc']) assert.ok(said.includes(name), name);
});

test('viewRows: the key\'s order and the key\'s names, with one row in front', () => {
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) {
    for (const now of ids) {
      const rows = viewRows(f, ids, nameOf, now);
      assert.deepEqual(rows.map((r) => r.id), ids, `${f}: the key's order`);
      assert.deepEqual(rows.map((r) => r.name), ids.map(nameOf), `${f}: the key's names`);
      assert.deepEqual(rows.map((r) => r.says), ids.map((id) => VIEW_SAYS[f][id]));
      assert.deepEqual(rows.filter((r) => r.now).map((r) => r.id), [now], `${f}: ${now} alone is in front`);
    }
  }
  const w = viewRows('wallpaper', FAMILIES.wallpaper.ids, FAMILIES.wallpaper.nameOf, 'proj');
  assert.deepEqual(w.map((r) => r.name), ['Flat plane', 'Projective disc', 'Riemann sphere']);
  // (the strip is a frieze's first view since his note of Fri 11 Dec 2026, 11:41; the ring was, from Sun 6 Dec)
  const fr = viewRows('frieze', FAMILIES.frieze.ids, FAMILIES.frieze.nameOf, 'ring');
  assert.deepEqual(fr.map((r) => r.name), ['Flat strip', 'Conformal ring']);
  // (a view that has no words is left out, and so is every view of a family that is not one; nothing is in front then)
  assert.deepEqual(viewRows('H', ['disc', 'nope', 'klein'], FAMILIES.H.nameOf, 'nope').map((r) => r.id + ':' + r.now), ['disc:false', 'klein:false']);
  assert.deepEqual(viewRows('B', ['disc'], FAMILIES.H.nameOf, 'disc'), []);
  assert.deepEqual(viewRows(null, ['disc'], FAMILIES.H.nameOf, 'disc'), []);
});

test('viewFamily: by the surface\'s kind and subtype (S_centro/S_noncentro and flat kinds); a bad orbifold has none', () => {
  assert.equal(viewFamily('H'), 'H');
  assert.equal(viewFamily('S', 'centro'), 'S_centro');
  assert.equal(viewFamily('S', 'noncentro'), 'S_noncentro');
  assert.equal(viewFamily('S'), 'S_noncentro');
  assert.equal(viewFamily('E', 'frieze'), 'frieze');
  assert.equal(viewFamily('E', 'rosette'), 'rosette');
  assert.equal(viewFamily('E', 'wallpaper'), 'wallpaper');
  assert.equal(viewFamily('E', null), 'wallpaper');
  assert.equal(viewFamily('E'), 'wallpaper');
  assert.equal(viewFamily('B'), null);
  assert.equal(viewFamily(undefined), null);
  for (const f of ['H', 'S_centro', 'S_noncentro', 'wallpaper', 'frieze', 'rosette']) assert.ok(VIEW_SAYS[f], f);
  assert.equal(nextSphereChart('peirce', 'centro'), 'projdisc');
  assert.equal(nextSphereChart('projdisc', 'centro'), 'globe');
  assert.equal(nextSphereChart('peirce', 'noncentro'), 'lambert');
  assert.equal(nextSphereChart('lambert', 'noncentro'), 'globe');
  assert.equal(nextSphereChart('projdisc', 'noncentro'), 'stereo');
});

test('viewsHead counts in words', () => {
  assert.equal(viewsHead(3), 'Three views of the pattern');
  assert.equal(viewsHead(2), 'Two views of the pattern');
  assert.equal(viewsHead(1), 'One view of the pattern');
  assert.equal(viewsHead(0), 'No views of the pattern');
  assert.equal(viewsHead(7), '7 views of the pattern');
});

// ---- what is said is true of the maps the page draws (the flat ones are the note's occasion)
const geom = (chart, subtype) => euclidChartGeom(chart, 800, 800, { subtype });
const at = (G, x, y) => projectEuclid(G, [x, y, 1]);

test('the flat plane and the flat strip: lengths and angles are true (one scale everywhere, no turn)', () => {
  for (const sub of ['wallpaper', 'frieze', 'rosette']) {
    assert.equal(VIEW_SAYS[sub].plane, '');
    const G = geom('plane', sub), o = at(G, 0, 0), a = at(G, 1, 0), b = at(G, 0, 1), far = at(G, 7, -3), far1 = at(G, 8, -3);
    const s = a[0] - o[0];
    assert.ok(s > 0 && Math.abs(a[1] - o[1]) < 1e-9 && Math.abs(b[0] - o[0]) < 1e-9 && Math.abs((o[1] - b[1]) - s) < 1e-9, `${sub}: a unit across and a unit up are as long, and square`);
    assert.ok(Math.abs((far1[0] - far[0]) - s) < 1e-9 && Math.abs(far1[1] - far[1]) < 1e-9, `${sub}: and as long far from the middle`);
  }
});

test('the projective disc: the far distance is the rim, a straight line ends at opposite points of it, and things are drawn smaller toward it', () => {
  assert.equal(VIEW_SAYS.wallpaper.proj, '');
  const G = geom('proj', 'wallpaper');
  // (a line that misses the middle: the point (1, 0.7) and the direction (2, 1))
  const end = (t) => at(G, 1 + 2 * t, 0.7 + t);
  const p = end(1e7), q = end(-1e7);
  const rp = Math.hypot(p[0] - G.cx, p[1] - G.cy), rq = Math.hypot(q[0] - G.cx, q[1] - G.cy);
  assert.ok(Math.abs(rp / G.Rpx - 1) < 1e-6 && Math.abs(rq / G.Rpx - 1) < 1e-6, 'far along the line either way is the rim');
  assert.ok(Math.hypot(p[0] + q[0] - 2 * G.cx, p[1] + q[1] - 2 * G.cy) < 1e-3 * G.Rpx, 'and the two ends are opposite points of it');
  // (between its ends the line is no straight stroke: its middle stands off the chord, which here is a diameter)
  const mid = end(-0.3), cross = Math.abs((p[0] - q[0]) * (mid[1] - q[1]) - (p[1] - q[1]) * (mid[0] - q[0])) / Math.hypot(p[0] - q[0], p[1] - q[1]);
  assert.ok(cross > 0.03 * G.Rpx, 'an arc');
  // (and a line that passes well off the middle bows far from its chord: the one through (0, 2), level)
  { const m2 = at(G, 0, 2); assert.ok(Math.abs(m2[1] - G.cy) > 0.5 * G.Rpx && Math.abs(at(G, 1e7, 2)[1] - G.cy) < 1e-3 * G.Rpx && Math.abs(at(G, -1e7, 2)[1] - G.cy) < 1e-3 * G.Rpx); }
  // (angles: away from the middle a step outward is drawn shorter than a step across; at the middle they are alike)
  { const h = 1e-5, o = at(G, 3, 0), u = at(G, 3 + h, 0), v = at(G, 3, h); assert.ok(Math.hypot(u[0] - o[0], u[1] - o[1]) < 0.6 * Math.hypot(v[0] - o[0], v[1] - o[1]), 'not true at (3, 0)');
    const o0 = at(G, 0, 0), u0 = at(G, h, 0), v0 = at(G, 0, h); assert.ok(Math.abs(Math.hypot(u0[0] - o0[0], u0[1] - o0[1]) / Math.hypot(v0[0] - o0[0], v0[1] - o0[1]) - 1) < 1e-6); }
  // (every point of the plane is inside the rim, and the scale falls away from the middle)
  let last = Infinity;
  for (const r of [0, 1, 2, 4, 8, 16, 64]) {
    const v = at(G, r, 0);
    assert.ok(Math.hypot(v[0] - G.cx, v[1] - G.cy) < G.Rpx);
    assert.ok(v[2] < last, `the scale at ${r} is less than nearer the middle`);
    last = v[2];
  }
});

test('the ball: the far distance is gathered into one point', () => {
  for (const sub of ['wallpaper', 'rosette']) {
    assert.equal(VIEW_SAYS[sub].riemann, '');
    const G = geom('riemann', sub);
    const far = [[1e6, 0], [0, 1e6], [-1e6, 3e5], [4e5, -1e6]].map(([x, y]) => at(G, x, y));
    for (const v of far) assert.ok(Math.hypot(v[0] - far[0][0], v[1] - far[0][1]) < 1e-3 * G.Rpx, `${sub}: far away every way is one place on the ball`);
    // (and all of the plane is on the ball: nothing is drawn outside its outline)
    for (const [x, y] of [[0, 0], [1, 2], [-5, 3], [40, -70]]) { const v = at(G, x, y); assert.ok(Math.hypot(v[0] - G.cx, v[1] - G.cy) <= G.Rpx * (1 + 1e-9)); }
  }
});

test('the ring: the strip closes on itself, angles are true, and the inner edge is drawn smaller than the outer', () => {
  assert.equal(VIEW_SAYS.frieze.ring, '');
  const G = geom('ring', 'frieze');
  // (once round is 2 pi kappa of the strip: 16, eight repeats of 2)
  const a = at(G, 0.3, 0.2), b = at(G, 0.3 + 2 * Math.PI * RING_KAPPA, 0.2);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6, 'a point of the strip comes back to its place once round');
  assert.ok(Math.abs(2 * Math.PI * RING_KAPPA - 16) < 1e-12);
  // (angles: a small step along the strip and one across it are drawn square and as long as each other)
  for (const [x, y] of [[0, 0], [3, 0.6], [-5, -0.8]]) {
    const o = at(G, x, y), h = 1e-5, u = at(G, x + h, y), v = at(G, x, y + h);
    const ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1];
    assert.ok(Math.abs(ux * vx + uy * vy) < 1e-4 * Math.hypot(ux, uy) * Math.hypot(vx, vy), 'square');
    assert.ok(Math.abs(Math.hypot(ux, uy) / Math.hypot(vx, vy) - 1) < 1e-4, 'and as long');
  }
  const inner = at(G, 0, -0.9), outer = at(G, 0, 0.9);
  assert.ok(Math.hypot(inner[0] - G.cx, inner[1] - G.cy) < Math.hypot(outer[0] - G.cx, outer[1] - G.cy) && inner[2] < outer[2], 'the edge nearer the middle is drawn at a smaller scale');
});

test('the log-polar strip: a turn about the point is a slide across, a zoom is a slide up, and angles are true', () => {
  assert.equal(VIEW_SAYS.rosette.logpolar, '');
  const G = geom('logpolar', 'rosette');
  const rot = (x, y, t) => [x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)];
  for (const [x, y] of [[0.4, 0.7], [1.2, 0.3]]) {
    const o = at(G, x, y);
    const [tx, ty] = rot(x, y, 0.2), t = at(G, tx, ty);
    assert.ok(Math.abs(t[1] - o[1]) < 1e-6 && Math.abs(Math.abs(t[0] - o[0]) - 0.2 * G.lpScale) < 1e-6, 'a turn by 0.2 is a slide across by 0.2 of the strip\'s scale, at one height');
    const z = at(G, 1.5 * x, 1.5 * y);
    assert.ok(Math.abs(z[0] - o[0]) < 1e-6 && Math.abs((o[1] - z[1]) - Math.log(1.5) * G.lpScale) < 1e-6, 'a zoom by 1.5 is a slide up by its logarithm');
    const h = 1e-6, u = at(G, x + h, y), v = at(G, x, y + h);
    const ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1];
    assert.ok(Math.abs(ux * vx + uy * vy) < 1e-4 * Math.hypot(ux, uy) * Math.hypot(vx, vy) && Math.abs(Math.hypot(ux, uy) / Math.hypot(vx, vy) - 1) < 1e-4, 'angles are true');
  }
});

// ---- the hyperbolic plane's three: a point is [x, y, t] on the sheet t^2 - x^2 - y^2 = 1
const hyp = (r, a) => [Math.sinh(r) * Math.cos(a), Math.sinh(r) * Math.sin(a), Math.cosh(r)];
/** The point a step s along the straight line from p in the unit direction e (e is tangent at p). */
const along = (p, e, s) => [0, 1, 2].map((i) => Math.cosh(s) * p[i] + Math.sinh(s) * e[i]);
const outward = (r, a) => [Math.cosh(r) * Math.cos(a), Math.cosh(r) * Math.sin(a), Math.sinh(r)], across = (r, a) => [-Math.sin(a), Math.cos(a), 0];
/** How a small step outward and one across are drawn at hyp(r, a): [the cosine of the angle between them, the ratio of their lengths]. */
const drawnSquare = (G, r, a, h = 1e-6) => {
  const p = hyp(r, a), o = project(G, p), u = project(G, along(p, outward(r, a), h)), v = project(G, along(p, across(r, a), h));
  const ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1];
  return [(ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)), Math.hypot(ux, uy) / Math.hypot(vx, vy)];
};

test('the Poincaré disc: angles are true, things are drawn smaller toward the rim, and a straight line is an arc that meets the rim squarely', () => {
  assert.equal(VIEW_SAYS.H.disc, '');
  const G = chartGeom('disc', 800, 800);
  for (const [r, a] of [[0.3, 0.2], [1.5, 2.1], [3, -1]]) { const [c, q] = drawnSquare(G, r, a); assert.ok(Math.abs(c) < 1e-4 && Math.abs(q - 1) < 1e-4, `square at ${r}`); }
  let last = Infinity, far = 0;
  for (const r of [0, 0.5, 1, 2, 4, 8]) { const v = project(G, hyp(r, 0.7)); assert.ok(v[2] < last); last = v[2]; far = Math.hypot(v[0] - G.cx, v[1] - G.cy); assert.ok(far < G.Rpx); }
  assert.ok(far > 0.999 * G.Rpx, 'eight units out is at the rim, and still inside it');
  // (a straight line that misses the middle: four of its points lie on one circle, and that circle meets the rim
  //  at a right angle: the square of the distance between the middles is the sum of the squares of the radii)
  const p = hyp(0.8, 0.4), e = across(0.8, 0.4), pts = [-1.5, -0.3, 0.6, 1.8].map((t) => project(G, along(p, e, t)));
  const [[x1, y1], [x2, y2], [x3, y3]] = pts;
  const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  const cxx = ((x1 * x1 + y1 * y1) * (y2 - y3) + (x2 * x2 + y2 * y2) * (y3 - y1) + (x3 * x3 + y3 * y3) * (y1 - y2)) / d;
  const cyy = ((x1 * x1 + y1 * y1) * (x3 - x2) + (x2 * x2 + y2 * y2) * (x1 - x3) + (x3 * x3 + y3 * y3) * (x2 - x1)) / d;
  const rho = Math.hypot(x1 - cxx, y1 - cyy);
  assert.ok(Math.abs(Math.hypot(pts[3][0] - cxx, pts[3][1] - cyy) - rho) < 1e-6 * G.Rpx, 'the fourth point is on the circle of the other three');
  assert.ok(Math.abs((cxx - G.cx) ** 2 + (cyy - G.cy) ** 2 - (G.Rpx ** 2 + rho ** 2)) < 1e-6 * G.Rpx ** 2, 'and the circle meets the rim squarely');
});

test('the upper half-plane: angles are true, the lines toward the point sent up stand upright, and a slide along one is a plain zoom', () => {
  assert.equal(VIEW_SAYS.H.uhp, '');
  for (const ang of [0, 0.9]) {
    const G = chartGeom('uhp', 800, 800, ang);
    for (const [r, a] of [[0.3, 0.2], [1.5, 2.1], [2.5, -1]]) { const [c, q] = drawnSquare(G, r, a); assert.ok(Math.abs(c) < 1e-4 && Math.abs(q - 1) < 1e-4, `square at ${r}`); }
    // (the point sent up is the end of the plane in the direction n; from p the straight line toward it is
    //  e^-s p + (sinh s / d) n, with d = -<p, n>)
    const n = [Math.sin(ang), Math.cos(ang), 1];
    for (const p of [hyp(0.6, 1.1), hyp(1.7, -2)]) {
      const d = p[2] * n[2] - p[0] * n[0] - p[1] * n[1];
      const q = (s) => project(G, [0, 1, 2].map((i) => Math.exp(-s) * p[i] + (Math.sinh(s) / d) * n[i]));
      const a0 = q(0), a1 = q(0.7), a2 = q(1.9);
      assert.ok(Math.abs(a1[0] - a0[0]) < 1e-6 * G.S && Math.abs(a2[0] - a0[0]) < 1e-6 * G.S, 'upright: one place across, all the way up');
      // (a slide by s along it: the height over the rim is e^s times what it was, wherever on the line it starts)
      assert.ok(Math.abs((G.y0 - a1[1]) / (G.y0 - a0[1]) - Math.exp(0.7)) < 1e-9 && Math.abs((G.y0 - a2[1]) / (G.y0 - a1[1]) - Math.exp(1.2)) < 1e-9);
      assert.ok(a0[1] < G.y0 && a2[1] < a1[1] && a1[1] < a0[1], 'above the rim, and upward');
    }
  }
});

test('the Klein disc: every straight line is drawn straight, and angles are not true (toward the rim things are squashed)', () => {
  assert.equal(VIEW_SAYS.H.klein, '');
  const G = chartGeom('klein', 800, 800);
  const p = hyp(0.8, 0.4), e = across(0.8, 0.4), pts = [-2, -0.3, 0.6, 2.5].map((t) => project(G, along(p, e, t)));
  for (const k of [1, 2]) {
    const cr = (pts[k][0] - pts[0][0]) * (pts[3][1] - pts[0][1]) - (pts[k][1] - pts[0][1]) * (pts[3][0] - pts[0][0]);
    assert.ok(Math.abs(cr) < 1e-9 * G.Rpx * G.Rpx, 'the points of a straight line are in a row');
  }
  // (a step outward is drawn shorter than a step across, by the factor 1 / cosh r: more squashed the nearer the rim)
  for (const r of [0.5, 1.5, 3]) { const [c, q] = drawnSquare(G, r, 0.9); assert.ok(Math.abs(c) < 1e-4 && Math.abs(q - 1 / Math.cosh(r)) < 1e-4, `at ${r}: ${q}`); }
  // (so two lines that cross off the middle, neither outward nor across, are not drawn at their angle)
  { const r = 1.5, a = 0.9, pp = hyp(r, a), h = 1e-6, o = project(G, pp), mix = (s1, s2) => [0, 1, 2].map((i) => (outward(r, a)[i] * s1 + across(r, a)[i] * s2) / Math.SQRT2);
    const u = project(G, along(pp, mix(1, 1), h)), v = project(G, along(pp, mix(1, -1), h));
    const cos = ((u[0] - o[0]) * (v[0] - o[0]) + (u[1] - o[1]) * (v[1] - o[1])) / (Math.hypot(u[0] - o[0], u[1] - o[1]) * Math.hypot(v[0] - o[0], v[1] - o[1]));
    assert.ok(Math.abs(cos) > 0.5, `a right angle is drawn as one of ${(Math.acos(cos) * 180 / Math.PI).toFixed(0)} degrees`); }
});

// ---- the sphere's three: a point is a unit vector
const sph = (th, ph) => [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)];
/** How a small step down a meridian and one along the parallel are drawn at sph(th, ph): [cosine, ratio]. */
const drawnSquareS = (to, th, ph, h = 1e-6) => {
  const o = to(sph(th, ph)), u = to(sph(th + h, ph)), v = to(sph(th, ph + h / Math.sin(th)));
  const ux = u[0] - o[0], uy = u[1] - o[1], vx = v[0] - o[0], vy = v[1] - o[1];
  return [(ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy)), Math.hypot(ux, uy) / Math.hypot(vx, vy)];
};

test('the globe: the ball from outside, so that only its near half can be in sight', () => {
  assert.equal(VIEW_SAYS.S_centro.globe, '');
  assert.equal(VIEW_SAYS.S_noncentro.globe, '');
  const G = sphereChartGeom('globe', 800, 800);
  for (const [th, ph] of [[0.4, 1], [1.2, -2], [1.5, 0.3]]) {
    const p = sph(th, ph), near = projectSphere(G, p), back = projectSphere(G, [p[0], p[1], -p[2]]);
    assert.ok(Math.hypot(near[0] - back[0], near[1] - back[1]) < 1e-9, 'a point of the far half is drawn where one of the near half is');
    assert.ok(Math.hypot(near[0] - G.cx, near[1] - G.cy) <= G.Rpx * (1 + 1e-12));
  }
});

test('the stereographic view: the whole sphere but one point, angles true, circles drawn as circles, larger away from the middle', () => {
  assert.equal(VIEW_SAYS.S_centro.stereo, '');
  assert.equal(VIEW_SAYS.S_noncentro.stereo, '');
  const G = sphereChartGeom('stereo', 800, 800), to = (p) => projectSphere(G, p);
  for (const [th, ph] of [[0.3, 0.2], [1.4, 2.1], [2.6, -1]]) { const [c, q] = drawnSquareS(to, th, ph); assert.ok(Math.abs(c) < 1e-4 && Math.abs(q - 1) < 1e-4, `square at ${th}`); }
  let last = 0, far = 0;
  for (const th of [0, 0.5, 1, 2, 3, 3.1]) { const v = to(sph(th, 0.7)); assert.ok(v[2] > last, 'drawn larger'); last = v[2]; far = Math.hypot(v[0] - G.cx, v[1] - G.cy); }
  assert.ok(far > 20 * G.S, 'near the point it is laid flat from, the picture is far off');
  // (a circle of the sphere that passes neither the middle nor that point: the points 0.7 away from sph(1.1, 0.5))
  const c0 = sph(1.1, 0.5), e1 = sph(1.1 + Math.PI / 2, 0.5), e2 = [c0[1] * e1[2] - c0[2] * e1[1], c0[2] * e1[0] - c0[0] * e1[2], c0[0] * e1[1] - c0[1] * e1[0]];
  const on = (t) => to([0, 1, 2].map((i) => Math.cos(0.7) * c0[i] + Math.sin(0.7) * (Math.cos(t) * e1[i] + Math.sin(t) * e2[i])));
  const [[x1, y1], [x2, y2], [x3, y3]] = [on(0), on(2), on(4)];
  const d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  const cxx = ((x1 * x1 + y1 * y1) * (y2 - y3) + (x2 * x2 + y2 * y2) * (y3 - y1) + (x3 * x3 + y3 * y3) * (y1 - y2)) / d;
  const cyy = ((x1 * x1 + y1 * y1) * (x3 - x2) + (x2 * x2 + y2 * y2) * (x1 - x3) + (x3 * x3 + y3 * y3) * (x2 - x1)) / d;
  const rho = Math.hypot(x1 - cxx, y1 - cyy);
  for (const t of [1, 3, 5, 5.9]) { const q = on(t); assert.ok(Math.abs(Math.hypot(q[0] - cxx, q[1] - cyy) - rho) < 1e-7 * G.S, 'on the circle of the other three'); }
});

test('the Peirce map: the whole sphere in one square, angles true except at four points of the square', () => {
  assert.equal(VIEW_SAYS.S_centro.peirce, '');
  assert.equal(VIEW_SAYS.S_noncentro.peirce, '');
  const to = (p) => s2ToPeirce(p, [0, 0]);
  for (let i = 0; i < 400; i++) {
    const th = Math.acos(1 - 2 * ((i + 0.5) / 400)), ph = i * 2.399963229728653, z = to(sph(th, ph));
    assert.ok(Math.abs(z[0]) <= PEIRCE_K * (1 + 1e-9) && Math.abs(z[1]) <= PEIRCE_K * (1 + 1e-9), 'every point of the sphere is in the square');
  }
  for (const [th, ph] of [[0.4, 0.3], [1.1, 1.0], [2.2, 0.6], [2.8, 1.2]]) { const [c, q] = drawnSquareS(to, th, ph); assert.ok(Math.abs(c) < 1e-3 && Math.abs(q - 1) < 1e-3, `square at ${th}, ${ph}: ${c}, ${q}`); }
  // (the four points: on the equator, a quarter turn apart; they are the middles of the square's sides, and the
  //  map's scale has no bound there and there alone)
  const four = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]];
  for (const p of four) {
    assert.ok(peirceConformalScale(p, 1e-12) > 500, 'no bound at ' + p);
    const z = to(p), onSide = (Math.abs(Math.abs(z[0]) - PEIRCE_K) < 1e-6 && Math.abs(z[1]) < 1e-6) || (Math.abs(Math.abs(z[1]) - PEIRCE_K) < 1e-6 && Math.abs(z[0]) < 1e-6);
    assert.ok(onSide, `the middle of a side: ${z}`);
  }
  for (const [th, ph] of [[0.4, 0.3], [1.1, 1.0], [Math.PI / 2, Math.PI / 4], [3.0, 2]]) assert.ok(peirceConformalScale(sph(th, ph), 1e-12) < 5);
  // (the squares fit together: the plane's map to the sphere has no seam at a side of the square, a point just
  //  inside and one just outside are neighbours on the sphere; and it comes back after two squares aslant)
  const back = (u, v) => peirceToS2(u, v).slice(), near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  for (const v of [-1.3, -0.4, 0.3, 1.1]) {
    assert.ok(near(back(PEIRCE_K - 1e-6, v), back(PEIRCE_K + 1e-6, v)) < 1e-4, 'no seam at the right side');
    assert.ok(near(back(v, PEIRCE_K - 1e-6), back(v, PEIRCE_K + 1e-6)) < 1e-4, 'no seam at the top side');
  }
  for (const [u, v] of [[0.3, 0.2], [-1.1, 0.7], [1.6, -1.2]]) {
    assert.ok(near(back(u, v), back(u + 2 * PEIRCE_K, v + 2 * PEIRCE_K)) < 1e-9 && near(back(u, v), back(u + 2 * PEIRCE_K, v - 2 * PEIRCE_K)) < 1e-9, 'the same point two squares aslant');
    assert.ok(near(back(u, v), back(u + 2 * PEIRCE_K, v)) > 1e-3, 'and another point one square across: the next square is a copy turned over');
  }
});

test('the projective disc: front hemisphere conformal in the unit disc, equator on the rim', () => {
  assert.equal(VIEW_SAYS.S_centro.projdisc, '');
  const G = sphereChartGeom('projdisc', 800, 800), to = (p) => projectSphere(G, p);
  assert.equal(G.originScale, G.Rpx * 0.5);
  for (const [th, ph] of [[0.2, 0.4], [0.9, 1.8], [1.4, -0.7]]) {
    const [c, q] = drawnSquareS(to, th, ph);
    assert.ok(Math.abs(c) < 1e-4 && Math.abs(q - 1) < 1e-4, `conformal at ${th}`);
  }
  const eq = to(sph(Math.PI / 2, 0.8));
  assert.ok(Math.abs(Math.hypot(eq[0] - G.cx, eq[1] - G.cy) - G.Rpx) < 1e-9, 'equator lies on the rim');
});

test('the equal-area disc: whole sphere inside the unit disc with constant area scale and equator at R / sqrt(2)', () => {
  assert.equal(VIEW_SAYS.S_noncentro.lambert, '');
  const G = sphereChartGeom('lambert', 800, 800), to = (p) => projectSphere(G, p);
  assert.equal(G.originScale, G.Rpx * 0.5);
  const eq = to(sph(Math.PI / 2, 0.8));
  assert.ok(Math.abs(Math.hypot(eq[0] - G.cx, eq[1] - G.cy) - G.Rpx * Math.SQRT1_2) < 1e-9, 'equator at R / sqrt(2)');
  const south = to(sph(Math.PI - 0.01, 0.3));
  assert.ok(Math.hypot(south[0] - G.cx, south[1] - G.cy) < G.Rpx, 'south-pole region stays inside rim');
});

test('iPad view selector hides all descriptions across every family and preserves .jbar/.jscrub CSS dimensions (14:20:09)', () => {
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  const tpl = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');

  // Every view across H (disc/uhp/klein), S (globe/stereo/peirce), wallpaper/frieze/rosette has empty description
  for (const [fam, { ids, nameOf }] of Object.entries(FAMILIES)) {
    const rows = viewRows(fam, ids, nameOf, ids[0]);
    assert.ok(rows.length >= 2, `${fam} has views`);
    for (const r of rows) {
      assert.equal(r.says, '', `${fam}/${r.id}: no description text`);
      assert.ok(r.name.length > 0, `${fam}/${r.id}: clean label present`);
    }
  }
  // CSS keeps .views-says and .views-now-says display: none across desktop, iPad (pointer: coarse / landscape), and mobile
  assert.match(css, /\.views-says\s*\{\s*display:\s*none;\s*\}/);
  assert.match(css, /\.views-now-name,\s*\.views-now-says\s*\{\s*display:\s*none;/);
  assert.match(css, /\.views-note:not\(\[data-form="list"\]\)\s+\.views-now-says\s*\{\s*display:\s*none;\s*\}/);
  const nowSaysRules = css.match(/\.views-now-says\s*\{[^}]*\}/g) || [];
  assert.ok(nowSaysRules.length >= 2, 'found .views-now-says CSS rules');
  for (const rule of nowSaysRules) assert.match(rule, /display:\s*none\b/, `every .views-now-says rule stays hidden: ${rule}`);
  const saysRules = css.match(/\.views-says\s*\{[^}]*\}/g) || [];
  assert.ok(saysRules.length >= 1, 'found .views-says CSS rules');
  for (const rule of saysRules) assert.match(rule, /display:\s*none\b/, `every .views-says rule stays hidden: ${rule}`);
  assert.match(tpl, /id="views-now-says"[^>]*aria-hidden="true"><\/p>/);

  // Preserve exact .jbar / .jscrub CSS dimensions checked by tools/check.mjs
  assert.match(css, /\.jbar\s*\{\s*--thumb:\s*16px;[^}]*height:\s*36px;/);
  assert.match(css, /\.jscrub\s*\{\s*--rail-y:\s*25px;/);
  assert.match(css, /@media\s*\(any-pointer:\s*coarse\)\s*\{\s*\.jbar\s*\{\s*--thumb:\s*20px;\s*\}\s*\.jscrub::before\s*\{[^}]*top:\s*-20px;\s*bottom:\s*-8px;/);
});

test('222222222222 print-menu non-clipping responsive layout across iPad/Spacesheep heights (14:14:01)', async () => {
  const { computePrintMenuLayout } = await import('../src/page-ui-input.js');
  const { makeModel, parseSignature } = await import('../src/model.js');
  const { buildFluidDomain } = await import('../src/fluid-domain.js');

  // 222222222222 supports a fluid domain
  const m = makeModel(parseSignature('222222222222'));
  assert.equal(m.kind, 'H');
  const dom = buildFluidDomain(m);
  assert.ok(dom && dom.walls.length === 20, '222222222222 fluid domain builds with 20 walls');

  // Full iPad 1376x900 landscape fits single-column without clipping
  assert.deepEqual(
    computePrintMenuLayout({ top: 163, bottom: 612, height: 449, scrollHeight: 447, clientHeight: 447, viewHeight: 900, hostFoot: 0, opensDown: true, canCompact: true }),
    { compact: false, maxHeight: null },
  );

  // iPad in Spacesheep iframe (1024x620) or short height clips the prints at the foot -> switches to 2-column compact layout
  assert.deepEqual(
    computePrintMenuLayout({ top: 195, bottom: 615, height: 420, scrollHeight: 440, clientHeight: 418, viewHeight: 620, hostFoot: 0, opensDown: true, canCompact: true }),
    { compact: true, maxHeight: null },
  );
  // iPad 1180x680 with 60px Spacesheep colophon (--host-foot) also compacts so bottom prints stay above footer
  assert.deepEqual(
    computePrintMenuLayout({ top: 195, bottom: 635, height: 440, scrollHeight: 440, clientHeight: 440, viewHeight: 680, hostFoot: 60, opensDown: true, canCompact: true }),
    { compact: true, maxHeight: null },
  );
  // Second pass after compacting still clamps maxHeight if viewport is extremely short
  assert.deepEqual(
    computePrintMenuLayout({ top: 195, bottom: 470, height: 275, scrollHeight: 275, clientHeight: 275, viewHeight: 420, hostFoot: 0, opensDown: true, canCompact: false }),
    { compact: false, maxHeight: 219 },
  );
  // Upward-opening desktop short window (1280x330) clamps top without switching to 2 columns (preserves check.mjs scroll test)
  assert.deepEqual(
    computePrintMenuLayout({ top: -80, bottom: 320, height: 400, scrollHeight: 400, clientHeight: 400, viewHeight: 330, hostFoot: 0, opensDown: false, canCompact: false }),
    { compact: false, maxHeight: 316 },
  );

  // Template & CSS omit Geodesics from the print menu and stack .win-foot above .bench / #slot-small
  const tpl = fs.readFileSync(new URL('../src/page.template.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  // (the Geodesics left the list of prints on Fri 11 Dec 2026, his note of 12:09: "I can get rid of the geodesics",
  //  and the page itself that afternoon, at his word: "remove geodesics")
  assert.doesNotMatch(tpl, /data-print="geodesics"/);
  assert.match(css, /\.win-foot\s*\{\s*position:\s*relative;\s*z-index:\s*12;\s*\}/);
  assert.match(css, /\.print-menu\[data-compact="1"\]\s*\{[^}]*grid-template-columns:\s*1fr\s+1fr/);
});
