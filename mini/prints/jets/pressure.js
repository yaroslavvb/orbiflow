// The pressure that takes the divergence out of a flow. A sweep J of Jacobi gives each
// texel the mean of its four neighbors. Nine sweeps from the old pressure p, with c for the
// divergence, make J⁹p + (1 + J + … + J⁸)c. Two polynomials do nearly the same with a pass
// each. They are an eighth off for waves of about six texels, and less for all others. A pass
// adds its shares of c, Jc and J²c. The slopes are asked for at the end. The old pressure is a
// good start, so nine sweeps do for the short waves, and far.js has the long ones. It is not
// kept to the last bit, or what rounding adds would pile up in it.
import { total } from '../../math.js';

const PASSES = {
  early: { shares: [1, 2.632456, 2.632456], slopes: 0 },
  late: { shares: [1.367544, 1.367544], slopes: 1 },
};
const KEEP = 0.9995;

// A sum over texels near p is a map from the way to each of them to its weight, where a
// step up counts as 32 across. Add such sums, each with a weight of its own and moved.
const UP = 32;
function mix(...terms) {
  const all = new Map();
  for (const [weight, sum, by = 0] of terms)
    for (const [way, w] of sum) all.set(way + by, (all.get(way + by) ?? 0) + weight * w);
  return all;
}

// A GLSL function for each pass, early(p) and late(p), that gives the two slopes of the
// new pressure and that pressure. It adds up what every texel of a sheet, with a flux and
// the old pressure, gives to them. None is more than three steps away.
export function pressureOf(span) {
  const [x, y] = span.map((width) => total(span) / 2 / width); // how close the texels are each way
  const w = 2 * (x * x + y * y);
  const sweep = (p) =>
    mix([(x * x) / w, p, 1], [(x * x) / w, p, -1], [(y * y) / w, p, UP], [(y * y) / w, p, -UP]);
  const across = (p) => mix([x / 2, p, 1], [-x / 2, p, -1]);
  const up = (p) => mix([y / 2, p, UP], [-y / 2, p, -UP]);
  const here = new Map([[0, 1]]);
  const functions = Object.entries(PASSES).map(([name, { shares, slopes }]) => {
    const Q = shares.reduceRight((all, n) => mix([n, here], [1, sweep(all)]), new Map());
    const P = mix([KEEP, here], [-KEEP, Q], [KEEP, sweep(Q)]);
    const parts = [mix([-1 / w, across(Q)]), mix([-1 / w, up(Q)]), P];
    const columns = parts.flatMap((p) => [mix([slopes, across(p)]), mix([slopes, up(p)]), p]);
    const ways = new Set(columns.flatMap((p) => [...p.keys()].filter((way) => p.get(way))));
    const lines = [...ways].map((way) => {
      const j = Math.round(way / UP);
      const weights = columns.map((p) => (p.get(way) ?? 0).toFixed(8));
      return `all += mat3(${weights})*read(velocity,p+${way - UP * j}.*dx+${j}.*dy).xyz;`;
    });
    return `vec3 ${name}(vec2 p) {\n vec3 all = vec3(0.);\n ${lines.join('\n ')}\n return all;\n}`;
  });
  return functions.join('\n');
}
