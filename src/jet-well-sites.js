// Dye sites around the existing nozzles. Work in the nozzle's own tangent
// frame so a reflected or rotated nozzle carries its sites along with it.
import { mdot, toDisc } from './hyp.js';
import { dot3, mod } from './gl-math.js';
import { foldPoint } from './fluid-domain-fold.js';
import { codeCopies, nearbySplatCopies, nearbySplatCopiesS, tangentBasis } from './fluid-domain-copies.js';
import { cellAt, TUNE } from './jets.js';
import { isAlone, colorAtHome, sheetsOf } from './tc-inks.js';

function planeSite(d, jet, dx, dy, radius, taken) {
  const [ia, ib, ic, id] = d.inv;
  let u = jet.uv[0] + ia * dx + ib * dy, v = jet.uv[1] + ic * dx + id * dy;
  if (!d.rosette) u -= Math.floor(u);
  if (!d.rosette && !d.frieze) v -= Math.floor(v);
  if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) return null;
  // rosetteInk discards dye outside the disc, even inside the UV square.
  if (d.rosette && Math.hypot(u - 0.5, v - 0.5) >= 0.5 * d.rosette.rim) return null;
  // Test all images in the unit cell, including periodic neighbours.
  for (const { M, t } of d.syms) {
    const x = M[0] * u + M[1] * v + t[0], y = M[2] * u + M[3] * v + t[1];
    for (const w of taken) {
      let a = x - w.uv[0], b = y - w.uv[1];
      if (!d.rosette) a -= Math.round(a);
      if (!d.rosette && !d.frieze) b -= Math.round(b);
      if (Math.hypot(a * d.e1[0] + b * d.e2[0], a * d.e1[1] + b * d.e2[1]) < radius + w.radius) return null;
    }
  }
  return { uv: [u, v] };
}

/** The copies of a well at the place q, which is on the sheet `at` where the piece has some (fluid-sheets.js). */
const hyperbolicCopies = (d, q, radius, at) => codeCopies(d, nearbySplatCopies(d, q, [0, 0], radius), at);

// A wider well may reach across an additional seam. The plane already
// draws all its images and a sphere's copy list is independent of radius.
export function widerWell(well, domain, scale) {
  if (well.deep) return well;
  const radius = well.radius * scale;
  if (domain.kind !== 'H') return { ...well, radius };
  const copies = [];
  for (const c of hyperbolicCopies(domain, well.copies[0].q, radius, well.copies[0].s)) {
    if (!copies.some(k => k.s === c.s && -mdot(k.q, c.q) < Math.cosh(0.5 * well.radius))) copies.push(c);
  }
  return { ...well, radius, copies };
}

function site(d, jet, distance, angle, radius, taken) {
  const a = Math.cos(angle), b = Math.sin(angle);
  let copies, inkAt;
  if (d.kind === 'S') {
    const home = jet.copies[0];
    const c = Math.cos(distance), s = Math.sin(distance);
    const p = home.p.map((x, i) => c * x + s * (a * home.a[i] + b * home.l[i]));
    copies = nearbySplatCopiesS(d, p, [0, 0, 0], radius);
  } else {
    const x = a * jet.ahead[0] + b * jet.left[0], y = a * jet.ahead[1] + b * jet.left[1];
    if (d.kind === 'E') return planeSite(d, jet, distance * x, distance * y, radius, taken);
    const { e1, e2 } = tangentBasis(toDisc(jet.q));
    const c = Math.cosh(distance), s = Math.sinh(distance);
    const p = jet.q.map((v, i) => c * v + s * (x * e1[i] + y * e2[i]));
    const f = foldPoint(d, p), q = f.q, z = toDisc(q);
    // Match the native well's rim and coarse-grid guards (jets.js, layWell).
    if (!(z[0] ** 2 + z[1] ** 2 < 0.9955) || (isAlone(d) && cellAt(d, z) > TUNE.wellCoarse * radius)) return null;
    copies = hyperbolicCopies(d, q, radius, sheetsOf(d) ? jet.copies[0].s + f.colorPerm[2] : 0);
    inkAt = f.colorPerm;
  }
  if (!copies.length) return null;
  const near = d.kind === 'H'
    ? (c, k, r) => c.s === k.s && -mdot(c.q, k.q) < Math.cosh(r)
    : (c, k, r) => dot3(c.p, k.p) > Math.cos(r);
  for (const w of taken) if (w.copies.some(c => near(copies[0], c, radius + w.radius))) return null;
  // Mirror and cone stabilizers can put several copies on the same spot.
  const unique = [];
  for (const c of copies) if (!unique.some(k => near(c, k, 0.5 * radius))) unique.push(c);
  return { copies: unique, inkAt };
}

/** The jet's colour as the piece has it at home where a new well of it comes to lie: over a wall that turns the inks (tc-inks.js) that is another one, and is seen there as the jet's. */
function inkOver(domain, jet, { inkAt }) {
  if (!domain.times || !inkAt || jet.tccNow === undefined) return null;
  const { n, step } = domain.tc, at = (k) => colorAtHome(domain, inkAt, mod(jet.tccNow + k * step, n)), { inks } = domain.colorSym;
  return { tccNow: colorAtHome(domain, inkAt, jet.tccNow), hue: inks[colorAtHome(domain, inkAt, jet.tccNow)], ...(jet.hues ? { hues: jet.hues.map((_, k) => inks[at(k)]) } : null) };
}

/** The first count additional sites. Successive turns of a golden-angle
 * spiral have equal area available per well. A denser preset keeps every
 * earlier site, even where a candidate folds onto an occupied point. */
export function extraJetWells(set, domain, count) {
  if (!domain || !set?.jets?.length || !Number.isInteger(count) || count < 1) return [];
  const taken = [...set.wells], extra = [];
  const turn = Math.PI * (3 - Math.sqrt(5));
  // Bound the search even if no site fits a very narrow domain.
  for (let k = 0; k < 64; k++) {
    for (const jet of set.jets) {
      const base = jet.base || jet.radius, radius = 0.7 * base;
      const at = site(domain, jet, 2.8 * base * Math.sqrt(k + 1), k * turn, radius, taken);
      if (!at) continue;
      const key = 'extra:' + jet.name;
      const { fi, ink, hue, hues, cslot, src, tcv, tcc, tccNow, tct, tcr, tph, tback } = jet;
      const w = { ...at, fi, ink, hue, ...(hues ? { hues } : null), cslot, src, tcv, tcc, tccNow, tct, tcr, tph, tback, ...inkOver(domain, jet, at), siteRound: k,
        radius, index: taken.length, key, name: 'well:' + key + ':' + k };
      taken.push(w);
      extra.push(w);
      if (extra.length >= count) return extra;
    }
  }
  return extra;
}
