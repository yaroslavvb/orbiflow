// draw-chip.js — a moving frame of Draw laid by the graphics chip straight into the shutter's own source, with no canvas
// between (draw-prims-gl.js has what that spares).

import { createPrimFrame, primsFor } from './draw-prims-gl.js';
import { createTileGl } from './draw-tile-gl.js';
import { offPicture } from './draw-tiles.js';
import { nowMs } from './browser.js';

/** So many sides has the ring that is laid past a radial view's rim: within a twentieth of a px of it on his largest screen. */
const RIM_SIDES = 240;
/** The ground `col` again over all of a picture W by H that lies past the rim, into the frame `prim`: a radial view may end there where the plane goes on, and the chip has no clip. Its edge is soft, as a line's is. */
export function pastRim(prim, { cx, cy, Rpx }, W, H, col) {
  const G = prim.group(col, 16, true), near = Rpx + 1, far = near + Math.hypot(W, H) + Math.hypot(cx, cy), at = (i, r) => { const a = (2 * Math.PI * i) / RIM_SIDES; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  for (let i = 0; i < RIM_SIDES; i++) {
    const a = at(i, near), b = at(i + 1, near), c = at(i, far), d = at(i + 1, far);
    G.cap(...a, ...b, 1, 1); G.tri(...a, ...c, ...b, 1); G.tri(...b, ...c, ...d, 1);
  }
  prim.flush();
}

/**
 * The chip's frames of a Draw view. `state`: what the view's parts share (createDrawView, `state`); `paint`: createDrawPaint's; `tiles`,
 * `pole`: createDrawTiles's and createDrawPole's; `groundRgb(dark)`: the colour behind the canvas; `ready()`: the chip can lay what it could not before.
 */
export function createDrawChip(state, paint, tiles, pole, groundRgb, ready) {
  // (`prim`: the frame's stretches; `state.sink` is that frame while the painter lays into it)
  const prim = createPrimFrame(), { atlas, exactCopies, rimLine } = tiles, tileList = tiles.list;
  // (the tiles' pictures in a context that is not this module's own: the shutter's, where a moving frame is laid.
  // A texture belongs to one context, so each has its own, made from the same painter when it is first asked for.)
  const tilesIn = new WeakMap();
  const tilesOf = (gl) => { let E = tilesIn.get(gl); if (!E) { E = { T: createTileGl(document, gl, ready), key: '', poleKey: '', ok: false, ms: 0 }; tilesIn.set(gl, E); } return E; };
  /**
   * One frame straight into `dst`, a framebuffer w by h of the shutter's own WebGL 2 context `gl`, with no canvas
   * between (draw-prims-gl.js has what that spares). `flip`: the sphere's shutter keeps its source upside down.
   *
   * The strokes come from the tiles where a frame on the canvas would take them from there (tilePlan), laid by the
   * shutter's own copy of them. The copies no tile serves are laid stroke by stroke over that, each kept to its own
   * rim as on the canvas (draw-tiles.js, tileStrokes): past the rim lies the neighbour's picture from its tile, with every line in
   * its order, and for ink that lets the ground through the tiles' picture is cut out along the same rims, so that
   * every pixel has the ink once. The rims are the frame's regions (draw-prims-gl.js). All that moves is laid over
   * the whole.
   *
   * What is under the hand is in the frame as on the canvas: the stroke under the pen, a thing that is being moved,
   * a cannon's way and the ring round the chosen thing, whose dashes are cut for the chip (draw-ink.js, emitLineGl).
   *
   * false, and the canvas goes as before, where the chip cannot (no WebGL 2, a picture it would not make) or is
   * asked not to (setMesh).
   */
  return function meshFrame(gl, dst, w, h, flip, pr, t, dt) {
    const no = (why, making = false) => { state.lastMesh = { on: false, why, making }; return false; };   // (making: ask again, it will be there)
    if (!state.meshWant) return no('off');
    if (typeof document === 'undefined') return no('no page');
    const R = primsFor(gl);
    if (!R) return no(R === null ? 'being made' : 'no WebGL 2', R === null);
    const bg = groundRgb(pr.dark);
    if (!bg) return no('no ground');
    const t1 = nowMs(), ss = tiles.stats(pr), tilesWere = state.lastTiles;
    let plan = ss.parts ? tiles.plan(pr) : null, E = null;
    const exact = plan ? tiles.sort(pr, plan, w / Math.max(1, pr.W)) : null;
    if (!exact) plan = null;
    else {
      E = tilesOf(gl);
      if (!E.T.ok()) { state.lastTiles = tilesWere; return no('the tiles are being made in the shutter', true); }
      if (E.key !== atlas.key) {
        const keep = { ...state.last }, t2 = nowMs();
        E.ok = !!atlas.lay && E.T.setTiles(plan.cell, plan.N, atlas.lay);
        state.last = keep; E.key = atlas.key; E.ms = nowMs() - t2; state.tileMakes++;
      }
      if (!E.ok) { state.lastTiles = tilesWere; return no('the tiles could not be made in the shutter'); }
    }
    R.begin(dst, w, h, bg);
    prim.reset();
    prim.box(pr.W, pr.H);
    // (the copies no tile serves, as tileStrokes sorts them: `cuts`, each with its rim as a region; `rest`, the
    // ones with no rim to cut along, laid over the whole; and the ones whose rim is off the picture, not at all)
    const cuts = [], rest = [], { not } = tiles;
    let regions = null, exactCaps = 0;
    if (plan && exact.length) {
      for (const c of exact) {
        const line = rimLine(pr, c, plan.G.rim);
        if (!line) { rest.push(c); continue; }
        if (offPicture(line, pr)) { not.away = (not.away || 0) + 1; continue; }
        prim.poly(line);
        cuts.push(c);
      }
      if (cuts.length) {
        regions = R.mask(prim, w, h, pr.W, pr.H, flip);
        if (!regions) { state.lastTiles = tilesWere; return no('the chip would not cut the copies along their rims'); }
      }
    }
    const poleData = pr.pole ? pole.prepare(pr, t, dt) : null;
    if (poleData) {
      const PE = E || tilesOf(gl);
      if (PE.T.canPole() === null) { state.lastTiles = tilesWere; return no('the pole is being made in the shutter', true); }
      const ptk = poleData.texKey + '|' + PE.T.counts().made;
      if (PE.poleKey !== ptk) { PE.poleKey = PE.T.setPole(poleData.src) ? ptk : ''; }
      if (PE.poleKey) PE.T.layPoleOnto({ ...poleData.opts, pxW: w, pxH: h, flip }, dst);
    }
    if (plan && !E.T.layOnto(tileList, { W: pr.W, H: pr.H, pxW: w, pxH: h, walls: plan.G.walls, flip, cut: plan.ss.sheer ? regions : null }, dst)) { E.key = ''; state.lastTiles = tilesWere; return no('the chip would not lay the tiles'); }
    state.sink = prim;
    try {
      if (plan) {
        if (cuts.length) {
          prim.clip(true);
          paint(null, { ...pr, copies: exactCopies(pr, cuts, plan.G, plan.ss), items: plan.items, fine: true }, 0, 0, 'still');
          prim.clip(false);
        }
        if (rest.length) paint(null, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
        exactCaps = prim.counts().caps;
        paint(null, pr, t, dt, 'moving');
      } else paint(null, pr, t, dt, 'all');
      if (pr.C.both) pastRim(prim, pr.C.rim, pr.W, pr.H, `rgb(${bg.map(Math.round).join(',')})`);
    } finally { state.sink = null; prim.clip(false); }
    if (!(R.lay(prim, dst, w, h, pr.W, pr.H, flip, regions) && R.end())) return no('the chip would not draw');
    const ms = nowMs() - t1;
    if (plan) state.lastTiles = { on: true, chip: true, cell: plan.cell, layers: plan.N, laid: tileList.copies, formula: tileList.formula, rings: tileList.rings.slice(), verts: tileList.nv, cut: cuts.length, plain: rest.length, ...not, holds: plan.G.nb.length, made: plan.G.made || 0, madeMs: plan.G.madeMs || 0, ms };
    // (`exact`: of the stretches, those of the copies no tile serves; the others are of what moves, or, with no tiles, of all)
    state.lastMesh = { on: true, why: '', ...prim.counts(), exact: exactCaps, tiles: !!plan, tilesMs: E ? E.ms : 0, tilesIn: E ? E.T.counts().madeIn : null, ms };
    return true;
  };
}
