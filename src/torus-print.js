// The two sides of the tile are *translations*, including any extra copies
// needed to get back to the same colour and time. Keep the visible camera
// and its URL independent of the plane used to supply the texture.
import { printedUnfold } from './printed-unfold.js';
import { isDiscShape, printedShape } from './printed-shapes.js';
import { PAINTED, isPainted, sheetKeyOf } from './skin-sheet.js';
import { refreshView } from './model.js';
import { modelOfEuclid } from './euclid-model.js';
import { flatFit } from './euclid-rosette.js';
import { modelOf } from './flat.js';
import { planeSublatticeVectors } from './plane-sublattice.js';
import { I3, apply, inv, mul } from './hyp.js';
import { doubleDomain } from './double-domain.js';
import { tripleDomain } from './triple-domain.js';
import { radialParam } from './radial-chart.js';
import { radialPainter, radialViewDraws } from './plan-views.js';
import { coatPixels } from './plan-surface.js';
import { density, nowMs, screenDensity, setCoatDensity } from './browser.js';
import { begunLate } from './rhythm.js';
import { createCanvasBytes } from './canvas-bytes.js';
import { engineDraws, isFlow, takesTc } from './print-kinds.js';
import { tcApplies } from './tc-kernel.js';
import { tcSigOf } from './fluid-domain.js';
import { skinPrint } from './skin-print.js';
import { nearCopies, reachOf } from './printed-near.js';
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

/** How far the pattern may slide before the surface is read off other copies and the stage laid anew for them, where the farthest place read lies D from the middle. */
const slackOf = (D) => Math.min(0.3, 0.2 * D);
/** How long the page has to have stood still, ms, before the Pattern's painter draws a picture to be warm; and how many it draws. */
const REST = 600, WARM = 2;
/** How far from the middle of the picture the point stands that the view V had in the middle at V0. */
const slid = (V, V0) => Math.acosh(Math.max(1, mul(V, inv(V0))[8]));
/**
 * The page's own figure, painted (skin-sheet.js), wears a picture of its own: made from where the figure's sheet lies in the middle, and near
 * enough that the sheet fills it, whatever the Pattern's own view is. (Not with the scissors on: then the picture is in sight beside the
 * figure, and stands as he has it.) On a hyperbolic surface with far ends it is the equidistant disc, which has room for them.
 *   ball, plane   which picture it is, where it is not Poincaré's disc;   lens  how many times nearer than at zoom 1
 */
function ownCell(shape, printKind, { whole, cover, cellScale }) {
  const fill = 0.96 / shape.wide, reach = shape.kappa > 0 && fill < 1.25 && radialViewDraws(printKind) ? radialParam('equi') : 0;
  if (reach > 0 && shape.reach < 0.96 * reach) return { disc: true, own: true, reach };
  // (how many of its units the flat plane has at zoom 1 where the discs have their radius, 0.47 of the picture: 2.35, and for a rosette what the page
  // has set. A rosette's sheet may be wider than that, and then the picture is seen from farther off)
  if (!shape.kappa) return { disc: true, own: true, plane: true, lens: Math.max(0.5, Math.min(60, (fill * 470) / flatFit(1000, 1000, { whole, cover, cellScale }))) };
  return { disc: true, own: true, lens: Math.max(1, Math.min(60, fill)), ...(shape.kappa < 0 ? { ball: true } : null) };
}
/** A strip and a rosette repeat over no parallelogram, and have no tile of the pattern as a cell. With a print that is a rule, or with the Pattern in sight beside the figure, they read the Pattern as it stands. */
const ownPlane = (id) => (id === PAINTED.E ? { disc: true, plane: true, lens: 1 } : null);

/** A canvas of the stage that an engine draws in WebGL: the Jets', the Ripples', the strands'. */
const drawnInGl = (layer) => ['chain-gl', 'fluid-gl', 'waves-gl'].some((c) => layer.classList.contains(c));

