// fluid-mouths-gl.js — what the film's walk is told of the piece it is on ("Time + Color" with a time reversal; fluid-turn-gl.js, fluid-walk-shaders.js): where the mouths
// stand of the jets and wells that lay ink, which of them are near each place, what each of them lays in each stretch of time, how a place comes home once the
// walk has left the piece, and on the ball where the film has the ink that was blown at a place.
//
// The first two and the last are of the piece and its jets, and made once for them; but where a mouth beside a mirror lays its ink goes by the size of the nozzles too (jet-packets.js, inkPlaces): each picture of the film has the places of the size that they had then, as it has how wide and how fast the ink was laid. What the mouths lay goes by the time alone (jet-packets.js, inkAt), so a picture of the film has a
// table of its own for the stretches that come after it, and that is the same when the next picture is made and in every frame that is shown from the first.

import { inkMouths, inkLongs, inkPlaces, inkReach, inkFar, inkShift, inkAt } from './jet-packets.js';
import { TUNE } from './jet-look.js';
import { PLACES_WIDE, LISTS, STRETCH, STRETCHES, HALF_STEP } from './fluid-walk-shaders.js';
import { freeTargets, wrapOf, onlyNews } from './fluid-kept-gl.js';
import { apply3, mul3, transpose3, len3, sub3 } from './gl-math.js';

/** A jet's ink is worth nothing farther out than so many of its radii: e to the minus nine. (A well's has a rim, a hair past which there is none) */
const REACH = 3, RIM = 1.02;
/** And farther out than so many of its widths nobody sees what a jet lays, at the fastest rate that one has: a twentieth of a level of 255. By this the first go of a walk tells the places that no mouth comes near (fluid-walk-shaders.js, uAway). */
const SEEN = 2.4;
/** How far a mouth lays its ink from where it blows, with nozzles of the size `size`: so much, and so much for each unit that it lays it wide. */
const spanOf = (m, size) => { if (m.well) return [0, RIM]; const { by, long } = inkShift(m.o, size); return [by, SEEN * long]; };
/** A jet of the hyperbolic plane has so many copies in the engine's passes (fluid-shaders-splat.js, MAX_SPLAT_COPIES), the nearest: the film lays as many. */
const COPIES_H = 12;
const IDENTITY = [{ M: [1, 0, 0, 1], t: [0, 0], A: [1, 0, 0, 1] }], ROUND = [0, 0, 0];

/**
 * The places of `list`, each once, with how many of the list stand there: a mouth on a mirror is its own image, and the engine's splats count both. `apart(a, b)`: the square of how far two are apart. `inked`: where the ink of each is laid at the size that
 * the nozzles have now, if that is elsewhere (jet-packets.js, inkPlaces), and `longs`: by what each nozzle is longer than wide there (inkLongs).
 */
