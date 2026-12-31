// mini-view.js — how the Pattern stands in its pane, in words that Orbiflow Mini can take up (mini-link.js): what this page's address says with fewer digits, or in words of its own.
//
//   miniView(m, chart, zoom, disc, way)    the words z, pan, v and way of the surface m in this chart, so near, on this disc. way: the way that Play goes (play-told.js), or null
//
// The zoom is as an address of this page tells it (page-ask.js, zoomTold), and Mini knows how large that is in each chart (mini/full.js).

import { BAND_ID } from './chart-ids.js';
import { asBall, isOfTubes } from './chart-kinds.js';
import { ZOOM_MAX, chartGeom } from './chart.js';
import { isRosette } from './euclid-chart.js';
import { rosetteMiddle } from './euclid-rosette.js';
import { inv, mul, rot, tx, ty } from './hyp.js';
import { deepInPane, exitDeepToChart } from './hyp-deep-zoom.js';
import { NEAREST } from './mini-link.js';
import { viewToken } from './model.js';
import { placeUnit } from './place-hand.js';
import { wayFrom } from './play-told.js';
import { isRingGeom, ringOfPx, ringRadiusAt } from './ring-chart.js';
import { bandHeight, stripOfPx } from './strip-chart.js';

const said = (v, places) => String(+v.toFixed(places)), list = (vs, places) => vs.map((v) => said(v, places)).join('_');
/** So near and so far aside, as near as Mini goes: what is in the middle of the window stays there. The zoom to the sixth place, for with the address's three the edge of a window can be a px off. */
const lens = (zoom, off) => { const part = Math.min(1, NEAREST / zoom); return { z: said(zoom * part, 6), pan: list(off.map((v) => v * part), 7) }; };

/**
 * The camera of a zoom past 16 times (hyp-deep-zoom.js) as the chart would have it: its zoom, how far aside its middle is, and S, the motion from the camera's frame to the chart's. A band has no place of its own in this page's pane, and in Mini
 * it has one: its middle line is half of its width away from the edge that the camera knows. (On an upright pane it stands upright here, and lies level there: the same place is in the middle.)
 */
function onChart(deep, chart, disc) {
  const { width: W, height: H } = disc.rect(), fitW = disc.fitW(), G = chartGeom(chart, W, H, 0, 1, fitW), band = deep.chartId === BAND_ID, there = deepInPane(deep, band ? G.SBase : G.RpxBase, !!G.upright);
  const { zoom, viewOffX, viewOffY, T_exit } = exitDeepToChart(there, W, H, G.RpxBase, G.SBase, fitW);
  if (!band) return { zoom, off: [viewOffX, viewOffY], S: inv(T_exit) };
  const unit = G.SBase * zoom, up = -(0.5 * Math.PI * unit - there.h0Px) * (there.nx + there.ny);        // (px: how far the pane's middle is above that line)
  return { zoom, off: [0, up / G.RpxBase], S: there.mode === 2 ? mul(ty(Math.asinh(Math.tan(up / unit))), rot(G.upright ? Math.PI / 2 : 0)) : inv(T_exit) };
}

/**
 * What Mini shows of a tube on the geodesic strip or on the ring, which it has not, on its band (mini-link.js, likeOf): what is in the middle of the pane is there too, and as large along the waist. The ring has a hole in its middle: there it is the place at the
 * top of its waist. (Until Wed 30 Dec 2026 the zoom went along as a number: the strip's picture was 1.6 times as large in Mini, and the ring's 3.5 times)
 */
function onBand(m, disc) {
  const { width: W, height: H } = disc.rect(), { innerWidth: w = W, innerHeight: h = H } = globalThis, G = disc.hypGeom(), isRing = isRingGeom(G), [s, d] = isRing ? ringOfPx(G, disc.fitW() / 2, H / 2) : stripOfPx(G, W / 2, H / 2);
  // (x: how far along the waist it stands, and y: how high on the band. S: so many px has a unit of the waist on the band, on which every length along it is as long as there)
  const [x, y] = !isRing ? [s, bandHeight(d)] : Math.abs(d) < Math.PI / 2 ? [s, d] : [0, 0], { SBase } = chartGeom('band', W, H);
  // (and no more than eleven units to either side of Mini's window: from there on a card runs out of digits (strip-chart.js, STRIP_ALONG), and in a window of 1920 by 500 the ring's band ended in noise)
  const S = Math.max((SBase * Math.PI * w) / (22 * Math.min(w, h)), isRing ? G.rn * ringRadiusAt(G, y) : G.S);
  return { ...lens(S / SBase, [0, (y * S) / placeUnit(W, H)]), v: viewToken({ ...m, st: { ...m.st, view: mul(tx(-x), m.st.view) } }) };
}

export function miniView(m, chart, zoom, disc, way = null) {
  const { off, deep } = disc.placed(), along = (w) => (w ? { way: list(w, 10) } : null);
  if (deep) {
    const { zoom: near, off: aside, S } = onChart(deep, chart, disc);
    return { ...lens(near, aside), v: viewToken({ ...m, st: { ...m.st, view: mul(S, m.st.view) } }), ...along(way && wayFrom(way, S)) };
  }
  if (m.kind === 'H' && isOfTubes(chart)) return { ...onBand(m, disc), ...along(way) };
  // (nearer than that a ball has words that Mini cannot read, and mini-link.js reads them. The inverted plane Mini has not)
  if (asBall(chart)) return { ...(chart === 'inverted' || zoom > ZOOM_MAX ? null : { z: said(zoom, 6) }), ...along(way) };
  // (every rosette has its point in the middle there. A hand slides the plain plane here, and it is the picture that is aside)
  const [x, y] = isRosette(m) ? rosetteMiddle(m.st.view) : [0, 0], by = disc.scaleE / disc.RpxBase();
  return { ...lens(zoom, [off[0] + by * x, off[1] - by * y]), ...along(way) };
}
