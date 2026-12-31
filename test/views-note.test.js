// The views' selector (src/views-note.js). His note of Sun 6 Dec 2026, 22:54, made it: "put the question mark in the UI
// somewhere so that I can learn what the views are. 'Cause right now for wallpaper groups, there is now three different
// views, and I'm not sure what they are." Its words went in two steps: Mon 7 Dec, 21:18, "there's too much detail. It
// should tell me what I'm doing with just one or two lines", and Thu 10 Dec, 12:44, "I just need the, labels, like
// Poincaré disk. Drop the description". The views' names are what is left, and what each names is held here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as NOTE from '../src/views-note.js';
import { CHART_NEXT, SPHERE_CHART_NEXT, nextChart, nextSphereChart } from '../src/page-views.js';
import { CHARTS, CHARTS_OFFERED, CHART_NAMES, chartsListed, chartGeom, project } from '../src/chart.js';
import { SPHERE_CENTRO_CHARTS, SPHERE_NONCENTRO_CHARTS, SPHERE_CHART_NAMES, sphereChartGeom, projectSphere, s2ToPeirce, peirceToS2, peirceConformalScale, PEIRCE_K } from '../src/sphere-chart.js';
import { euclidChartsFor, euclidChartName, euclidChartNext, euclidChartGeom, projectEuclid, RING_KAPPA } from '../src/euclid-chart.js';
import { pageSrc } from './support/page-src.js';

const { viewFamily, viewRows, viewsHead } = NOTE;
/** Each family's views, in the order the page steps through them, and their names, from the charts' own lists. */
const FAMILIES = {
  H: { ids: CHARTS, nameOf: (id) => CHART_NAMES[id] },
  S_centro: { ids: SPHERE_CENTRO_CHARTS, nameOf: (id) => SPHERE_CHART_NAMES[id] },
  S_noncentro: { ids: SPHERE_NONCENTRO_CHARTS, nameOf: (id) => SPHERE_CHART_NAMES[id] },
  wallpaper: { ids: euclidChartsFor('wallpaper'), nameOf: (id) => euclidChartName(id, 'wallpaper') },
  frieze: { ids: euclidChartsFor('frieze'), nameOf: (id) => euclidChartName(id, 'frieze') },
  rosette: { ids: euclidChartsFor('rosette'), nameOf: (id) => euclidChartName(id, 'rosette') },
};

test('every kind of surface has its views, each under a name of its own', () => {
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) {
    const names = ids.map(nameOf);
    assert.ok(ids.length >= 2 && new Set(ids).size === ids.length, `${f}: ${ids}`);
    assert.ok(names.every((n) => typeof n === 'string' && n.length > 3) && new Set(names).size === names.length, `${f}: ${names}`);
  }
  // (what he counted: "for wallpaper groups, there is now three different views")
  assert.deepEqual(FAMILIES.wallpaper.ids, ['plane', 'proj', 'riemann', 'inverted']);
  assert.deepEqual(FAMILIES.rosette.ids, ['plane', 'riemann']);
});

