// The two sides of the tile are *translations*, including any extra copies
// needed to get back to the same colour and time. Keep the visible camera
// and its URL independent of the plane used to supply the texture.
import { printedUnfold } from './printed-unfold.js';
import { isDiscShape, printedShape } from './printed-shapes.js';
import { PAINTED, isPainted, unfoldKeyOf } from './skin-sheet.js';
import { refreshView } from './model.js';
import { modelOfEuclid } from './euclid-model.js';
import { modelOf } from './flat.js';
import { planeSublatticeVectors } from './plane-sublattice.js';
import { I3, apply, inv } from './hyp.js';
import { doubleDomain } from './double-domain.js';
import { tripleDomain } from './triple-domain.js';
import { radialParam } from './radial-chart.js';
import { radialViewDraws } from './plan-views.js';
import { density } from './browser.js';
import { engineDraws } from './print-kinds.js';
import { skinPrint } from './skin-print.js';
import { inv3, mul3 } from './gl-math.js';

// True when all hexagons of the oo/ooo fundamental domain sit inside 92% of the equidistant disc radius,
// so switching the offscreen texture to `equi` gives uniform texel density on all handles without clipping
// when Pattern is panned far off-centre.
export function fitsEqui(model, reach) {
  if (!(reach > 0)) return false;
  const id = printedShape(model);
  const dom = id === 'triple' ? tripleDomain(model) : id === 'double' ? doubleDomain(model) : null;
  if (!dom || !model?.geo?.hex) return false;
  const read = inv(dom.camera);
  const limit = Math.cosh(0.92 * reach);
  for (let i = 0; i < model.geo.hex.length; i++) {
    const verts = model.geo.hex[i].verts;
    for (let p = 0; p < 2; p++) {
      const F = dom.frames[i][p];
      for (const v of verts) {
        const q = apply(read, apply(F, v));
        if (!(q[2] <= limit)) return false;
      }
    }
  }
  return true;
}

export function torusCell(model, print) {
  if (model?.kind !== 'E' || model.st?.key !== 'o') return null;
  return periodCell(model, print);
}

function periodCell(model, print) {
  const fm = model.euclid ? modelOfEuclid(model.st) : modelOf(model.st);
  const [a, b] = planeSublatticeVectors(model, fm, print);
  if (!a || !b) return null;
  const V = model.st.view;
  // CSS y points down. Translation of the camera changes only the phase
  // at the centre of this repeat. Rotation changes both edge vectors.
  const vector = ([x,y]) => [V[0]*x + V[1]*y, -V[3]*x - V[4]*y];
  const [ax, ay] = vector(a), [bx, by] = vector(b);
  const span = Math.max(Math.abs(ax) + Math.abs(bx), Math.abs(ay) + Math.abs(by));
  const det = ax*by - ay*bx;
  if (!(Math.abs(det) > 1e-9 && Number.isFinite(span))) return null;
  const k = model.euclid ? model.st.key : '2222';
  const key = `${k}|${print}|${a[0]},${a[1]}|${b[0]},${b[1]}|${V[0]},${V[1]},${V[2]},${V[3]},${V[4]},${V[5]}|${model.st.len ?? ''}|${model.st.tw ?? ''}`;
  // Inverse basis, for un-shearing the flat parallelogram into a UV tile.
  // home: from the tile's UV to the model's own plane, for a print that is a rule (skin-print.js).
  return { basis: [ax, ay, bx, by], inverse: [by/det, -ay/det, -bx/det, ax/det], span, key,
    home: mul3(inv3(V), [ax, bx, -(ax+bx)/2, -ay, -by, (ay+by)/2, 0, 0, 1]) };
}

/**
 * The page's own figure, painted (skin-sheet.js), wears a picture of its own: made from where the figure's sheet lies in the middle, and near
 * enough that the sheet fills it, whatever the Pattern's own view is. (Not with the scissors on: then the picture is in sight beside the
 * figure, and stands as he has it.) On a hyperbolic surface with far ends it is the equidistant disc, which has room for them.
 *   ball, plane   which picture it is, where it is not Poincaré's disc;   lens  how many times nearer than at zoom 1
 */
function ownCell(shape, printKind, cellScale) {
  const fill = 0.96 / shape.wide, reach = shape.kappa > 0 && fill < 1.25 && radialViewDraws(printKind) ? radialParam('equi') : 0;
  if (reach > 0 && shape.reach < 0.96 * reach) return { disc: true, own: true, reach };
  // (the flat plane at zoom 1 has 2.35 of its units where the discs have their radius, 0.47 of the picture)
  return { disc: true, own: true, lens: Math.max(1, Math.min(60, fill * (shape.kappa ? 1 : 2.35 / cellScale))), ...(shape.kappa < 0 ? { ball: true } : shape.kappa ? null : { plane: true }) };
}

