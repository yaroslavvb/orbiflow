// _figure-scrolls.js — a closed figure in the Clocks or the Scrolls, which works them out for itself (src/skin-scrolls.js), in plain Node: what the stage is told of it, and what its program shows at a place of it, by the
// program's own lines (_glsl-card.js), beside the law of the Clocks (src/clocks.js, clockAt).
//
//   figureOf(name, { tc, t, still, cut })   the surface as it opens, closed: { model, shape, set, worn, told }. tc: an assignment, as an address has it; t: the Clocks' time; cut: with the scissors on
//   beside(figure, n, seed)                 so many of its places by lot -> { tried, inside, full: how many lie on a scroll, and where that is full, kinds: of which copies, far: how many walls lie between a place and the middle of its part at
//                                           the most, off: the first that shows something else than the law has there, in words, or null }
import assert from 'node:assert/strict';
import { makeModel, parseSignature } from '../src/model.js';
import { baseFluidDomain, picToPieceRaw, scrollLayoutDomain, tcPlanOn, tcSetRetryMs, tcSigOf } from '../src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';
import { tcGroup, tcLocate } from '../src/tc-kernel.js';
import { scrollToPiece } from '../src/scroll-frame.js';
import { pieceFrames } from '../src/print-canvas.js';
import { kindsAt } from '../src/clocks-paint.js';
import { CLOCK_FAINT, SCROLL, alongScroll, clockAt, clocksOn, fillSpan, frameAt } from '../src/clocks.js';
import { KIND_WIDE, bakeScroll, edgeAt, frontAt, packKinds } from '../src/clocks-ball-gl.js';
import { createBodyFigure, printedNow } from '../src/body-figure.js';
import { giveFigure } from '../src/printed-shapes.js';
import { liftOf, onSheet, skinPrint } from '../src/skin-print.js';
import { apply, mul } from '../src/hyp.js';
import { GLSL_HEAD } from '../src/gl-utils.js';
import { SCROLL_SKIN_GLSL, createScrollWear, pieceOf, scrollsOn } from '../src/skin-scrolls.js';
import { listener } from './_glsl-lines.js';
import { shader } from './_glsl-card.js';

tcSetRetryMs(0);
const CELL = { inverse: [1, 0, 0, 1] }, NO_EXPO = { open: 0, dPhi: 0, soft: 0, nSlices: 0 }, GROUND = [20, 20, 24];
const tosses = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

/** A closed figure, and what the view of the Clocks says of it at the time t (src/clocks-view.js, worn). cut: with the scissors on. */
export function figureOf(name, { tc = '', t = 1.3, still = false, cut = false } = {}) {
  const model = makeModel(parseSignature(name));
  if (cut) { const figure = createBodyFigure(model); giveFigure(model, figure); figure.cutAs(model); }
  tcClear();
  if (tc) tcSet({ ...tcParse(tc), sig: tcSigOf(model) });
  const base = baseFluidDomain(model) ?? scrollLayoutDomain(model), plan = tc ? tcPlanOn(model, base) : null, on = plan?.tc ?? null;
  const set = clocksOn(base, tcGroup(base), on), F = pieceFrames({ rawToPiece: picToPieceRaw, foldedToPiece: scrollToPiece }, model, base, on), shape = printedNow(model, CELL);
  tcClear();
  if (tc) assert.ok(on, `${name}: ${tc} is on`);
  const worn = { set, t, still, runs: !still, dark: true, ground: GROUND, expo: NO_EXPO, kinds: kindsAt(set, still, t, false, NO_EXPO), toPiece: mul(F.toPieceM, model.st.view) };
  return { name, model, shape, worn, set, told: shape && scrollsOn(worn, shape, skinPrint(model, 'quotient', { dark: true })) };
}

/** The numbers `px`, w by h texels of so many each, as a card reads a texture: between the four places about one, or (texelFetch) at one. */
function texture(px, w, h, each = 4, by = 1) {
  const texel = (i, j) => { const o = each * (Math.max(0, Math.min(h - 1, j)) * w + Math.max(0, Math.min(w - 1, i))); return Array.from({ length: 4 }, (_, k) => (k < each ? px[o + k] / by : 0)); };
  return ([x, y], _lod, isPlace) => {
    if (isPlace) return texel(x, y);
    const u = x * w - 0.5, v = y * h - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, [a, b, c, d] = [texel(i, j), texel(i + 1, j), texel(i, j + 1), texel(i + 1, j + 1)];
    return a.map((_, k) => (1 - t) * ((1 - s) * a[k] + s * b[k]) + t * ((1 - s) * c[k] + s * d[k]));
  };
}
const SOURCE = `${GLSL_HEAD}${SCROLL_SKIN_GLSL}\nout vec4 o;\nvoid main() { o = vec4(0.); }`, B = bakeScroll(), SPINE = Float32Array.from({ length: 1024 }, (_, i) => frontAt(Math.floor(i / 4) / 255)[i % 4]);
/** The program as the stage tells it of a figure: (part, place, dx, dy) -> the colour there. */
export function cardOf(told) {
  const { gl, told: now } = listener(SOURCE), wear = createScrollWear(gl), u = new Proxy({}, { get: (_, name) => (name in now ? name : null) }), { set, kinds, still } = told, piece = pieceOf(told), sh = shader(SOURCE);
  wear.look(u, told, 1);
  const uniforms = { ...now };
  return (k, q, dx, dy) => {
    wear.from(u, told.starts[k]);
    const M = now.uScFrom;
    sh.set({
      ...uniforms, uScFrom: [0, 3, 6].map((i) => Array.from(M).slice(i, i + 3)), uScOn: now.uScOn,
      uScPiece: texture(piece.table, 4, piece.rows), uScTimes: texture(piece.times, set.N, set.N, 1, 255), uKind: texture(packKinds(kinds, still), KIND_WIDE, set.N), uScroll: texture(B.px, B.n, B.n), uSpine: texture(SPINE, 256, 1),
    });
    return sh.call('scrollInk', sh.call('scrollSheet', q), dx, dy);
  };
}

