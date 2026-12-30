// printed-near.js — a printed surface read off the copies nearest the middle of the Pattern's picture.
//
// The Quotient and the Pants are rules, and the Surface asks them for each of its pixels (skin-print.js). The other prints
// are pictures: the Pattern's own painters draw them on a stage off the screen, and the Surface reads them there
// (torus-print.js). In a picture of the hyperbolic plane a unit has ever fewer pixels toward the rim: whatever the disc's
// chart, across the radius it has H / sinh D of them at D from the middle, H half the stage. A surface cut open lies far out:
// oo as far as 3.4, where the picture had a seventh of the pixels that the figure shows, and ooo 4.7.
//
// But the pattern is the same in every copy of the surface. So each triangle of the figure is read where its own copy stands
// nearest the middle, and the picture is drawn only as large as those reach: oo 2.5 to 2.7, ooo 4.1 to 4.5. (Not where the
// copies differ, by an assignment of colours and times: torus-print.js asks.)
//
//   nearCopies(model, rule, mesh, home, ready, handed, seen, within)   -> { tri, places, parts: [{ first, count, start, from, at }], reach }
//        the mesh in parts, as skinParts lays it (ready: it is in parts already, as a shape that is cut is: body-figure.js) (from: where a part's places begin), its triangles sorted by the copy they are
//        read off. at: from the part's own frame to the model's home frame, at that copy. reach: how far from the middle of
//        the picture, as the view stands, the farthest of them lies. handed: no copy is read that is a mirror image, for such a one has other colours (pebbles.js, turnsInk).
//        seen: the view by which the picture is drawn, where that is none of the Pattern's (coat-place.js);  within: how far from its middle the copies are to be looked for first, where it is known that none is needed from farther off
//
// Pure: no DOM, no GL.

import { apply, det, inv, mul } from './hyp.js';
import { tilesAbout } from './tile-walk.js';
import { skinParts } from './skin-print.js';

/** The copies that are asked, by how far from the middle of the picture they stand. More are sought where one of the hexagons has none so near. */
const FAR = [3.6, 4.6, 5.6, 6.6];

export function nearCopies(model, rule, mesh, home, ready = null, handed = false, seen = null, within = 0) {
  const made = ready || skinParts(rule, mesh, home), { tri, places } = made, back = inv(seen ?? model.st.view);
  // (of which hand the surface's own copy is there is told by where its way begins, with the view in it as the copies have it: fine-pictures.js, copiesOf)
  const key = (y, side, over) => 4 * y + 2 * side + (handed && over ? 1 : 0), wanted = made.parts.map(({ start }) => key(start.at[0], start.at[2] & 1, start.at[1]));
  let by = null;
  for (const R of within > 0 ? [within, ...FAR] : FAR) {
    by = new Map();
    for (const t of tilesAbout(model, Math.cosh(R), seen)) if (t && t.y >= 0) { const k = key(t.y, t.par ? 1 : 0, det(t.M) < 0), l = by.get(k); if (l) l.push(t.M); else by.set(k, [t.M]); }
    if (wanted.every((k) => by.has(k))) break;
  }
  if (!wanted.every((k) => by.has(k))) return null;
  // (a copy is chosen by a triangle's middle: the least height over the picture's middle is the nearest)
  const of = new Uint16Array(tri.length / 3), runs = [];
  let far = 1;
  made.parts.forEach(({ first, count, start, from }, k) => {
    const list = by.get(wanted[k]), base = 3 * from, seen = new Map();
    for (let i = first; i < first + count; i += 3) {
      const a = base + 3 * tri[i], b = base + 3 * tri[i + 1], c = base + 3 * tri[i + 2];
      const x = places[a] + places[b] + places[c], y = places[a + 1] + places[b + 1] + places[c + 1], z = places[a + 2] + places[b + 2] + places[c + 2];
      let best = Infinity, at = 0;
      for (let j = 0; j < list.length; j++) { const M = list[j], h = M[6] * x + M[7] * y + M[8] * z; if (h < best) { best = h; at = j; } }
      let run = seen.get(at);
      if (run === undefined) { run = runs.length; seen.set(at, run); runs.push({ from, start, M: list[at], first: 0, count: 0 }); }
      of[i / 3] = run; runs[run].count += 3;
      const M = list[at];
      for (const o of [a, b, c]) { const h = M[6] * places[o] + M[7] * places[o + 1] + M[8] * places[o + 2]; if (h > far) far = h; }
    }
  });
  const out = new tri.constructor(tri.length), put = [];
  let first = 0;
  runs.forEach((run, k) => { run.first = put[k] = first; first += run.count; });
  for (let i = 0; i < of.length; i++) { const o = put[of[i]]; out[o] = tri[3 * i]; out[o + 1] = tri[3 * i + 1]; out[o + 2] = tri[3 * i + 2]; put[of[i]] += 3; }
  return { tri: out, places, parts: runs.map(({ from, start, M, first: f, count }) => ({ from, first: f, count, start, at: mul(back, M) })), reach: Math.acosh(far) };
}

/** How far from the middle of the picture the places of a printed mesh lie, as they are laid in its own disc: M from there to the picture. */
export function reachOf({ uv }, M) {
  let far = 1;
  for (let i = 0; i < uv.length; i += 2) {
    const x = uv[i], y = uv[i + 1], r = x * x + y * y, h = (2 * M[6] * x + 2 * M[7] * y + M[8] * (1 + r)) / Math.max(1e-9, 1 - r);
    if (h > far) far = h;
  }
  return Math.acosh(far);
}
