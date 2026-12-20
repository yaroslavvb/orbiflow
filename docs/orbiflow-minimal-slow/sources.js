// A jet pushes the flow and paints it. A well only paints. Both use the
// same clock, measured in turns, so changing the period keeps them together.
import { boost, multiply, rotation, transform } from './geometry.js';

const azure = [[0.05, 0.47, 0.95], [0.20, 0.78, 1.00]];
const vermilion = [[0.98, 0.30, 0.10], [1.00, 0.62, 0.16]];
const black = [0, 0, 0], white = [1, 1, 1];
const corners = [
  { order: 6, heading: Math.PI / 2, side: 1 },
  { order: 4, heading: -Math.PI / 2, side: -1 },
  { order: 2, heading: -Math.PI / 3, side: 1 },
];

const baseRadius = 0.056 * Math.sqrt(Math.PI / 36); // triangle area per corner
const speed = 28 * 1.85 * baseRadius;
const stagger = (Math.sqrt(5) - 1) / 2;
const turn = 2 * Math.PI;
const fraction = x => x - Math.floor(x);
const mix = (a, b, t) => a.map((v, i) => v + t * (b[i] - v));

function smooth(x) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

// Place the nozzle just inside its corner, then tilt it towards the interior.
function nozzle(vertex, { order, heading, side }) {
  const wedge = Math.PI / order;
  const radius = baseRadius * Math.min(1, 3.2 / order);
  const offset = 3 * Math.sinh(radius) / Math.sin(0.75 * wedge);
  const step = boost([offset, 0, Math.hypot(1, offset)]);
  const aim = rotation(heading + side * 0.25 * wedge);
  const frame = [boost(vertex), aim, step, rotation(side * 0.2)].reduce(multiply);
  return { frame, radius, sway: Math.min(0.55, 0.42 * wedge + 0.12) };
}

function jet(site, phase, dt, live) {
  const { point, axes, radius, sway, index, ink } = site;
  const pulse = fraction(phase + stagger * index);
  const flash = pulse < 0.07 ? smooth(pulse / 0.07) : Math.exp((0.07 - pulse) / 0.2);
  const dark = smooth((pulse - 0.46) / 0.04) * smooth((0.94 - pulse) / 0.04);
  const wave = 0.58 + 1.05 * flash + 0.18 * dark;
  const angle = sway * Math.sin(turn * phase + 2.4 * index);
  const push = speed ** 2 * dt * wave * live / (2 * radius);
  const direction = transform(axes, [Math.cos(angle), Math.sin(angle), 0]);
  const velocity = [push * direction[0], push * direction[1]];

  const band = 1 - Math.abs(2 * fraction(5 * phase + 0.185 * index) - 1);
  const tint = mix(...ink, smooth((band - 0.3) / 0.4));
  const color = dark ? mix(tint, black, dark) : mix(tint, white, 0.6 * flash ** 2);
  const width = dark ? 0.84 + 0.26 * dark : 0.8 + 0.45 * flash;
  const dyeRadius = radius * (0.34 + 0.66 * live) * width;
  return { point, velocity, radius, dyeRadius, color, amount: 1.5 };
}

function well({ point, inks, index }, phase, live) {
  // A well on the dividing mirror receives both colours at the same point.
  // Split the cycle into one interval per arrival, keeping total duty fixed.
  const lead = stagger * index + 0.31;
  // Roundoff at a pulse boundary must put both half-cycle copies on the same side.
  const arrival = inks.length * fraction(phase + lead + 1e-12);
  const ink = inks[Math.floor(arrival)];
  const pulse = fraction(arrival);
  const bright = pulse < 0.16;
  const dark = pulse >= 0.46 && pulse < 0.88;
  const tint = mix(...ink, 0.5 + 0.5 * Math.sin(turn * (pulse - lead) + 1.3 * index));
  const color = bright ? mix(tint, white, 0.54 * (1 - pulse / 0.16)) : black;
  const radius = baseRadius * 1.5 * (0.2 + 0.8 * live);
  const amount = live && (bright || dark) ? 0.14 : 0;
  return { point, velocity: [0, 0], radius, dyeRadius: radius, hard: true, color, amount };
}

export function sources(scene) {
  const jets = [], wells = [];
  const views = [scene.matrix, multiply(scene.partner, scene.matrix)];
  const palette = [azure, vermilion];
  corners.forEach((corner, index) => {
    const vertex = scene.vertices[index];
    const { frame, radius, sway } = nozzle(vertex, corner);
    views.forEach((view, copy) => {
      const pose = multiply(view, frame);
      const point = transform(pose, [0, 0, 1]);
      const [x, y, z] = point;
      // Bring the nozzle back to the origin to read its local tangent axes.
      const axes = multiply(boost([-x, -y, z]), pose);
      const delay = copy / 2;
      const ink = palette[copy];
      jets.push({ point, axes, radius, sway, index, ink, delay });

      if (index === 0) wells.push({ point: transform(view, vertex), inks: [ink], index, delay });
      else if (copy === 0) wells.push({ point: transform(view, vertex), inks: palette, index, delay });
    });
  });

  return function sample(time, dt) {
    const live = smooth(time / 0.8);
    const phase = time / scene.period;
    return [
      ...jets.map(site => jet(site, phase - site.delay, dt, live)),
      ...wells.map(site => well(site, phase - site.delay, live)),
    ];
  };
}
