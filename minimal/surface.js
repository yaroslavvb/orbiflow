// Only this adapter needs to know how Orbiflow constructs its fundamental piece.
import { FAMOUS } from '../src/famous-data.js';
import { formatConwayCost, parseSignature, sigTokenOf } from '../src/signature.js';
import { decode, encode, makeModel } from '../src/model.js';
import { scrollLayoutDomain } from '../src/fluid-domain.js';
import { jetFrames } from '../src/jets.js';
import { matDiff } from '../src/hyp.js';
import { apply3, cellPoint, dirichletCell, gapOf, invIso } from '../src/tc-group.js';
import { tcGens, tcGroup } from '../src/tc-kernel.js';

const favorites = ['*642','3333','*2223','*2222','*22222','*238','23i','*23i','2222','oo','*222','632','2*2','344','*732','442','o','**'];
const excluded = s => s.rosette ? 'Rosettes' : s.frieze ? 'Friezes' : s.colorSym ? 'Special colorings' : '';
export const catalog = [...new Set([...favorites, ...FAMOUS.entries.map(e => e.ascii)]
  .map(s => parseSignature(s)).filter(s => !excluded(s)).map(sigTokenOf))];

// The full viewer recovers from invalid links by opening the default surface.
// An editor needs an explicit failure instead. Check each requested parameter
// against the codec's answer at its native five decimal places.
function parameters(input, signature) {
  const q = new URLSearchParams(encode(makeModel(signature)));
  for (const key of ['p', 'c', 'e']) {
    if (input[key] == null) continue;
    if (typeof input[key] !== 'string' && !Number.isFinite(input[key])) throw Error(`Invalid ${key} parameter.`);
    q.set(key, String(input[key]));
  }
  const model = decode(q);
  if (!model) throw Error('Cannot construct this cut plan.');
  const { k: sig, ...params } = Object.fromEntries(new URLSearchParams(encode(model)));
  for (const [key, value] of q) {
    if (key === 'k') continue;
    // In the flat pillowcase 12.30 names a pairing of corners, not 12.3.
    const normalized = key === 'p' ? value : value.replaceAll(',', '/').split(/([_/])/)
      .map((v, i) => i === 0 && sig === '2222' || !/^-?(?:0|[1-9]\d*)\.\d+$/.test(v)
        ? v : String(Math.round(+v * 1e5) / 1e5)).join('');
    if (normalized !== params[key]) throw Error(`Invalid ${key} parameter for ${sig}.`);
  }
  return { model, spec: { sig, ...params } };
}

// A Dirichlet wall bisects the segment between a point and a neighbouring
// copy. Its ordinary dot product is positive outside, even in the H model.
function wall(kind, center, outward) {
  const p = apply3(outward, center);
  const [x, y, z] = p.map((v, i) => v - center[i]);
  const offset = kind === 'E' ? -(x * (center[0] + x/2) + y * (center[1] + y/2))
    : kind === 'H' ? -z : z;
  const distance = gapOf(kind, center, p) / 2;
  const length = 2 * (kind === 'E' ? distance : kind === 'H' ? Math.sinh(distance) : Math.sin(distance));
  if (!(length > 0)) throw Error('Cannot separate the neighbouring tiles.');
  const normal = [x / length, y / length, offset / length];
  return { normal, distance, matrix: invIso(kind, outward) };
}

// Convert the cell's straight-sided chart back to the model. The hyperbolic
// cell already clips ideal endpoints just inside the rim. The square used
// to clip an open plane is artificial and supplies no corners.
function corners({ kind, p0, faces }, walls) {
  const cell = dirichletCell(kind, p0, faces);
  if (!cell) return [];
  const points = cell.poly.map((p, i) => {
    if (kind === 'E' && (cell.own[i] < 0 || cell.own.at(i - 1) < 0)) return;
    return cellPoint(kind, p0, cell, p);
  });
  cell.own.forEach((index, i) => {
    if (index < 0) return;
    walls[index].from = points[i];
    walls[index].to = points[(i + 1) % points.length];
  });
  return points.filter((p, i) => p && cell.own[i] >= 0);
}

// A signature string uses default moduli. A spec accepts the full viewer's
// p (decomposition), c (lengths and twists) and e (flat metric) parameters.
export function surface(input) {
  const token = typeof input === 'string' ? input : input?.sig;
  if (typeof token !== 'string') throw Error('Enter an orbifold signature.');
  const signature = parseSignature(token);
  if (signature.error != null) throw Error(signature.error || 'Enter an orbifold signature.');
  if (signature.bad) throw Error('This orbifold has no constant-curvature tiling.');
  if (excluded(signature)) throw Error(excluded(signature) + ' are available in the full Orbiflow viewer.');
  const { model, spec } = parameters(input, signature);
  const base = scrollLayoutDomain(model);
  const group = tcGroup(base);
  if (!group) throw Error(`Could not construct a fundamental piece for ${spec.sig}.`);
  const { kind, p0: center, faces } = group;
  const walls = faces.map(M => wall(kind, center, M));
  const vertices = corners(group, walls);
  const radii = walls.map(w => w.distance);
  const scale = radii.length ? radii.reduce((s, r) => s + r, 0) / radii.length : 1;
  const inradius = Math.min(scale, ...radii);
  // Each standard generator is a face or its inverse. A distant inverse
  // can lose digits on a many-handled surface. Use the closest paired face.
  const generators = tcGens(base).map(({ name, what, M }, i) => {
    const errors = faces.map(G => matDiff(G, M));
    const wall = errors.indexOf(Math.min(...errors));
    return { name: name || `g${i + 1}`, what, matrix: M, wall };
  });
  const cost = formatConwayCost(signature).text;
  const features = jetFrames(model, base);
  return { sig: spec.sig, spec, cost, kind, center, scale, inradius, walls, vertices, generators, features, base };
}
