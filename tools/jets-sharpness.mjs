// Offline catalog survey. node tools/jets-sharpness.mjs [laptop|pixel-10|…] > survey.json
// One Pattern viewport, full grids at rest. This estimates projected parent dye spacing.
// It excludes child and cusp patches, motion, filtering, edge fades and device timings.
// A row describes a decoded catalog model at zoom 1, before any Play movement.
// The chart summary is the median of each metric over those rows. H and E use
// the quality meter's scalar estimate. S uses the largest projected cube step.
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {FAMOUS} from '../src/famous-data.js';
import {decode} from '../src/model.js';
import {picToDomMatrix, buildFluidDomain, tcSigOf} from '../src/fluid-domain.js';
import {tcSet, tcClear, tcGet, tcParse} from '../src/tc-store.js';
import {euclidSubtype, euclidChartsFor, euclidChartGeom, defaultRiemannView, unprojectEuclid, projectEuclid} from '../src/euclid-chart.js';
import { modelOfEuclid } from '../src/euclid-model.js';
import { flatFit, rosetteWhole, ROSETTE_WHOLE, ROSETTE_VIEW } from '../src/euclid-rosette.js';
import {sphereSubtype, sphereChartsFor, sphereChartGeom, sphereScaleAt, unprojectSphere} from '../src/sphere-chart.js';
import {CHARTS} from '../src/chart.js';
import * as fluidPlan from '../src/plan-fluid.js';
import * as sphere from '../src/plan-fluid-sphere.js';
import {computeViewportPptGrid, cubeStepCss} from '../src/fluid-quality.js';
import {inkPitchH} from '../src/fluid-ppt.js';
import {pick} from './lib/devices.mjs';
import {precoded, ascii} from './jets-list.mjs';
import {apply3, transpose3} from '../src/gl-math.js';
import {createFunnelAim} from '../src/funnel-aim.js';
import {createPageState} from '../src/page-state.js';
import {catalogAxis} from '../src/uhp-axis.js';

const exampleHash = 'k=*22i&chart=ring&print=jets&tc=p3.021.102.012_t2.0.0.1&v=0.2508167_0_0&z=1.037';
const famous = new Set(FAMOUS.entries.map(e => ascii(e.ascii)));
const charts = m => m.kind === 'H' ? CHARTS : m.kind === 'S' ? sphereChartsFor(sphereSubtype(m)) : euclidChartsFor(euclidSubtype(m));
const round = x => Number(x.toPrecision(6));
const quantile = (values, q) => {
  const a = [...values].sort((x, y) => x - y), i = q * (a.length - 1), j = Math.floor(i);
  return a[j] + (i - j) * (a[Math.ceil(i)] - a[j]);
};

function spatial(samples, W, H) {
  const n = samples.length, vals = samples.map(p => p.ppt);
  if (!n || vals.some(x => !(x > 0 && Number.isFinite(x)))) throw new Error('Invalid parent-grid spacing');
  // Include ties at a quartile boundary so one side of a row or annulus never dominates.
  const band = (f, side) => {
    const edge = quantile(samples.map(f), side < 0 ? 0.25 : 0.75);
    return round(quantile(samples.filter(p => side * (f(p) - edge) >= -1e-6).map(p => p.ppt), 0.5));
  };
  const y = p => p.sy, r = p => Math.hypot(p.sx - W / 2, p.sy - H / 2);
  const p10 = quantile(vals, 0.1), p90 = quantile(vals, 0.9);
  return {n, p10: round(p10), p50: round(quantile(vals, 0.5)), p90: round(p90), p95: round(quantile(vals, 0.95)),
    spread: round(p90 / p10), top: band(y, -1), bottom: band(y, 1), inner: band(r, -1), outer: band(r, 1)};
}