// The same painters and living simulation that supply Pattern draw on the
// off-screen stage. Sample immediately, before WebGL discards its buffers.
// No style/label overlays, extra solver step or page screenshot, and no pixel read back but in WebKit (canvas-bytes.js).
// fluidAlone: does the fluid have the Pattern to itself, with nothing drawn above it?
export function createTorusPrint({ stage, stage2, disc, page, isDark, onCellChange, paneDraws = () => false, fluidAlone = () => false, onPaint = () => {}, busy = () => false }) {
  let tile, ctx, shape = null, cell = null, shapeView = null, shapeRoot = 0, seen = null, shown = null, journey = null, zoom = 1, rule = null, drawnAt = 0, seenFrom = null;
  // A print that is a picture, on a surface of the disc. near: the figure read off the copies nearest the picture's middle
  // (printed-near.js; null where it lies nearest as it is), asked at the view `askedAt`; same: was the pattern the same in every
  // copy then; laid: how the disc stands on the stage for the picture that is drawn next.
  let near = null, askedAt = null, same = true, laid = null;
  // (in WebKit a picture that runs is worn when the page has its bytes, with the next one)
  const late = createCanvasBytes();
  /** The stage has as many pixels as the card can afford (plan-surface.js) while the figure alone reads it, and the screen's own else: with the scissors on it is in sight, a print that is a rule reads none, and a fluid on the donut makes its tile itself (torus-raster.js). True where that has changed, and what stands on the stage is to be drawn anew. */
  let coat = 0, read = false;
  function fill(anew = false) {
    const now = !!cell && !rule && page.print.torusMode === 'paint' && !page.layout.decomposing && !fluidCell();
    if (now === read && !anew) return false;
    // (its side is asked for here alone, and not in every frame)
    // (and on a screen with one pixel to a CSS pixel half as many do)
    const side = now ? stage2.getBoundingClientRect().width : 0, k = side > 0 ? coatPixels(stage.card?.(), begunLate()) * screenDensity() / (2 * side) : 0;
    read = now && side > 0;
    if (Math.abs(k - coat) < 1e-3) return false;
    setCoatDensity(coat = k);
    disc.invalidateSize?.();
    return true;
  }
  /** The Quotient and the Pants are worn as a rule (skin-print.js), which the stage asks for each of its own pixels: nothing is
   *  drawn off the screen for them. The rule is the one of now: the theme, the Pants' cut and the sliders each make another. */
  function dress() {
    const print = page.print;
    rule = cell && print.torusMode && print.torusMode !== 'plane' ? skinPrint(page.view.m, print.kind, { cut: print.cut, dark: isDark() }) : null;
    stage.setSkin?.(rule, cell?.home ?? null);
    return !!rule;
  }
  // The end of Unfold is the Pattern's own canvas, and a painter that has drawn nothing yet takes some 40 ms over each of its
  // first two pictures (its programs, the print's own strands): a late frame just as the sheet hands over. With a print that is
  // a rule nothing has been painted by then. So they are, once for a surface and a print, when all of the page has stood still for a
  // while, and each only if it does then. (Until Wed 23 Dec 2026 it drew for 700 ms, and asked the figure alone whether it stood
  // still: under an Unfold that played, at 44 ms a picture, his phone lost 60 pictures in two seconds)
  let warmed = '', toWarm = 0, due = false, timer = 0, lastFrame = 0;
  const warmIn = () => { timer = setTimeout(warm, REST); timer.unref?.(); };
  function warmLater() {
    lastFrame = nowMs();
    if (warmed !== rule.key) { warmed = rule.key; toWarm = WARM; due = false; }
    if (due) due = !busy() && --toWarm > 0;
    if (due) onCellChange?.(); else if (toWarm && !timer) warmIn();
  }
  function warm() {
    timer = 0;
    if (!rule || page.print.torusMode !== 'paint') return;
    if (nowMs() - lastFrame < REST || busy()) { warmIn(); return; }
    due = true;
    onCellChange?.();
  }
  /** The Pattern's painter has got its programs (page-disc.js). The pictures it was warmed by are what began them, and stood on the 2D canvas until they came: one more picture, with them, at the next rest. */
  function painterCame() {
    if (!rule || toWarm > 0) return;
    toWarm = 1;
    if (!timer) warmIn();
  }
  /** Has the page's own figure, painted, a picture of its own now? (Not with the scissors on, nor where the companion pane draws the print, which knows the Pattern's own view alone.) */
  const owns = () => !page.layout.decomposing && page.print.torusMode === 'paint' && !paneDraws();
  /** The shape as its own picture has it (ownCell): a place of the sheet is a place of the picture, `k` of it to a unit. (The Pattern as it stands, ownPlane, is seen from the Pattern's own view.) */
  function shapeNow() {
    if (!shape || !(cell?.own || cell?.plane)) return shape;
    const k = cell.ball ? 0.47 * cell.lens : cell.plane ? disc.scaleE / Math.max(1, stage2.getBoundingClientRect().width) : 0, view = cell.own ? null : page.view.m.st.view;
    if (!shape.near || Math.abs(shape.near.k - k) > 1e-9 || shape.near.of !== view) {
      const P = k ? [k, 0, 0.5, 0, -k, 0.5, 0, 0, 1] : I3;
      shape.near = { ...shape, k, of: view, view: view ? mul(P, mul(view, shape.home)) : P };
    }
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
    if (near) Object.assign(frame, { near, view: page.view.m.st.view });
    shown = shape && shapeNow();
    stage.setTorusUnfold?.(shape ? { ...frame, shape: shown } : journey && cell ? frame : null);
  }
  function unfold(frame) {
    journey = frame;
    if (frame) standShape();
    updateRoll();
    if (laid && !rule && lay()) onCellChange?.();
  }
  /**
   * The shape as the pattern stands now: its way ends at the pattern's own view, and a print that is a rule is told in the
   * frame of the pair of pants the view stands on. Closed, a rule and the nearest copies do not go by the view, and a slide
   * beside the figure (the scissors' small pane, a cut that is brought to the middle) makes no mesh in each of its frames: the
   * shape is then behind (shapeView, the view it was made at), and is made anew as soon as the figure opens. seen: the view
   * the figure was last told of.
   */
  function standShape() {
    const model = page.view.m, { view, root } = model.st, rooted = root === shapeRoot;
    if (!shape || !cell?.disc) return;
    if (view !== shapeView && (journey || !rooted || !(rule || near))) { shape = printedUnfold(model, cell); shapeView = view; shapeRoot = root; }
    else if (view === seen) return;
    seen = view;
    if (laid && !rule && (!rooted || slid(view, askedAt) > slackOf(near ? near.reach : Infinity))) standNear();
    updateRoll();
  }
  /** Is the pattern the same in every copy of the surface? (Not where an assignment gives the copies colours and times of their own.) */
  function alike(model) {
    return !model.st.colorSym && !(takesTc(page.print.kind) && tcApplies(tcSigOf(model)));
  }
  /** The figure read off the copies that stand nearest the middle of the picture now, where that is nearer than it is laid. */
  function standNear() {
    const model = page.view.m, mesh = shape.mesh.at(1), plain = skinPrint(model, 'quotient', { dark: true });
    same = alike(model); askedAt = model.st.view;
    near = plain && same && !isPainted(shape.id) ? nearCopies(model, plain, mesh, shape.home) : null;
    if (near && !(near.reach < reachOf(mesh, mul(model.st.view, shape.home)) - 0.05)) near = null;
  }
  /**
   * How the disc stands on the stage, laid anew where that has changed (true: the picture is to be drawn again).
   *   pane           with the scissors on the stage is in sight as the small pane, and stands as it does there: in the
   *                  equidistant disc where the strands' painter draws the print and all of the figure fits it (a fluid is
   *                  drawn in Poincaré's: page-ask.js, renderChart. Until Tue 22 Dec 2026 the figure read it there as the
   *                  equidistant one all the same, and the Jets on oo broke along its seams)
   *   unread         a print that is a rule needs no picture
   *   whole          the companion pane draws the print (page-pane.js: the figures of an address with print=commas), which knows
   *                  the whole of Poincaré's disc alone, and not how the stage stands
   *   among copies   once the sheet lies among its copies it is seen as the Pattern has it: the whole of Poincaré's disc
   *   close          else only the figure reads it, and it comes as near as the farthest place read lets it (while the
   *                  figure opens it goes over from the nearest copies to the places as they lie: gl3-printed.js, printTile).
   *                  In Poincaré's disc: the equidistant one has more pixels along the radius, but not across it, and is no
   *                  true picture of angles. A ribbon is as wide in it whichever way it runs, and broke where two copies met.
   */
  function lay(anew = false) {
    const model = page.view.m, A = radialPainter(page.print.kind) === 'strands' ? radialParam('equi') : 0;
    const way = paneDraws() ? 'whole' : page.layout.decomposing ? 'pane' : rule ? 'unread' : journey?.tile > 0 ? 'among copies' : 'close';
    const far = way !== 'close' ? 0 : near && !(journey?.t < 1) ? near.reach + slid(model.st.view, askedAt) : reachOf(shape.mesh.at(1), mul(model.st.view, shape.home));
    if (!anew && laid && laid.way === way && laid.A === A && far <= laid.far && (way !== 'close' || far > laid.far - 3 * slackOf(far))) return false;
    laid = { way, A, far: far + slackOf(far), chart: 'disc', zoom: 1, reach: 0, lens: 1 };
    if (way === 'pane' && A > 0 && fitsEqui(model, A)) Object.assign(laid, { chart: 'equi', reach: A });
    if (way === 'close') laid.zoom = laid.lens = 1 / Math.tanh(laid.far / 2);
    disc.setChart(laid.chart, 0);
    disc.setZoom(laid.zoom);
    return true;
  }
  /** What the figure is told of the picture it reads: the one that stands as `how` says. */
  const readAs = ({ chart, reach, lens }) => { cell = { disc: true, chart, reach, lens }; };
  function reset(mode, patZoom) {
    zoom = patZoom;
    // (Plain, the page's own figure is drawn bare, and no sheet is made of it)
    const model = page.view.m, on = mode && mode !== 'tiled' && printedShape(model), id = mode === 'plane' && isPainted(on) ? '' : on, painted = mode === 'paint', printKind = page.print.kind;
    const ruled = !!id && !!skinPrint(model, printKind, { cut: page.print.cut, dark: isDark() }), own = isPainted(id) && !ruled && owns() ? printedUnfold(model) : null;
    cell = own ? ownCell(own, printKind, disc) : isDiscShape(id) ? { disc: true } : id === PAINTED.S ? { disc: true, ball: true, lens: 1 } : id ? periodCell(model, printKind) || ownPlane(id) : null;
    shape = cell ? own || printedUnfold(model, cell) : null;
    shapeView = seen = model.st?.view; shapeRoot = model.st?.root;
    if (seenFrom && !own) { seenFrom = null; page.pane.scStale = true; }
    near = laid = null;
    const bare = dress() || !cell || !painted;
    // (a slider that is drawn slowly makes a new drawing in every second or third frame: what the card has for its picture stays)
    late.drop(!bare && isFlow(printKind));
    if (bare) { stage.setTorusTile?.(null); tile = ctx = null; }
    if (cell && painted) {
      if (cell.disc && !cell.own && !cell.ball && !cell.plane) {
        if (shape) { if (!rule) standNear(); lay(true); readAs(laid); }
      } else {
        disc.setChart(chart(), 0);
        // The off-screen stage is square. Leave a gutter on every side.
        disc.setZoom(cell.disc ? cell.lens || 1 : 4.7 / (cell.span * disc.cellScale));
      }
    }
    fill(true);
    updateRoll();
    // (a rule, or none: no picture is to come that would say so)
    if (bare) onPaint();
  }
  function fluidCell() {
    const print = page.print;
    return print.torusMode === 'paint' && engineDraws(print.kind) &&
      page.view.m?.st?.key === 'o' ? cell : null;
  }
  /** Is the plane's repeat another one by now? */
  function stale() {
    if (isPainted(shape?.id) && !rule && !!cell.own !== owns()) return true;       // (the scissors came on, or went)
    if (cell.own) return cell.reach !== undefined && radialParam('equi') !== cell.reach;
    const next = !cell.disc && periodCell(page.view.m, page.print.kind);
    return next && next.key !== cell.key;
  }
  /** The print is put on the surface: as the rule it is, or as the picture the Pattern has just drawn (drawn). */
  function paint(drawn = true) {
    if (!cell || page.print.torusMode !== 'paint') return;
    if (rule) warmLater();
    /** What the next picture is to be is settled last: this one has been drawn as the stage stood. */
    const settle = () => { const filled = fill(); if ((laid && lay()) || filled) onCellChange?.(); };
    if (!(rule || drawn)) { late.rest(); settle(); return; }
    if (stale()) {
      reset(page.print.torusMode, zoom);
      onCellChange?.();
      return;
    }
    // A slide of the pattern moves the disc under the coat: read it from where it stands now, in this same frame.
    // (The picture that has just been drawn stands as the stage was laid for it, whatever is laid for the next.)
    const drawnAs = laid;
    standShape();
    if (shape && shown !== shapeNow()) updateRoll();
    const had = rule?.key;
    if (rule && dress()) { if (rule.key !== had) { onPaint(); warmLater(); } settle(); return; }
    // (an assignment has come, or gone)
    if (laid && shape && same !== alike(page.view.m)) { standNear(); updateRoll(); }
    // The fluid display pass has already made the complete tile. Upload
    // before WebGL discards it, with no intermediate Canvas2D resampling.
    const dark = isDark();
    if (fluidCell()) {
      const source = stage2.querySelector('.fluid-gl');
      if (source && !source.hidden && source.style.visibility !== 'hidden' && source.width && source.height) {
        const wear = () => stage.setTorusTile?.(source);
        if (!late.take(source, source, null, [dark], wear)) wear();
        settle();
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
    let pitch = Infinity;
    const layers = [...stage2.querySelectorAll('canvas:not(#tc-over)')];
    const hasGlLayer = cell.disc && layers.some((l) => {
      if (l.hidden || !l.width || !l.height) return false;
      if (!drawnInGl(l)) return false;
      const st = getComputedStyle(l);
      return st.display !== 'none' && st.visibility !== 'hidden';
    });
    const pieces = [];                                                         // (what the picture is made of: a canvas, and where it stands on the stage)
    for (const layer of layers) {
      if (hasGlLayer && layer.id === 'c2') continue;
      if (layer.hidden || !layer.width || !layer.height) continue;
      const style = getComputedStyle(layer);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const r = layer.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      if (layer.classList.contains('fluid-gl')) pitch = Math.min(layer.width/r.width, layer.height/r.height) * disc.scaleE;
      pieces.push([layer, r.left - box.left, r.top - box.top, r.width, r.height]);
    }
    const scale = size / (cell.disc ? Math.min(box.width, box.height) : disc.scaleE), to = (cell.disc ? [1, 0, 0, 1] : cell.inverse).map((v) => v * scale);
    const [a,b,c,d] = cell.basis ?? [1,0,0,1];
    const wear = () => {
      stage.setTorusTile?.(tile, pitch*Math.hypot(a,b), pitch*Math.hypot(c,d));
      if (drawnAs && (cell.chart !== drawnAs.chart || cell.reach !== drawnAs.reach || cell.lens !== drawnAs.lens)) { readAs(drawnAs); updateRoll(); }
      drawnAt++;
      onPaint();
    };
    // (a print that runs, in one canvas in WebGL with nothing over it: the card can lay it on the tile itself. The other prints are drawn anew where a hand has asked for another picture, and it is not to wait)
    const [one, more] = pieces.filter(([l]) => !(l.id === 'c2' && fluidAlone())), [layer, ...where] = one && !more && isFlow(page.print.kind) && drawnInGl(one[0]) ? one : [];
    const how = layer && { size, to, mid: [box.width/2, box.height/2], where, ground: dark ? [20/255, 20/255, 24/255] : [1, 1, 1] };
    if (!late.take(tile, layer, how, [dark, page.view.m.st.view, near, drawnAs], wear)) {
      ctx.resetTransform();
      ctx.fillStyle = dark ? '#141418' : '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.setTransform(...to, size/2, size/2);
      ctx.translate(-box.width/2, -box.height/2);
      for (const piece of pieces) ctx.drawImage(...piece);
      wear();
    }
    settle();
  }
  /** The chart of the stage, for the painters; '' where it stands in no chart of its own. */
  function chart() {
    if (!cell || page.print.torusMode !== 'paint') return '';
    return cell.ball ? 'projdisc' : laid ? laid.chart : cell.disc && !cell.plane ? (cell.reach !== undefined ? 'equi' : 'disc') : 'plane';
  }
  return {
    reset, paint, unfold, chart, through, painterCame,
    /** The print has been stopped: the figure takes its last picture now, and not a tenth of a second after (canvas-bytes.js). */
    rest: () => late.rest(),
    get fluidCell() { return fluidCell(); },
    get tiled() { return journey?.tile === 1; },
    /** What the page's own figure wears, for Unfold's sheet to wear it too: null where another drawing is in front, or none is painted. `key` changes with anything of it. */
    worn() {
      if (!isPainted(shape?.id) || !page.print.torusMode || page.print.torusMode === 'plane' || !(rule || tile)) return null;
      const s = shapeNow();
      return { shape: s, rule, cell, picture: rule ? null : tile, key: `${s.id}|${sheetKeyOf(page.view.m)}|${page.view.m.st._cutsVer || 0}|${rule ? rule.key : 'picture ' + drawnAt}` };
    },
    /** The print is worn as a rule: the Pattern need not be drawn for it (but to warm its painter). */
    get ruled() { return !!rule && page.print.torusMode === 'paint' && (!due || busy()); },
  };
}
