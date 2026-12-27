// fluid-turn-mouths.js — the nozzles that run backwards, in the film's layer (fluid-turn-gl.js): where each of them stands in that picture, and what its
// ink is between one kept picture and the next.
//
// The film is kept six times a second, and between two of its pictures ink is carried along the wind. At a nozzle it comes out on the spot, and there the two
// are faded into one another as they stand. But a jet goes dark, and lights up, in a quarter of a second (jet-packets.js, shade), and mostly between two
// pictures: faded evenly, a nozzle that runs backwards went out too soon and lit up too late. On 442, whose jets go dark once a round, such a nozzle had for a tenth
// of a second half the light that its partner has at the mirrored moment, which is what it is to show (Sun 27 Dec 2026).
//
// When a jet changes its own clock says. So in the mouth of such a nozzle the layer is drawn once more, over some cells, with the fade as far on as the ink of
// that jet is at this moment, and with what it has beside the two (fluid-turn-shaders.js, film); and only while its ink changes. The nozzles are those of the
// copies that run backwards, at their own places and by their own clock: what the film has there is their partner's at the mirrored moment, and that clock says the same.

import { MOUTH } from './fluid-turn-shaders.js';
import { inkBetween } from './jet-packets.js';
import { clamp01 } from './gl-math.js';

const SAME = [{ M: [1, 0, 0, 1], t: [0, 0] }];
const wrap = (x) => x - Math.floor(x);

// A place: { at: [u, v] in the picture, 0 to 1; x, y: how far one goes on the surface for the whole width of the picture, and for its height, there, in the nozzle's radii,
// each as three numbers, so that the ball has its place among them }.

/** On a flat piece, by its symmetries; and once more past each end by which the piece comes round. */
function onPlane({ e1, e2, syms, frieze, rosette }, { uv }, r) {
  const x = [e1[0] / r, e1[1] / r, 0], y = [e2[0] / r, e2[1] / r, 0], ends = [-1, 0, 1], out = [];
  for (const { M, t } of syms?.length ? syms : SAME) {
    const u = wrap(M[0] * uv[0] + M[1] * uv[1] + t[0]), w = M[2] * uv[0] + M[3] * uv[1] + t[1], v = frieze ? w : wrap(w);
    for (const i of rosette ? [0] : ends) for (const k of rosette || frieze ? [0] : ends) out.push({ at: [u + i, v + k], x, y });
  }
  return out;
}

/** On a hyperbolic piece, in its box of the disc. */
const onDisc = ({ cx, cy, hx, hy }, { copies }, r) => copies.map(({ q }) => {
  const a = q[0] / (1 + q[2]), b = q[1] / (1 + q[2]), l = 2 / (1 - a * a - b * b) / r;
  return { at: [(a - cx) / (2 * hx) + 0.5, (b - cy) / (2 * hy) + 0.5], x: [2 * hx * l, 0, 0], y: [0, 2 * hy * l, 0] };
});

/** On the ball's page (fluid-turn-shaders.js, TURN_PAGE_GLSL: pagePlace, pageDir). */
function onPage({ cols, half }, { copies }, r) {
  const dir = (u, v) => { const a = (2 * u - 1) * half[0], b = (2 * v - 1) * half[1], n = Math.min(1.9999, a * a + b * b), s = Math.sqrt(2 - n); return [a * s, b * s, 1 - n]; };
  const slope = (p, q) => p.map((v, i) => (v - q[i]) / 2e-4 / r);
  return copies.map(({ p }) => {
    const [a, b, z] = [0, 3, 6].map((i) => cols[i] * p[0] + cols[i + 1] * p[1] + cols[i + 2] * p[2]), n = Math.sqrt(Math.max(1e-12, z < 0 ? (a * a + b * b) / (1 - z) : 1 + z));
    const u = a / n / (2 * half[0]) + 0.5, v = b / n / (2 * half[1]) + 0.5;
    return { at: [u, v], x: slope(dir(u + 1e-4, v), dir(u - 1e-4, v)), y: slope(dir(u, v + 1e-4), dir(u, v - 1e-4)) };
  });
}

/** Round a corner two of them stand two and a half radii apart. No mouth reaches into another: there each is as wide as half the way to the nearest. */
function keepApart(places) {
  return places.map(({ at, x, y, jet }) => {
    let near = Infinity;
    for (const { at: [u, v] } of places) {
      const a = u - at[0], b = v - at[1], d = Math.hypot(a * x[0] + b * y[0], a * x[1] + b * y[1], a * x[2] + b * y[2]);
      if (d > 1e-6 && d < near) near = d;
    }
    const k = Math.max(1, 2 * MOUTH.end / near);
    return { at, jet, x: x.map((c) => c * k), y: y.map((c) => c * k) };
  });
}

/** The part of the picture that a place's mouth takes: [left, foot, width, height], 0 to 1; null where none of it lies in the picture. */
function squareOf({ at: [u, v], x, y }) {
  const xx = x[0] ** 2 + x[1] ** 2 + x[2] ** 2, yy = y[0] ** 2 + y[1] ** 2 + y[2] ** 2, xy = x[0] * y[0] + x[1] * y[1] + x[2] * y[2], det = xx * yy - xy * xy;
  if (!(det > 0)) return null;
  const a = MOUTH.end * Math.sqrt(yy / det), b = MOUTH.end * Math.sqrt(xx / det), l = Math.max(0, u - a), f = Math.max(0, v - b), w = Math.min(1, u + a) - l, h = Math.min(1, v + b) - f;
  return w > 0 && h > 0 ? [l, f, w, h] : null;
}

/**
 * The nozzles of `set` whose copies run backwards: [{ jet, places: [{ at, x, y, square }] }], x and y such that a mouth ends at MOUTH.end. `frame`: what the picture is
 * laid by, a flat piece itself, the box of a hyperbolic one (fluid-gl-domain.js, domainBox), or the ball's page (fluid-sphere-turn.js).
 */
export function mouthsOf(set, { kind }, frame) {
  const lay = { E: onPlane, H: onDisc, S: onPage }[kind], back = (set?.jets || []).filter((j) => j.tfwd === false);
  const places = back.flatMap((jet) => lay(frame, jet, jet.wide ?? jet.radius).map((p) => ({ ...p, jet }))).filter(squareOf);
  const apart = keepApart(places).map((p) => ({ ...p, square: squareOf(p) })).filter((p) => p.square);
  return back.map((jet) => ({ jet, places: apart.filter((p) => p.jet === jet) }));
}

/**
 * What such a jet's ink is at the film's moment, by the picture `b.da` seconds before that and the one `b.db` after it (tc-turn.js, turnBracket): as jet-packets.js, inkBetween, has it; null
 * where an even fade makes it of the two. `clock`: the jets' own. The film runs against it, so the earlier picture is of a later time.
 */
export const mouthInk = (set, jet, clock, b) => (b ? inkBetween(set, jet, clock, clock + b.da, clock - b.db, clamp01(b.mix)) : null);
