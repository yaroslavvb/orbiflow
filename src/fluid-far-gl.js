// fluid-far-gl.js — the far part of the pressure, on a flat or a hyperbolic piece (on the ball: fluid-sphere-far.js; who asks for it: fluid-gl-far.js).
//
// A fluid cannot be squeezed: what a jet pushes ahead of it has to go somewhere at once, and what it leaves behind is made up from all round. The
// pressure sees to that, but its rounds reach a few texels each. What is left is of long waves, and a plume then parts and gathers as if the fluid had room
// to spare. Worst it was in a view where some jets blow and others catch (fluid-turn-gl.js): the wind blew from all cells of the one kind into all of the
// other, and their inks never met. So a coarse sheet has how much the flow still parts after the rounds, and the pressure of that is a sum over the places
// round about (fluid-far-shaders.js). Its slope is taken off the flow with the other's (fluid-shaders-sim.js, GRAD_SUB_FS), over texels of the flow's own:
// slopes over the sheet's would stir it.
//
// It is a push of each step, and never a part of the pressure that the next step begins from: there it would grow, in corners where many cells
// of the two kinds meet.
//
// And it is no more than a flow can lose only where the sheet tells a wave from another: what is taken for a wave that is not there feeds the flow. (Both on Sat 26
// Dec 2026, a fluid that was left alone.)
// - Its texels are as long as they are high, whatever the piece is. The piece is twelve times as long as it is high where a slider or an offset makes it so,
//   or slanted; the circle was then larger than the piece is high, and the picture broke into blocks. So the sheet goes by the two shortest steps of the lattice.
// - It ends far out in the disc, where a texel of it is too long, and sooner in a cusp or a funnel, for the arm is soon no wider than one. On `ooo`, whose sheet had twelve
//   texels a side, the flow went twice as fast after a second.

import { freeTargets, wrapOf } from './fluid-kept-gl.js';
import { FAR_PLACES, FAR_REACH } from './fluid-far-shaders.js';
import { copiesOnGrid } from './tc-inks.js';
import { bindInks } from './fluid-display-uniforms.js';

/** A texel of the sheet is so much of the side of a square as large as the surface's own piece, and so many of the flow's at least. `long`: how much longer than high it may be, where a long piece has too few of the flow's. */
export const FAR_GRID = Object.freeze({ across: 16, texels: 4, least: 12, long: 1.5 });
/** Where it ends on a hyperbolic piece, by how long a texel of the sheet is there: whole up to the first, and none from the second on. And in a cusp or a funnel, by the square of the way from the disc's middle. */
const FAR_TEXEL = [0.6, 1.1], FAR_ARMS = [0.4, 0.62];

/** How many texels a side the sheet has, where `cells` squares as large as the surface's own piece stand side by side across a grid of `res`. */
export const farSide = (cells, res) => Math.max(FAR_GRID.least, Math.min(Math.round(res / FAR_GRID.texels), Math.round(FAR_GRID.across * cells)));

/**
 * The two steps of the sheet of a flat piece, each as so many of the piece's own two (whole numbers, or the sheet would not go round as it does): the shortest of its
 * lattice, which are at 60 to 90 degrees to each other. What does not go round in both ways, a strip or a rosette, keeps its own. `sides`: how long they are.
 */
export function sheetSteps({ e1, e2, frieze, rosette }) {
  const at = ([i, j]) => [i * e1[0] + j * e2[0], i * e1[1] + j * e2[1]], dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  let p = [1, 0], q = [0, 1];
  for (;;) {
    const P = at(p), Q = at(q), pp = dot(P, P), qq = dot(Q, Q);
    // (two at 60 degrees are as short as those at 120)
    const k = frieze || rosette ? 0 : Math.round(0.999999 * dot(P, Q) / Math.min(pp, qq));
    if (!k) return { p, q, sides: [Math.sqrt(pp), Math.sqrt(qq)] };
    if (pp <= qq) q = [q[0] - k * p[0], q[1] - k * p[1]]; else p = [p[0] - k * q[0], p[1] - k * q[1]];
  }
}
/** How many texels it has along each of its sides, `n` along those of a square as large, on a grid of `res`; on a flat piece no fewer than `across` along the shorter. */
export function sheetSize([a, b], n, res, flat) {
  const mean = flat ? Math.sqrt(a * b) : 0.5 * (a + b), texel = Math.max(Math.min(mean / n, flat ? Math.min(a, b) / FAR_GRID.across : Infinity), 2 * Math.max(a, b) / res / FAR_GRID.long);
  return [a, b].map((side) => Math.min(res >> 1, Math.round(side / texel)));
}

/**
 * deps: { gl, createFbo(w, h, internal, format, type, filter, wrap) }.
 *   lay(ctx, domain, program)   in a step, after the rounds of the pressure, by program('surplus') and program('far'), and on a hyperbolic piece that
 *                       is new program('places'): gives { fbo, gain, steps }, the
 *                       pressure, what it counts beside the other's (the engine's own is in texels of the flow) and how the piece's coordinates go over into the sheet's,
 *                       or null where the card would not give a picture for it
 */
