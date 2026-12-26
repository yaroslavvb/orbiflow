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
// of the two kinds meet. And it ends far out in the disc, where a texel of the sheet is too long to tell a wave by, and sooner where a piece runs out to the
// rim, in a cusp or a funnel, for the arm is soon no wider than one. What it took for a wave there was none, and the push fed the flow: on `ooo`, whose sheet
// had twelve texels a side, a fluid that was left alone went twice as fast after a second (Sat 26 Dec 2026).

import { freeTargets, wrapOf } from './fluid-kept-gl.js';
import { FAR_PLACES, FAR_REACH } from './fluid-far-shaders.js';

/** A texel of the sheet is so much of the side of a square as large as the surface's own piece, and so many of the flow's at least. */
export const FAR_GRID = Object.freeze({ across: 16, texels: 4, least: 12 });
/** Where it ends on a hyperbolic piece, by how long a texel of the sheet is there: whole up to the first, and none from the second on. And in a cusp or a funnel, by the square of the way from the disc's middle. */
const FAR_TEXEL = [0.6, 1.1], FAR_ARMS = [0.4, 0.62];

/** How many texels a side the sheet has, where `cells` squares as large as the surface's own piece stand side by side across a grid of `res`. */
export const farSide = (cells, res) => Math.max(FAR_GRID.least, Math.min(Math.round(res / FAR_GRID.texels), Math.round(FAR_GRID.across * cells)));

/**
 * deps: { gl, createFbo(w, h, internal, format, type, filter, wrap) }.
 *   lay(ctx, domain, program)   in a step, after the rounds of the pressure, by program('surplus') and program('far'), and on a hyperbolic piece that
 *                       is new program('places'): gives { fbo, gain }, the
 *                       pressure and what it counts beside the other's (the engine's own is in texels of the flow), or null where the card would
 *                       not give a picture for it
 */
export function createFarGL({ gl, createFbo }) {
  let surplus = null, far = null, places = null, placesOf = null, dims = '', side = 0;
  const out = { fbo: null, gain: 0 };

  function drop() { freeTargets(gl, [surplus, far, places]); surplus = far = places = placesOf = null; dims = ''; }
  function fit(ctx, domain, half) {
    const flat = domain.kind === 'E', res = ctx.SIM_RES, N = domain.tc?.N || 1, { scalarFmt: f } = ctx;
    // (the side of the piece's grid, beside that of a square as large as one of the copies on it: on the disc by its measure where a round piece of that area ends,
    //  1 + area / 4π of the one at the middle, for there most of a large piece lies)
    const area = domain.area > 0 ? domain.area : 2.5;
    const cells = flat ? Math.sqrt(N * Math.max(1, domain.syms?.length || 1)) : 2 * half * Math.sqrt(N / area) * (1 + area / (4 * Math.PI));
    const n = farSide(cells, res), wrap = wrapOf(gl, domain), now = `${n}|${f.internal}|${f.type}|${wrap}`;
    if (far && now === dims) return true;
    drop();
    try {
      const t = ctx.displayUvFmt || ctx.lutFmt;
      if (!flat) places = createFbo(FAR_PLACES[0] * n, FAR_PLACES[1] * n, t.internal, t.format, t.type, gl.NEAREST);
      surplus = createFbo(n, n, f.internal, f.format, f.type, f.filter || gl.LINEAR, wrap);
      far = createFbo(n, n, f.internal, f.format, f.type, f.filter || gl.LINEAR, wrap);
    } catch { drop(); return false; }
    dims = now; side = n;
    return !!(surplus && far && (flat || places));
  }

  return {
    lay(ctx, domain, program) {
      const flat = domain.kind === 'E', box = flat ? null : ctx.domainBox(domain), half = flat ? 0 : box.hx + box.hy, res = ctx.SIM_RES;
      if (!fit(ctx, domain, half)) return null;
      const arms = !flat && (domain.hasIdeal || domain.hasFunnel), ends = FAR_TEXEL.map((most, k) => Math.min(1 - 2 * half / side / most, arms ? FAR_ARMS[k] : 1));
      const begin = ({ prog, u }) => {
        gl.useProgram(prog);
        gl.uniform1i(u.uRes, side);
        if (flat) { const { inv } = domain; gl.uniform4f(u.uInv, inv[0], inv[1], inv[2], inv[3]); } else {
          gl.uniform2f(u.uDomCenter, box.cx, box.cy);
          gl.uniform2f(u.uDomHalf, box.hx, box.hy);
          gl.uniform2f(u.uEnds, ends[0], ends[1]);
        }
        gl.uniform1f(u.uReach, reach);
        return u;
      };
      const reach = FAR_REACH * (flat ? Math.sqrt(Math.abs(domain.e1[0] * domain.e2[1] - domain.e1[1] * domain.e2[0])) : half) / side;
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
      gl.uniform1f(u.uTexel, 1 / res);
      ctx.blit(surplus.fbo, side, side);
      u = begin(program('far'));
      gl.uniform1i(u.uSurplus, surplus.attach(0));
      if (places) gl.uniform1i(u.uPlaces, places.attach(1));
      ctx.blit(far.fbo, side, side);
      out.fbo = far; out.gain = flat ? res : res / half;
      return out;
    },
    side: () => side,
    /** The card's context is gone, and the pictures with it. */
    lost() { surplus = far = places = placesOf = null; dims = ''; },
  };
}