test('the selector has the views\' names and no description, on any kind of surface (his notes of Thu 10 Dec 2026, 12:44 and 14:20)', () => {
  // (a row is a view, its name, and whether it is the one in front: there is no place for a sentence in it)
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) for (const r of viewRows(ids, nameOf, ids[0])) {
    assert.deepEqual(Object.keys(r).sort(), ['id', 'name', 'now'], f);
    assert.ok(r.name.split(/\s+/).length <= 2 && !/[.,;:]/.test(r.name), `${f}/${r.id}: "${r.name}" is a name`);
  }
  assert.deepEqual(Object.keys(NOTE).sort(), ['viewFamily', 'viewRows', 'viewsHead'], 'and the module keeps no list of sentences');
  // (the markup: the note comes with no words, and no element is there to be filled with any but the names; nothing is
  //  hidden by the stylesheet that the script still writes)
  const read = (rel) => fs.readFileSync(new URL('../src/' + rel, import.meta.url), 'utf8');
  // (the note ends where the next thing of the window begins: Draw's bar, which stands above the bench since Sun 13 Dec 2026)
  const tpl = read('page.template.html'), from = tpl.indexOf('<div class="views-note"'), note = tpl.slice(from, tpl.indexOf('<div class="draw-bar"', from));
  assert.ok(tpl.indexOf('<div class="draw-bar"', from) < tpl.indexOf('<div class="bench"', from), 'the bar comes before the bench');
  assert.ok(from > 0 && note.length < 900, 'the note in the template');
  assert.equal(note.replace(/<[^>]*>/g, '').trim(), '');
  assert.deepEqual([...note.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]), ['views-note', 'views-head', 'views-rows', 'views-now-name']);
  assert.deepEqual([...note.matchAll(/ (?:aria-label|title|aria-describedby)="([^"]+)"/g)].map((m) => m[1]), ['The view in front']);
  const store = /<span class="chart-cycle chart-store"[^>]*>/.exec(tpl)[0];
  assert.ok(!/aria-label|title=/.test(store), 'the store of the drawings is out of sight, and says nothing');
  for (const [rel, text] of [['page.js', pageSrc()], ...['page-views.js', 'views-stand.js', 'view-list.js', 'page.css', 'page.template.html'].map((f) => [f, read(f)])]) assert.ok(!/views-says|views-now-says|\b(?:VIEW|CHART)_SAYS\b/.test(text), rel);
});

// (found on Sat 12 Dec 2026: "3D Globe" and "Peirce Quincuncial" stood in one list's place and "Flat plane" in another's)
test('a view\'s name has a capital for its first letter and for a person\'s name, and no other, in every family', () => {
  const PERSONS = ['Poincaré', 'Klein', 'Riemann', 'Peirce', 'Lee', 'Mercator'];
  const low = (w) => PERSONS.includes(w) || /^\d/.test(w) || (w === w.toLowerCase() && !PERSONS.some((p) => p.toLowerCase() === w));
  const words = (name) => name.split(/[\s-]+/);
  const alone = (name) => { const [w, ...rest] = words(name); return (/^\d/.test(w) || (w[0] === w[0].toUpperCase() && w.slice(1) === w.slice(1).toLowerCase())) && rest.every(low); };
  const said = [];
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) for (const id of ids) {
    said.push(nameOf(id));
    assert.ok(alone(nameOf(id)), `${f}/${id}: "${nameOf(id)}"`);
    // (and as a sentence says it: "The pattern, in the upper half-plane")
    const inLine = f === 'H' ? CHART_NEXT[id] : f.startsWith('S_') ? SPHERE_CHART_NEXT[id] : euclidChartNext(id, f);
    assert.ok(words(inLine).every(low), `${f}/${id}, in a sentence: "${inLine}"`);
  }
  // (19, Mercator's strip and Lee's triangle in each of the ball's two families, and the inverted plane)
  assert.equal(said.length, 24);
  assert.deepEqual(said.slice(0, 7), ['Poincaré disc', 'Upper half-plane', 'Klein disc', 'Band', '3D globe', 'Stereographic', 'Peirce quincuncial']);
});

test('viewRows: the page\'s order and the charts\' names, with one row in front', () => {
  for (const [f, { ids, nameOf }] of Object.entries(FAMILIES)) {
    for (const now of ids) {
      const rows = viewRows(ids, nameOf, now);
      assert.deepEqual(rows.map((r) => r.id), ids, `${f}: the page's order`);
      assert.deepEqual(rows.map((r) => r.name), ids.map(nameOf), `${f}: the charts' names`);
      assert.deepEqual(rows.filter((r) => r.now).map((r) => r.id), [now], `${f}: ${now} alone is in front`);
    }
  }
  const w = viewRows(FAMILIES.wallpaper.ids, FAMILIES.wallpaper.nameOf, 'proj');
  assert.deepEqual(w.map((r) => r.name), ['Flat plane', 'Projective disc', 'Riemann sphere', 'Inverted plane']);
  // (the strip is a frieze's first view since his note of Fri 11 Dec 2026, 11:41; the ring was, from Sun 6 Dec)
  const fr = viewRows(FAMILIES.frieze.ids, FAMILIES.frieze.nameOf, 'ring');
  assert.deepEqual(fr.map((r) => r.name), ['Flat strip', 'Conformal ring']);
  // (a surface without views, a bad orbifold, has no rows)
  assert.deepEqual(viewRows([], () => '', ''), []);
});

