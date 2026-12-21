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
import { handleWorld, tileMesh } from './unfold-handle.js';
import { flatFit } from './euclidean.js';
import { I3, inv, mul, rot, tx, toOrigin } from './hyp.js';

const ease = v => { const t = Math.max(0, Math.min(1, v)); return t*t*(3-2*t); };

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

export function printedUnfold(model, cell) {
  const id = printedShape(model);
  if (id === 'double') {
    const domain = doubleDomain(model), view = inv(domain.camera);
    const mesh = createDoubleMesh(domain);
    let flat, copies;
    return { id, mesh, view, camera: tile => discView(view, ease((tile - 0.8)/0.2)),
      get copies() { return copies ??= createDoubleCopies(model, domain); },
      get flat() {
        if (!flat) {
          const m = tileMesh(handleWorld('h:oo'), 5, 10);
          flat = { uv: domain.uv(m), tri: new Uint16Array(m.tri) };
        }
        return flat;
      },
    };
  }
  if (id === 'triple') {
    const domain = tripleDomain(model);
    if (!domain) return null;
    const view = inv(domain.camera);
    const mesh = createTripleMesh(domain);
    let flat, copies;
    return { id, mesh, view, camera: tile => discView(view, ease((tile - 0.8)/0.2)),
      get copies() { return copies ??= createTripleCopies(model, domain); },
      get flat() {
        if (!flat) {
          const m = tileMesh(handleWorld('h:ooo'), 5, 10);
          flat = { uv: domain.uv(m), tri: new Uint16Array(m.tri) };
        }
        return flat;
      },
    };
  }
  if (id === 'hyp-pillow') {
    const domain = hypPillowDomain(model);
    if (!domain) return null;
    const view = inv(domain.camera);
    const mesh = createHypPillowMesh(domain);
    let copies;
    return { id, mesh, view, camera: tile => discView(view, ease((tile - 0.8)/0.2)),
      get copies() { return copies ??= createHypPillowCopies(); },
      flat: mesh.at(0),
    };
  }
  if (id !== 'cylinder' && id !== 'pillow') return null;
  const [a,b,c,d] = cell.inverse;
  // World -> Pattern's saved camera -> CSS (y down) -> UV in the exact
  // colour/time repeat. Adjacent mirror images can carry different inks.
  const view = mul([a,-c,0.5, b,-d,0.5, 0,0,1], model.st.view);
  if (id === 'pillow') return { id, ...createPillow(model), view };
  const cylinder = createCylinder(model);
  // Once flat, every strip copy is affine. Four corners suffice even
  // during the projected half-turn about a mirror.
  const { uv } = cylinder.mesh.at(0), L = model.st.len, h = uv[uv.length-1];
  const flat = { uv: new Float32Array([0,0, L,0, 0,h, L,h]), tri: new Uint16Array([0,1,2, 2,1,3]) };
  return { id, ...cylinder, view, flat };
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
