// The ring by the disc's rim in which the copies of a print go out: some 20 to 10 px off it at 16 times, and what is nearer is bare ground, or the light of the print (src/chain-gl-rim.js). Past 16 times the picture has a camera of its own, whose list
// goes on to the rim. Until Mon 28 Dec 2026 the ring was gone in the one picture in which a zoom passed 16, and came back in one on the way out. It closes by and by now (src/chain-gl-insts.js, sceneEnds), for all that goes out there: what is filled
// by the pixel's own place, a band by its copy's, the print's light in the ground, and what a flick counts as print.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chartGeomAt, unproject, viewRadius } from '../src/chart.js';
import { fadeZ, sceneEnds } from '../src/chain-gl-insts.js';
import { KEPT_DEEP_FS, KEPT_FS } from '../src/chain-gl-kept.js';
import { isBareByRim, tellRim } from '../src/chain-gl-rim.js';
import { COMMA_FS, GROUND_FS, RIBBON_VS } from '../src/chain-gl-shaders.js';
import { bindDeepUniforms, deepUnproject, enterDeepFromChart } from '../src/hyp-deep-zoom.js';
import { featuresOf, makeModel } from '../src/model.js';
import { rims } from '../src/pattern.js';
import { rimsMapToCollar } from '../src/page-scene.js';
import { parseSignature } from '../src/signature.js';
import { shader } from './_glsl-card.js';

const [W, H, R0, END] = [1284, 1080, 420, 6.95];
/** A chart at `zoom` times whose rim runs down the window 140 px from its left side (`off`: less than 0, beside it); `own`: with the camera that it has past 16. */
function view(zoom, own, chart = 'disc', off = 140) {
  const R = R0 * zoom, more = own ? enterDeepFromChart(Object.assign(chartGeomAt(chart, W, H, 0, off + R, 500, R, zoom), { RpxBase: R0 }), W, H, Math.log(zoom)).deep : null;
  return Object.assign(chartGeomAt(chart, W, H, 0, off + R, 500, R, zoom, more), { RpxBase: R0 });
}
/** The places `d` px inside of that rim. */
const inside = (G, d) => [-0.04, 0, 0.05].map((a) => [G.cx - (G.Rpx - d) * Math.cos(a), G.cy + (G.Rpx - d) * Math.sin(a)]);
/** What a program of the painter is told of the view. */
function told(G, end = END) {
  const set = { uSize: [W, H], uCssSize: [W, H], uDpr: 1, uChart: G.chartId, uCenter: [G.cx, G.cy], uRpx: G.deep ? 1 : G.Rpx, uFadeZ: fadeZ(G, end) || [0, 0], uRound: [G.cx, H - G.cy, G.Rpx], uStraight: [0, 1], uBend: 0 };
  bindDeepUniforms({ uniform4f: (k, ...v) => { set[k] = v; } }, { uDeepAxis: 'uDeepAxis', uDeepRim: 'uDeepRim' }, G);
  return set;
}
const placed = (G, x, y) => (G.deep ? deepUnproject(G.deep, W, H, x, y) : unproject(G, x, y))?.p;
/** What each thing that goes out by the rim asks, of the place (x, y): how much of it is there, by the fade `z`. */
const WAYS = {
  'a fill, by its pixel': () => { const sh = shader(COMMA_FS); return (G, x, y, end) => { sh.set({ ...told(G, end), vCssPos: [x, y] }); return sh.call('hypEdgeFade'); }; },
  'a band, by its copy': () => { const sh = shader(RIBBON_VS); return (G, x, y) => { const set = told(G), p = placed(G, x, y); sh.set(set); const z = p ? sh.call('outAt', p) : Infinity, t = Math.min(1, Math.max(0, (z - set.uFadeZ[0]) / (set.uFadeZ[1] - set.uFadeZ[0] || 1))); return set.uFadeZ[1] > 0 ? 1 - t * t * (3 - 2 * t) : 1; }; },
  'the print in a flick': () => { const [chart, own] = [KEPT_FS, KEPT_DEEP_FS].map(shader); return (G, x, y) => { const sh = G.deep ? own : chart; sh.set(told(G)); return sh.call('printAt', sh.call('placeAt', [x, H - y])); }; },
};

test('as a zoom passes 16 times the ring by the rim is as wide as it was, for what is filled, for the bands and for a flick', () => {
  const G = view(16, false), own = view(16, true);
  for (const [what, make] of Object.entries(WAYS)) {
    const ask = make(); let seen = 0;
    for (const d of [3, 7, 10, 13, 14, 15, 16, 17, 18, 19, 20, 22, 24, 30, 90]) for (const [x, y] of inside(G, d)) {
      const was = ask(G, x, y), is = ask(own, x, y); if (was > 0.05 && was < 0.95) seen++;
      assert.ok(Math.abs(was - is) < 0.02, `${what}, ${d} px inside of the rim: ${is.toFixed(3)} of it in the camera's own picture, and ${was.toFixed(3)} in the chart's`);
    }
    assert.ok(seen > 5, `${what}: ${seen} places in the ring`);
  }
});

