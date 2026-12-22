import { samples } from './camera.js';
import { domain, tile } from './domain.js';

// Paint the disc by reflecting each pixel into the simulated tile.
export function display(gpu, scene, dye) {
  const blur = gpu.pass(`
    uniform sampler2D ink;
    uniform vec2 axis;
    void main() {
      vec3 sum = vec3(0);
      float weight = 0.0;
      for (int i = -12; i <= 12; i++) {
        float x = float(i);
        float w = exp(-x*x / 56.0);
        sum += w * texture(ink, uv + axis * x).rgb;
        weight += w;
      }
      result = vec4(sum / weight, 1);
    }`);
  const horizontal = gpu.field(dye.size), glow = gpu.field(dye.size);

  const textures = { ...tile(scene), dye, glow };
  const disc = `${domain}
    uniform sampler2D dye, glow;
    uniform vec2 size;`;
  const paint = `
      vec2 pixel = vec2(uv.x, 1.0 - uv.y) * size;
      vec2 z = (pixel - center) * vec2(1, -1) / radius;
      float edge = radius * (1.0 - length(z));
      vec3 background = vec3(19, 19, 23) / 255.0;
      result = vec4(background, 1);
      if (edge <= 0.0) return;

      mat2 back;
      vec2 p = fold(matrix * lift(z), back);
      vec4 ink = texture(dye, p);
      vec3 color = ink.rgb * 1.15 + texture(glow, p).rgb * 0.32;
      float light = dot(ink.rgb, vec3(0.30, 0.59, 0.11));
      vec3 normal = normalize(vec3(-18.0 * dFdx(light), 18.0 * dFdy(light), 1));
      float shine = pow(max(0.0, dot(normal, normalize(vec3(0.39, 0.56, 0.73)))), 18.0);
      color += 0.18 * ink.a * shine;
      result = vec4(mix(vec3(0.32, 0.38, 0.37), color, smoothstep(0.3, 1.5, edge)), 1);`;
  const sharp = gpu.pass(`${disc}
    uniform vec2 center;
    uniform float radius;
    uniform mat3 matrix;

    void main() { ${paint} }`, textures);

  // The shutter integrates light (approximately colour squared) at one pixel.
  const exposed = gpu.pass(`${disc}
    uniform vec3 lens[${samples}], rows[3 * ${samples}];
    void shade(mat3 matrix, vec2 center, float radius) { ${paint} }
    void main() {
      vec3 light = vec3(0);
      for (int i = 0; i < ${samples}; i++) {
        mat3 matrix = transpose(mat3(rows[3*i], rows[3*i+1], rows[3*i+2]));
        shade(matrix, lens[i].xy, lens[i].z);
        vec3 color = clamp(result.rgb, 0.0, 1.0);
        light += color * color;
      }
      result = vec4(sqrt(light / float(${samples})), 1);
    }`, textures);

  // These depend only on the dye. Pan, zoom and pause reuse the same glow.
  function refresh() {
    gpu.filter(dye);
    blur(horizontal, { ink: dye, axis: [1 / dye.size, 0] });
    blur(glow, { ink: horizontal, axis: [0, 1 / dye.size] });
  }
  function draw(views) {
    if (views.length === 1) return sharp(null, views[0]);
    exposed(null, {
      size: views[0].size,
      lens: views.flatMap(v => [...v.center, v.radius]),
      rows: views.flatMap(v => v.matrix.flat()),
    });
  }
  return { refresh, draw };
}
