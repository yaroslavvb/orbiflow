// What stands for the generators on the picture: the cones, corners and cusps of the cell,
// its mirrors, the axes of its slides and glides, and the waists of its funnels. Each has
// the number of its generator, or 0. A place has two coordinates in the frame of a mark, one
// along its line or its first corner, and one across.
import { homeOf } from '../fold.js';
import { TAU, apply, clamp, mul, near, rows, sum, times, unit } from '../math.js';
import { axisFrame } from './paths.js';

// A wall has the number of its generator, also where it is a copy of one, as in the word
// b a b⁻¹.
function numbersOf({ walls, generators, group }) {
  const undoes = (a, b) => a === -b || (a === b && generators[Math.abs(a) - 1].what.order === 2);
  const core = (word) => (word.length > 2 && undoes(word[0], word.at(-1)) ? core(word.slice(1, -1)) : word);
  return walls.map((_, i) => {
    const [letter, ...rest] = core(group.wallWords[i]);
    return rest.length ? 0 : Math.abs(letter);
  });
}

// A line as often as it runs through the cell, or so near by that its glow does. Go along
// it by one step of its motion, from dart to dart. The frame of each copy stands at one.
const sameLine = (a, b) => near(a.across, b.across) || near(a.across, times(-1, b.across));
const spacing = { S: 0.25, E: 0.5, H: 0.5 };
const glow = 0.05;
const pieces = 10;
function strandsOf(scene, frame, length) {
  const { G, kind } = scene;
  const count = Math.max(1, Math.round(length / spacing[kind]));
  const every = length / count;
  const beside = [0, glow, -glow].map((d) => G.polar(d, TAU / 4));
  const strands = [];
  let view = homeOf(scene, frame);
  for (let i = 0; i < count * pieces; i++) {
    const back = G.slide((-(i % pieces) * every) / pieces);
    for (const point of beside) {
      const [along, across] = rows(G.inverse(mul(homeOf(scene, view, point), back)));
      if (!strands.some((s) => sameLine(s, { across }))) strands.push({ along, across, every });
    }
    view = homeOf(scene, mul(view, G.slide(every / pieces)));
  }
  return strands;
}

// A turn has a mark at its center, and so has the corner of two mirrors, where the mark has
// one of its own corners on a mirror.
function pointsOf({ G, walls }, numbers) {
  const points = [];
  function mark(at, frame, order, number) {
    const [along, across] = rows(G.inverse(frame));
    if (!points.some((p) => near(p.at, at))) points.push({ at, along, across, order, number });
  }
  walls.forEach(({ what: { type, center, order }, normal, to }, i) => {
    if (type === 'turn') mark(center, G.lift(center), order, numbers[i]);
    const next = walls.find((w) => to && w.from === to);
    if (type !== 'mirror' || next?.what.type !== 'mirror' || to.ideal) return;
    const angle = Math.acos(clamp(-G.form(normal, next.normal), -1, 1));
    mark(to, G.frame(to, sum(to, G.dual(normal)), TAU / 4), Math.round(Math.PI / angle), 0);
  });
  return points;
}

// A cusp is a direction.
function cuspsOf({ vertices, generators }) {
  return vertices
    .filter((v) => v.ideal)
    .map((v) => {
      const [x, y] = unit(v.slice(0, 2));
      return [x, y, generators.findIndex(({ what: { at } }) => at && near(at, [x, y, 1])) + 1];
    });
}

export function marksOf(scene) {
  const { G, sig, walls, vertices, generators, features } = scene;
  const numbers = numbersOf(scene);
  const lines = [];
  walls.forEach(({ what, normal }, i) => {
    if (what.type === 'mirror')
      lines.push({ along: [0, 0, 0], across: normal, every: 0, number: numbers[i] });
  });
  // A slide that runs along a mirror has its number with a minus, and shows when it is lit.
  function draw(frame, length, number = 0, flip = false) {
    for (const { along, across, every } of strandsOf(scene, frame, length)) {
      const there = lines.find((line) => sameLine(line, { across }));
      if (there && (there.every || !number)) continue;
      lines.push({ along, across, every: flip ? -every : every, number: there ? -number : number });
    }
  }
  // Every parallel to the axis of a flat slide is another axis. Take the sides of a torus,
  // and halfway between the mirrors of **.
  const middle = G.norm(vertices.reduce(sum, [0, 0, 0]));
  function axesOf(generator) {
    const { matrix, what } = generator;
    if (G.curvature || what.flip) return [axisFrame(scene, generator)];
    return (sig === 'o' ? vertices : [middle]).map((p) => G.frame(p, apply(matrix, p)));
  }
  generators.forEach((generator, i) => {
    const { type, length, angle, flip } = generator.what;
    if (!['slide', 'glide', 'roto'].includes(type)) return;
    for (const axis of axesOf(generator)) draw(axis, length ?? Math.abs(angle), i + 1, flip);
  });
  for (const { kind, frame, length } of features)
    if (['funnel', 'halfFunnel'].includes(kind)) draw(frame, length);
  return { points: pointsOf(scene, numbers), cusps: cuspsOf(scene), lines };
}