export function createFarGL({ gl, createFbo }) {
  let surplus = null, far = null, places = null, placesOf = null, dims = '', size = [0, 0];
  const out = { fbo: null, gain: 0, steps: null };

  function drop() { freeTargets(gl, [surplus, far, places]); surplus = far = places = placesOf = null; dims = ''; }
  function fit(ctx, domain, sides, half) {
    const flat = domain.kind === 'E', res = ctx.SIM_RES, N = copiesOnGrid(domain), { scalarFmt: f, across, down } = ctx;
    // (the side of the piece's grid, beside that of a square as large as one of the copies on it: on the disc by its measure where a round piece of that area ends,
    //  1 + area / 4π of the one at the middle, for there most of a large piece lies)
    const area = domain.area > 0 ? domain.area : 2.5;
    const cells = flat ? Math.sqrt(N * Math.max(1, domain.syms?.length || 1)) : 2 * half * Math.sqrt(N / area) * (1 + area / (4 * Math.PI));
    const [w, h] = sheetSize(sides, farSide(cells, res), res, flat), wrap = wrapOf(gl, domain), now = `${w}|${h}|${across}|${down}|${f.internal}|${f.type}|${wrap}`;
    if (far && now === dims) return true;
    drop();
    try {
      const t = ctx.displayUvFmt || ctx.lutFmt;
      if (!flat) places = createFbo(FAR_PLACES[0] * w * across, FAR_PLACES[1] * h * down, t.internal, t.format, t.type, gl.NEAREST);
      surplus = createFbo(w * across, h * across, f.internal, f.format, f.type, f.filter || gl.LINEAR, wrap);
      far = createFbo(w * across, h * across, f.internal, f.format, f.type, f.filter || gl.LINEAR, wrap);
    } catch { drop(); return false; }
    dims = now; size = [w, h];
    return !!(surplus && far && (flat || places));
  }

  return {
    lay(ctx, domain, program) {
      const flat = domain.kind === 'E', box = flat ? null : ctx.domainBox(domain), half = flat ? 0 : box.hx + box.hy, res = ctx.SIM_RES, { across, down } = ctx;
      const { p, q, sides } = flat ? sheetSteps(domain) : { p: [1, 0], q: [0, 1], sides: [2 * box.hx, 2 * box.hy] };
      if (!fit(ctx, domain, sides, half)) return null;
      // (a texel is so long: of the disc's unit at its middle, on a hyperbolic piece)
      const texel = Math.sqrt((flat ? Math.abs(domain.e1[0] * domain.e2[1] - domain.e1[1] * domain.e2[0]) : sides[0] * sides[1]) / (size[0] * size[1])), reach = FAR_REACH * texel;
      const arms = !flat && (domain.hasFunnel || !!(domain.allCusps?.length || domain.ends?.length)), ends = FAR_TEXEL.map((most, k) => Math.min(1 - 2 * texel / most, arms ? FAR_ARMS[k] : 1));
      const turn = p[0] * q[1] - p[1] * q[0], steps = [turn * q[1], -turn * q[0], -turn * p[1], turn * p[0]];
      const begin = ({ prog, u }, inv = domain.inv) => {
        gl.useProgram(prog);
        gl.uniform2f(u.uRes, across * size[0], across * size[1]);
        if (flat) gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]); else {
          gl.uniform2f(u.uDomCenter, box.cx, box.cy);
          gl.uniform2f(u.uDomHalf, across * box.hx, across * box.hy);
          gl.uniform2f(u.uEnds, ends[0], ends[1]);
          bindInks(gl, u, domain.colorSym || null, null);
        }
        gl.uniform1f(u.uReach, reach);
        return u;
      };
      let u;
      if (places && placesOf !== domain) {
        u = begin(program('places'));
        gl.uniform1i(u.uWallCount, domain.walls.length);
        ctx.blit(places.fbo, places.w, places.h);
        placesOf = domain;
      }
      u = begin(program('surplus'));
      gl.uniform1i(u.uVelocity, ctx.velFbo.read.attach(0));
      gl.uniform1i(u.uPressure, ctx.pressureFbo.read.attach(1));
      gl.uniform1f(u.uTexel, 1 / ctx.texSide(res));
      if (flat) gl.uniform4f(u.uSteps, p[0], p[1], q[0], q[1]);
      ctx.blit(surplus.fbo, across * size[0], down * size[1]);
      u = begin(program('far'), flat ? [0, 1, 2, 3].map((i) => steps[i & 2] * domain.inv[i & 1] + steps[(i & 2) + 1] * domain.inv[2 + (i & 1)]) : null);
      gl.uniform1i(u.uSurplus, surplus.attach(0));
      if (places) gl.uniform1i(u.uPlaces, places.attach(1));
      ctx.blit(far.fbo, across * size[0], down * size[1]);
      out.fbo = far; out.gain = flat ? res : res / half; out.steps = steps;
      return out;
    },
    side: () => Math.max(...size),
    /** The card's context is gone, and the pictures with it. */
    lost() { surplus = far = places = placesOf = null; dims = ''; },
  };
}
