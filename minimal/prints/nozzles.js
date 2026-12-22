// Every feature of a surface carries jets. A jet starts beside its feature and
// blows away from it, so a corner wears a flower and a cone a pinwheel.
import { rebase } from '../geometry.js';
import {
  TAU,
  apply,
  clamp,
  compose,
  dot,
  flip,
  horo,
  minus,
  mul,
  near,
  rotation,
  sum,
  unit,
} from '../math.js';
import { recolors } from '../palette.js';

// The jets for a given radius of the nozzles.
function layout({ G, kind, cost, walls, features }, tc, radius) {
  const left = TAU / 4,
    right = -left,
    back = TAU / 2;
  const along = (frame, distance) => mul(frame, G.slide(distance));
  // From a frame of its feature a jet turns on the spot, steps out and then
  // turns its stream. Its own frame stands there and looks along the stream.
  function jet(from, turn, out, tilt = 0, more) {
    const frame = compose(from, rotation(turn), G.slide(out), rotation(tilt));
    return { frame, own: 0, radius, sway: 0.5, wander: 0, ...more };
  }
  // Six radii between the streams about a point leave room for the fluid to
  // come back. Those about a point of high order are thinner.
  const slim = (order) => radius * clamp(3.2 / order, 0.45, 1);
  function apart(r, angle) {
    const out = (3 * r) / Math.sin(angle);
    return kind === 'H' ? Math.asinh(out) : out;
  }

  function cone({ home, order }, i) {
    const wedge = TAU / 2 / order,
      r = slim(order),
      turn = (i % 2 ? 0.75 : 0.25) * wedge;
    return [jet(home, turn, apart(r, wedge), 0.9, { radius: r, sway: 0.4, wander: 0.25 })];
  }
  // Run along a mirror, so that a jet and its image are one plume. A mirror
  // that moves the clock or every ink would split it. Between two of those
  // keep to the middle. On a sphere the four petals of a right angle would
  // close into two, so spread them.
  function corner({ home, order }) {
    const point = apply(home, G.origin),
      wedge = TAU / 2 / order,
      r = slim(order);
    const [a, b] = ['from', 'to'].map((end) =>
      walls.findIndex((w) => w.what.type === 'mirror' && w[end] && G.dist(w[end], point) < 1e-3),
    );
    const splits = ({ time, reverse, perm }) => time || reverse || perm.every((v, ink) => v !== ink);
    const beside = [a, b].find((wall) => !splits(tc.walls[wall])),
      alone = beside == null;
    // The cell lies to the left of the first mirror and to the right of the
    // second. Look along one from its normal, for it may never end.
    const look = ({ normal: [x, y, z] }, turn) => G.frame(point, sum(point, [x, y, G.sgn * z]), turn);
    const mirror = beside === b ? mul(look(walls[b], right), flip(1, -1)) : look(walls[a], left);
    const share = alone ? 0.5 : kind === 'S' && order === 2 ? 0.44 : 0.25,
      sway = Math.min(0.55, 0.42 * wedge + 0.12);
    const out = apart(r, (1 - share) * wedge);
    return [jet(mirror, share * wedge, out, alone ? 0 : 0.2, { radius: r, sway, beside })];
  }
  const cusp = ({ home }) => [jet(home, right, 0.25, 0.6), jet(mul(home, horo(0.5)), left, 0.12, 0.35)];
  function idealCorner({ home }) {
    const middle = mul(home, horo(0.25)),
      sway = 0.3;
    return [jet(middle, left, 0, back, { sway }), jet(middle, left, 0.3, 0, { sway })];
  }
  // On a sphere the frame of a line looks to its pole, and the line is an
  // equator. Elsewhere it is as long as its cut.
  function line({ home, kind: type, length = TAU }) {
    const line = kind === 'S' ? mul(home, rotation(left)) : home,
      point = apply(home, G.origin);
    const beside = walls.findIndex((w) => w.what.type === 'mirror' && near(apply(w.matrix, point), point));
    if (features.length > 1)
      return [jet(line, left, 1.3 * radius, 0, { sway: type === 'mirror' ? 0.75 : 0.55, beside })];
    return [0, 1, 2].map((own) =>
      jet(along(line, (own * length) / 3), left, 1.6 * radius, 0.55, { own, beside }),
    );
  }
  const port = ({ home, length }) => [jet(along(home, 0.14 * length), left, 0.75, 0.35)];
  const round = ({ home, length }) => [jet(along(home, 0.2 * length), right, 0.64, 0.42)];
  // The two funnels of a tube share its waist. Their jets take turns along it,
  // away from cones and walls.
  const funnel = ({ home, length }, i) =>
    cost === 2
      ? [jet(along(home, (i % 2 ? 0.7 : 0.23) * length), left, 0.5 * radius, 0.4)]
      : [jet(home, left, 0.5 * radius, 0.4), jet(along(home, length / 2), right, 0.5 * radius, -0.4)];
  const halfFunnel = ({ home, length }) => [
    jet(along(home, length / 4), left, 0.5 * radius),
    jet(along(home, length / 4), right, 1.2 * radius, -0.3),
  ];
  // A bare surface has no point to blow from.
  function free({ home }) {
    const out = kind === 'S' ? [0.6, 1.5, 0.6, 1.5] : [0.6, 0.6];
    return out.map((d, own) => jet(home, 0.4 + (own * TAU) / out.length, d, 1.75, { own }));
  }

  const rules = { cone, corner, mirror: line, cross: line, port, round, funnel, halfFunnel, free },
    ideal = { cone: cusp, corner: idealCorner };
  return features.flatMap((feature, i) => {
    const rule = (feature.order === Infinity ? ideal : rules)[feature.kind];
    return rule(feature, i).map((nozzle) => ({ feature, ...nozzle }));
  });
}

