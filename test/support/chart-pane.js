// chart-pane.js — the pattern's pane as disc.js has it, in any chart and with no canvas: what the overlay of the lit generator
// (tc-over.js) asks of it. The charts' own geometry, so a mark lies on it where the page's would.
import { CHARTS, CHARTS_MORE, CHARTS_OFFERED, chartGeom, project, unproject, scaleAt, viewRadius } from '../../src/chart.js';
import { SPHERE_CHARTS, projectSphere, unprojectSphere, sphereChartGeom, sphereScaleAt, sheetScreen, isSheetChart } from '../../src/sphere-chart.js';
import { euclidChartGeom, euclidChartsFor, euclidScaleAt, euclidSubtype, euclidViewRadius, projectEuclid, unprojectEuclid } from '../../src/euclid-chart.js';
import { GLOBE_ID } from '../../src/chart-ids.js';

/** Every chart there is for the surface m, those of the long list of views among them. */
export const chartsOf = (m) => (m.kind === 'H' ? [...new Set([...CHARTS, ...CHARTS_OFFERED, ...CHARTS_MORE])] : m.kind === 'S' ? SPHERE_CHARTS : euclidChartsFor(euclidSubtype(m)));

/** The pane that shows m in `chart`. `pane.zoom`, `pane.pan` (a sheet's slide) and `pane.riemannView` may be moved. */
export function chartPane(m, chart, { W = 1376, H = 894, zoom = 1 } = {}) {
  const { kind } = m, sub = kind === 'E' ? euclidSubtype(m) || 'wallpaper' : null;
  const pane = { kind, chart: kind === 'H' ? chart : 'disc', sphereChart: kind === 'S' ? chart : 'globe', euclidChart: kind === 'E' ? chart : 'plane', zoom, pan: [0, 0], riemannView: undefined };
  const G = () => (kind === 'H' ? chartGeom(chart, W, H, 0, pane.zoom) : kind === 'S' ? sphereChartGeom(chart, W, H, pane.pan, pane.zoom)
    : euclidChartGeom(chart, W, H, { subtype: sub, zoom: pane.zoom, riemannView: pane.riemannView }));
  pane.hypGeom = pane.sphereGeom = pane.euclidGeom = G;
  pane.toPoint = (x, y) => (kind === 'H' ? unproject(G(), x, y) : kind === 'S' ? unprojectSphere(G(), x, y) : unprojectEuclid(G(), x, y));
  pane.toScreen = (p, near = null) => {
    const g = G();
    if (kind === 'S') {
      if ((g.chartId === GLOBE_ID || chart === 'projdisc') && p[2] < 0) return null;
      if (isSheetChart(g.chartId)) return sheetScreen(g, p, near);
    }
    const q = kind === 'H' ? project(g, p) : kind === 'S' ? projectSphere(g, p) : projectEuclid(g, p);
    return Number.isFinite(q[0]) && Number.isFinite(q[1]) ? [q[0], q[1]] : null;
  };
  pane.unitAt = (p) => 1 / (kind === 'H' ? scaleAt(G(), p) : kind === 'S' ? sphereScaleAt(G(), p) : euclidScaleAt(G(), p));
  pane.radius = () => (kind === 'H' ? viewRadius(G()) : kind === 'S' ? 2 : euclidViewRadius(G()));
  pane.paintView = () => { const g = G(); return { cx: g.cx, cy: g.cy, zoom: pane.zoom }; };
  return pane;
}