test('viewFamily: by the surface\'s kind, by whether a sphere\'s group turns it inside out, and by the flat kind; a bad orbifold has none', () => {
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
  assert.equal(nextSphereChart('peirce', 'centro'), 'mercator');
  assert.equal(nextSphereChart('lee', 'centro'), 'globe');
  assert.equal(nextSphereChart('mercator', 'centro'), 'projdisc');
  assert.equal(nextSphereChart('projdisc', 'centro'), 'globe');
  // (the equal-area disc is the long list's alone since his note of Wed 23 Dec 2026, 17:31: the steps go past it, and on from it)
  assert.equal(nextSphereChart('mercator', 'noncentro'), 'globe');
  assert.equal(nextSphereChart('lambert', 'noncentro'), 'globe');
  assert.equal(nextSphereChart('projdisc', 'noncentro'), 'stereo');
});

test('viewsHead counts in words', () => {
  assert.equal(viewsHead(3), 'Three views of the pattern');
  assert.equal(viewsHead(2), 'Two views of the pattern');
  assert.equal(viewsHead(1), 'One view of the pattern');
  assert.equal(viewsHead(0), 'No views of the pattern');
  assert.equal(viewsHead(6), 'Six views of the pattern');
  // (the long list of a hyperbolic surface has nine, and more: until Wed 30 Dec 2026 those were digits)
  assert.equal(viewsHead(9), 'Nine views of the pattern');
  assert.equal(viewsHead(12), 'Twelve views of the pattern');
});

// ---- each name is true of the map the page draws under it (the flat ones were the note's occasion)
const geom = (chart, subtype) => euclidChartGeom(chart, 800, 800, { subtype });
const at = (G, x, y) => projectEuclid(G, [x, y, 1]);

test('the flat plane and the flat strip: lengths and angles are true (one scale everywhere, no turn)', () => {
  for (const sub of ['wallpaper', 'frieze', 'rosette']) {
    const G = geom('plane', sub), o = at(G, 0, 0), a = at(G, 1, 0), b = at(G, 0, 1), far = at(G, 7, -3), far1 = at(G, 8, -3);
    const s = a[0] - o[0];
    assert.ok(s > 0 && Math.abs(a[1] - o[1]) < 1e-9 && Math.abs(b[0] - o[0]) < 1e-9 && Math.abs((o[1] - b[1]) - s) < 1e-9, `${sub}: a unit across and a unit up are as long, and square`);
    assert.ok(Math.abs((far1[0] - far[0]) - s) < 1e-9 && Math.abs(far1[1] - far[1]) < 1e-9, `${sub}: and as long far from the middle`);
  }
});

test('the projective disc: the far distance is the rim, a straight line ends at opposite points of it, and things are drawn smaller toward it', () => {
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
    const G = geom('riemann', sub);
    const far = [[1e6, 0], [0, 1e6], [-1e6, 3e5], [4e5, -1e6]].map(([x, y]) => at(G, x, y));
    for (const v of far) assert.ok(Math.hypot(v[0] - far[0][0], v[1] - far[0][1]) < 1e-3 * G.Rpx, `${sub}: far away every way is one place on the ball`);
    // (and all of the plane is on the ball: nothing is drawn outside its outline)
    for (const [x, y] of [[0, 0], [1, 2], [-5, 3], [40, -70]]) { const v = at(G, x, y); assert.ok(Math.hypot(v[0] - G.cx, v[1] - G.cy) <= G.Rpx * (1 + 1e-9)); }
  }
});

