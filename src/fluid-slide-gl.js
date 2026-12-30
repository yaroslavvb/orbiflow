// fluid-slide-gl.js — the pictures of a piece of surface that a slider has reshaped, made of those of the piece of the shape before (fluid-domain-slide.js: which place of the one lies where on the other): the tiles of the new one, each laid
// in one draw with the others of its kind, and what is seen on them read once (fluid-slide-shaders.js).
//
//   runSlide, slideRow     the fluid goes over to the new piece, with all that is on it (fluid-gl-domain.js)
//   dress, undress         the fluid stays on its piece, and one picture is drawn as if it had gone over (fluid-loop-slide.js): from here on the display finds the new piece, its walls and its ink, and after the picture the engine's own again. No
//                          program of the display knows of it.

import { bindField, bindPieces, bindWay, fieldsNow, uploadWalls } from './fluid-gl-fold.js';
import { MAX_FLUID_WALLS } from './domain-capacity.js';
import { toColMajor3 } from './fluid-gl-programs.js';
import { createGlBuffer, deleteFbo } from './gl-utils.js';
import { createNearestDataTex } from './fluid-zoom-runtime.js';
import { PLACES_WIDE, TILE_TEXELS } from './fluid-slide-shaders.js';
import { MOST_SIDES, coverOf } from './slide-map.js';
import { inkBetween } from './tc-inks.js';
import { inv, mul } from './hyp.js';
import { createVeil } from './fluid-veil.js';

/** The picture by which whoever stands on a piece goes over to the next (SLIDE_FS, uAsk 2) has so many places a side: between two of them nothing is lost, for the map has no leap. */
const TABLE_SIDE = 256;

/** The numbers of a hexagon as its uniforms take them. */
const lines = new Float32Array(4 * MOST_SIDES), corners = new Float32Array(4 * MOST_SIDES), sides = new Float32Array(3 * MOST_SIDES), ends = new Float32Array(12), endTo = new Float32Array(27), endFrom = new Float32Array(27);
function bindHexagon(gl, u, h) {
  h.lines.forEach((n, k) => { const c = h.corners[k], s = h.sides[k]; lines.set([n[0], n[1], n[2], h.sines[k]], 4 * k); corners.set([c[0], c[1], c[2], s.ratio], 4 * k); sides.set([s.ch, s.sh, s.whole], 3 * k); });
  ends.fill(0);
  h.ends.forEach(({ kind, side, K, Ki, by, wide }, i) => { ends.set([kind, side, by, wide], 4 * i); toColMajor3(K, endTo.subarray(9 * i, 9 * i + 9)); toColMajor3(Ki, endFrom.subarray(9 * i, 9 * i + 9)); });
  gl.uniform1i(u.uSides, h.m);
  gl.uniform1i(u.uRigid, h.isRigid ? 1 : 0);
  gl.uniform1i(u.uWhole, h.m ? 0 : 1);
  gl.uniform4fv(u.uLine, lines);
  gl.uniform4fv(u.uCorner, corners);
  gl.uniform3fv(u.uSide, sides);
  gl.uniform4fv(u.uEnd, ends);
  gl.uniformMatrix3fv(u.uEndTo, false, endTo);
  gl.uniformMatrix3fv(u.uEndFrom, false, endFrom);
}

/**
 * The tiles of a map, kind by kind, as the card is handed them: { numbers: the texels of one picture, first the corners of what is laid over a tile of each kind and then the tiles; draws: for each of the lists of tiles, [the hexagon, where its corners begin and
 * how many there are, where its tiles begin and how many there are] }.
 */
export function pack({ map, tiles }) {
  const covers = map.hexes.map(coverOf), corners = covers.reduce((n, c) => n + c.length / 3, 0), all = tiles.reduce((n, list) => n + list.length, 0);
  const rows = Math.ceil((corners + TILE_TEXELS * all) / PLACES_WIDE), numbers = new Float32Array(4 * PLACES_WIDE * rows), begins = [];
  let at = 0;
  for (const c of covers) { begins.push(at); for (let i = 0; i < c.length; i += 3) numbers.set([c[i], c[i + 1], c[i + 2]], 4 * at++); }
  const draws = tiles.map((list) => covers.flatMap((c, y) => {
    const first = at;
    for (const { y: of, par, A, B } of list) if (of === y) { const o = 4 * at; toColMajor3(A, numbers.subarray(o, o + 9)); toColMajor3(B, numbers.subarray(o + 9, o + 18)); numbers[o + 18] = par ? -1 : 1; at += TILE_TEXELS; }
    // (a tube's one tile has no corners, and is laid over all of the picture)
    return at > first && (c.length || !map.hexes[y].m) ? [[map.hexes[y], begins[y], c.length / 3 || 3, first, (at - first) / TILE_TEXELS]] : [];
  }));
  return { rows, numbers, draws };
}

