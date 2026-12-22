// The parameterized viewer uses the same projection, stirring and advection.
export const projection = `vec2 fluxX(vec2 p) { return aspect.x * (flux(p+dx) - flux(p-dx)); }
vec2 fluxY(vec2 p) { return aspect.y * (flux(p+dy) - flux(p-dy)); }
float spin(vec2 p) { return 0.5 * (fluxX(p).y - fluxY(p).x) / (scale(p) * scale(p)); }
float spread(vec2 p) { return 0.5 * (fluxX(p).x + fluxY(p).y); }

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