test('the ground of a print whose light the rim has goes over with it', () => {
  const model = makeModel(parseSignature('3333')), feats = featuresOf(model), print = { model, colors: feats.map((x) => x.color), ribbon: 0.075, edgeRgb: [0.07, 0.09, 0.09], collar: rimsMapToCollar(rims(model, Object.fromEntries(feats.map((f) => [f.key, 0]))), feats), commas: null };
  const sh = shader(GROUND_FS), light = (G, x, y) => {
    const set = { ...told(G), uOpaqueRim: 0, uGround: [0, 0, 0] }, put = (k, ...v) => { set[k] = v; }, frame = { ...print, G, isDisc: !G.deep, gRgb: [0, 0, 0], sceneR: END, pxUnit: 0, sharpLinear: true };
    tellRim({ uniform4f: put, uniform3f: put, uniform2f: put, uniform1i: (k, v) => { set[k] = v; } }, Object.fromEntries(['uPast', 'uRound', 'uFadeZ', 'uByCopy'].map((k) => [k, k])), frame);
    assert.equal(isBareByRim(frame), !!G.deep && !(sceneEnds(G, END) > 0)); sh.set(set);
    return sh.call('groundAt', [x, y]).reduce((sum, v) => sum + v, 0) / 3;
  };
  const G = view(16, false), own = view(16, true), all = light(G, ...inside(G, 1)[1]);
  assert.ok(all > 0.02, `by the rim the ground has ${all} of white`);
  for (const d of [1, 3, 5, 7, 9, 11, 14, 20, 40]) for (const [x, y] of inside(G, d)) assert.ok(Math.abs(light(own, x, y) - light(G, x, y)) < 0.03 * all, `${d} px inside of the rim: ${light(own, x, y)} and ${light(G, x, y)}`);
  // (how far off the rim it has gone to half)
  const half = (zoom) => { const at = view(zoom, true); let d = 0; while (d < 60 && light(at, ...inside(at, d + 0.5)[1]) > 0.5 * all) d += 0.5; return d; };
  const [first, later, last] = [16, 20, 40].map(half);
  assert.ok(first > 10 && later > 0.2 * first && later < 0.5 * first && last === 0, `the ring of light is ${first} px wide at 16 times, ${later} at 20 and ${last} at 40`);
});

test('past 16 times the ring closes by and by, and leaves nothing where it goes; no other chart has one there, nor the disc far from its rim', () => {
  const half = (zoom) => { const G = view(zoom, zoom > 16), z = fadeZ(G, END); return z ? (2 * G.Rpx) / (z[0] + z[1]) : 0; };   // (px from the rim to its middle)
  const zooms = Array.from({ length: 64 }, (_, i) => 16 * Math.exp(0.012 * i)), wide = zooms.map(half);
  wide.forEach((w, i) => assert.ok(i === 0 || (w < wide[i - 1] && (w > 0.92 * wide[i - 1] || wide[i - 1] < 0.8)), `at ${zooms[i].toFixed(1)} times it is ${w.toFixed(2)} px wide, and was ${(wide[i - 1] ?? 0).toFixed(2)}`));
  assert.ok(wide[0] > 8 && wide.at(-1) === 0, wide.map((w) => w.toFixed(1)).join(' '));
  // (a zoom leaves that camera at 15.5 times: from 16 down to there the ring is the chart's own)
  assert.equal(sceneEnds({ chartId: 0, deep: { mode: 1, logZ: Math.log(15.7) } }, END), END);
  for (const chart of ['klein', 'uhp', 'band']) assert.equal(fadeZ(view(17, true, chart), END), null, chart);
  assert.equal(fadeZ({ chartId: 0, deep: { mode: 2, logZ: Math.log(17) } }, END), null, 'far inside');
  assert.equal(fadeZ(view(17, true), 0), null, 'a scene with no end');
});

test('the ring lies by the rim and not in the window: with the rim beside that, nothing which the chart\'s own picture has whole goes out in the camera\'s', () => {
  const ask = WAYS['a fill, by its pixel'](), short = []; let whole = 0, near = 0;
  // (the list goes by the window, and its end is told from the middle of the camera, viewRadius: with the rim beside the window that is two or three from there, and under a slider on a slow machine it comes nearer still. Taken for an end told from
  // the disc's own middle it lay in the middle of the window, and a third of that was bare)
  for (const zoom of [16.01, 17, 20, 28]) for (const off of [-6, -60, -200, -400, -800, -2000]) {
    const own = view(zoom, true, 'disc', off), G = view(zoom, false, 'disc', off), end = viewRadius(own);
    if (end < 5) near++;
    for (const sceneR of [end, 3.4]) for (const x of [1, 40, 120, 300, 700, 1200]) for (const y of [20, 500, 1060]) {
      const was = ask(G, x, y, viewRadius(G)), is = ask(own, x, y, sceneR); if (was > 0.999) whole++;
      if (is < was - 0.02) short.push(`${zoom} times, the rim ${-off} px beside the window, the list to ${sceneR.toFixed(2)}: at ${x}, ${y} there is ${is.toFixed(2)} of the print, and ${was.toFixed(2)} in the chart's own picture`);
    }
  }
  assert.ok(whole > 500 && near > 8, `${whole} places whole, ${near} windows whose list ends near by`);
  assert.deepEqual(short.slice(0, 5), [], `${short.length} places`);
});
