import { domain } from './domain.js';

// Paint the disc by reflecting each pixel into the simulated tile.
export function display(gpu, canvas, scene, dye) {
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

  const picture = gpu.pass(`${domain}
    uniform sampler2D dye, glow;
    uniform vec2 size, center;
    uniform float radius;
    uniform mat3 matrix;

    void main() {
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
      result = vec4(mix(vec3(0.32, 0.38, 0.37), color, smoothstep(0.3, 1.5, edge)), 1);
    }`);

  return function draw(view) {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    const w = Math.round(width * devicePixelRatio), h = Math.round(height * devicePixelRatio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    // Near the rim a single pixel covers many dye samples. Average them
    // before sampling so tiny flowers fade into a band instead of flickering.
    gpu.filter(dye);
    blur(horizontal, { ink: dye, axis: [1 / dye.size, 0] });
    blur(glow, { ink: horizontal, axis: [0, 1 / dye.size] });
    const { low, span, walls } = scene;
    picture(null, { ...view, low, span, walls: walls.flat(), size: [width, height], dye, glow });
  };
}
