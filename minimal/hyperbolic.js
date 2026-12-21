// Geometry pipeline for a Conway signature and an optional marked
// Fenchel–Nielsen decomposition. No rendering or simulation state.
import { compose, mul, ORIGIN, rotation } from './math.js';
import { planFor } from './hyper/plan.js';
import { assemble, H, inverse, slide, flipY } from './hyper/pieces.js';
import { dirichlet, loops, origin } from './hyper/cell.js';
import { anchors, cameras } from './hyper/view.js';
import { quotient } from './hyper/quotient.js';

// The three open tubes have no triangular pieces. Work on their axis
// directly. In the one-sided cases move off it to avoid fixed points.
function tube(plan) {
  const length = plan.cuts[0].length;
  const cylinder = plan.tube === 'ff',
    glide = plan.tube === 'fx';
  const map = H.lift(H.polar(cylinder ? 0 : -0.27, Math.PI / 2));
  const steps = glide ? [mul(slide(length / 2), flipY)] : [slide(length)];
  if (plan.tube === 'f*') steps.push(flipY);
  const group = steps.map((g) => compose(map, g, inverse(map)));
  const features = cylinder
    ? [
        { fi: 0, kind: 'funnel', D: map },
        { fi: 1, kind: 'funnel', D: mul(map, rotation(Math.PI)) },
      ]
    : [{ fi: 0, kind: glide ? 'cross' : 'mirror', D: map }];
  return { root: { id: 0, map }, group, features };
}

export function hyperbolic(signature, input = {}) {
  const plan = planFor(signature, { sig: signature.sig, ...input });
  const { pieces, ends } = assemble(plan);
  const simple = plan.tube && tube(plan);
  const root = simple?.root ?? origin(plan, pieces);
  const faces = dirichlet(simple?.group ?? loops(plan, pieces, root));
  const features = simple?.features ?? anchors(plan, pieces, ends, root, faces);
  const model = {
    ...cameras(plan, pieces, ends, root, faces),
    quotient: () => quotient(pieces, root, faces),
  };
  return { kind: 'H', center: ORIGIN, area: plan.area, spec: plan.spec, faces, features, model };
}
