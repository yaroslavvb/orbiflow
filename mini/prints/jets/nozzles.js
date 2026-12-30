// Every feature of a surface carries jets. A jet starts beside its feature and blows
// away from it, so a corner wears a flower and a cone a pinwheel. The numbers are those
// of the full app, but for the pinwheels and the corners.
import { identity } from '../../copies.js';
import { fold, homeOf } from '../../fold.js';
import { ORIGIN, TAU, clamp, compose, dot, flip, horo, minus, placeOf } from '../../math.js';
import { rotation, sum, unit } from '../../math.js';

// Whether a wall moves the inks or the clock, and whether one through a place does.
const moves = ([shift, delay, way]) => shift || delay || way < 0;
const splits = ({ walls }, tc, place) =>
  walls.some(({ normal }, i) => moves(tc.shifts[i]) && Math.abs(dot(normal, place)) < 1e-6);

function jetsOf(scene, tc, radius) {
  const { G, kind, cost, walls, vertices, features } = scene;
  const left = TAU / 4;
  const right = -left;
  const back = TAU / 2;
  const along = (frame, distance) => compose(frame, G.slide(distance));
  // From a frame of its feature a jet turns on the spot, steps out and then
  // turns its stream. Its own frame stands there and looks along the stream.
  function jet(from, turn, out, tilt = 0, more) {
    const frame = compose(from, rotation(turn), G.slide(out), rotation(tilt));
    return { frame, own: 0, radius, sway: 0.5, wander: 0, toMirror: [0, 0], ...more };
  }
  // Beside a mirror, along which the frame looks, a jet makes one stream with its image. For its ink, see
  // stream.js, it knows how far ahead of it and how far to its left the mirror is.
  function paired(from, ...rest) {
    const one = jet(from, ...rest);
    const over = G.about(compose(G.inverse(one.frame), from), flip(1, -1)); // to the image, as the jet sees it
    return { ...one, toMirror: G.middle([ORIGIN, placeOf(over)]).slice(0, 2) };
  }
  // Six radii between the streams about a point leave room for the fluid to come back.
  function apart(r, angle) {
    const out = (3 * r) / Math.sin(angle);
    return kind === 'H' ? Math.asinh(out) : out;
  }

  // The streams about a cone are tilted, so that it wears a pinwheel. Their whirl grows with
  // the square of their number, and a strong one would swallow its own ink.
  function cone({ home, order }, i) {
    const wedge = TAU / 2 / order;
    const turn = (i % 2 ? 0.75 : 0.25) * wedge;
    return [jet(home, turn, apart(radius, wedge), 3.6 / order ** 2, { sway: 0.4, wander: 0.25 })];
  }
  // Stand beside a mirror, and make one stream with the image there. A mirror that moves the clock or the
  // inks would split the two. Between two of those keep to the middle. On a sphere the four petals of a
  // right angle would close into two, so spread them. The streams about a corner of high order are thinner.
  function corner({ home, order }) {
    const point = placeOf(home);
    const wedge = TAU / 2 / order;
    const vertex = vertices.find((v) => G.dist(v, point) < 1e-3);
    const [a, b] = ['from', 'to'].map((end) => walls.findIndex((w) => w[end] === vertex));
    const beside = [a, b].find((wall) => !moves(tc.shifts[wall]));
    const alone = beside == null;
    // The cell lies to the left of the first mirror and to the right of the
    // second. Look along one from its normal, for it may never end.
    const look = ({ normal }, turn) => G.frame(point, sum(point, G.dual(normal)), turn);
    const mirror = beside === b ? compose(look(walls[b], right), flip(1, -1)) : look(walls[a], left);
    const spread = kind === 'S' && order === 2;
    const share = alone ? 0.5 : spread ? 0.44 : 0.25;
    const r = radius * clamp(3.2 / order, 0.45, 1);
    const sway = Math.min(0.55, 0.42 * wedge + 0.12);
    const out = apart(r, (1 - share) * wedge);
    const stand = alone || spread ? jet : paired;
    return [stand(mirror, share * wedge, out, alone ? 0 : 0.2, { radius: r, sway })];
  }
  const cusp = ({ home }) => [jet(home, right, 0.25, 0.6), jet(compose(home, horo(0.5)), left, 0.12, 0.35)];
  function idealCorner({ home }) {
    const middle = compose(home, horo(0.25));
    const sway = 0.3;
    return [jet(middle, left, 0, back, { sway }), jet(middle, left, 0.3, 0, { sway })];
  }
  // On a sphere the frame of a line looks to its pole, and the line is an
  // equator. Elsewhere it is as long as its cut.
  function line({ home, kind: type, length = TAU }) {
    const line = kind === 'S' ? compose(home, rotation(left)) : home;
    const stand = type === 'mirror' && !splits(scene, tc, placeOf(home)) ? paired : jet;
    if (features.length > 1)
      return [stand(line, left, 1.3 * radius, 0, { sway: type === 'mirror' ? 0.75 : 0.55 })];
    return [0, 1, 2].map((own) => stand(along(line, (own * length) / 3), left, 1.6 * radius, 0.55, { own }));
  }
  const port = ({ home, length }) => [jet(along(home, 0.14 * length), left, 0.75, 0.35)];
  const round = ({ home, length }) => [jet(along(home, 0.2 * length), right, 0.64, 0.42)];
  // The two funnels of a tube share its waist. Their jets take turns along it,
  // away from cones and walls.
  const funnel = ({ home, length }, i) =>
    cost === 2
      ? [jet(along(home, (i % 2 ? 0.7 : 0.23) * length), left, 0.5 * radius, 0.4)]
      : [jet(home, left, 0.5 * radius, 0.4), jet(along(home, length / 2), right, 0.5 * radius, -0.4)];
  // From the end of a strip the stream goes in over the rim, and from that of a rosette off a ring.
  const end = ({ home, ring, tilt }) =>
    ring?.map((angle) => jet(home, angle, 1, back + tilt)) ?? [jet(home, left, 2.2 * radius, 0.3)];
  // A bare surface has no point to blow from.
  function free({ home }) {
    const out = kind === 'S' ? [0.6, 1.5, 0.6, 1.5] : [0.6, 0.6];
    return out.map((d, own) => jet(home, 0.4 + (own * TAU) / out.length, d, 1.75, { own }));
  }

  const rules = { cone, corner, mirror: line, cross: line, port, round, funnel, end, free };
  const ideal = { cone: cusp, corner: idealCorner };
  return features.flatMap((feature, i) => {
    const rule = (feature.order === Infinity ? ideal : rules)[feature.kind];
    return rule(feature, i).map((nozzle) => ({ feature, ...nozzle }));
  });
}

