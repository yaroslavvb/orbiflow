// draw-tiles.js — the strokes of a heavy drawing laid from tiles: the strokes round one piece are painted once, a picture for
// each value, and the chip lays that picture into every copy; the few copies it cannot serve are painted as they are, and
// the two are joined along those copies' rims (draw-tile.js has the reasons and the geometry, draw-tile-gl.js the chip's part).

import { mul3 } from './tc-group.js';
import { roomAt } from './clocks.js';
import { sized } from './print-canvas.js';
import { ptInPoly } from './clocks-outline.js';
import { dist } from './draw-geom.js';
import { pieceRim, reachOfPoints, tileChart, tileWalls, tileNeighbours, tileTemplates, createTileList, layTile } from './draw-tile.js';
import { createTileGl } from './draw-tile-gl.js';
import { LEAST_PX, copyFade, drawnOf } from './draw-paint.js';
import { nowMs } from './browser.js';

/**
 * When the strokes are laid from tiles: where the copies that are drawn times the parts the strokes are kept in come
 * to more than TILES_FROM, and from then on down to TILES_UNTIL (so that a picture at the mark does not change its
 * way from frame to frame). Below it the painter lays them stroke by stroke, which is exact and, for so few, quick.
 */
const TILES_FROM = 4000, TILES_UNTIL = 2800;
/**
 * From so many on the tiles do not wait for their program: it is made in the first picture that asks. The painter would lay
 * every stroke into every copy at each picture until it is there, and that takes longer (a dozen strokes on *237).
 */
const TILES_NOW = 24000;
/** A copy is laid from a tile that is at least this much finer than the screen shows the copy. */
const TILE_OVER = 1.25;
/** How many pixels the tiles' pictures have together, at most. */
export const TILE_TEXELS = 4.2e6;
/** How wide a tile's picture is, px, for `n` values: as wide as TILE_TEXELS allows, in steps of 64, from 128 to 2048. */
export const tileCellFor = (n) => Math.max(128, Math.min(2048, 64 * Math.floor(Math.sqrt(TILE_TEXELS / Math.max(1, n)) / 64)));

/** The pixels of g to a css pixel, as its transform has them (`cv`: the canvas it is of, `W`: how wide the picture is, css pixels). */
export const pixelsOf = (g, cv, W) => { const m = typeof g.getTransform === 'function' ? g.getTransform() : null; return m ? Math.hypot(m.a, m.b) : cv.width / Math.max(1, W); };
/** The canvas of g emptied, w by h px, and g laying whole ink by its own pixels again. */
export const blank = (g, w, h) => { g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h); };

/** Whether that line lies off the picture altogether: the copy has nothing to show. */
export function offPicture(line, pr) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < line.length; i += 2) { if (line[i] < x0) x0 = line[i]; if (line[i] > x1) x1 = line[i]; if (line[i + 1] < y0) y0 = line[i + 1]; if (line[i + 1] > y1) y1 = line[i + 1]; }
  return x1 < -2 || x0 > pr.W + 2 || y1 < -2 || y0 > pr.H + 2;
}

/**
 * The tiles of a Draw view. `state`: what the view's parts share (createDrawView, `state`); `paint`: createDrawPaint's;
 * `canvas`: the view's; `ready()`: the chip can lay what it could not before.
 *   plan(pr, own), sort(pr, plan, k)   whether a frame's strokes are laid from tiles and what from (own: by the chip's part here, on a canvas; else in another context); and its copies sorted for them
 *   paintFrame(g, pr, t, dt, what)   a frame onto the canvas g, the strokes from the tiles where they are laid that way
 *   list, gl, atlas  the copies that are laid (createTileList), the chip's part (createTileGl), and the tiles' pictures: `key`,
 *                    what they are of, and `lay(v, g)`, which paints the one of the value v
 *   not              of the frame's copies, how many no tile served, by why: layTile's word, and `away`, those whose rim is
 *                    off the picture
 *   newPiece(), forget(), again()   the piece is another; what the pictures are of has changed; which way the strokes are
 *                    laid is asked anew
 */
