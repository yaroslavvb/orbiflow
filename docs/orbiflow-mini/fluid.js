// Each function below is an equation for one grid point in the home tile.
// Velocity is in local orthonormal axes. A disc displacement therefore
// divides by the hyperbolic scale, then by the width of the grid.
import { domain, images, tile } from './domain.js';
import { projection } from './projection.js';

const maxImages = 48;
const equations = `
// Reflect vectors back to the requested tile. Scalars and dye are unchanged.
vec4 pack(vec2 v, mat2 back) { return vec4(back * v, 0, 0); }
vec4 pack(float s, mat2 back) { return vec4(s); }
vec4 pack(vec4 dye, mat2 back) { return dye; }

uniform sampler2D velocity, dye, pressure, divergence, curl, prediction, past;
uniform mat3 partner;
uniform float dt, pull, retain;
uniform vec2 dx, dy, aspect;

vec2 flow(vec2 p) { return texture(velocity, p).xy; }
vec2 flux(vec2 p) { return scale(p) * flow(p); }
vec2 drift(vec2 p) { return dt * flow(p) / (scale(p) * span); }

uniform int count;
uniform vec4 sites[${maxImages}], pushes[${maxImages}], paints[${maxImages}];

vec4 inject(vec2 p, bool ink) {
  vec3 q = lift(disc(p));
  vec4 value = ink ? texture(dye, p) : vec4(flow(p), 0, 0);
  for (int i = 0; i < count; i++) {
    vec4 s = sites[i], force = pushes[i], color = paints[i];
    float radius = ink ? force.z : s.w;
    float coshDist = s.z * q.z - dot(s.xy, q.xy);
    float r2 = 2.0 * max(0.0, coshDist - 1.0) / (radius * radius);
    if (ink) {
      float weight = force.w > 0.5 ? 1.0 - smoothstep(0.42, 1.0, r2) : exp(-r2);
      value = mix(value, vec4(color.rgb, 1), 1.0 - exp(-color.a * weight));
    } else {
      value.xy += exp(-r2) * force.xy;
    }
  }
  return value;
}

// The colour-exchanging mirror passes through the origin. Its derivative
// is the same reflection everywhere in this centred disc.
vec2 hold(vec2 p) {
  mat2 mirror = mat2(partner);
  vec2 there = grid(mirror * disc(p));
  return mix(flow(p), mirror * texture(past, there).xy, pull);
}

${projection}`;

function brush(copies, cell) {
  if (copies.length > maxImages) throw new Error('Too many source images for the paint shader.');
  return {
    count: copies.length,
    sites: copies.flatMap(s => [...s.point, Math.max(s.radius, 1.15 * cell * (1 + s.point[2]))]),
    pushes: copies.flatMap(s => s.velocity ? [...s.velocity, s.dyeRadius, 0] : [0, 0, s.radius, 1]),
    paints: copies.flatMap(s => [...s.color, s.amount]),
  };
}

export function fluid(gpu, scene, { resolution, dyeSize, iterations, dt }) {
  const { span, walls, partner, period } = scene;
  const meanWidth = (span[0] + span[1]) / 2;
  const grid = {
    ...tile(scene), partner, dt,
    dx: [1 / resolution, 0], dy: [0, 1 / resolution],
    aspect: span.map(width => meanWidth / width),
  };

  // Compile each formula once. All passes sample the same reflected tile.
  const passes = new Map();
  function write(target, formula, inputs) {
    if (!passes.has(formula)) {
      passes.set(formula, gpu.pass(`${domain}${equations}
        void main() {
          mat2 back;
          vec2 p = fold(lift(disc(uv)), back);
          result = pack(${formula}, back);
        }`, grid));
    }
    passes.get(formula)(target, inputs);
  }

  const flow = () => gpu.field(resolution);
  const velocity = flow(), scalar = flow(); // Curl gives way to divergence.
  let head = flow(), working = flow(); // The projection can reuse the old pressure grid.
  const dye = gpu.field(dyeSize, { mipmaps: true });
  const painted = gpu.field(dyeSize), prediction = gpu.field(dyeSize);

  // Keep the actual velocity at every step for exactly half a period.
  const delay = period / (2 * dt);
  if (!Number.isInteger(delay) || delay < 1) throw new Error('Use a whole number of steps per half cycle.');
  const history = [];
  let forced = flow();

  function step({ jets, wells }) {
    // A corner well sits on its own mirror image and only deposits dye.
    const nozzles = jets.flatMap(jet => images(jet, walls));
    const active = [...nozzles, ...wells.filter(well => well.amount > 0)];
    const ink = { velocity, dye, ...brush(active, meanWidth / resolution) };
    write(forced, 'inject(p, false).xy', { ...ink, count: nozzles.length });
    write(painted, 'inject(p, true)', ink);

    const past = history.length === delay ? history.shift() : null;
    const pull = past ? 1 - Math.exp(-3 * dt) : 0;
    write(working, 'hold(p)', { velocity: forced, past: past ?? forced, pull });
    history.push(forced);
    forced = past ?? flow();

    write(scalar, 'determinant(back) * spin(p)', { velocity: working });
    write(velocity, 'stir(p)', { velocity: working, curl: scalar });
    write(scalar, 'spread(p)', { velocity });
    for (let i = 0; i < iterations; i++) {
      write(working, 'jacobi(p)', { pressure: head, divergence: scalar, retain: i === 0 ? 0.8 : 1 });
      [head, working] = [working, head];
    }
    write(working, 'subtractGradient(p)', { velocity, pressure: head });
    write(velocity, '0.986 * flow(p - drift(p))', { velocity: working });
    write(prediction, 'texture(dye, p - drift(p))', { velocity, dye: painted });
    write(dye, 'correct(p)', { velocity, dye: painted, prediction });
  }
  return { step, dye };
}