function onceEach(list, inked, longs, apart) {
  const out = [];
  list.forEach((p, i) => { const there = out.find((e) => apart(e.p, p) < 1e-8); if (there) there.times++; else out.push({ p, ink: inked ? inked[i] : p, long: longs ? longs[i] : ROUND, times: 1 }); });
  return out;
}
/** The places of the mouths on a flat piece: each at every image under the piece's own turns and mirrors, (u, v) in its own coordinates. */
function placesE({ o }, { syms, frieze }, ink, long) {
  const wrap = (x) => x - Math.floor(x), off = (x) => x - Math.round(x), images = Array.isArray(syms) && syms.length ? syms : IDENTITY;
  const all = (uv) => images.map(({ M, t }) => { const u = M[0] * uv[0] + M[1] * uv[1] + t[0], v = M[2] * uv[0] + M[3] * uv[1] + t[1]; return [wrap(u), frieze ? v : wrap(v), 0]; });
  return onceEach(all(o.uv), ink && all(ink[0]), long && images.map(({ A }) => [A[0] * long[0][0] + A[1] * long[0][1], A[2] * long[0][0] + A[3] * long[0][1], 0]), (a, b) => off(a[0] - b[0]) ** 2 + (frieze ? a[1] - b[1] : off(a[1] - b[1])) ** 2);
}
/** On the hyperbolic plane: the copies that the engine's splats have. (A way that is told by the disc's two directions at the point q, as one of the hyperboloid's) */
const onHyperboloid = ([x, y], q) => { const up = x * q[0] + y * q[1], k = up / (1 + q[2]); return [x + k * q[0], y + k * q[1], up]; };
const placesH = ({ o }, ink, long) => onceEach(o.copies.slice(0, COPIES_H).map((c) => c.q), ink, long && long.map((l, i) => onHyperboloid(l, ink[i])), (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 - (a[2] - b[2]) ** 2);
/**
 * On the ball: the directions, in the page's own frame, at which the page shows the mouth: the place d of the page has the film's ink of G B d (tc-turn.js), so a mouth at p, or at any
 * of its images under the piece's symmetries, is seen at Bᵀ Gᵀ p. Those outside of the page's box by more than a mouth's reach are left out.
 */
function placesS({ o }, { group, B, half, G }, reach, ink, long) {
  const back = transpose3(mul3(G, B)), out = [], seen = (g, p) => apply3(back, apply3(g, p));
  for (const g of group) {
    const d = seen(g, o.copies[0].p), n = Math.sqrt(Math.max(1e-12, 1 + d[2]));
    if (d[2] > -0.999 && (Math.abs(d[0] / n) > half[0] + reach || Math.abs(d[1] / n) > half[1] + reach)) continue;
    if (!out.some((e) => len3(sub3(e.p, d)) < 1e-4)) out.push({ p: d, ink: ink ? seen(g, ink[0]) : d, long: long ? seen(g, long[0]) : ROUND, times: 1 });
  }
  return out;
}

/**
 * The mouths of the jets `set` as the walk's table of places has them: { list: [[x, y, z, source and how many stand there]…], inked, longs, fars, mouths, reach }. `page`: the ball's { B, half, G, group }.
 * `gone`: mouths that are no more, and in the film still. `inked`: the same list with the places where their ink is laid with nozzles of the size `size`, and `longs` with what each is longer by there than wide; asked for again at another size it is given
 * the `reach` of the first time, by which the list is made, and so has the same rows. `fars`: how far each one's ink ever goes from there, at any size, how many of its own widths a spot of it goes, and how far it goes at the size `size` (below 0 a well's), which the list has by its sources too, `spans`: TURN_NEAR_FS.
 */
export function mouthPlaces(set, domain, page = null, gone = [], size = TUNE.ink, reach = null) {
  const mouths = [...inkMouths(set), ...gone], list = [], inked = [], longs = [], fars = [];
  const spans = mouths.map((m) => { const [by, each] = spanOf(m, size); return by + each * inkReach([m]) * (m.well ? 1 : size); });
  reach ??= REACH * inkReach(mouths);
  mouths.forEach((m, k) => {
    const far = [(m.well ? RIM : 1) * inkFar(m, REACH), m.well ? RIM : REACH, m.well ? -spans[k] : spans[k], 0], ink = m.well ? null : inkPlaces(m.o, size), long = m.well ? null : inkLongs(m.o, size), at = domain.kind === 'E' ? placesE(m, domain, ink, long) : domain.kind === 'S' ? placesS(m, page, reach, ink, long) : placesH(m, ink, long);
    // (the source's number, and the count in sixteenths behind it)
    for (const { p, ink: q, long: l, times } of at) { const of = k + Math.min(times, 15) / 16; list.push([p[0], p[1], p[2], of]); inked.push([q[0], q[1], q[2], of]); longs.push([l[0], l[1], l[2], 0]); fars.push(far); }
  });
  return { list, inked, longs, fars, spans, mouths, reach };
}

/** So far beside its ink a mouth is on a place's list still: a tenth of how far the widest of them lays any. A narrow jet is asked for along the whole way of a stretch, from its middle. */
const roomOf = ({ reach }) => 0.1 * reach;
const placeOf = ({ o }) => o.uv || o.copies[0].q || o.copies[0].p;
/** Whether two mouths are one, also where the jets have been laid anew, or are of another size (each picture of the film knows how wide they were then). */
const isSame = (a, b) => a.o === b.o || (a.well === b.well && a.o.name === b.o.name && placeOf(a).every((x, i) => x === placeOf(b)[i]));
/** So many mouths that are no more are kept at the most, the last ones: a hand on a slider may lay the jets anew many times in a period. */
const GONE = 32;

/** `createFbo` as the engine's. */
export function createMouths({ gl, createFbo, say = onlyNews(gl) }) {
  const sheets = new Map();                                              // (small tables of numbers, written from here: { tex, w, h } by name)
  let set = null, key = '', of = null, live = 0, places = null, placedFor = '', nearFbo = null, awayFbo = null, homeFbo = null, partnerFbo = null, homes = 0, both = new Float32Array(0);
  // (how far the mouths reach, for the two films of a walk: uSpan, uSpanBy, uSpanLeast. Of each table that laidAfter wrote it is worked out once: a frame asks for the same two as the one before)
  const reaches = new Float32Array(4 * STRETCHES), reachBy = [0, 0]; let reachLeast = 0, known = new WeakMap();
  /** How far the jets lay their ink in each stretch of the table `t`, and how far the wells, with nozzles of the size `size` and no spot narrower than `least`, in parts of the span of each (mouthPlaces); and by how much more at the most for each unit that a spot may not be narrower than. */
  function reachesOf(t, size, least) {
    const asked = `${size}|${least}`, has = known.get(t); if (has && has.asked === asked) return has;
    const far = new Float32Array(2 * STRETCHES).fill(-1e4); let more = 0;
    of.mouths.forEach((m, j) => {
      const [by, each] = spanOf(m, size), span = of.spans[j]; more = Math.max(more, each / span);
      // (a nozzle that stands open lays its ink no farther from where it blows than a narrow one: it is on its way back there)
      for (let i = 0; i < STRETCHES; i++) { const wide = Math.abs(t[4 * (STRETCHES * j + i) + 3]), at = 2 * i + (m.well ? 1 : 0); if (wide > 0) far[at] = Math.max(far[at], (by + each * Math.max(wide, least)) / span); }
    });
    const it = { asked, far, more }; known.set(t, it); return it;
  }

  /** A table of w by h times four numbers, written whole: into the one there is, where it has that size. */
  function put(name, w, h, numbers) {
    const was = sheets.get(name), sheet = was || { tex: gl.createTexture() };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, sheet.tex);
    if (was && was.w === w && was.h === h) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA, gl.FLOAT, numbers); return; }
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, numbers);
    sheets.set(name, Object.assign(sheet, { w, h }));
  }
  /**
   * The table of the places, of as many rows as it needs, five lists as long, one under the other: for each of the two films that a frame may ask, those of the full size, and by what the mouths of the two films are longer than wide (placeOf, fluid-walk-shaders.js). For the list of
   * those that are near a place: where they blow, and how far their ink goes from there.
   */
  function writePlaces(...lists) {
    const rows = Math.max(1, Math.ceil(lists[0].length / PLACES_WIDE)), numbers = new Float32Array(4 * PLACES_WIDE * rows * LISTS);
    lists.forEach((list, k) => list.forEach((p, i) => numbers.set(p, 4 * (PLACES_WIDE * rows * k + i))));
    put('places', PLACES_WIDE, rows * LISTS, numbers);
  }
  const onUnit = (name, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, sheets.get(name).tex); return unit; }, bind = (loc, name, unit) => { if (loc != null) say.uniform1i(loc, onUnit(name, unit)); };
  function letGo() {
    freeTargets(gl, [nearFbo, awayFbo, homeFbo, partnerFbo, ...sheets.values()]);
    forget();
  }
  function forget() { sheets.clear(); nearFbo = awayFbo = homeFbo = partnerFbo = of = places = null; key = ''; homes = 0; }

  /**
   * The ball, by the program `home`: which symmetry of the piece brings each place of the page home (none is asked for where the page is the whole ball), and which motion takes it to where the ring has the ink that is blown there. The ring's place d
   * is that of G B d on the ball (tc-turn.js), so for the page's place d it is the one of Bᵀ g Gᵀ B d that lies in the piece, g any of the symmetries.
   */
  function bakeWays(ctx, { prog, u }, { group, B, G, p0 }, res, setPiece) {
    const Bi = transpose3(B), n = group.length, turns = new Float32Array(24 * n);
    // (the one that moves nothing first, for its number says that a place is at home)
    const all = [...group].sort((a, b) => b[0] + b[4] + b[8] - a[0] - a[4] - a[8]);
    [B, mul3(transpose3(G), B)].forEach((from, half) => all.forEach((g, k) => { const m = mul3(Bi, mul3(g, from)); for (let r = 0; r < 3; r++) turns.set([m[3 * r], m[3 * r + 1], m[3 * r + 2], 0], 4 * (3 * (half * n + k) + r)); }));
    put('turns', 3, 2 * n, turns);
    const { internal, format, type } = ctx.dyeFmt, table = () => createFbo(res, res, internal, format, type, gl.NEAREST);
    if (n > 1) { homeFbo = table(); homes = 1; }
    partnerFbo = table();
    gl.useProgram(prog); setPiece(u); say.uniform1i(u.uRes, res); say.uniform1i(u.uCount, n); say.uniform3f(u.uP0, ...apply3(Bi, p0)); bind(u.uTurns, 'turns', 1);
    [homeFbo, partnerFbo].forEach((f, half) => { if (f) { say.uniform1i(u.uFrom, half * n); ctx.blit(f.fbo, res, res); } });
  }

  return {
    /** Whether the jets are others than those that the tables are of. */
    isOf: (jets, piece) => of && jets === set && piece === key,
    /**
     * The tables are made for the jets `jets` on the piece `piece` (its key). `res`: cells a side of the list of the mouths near a place; `setPiece(u)`: how the piece is told to a program;
     * `page`: the ball's; `near`, `home`: the programs; `least`: how wide a spot is at the least on the coarsest film. Throws where the card has no room. Gives `moved(table)`: what a table of the mouths before says by the numbers of these, where the piece is
     * the same and its film goes on; null: there were none. (Another number of wells: those that are no more keep a row, for in the film they still lay; and so do those that were no more before.)
     */
    fit(ctx, { jets, piece, domain, page, res, near, home, least, setPiece }) {
      const was = of && piece === key ? of.mouths : null, now = inkMouths(jets), gone = was ? was.filter((m) => !now.some((k) => isSame(k, m))).slice(0, GONE) : [];
      letGo();
      of = mouthPlaces(jets, domain, page, gone); set = jets; key = piece; live = now.length; known = new WeakMap();
      // (which are near a place is made by where they blow, once: at the full size their ink goes as far as it ever does)
      const n = of.list.length;
      writePlaces(of.list, of.fars); placedFor = '';
      const { reach } = of;
      places = (size) => mouthPlaces(jets, domain, page, gone, size, reach);
      const { internal, format, type } = ctx.dyeFmt, { prog, u } = near;
      // (how far a place is from the mouths is asked for between the cells, and past the sides, where a flat piece begins again)
      nearFbo = createFbo(res, res, internal, format, type, gl.NEAREST); awayFbo = createFbo(res, res, internal, format, type, gl.LINEAR, wrapOf(gl, domain));
      gl.useProgram(prog); setPiece(u); say.uniform1i(u.uRes, res); say.uniform1i(u.uCount, n); say.uniform1f(u.uLeast, least); say.uniform1f(u.uRoom, roomOf(of)); bind(u.uPlaces, 'places', 1);
      [nearFbo, awayFbo].forEach((f, k) => { say.uniform1i(u.uIsAway, k); ctx.blit(f.fbo, res, res); });
      [false, true].forEach((isWell, k) => { reachBy[k] = Math.max(0, ...of.spans.filter((_, j) => of.mouths[j].well === isWell).map((x) => 1 / x)); });
      if (page) bakeWays(ctx, home, page, res, setPiece);
      const rowOf = of.mouths.map((m) => (was ? was.findIndex((w) => isSame(w, m)) : -1)), wide = 4 * STRETCHES;
      return { moved: was && ((table) => { const out = new Float32Array(wide * Math.max(1, rowOf.length)); rowOf.forEach((j, k) => { if (j >= 0) out.set(table.subarray(wide * j, wide * (j + 1)), wide * k); }); return out; }) };
    },
    /** What each source lays in the stretches that come after the time t (seconds), `every` as long as STRETCH of them: a table for lay(), into `out` where that is as large. */
    laidAfter(t, every, out = null) {
      const wide = 4 * STRETCHES, size = wide * Math.max(1, of.mouths.length), table = out && out.length === size ? out : new Float32Array(size), lay = of.mouths.slice(0, live);
      known.delete(table);
      for (let i = 0; i < STRETCHES; i++) inkAt(set, lay, t + ((i + 0.5) * every) / STRETCH + HALF_STEP, table, 4 * i, wide);
      return table.fill(0, wide * live);
    },
    /** The tables written for a walk: what is laid by one or two pictures of the film; `rates`: how many times as fast the mouths laid it after each of the two, which tells the size that they had then. (By the size of now alone every plume beside a mirror broke in two and came back four
     * times a second, from any move of the slider until the film had come round.) `least`: no spot is narrower; null: that goes by the place. Gives how many rows the first of the films has. */
    write(tables, rates = [0, 0], least = null) {
      const n = Math.max(1, of.mouths.length);
      // (room for two, always: a frame that asks for a film a period before has a second one, and the table keeps its size)
      if (both.length !== 8 * STRETCHES * n) both = new Float32Array(8 * STRETCHES * n);
      tables.forEach((t, k) => both.set(t, 4 * STRETCHES * n * k));
      put('laid', STRETCHES, 2 * n, both);
      const sizes = rates.map((r) => (r > 0 ? 1 / r : TUNE.ink)), what = sizes.join();
      if (placedFor !== what) { const [a, b] = sizes.map(places); writePlaces(a.inked, b.inked, of.list, a.longs, b.longs); placedFor = what; }
      const told = tables.map((t, k) => reachesOf(t, sizes[k], least || 0));
      reaches.fill(-1e4); told.forEach(({ far }, k) => reaches.set(far, 2 * STRETCHES * k)); reachLeast = least === null ? Math.max(0, ...told.map(({ more }) => more)) : 0;
      return n;
    },
    /** And told to a program of the walk, on the units from `unit` on (six of them); `home`: the hyperbolic plane's own table, else the ball's. */
    tell(u, unit, home = null) {
      bind(u.uPlaces, 'places', unit); bind(u.uLaid, 'laid', unit + 1);
      if (u.uNear != null) say.uniform1i(u.uNear, nearFbo.attach(unit + 2));
      if (u.uAway != null) say.uniform1i(u.uAway, awayFbo.attach(unit + 5));
      if (u.uSpan != null) { gl.uniform2fv(u.uSpan, reaches); say.uniform2f(u.uSpanBy, ...reachBy); say.uniform1f(u.uSpanLeast, reachLeast); }
      const table = home || (homes ? homeFbo : null);
      if (u.uHomes != null) say.uniform1i(u.uHomes, table ? 1 : 0);
      // (a sampler that is not asked still needs a picture of its kind)
      if (u.uHome != null) say.uniform1i(u.uHome, (table || nearFbo).attach(unit + 3));
      if (u.uTurns != null) bind(u.uTurns, homes ? 'turns' : 'places', unit + 4);
    },
    /** The ball's: by which motion a place of the page comes to the ring's place that has the ink blown there, for a program that shows it (fluid-turn-shaders.js, TURN_BLOWN_S_GLSL). On two units. */
    tellPartner(u, unit) { gl.uniform1i(u.uPartner, partnerFbo.attach(unit)); if (u.uTurns != null) gl.uniform1i(u.uTurns, onUnit('turns', unit + 1)); },
    drop: letGo,
    lost: forget,
    bytes: () => [nearFbo, awayFbo, homeFbo, partnerFbo].reduce((sum, f) => sum + (f ? 8 * f.w * f.h : 0), 0) + [...sheets.values()].reduce((sum, { w, h }) => sum + 16 * w * h, 0),
  };
}
