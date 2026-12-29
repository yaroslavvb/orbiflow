// _surface-models.js: every drawing of a surface (src/surface-shapes.js), counted on its mesh and held to the lines it is listed on (src/surface-views.js). There are some 180, and each mesh takes a
// moment: surface-models-1, -2 and -3.test.js take a third each.
//
// The list is meant to grow, and a drawing can look right and be the wrong surface: a band with a full twist in place of
// a half one is an annulus and no Möbius band, and no picture says so at a glance. So each drawing is counted here on
// its own mesh (its rims, its Euler number, whether it has two sides), and held to the surface it is listed under.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../src/surface-shapes.js';
import { MODEL_R, ROUGH, kindOf, madeOf, meshOf, rimsOf, seamsOf } from '../src/surface-mesh.js';
import { thumbOf } from '../src/surface-thumb.js';
import { DRAWING_NAMES, baseOf, copiesIn, lines, listed, surfaceOf } from '../src/surface-views.js';
import { parseSignature } from '../src/signature.js';

/** The surface that a signature lies on with its ends cut off, as a drawing's own is counted: a mirror, a cusp, a funnel, and how a rosette's plane runs out, are a rim each. */
function rimmed(typed) {
  const sig = parseSignature(typed), { handles, cross, rims } = surfaceOf(sig);
  return `o${handles}*${rims + sig.orders.filter((n) => n === Infinity).length + (sig.funnels || 0) + (sig.rosette ? 1 : 0)}x${cross}`;
}

const said = ({ handles, rims, cross }) => `o${handles}*${rims}x${cross}`;

export function sweep(part, of) {
  const mine = listed().map((d) => d.id).filter((_, i) => i % of === part);
  test(`every drawing is the surface it is listed under, its handles, rims and cross-caps counted on its mesh: ${part + 1} of ${of}`, () => {
    for (const id of mine) {
      const shape = SHAPES[id];
      assert.ok(shape, `${id}: no such drawing`);
      assert.ok(DRAWING_NAMES[id], `${id}: no name`);
      const mesh = meshOf(shape), k = kindOf(mesh), is = said(k);
      // (what the stage and the small picture colour by: surface-shapes.js says it, the mesh has to agree)
      assert.equal(shape.sides, k.orientable ? 2 : 1, `${id}: how many sides`);
      assert.equal(!!shape.closed, k.rims === 0, `${id}: closed`);
      assert.equal(rimsOf(mesh).length, k.rims, `${id}: its rims as lines`);
      for (const rim of rimsOf(mesh)) assert.ok(rim.closed && rim.points.length >= 24, `${id}: a rim is a closed line`);
      assert.equal(said(kindOf(meshOf(shape, ROUGH))), is, `${id}: its small picture's mesh is the same surface`);
      for (const { typed, base } of lines().filter((l) => l.id === id)) {
        if (!base) { assert.equal(is, rimmed(typed), `${id} is listed under ${typed}`); continue; }
        if (base === 'endless') { assert.ok(shape.ends, `${id} is a piece of what has no end`); continue; }
        // (a cover is made of a whole number of copies: its Euler number is so many times the orbifold's)
        assert.equal(is, rimmed(baseOf(base)), `${id}, a cover of ${typed}, is the surface ${base}`);
        assert.ok(copiesIn(base, parseSignature(typed)) > 1, `${id} is made of ${copiesIn(base, parseSignature(typed))} copies of ${typed}`);
      }
    }
  });
  test(`every drawing is a mesh that a graphics card can draw, and no heavier than it need be: ${part + 1} of ${of}`, () => {
    for (const id of mine) {
      const { pos, nrm, tri, left, rims, lines: on, seams, fine, radius } = madeOf(SHAPES[id]), n = pos.length / 3;
      assert.ok(fine && radius > 0, id);
      assert.ok(tri.length / 3 < 60000, `${id}: ${tri.length / 3} triangles`);
      for (let i = 0; i < 3 * n; i++) assert.ok(Number.isFinite(pos[i]) && Number.isFinite(nrm[i]), `${id}: point ${i / 3}`);
      // (as far as it can be seen: what has faded away is no part of it)
      let out = 0;
      for (let i = 0; i < n; i++) if (!left || left[i] >= 0.2) out = Math.max(out, Math.hypot(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]));
      assert.ok(Math.abs(out - MODEL_R) < 1e-5, `${id}: it reaches ${out}`);
      for (let i = 0; i < n; i++) { const l = Math.hypot(nrm[3 * i], nrm[3 * i + 1], nrm[3 * i + 2]); assert.ok(Math.abs(l - 1) < 1e-3, `${id}: the light at ${i} is ${l} long`); if (left) assert.ok(left[i] >= 0 && left[i] <= 1, id); }
      let none = 0;
      for (let k = 0; k < tri.length; k += 3) {
        const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]].map((v) => { assert.ok(v < n, id); return 3 * v; }), u = [0, 1, 2].map((j) => pos[b + j] - pos[a + j]), v = [0, 1, 2].map((j) => pos[c + j] - pos[a + j]);
        if (!(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-10)) none++;
      }
      assert.ok(none <= 0.07 * (tri.length / 3), `${id}: ${none} of ${tri.length / 3} triangles are nothing`);
      for (const line of [...rims, ...on, ...seams]) for (const p of line.points) assert.ok(p.length === 3 && p.every(Number.isFinite) && Math.hypot(...p) < 1.7, `${id}: a line leaves the picture`);
    }
  });
  test(`every drawing's small picture: the outside's ink, red only at a mirror or where it passes through itself, clear in the corners: ${part + 1} of ${of}`, () => {
    const inks = { front: [0.5, 0.79, 0.75], back: [0.93, 0.85, 0.63], mirror: [0.85, 0.23, 0.2], cord: [0.8, 0.86, 0.86] }, px = 40;
    for (const id of mine) {
      const shape = SHAPES[id], pic = thumbOf(shape, px, inks, { over: 2 }), n = { on: 0, front: 0, back: 0, red: 0 };
      for (let q = 0; q < px * px; q++) {
        const r = pic[4 * q], g = pic[4 * q + 1], b = pic[4 * q + 2];
        if (pic[4 * q + 3] < 200) continue;                       // (an edge: a mix)
        n.on++;
        if (b > r && g > r) n.front++; else if (g < 0.55 * r) n.red++; else if (g > 0.86 * r && b < 0.78 * r) n.back++;
      }
      for (const q of [0, px - 1, px * (px - 1), px * px - 1]) assert.equal(pic[4 * q + 3], 0, `${id}: clear in the corners`);
      assert.ok(n.on > 0.06 * px * px && n.on < 0.9 * px * px, `${id}: ${n.on} of ${px * px}`);
      // (a vault is seen from below)
      assert.ok(n.front > (id === 'saint_gilles' ? 0.15 : 0.3) * n.on, `${id}: the outside's ink, ${JSON.stringify(n)}`);
      if (shape.closed || shape.ends) { if (!seamsOf(shape).length) assert.equal(n.red, 0, `${id}: red, ${JSON.stringify(n)}`); } else assert.ok(n.red > 0, `${id}: no red rim, ${JSON.stringify(n)}`);
      // (two inks only where a sheet has two sides and a rim to see the other one past)
      if ((shape.closed && !shape.both) || shape.sides === 1) assert.ok(n.back <= 0.01 * n.on, `${id}: one ink, ${JSON.stringify(n)}`);
    }
  });
}
