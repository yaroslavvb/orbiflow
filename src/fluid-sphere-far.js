// fluid-sphere-far.js — the far part of the pressure on the ball (fluid-far-gl.js has what it is and why): on a coarse cube how much the flow still parts
// after the rounds, and on another the pressure of that.

import { farOnBall } from './fluid-far-shaders.js';
import { farSide } from './fluid-far-gl.js';

/** `ball`: what the engine's parts share (fluid-sphere-gl.js). */
export function createSphereFar(gl, ball, { formats, targets, setPassState }) {
  const width = () => formats.mrtWidth(), out = { cube: null, gain: 1 };
  let surplus = null, far = null;
  /** The cube `was` where it has that side, or another in its place. */
  function cubeOf(was, res) {
    if (was && was.res === res) return was;
    targets.deleteCube(was);
    return targets.createCubeFbo(res, formats.scalarFmt);
  }
  return {
    /** The names of its programs, by the faces that a pass takes on this card. */
    programs: () => farOnBall(width()),
    /** It is laid, by program('surplus') and program('far'): { cube, gain }, or null where the card would not give a cube. (A face is as wide as so many squares of the surface's own piece.) */
    lay(program) {
      const { domain, simRes } = ball, side = farSide(0.5 * Math.PI * Math.sqrt((domain.tc?.N || 1) * ball.groupSize / (4 * Math.PI)), simRes), w = width();
      try { surplus = cubeOf(surplus, side); far = cubeOf(far, side); } catch { return null; }
      setPassState();
      let { prog, u } = program('surplus');
      gl.useProgram(prog);
      gl.uniform1i(u.uVelocity, ball.velCube.read.attach(0));
      gl.uniform1i(u.uPressure, ball.pressureCube.read.attach(1));
      gl.uniform1i(u.uRes, side);
      gl.uniform1f(u.uSimRes, simRes);
      targets.blitCube(surplus, { prog, u }, w);
      ({ prog, u } = program('far'));
      gl.useProgram(prog);
      gl.uniform1i(u.uSurplus, surplus.attach(0));
      gl.uniform1i(u.uRes, side);
      targets.blitCube(far, { prog, u }, w);
      out.cube = far; out.gain = 1;
      return out;
    },
    side: () => (far ? far.res : 0),
    letGo() {
      for (const cube of [surplus, far]) targets.deleteCube(cube);
      surplus = far = null;
    },
  };
}
