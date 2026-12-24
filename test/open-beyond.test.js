// What lies past the waists of a surface's open funnels (src/open-beyond.js): no copy of the tile does. The mesh of it is asked against the walk of the pattern itself (src/skin-print.js).
// (Thu 24 Dec 2026: the ring that comes out from under the last copies stood there as a hoop, 222f at a stroke, and under Plain the whole disc was filled with the tile's sand at the end.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { beyondInk, beyondOf, edgesPast, funnelInks, waistsOf } from '../src/open-beyond.js';
import { AT, WIDE, liftOf, skinInk, skinPrint } from '../src/skin-print.js';
import { parseHexRgb } from '../src/gl-math.js';
import { apply, dist, mdot } from '../src/hyp.js';
import { opening, shapeOf } from './_open-helpers.js';

const model = (name) => makeModel(parseSignature(name));
/** Of so many places of the disc by lot: how many lie in the mesh, and how many of them all are told otherwise by the pattern. */
function against(shape, m, { uv, tri }, n = 500) {
  const rule = skinPrint(m, 'quotient', { dark: true });
  const inside = (x, y) => { for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [2 * tri[i], 2 * tri[i + 1], 2 * tri[i + 2]], side = (p, q) => Math.sign((uv[q] - uv[p]) * (y - uv[p + 1]) - (uv[q + 1] - uv[p + 1]) * (x - uv[p])); if (Math.abs(side(a, b) + side(b, c) + side(c, a)) === 3) return true; } return false; };
  let seed = 11, wrong = 0, within = 0;
  const lot = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let k = 0; k < n; k++) {
    const r = 0.98 * Math.sqrt(lot()), a = 2 * Math.PI * lot(), x = r * Math.cos(a), y = r * Math.sin(a), is = inside(x, y);
    if (is) within++;
    if (is !== skinInk(rule, apply(shape.home, liftOf(1, x, y)))[3] < 0.5) wrong++;
  }
  return { within: within / n, wrong };
}

test('the mesh of what lies past the waists is where the pattern has no print, on every kind of funnel, and in either disc', () => {
  for (const [name, pole] of [['222f', 1], ['fff', 1], ['fff', 0], ['of', 1], ['2f*', 1], ['*|*|*', 1], ['23f', 0], ['3f*ix', 1], ['ff', 1], ['22f', 1]]) {
    const m = model(name), shape = shapeOf(m, pole), mesh = shape.beyond(null);
    for (const v of mesh.uv) assert.ok(Math.abs(v) < 1 + 1e-6, `${name}: a corner off the disc, ${v}`);
    const { within, wrong } = against(shape, m, mesh);
    assert.ok(within > 0.05 && within < 0.9, `${name}: ${within} of the disc`);
    assert.ok(wrong <= 2, `${name}: ${wrong} of 500 places are told otherwise by the pattern`);
  }
  for (const name of ['237', '*642', 'oo', '23i']) assert.equal(shapeOf(model(name)).beyond(null), null, name);
});

test('it is round where the pane has its middle, and is told anew when that has gone some way', () => {
  const m = model('fff'), shape = shapeOf(m), first = shape.beyond(null), near = shape.beyond([Math.sinh(0.1), 0, Math.cosh(0.1)]), far = shape.beyond([0, Math.sinh(1.2), Math.cosh(1.2)]);
  assert.equal(near, first);
  assert.notEqual(far, first);
  // (each of the lines is there once, however many copies stand along it: a second one would take the bells away twice as fast)
  const waists = waistsOf(m, shape.home), one = beyondOf(waists, { count: 1, at: () => [1, 0, 0, 0, 1, 0, 0, 0, 1] }), same = beyondOf(waists, { count: 5, at: () => [1, 0, 0, 0, 1, 0, 0, 0, 1] });
  assert.equal(waists.length, 3);
  assert.deepEqual(same.uv, one.uv);
});

test('the edges of a tile are cut where they go over a waist, and what lies past it is told', () => {
  for (const name of ['222f', '*|*|*', 'of', '3f*ix']) {
    const { o } = opening(name), { waists, places } = o, at = (list, i) => { const x = list.uv[2 * i], y = list.uv[2 * i + 1]; return liftOf(1, x, y); }, far = (p) => Math.max(...waists.map(({ n, past }) => mdot(n, p) - past));
    const long = (ends, place) => { let s = 0; for (let i = 0; i < ends.length; i += 2) s += dist(place(ends[i]), place(ends[i + 1])); return s; };
    for (const list of ['flat', 'lying']) {
      const { ends, past, kind } = o.edges[list];
      assert.equal(ends.length, 2 * past.length);
      let some = 0;
      past.forEach((is, i) => { some += is; for (const k of [0, 1]) { const f = far(at(o.edges, ends[2 * i + k])); assert.ok(is ? f > -2e-3 : f < 2e-3, `${name}: a stretch of ${list} on both sides of a waist, ${f}`); } });
      assert.ok(some > 0 && some < kind.length, `${name}: ${some} of ${kind.length}`);
    }
    const whole = long(o.edges.opening.ends, (i) => [places[3 * i], places[3 * i + 1], places[3 * i + 2]]);
    assert.ok(Math.abs(long(o.edges.lying.ends, (i) => at(o.edges, i)) - whole) < 1e-3 * whole, `${name}: as long as before`);
  }
  const { o } = opening('237');
  assert.equal(edgesPast([], o.edges, o.places), o.edges);
});

test('each funnel has its own colour on the Pattern\'s ground, in the rule\'s table as in the picture', () => {
  const at = (rule, x, y) => Array.from(rule.exact.slice(4 * (WIDE * y + x), 4 * (WIDE * y + x) + 3)), near = (a, b, why) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${why}: ${a} and ${b}`));
  for (const dark of [true, false]) {
    const m = model('fff'), rule = skinPrint(m, 'quotient', { dark }), inks = funnelInks(m), ground = dark ? [0, 0, 0] : parseHexRgb('#f3faf8'), k = dark ? 0.16 : 0.1;
    const all = m.st.pants[0].map((e, i) => at(rule, AT.end + i, 2));
    m.st.pants[0].forEach((e, i) => { const ink = inks(m.st.cuts[e.c]); near(all[i], ground.map((g, c) => g + k * (ink[c] - g)), `funnel ${i}`); near(all[i], beyondInk(ink, dark), 'the same'); });
    assert.equal(new Set(all.map(String)).size, 3);
    // (a tube's two funnels lie on either side of its one waist: the first above it)
    const tube = model('ff'), its = skinPrint(tube, 'quotient', { dark }), two = [false, true].map((above) => beyondInk(funnelInks(tube)(tube.st.cuts[1], above), dark));
    near(at(its, AT.beyond, 1), two[0], 'below'); near(at(its, AT.beyond + 1, 1), two[1], 'above');
    assert.notDeepEqual(two[0], two[1]);
  }
  for (const name of ['2f*', 'of*x', '*|*|*']) { const m = model(name); for (const c of Object.values(m.st.cuts)) if (c.open) assert.ok(funnelInks(m)(c), `${name}: a colour`); }
});
