import test from 'node:test';
import assert from 'node:assert/strict';
import { pick } from '../tools/lib/devices.mjs';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, picToDomMatrix } from '../src/fluid-domain.js';
import { createClocksView } from '../src/clocks-view.js';
import { chartGeom, project, unproject } from '../src/chart.js';
import { defaultRiemannView, euclidChartGeom, projectEuclid, unprojectEuclid, spinRiemannView } from '../src/euclid-chart.js';

// Each of these camera moves leaves the model's view matrix, chart and zoom unchanged.
// Check the paths actually painted: state().at projects afresh even when the canvas is stale.
const { viewport } = pick('ipad-chrome')[0], { width, height } = viewport;
function camera(chart, moved) {
  if (chart === 'uhp') {
    const G = chartGeom(chart, width, height, moved ? 0.45 : 0, 2);
    return { chart, uhpAngle: G.uhpAngle, zoom: G.zoom, hypGeom: () => G,
      toScreen: p => project(G, p), toPoint: (x, y) => unproject(G, x, y) };
  }
  const opts = { subtype: 'rosette' };
  if (moved && chart === 'riemann') opts.riemannView = spinRiemannView(defaultRiemannView(opts.subtype), 0.45);
  if (moved && chart === 'logpolar') opts.lpPanY = 0.25;
  const G = euclidChartGeom(chart, width, height, opts);
  return { euclidChart: chart, riemannView: G.riemannView, lpPanY: G.lpPanY, euclidGeom: () => G,
    toScreen: p => projectEuclid(G, p), toPoint: (x, y) => unprojectEuclid(G, x, y) };
}

for (const print of ['Scrolls', 'Clocks']) for (const chart of ['riemann', 'logpolar', 'uhp']) {
  test(`${print} redraws after changing the ${chart} projection alone`, t => {
    const saved = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 1;
    t.after(() => { if (saved === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = saved; });
    const m = makeModel(chart === 'uhp' ? '23∞' : '3.'), base = baseFluidDomain(m);
    const disc = { rect: () => viewport, ...camera(chart, false) };
    let paths;
    const ctx = { setTransform() {}, beginPath() {}, fill() {}, lineTo() {}, bezierCurveTo() {}, arc() {},
      clearRect() { paths = []; }, moveTo(x, y) { paths.push([x, y]); } };
    function draw() {
      const view = createClocksView({
        canvas: { getContext: () => ctx }, getModel: () => m, getBase: () => base, getPlan: () => null,
        getDisc: () => disc, foldedToPiece: () => picToDomMatrix(m, base).M,
      });
      view.setOn(true, print === 'Scrolls');
      view.seek(1.5);
      return view;
    }
    const view = draw(), before = paths;
    Object.assign(disc, camera(chart, true));
    view.sync();
    const moved = paths;
    draw();
    assert.ok(before.length && paths.length);
    assert.notDeepEqual(paths, before, 'the camera move displaces the scrolls');
    assert.deepEqual(moved, paths, 'the next frame matches a fresh layout at the new projection');
  });
}
