// A copy of the pattern, as four numbers that the camera and the shaders share: a
// shift of its inks in turns, a delay in periods, the direction of its time and its
// hand. A wall has the same four for one crossing.
export const identity = [0, 0, 1, 1];

// Those of a wall, by its motion and by what its word does to n inks and m ticks.
export const crossing = ({ what }, { shift, time, reverse }, { n, m }) => [
  shift / n,
  (reverse ? time : -time) / m,
  reverse ? -1 : 1,
  what.flip ? -1 : 1,
];

// What a wall does to a copy. The clock goes from the time of the viewer to that of the
// copy. In a shader turns and periods add up, and whatever reads them takes the rest.
export const act = (copy, w) => [
  (copy[0] + w[0]) % 1,
  (copy[1] * w[2] + w[1]) % 1,
  copy[2] * w[2],
  copy[3] * w[3],
];
export const copyGLSL = `
  const vec4 here = vec4(0.,0.,1.,1.);
  vec4 act(vec4 copy, vec4 w) { return vec4(copy.x+w.x,copy.y*w.z+w.y,copy.zw*w.zw); }
  // The remainder of a whole number. It is taken half way to the next one, for
  // some cards give mod(-21.,7.) as 7.
  float wrap(float x, float n) { return floor(mod(x+.5,n)); }
  uniform int paletteSize;
  int shifted(int ink, float shift) {
    float n = float(paletteSize);
    return int(wrap(float(ink)+shift*n,n));
  }`;