test('the ring: the strip closes on itself, angles are true, and the inner edge is drawn smaller than the outer', () => {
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
  const G = sphereChartGeom('globe', 800, 800);
  for (const [th, ph] of [[0.4, 1], [1.2, -2], [1.5, 0.3]]) {
    const p = sph(th, ph), near = projectSphere(G, p), back = projectSphere(G, [p[0], p[1], -p[2]]);
    assert.ok(Math.hypot(near[0] - back[0], near[1] - back[1]) < 1e-9, 'a point of the far half is drawn where one of the near half is');
    assert.ok(Math.hypot(near[0] - G.cx, near[1] - G.cy) <= G.Rpx * (1 + 1e-12));
  }
});

test('the stereographic view: the whole sphere but one point, angles true, circles drawn as circles, larger away from the middle', () => {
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
  const G = sphereChartGeom('lambert', 800, 800), to = (p) => projectSphere(G, p);
  assert.equal(G.originScale, G.Rpx * 0.5);
  const eq = to(sph(Math.PI / 2, 0.8));
  assert.ok(Math.abs(Math.hypot(eq[0] - G.cx, eq[1] - G.cy) - G.Rpx * Math.SQRT1_2) < 1e-9, 'equator at R / sqrt(2)');
  const south = to(sph(Math.PI - 0.01, 0.3));
  assert.ok(Math.hypot(south[0] - G.cx, south[1] - G.cy) < G.Rpx, 'south-pole region stays inside rim');
});

test('the strips of Unfold and of Zip it up have in the stylesheet the sizes that tools/check.mjs reads', () => {
  const css = fs.readFileSync(new URL('../src/page.css', import.meta.url), 'utf8');
  assert.match(css, /\.jbar\s*\{\s*--thumb:\s*16px;[^}]*height:\s*36px;/);
  assert.match(css, /\.jscrub\s*\{\s*--rail-y:\s*25px;/);
  assert.match(css, /@media\s*\(any-pointer:\s*coarse\)\s*\{\s*\.jbar\s*\{\s*--thumb:\s*20px;\s*\}\s*\.jscrub::before\s*\{[^}]*top:\s*-20px;\s*bottom:\s*-8px;/);
});

test('222222222222 print-menu non-clipping responsive layout across iPad/Spacesheep heights (14:14:01)', async () => {
  const { computePrintMenuLayout } = await import('../src/page-print-menu.js');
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

// His notes of Thu 17 Dec 2026, 16:34 (drop UHP) and Sun 20 Dec 2026, 11:24 (log radial disc replaces Klein disc).
test('the half-plane is not offered and log radial replaces Klein: three hyperbolic views in the list and in the steps, and another chart is listed while it is in front', () => {
  assert.deepEqual(CHARTS_OFFERED, ['disc', 'log', 'band']);
  assert.ok(CHARTS.includes('uhp') && CHART_NAMES.uhp === 'Upper half-plane', 'it is still a chart with its name: a link that names it opens it');
  for (const c of CHARTS_OFFERED) assert.deepEqual(chartsListed(c), CHARTS_OFFERED, c);
  assert.deepEqual(chartsListed('uhp'), ['disc', 'log', 'band', 'uhp'], 'in front, it stands in its list');
  assert.deepEqual(chartsListed('klein'), ['disc', 'log', 'band', 'klein'], 'Klein disc stands in the list while in front');
  assert.deepEqual(chartsListed('nothing'), CHARTS_OFFERED);
  assert.equal(viewsHead(chartsListed('disc').length), 'Three views of the pattern');
  // (the steps go round the three and never come to uhp or klein)
  const seq = [];
  for (let c = 'disc', i = 0; i < 6; i++) { c = nextChart(c); seq.push(c); }
  assert.deepEqual(seq, ['log', 'band', 'disc', 'log', 'band', 'disc']);
  assert.equal(nextChart('uhp'), 'disc');
  assert.equal(nextChart('klein'), 'disc');
  assert.ok(CHARTS.every((c) => nextChart(c) !== 'uhp'));
  assert.equal(nextChart('nothing'), 'disc', 'from no chart of these, the first: as it was');
  // (the page's list is asked of chartsListed, and its step of nextChart: no second list)
  const src = fs.readFileSync(new URL('../src/page-views.js', import.meta.url), 'utf8');
  assert.match(src, /family: 'H', ids: chartsListed\(page\.view\.chartKind, m\)/);
});
