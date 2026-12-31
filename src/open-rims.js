// open-rims.js — the red lines of the page's own figure while it opens (open-unfold.js): the rail along every mirror, and the thin line where a cross-cap passes
// through itself. Pure: no DOM; `createRailPass` is handed the stage's context.
//
// The closed figure has them in its own mesh (gl3-figure.js, lay), which is gone when it opens. A mirror's rim is the open tile's border there: so its rail goes with
// the tile, and thins away as that comes to lie flat, where the print has the mirror as the pattern has it. The other line goes with the place where the sheet passes
// through itself (open-crossing.js); until that has been found it is the closed figure's, and is gone as soon as the sheets that crossed there have parted.
//
//   createRails(rims, seams)   rims: [{ points (of a mesh), closed }], seams: [{ points: [[x, y, z]], closed, much }] (where they are now; much: how thick, of 1, which it is without)
//        -> { lines, verts, tri, lay(mesh, rail, seam, color, over, whole, outs), pales }, or null where there is neither. lines: the rims, and then the seams; verts: laid out as the figure's own (gl3.js, STRIDE), for its own program;
//                                 pales: is less than all of it to be seen somewhere, as it was laid last?
//                                 over: how much of the bare figure, which has its own, is to stand over them (0: it has gone)
//                                 whole: they run on to their ends in one colour, as a flat surface's do under Plain, and do not fade there with the sheet
//                                 outs: how far off its edge each rail goes, for the strands of a weave that run along it (strand-rails.js, outOfOpen), or null
//   createRailPass(gl)         -> draw(rails, mesh, t, rail, seam, color, over, whole, beside): the buffers on the card; the program is the caller's. beside: for which strands they go off it (strandsOnRims), or null

import { outOfOpen } from './strand-rails.js';

/** Sides of a rail, and numbers to a point: its place, its normal, its colour with how much of it there is, and what the program is to make of it (a solid colour). */
const SIDES = 8, WIDE = 12, SOLID = 3;
const CS = Array.from({ length: SIDES }, (_, j) => Math.cos((2 * Math.PI * j) / SIDES)), SN = Array.from({ length: SIDES }, (_, j) => Math.sin((2 * Math.PI * j) / SIDES));

/** How many rings a line has. A closed one has its first a second time, laid as the frame has come round to it: that is turned by then, by up to half a turn, and joined to the first as it began the rail was wrung there, on ∗2225 to a hundredth of its thickness. (The closed figure's lines have it so: gl3-mesh.js, extrudeCurve) */
const ringsOf = ({ points: { length: n }, closed }) => (closed ? n + 1 : n);

