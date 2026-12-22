// draw-pole.js — Draw round the pole of Riemann's sphere, where the copies are too small to be laid one by one: a cell of the
// plane with all the drawing's ink in it, laid by the chip over the ball as far as the copies reach (draw-tile-gl.js), or
// where there is no chip, the ink's mean, fading.

import { sized } from './print-canvas.js';
import { poleCopies } from './draw-tile.js';
import { pixelsOf, blank } from './draw-tiles.js';

const TAU = 2 * Math.PI;

function computePremulMean(cv, step = 1) {
  const w = cv.width, h = cv.height, g = cv.getContext('2d', { willReadFrequently: true });
  const d = g.getImageData(0, 0, w, h).data;
  let sr = 0, sg = 0, sb = 0, sa = 0, n = 0;
  for (let y = 0; y < h; y += step) {
    let row = 4 * y * w;
    for (let x = 0; x < w; x += step, row += 4 * step) {
      const a = d[row + 3] / 255;
      if (a > 0) { sr += (d[row] / 255) * a; sg += (d[row + 1] / 255) * a; sb += (d[row + 2] / 255) * a; sa += a; }
      n++;
    }
  }
  return n > 0 ? [sr / n, sg / n, sb / n, sa / n] : [0, 0, 0, 0];
}
/** The canvas `cv` (null: a new one, whose pixels will be read back) for the pole's cell, side by side px. */
const cellCanvas = (cv, side) => { if (!cv) { cv = document.createElement('canvas'); cv.getContext('2d', { willReadFrequently: true }); } return sized(cv, side, side); };

/**
 * The pole of a Draw view. `state`: what the view's parts share (createDrawView, `state`); `painter`: createDrawPaint's; `tiles`:
 * createDrawTiles's; `canvas`: the view's.
 *   prepare(pr, t, dt)      the cell's picture and how it lies on the ball: { src, texKey, opts }, or null where nothing is to be laid
 *   paintInto(g, pr, t, dt) it, onto the canvas g
 *   forget()                the cell is painted anew
 */