export function installSlide(ctx) {
  // (the picture of the corners and the tiles, and whose they are)
  let places = null, held = null, table = null;

  function hold(laid) {
    const { gl } = ctx;
    if (held?.laid === laid) return;
    held = { laid, ...pack(laid) };
    gl.activeTexture(gl.TEXTURE0 + 2);
    if (places && places.rows >= held.rows) {
      gl.bindTexture(gl.TEXTURE_2D, places.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PLACES_WIDE, held.rows, gl.RGBA, gl.FLOAT, held.numbers);
      return;
    }
    if (places) gl.deleteTexture(places.tex);
    const rows = 2 * held.rows, room = new Float32Array(4 * PLACES_WIDE * rows);
    room.set(held.numbers);
    places = { rows, tex: createNearestDataTex(gl, PLACES_WIDE, rows, room) };
  }
  /** The tiles of the s-th list, on the target as it is bound, by the program in use. (Units 0 and 1 are the pictures of the piece before.) */
  function draw(u, laid, s) {
    const { gl } = ctx;
    hold(laid);
    gl.activeTexture(gl.TEXTURE0 + 2);
    gl.bindTexture(gl.TEXTURE_2D, places.tex);
    gl.uniform1i(u.uPlaces, 2);
    for (const [hexagon, first, count, from, n] of held.draws[s]) {
      bindHexagon(gl, u, hexagon);
      gl.uniform1i(u.uCover, first);
      gl.uniform1i(u.uTiles, from);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, count, n);
    }
  }
  /** `over`: a picture as large, for where nothing is laid; else that is bare ground. */
  function open(to, over = null) {
    const { gl } = ctx;
    if (over) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, over.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
      gl.blitFramebuffer(0, 0, to.w, to.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
    gl.bindVertexArray(ctx.emptyVao);
    if (over) return;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function close(to) {
    ctx.setVp(0, 0);
    ctx.setLastWritten(to.fbo, ctx.simIsFloat);
    ctx.mark2DFbosDirty();
    ctx.perfHooks?.addCount?.('fboPasses', 1);
  }

  /** What is on the piece before, drawn into the picture `to` of the new one, `res` cells to a side of it: each of its sheets by its own list. `over`: open's. */
  function lay(u, laid, ways, to, res, over) {
    const { gl } = ctx;
    open(to, over);
    ways.forEach((way, s) => {
      const x = (s % ctx.across) * res, y = Math.floor(s / ctx.across) * res;
      bindWay(ctx, u, way);
      gl.uniform3f(u.uNewSquare, x, y, res);
      gl.viewport(x, y, res, res);
      draw(u, laid, s);
    });
    close(to);
  }
  /** The program for the pictures of a piece, told of both. */
  function useOver(oldDomain, newDomain, was) {
    const { prog, u } = ctx.slideProgram('over');
    ctx.gl.useProgram(prog);
    bindPieces(ctx, u, oldDomain, newDomain, was);
    return u;
  }

  /** The window's picture, from its own and from the ink of the piece before (`was`): into `to`, as large. */
  function layWindow(oldDomain, slide, was, { win, size, own, laid }, to) {
    const { gl } = ctx, { prog, u } = ctx.slideProgram('window');
    gl.useProgram(prog);
    bindPieces(ctx, u, oldDomain, oldDomain, was);
    bindField(ctx, u, was.dye, 0);
    // (it lies in the colours of the picture)
    bindWay(ctx, u, { ink: inkBetween(oldDomain, slide.pa, {}, {}), from: slide.pa.colorPerm?.[2] || 0 });
    gl.uniform1i(u.uOwn, own.attach(3));
    gl.uniform1i(u.uWinMode, win.mode);
    gl.uniform2f(u.uWinCenter, win.center[0], win.center[1]);
    gl.uniform2f(u.uWinHalf, win.half[0], win.half[1]);
    gl.uniform2f(u.uWinSize, size[0], size[1]);
    gl.uniformMatrix3fv(u.uToWin, false, toColMajor3(mul(win.Cinv, inv(slide.pa.M)), ctx.mat3Scratch));
    // (at the very rim of a disc the tiles go on without end, as small as its texels: there it stays as it was)
    open(to, own);
    gl.viewport(0, 0, size[0], size[1]);
    draw(u, laid, 0);
    close(to);
  }

  /**
   * One picture of a piece over to the next, by the program in use: the flow (1) or an ink (0) `from`, into `to`. `isShown`: for a picture alone. Then nobody makes what lies outside the piece anew from it (openFluid), of which the display's coarser copies have a
   * little: it is what lay there on the piece before.
   */
  function carry(u, slide, ways, from, to, res, asks, isShown = false) {
    bindField(ctx, u, from, 0);
    ctx.gl.uniform1i(u.uAsk, asks);
    lay(u, slide, ways, to, res, isShown ? from : null);
  }

  const isMade = () => ['over', ...(ctx.hypZoomGL ? ['window'] : [])].map(ctx.slideProgram).every(Boolean);

  // ---- one picture alone

  // (the pictures that are shown: the ink of the piece, what the sparks have drawn, the window's ink; the new piece's walls; the last pieces that were shown, by their numbers; and what the engine had before it was dressed)
  const shown = { ink: null, stars: null, window: null }, veil = createVeil();
  let walls = null, seen = null, reach = 0, seenAs = -1, own = null, wornAt = 0;
  /** They are given back when no slider has been pulled for so many pictures, or another surface is up: on a desk they are some 30 MB. */
  const KEPT = 600;
  function dropShown() { for (const name of Object.keys(shown)) { deleteFbo(ctx.gl, shown[name]); shown[name] = null; } }
  /** The one of them of that size. */
  function target(name, w, h) {
    const { internal, format, type, filter } = ctx.dyeFmt, had = shown[name];
    if (had?.w === w && had.h === h) return had;
    deleteFbo(ctx.gl, had);
    return (shown[name] = ctx.createFbo(w, h, internal, format, type, filter));
  }
  /** What the display asks the engine of the piece. */
  const WORN = ['currentDomain', 'domCx', 'domCy', 'domHx', 'domHy', 'inradiusCosh', 'domainSeq', 'wallUbo', 'veil'];

  /** What the engine has of its own is kept: it is there again after the picture (undress). */
  function keep(frame, F) {
    const { picToDom, before } = frame;
    own = { frame, F, picToDom, before, M: F.M, wallCount: F.wallCount, ...Object.fromEntries(WORN.map((key) => [key, ctx[key]])) };
  }
  /** The veil of a piece that is shown, whose ink ends `flare` out in its funnels (fluid-veil.js): made when either is another than in the last picture. */
  function veilOf(piece, flare) {
    if (seen !== piece || reach !== flare) { seen = piece; reach = flare; veil.set(ctx.gl, { ...piece, flare }); }
    return veil;
  }

  /**
   * Under a slider: from here to undress the picture of `frame` is of the piece that the loop has made of the engine's own (args.slide: { domain, over }), and its ink is that one's, read over to it once. false: the picture is of the engine's own piece.
   * (args.slide: { flare }: a tube on its strip or its ring, which show that piece by the Length of now. Its ink ends so far out in the funnels in this picture: fluid-loop-slide.js, showOwn.) `F`: the frame's own notes (fluid-display-hyp.js).
   */
  function dress(frame, F) {
    const { domain, over, flare } = frame.args?.slide || {}, from = ctx.currentDomain;
    if (flare && from?.flare > flare) { keep(frame, F); ctx.veil = veilOf(from, flare); return false; }
    if (!domain && (shown.ink || shown.stars) && ctx.renderCount - wornAt > KEPT) dropShown();
    if (!domain || over.slide.from !== from || !ctx.canDress() || (ctx.cuspGL && !ctx.cuspGL.standIn(domain))) return false;
    const { gl, sparks } = ctx, { slide, ways, pic } = over, was = fieldsNow(ctx), window = F.hypChildOn ? ctx.hypZoomGL?.slides(slide) : null;
    // (the stars by themselves where the display lays them over the ink: the window's, and the piece's own where a figure wears that, whose layer may be of another size: fluid-sparks-gl.js, apart)
    const stars = window || sparks.apart ? sparks.ink : null;
    ctx.setPassState();
    // (the pictures first: one that is made takes the place of another on the card's units. Under a time reversal what is shown is the film's: a picture of its own, which may be finer than the fluid's ink, and one for the window)
    const lit = ctx.displayDye(), ink = target('ink', lit.w, lit.h), drawn = stars && target('stars', stars.w, stars.h);
    if (window) layWindow(from, slide, ctx.filmShown() ? { ...was, dye: lit } : was, { ...window, own: window.shown }, target('window', ...window.size));
    const u = useOver(from, domain, was);
    carry(u, slide, ways, lit, ink, lit.w / ctx.across, 0, true);
    if (stars) carry(u, slide, ways, stars, drawn, stars.w / ctx.across, 0, true);

    const { picToDom, before } = frame;
    keep(frame, F);
    // (a number that no piece of the engine's own has: what is kept of a picture that stands is this piece's. And where its ink goes out in a cusp or a funnel)
    if (seen !== domain) seenAs--;
    veilOf(domain, domain.flare);
    walls ||= createGlBuffer(gl, gl.UNIFORM_BUFFER, ctx.wallBuf.byteLength, gl.DYNAMIC_DRAW);
    const { cx, cy, hx, hy } = ctx.domainBox(domain);
    Object.assign(ctx, { currentDomain: domain, domCx: cx, domCy: cy, domHx: hx, domHy: hy, domainSeq: seenAs, wallUbo: walls, veil, slid: { ink, stars: drawn || null, window: window ? shown.window : null } });
    uploadWalls(ctx, domain.walls);
    frame.picToDom = pic; F.M = pic.M; F.wallCount = Math.min(MAX_FLUID_WALLS, domain.walls.length);
    // (where the picture stood a frame ago is told on this piece too, by the same step of the picture. Told on the fluid's own, a hand that slid it meanwhile smeared it along the way from the one piece to the other: over 80 px in place of 12)
    if (before?.M) frame.before = { ...before, M: mul(pic.M, mul(inv(picToDom.M), before.M)) };
    // (while the slider moves no place is kept: each picture has another piece)
    const { uvCache } = ctx;
    if (uvCache.bakedDomainSeq !== seenAs) { uvCache.bakedDomainSeq = seenAs; uvCache.valid = false; uvCache.streak = 0; }
    ctx.slidPictures++; wornAt = ctx.renderCount;
    return true;
  }
  /** The engine has its own piece again, where it was dressed. */
  function undress() {
    if (!own) return;
    const { frame, F, picToDom, before, M, wallCount, ...worn } = own;
    own = null;
    Object.assign(ctx, worn, { slid: null });
    ctx.gl.bindBufferBase(ctx.gl.UNIFORM_BUFFER, 0, ctx.wallUbo);
    ctx.cuspGL?.standIn(null);
    frame.picToDom = picToDom; frame.before = before; F.M = M; F.wallCount = wallCount;
  }

  Object.assign(ctx, {
    slidPieces: 0, slidPictures: 0, slid: null,
    dress, undress, dropShown,
    /** May a slider be shown so on the piece that there is? Not while the card is still making the programs. */
    canDress: () => ctx.ready && !ctx.lost && ctx.currentDomain?.kind === 'H' && isMade(),
    /** Can the new piece come by all that the one before has tile by tile? Not while the card is still making the programs: then it goes over by one motion, as it does where no slider leads from the one to the other (fluid-gl-fold.js, runRemap). */
    canSlide: (oldDomain, over) => !!over?.slide && over.slide.from === oldDomain && isMade(),
    /**
     * All that the piece `oldDomain` has, on the pictures of `newDomain`, which a slider has made of it, by `slide` (fluid-loop-domain.js, goesOver): the window's ink, the flow, the ink, and what the sparks have drawn. The engine's own fields are those of the
     * piece before till here, and the new one's from here on.
     */
    runSlide(oldDomain, newDomain, ways, slide) {
      const was = fieldsNow(ctx), { sparks } = ctx, window = ctx.hypZoomGL?.slides(slide), drawn = sparks.drawn();
      // (what the sparks have drawn goes over to a spare picture as large, and that one is spare from then on: the ink's own, or where the stars have a grid of another size the one that they are shown on)
      const isApart = !!drawn && drawn.w !== ctx.dyeTmpFbo.w, spare = isApart ? target('stars', drawn.w, drawn.h) : ctx.dyeTmpFbo;
      ctx.slidPieces++;
      if (window) { layWindow(oldDomain, slide, was, window, window.to); window.took(); }
      const u = useOver(oldDomain, newDomain, was);
      carry(u, slide, ways, was.vel, ctx.velFbo.write, ctx.SIM_RES, 1); ctx.velFbo.swap();
      carry(u, slide, ways, was.dye, ctx.dyeFbo.write, ctx.DYE_RES, 0); ctx.dyeFbo.swap();
      if (!drawn) return;
      carry(u, slide, ways, drawn, spare, drawn.w / ctx.across, 0);
      if (isApart) { shown.stars = sparks.takeDrawn(spare); wornAt = ctx.renderCount; } else ctx.dyeTmpFbo = sparks.takeDrawn(spare);
    },
    /** And the sparks and the specks themselves, once the new piece has its walls: each asks on a picture of the old piece where that place lies on the new one. */
    slideRow(oldDomain, newDomain, { back }) {
      const { sparks, velFmt: { internal, format, type, filter } } = ctx, side = TABLE_SIDE * ctx.across;
      if (!sparks.hasRow()) return;
      if (table?.w !== side) { deleteFbo(ctx.gl, table); table = ctx.createFbo(side, side, internal, format, type, filter); }
      carry(useOver(newDomain, oldDomain, fieldsNow(ctx)), back, back.ways, ctx.dyeFbo.read, table, TABLE_SIDE, 2);
      sparks.remapH(oldDomain, newDomain, back, ctx.mat3Scratch, table);
    },
    /** Another card's context: what stood on it is gone. */
    slideLost() { veil.lost(); places = held = table = walls = seen = own = ctx.slid = null; shown.ink = shown.stars = shown.window = null; },
  });
}