export function createRails(rims, seams = []) {
  const lines = [...rims, ...seams].filter((r) => r.points.length > 1), rings = lines.reduce((s, r) => s + ringsOf(r), 0);
  if (!rings) return null;
  const verts = new Float32Array(WIDE * SIDES * rings), tri = [];
  let first = 0;
  for (const line of lines) {
    const n = ringsOf(line);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < SIDES; j++) {
      const a = SIDES * (first + i), b = a + SIDES, k = (j + 1) % SIDES;
      tri.push(a + j, b + j, a + k, a + k, b + j, b + k);
    }
    first += n;
  }
  for (let i = 0; i < verts.length; i += WIDE) { verts[i + 10] = 1; verts[i + 11] = SOLID; }

  /** Thickness and colour as they are now, in the units of the mesh. */
  function lay({ pos: P, norm: N }, rail, seam, color, over = 0, whole = false, outs = null) {
    const p = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
    let o = 0;
    rails.pales = false;
    for (const [at, line] of lines.entries()) {
      const { points, closed, much = 1 } = line, n = points.length, off = outs?.[at], held = typeof points[0] !== 'number', thick = held ? seam * much : rail;
      const take = (i, out) => { if (held) { out[0] = points[i][0]; out[1] = points[i][1]; out[2] = points[i][2]; } else { const k = 3 * points[i]; for (let d = 0; d < 3; d++) out[d] = P[k + d] + (off ? thick * off[i][d] : 0); } };
      let ux = 0, uy = 0, uz = 0, tx = 0, ty = 0, tz = 1;
      for (let ring = 0; ring < ringsOf(line); ring++) {
        const i = ring % n;
        take(i, p); take(closed ? (i + n - 1) % n : Math.max(0, i - 1), a); take(closed ? (i + 1) % n : Math.min(n - 1, i + 1), b);
        const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
        let l = Math.hypot(x, y, z);
        if (l > 1e-9) { tx = x / l; ty = y / l; tz = z / l; }
        // (across the line, from ring to ring the same way as near as its bends let it)
        const d = ux * tx + uy * ty + uz * tz;
        ux -= d * tx; uy -= d * ty; uz -= d * tz; l = Math.hypot(ux, uy, uz);
        if (l < 1e-6) { if (Math.abs(tx) < 0.8) { ux = 1 - tx * tx; uy = -tx * ty; uz = -tx * tz; } else { ux = -ty * tx; uy = 1 - ty * ty; uz = -ty * tz; } l = Math.hypot(ux, uy, uz); }
        ux /= l; uy /= l; uz /= l;
        const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
        // (a normal of the mesh is as long as there is left to see of its point: open-shape.js, openMesh)
        const k = held ? 0 : 3 * points[i], left = held || whole ? 1 : Math.min(1, Math.hypot(N[k], N[k + 1], N[k + 2])), there = left < 1 ? (left * (1 - over)) / Math.max(1e-4, 1 - over * left) : 1;
        if (there < 1) rails.pales = true;
        for (let j = 0; j < SIDES; j++, o += WIDE) {
          const nx = CS[j] * ux + SN[j] * vx, ny = CS[j] * uy + SN[j] * vy, nz = CS[j] * uz + SN[j] * vz;
          verts[o] = p[0] + thick * nx; verts[o + 1] = p[1] + thick * ny; verts[o + 2] = p[2] + thick * nz;
          verts[o + 3] = nx; verts[o + 4] = ny; verts[o + 5] = nz;
          verts[o + 6] = color[0]; verts[o + 7] = color[1]; verts[o + 8] = color[2]; verts[o + 9] = there;
        }
      }
    }
  }
  const rails = { lines, verts, tri: Uint32Array.from(tri), lay, pales: false };
  return rails;
}

export function createRailPass(gl) {
  const vao = gl.createVertexArray(), points = gl.createBuffer(), faces = gl.createBuffer();
  // (out: which way out of the sheet each point goes, and of which state of it that was asked: under a zoom the thickness alone is another in every picture)
  let last = null, laid = '', out = { of: '', outs: null };
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  [3, 3, 4, 2].reduce((from, wide, slot) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, wide, gl.FLOAT, false, 4 * WIDE, 4 * from); return from + wide; }, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
  gl.bindVertexArray(null);
  /** t: how far shut the mesh is. (While that and the lines' looks stay, as under the Jets on a sheet that stands half open, they are on the card already) */
  return (rails, mesh, t, rail, seam, color, over, whole, beside = null) => {
    const now = [t, rail, seam, over, whole, beside?.word, ...color].join();
    gl.bindVertexArray(vao);
    if (last !== rails || laid !== now) {
      const of = `${t}|${beside?.word}`;
      if (last !== rails || out.of !== of) out = { of, outs: beside && outOfOpen(rails.lines, mesh, beside) };
      rails.lay(mesh, rail, seam, color, over, whole, out.outs);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bufferData(gl.ARRAY_BUFFER, rails.verts, gl.DYNAMIC_DRAW);
      if (last !== rails) gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, rails.tri, gl.STATIC_DRAW);
      last = rails; laid = now;
    }
    const all = () => gl.drawElements(gl.TRIANGLES, rails.tri.length, gl.UNSIGNED_INT, 0);
    // (where it pales only the side towards the eye is to be seen, or the other shows through here and there as its sides happen to be drawn, and the line fades out in rungs: its depth is laid first)
    if (rails.pales) { gl.colorMask(false, false, false, false); all(); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); }
    all();
    if (rails.pales) gl.depthFunc(gl.LESS);
    gl.bindVertexArray(null);
  };
}