export function nozzles(scene, tc) {
  const { G, kind, cost, features, span, project } = scene;
  // The jets of a hyperbolic surface share its area, and the flares of its
  // funnels. A tube has no area of its own. Streams look about equally fast on
  // small and large surfaces.
  const area = TAU * Math.abs(cost - 2) + 2.8 * features.filter((f) => f.kind === 'funnel').length;
  const radius = {
    H: cost === 2 ? 0.1 : clamp(0.056 * Math.sqrt(area / jetsOf(scene, tc, 0).length), 0.012, 0.13),
    E: 0.056,
    S: Math.min(0.052 * Math.sqrt(scene.area), 0.092),
  }[kind];
  const pace = { H: Math.min(1.85, (0.0477 / radius) ** 0.82), E: 1, S: Math.sqrt(0.0337 / radius) }[kind];
  const speed = 28 * radius * pace;
  // A push narrower than a hundredth of the cell or so would fall between the
  // texels of the flow, so widen the jet. The usual radius is that of a jet with room.
  const jets = jetsOf(scene, tc, radius).map((jet, rhythm) => {
    const [x, y] = project(placeOf(homeOf(scene, jet.frame)));
    const fine = (span[0] + span[1]) / 240 / (1 + (G.curvature * (x * x + y * y)) / 4);
    const wide = clamp(fine, jet.radius, 2.2 * jet.radius);
    const push = speed ** 2 / (2 * jet.radius);
    return { ...jet, rhythm, radius: wide, usual: radius, push, toMirror: unit(jet.toMirror, wide) };
  });
  // The streams about a cone or a corner leave its point still. So there is a light, a jet without a push,
  // in their rhythm. A wall there that moves the clock or an ink would split it.
  const light = { radius: 1.1 * radius, push: 0, toMirror: [0, 0] };
  const lights = jets
    .filter(({ feature: { order, home } }) => isFinite(order) && !splits(scene, tc, placeOf(home)))
    .map((jet) => ({ ...jet, ...light, frame: jet.feature.home }));
  return [...jets, ...lights];
}

// Every copy of a jet within reach of the cell, with a place and a direction in the
// disc. No two stand in one place, for of those of a light one is enough.
export function imagesOf(scene, tc, { frame, radius }) {
  const { G, walls, project } = scene;
  const reach = G.sine(4.5 * radius); // as far as a texel or a walk over the wall looks
  const copies = [homeOf(scene, frame)];
  for (const copy of copies)
    for (const { inward } of copies.length < 60 ? walls : []) {
      const next = compose(inward, copy);
      if (walls.some((w) => dot(w.normal, placeOf(next)) > reach)) continue;
      if (!copies.some((M) => G.dist(placeOf(M), placeOf(next)) < radius / 2)) copies.push(next);
    }
  return copies.map((M) => {
    const at = project(placeOf(M));
    const ahead = unit(minus(project(placeOf(compose(M, G.slide(1e-3)))), at));
    const { copy } = fold(scene, tc, { matrix: M, copy: identity });
    return { place: [...at, ...ahead], copy: copy.with(3, G.hand(M)) };
  });
}
