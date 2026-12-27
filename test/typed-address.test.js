// A surface that is typed, or picked from the book, has no address yet, and the page reckons what it says of it from the place that a bare one opens in (src/page-load.js, tokOpen; page-url.js, noteFresh). A chart may stand
// the picture its own way as it opens: the half-plane brings it to a closed line (uhp-axis.js), Lee's triangle and Mercator's strip stand the ball by its own axes. Until Sun 27 Dec 2026 the place was read after that:
// 23∞, typed in the half-plane and then seen on the disc, had a link that said no place, and it opened a quarter of a unit away. DESIGN_PRINCIPLES.md, 5.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageLoad } from '../src/page-load.js';
import { createPageState } from '../src/page-state.js';
import { catalogAxis } from '../src/uhp-axis.js';
import { defaultUhpAngle } from '../src/chart.js';
import { cutsOf, makeModel, parseSignature, piecesOf, viewToken } from '../src/model.js';

/** Anything the page may be asked, answered with nothing. */
const nothing = (own = {}) => new Proxy(() => null, { get: (f, k) => (k in own ? own[k] : k in f ? f[k] : k === Symbol.toPrimitive ? () => '' : nothing()), apply: () => null });

/** The surface typed on a page that has `chart` up: the place that its address is told from, and the one that the picture then stands in. */
function typed(sig, chart) {
  const page = createPageState(), told = [], viewOf = () => ({ orders: page.view.m.st.orders, pieces: piecesOf(page.view.m), cuts: cutsOf(page.view.m) });
  Object.assign(page.view, { chartKind: chart, sphereChart: chart, wallpaperChart: 'plane', friezeChart: 'plane', rosetteChart: 'plane' });
  const parts = nothing({
    aim: { uhpAngleFor: (m, kind) => (kind === 'uhp' ? defaultUhpAngle(m) : 0), aim: {}, aims: () => false, aimLook: () => null },
    charts: nothing({ openAxis: () => { page.view.zoomAxis = page.view.chartKind === 'uhp' && page.view.m.kind === 'H' ? catalogAxis(page.view.m, page.view.uhpAngle, false) : null; } }),
    url: nothing({ noteFresh: (v) => { told.push(v); } }),
    play: nothing({ asked: () => ({}), takeUp: () => true }),                   // (Play goes on: no frame is asked for)
  });
  const ask = { marksDefault: () => true, activeChart: () => chart, clampPatZoom: (z) => z, onBand: () => chart === 'band', radialRefused: () => false, viewOf };
  createPageLoad({ page, ask, parts, dom: { $: () => nothing() } }).load(makeModel(parseSignature(sig)));
  assert.equal(told.length, 1, `${sig}: told once`);
  return { told: told[0], stands: viewToken(page.view.m) };
}

test('the address of a surface that is typed is told from the place that a bare one opens in, whichever chart is up', () => {
  for (const [sig, chart, moves] of [['23i', 'uhp', true], ['237', 'uhp', true], ['iii', 'uhp', true], ['3333', 'uhp', false], ['23i', 'disc', false], ['532', 'lee', true], ['*532', 'mercator', true], ['532', 'globe', false]]) {
    const { told, stands } = typed(sig, chart), home = viewToken(makeModel(parseSignature(sig)));
    assert.equal(told, home, `${sig}, ${chart}`);
    assert.equal(stands !== home, moves, `${sig}, ${chart}: it stands at ${stands}, and a bare one opens at ${home}`);
  }
});
