// Flowers of layered petals: one that turns like the shutter of a camera, and a lotus that is its own mirror image.
//
// A petal is a leaf about a spine in polar coordinates (r, angle): half as wide as wide*t*(1-t^4) at t = r/long, and its
// spine turns by `turn` from the heart to the tip. Everything about V ends before the border of its cell, and everything
// about C is a function of the place as seen from C with the turns of C, so no border cuts a shape.
const petal = (name) => `
  // How far outside a petal a place is, whose angle from the spine is a; and how far beside the spine.
  vec2 ${name}(float r, float a, float long_, float wide, float turn) {
    float t = r/long_, t4 = t*t*t*t, slant = r*turn/long_, side = r*a/sqrt(1.+slant*slant);
    if (t > 1.) return vec2(length(vec2(r-long_,r*a)),side);
    float e = r*abs(a)-wide*t*(1.-t4), de = abs(a)-sign(a)*slant-wide/long_*(1.-5.*t4);
    return vec2(e/sqrt(1.+de*de),side);
  }`;

export const designs = [
  {
    id: 'bloom-shutter', name: 'Shutter rose', plane: 6, group: '632',
    says: 'Roses whose petals each lie over the next, all one way round, like a closing shutter; three-bladed flowers turn in the gaps.',
    glsl: `${petal('blsPetal')}
  const float BLS_INK = .0065;
  // A ring of petals, each over the one before it. n of them go round, the first with its tip at the angle from.
  vec3 blsRing(vec3 col, vec2 q, float n, float from, float long_, float wide, float turn, vec3 lit, vec3 shade, vec3 ink, float px) {
    float r = length(q), step_ = TAU_/n, a = atan(q.y,q.x)-from+turn*(1.-r/long_), k = floor(a/step_+.5);
    a -= k*step_;
    float ink_ = min(BLS_INK,.06*r); // the outline thins toward the heart, as the petals do
    for (int j = -1; j < 2; j++) {
      vec2 d = blsPetal(r,a-float(j)*step_,long_,wide,turn);
      col = mix(col,ink,inside(d.x-ink_,px));
      col = mix(col,mix(lit,shade,inside(d.y,px)),inside(d.x+ink_,px));
    }
    return col;
  }
  vec3 design(vec2 p, float px) {
    bool lightOn = day == 1;
    vec3 ground = lightOn ? hex(0xfbeed3) : hex(0x2c1222), ink = lightOn ? hex(0x4a1230) : hex(0x180712);
    vec3 red = hex(0xe5573b), deep = hex(0xb32c3d), gold = hex(0xf9bd50), amber = hex(0xea8c2e), pale = hex(0xfde6b4), plum = hex(0x7d1f48);
    vec3 teal = lightOn ? hex(0x2f8586) : hex(0x3a9a96), dusk = lightOn ? hex(0x1c5a66) : hex(0x226a74);
    vec2 q = wedge(p), c = q-vec2(.5,.5/R3);
    vec3 col = ground;
    col = blsRing(col,c,3.,-.25*TAU_+.35,.272,.33,1.1,teal,dusk,ink,px);
    col = blsRing(col,q,6.,.1,.47,.38,1.2,red,deep,ink,px);
    col = blsRing(col,q,6.,.3,.29,.25,1.2,gold,amber,ink,px);
    col = blsRing(col,q,6.,.5,.13,.11,1.2,pale,plum,ink,px);
    // The heart of a flower at a cusp narrows without end.
    col = mix(col,hex(0x8a3a56),far(px,.4*length(q))*smoothstep(.13,.07,length(q)));
    return mix(col,lightOn ? hex(0x93594b) : hex(0x8b5949),far(px,.11));
  }`,
  },
  {
    id: 'bloom-lotus', name: 'Lotus court', plane: 4, group: '*442',
    says: 'Open lotus flowers set tip to tip, with a small blue flower wherever four of them leave a court between.',
    glsl: `${petal('bllPetal')}
  const float BLL_INK = .007;
  // A ring of straight petals with a paler heart in each, all at one height; only the nearest one can be met.
  vec3 bllRing(vec3 col, vec2 q, float n, float from, float long_, float wide, vec3 body, vec3 heart, vec3 ink, float px) {
    float r = length(q), step_ = TAU_/n, a = atan(q.y,q.x)-from;
    a -= step_*floor(a/step_+.5);
    float d = bllPetal(r,a,long_,wide,0.).x, ink_ = min(BLL_INK,.06*r); // the outline thins toward the heart
    col = mix(col,ink,inside(d-ink_,px)); col = mix(col,body,inside(d+ink_,px));
    return mix(col,heart,inside(bllPetal(r,a,long_*.8,wide*.45,0.).x,px));
  }
  vec3 design(vec2 p, float px) {
    bool lightOn = day == 1;
    vec3 ground = lightOn ? hex(0xfdf1db) : hex(0x26121f), ink = lightOn ? hex(0x5a1a33) : hex(0x180a13);
    vec3 rose = hex(0xd94a4a), blush = hex(0xf8ae92), gold = hex(0xf0a636), straw = hex(0xfcdf98), wine = hex(0x84234a);
    vec3 blue = lightOn ? hex(0x2b6c8c) : hex(0x3f8fb0), sky = hex(0xa9d6d6);
    vec2 q = wedge(p), c = q-.5;
    vec3 col = ground;
    col = bllRing(col,c,4.,0.,.355,.215,blue,sky,ink,px);
    col = bllRing(col,q,4.,.125*TAU_,.465,.47,wine,rose,ink,px);
    col = bllRing(col,q,4.,0.,.47,.42,rose,blush,ink,px);
    col = bllRing(col,q,8.,.0625*TAU_,.24,.17,gold,straw,ink,px);
    col = bllRing(col,q,8.,0.,.12,.08,wine,rose,ink,px);
    col = mix(col,hex(0xb03c4a),far(px,.4*length(q))*smoothstep(.12,.07,length(q)));
    float r = length(c);
    col = mix(col,ink,inside(r-.05,px)); col = mix(col,gold,inside(r-.037,px));
    return mix(col,lightOn ? hex(0xb47974) : hex(0x8f5b59),far(px,.12));
  }`,
  },
];
