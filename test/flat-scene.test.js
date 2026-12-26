// What a flat picture lists of its pattern (src/euclid-scene.js, src/flat.js, and how far by src/page-scene-reach.js): every place whose print shows in it. His ask of Thu 24 Dec 2026, 20:11, for a pass over
// the page: 3∗3 opened in the Quotient with a black corner, 22∗ at Length 1 with two black blocks, and the Pebbles there had a whole window with no stone. The cells were gone through by their corners, and one
// whose corner lay out of the picture was left out with the places in it. And a place just out of the picture was left out though its piece comes in: the scene did not know how far a print goes from its places.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { modelOfEuclid, metaOf } from '../src/euclid-model.js';
import { EUCLID_WALLPAPERS, EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { sceneEuclid } from '../src/euclid-scene.js';
import { modelOf, sceneFlat } from '../src/flat.js';
import { apply } from '../src/hyp.js';
import { hasPants } from '../src/pants-cuts.js';
import { collars, scene } from '../src/pattern.js';
import { printOf, voronoiOutlineOf } from '../src/prints.js';
import { figuresFor, fixedEuclidFigures, polysFor, sizesFor } from '../src/commas.js';
import { MOTIFS } from '../src/motifs.js';
import { createPageSceneReach } from '../src/page-scene-reach.js';

const numbers = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const surface = (sig, len = null, tw = 0) => { const m = makeModel(parseSignature(sig)); if (len !== null) { m.st.len = len; if (tw) m.st.tw = tw; } return m; };
/** The surface as it opens, and at both ends of its sliders and between. */
const shapesOf = (sig) => [[sig], ...(sig === '2222' || metaOf(sig).dim ? [0.8, 1, 1.4, 2.8, 5].flatMap((len) => (sig === 'o' || sig === '2222' ? [[sig, len], [sig, len, 0.3], [sig, len, 0.5]] : [[sig, len]])) : [])];
const said = ([sig, len, tw]) => `${sig}${len ? ` at Length ${len}` : ''}${tw ? `, Twist ${tw}` : ''}`;

test('a flat scene has every place and every band that lies as near as the print reaches, and each once', () => {
  let looked = 0;
  for (const shape of [...EUCLID_WALLPAPERS, '2222'].flatMap(shapesOf).concat(EUCLID_FRIEZES.map((k) => [k]), [['.'], ['5.'], ['*3.']])) {
    const { st, euclid } = surface(...shape), next = numbers(11), pillow = euclid ? null : modelOf(st), m = euclid ? modelOfEuclid(st) : { v1: pillow.v1, v2: pillow.v2, bandSites: [], pointSites: pillow.pts.map(([x, y], f) => ({ f, x, y })), L: 1 };
    for (const [R, reach] of [[2, 0], [5.2, 0], [5.2, 3.04], [8, 4.6]]) {
      const c = Math.cos(6 * next()), s = Math.sqrt(1 - c * c); st.view = [c, -s, 8 * next() - 4, s, c, 8 * next() - 4, 0, 0, 1];
      // (as far as half across the cell goes, corner to corner, or the print in hand)
      const across = euclid ? Math.max(1.5, m.L, m.v2 ? 0.5 * Math.max(Math.hypot(m.v1[0] + m.v2[0], m.v1[1] + m.v2[1]), Math.hypot(m.v1[0] - m.v2[0], m.v1[1] - m.v2[1])) : 0) : Math.max(1, Math.hypot((Math.abs(st.tw) + 0.5) * pillow.L, pillow.h));
      const far = R + Math.max(across, reach), got = euclid ? sceneEuclid(st, R, { reach }) : sceneFlat(st, R, { reach }), want = { cones: [], rims: [] };
      // (by the plain way: every cell for thirty units to each side, whatever lies in it)
      const wide = m.v2 ? Math.abs(m.v1[0] * m.v2[1] - m.v1[1] * m.v2[0]) : 0, N = m.rosette ? 0 : Math.ceil(30 / (m.v2 ? wide / Math.hypot(...m.v2) : m.L)), M = m.rosette || m.frieze ? 0 : Math.ceil(30 / (wide / Math.hypot(...m.v1)));
      for (let i = -N; i <= N; i++) for (let j = -M; j <= M; j++) {
        const x = i * m.v1[0] + (m.v2 ? j * m.v2[0] : 0), y = i * m.v1[1] + (m.v2 ? j * m.v2[1] : 0);
        for (const [list, sites] of [['cones', m.pointSites], ['rims', m.bandSites]]) for (const q of sites) {
          const p = apply(st.view, [q.x + x, q.y + y, 1]);
          if (Math.hypot(p[0], p[1]) <= far + (list === 'rims' ? 0.5 * q.span : 0) - 1e-9) want[list].push(`${q.f} at ${p[0].toFixed(5)}, ${p[1].toFixed(5)}`);
        }
      }
      for (const list of ['cones', 'rims']) {
        // (a rosette's one place is listed wherever it lies)
        const have = (got[list] || []).filter((q) => !m.rosette || Math.hypot(q.p[0], q.p[1]) <= far).map((q) => `${q.f} at ${q.p[0].toFixed(5)}, ${q.p[1].toFixed(5)}`).sort();
        assert.deepEqual(have, want[list].sort(), `${said(shape)}: the ${list === 'cones' ? 'places' : 'bands'} within ${far.toFixed(2)} of the middle`);
        looked += have.length;
      }
    }
  }
  assert.ok(looked > 40000, `${looked} looked at`);
});

test('no place of the window is bare under the prints that cover the plane, at any screen, zoom, Length or Twist', () => {
  const no = () => false, next = numbers(7), inside = (P, x, y) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
  let windows = 0;
  for (const shape of [...EUCLID_WALLPAPERS, '2222'].flatMap(shapesOf)) for (const print of ['quotient', 'pants']) {
    const m = surface(...shape); if (print === 'pants' && !hasPants(m)) continue;
    const collar = Object.values(printOf(m, {}, print)), fills = collar.map((s) => (Array.isArray(s) ? s.filter((p) => p && p.look === 'fill') : [])), most = Math.max(...collar.map((s) => s?.reach || 0)), V = m.st.view, em = m.euclid ? modelOfEuclid(m.st) : { det: 4 }, cell = em.det > 4.01 ? 2 / Math.sqrt(em.det) : 1;
    // (the pane at the laptop, the iPad and the Pixel 10; the scale and the radius as disc.js has them, scaleEOf and D.radius)
    for (const [W, H] of [[1705, 1082], [1376, 894], [421, 421]]) for (const zoom of [0.6, 1, 2.6]) for (let k = 0; k < (shape[1] ? 1 : 3); k++) {
      const px = ((0.94 * Math.min(W, H)) / 2 / 2.35) * cell * zoom, x1 = W / 2 / px, y1 = H / 2 / px, disc = { cellScale: cell, radius: () => Math.hypot(x1, y1) + 0.5, rect: () => ({ width: W, height: H }) };
      m.st.view = [V[0], V[1], V[2] + (k || shape[1] ? 5 * next() - 2.5 : 0), V[3], V[4], V[5] + (k || shape[1] ? 5 * next() - 2.5 : 0), 0, 0, 1];
      const page = { view: { m, chartKind: 'disc' }, print: { kind: print, size: [], cornerSize: [] }, pane: { collar }, choice: { sel: [], active: null, pv: null }, layout: { mainTab: 'pattern' }, hand: { probe: null } };
      const walk = createPageSceneReach({ page, getDisc: () => disc, both: no, fluidy: no, strandy: () => true, figured: no, marksOn: () => true, isFrieze: no, activeEuclidChart: () => 'plane', fluidHasStructuralOverlay: no, getProtoStats: () => null }).walkOf({ m, disc, fluid: { hasDomain: no }, governor: { tier: 0 }, lodGov: { jsEma: 1 } });
      const sc = scene(m, walk.rBase, walk), laid = [...sc.cones, ...(sc.rims || [])].filter((c) => fills[c.f]?.length);
      const bare = [];
      for (let i = 0; i < 160; i++) {
        // (along the edge of the window, a hair inside it)
        const t = 2 * ((i % 40) + 0.5) / 40 - 1, [x, y] = [[t * x1, 0.998 * y1], [t * x1, -0.998 * y1], [0.998 * x1, t * y1], [-0.998 * x1, t * y1]][i >> 5 & 3];
        const on = (u, v) => laid.some((c) => { if (Math.hypot(u - c.p[0], v - c.p[1]) > most + 0.01) return false; const [a, b, e, d, g, h] = c.T, dx = u - e, dy = v - h, D = a * g - b * d, X = (g * dx - b * dy) / D, Y = (a * dy - d * dx) / D; return fills[c.f].some((P) => inside(P, X, Y)); });
        // (a place on the very line between two pieces is in neither: ask beside it as well)
        if (![[0, 0], [0.004, 0.001], [-0.003, 0.004], [0.001, -0.004]].some(([u, v]) => on(x + u, y + v))) bare.push(`${Math.round((x / x1 + 1) * W / 2)}, ${Math.round((1 - y / y1) * H / 2)}`);
      }
      assert.equal(bare.length, 0, `${said(shape)}, ${print}, ${W} by ${H} at zoom ${zoom}: nothing at ${bare.slice(0, 3).join(' and ')} and ${Math.max(0, bare.length - 3)} places more`);
      windows++;
    }
  }
  assert.ok(windows > 700, `${windows} windows looked at`);
});

// (page-scene-reach.js, walkOf, tells the scene how far the strands of the print in hand go, and of these three nothing)
test('the figures, the faint outlines under them and the chain that stands in for a fluid come into the picture from no farther than a flat scene has places anyway', () => {
  let looked = 0;
  for (const shape of [...EUCLID_WALLPAPERS, '2222'].flatMap(shapesOf).concat(EUCLID_FRIEZES.map((k) => [k]), [['.'], ['5.'], ['*3.']])) {
    const m = surface(...shape), pillow = m.euclid ? null : modelOf(m.st), theta = [0, 0, 0, 0], places = pillow ? pillow.pts : [];
    // (disc.js, D.radius: half a unit past the picture's corner; and euclid-scene.js and flat.js: so much farther)
    const anyway = 0.5 + (pillow ? 1 : Math.max(1.5, modelOfEuclid(m.st).L)), far = (q, f) => Math.hypot(q[0] - (places[f]?.[0] || 0), q[1] - (places[f]?.[1] || 0));
    const strands = (list) => (Array.isArray(list) ? list : Object.values(list)).flatMap((got, f) => (got?.strands ? got : [got]).flatMap((s) => (Array.isArray(s) ? s.map((q) => far(q, f)) : [])));
    const figures = ['commas', ...MOTIFS].flatMap((style) => { const { polys, frames = [] } = !pillow ? fixedEuclidFigures(m.st, style) : style === 'commas' ? { polys: polysFor(m, sizesFor(m, style)) } : figuresFor(m, sizesFor(m, style), style); return polys.flatMap((of, f) => (of || []).flatMap((poly) => poly.map((q) => { const p = apply(frames[f] || [1, 0, 0, 0, 1, 0, 0, 0, 1], q); return Math.hypot(p[0], p[1]); }))); });
    for (const [what, reaches] of [['the chain', strands(collars(m, undefined, theta, {}))], ['the outlines', strands(voronoiOutlineOf(m, theta))], ['the figures', figures]]) {
      const most = reaches.reduce((a, b) => Math.max(a, b), 0);
      assert.ok(most <= anyway, `${said(shape)}: ${what} go ${most.toFixed(2)} from their places, and the scene has the places ${anyway.toFixed(2)} past the picture's corner`);
      looked += reaches.length;
    }
  }
  assert.ok(looked > 50000, `${looked} points looked at`);
});