function euclidOpts(m, W, H, zoom) {
  const subtype = euclidSubtype(m);
  const det = subtype === 'wallpaper' && m.euclid ? modelOfEuclid(m.st)?.det : 0;
  const cellScale = det > 4.01 ? 2 / Math.sqrt(det) : 1;
  const fit = subtype !== 'rosette' ? {cellScale} : rosetteWhole(m.st.rosette) ? {whole: ROSETTE_WHOLE} : {cover: ROSETTE_VIEW};
  return {subtype, scaleE: flatFit(W, H, fit) * zoom, cellScale, riemannView: defaultRiemannView(subtype)};
}

function visible(d, G, Vi, {sx, sy}) {
  // The rectangular E grid also counts blank space outside the printed strip and rosette.
  const {p} = unprojectEuclid(G, sx, sy);
  const [x, y] = apply3(Vi, p);
  if (d.frieze) return Math.abs(y) <= d.stripHalf;
  const center = 0.5 * d.rosette.cell;
  return Math.hypot(x - center, y - center) <= center * d.rosette.rim;
}

function ringProfile(d, G, view, dye, sim) {
  const cell = [Math.hypot(...d.e1), Math.hypot(...d.e2)];
  // A ring is conformal. The two world texel axes can nevertheless differ in length.
  const points = [-1, -0.5, 0, 0.5, 1].map(f => {
    const [x, y, scale] = projectEuclid(G, apply3(view, [0, f * d.stripHalf, 1]));
    const step = n => cell.map(len => round(len * scale / n));
    return {stripY: f * d.stripHalf, radius: round(Math.hypot(x - G.cx, y - G.cy)), dye: step(dye), velocity: step(sim)};
  });
  return {cell, copies: d.tc?.N || 1, points};
}

function measure(hash, chart, viewport, aim) {
  const {W, H, renderDpr, ...dev} = viewport;
  const params = new URLSearchParams(hash), sig = params.get('k'), zoom = Number(params.get('z')) || 1;
  const m = decode(hash);
  const uhpAngle = chart === 'uhp' ? aim.uhpAngleFor(m, chart) : 0;
  // Match openAxis() before the camera and the domain are sampled.
  if (chart === 'uhp') catalogAxis(m, uhpAngle, params.has('v'));
  if (params.has('tc')) tcSet({...tcParse(params.get('tc')), sig: tcSigOf(m)});
  const d = buildFluidDomain(m), kind = m.kind;
  if (!d) throw new Error('No Jets domain for ' + sig);
  if (params.has('tc') && !d.tc) throw new Error('Saved time/colour assignment did not load');
  const base = fluidPlan.base(dev, sphere, {});
  const cam = picToDomMatrix(m, d);
  const opts = {W, H, zoom, uhpAngle, gridSize: 9, maxFoldSteps: base.MAX_FOLD_STEPS, ...cam};
  const lastCanvasW = Math.round(W * renderDpr), lastCanvasH = Math.round(H * renderDpr);
  const row = {sig, kind, chart, zoom};
  if (kind === 'S') {
    const G = d.group.length, Gs = sphereChartGeom(chart, W, H, cam.peircePan, zoom);
    row.simRes = sphere.simFaceRes(dev, {G, lowTier: false, BASE_SIM_RES: base.SPHERE_SIM_FACE_RES});
    row.dyeFaceRes = sphere.dyeFaceRes(dev, {G, Gs, wPx: lastCanvasW, tier: 0, curLowTier: false, BASE_DYE_RES: base.SPHERE_DYE_FACE_RES});
    row.dyeRes = 2 * row.dyeFaceRes; // Same nominal width as the telemetry.
    const inverse = transpose3(cam.view);
    const {samples} = computeViewportPptGrid(d, chart, {...opts, dyeRes: row.dyeRes});
    // The grid returns nominal spacing. Reuse its corrected cube-face metric per site.
    for (const s of samples) {
      const {p} = unprojectSphere(Gs, s.sx, s.sy);
      s.ppt = cubeStepCss(Gs, inverse, p, apply3(inverse, p), row.dyeFaceRes, sphereScaleAt(Gs, p));
    }
    return {...row, ...spatial(samples, W, H)};
  }
  const [domHx, domHy] = d.domHalf || [0.96, 0.96];
  const plan = {...base, domain: d, chart, zoom, tier: 0, displayFilter: 'catmull', stepRate: 1, powerVrD: false,
    dyeOnlyNow: false, lastCanvasW, lastCanvasH, domHx, domHy, DYE_RES: base.DYE_RES_FLAT,
    inkPitch: kind === 'H' ? inkPitchH(chart, lastCanvasW, lastCanvasH, zoom, Math.max(domHx, domHy), base.DYE_RES_FLAT) : 0};
  row.dyeRes = fluidPlan.dyeRes(dev, plan);
  row.simRes = fluidPlan.simRes(dev, plan);
  if (kind === 'E') Object.assign(opts, euclidOpts(m, W, H, zoom));
  let {samples} = computeViewportPptGrid(d, chart, {...opts, dyeRes: row.dyeRes});
  if (d.frieze || d.rosette) {
    const Ge = euclidChartGeom(chart, W, H, opts);
    samples = samples.filter(p => visible(d, Ge, cam.Vi, p));
    if (chart === 'ring') row.profile = ringProfile(d, Ge, m.st.view, row.dyeRes, row.simRes);
  }
  return {...row, ...spatial(samples, W, H)};
}