export function nozzles(scene, tc) {
  const { G, kind, cost, walls, features, span, project } = scene;
  // The jets of a hyperbolic surface share its area, and the flares of its
  // funnels. A tube has no area of its own. Streams look about equally fast on
  // small and large surfaces.
  const flares = { funnel: 2.8, halfFunnel: 1.4 };
  const area = features.reduce((sum, f) => sum + (flares[f.kind] ?? 0), TAU * Math.abs(cost - 2));
  const radius = {
    H: cost === 2 ? 0.1 : clamp(0.056 * Math.sqrt(area / layout(scene, tc, 0).length), 0.012, 0.13),
    E: 0.056,
    S: Math.min(0.052 * Math.sqrt(area), 0.092),
  }[kind];
  const pace = { H: Math.min(1.85, (0.0477 / radius) ** 0.82), E: 1, S: Math.sqrt(0.0337 / radius) }[kind],
    speed = 28 * radius * pace;
  // A push narrower than a hundredth of the cell or so would fall between the
  // texels of the flow, so widen its nozzle.
  const jets = layout(scene, tc, radius).map((jet, rhythm) => {
    const [x, y] = project(apply(rebase(scene, null, { matrix: jet.frame }).matrix, G.origin)),
      least = (span[0] + span[1]) / 240 / (1 + (G.sgn * (x * x + y * y)) / 4);
    const wide = clamp(least, jet.radius, 2.2 * jet.radius);
    return { ...jet, rhythm, radius: wide, push: speed ** 2 / (2 * jet.radius) };
  });
  // The streams about a cone or a corner leave its point still. Unless a wall
  // there moves the clock or an ink, light it in their rhythm, without a push.
  const still = jets.filter(({ feature: { order, home } }) => {
    const depth = (wall) => Math.abs(dot(wall.normal, apply(home, G.origin)));
    const here = tc.walls.filter((_, i) => depth(walls[i]) < 1e-6);
    return isFinite(order) && !here.some((w) => w.time || w.reverse || recolors(w));
  });
  const lights = still.map((jet) => ({ ...jet, frame: jet.feature.home, radius: 1.1 * radius, push: 0 }));
  return [...jets, ...lights];
}

// Every copy of a jet within reach of the cell, as a place and a direction in
// the disc, with the action of the walls on the way. No two stand in one place
// but those of a light, which look nowhere, so that one of them is enough.
export function copiesOf(scene, tc, { frame, radius }) {
  const { G, walls, project } = scene,
    reach = G.polar(4.5 * radius, 0)[0]; // where the shader stops, at d² = 20 r²
  const point = (M) => apply(M, G.origin);
  const copies = [rebase(scene, null, { matrix: frame }).matrix];
  for (const copy of copies)
    for (const { matrix } of copies.length < 60 ? walls : []) {
      const next = mul(matrix, copy);
      if (walls.some((w) => dot(w.normal, point(next)) > reach)) continue;
      if (!copies.some((M) => G.dist(point(M), point(next)) < radius / 2)) copies.push(next);
    }
  return copies.map((M) => {
    const at = project(point(M)),
      ahead = unit(minus(project(apply(M, G.polar(1e-3, 0))), at));
    const { copy } = rebase(scene, tc, { matrix: M, copy: [0, 0, 1, 1] });
    return { place: [...at, ...ahead], action: [...copy.slice(0, 3), G.hand(M)] };
  });
}
