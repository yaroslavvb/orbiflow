// open-upright.js — what stands upright where a turn of what Unfold has laid open comes to rest (turn-hand.js, turn-stops.js), lit in the stage's own picture for as long as the hand is down: a ring round the point, or one round each of the
// two that stand level, and a mirror or another line from end to end. It looks as it does on the Pattern (turn-sign.js), and goes through the stage's shutter as a part of the picture (gl3.js).
//
// His note of Sat 19 Dec 2026, 12:59: "If I do shift-drag, it should rotate the circle, and it should snap to points of interest." The Pattern's sign is drawn on the Pattern's own pane, which stands aside while the Surface is in front. So
// until Mon 28 Dec 2026 the open tile came to rest, and nothing said by what.
//
//   layOn({ rings, rows, glow }, f, w, h)   that sign, told in px of a pane of w x h as the picture lies there in the frame f (printed-unfold.js, printFrame), as places of the plane that this shows: so it goes with the picture, and through
//                                            every moment of an exposure
//   seenIn(f, w, h)                          p → [x, y], the px of the pane at which a place of that plane is seen; null: behind the globe
//   stripsOf(laid, f, w, h)                  what is drawn of it where the picture lies as f has it: a strip for each line and each ring, [x, y, aside, …]: two corners for each place, -1 to 1 over the pane, and how far aside of the line, CSS px
//   createUprightPass(gl, { p, u })          -> { draw(laid, f, w, h, px), first() }: the strips over what stands there; px: so many of its pixels are one of CSS.  first: a first draw, with nothing to see

import { PLANES, apply } from './three-planes.js';
import { seenAt } from './disc-pole.js';

/** How large a ring is, half of how wide a lit line is and of that with the dark round it, px; how strong the two are at the most; and by how many places a ring goes round. (On the Pattern both go by the size of its marks, turn-sign.js. The signs that stand here are as large on every screen) */
const RING_R = 13, CORE = 0.9, EDGE = 1.9, STRENGTH = 0.85, SHADE = 0.6, ROUND = 48;
/** By the rim of a disc or a globe a place is told no nearer to it than that, of its radius: a cusp is at infinity. */
const RIM = 1 - 1e-7;

export function layOn({ rings = [], rows = [], glow }, { kappa, pole, x, y, shift, camera }, w, h) {
  const plane = PLANES[kappa], back = plane.inv(camera);
  const placeOf = ([a, b]) => {
    let u = ((2 * a) / w - 1 - shift[0]) / x, v = (1 - (2 * b) / h - shift[1]) / y; const r = Math.hypot(u, v);
    if (kappa && r > RIM) { u *= RIM / r; v *= RIM / r; }
    return apply(back, kappa < 0 ? [u, v, Math.sqrt(1 - u * u - v * v)] : pole || !kappa ? plane.lift(u, v) : plane.unit([u, v, 1]));
  };
  return { glow, rings: rings.map(placeOf), rows: rows.map((row) => row.map(placeOf)) };
}

export const seenIn = ({ kappa, pole, x, y, shift, camera }, w, h, behind = false) => (p) => {
  const q = apply(camera, p), [u, v] = kappa > 0 ? seenAt(q, pole) : q;
  return kappa < 0 && q[2] < 0 && !behind ? null : [((1 + shift[0] + u * x) * w) / 2, ((1 - shift[1] - v * y) * h) / 2];
};

export function stripsOf({ rings, rows }, f, w, h) {
  // (what was in front as the hand was asked may go by the rim within an exposure)
  const seen = seenIn(f, w, h, true), wide = EDGE + 1;
  const strip = (row, isRound = false) => Float32Array.from(row.flatMap(([a, b], i) => {
    // (square to the way between the places before and after it)
    const n = row.length - 1, [p, q] = [row[i ? i - 1 : isRound ? n - 1 : 0], row[i < n ? i + 1 : isRound ? 1 : n]], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
    return [wide, -wide].flatMap((s) => [(2 * (a - (s * dy) / l)) / w - 1, 1 - (2 * (b + (s * dx) / l)) / h, s]);
  }));
  return [...rows.map((row) => strip(row.map(seen))), ...rings.map((p) => { const [a, b] = seen(p); return strip(Array.from({ length: ROUND + 1 }, (_, i) => { const t = (2 * Math.PI * i) / ROUND; return [a + RING_R * Math.cos(t), b + RING_R * Math.sin(t)]; }), true); })];
}

export const UPRIGHT_VERTEX = `layout(location=0) in vec3 aAt; out float vAside;
void main() { vAside = aAt.z; gl_Position = vec4(aAt.xy, 0., 1.); }`;
export const UPRIGHT_FRAGMENT = `in float vAside; uniform vec2 uPen; out vec4 oInk;   // uPen: the pixels to one of CSS; how strong it is
void main() {
  float d = abs(vAside), core = uPen.y*clamp((${CORE} - d)*uPen.x + .5, 0., 1.), edge = ${SHADE}*uPen.y*clamp((${EDGE} - d)*uPen.x + .5, 0., 1.);
  oInk = vec4(core*vec3(1., .839, .251), core + edge*(1. - core));
}`;

export function createUprightPass(gl, { p, u }) {
  const vao = gl.createVertexArray(), at = gl.createBuffer();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, at); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  function lay(strips) {
    gl.useProgram(p); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, at);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const strip of strips) { gl.bufferData(gl.ARRAY_BUFFER, strip, gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLE_STRIP, 0, strip.length / 3); }
    gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
  return {
    draw(laid, f, w, h, px) {
      gl.useProgram(p); gl.uniform2f(u.uPen, px, STRENGTH * laid.glow);
      // (over all that is there: the near half of a globe has it, and nothing is before that)
      gl.disable(gl.DEPTH_TEST); lay(stripsOf(laid, f, w, h)); gl.enable(gl.DEPTH_TEST);
    },
    first: () => lay([new Float32Array(12)]),
  };
}