function summarize(rows) {
  const groups = [...new Set(rows.map(r => r.chart))];
  return groups.map(chart => {
    const set = rows.filter(r => r.chart === chart);
    const median = key => round(quantile(set.map(r => r[key]), 0.5));
    const worst = set.reduce((a, b) => a.p95 >= b.p95 ? a : b);
    return {chart, count: set.length, p50: median('p50'), p95: median('p95'), spread: median('spread'),
      top: median('top'), bottom: median('bottom'), inner: median('inner'), outer: median('outer'),
      maxP95: worst.p95, worstSig: worst.sig};
  });
}

export function survey(device = 'laptop', signatures = precoded()) {
  const [screen, more] = pick(device);
  if (more) throw new Error('Choose a single screen profile');
  const {width: W, height: H} = screen.viewport, isPhone = screen.touch && W < 600;
  const viewport = {W, H, dpr: screen.dpr, isPhone, isTouch: screen.touch,
    gpuClass: isPhone ? 'mobile_mid' : screen.touch ? 'tablet_high' : 'desktop_high'};
  const maxArea = fluidPlan.maxRenderArea(viewport, {tier: 0});
  viewport.renderDpr = Math.min(2, screen.dpr, Math.sqrt(maxArea / (W * H)));
  const rows = [], skipped = [], aim = createFunnelAim({ page: createPageState() }), saved = tcGet();
  tcClear();
  try {
    for (const sig of signatures) {
      const hash = 'k=' + sig, m = decode(hash), list = charts(m);
      if (!buildFluidDomain(m)) {
        skipped.push({sig, charts: list, reason: 'No Jets domain'});
        continue;
      }
      for (const chart of list) rows.push({...measure(hash, chart, viewport, aim), famous: famous.has(sig)});
    }
    const example = {hash: exampleHash, ...measure(exampleHash, 'ring', viewport, aim)};
    return {viewport, units: 'CSS pixels per parent dye texel', summary: summarize(rows), rows, skipped, example};
  } finally {
    tcSet(saved);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--write') {
    const profiles = {laptop: survey('laptop'), phone: survey('pixel-10')};
    writeFileSync(new URL('../docs/reports/sharpness/profiles.js', import.meta.url),
      '// Generated by node tools/jets-sharpness.mjs --write\nconst profiles = ' + JSON.stringify(profiles) + ';\n');
  } else {
    console.log(JSON.stringify(survey(process.argv[2]), null, 2));
  }
}