export function createDrawTiles(state, paint, canvas, ready) {
  // (whether they are laid from tiles now; the piece's own geometry, kept)
  let tilesOn = false, tg = null, tgSeq = 0, atlasOk = false, ownKey = '', layerCv = null, exactCv = null, statsKey = '', stats = null;
  const tileGl = createTileGl(undefined, null, ready), tileList = createTileList(), atlas = { key: '', lay: null }, o4 = [0, 0, 0, 0];
  const hideKey = () => (state.live && state.live.hide && state.live.hide.size ? Array.from(state.live.hide).sort().join(',') : '');
  /** The strokes of the drawing as they are drawn now: { items, parts (how many parts they are kept in), wide (half the widest, a length), sheer (whether any of their ink lets the ground through) }. */
  function strokeStats(pr) {
    const k = pr.rev + '|' + hideKey();
    if (k === statsKey && stats) return stats;
    const { live } = state, hide = live && live.hide ? live.hide : null, items = [];
    let parts = 0, wide = 0, sheer = false;
    for (const it of pr.items) {
      if (it.type !== 'stroke' || (hide && hide.has(it.id))) continue;
      items.push(it); parts += it.parts.length; wide = Math.max(wide, 0.5 * (it.w || 0));
      if (it.a < 0.97) sheer = true;
    }
    statsKey = k; stats = { items, parts, wide, sheer };
    return stats;
  }
  /** The piece's own geometry for the tiles (its rim, the tile's chart, its walls, the meshes), kept while the piece and the drawing's reach stay. */
  function tileGeom(kind, cap) {
    // (the reach in steps of a quarter, so that a drawing that grows does not ask for all of this at every stroke)
    const { set } = state, capQ = Math.pow(1.25, Math.ceil(Math.log(Math.max(cap, 1e-6)) / Math.log(1.25)));
    if (tg && tg.set === set && tg.cap === capQ) return tg;
    const rim = pieceRim(set, capQ, 240), far = reachOfPoints(kind, set.q, rim), geo = tileChart(kind, set.q, far, 512);
    tg = { id: ++tgSeq, set, cap: capQ, kind, rim, far, geo, ok: geo.ok, why: geo.ok ? '' : 'the piece reaches too far for a tile', tpl: null, walls: null, coarse: null, nb: null, nbSpill: -1, chart: null };
    if (tg.ok) {
      tg.walls = tileWalls(set, geo);
      if (!tg.walls) { tg.ok = false; tg.why = 'the piece has too many walls'; } else { tg.tpl = tileTemplates(geo); tg.coarse = pieceRim(set, capQ, 72); }
    }
    return tg;
  }
  /**
   * Whether this frame's strokes are laid from tiles, and what from: { cell, N, chart, items }, or null (the painter
   * lays them). The tiles' pictures are painted when the drawing, the inks or the piece have changed: here, for a frame on the
   * canvas (`own`), or by whoever lays them in a context of its own (draw-chip.js).
   */
  function tilePlan(pr, own = true) {
    const no = (why) => { state.lastTiles = { on: false, why }; return null; };
    const { set, tilesWant } = state;
    if (tilesWant === 'off') return no('off');
    if (pr.peirce || typeof document === 'undefined') return no('a chart that shows a copy more than once');
    // (a sphere's copies are few, and most of them large on the screen or cut by the limb: the tiles would serve a
    // handful, and the painter is as quick. The same for the plane on Riemann's sphere.)
    if (tilesWant !== 'on' && (pr.kind === 'S' || pr.C.limb)) return no('a sphere: few copies, and large');
    const ss = strokeStats(pr);
    if (!ss.parts) return no('no strokes');
    const parts = drawnOf(pr.copies) * ss.parts;
    if (tilesWant !== 'on') {
      tilesOn = parts > (tilesOn ? TILES_UNTIL : TILES_FROM);
      if (!tilesOn && parts > TILES_FROM / 2) tileGl.ok();   // (a stroke or two more and it is: the chip's part is made before)
      if (!tilesOn) return no('few');
    }
    const kind = pr.kind, G = tileGeom(kind, state.reach + dist(kind, set.p0, set.q) + ss.wide);
    if (!G.ok) return no(G.why);
    // (how far ink goes beyond its own piece, in steps of a half: the copies a tile holds are found again when it grows)
    const spill = ss.wide > 0 ? Math.pow(1.5, Math.ceil(Math.log(ss.wide) / Math.log(1.5))) : 0;
    if (G.nbSpill !== spill) { G.nb = tileNeighbours(set, G.geo, G.coarse, spill); G.nbSpill = spill; }
    if (G.nb.cut) return no('too many copies reach into the piece');
    if (own && !tileGl.ok(parts > TILES_NOW)) return no('no WebGL 2, or it is being made');
    const N = pr.N > 1 ? pr.N : 1, cell = tileCellFor(N);
    if (!G.chart || G.chart.cell !== cell) G.chart = tileChart(kind, set.q, G.far, cell);
    const key = [G.id, spill, cell, N, pr.rev, pr.dark ? 1 : 0, pr.tc ? 1 : 0, hideKey()].join('|');
    if (key !== atlas.key) {
      const chart = G.chart, mulT = pr.mul;
      // (kept: the shutter's context has tiles of its own, made from this same painter, draw-chip.js)
      atlas.lay = (v, g) => {
        const copies = G.nb.map((c) => ({ PM: mul3(chart.into, c.M), vi: N > 1 ? mulT[v * N + c.vi] : 0, px: 1e9 }));
        paint(g, { ...pr, W: cell, H: cell, C: chart, copies, peirce: null, tiles: null, items: ss.items, fine: true, arcs: false }, 0, 0, 'still');
      };
      atlas.key = key;
    }
    if (own) {
      // (and which context holds them: one that was lost and came back has no pictures. Until Mon 14 Dec 2026 the key
      // did not say so, the chip then would not draw, and the painter laid every stroke until the drawing next changed)
      const mine = key + '|' + tileGl.counts().made;
      if (mine !== ownKey) {
        const t1 = nowMs(), keep = { ...state.last };
        atlasOk = tileGl.setTiles(cell, N, atlas.lay);
        state.last = keep;
        ownKey = mine;
        G.made = (G.made || 0) + 1; G.madeMs = nowMs() - t1;
      }
      if (!atlasOk) return no('the tiles could not be made');
    }
    return { cell, N, chart: G.chart, items: ss.items, G, ss };
  }
  /**
   * The rim of the copy c on the screen, as a closed line [x, y, …] that goes round the way every such line here
   * does, or null where the chart gives none to rely on (a copy whose own place is hidden, or that holds the point
   * the chart sends infinitely far off: the line would then go round the outside).
   */
  function rimLine(pr, c, rim) {
    const { set } = state, { put } = pr.C, poly = [], x = [0, 0, 0];
    for (let i = 0; i + 2 < rim.length; i += 3) {
      x[0] = rim[i]; x[1] = rim[i + 1]; x[2] = rim[i + 2];
      if (!put(c.PM, x, o4)) return null;
      if (!(Math.abs(o4[0]) < 3e4 && Math.abs(o4[1]) < 3e4)) return null;
      poly.push(o4[0], o4[1]);
    }
    if (poly.length < 6 || put(c.PM, set.q, o4) !== 1 || !ptInPoly(o4[0], o4[1], poly, poly.length / 2)) return null;
    let area = 0;
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) area += poly[j] * poly[i + 1] - poly[i] * poly[j + 1];
    if (area < 0) for (let a = 0, b = poly.length - 2; a < b; a += 2, b -= 2) { const tx = poly[a], ty = poly[a + 1]; poly[a] = poly[b]; poly[a + 1] = poly[b + 1]; poly[b] = tx; poly[b + 1] = ty; }
    return poly;
  }
  // (a part of a stroke: a point of it, how far the others are from that one at most, and the longest step between two)
  const bounds = new WeakMap();
  function boundOf(part, kind) {
    let b = bounds.get(part);
    if (b) return b;
    const pts = part.pts, n = pts.length / 3, m = 3 * Math.floor(n / 2), c = [pts[m], pts[m + 1], pts[m + 2]], x = [0, 0, 0], was = [pts[0], pts[1], pts[2]];
    let r = 0, gap = 0;
    for (let i = 0; i < n; i++) {
      x[0] = pts[3 * i]; x[1] = pts[3 * i + 1]; x[2] = pts[3 * i + 2];
      r = Math.max(r, dist(kind, c, x));
      if (i) gap = Math.max(gap, dist(kind, was, x));
      was[0] = x[0]; was[1] = x[1]; was[2] = x[2];
    }
    b = { c, r, gap };
    bounds.set(part, b);
    return b;
  }
  /**
   * For each copy a tile holds beside the piece's own: of the strokes, as that copy has them, the runs whose ink
   * reaches into the piece (a Map from a stroke to those runs, each a part of its own), or null where none does.
   * A point that is farther beyond a wall than half the line's width is not in the piece, whichever wall. Kept with
   * the tile's geometry while the strokes stay as they are.
   *
   * A run is the stretches with an end within reach, and no more of the part: a part that comes over a wall goes on
   * across the whole of its own copy, and laid whole for every copy round each copy that is cut out it was about
   * a quarter of all that a frame laid in the half-plane (the frame's list, some 78,000 stretches, was 26 % shorter
   * without it; measured Sun 13 Dec 2026). A stretch
   * with both ends out of reach cannot touch the piece, the reach being half the line's width and half the longest
   * step; so a run ends at a point out of reach, and its round end lies past the rim, where the picture is cut.
   */
  function reachIn(G, ss) {
    const key = G.nbSpill + '|' + statsKey;
    if (G.inKey === key && G.into) return G.into;
    const { p0, walls } = state.set, kind = G.kind, y = [0, 0, 0];
    const carried = (M, x0, x1, x2) => { y[0] = M[0] * x0 + M[1] * x1 + M[2] * x2; y[1] = M[3] * x0 + M[4] * x1 + M[5] * x2; y[2] = M[6] * x0 + M[7] * x1 + M[8] * x2; return y; };
    G.into = G.nb.map((c, j) => {
      if (j === 0) return null;
      const M = c.M, m = new Map();
      for (const st of ss.items) {
        const half = 0.5 * (st.w || 0);
        let list = null;
        for (const part of st.parts) {
          const b = boundOf(part, kind);
          if (roomAt(kind, p0, walls, carried(M, b.c[0], b.c[1], b.c[2])) < -(b.r + half + 1e-9)) continue;
          const pts = part.pts, n = pts.length / 3, pad = half + 0.5 * b.gap + 1e-9;
          // (`from`: the first point of the run that is open, the point before the first within reach)
          let from = -1, out = 2;
          for (let i = 0; i <= n; i++) {
            const within = i < n && roomAt(kind, p0, walls, carried(M, pts[3 * i], pts[3 * i + 1], pts[3 * i + 2])) > -pad;
            if (within) { if (from < 0) from = Math.max(0, i - 1); out = 0; continue; }
            // (one point out of reach ends a stretch that came from within; a second one ends the run)
            if (from < 0 || (++out < 2 && i < n)) continue;
            const to = Math.min(n - 1, i - 1);
            (list || (list = [])).push(from === 0 && to === n - 1 ? part : { ...part, pts: pts.slice(3 * from, 3 * (to + 1)) });
            from = -1;
          }
        }
        if (list) m.set(st, list);
      }
      return m.size ? m : null;
    });
    G.inKey = key;
    return G.into;
  }
  /**
   * What is painted for the copies `es` that no tile serves: each of them whole, and of the copies round each the
   * parts whose ink reaches into it.
   */
  function exactCopies(pr, es, G, ss) {
    const into = reachIn(G, ss), N = pr.N, mulT = pr.mul, out = [];
    for (const e of es) {
      out.push({ PM: e.PM, vi: e.vi, px: e.px, off: false, k: e.k });
      for (let j = 1; j < G.nb.length; j++) if (into[j]) out.push({ PM: mul3(e.PM, G.nb[j].M), vi: N > 1 ? mulT[e.vi * N + G.nb[j].vi] : 0, px: e.px, off: false, k: e.k, only: into[j] });
    }
    return out;
  }
  /**
   * The copies of a frame sorted for the tiles: those a tile serves go into tileList (`k`: the picture's pixels to a css
   * pixel), and the answer is the others that show, for the painter. null where the tiles would serve fewer than are
   * left: the painter lays them all, it is not slower.
   */
  function sortCopies(pr, plan, k) {
    const most = plan.cell / (2 * k * TILE_OVER), put = pr.C.put, tpl = plan.G.tpl, layered = pr.N > 1, exact = [];
    tileList.reset();
    const not = tiles.not = { hidden: 0, odd: 0, large: 0, bent: 0 };
    for (const c of pr.copies) {
      if (c.px < LEAST_PX || c.off) continue;
      const fade = copyFade(c.px, pr);
      if (!(fade > 0)) continue;
      const st = layTile(tileList, put, c.PM, tpl, layered ? c.vi : 0, fade, most);
      if (st === 'laid') continue;
      not[st]++;
      if (st !== 'hidden') exact.push(c);
    }
    if (state.tilesWant === 'on' || exact.length <= tileList.copies) return exact;
    state.lastTiles = { on: false, why: 'the tiles serve too few of the copies', ...not, laid: tileList.copies };
    return null;
  }
  /**
   * The strokes of a frame into g from the tiles, if this frame's are laid that way (true), or nothing (false: the
   * painter lays them stroke by stroke). A copy the tile serves is the chip's; the others are painted here, cut at
   * their own rims, and put where the chip's picture has been cut out along the same rims, so that the two fit as
   * two cuts along one line do.
   */
  function tileStrokes(g, pr) {
    const t1 = nowMs(), ms0 = state.last.ms, plan = tilePlan(pr);
    if (!plan) return false;
    const G = plan.G, k = pixelsOf(g, canvas, pr.W);
    const pxW = Math.max(1, Math.round(pr.W * k)), pxH = Math.max(1, Math.round(pr.H * k));
    const exact = sortCopies(pr, plan, k);
    if (!exact) return false;
    const glc = tileGl.draw(tileList, { W: pr.W, H: pr.H, pxW, pxH, walls: G.walls });
    if (!glc) { ownKey = ''; state.lastTiles = { on: false, why: 'the chip would not draw' }; return false; }
    let cut = 0, plain = 0;
    if (!exact.length) g.drawImage(glc, 0, 0, pr.W, pr.H);
    else {
      const path = new Path2D(), cuts = [], rest = [], { not } = tiles;
      for (const c of exact) {
        const line = rimLine(pr, c, G.rim);
        if (!line) { rest.push(c); continue; }
        if (offPicture(line, pr)) { not.away = (not.away || 0) + 1; continue; }
        path.moveTo(line[0], line[1]);
        for (let i = 2; i < line.length; i += 2) path.lineTo(line[i], line[i + 1]);
        path.closePath();
        cuts.push(c);
      }
      const own = cuts.length ? { ...pr, copies: exactCopies(pr, cuts, G, plan.ss), items: plan.items, fine: true } : null;
      if (!plan.ss.sheer) {
        // (ink that hides what is under it: the painter's picture of those copies goes over the chip's, cut at
        // their rims. Under it, a pixel and a half inside the rims, lies the same picture from the tiles round them.)
        g.drawImage(glc, 0, 0, pr.W, pr.H);
        if (own) { g.save(); g.clip(path); paint(g, own, 0, 0, 'still'); g.restore(); }
        if (rest.length) paint(g, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
      } else {
        // (ink that lets the ground through would be twice as strong where the two pictures lie on each other: the
        // chip's is cut out along those copies' rims, the painter's is cut at the same rims, and the two are added,
        // so that along a rim the one has what the other lacks of each pixel)
        layerCv = sized(layerCv, pxW, pxH);
        const lg = layerCv.getContext('2d');
        blank(lg, pxW, pxH);
        lg.drawImage(glc, 0, 0);
        lg.setTransform(k, 0, 0, k, 0, 0);
        if (own) {
          lg.globalCompositeOperation = 'destination-out'; lg.fillStyle = '#000'; lg.fill(path);
          exactCv = sized(exactCv, pxW, pxH);
          const xg = exactCv.getContext('2d');
          blank(xg, pxW, pxH);
          xg.setTransform(k, 0, 0, k, 0, 0);
          xg.save(); xg.clip(path);
          paint(xg, own, 0, 0, 'still');
          xg.restore();
          lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'lighter';
          lg.drawImage(exactCv, 0, 0);
          lg.setTransform(k, 0, 0, k, 0, 0);
        }
        lg.globalCompositeOperation = 'source-over';
        // (a copy with no rim to cut along: its own strokes, over the rest)
        if (rest.length) paint(lg, { ...pr, copies: rest, items: plan.items, fine: true }, 0, 0, 'still');
        g.drawImage(layerCv, 0, 0, pr.W, pr.H);
      }
      cut = cuts.length; plain = rest.length;
    }
    state.lastTiles = { on: true, cell: plan.cell, layers: plan.N, laid: tileList.copies, formula: tileList.formula, rings: tileList.rings.slice(), verts: tileList.nv, cut, plain, ...tiles.not, holds: G.nb.length, made: G.made || 0, madeMs: G.madeMs || 0, ms: nowMs() - t1 };
    // (the frame's time: all of this, the painting of the copies that are cut out counted once)
    state.last.ms = ms0 + state.lastTiles.ms;
    return true;
  }
  /** A frame into g (as draw-paint.js, paint): the strokes from the tiles where they are laid that way. */
  function paintFrame(g, pr, t, dt, what = 'all') {
    if (what !== 'moving' && tileStrokes(g, pr)) return what === 'still' ? true : paint(g, pr, t, dt, 'moving');
    return paint(g, pr, t, dt, what);
  }

  const tiles = {
    hideKey, stats: strokeStats, plan: tilePlan, sort: sortCopies, exactCopies, rimLine, paintFrame, list: tileList, gl: tileGl, atlas, not: null,
    isOn: () => tilesOn,
    newPiece: () => { tg = null; atlas.key = ''; ownKey = ''; statsKey = ''; },
    forget: () => { atlas.key = ''; ownKey = ''; statsKey = ''; },
    again: () => { tilesOn = false; atlas.key = ''; ownKey = ''; },
  };
  return tiles;
}