export function createDrawPole(state, painter, tiles, canvas) {
  const { paint, widest } = painter, { hideKey } = tiles, tileGl = tiles.gl;
  let stillCv = null, dynCv = null, stillKey = '', dynKey = '', stillMean = [0, 0, 0, 0], dynMean = [0, 0, 0, 0], texKeyUp = '', cellCopies = null;
  function prepare(pr, t, dt) {
    const { set, live, reach } = state, pole = pr.pole;
    if (!pole || typeof document === 'undefined') return null;
    const cell = pole.cell, side = cell.reps.length > 24 ? 512 : 256, scale = side / Math.max(cell.la, cell.lb);
    const pad = reach + 0.5 * widest(pr);
    const stillK = [set ? set.N : 1, cell.la.toFixed(4), cell.lb.toFixed(4), side, pr.rev, pr.dark ? 1 : 0, pr.tc ? 1 : 0, hideKey(), pad.toFixed(3)].join('|');
    const poleCarrier = {
      rigid: true, whole: true, peirce: null,
      put: (PM, x, o) => {
        o[0] = (PM[0] * x[0] + PM[1] * x[1] + PM[2] * x[2]) * scale;
        o[1] = (PM[3] * x[0] + PM[4] * x[1] + PM[5] * x[2]) * scale;
        o[2] = scale; o[3] = 1;
        return 1;
      },
    };
    const setCellTransform = (g) => {
      const sc = side / scale, L = cell.Li, ox = cell.o[0], oy = cell.o[1];
      blank(g, side, side);
      g.setTransform(sc * L[0], sc * L[2], sc * L[1], sc * L[3], -side * (L[0] * ox + L[1] * oy), -side * (L[2] * ox + L[3] * oy));
    };
    const hide = live && live.hide ? live.hide : null;
    const strokeItems = hide ? pr.items.filter((it) => it.type === 'stroke' && !hide.has(it.id)) : pr.items.filter((it) => it.type === 'stroke');
    const hasDyn = !!(live && (live.parts || (live.items && live.items.length))) || pr.items.some((it) => (it.type !== 'stroke' || it.beads > 0) && !(hide && hide.has(it.id)));
    if (stillK !== stillKey || !stillCv) {
      stillCv = cellCanvas(stillCv, side);
      cellCopies = poleCopies(cell, pad, scale);
      const g = stillCv.getContext('2d', { willReadFrequently: true });
      setCellTransform(g);
      const keep = { ...state.last };
      paint(g, { ...pr, W: side, H: side, C: poleCarrier, copies: cellCopies, peirce: null, tiles: null, items: strokeItems, fine: true, arcs: false, pole: null, noSel: true }, 0, 0, 'still');
      state.last = keep;
      stillMean = hasDyn ? [0, 0, 0, 0] : computePremulMean(stillCv, side > 256 ? 2 : 1);
      stillKey = stillK;
      dynKey = '';
    }
    let src = stillCv, mean = stillMean, texKey = stillK;
    if (hasDyn) {
      const dynK = stillK + '|' + t.toFixed(4) + '|' + (live ? live.rev || 0 : 0);
      if (dynK !== dynKey || !dynCv) {
        dynCv = cellCanvas(dynCv, side);
        const g = dynCv.getContext('2d', { willReadFrequently: true });
        setCellTransform(g);
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(stillCv, 0, 0); g.restore();
        const keep = { ...state.last };
        paint(g, { ...pr, W: side, H: side, C: poleCarrier, copies: cellCopies, peirce: null, tiles: null, fine: true, arcs: false, pole: null, noSel: true }, t, dt, 'moving');
        state.last = keep;
        dynMean = computePremulMean(dynCv, side > 256 ? 4 : 2);
        dynKey = dynK;
      }
      src = dynCv; mean = dynMean; texKey = dynK;
    }
    if (!(mean[3] > 1e-6)) return null;
    const M = pr.toPieceM, u2 = cell.Li[0] * (M[2] - cell.o[0]) + cell.Li[1] * (M[5] - cell.o[1]), v2 = cell.Li[2] * (M[2] - cell.o[0]) + cell.Li[3] * (M[5] - cell.o[1]);
    const mi = Math.floor(u2), mj = Math.floor(v2), fx = mi * cell.a[0] + mj * cell.b[0], fy = mi * cell.a[1] + mj * cell.b[1];
    const eg = pole.eg, R = eg.riemannView;
    return {
      src, texKey,
      opts: {
        W: pr.W, H: pr.H, geom: [eg.cx, eg.cy, eg.Rpx, eg.stereoR], span: pole.span, pxLo: pole.pxLo, pxHi: pole.pxHi,
        R,
        pieceA: [M[0], M[1], M[2] - fx], pieceB: [M[3], M[4], M[5] - fy],
        cellO: cell.o, cellLi: cell.Li, mean, maxLod: Math.log2(side),
      },
    };
  }
  function paintInto(g, pr, t, dt) {
    const p = prepare(pr, t, dt);
    if (!p) return;
    const k = pixelsOf(g, canvas, pr.W);
    const pxW = Math.max(1, Math.round(pr.W * k)), pxH = Math.max(1, Math.round(pr.H * k));
    if (tileGl.ok()) {
      const tk = p.texKey + '|' + tileGl.counts().made;
      if (tk !== texKeyUp) {
        if (tileGl.setPole(p.src)) texKeyUp = tk; else texKeyUp = '';
      }
      if (texKeyUp) {
        const glc = tileGl.drawPole({ ...p.opts, pxW, pxH });
        if (glc) { g.drawImage(glc, 0, 0, pr.W, pr.H); return; }
      }
    }
    const [cx, cy, Rpx, stereoR] = p.opts.geom, [mr, mg, mb, ma] = p.opts.mean;
    const R = pr.pole.eg.riemannView, px = cx - Rpx * R[2], py = cy + Rpx * R[5];
    const rHi = Rpx * Math.min(2, Math.sqrt(Math.max(0, (2 * p.opts.pxHi * stereoR) / (Math.max(1e-6, p.opts.span) * Rpx))));
    if (!(rHi > 1)) return;
    const col = (a) => `rgba(${Math.round(255 * Math.min(1, mr / ma))},${Math.round(255 * Math.min(1, mg / ma))},${Math.round(255 * Math.min(1, mb / ma))},${(ma * a).toFixed(4)})`;
    const grad = g.createRadialGradient(px, py, 0, px, py, rHi);
    grad.addColorStop(0, col(1)); grad.addColorStop(Math.min(0.95, p.opts.pxLo / p.opts.pxHi), col(1)); grad.addColorStop(1, col(0));
    g.save();
    g.beginPath(); g.arc(cx, cy, Rpx, 0, TAU); g.clip();
    g.fillStyle = grad; g.fillRect(cx - Rpx, cy - Rpx, 2 * Rpx, 2 * Rpx);
    g.restore();
  }
  return { prepare, paintInto, forget: () => { stillKey = ''; dynKey = ''; texKeyUp = ''; } };
}
