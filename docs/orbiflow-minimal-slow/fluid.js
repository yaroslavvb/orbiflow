// Each function below is an equation for one grid point in the home tile.
// Velocity is in local orthonormal axes. A disc displacement therefore
// divides by the hyperbolic scale, then by the width of the grid.
import { domain, images, tile } from './domain.js';

const maxImages = 48;
const equations = `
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
float spin(vec2 p) {
  float x = aspect.x * (flux(p+dx).y - flux(p-dx).y);
  float y = aspect.y * (flux(p+dy).x - flux(p-dy).x);
  return 0.5 * (x-y) / (scale(p) * scale(p));
}
float spread(vec2 p) {
  float x = aspect.x * (flux(p+dx).x - flux(p-dx).x);
  float y = aspect.y * (flux(p+dy).y - flux(p-dy).y);
  return 0.5 * (x+y);
}
float strength(vec2 p) { return abs(texture(curl, p).r); }
vec2 stir(vec2 p) {
  vec2 gradient = aspect * vec2(strength(p+dx) - strength(p-dx), strength(p+dy) - strength(p-dy));
  vec2 tangent = vec2(gradient.y, -gradient.x) / max(1e-6, length(gradient));
  vec2 swirl = 3.75 * dt * texture(curl, p).r * tangent;
  vec2 mean = 0.25 * (flow(p+dx) + flow(p-dx) + flow(p+dy) + flow(p-dy));
  return mix(flow(p) + swirl, mean, 0.073);
}

float head(vec2 p) { return texture(pressure, p).r; }
float jacobi(vec2 p) {
  vec2 weights = aspect * aspect;
  vec2 neighbours = vec2(head(p+dx) + head(p-dx), head(p+dy) + head(p-dy));
  float rhs = retain * dot(weights, neighbours) - texture(divergence, p).r;
  return mix(retain * head(p), rhs / (2.0 * (weights.x + weights.y)), 0.85);
}
vec2 subtractGradient(vec2 p) {
  vec2 slope = vec2(head(p+dx) - head(p-dx), head(p+dy) - head(p-dy));
  return flow(p) - 0.5 * aspect * slope / scale(p);
}

// MacCormack advection. Trace the predicted dye back to estimate the error,
// then limit the correction to colours present in the original four texels.
vec4 correct(vec2 p) {
  vec2 d = drift(p);
  vec4 error = texture(dye, p) - texture(prediction, p+d);
  vec4 corrected = texture(prediction, p) + 0.5 * error;
  vec2 size = vec2(textureSize(dye, 0));
  vec2 cell = floor((p-d) * size - 0.5);
  vec4 lo = vec4(1), hi = vec4(0);
  for (int i = 0; i < 4; i++) {
    vec2 offset = vec2(i % 2, i / 2) + 0.5;
    vec4 color = texture(dye, (cell + offset) / size);
    lo = min(lo, color);
    hi = max(hi, color);
  }
  return 0.9955 * clamp(corrected, lo, hi);
}`;

function brush(packets, walls, cell) {
  const copies = packets.flatMap(packet => images(packet, walls));
  if (copies.length > maxImages) throw new Error('Too many source images for the paint shader.');
  return {
    count: copies.length,
    sites: copies.flatMap(s => [...s.point, Math.max(s.radius, 1.15 * cell * (1 + s.point[2]))]),
    pushes: copies.flatMap(s => [...s.velocity, s.dyeRadius, Number(!!s.hard)]),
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

  // Every pass writes reflected neighbours. Vectors turn with the mirror.
  // Curl changes sign on reflection. Scalars and colours are unchanged.
  const equation = expr => gpu.pass(`${domain}${equations}
    void main() {
      mat2 back;
      vec2 p = fold(lift(disc(uv)), back);
      result = ${expr};
    }`, grid);
  const vector = expr => equation(`vec4(back * (${expr}), 0, 0)`);

  const force = vector('inject(p, false).xy');
  const color = equation('inject(p, true)');
  const hold = vector('hold(p)');
  const spin = equation('vec4(determinant(back) * spin(p))');
  const confine = vector('stir(p)');
  const spread = equation('vec4(spread(p))');
  const relax = equation('vec4(jacobi(p))');
  const project = vector('subtractGradient(p)');
  const carry = vector('0.986 * flow(p - drift(p))');
  const predict = equation('texture(dye, p - drift(p))');
  const correct = equation('correct(p)');

  const flow = () => gpu.field(resolution);
  const working = flow(), velocity = flow();
  const curl = flow(), divergence = flow();
  let head = flow(), next = flow();
  const dye = gpu.field(dyeSize, { mipmaps: true });
  const painted = gpu.field(dyeSize), prediction = gpu.field(dyeSize);

  // Keep the actual velocity at every step for exactly half a period.
  const delay = period / (2 * dt);
  if (!Number.isInteger(delay) || delay < 1) throw new Error('Use a whole number of steps per half cycle.');
  const history = [];
  let forced = flow();

  function step(packets) {
    const ink = { velocity, dye, ...brush(packets, walls, meanWidth / resolution) };
    force(forced, ink);
    color(painted, ink);

    const past = history.length === delay ? history.shift() : null;
    hold(working, { velocity: forced, past: past ?? forced, pull: past ? 1 - Math.exp(-3 * dt) : 0 });
    history.push(forced);
    forced = past ?? flow();

    spin(curl, { velocity: working });
    confine(velocity, { velocity: working, curl });
    spread(divergence, { velocity });
    for (let i = 0; i < iterations; i++) {
      relax(next, { pressure: head, divergence, retain: i === 0 ? 0.8 : 1 });
      [head, next] = [next, head];
    }
    project(working, { velocity, pressure: head });
    carry(velocity, { velocity: working });
    predict(prediction, { velocity, dye: painted });
    correct(dye, { velocity, dye: painted, prediction });
  }
  return { step, dye };
}
