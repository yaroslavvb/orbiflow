import { JET_INKS, tcInk } from '../src/ink-palette.js';
import { tcMirrorBeside } from '../src/tc-kernel.js';
import { apply, det, I3, mul } from './geometry.js';

export const rgb = hex => hex.slice(1).match(/../g).map(x => parseInt(x,16)/255);
export const paper = 'vec3(19.,19.,23.) / 255.';

// The ordinary palette follows feature order, even when the polygon starts
// at a different corner. Extra nozzles use the next unused ink.
export function featureSlots(features, count, size) {
  const used = new Set(), first = new Map();
  return Array.from({ length:count }, (_,i) => {
    const { fi=i, sub, kind } = features[i] ?? {};
    // On a crown, sub numbers different corners of the same feature.
    if (sub && kind!=='corner' && kind!=='ideal-corner' && first.has(fi)) return first.get(fi);
    let slot = (fi % size + size) % size;
    if (used.size < size) while (used.has(slot)) slot = (slot+1)%size;
    used.add(slot);
    if (!first.has(fi)) first.set(fi,slot);
    return slot;
  });
}

export function jetPalette(scene, tc, jets, radius) {
  // An identity assignment (including a timing alone) keeps feature colours.
  const colored = tc.walls.some(w => w.color || w.perm?.some((v,i)=>v!==i));
  const planes = colored ? tc.n : 1;
  const inks = colored ? Array.from({ length:tc.n }, (_,i)=>tcInk(tc.n,i)) : JET_INKS;
  const inkA = inks.flatMap(k=>k.a), inkB = inks.flatMap(k=>k.b);
  const slots = featureSlots(scene.features,jets.length,inks.length);
  if (!colored) return { planes, inkA, inkB, slots };

  // A symmetry permutes the feature inks. It never assigns a single ink
  // to a whole cell. Prefer an invariant ink for a plume beside a mirror.
  const mirrors = scene.walls.flatMap(({ matrix:M },vi) =>
    det(M)<0 && mul(M,M).every((x,i)=>Math.abs(x-I3[i])<1e-6) ? [{ M,vi }] : []);
  jets.forEach(([x,y],i) => {
    const f = 1/(1+scene.G.sgn*(x*x+y*y)/4);
    const p = apply(scene.world,[x*f,y*f,2*f-1]);
    const near = tcMirrorBeside({ kind:scene.kind,mirrors },p);
    const kind = scene.features[i]?.kind;
    if (!near || (kind!=='corner' && kind!=='mirror' && near.dist>=2*radius)) return;
    const perm = tc.walls[near.vi].perm;
    if (perm && perm[slots[i]] !== slots[i]) {
      const fixed = perm.findIndex((v,k)=>v===k);
      if (fixed>=0) slots[i] = fixed;
    }
  });
  return { planes, inkA, inkB, slots };
}
