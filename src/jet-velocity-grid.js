import { DEVICE_PREDICATES } from './device-profile.js';
import { fullGrids } from './plan-fluid.js';

// A narrow cone or mirror wedge can squeeze its nozzle below a velocity cell,
// even when the dye grid looks fine. At the folded nozzle the Poincaré metric
// is q.z + 1. Aim for four samples across its diameter along the coarser axis.
// Compute once at domain commit, including copies made for colour and time.
// `cells` a side are that many samples across the narrowest nozzle (`radius`), and
// `res` is the finer grid that the piece is given for it, or 0 where it keeps its
// own all the same. Null where the ordinary grid has as many for each nozzle.
const ORDINARY = 160;
export function jetVelocityGrid(domain, set) {
  if (!set?.jets?.length) return null;
  // (a ball's grid goes by its symmetry, plan-fluid-sphere.js. It is told to the meter as two faces, a half of the way round)
  if (domain?.kind === 'S') {
    const radius = Math.min(...set.jets.map((jet) => jet.radius));
    return { res: 0, radius, cells: 2 * Math.PI / radius };
  }
  if (domain?.kind !== 'H' || !domain.walls?.length) return null;
  const half = domain.domHalf ? Math.max(...domain.domHalf) : domain.rBox;
  let cells = 0, radius = Infinity;
  for (const jet of set.jets) {
    if (jet.kind !== 'cone' && jet.kind !== 'corner') continue;
    if (!(jet.radius > 0 && jet.radius < 0.75 * jet.base)) continue;
    const n = 4 * half * (jet.q?.[2] + 1) / jet.radius;
    if (!Number.isFinite(n) || n <= ORDINARY) continue;
    cells = Math.max(cells, n);
    radius = Math.min(radius, jet.radius);
  }
  if (!cells) return null;
  // On compact pieces the same grid spans less than a unit of the
  // Poincaré disc. Keep its lower cost, especially during fast pans.
  const keeps = domain.hasFunnel || domain.cusps?.length || domain.walls.length >= 12 || !(half >= 0.5);
  return { res: keeps ? 0 : cells > 224 ? 256 : 224, radius, cells };
}

/** Whether a flow on a grid of `res` a side has four of its cells across every nozzle (`grid`: jetVelocityGrid's word on the piece). */
export const nozzlesFit = (grid, res) => res >= (grid?.cells ?? ORDINARY);

export function jetVelocityRes(dev, s, grid, base) {
  if (!grid || !DEVICE_PREDICATES.desktopHighNoTouch(dev) || !fullGrids(dev, s)
      || s.displayFilter === 'bilinear' || s.stepRate === 2) return base;
  return Math.max(base, grid.res);
}

// At the centre of a zoom window a cell is 4 * halfR / res hyperbolic units.
// At closer zooms the ordinary projection already resolves the nozzle.
export function needsFineProjection(radius, halfR, res) {
  return radius > 0 && radius * res < 6 * halfR;
}