// The same painters and living simulation that supply Pattern draw on the
// off-screen stage. Sample immediately, before WebGL discards its buffers.
// No readPixels, style/label overlays, extra solver step or page screenshot.
export function createTorusPrint({ stage, stage2, disc, page, isDark, onCellChange, onPaint = () => {} }) {
  let tile, ctx, shape = null, cell = null, shapeView = null, shapeRoot = 0, shown = null, journey = null, zoom = 1, rule = null, drawnAt = 0, seenFrom = null;
  /** The Quotient and the Pants are worn as a rule (skin-print.js), which the stage asks for each of its own pixels: nothing is
   *  drawn off the screen for them. The rule is the one of now: the theme, the Pants' cut and the sliders each make another. */
  function dress() {
    const print = page.print;
    rule = cell && print.torusMode && print.torusMode !== 'plane' ? skinPrint(page.view.m, print.kind, { cut: print.cut, dark: isDark() }) : null;
    stage.setSkin?.(rule, cell?.home ?? null);
    return !!rule;
  }
  const owns = () => !page.layout.decomposing && page.print.torusMode === 'paint';
  /** The shape as its own picture has it (ownCell): a place of the sheet is a place of the picture, `k` of it to a unit. */
  function shapeNow() {
    if (!shape || !cell?.own) return shape;
    const k = cell.ball ? 0.47 * cell.lens : cell.plane ? disc.scaleE / Math.max(1, stage2.getBoundingClientRect().width) : 0;
    if (!shape.near || Math.abs(shape.near.k - k) > 1e-9) shape.near = { ...shape, k, view: k ? [k, 0, 0.5, 0, -k, 0.5, 0, 0, 1] : I3 };
    return shape.near;
  }
  /** Draw the Pattern for the Surface, for such a picture seen from its own place, where it stands (`standing` draws so). The Pattern's view, and the address that says it, are back when it is drawn. */
  function through(draw, standing) {
    if (!cell?.own || rule || !shape || !owns()) return draw();
    const m = page.view.m, { st } = m, was = st.view;
    // (the list of what is printed was made for the view it is seen from: made anew as the picture goes over to this one, and back)
    if (seenFrom !== shape.from) { seenFrom = shape.from; page.pane.scStale = true; }
    st.view = shape.from; refreshView(m);
    try { return standing(draw); } finally { st.view = was; refreshView(m); }
  }
  function updateRoll() {
    const frame = { t: 1, tile: 0, ...journey, cell, zoom, cellScale: disc.cellScale };
    shown = shape && shapeNow();
    stage.setTorusUnfold?.(shape ? { ...frame, shape: shown } : journey && cell ? frame : null);
  }
  function unfold(frame) {
    journey = frame;
    if (frame && rule) standShape();
    updateRoll();
  }
  /** The shape as the pattern stands now: its way ends at the pattern's own view, and a print that is a rule is told in the frame of the pair of pants the view stands on. */
  function standShape() {
    const model = page.view.m;
    if (!shape || !cell?.disc || model.st.view === shapeView) return;
    if (!rule || journey || model.st.root !== shapeRoot) shape = printedUnfold(model, cell);
    shapeView = model.st.view; shapeRoot = model.st.root;
    updateRoll();
  }
  function reset(mode, patZoom) {
    zoom = patZoom;
    const model = page.view.m, id = mode && mode !== 'tiled' && printedShape(model);
    const printKind = page.print.kind;
    const discShape = isDiscShape(id);
    const ruled = !!id && !!skinPrint(model, printKind, { cut: page.print.cut, dark: isDark() });
    const ra = !ruled && (id === 'double' || id === 'triple') && radialViewDraws(printKind) ? radialParam('equi') : 0;
    const useEqui = ra > 0 && fitsEqui(model, ra), own = isPainted(id) && !ruled && owns() ? printedUnfold(model) : null;
    cell = own ? ownCell(own, printKind, disc.cellScale) : discShape ? (useEqui ? { disc: true, reach: ra } : { disc: true }) : id === PAINTED.S ? { disc: true, ball: true, lens: 1 } : id ? periodCell(model, printKind) : null;
    shape = cell ? own || printedUnfold(model, cell) : null;
    shapeView = model.st?.view; shapeRoot = model.st?.root;
    if (seenFrom && !own) { seenFrom = null; page.pane.scStale = true; }
    updateRoll();
    // (a rule, or none: no picture is to come that would say so)
    if (dress() || !cell || mode !== 'paint') { stage.setTorusTile?.(null); tile = ctx = null; onPaint(); }
    if (!cell || mode !== 'paint') return;
    disc.setChart(chart(), 0);
    // The off-screen stage is square. Leave a gutter on every side.
    disc.setZoom(cell.disc ? cell.lens || 1 : 4.7 / (cell.span * disc.cellScale));
  }
  function fluidCell() {
    const print = page.print;
    return print.torusMode === 'paint' && engineDraws(print.kind) &&
      page.view.m?.st?.key === 'o' ? cell : null;
  }
  /** Is another cell asked for by now: the disc's chart at another reach, or the plane's repeat another one? */
  function stale() {
    if (isPainted(shape?.id) && !rule && !!cell.own !== owns()) return true;       // (the scissors came on, or went)
    if (cell.disc) return cell.reach !== undefined && radialParam('equi') !== cell.reach;
    const next = periodCell(page.view.m, page.print.kind);
    return next && next.key !== cell.key;
  }
  /** The print is put on the surface: as the rule it is, or as the picture the Pattern has just drawn (drawn). */
  function paint(drawn = true) {
    if (!cell || page.print.torusMode !== 'paint' || !(rule || drawn)) return;
    if (stale()) {
      reset(page.print.torusMode, zoom);
      onCellChange?.();
      return;
    }
    // A slide of the pattern moves the disc under the coat: read it from where it stands now, in this same frame.
    standShape();
    if (shape && shown !== shapeNow()) updateRoll();
    const had = rule?.key;
    if (rule && dress()) { if (rule.key !== had) onPaint(); return; }
    // The fluid display pass has already made the complete tile. Upload
    // before WebGL discards it, with no intermediate Canvas2D resampling.
    if (fluidCell()) {
      const source = stage2.querySelector('.fluid-gl');
      if (source && !source.hidden && source.style.visibility !== 'hidden' && source.width && source.height) {
        stage.setTorusTile?.(source);
        return;
      }
    }
    const box = stage2.getBoundingClientRect();
    if (!box.width || !box.height || (!cell.disc && !disc.scaleE)) return;
    const size = Math.min(2048, Math.round(box.width * density()));
    if (!tile) {
      tile = document.createElement('canvas');
      ctx = tile.getContext('2d', { alpha: false });
    }
    if (!ctx) return;
    if (tile.width !== size || tile.height !== size) tile.width = tile.height = size;
    ctx.resetTransform();
    ctx.fillStyle = isDark() ? '#141418' : '#ffffff';
    ctx.fillRect(0, 0, size, size);
    if (cell.disc) {
      const s = size / Math.min(box.width, box.height);
      ctx.setTransform(s, 0, 0, s, size / 2, size / 2);
    } else {
      const [a,b,c,d] = cell.inverse, scale = size / disc.scaleE;
      ctx.setTransform(a*scale, b*scale, c*scale, d*scale, size/2, size/2);
    }
    ctx.translate(-box.width/2, -box.height/2);
    let pitch = Infinity;
    const layers = [...stage2.querySelectorAll('canvas:not(#tc-over)')];
    const hasGlLayer = cell.disc && layers.some((l) => {
      if (l.hidden || !l.width || !l.height) return false;
      if (!l.classList.contains('chain-gl') && !l.classList.contains('fluid-gl') && !l.classList.contains('waves-gl')) return false;
      const st = getComputedStyle(l);
      return st.display !== 'none' && st.visibility !== 'hidden';
    });
    for (const layer of layers) {
      if (hasGlLayer && layer.id === 'c2') continue;
      if (layer.hidden || !layer.width || !layer.height) continue;
      const style = getComputedStyle(layer);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = layer.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (layer.classList.contains('fluid-gl')) pitch = Math.min(layer.width/r.width, layer.height/r.height) * disc.scaleE;
      ctx.drawImage(layer, r.left - box.left, r.top - box.top, r.width, r.height);
    }
    const [a,b,c,d] = cell.basis ?? [1,0,0,1];
    stage.setTorusTile?.(tile, pitch*Math.hypot(a,b), pitch*Math.hypot(c,d));
    drawnAt++;
    onPaint();
  }
  function chart() {
    if (!cell || page.print.torusMode !== 'paint') return '';
    return cell.ball ? 'projdisc' : cell.disc && !cell.plane ? (cell.reach !== undefined ? 'equi' : 'disc') : 'plane';
  }
  return {
    reset, paint, unfold, chart, through,
    get fluidCell() { return fluidCell(); },
    get tiled() { return journey?.tile === 1; },
    /** What the page's own figure wears, for Unfold's sheet to wear it too: null where another drawing is in front, or none is painted. `key` changes with anything of it. */
    worn() {
      if (!isPainted(shape?.id) || !page.print.torusMode || page.print.torusMode === 'plane' || !(rule || tile)) return null;
      const s = shapeNow();
      return { shape: s, rule, cell, picture: rule ? null : tile, key: `${s.id}|${unfoldKeyOf(page.view.m)}|${page.view.m.st._cutsVer || 0}|${rule ? rule.key : 'picture ' + drawnAt}` };
    },
    /** The print is worn as a rule: the Pattern need not be drawn for it. */
    get ruled() { return !!rule && page.print.torusMode === 'paint'; },
  };
}