/** Places of the closed figure by lot: how many show what the law has there, and the first that does not, in words. far: the most walls that any of them lies beyond from its part's middle. */
export function beside(f, n = 120, seed = 5) {
  const { model, shape, worn, set, told } = f, { made, starts } = told, card = cardOf(told), toss = tosses(seed), K = shape.kappa, mesh = shape.mesh.at(1), home = shape.home, got = { tried: 0, inside: 0, full: 0, kinds: new Set(), off: null, far: 0 };
  const place = (i) => (mesh.places ? [mesh.places[3 * i], mesh.places[3 * i + 1], mesh.places[3 * i + 2]] : liftOf(K, mesh.uv[2 * i], mesh.uv[2 * i + 1])), mix = (w, v) => [0, 1, 2].map((c) => w[0] * v[0][c] + w[1] * v[1][c] + w[2] * v[2][c]);
  const all = made.parts.reduce((s, p) => s + p.count, 0) / 3;
  made.parts.forEach((part, k) => {
    const many = Math.max(2, Math.round((n * part.count) / 3 / all));
    for (let j = 0; j < many; j++) {
      const at = part.first + 3 * Math.floor((toss() * part.count) / 3), v = [0, 1, 2].map((c) => made.tri[at + c]), a = toss(), b = toss() * (1 - a), w = [a, b, 1 - a - b];
      const own = mix(w, v.map((i) => [0, 1, 2].map((c) => made.places[3 * (part.from + i) + c]))), x = onSheet(K, apply(worn.toPiece, apply(home, mix(w, v.map(place)))));
      const law = clockAt(set, tcLocate, x, worn.t), [cx, cy] = law.at, r = Math.hypot(cx, cy), d = r < 1.1 ? edgeAt(cx, cy) : 1, [f0, f1] = worn.still ? [0, 1] : fillSpan(law.phase), s = d < 0 ? alongScroll(cx, cy) : 0;
      got.far = Math.max(got.far, stepsHome(set, apply(starts[k].M, own)));
      // (not where the outline is, nor by a front)
      if (Math.abs(d) < 0.03 || (d < 0 && !worn.still && Math.min(Math.abs(s - f0), Math.abs(s - f1)) * SCROLL.total < 0.05)) continue;
      const full = d < 0 && (worn.still || (f1 - f0 > 1e-6 && s >= f0 && s <= f1)), ink = worn.kinds[law.vi].ink, base = GROUND.map((c) => c / 255), wanted = base.map((c, i) => (d > 0 ? c : full ? ink[i] : c + (ink[i] - c) * CLOCK_FAINT));
      const [ex, ey] = frameAt(set.kind, onSheet(K, own)).map((e) => e.map((c) => 1e-4 * c)), shows = card(k, own, ex, ey);
      got.tried++; got.inside += d < 0; got.full += full; got.kinds.add(law.vi);
      if (wanted.some((c, i) => Math.abs(c - shows[i]) > 0.012)) got.off ??= `part ${k}, the place ${own.map((c) => c.toFixed(4))}, ${d.toFixed(2)} from the scroll's edge, kind ${law.vi}, ${full ? 'full' : 'empty'}: ${wanted.map((c) => c.toFixed(2))} and not ${shows.slice(0, 3).map((c) => c.toFixed(2))}`;
    }
  });
  return got;
}
/** How many walls lie between a place, told in the piece's frame, and the piece. */
function stepsHome(set, p) {
  const table = pieceOf({ set, dark: true, ground: GROUND }).table.subarray(32), n = set.walls.length;
  let q = p;
  for (let i = 0; i < 60; i++) {
    let far = 1e-6, over = -1;
    for (let j = 0; j < n; j++) { const s = table[16 * j] * q[0] + table[16 * j + 1] * q[1] + table[16 * j + 2] * q[2]; if (s > far) { far = s; over = j; } }
    if (over < 0) return i;
    q = apply(set.walls[over].gInv, q);
  }
  return 60;
}
