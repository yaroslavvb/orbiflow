// The printed figure, one flat domain and its neighbours share one set of
// coordinates. At the end the native Pattern canvas takes over. Never start
// a second simulation or step it just to draw another copy.
import { isDiscShape, printedShape } from './printed-shapes.js';
import { doubleDomain } from './double-domain.js';
import { createDoubleCopies } from './double-copies.js';
import { createDoubleMesh } from './double-mesh.js';
import { tripleDomain, createTripleCopies, createTripleMesh } from './triple-domain.js';
import { hypPillowDomain, createHypPillowCopies, createHypPillowMesh } from './hyp-pillow-domain.js';
import { createCylinder } from './mirror-cylinder.js';
import { createPillow } from './unfold-pillow.js';
import { isPainted, wornShape } from './skin-sheet.js';
import { handleWorld } from './unfold-handle-cell.js';
import { tileMesh } from './unfold-handle-mesh.js';
import { flatFit } from './euclid-rosette.js';
import { I3, inv, mul, rot, tx, toOrigin } from './hyp.js';
import { smooth as ease } from './vendor/zipper/geo/vec.js';

// A rotation and a boost along the image of the origin. Interpolating
// entries of a Lorentz matrix directly would distort the entire disc.
export function discView(V, s) {
  if (s <= 0) return I3;
  if (s >= 1) return V;
  const p = [V[2], V[5], V[8]], angle = Math.atan2(p[1], p[0]);
  const R = mul(toOrigin(p), V);
  const move = mul(rot(angle), mul(tx(Math.asinh(Math.hypot(p[0], p[1])) * s), rot(-angle)));
  return mul(move, rot(Math.atan2(R[3], R[0]) * s));
}

function inversePlane([a,b,x,c,d,y]) {
  const r = 1/(a*d-b*c);
  return [d*r, -b*r, (b*y-d*x)*r, -c*r, a*r, (c*x-a*y)*r, 0, 0, 1];
}

// The surfaces of the disc. book: the book fold's tile they lie flat as; with none, the mesh itself at its end.
const DISC = {
  double: { domainOf: doubleDomain, meshOf: createDoubleMesh, copiesOf: createDoubleCopies, book: 'h:oo' },
  triple: { domainOf: tripleDomain, meshOf: createTripleMesh, copiesOf: createTripleCopies, book: 'h:ooo' },
  'hyp-pillow': { domainOf: hypPillowDomain, meshOf: createHypPillowMesh, copiesOf: createHypPillowCopies },
};

export function printedUnfold(model, cell) {
  const id = printedShape(model), disc = DISC[id];
  if (isPainted(id)) return wornShape(model, cell);
  if (disc) {
    const domain = disc.domainOf(model);
    if (!domain) return null;
    const view = inv(domain.camera), mesh = disc.meshOf(domain);
    let copies, flat = disc.book ? null : mesh.at(0);
    // (home: from the disc of the mesh's uv to the model's home frame, for a print that is a rule: skin-print.js)
    return { id, mesh, view, home: inv(domain.view), camera: tile => discView(view, ease((tile - 0.8)/0.2)),
      get copies() { return copies ??= disc.copiesOf(model, domain); },
      get flat() {
        if (!flat) {
          const m = tileMesh(handleWorld(disc.book), 5, 10);
          flat = { uv: domain.uv(m), tri: new Uint16Array(m.tri) };
        }
        return flat;
      },
    };
  }
  if (id !== 'cylinder' && id !== 'pillow') return null;
  const [a,b,c,d] = cell.inverse;
  // World -> Pattern's saved camera -> CSS (y down) -> UV in the exact
  // colour/time repeat. Adjacent mirror images can carry different inks.
  const view = mul([a,-c,0.5, b,-d,0.5, 0,0,1], model.st.view);
  if (id === 'pillow') return { id, ...createPillow(model), view, home: I3 };
  const cylinder = createCylinder(model);
  // Once flat, every strip copy is affine. Four corners suffice even
  // during the projected half-turn about a mirror.
  const { uv } = cylinder.mesh.at(0), L = model.st.len, h = uv[uv.length-1];
  const flat = { uv: new Float32Array([0,0, L,0, 0,h, L,h]), tri: new Uint16Array([0,1,2, 2,1,3]) };
  return { id, ...cylinder, view, flat, home: I3 };
}

// Read each copy where it will land, including its colour and time phase.
// As the last ring settles, fill the infinite remainder from the same
// texture, then carry the eye to the saved Pattern camera.
export function printFrame({ shape, t, tile, zoom, cellScale }, width, height, openW = width) {
  const disc = isDiscShape(shape.id), full = tile >= 0.8;
  const fw = openW > 2 ? openW : width;
  const target = zoom * (disc ? 1 : flatFit(width, height, {cellScale})/(0.47*Math.min(fw, height)));
  const scale = 0.94*Math.min(fw, height)*Math.pow(target, ease((tile-0.8)/0.2));
  const camera = shape.camera(tile);
  const shift = fw / width - 1;
  const shiftX = disc ? shift : shift * (1 - ease((tile - 0.8) / 0.2));
  return { disc, full, x: scale/width, y: scale/height, shiftX, camera, start: shape.start,
    read: full ? mul(shape.view, disc ? inv(camera) : inversePlane(camera)) : shape.view,
    face: ease(1 - t/0.24), align: ease(1 - t/0.85) };
}
