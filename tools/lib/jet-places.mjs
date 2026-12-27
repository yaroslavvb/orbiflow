// jet-places.mjs — where the nozzles of the Jets and the walls of the fluid's piece stand on a page's picture, for a check that
// looks at one there. The surface is built here from the address as the page builds it, and is taken to the screen by the page's
// own chart (orbiflow.disc). An address with no "Time + Color" in it, and no strip or rosette.
import { decode } from '../../src/model.js';
import { buildFluidDomain, foldPoint, picToDomMatrix } from '../../src/fluid-domain.js';
import { buildJets } from '../../src/jets.js';
import { ORIGIN, apply, dist, inv, mul } from '../../src/hyp.js';
import { invE } from '../../src/euclid-model.js';

const LATTICE_PX = 14;   // (a nozzle that is worth a look is wider)

/**
 * What stands in the picture of `page`, opened at the address `hash`, in the pixels of the screen from the top left:
 *   nozzles          [{ x, y, r }], `r` the radius of the nozzle
 *   tilesAt(places)  for each place [x, y] the copy of the fluid's piece that it lies in: { name, r }, `r` how wide the piece's
 *                    first nozzle would be there; null off the picture, and everywhere on a flat surface
 */
export async function jetPlaces(page, hash) {
  const model = decode(hash), piece = buildFluidDomain(model), { jets } = buildJets(model, piece), seen = picToDomMatrix(model, piece);
  const { w, h, dpr } = await page.evaluate(() => { const c = [...document.querySelectorAll('#stage2 canvas')].sort((a, b) => b.width - a.width)[0], r = c.getBoundingClientRect(); return { w: r.width, h: r.height, dpr: c.width / r.width }; });
  const pointsAt = (places) => page.evaluate((at) => at.map(([x, y]) => window.orbiflow.disc.toPoint(x, y)?.p || null), places);

  /** On the hyperbolic plane: the element that brings the point p of the picture onto the piece. */
  const homeOf = (p) => { const f = foldPoint(piece, apply(seen.M, p)); return { q: f.q, by: mul(f.M, seen.M) }; };
  const nearestH = (p) => {
    const { q, by } = homeOf(p), all = jets.flatMap((j) => (j.copies || [{ q: j.q }]).map((c) => ({ at: c.q, r: j.radius, d: dist(q, c.q) }))), near = all.reduce((a, b) => (b.d < a.d ? b : a));
    return { p: apply(inv(by), near.at), r: near.r };
  };
  const nearestE = (p) => {
    const [x, y] = apply(seen.Vi, p), [a, b, c, e] = piece.inv, uv = [a * x + b * y, c * x + e * y];
    const all = jets.flatMap((j) => piece.syms.map(({ M, t }) => {
      const s = [M[0] * j.uv[0] + M[1] * j.uv[1] + t[0], M[2] * j.uv[0] + M[3] * j.uv[1] + t[1]], du = [0, 1].map((i) => { const v = uv[i] - s[i]; return v - Math.round(v); }), way = [0, 1].map((i) => du[0] * piece.e1[i] + du[1] * piece.e2[i]);
      return { at: [x - way[0], y - way[1], 1], r: j.radius, d: Math.hypot(...way) };
    })), near = all.reduce((a, b) => (b.d < a.d ? b : a));
    return { p: apply(invE(seen.Vi), near.at), r: near.r };
  };

  const lattice = [];
  for (let y = LATTICE_PX / 2; y < h; y += LATTICE_PX) for (let x = LATTICE_PX / 2; x < w; x += LATTICE_PX) lattice.push([x, y]);
  const found = (await pointsAt(lattice)).filter(Boolean).map(piece.kind === 'H' ? nearestH : nearestE);
  const shown = await page.evaluate((all) => all.map((p) => { const D = window.orbiflow.disc, s = D.toScreen(p); return s && [s[0], s[1], 1 / D.unitAt(p)]; }), found.map((f) => f.p));
  const nozzles = new Map();
  shown.forEach((s, i) => { if (s && s[0] >= 0 && s[0] < w && s[1] >= 0 && s[1] < h) nozzles.set(`${Math.round(s[0])},${Math.round(s[1])}`, { x: s[0] * dpr, y: s[1] * dpr, r: found[i].r * s[2] * dpr }); });
  return {
    nozzles: [...nozzles.values()].sort((a, b) => b.r - a.r),
    async tilesAt(places) {
      if (piece.kind !== 'H') return places.map(() => null);
      const under = await page.evaluate((at) => at.map(([x, y]) => { const D = window.orbiflow.disc, p = D.toPoint(x, y)?.p; return p ? [p, 1 / D.unitAt(p)] : null; }), places.map(([x, y]) => [(x + 0.5) / dpr, (y + 0.5) / dpr]));
      return under.map((u) => (u ? { name: apply(inv(homeOf(u[0]).by), ORIGIN).slice(0, 2).map((v) => v.toFixed(3)).join(), r: jets[0].radius * u[1] * dpr } : null));
    },
  };
}
