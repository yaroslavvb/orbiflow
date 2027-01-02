// Smooth ornament: colors read off a function that has the symmetry of the plane's group, with crisp level lines.
export const designs = [
  {
    // F = ℘³ on the lattice of hexagons, scaled to 1 at M. It has a pole of order 6 at V and a zero of order 3 at C, and a
    // turn of six about V leaves it as it is. Lines where arg F + s·log|F| stands still are spirals that leave V six at a
    // time and run into C three at a time. F is analytic, so a pixel's share of a band is known exactly.
    id: 'flow-maelstrom', name: 'Maelstrom', plane: 6, group: '632',
    says: 'Marbled ribbons spiral out of every big whirlpool and into the small ones; count the arms at each.',
    glsl: `
  // How much of a pixel of width w lies in the band |u| < half, where u counts bands.
  float mael_in(float u, float half_, float w) { return clamp((half_-abs(u))/w+.5,0.,1.); }
  vec2 mael_mul(vec2 a, vec2 b) { return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
  vec3 design(vec2 p, float px) {
    vec2 z = cellAt(p);
    float r = length(z);
    if (r < 2e-3) { z = vec2(2e-3,0.); r = 2e-3; }
    // ℘ = P(w)/z², w = 29.3152·z⁶: five terms are enough as far as the corner of the cell
    vec2 z2 = mael_mul(z,z), w = 29.3152*mael_mul(z2,mael_mul(z2,z2)), P = vec2(8e-6,0.);
    P = mael_mul(w,P)+vec2(1.8705e-4,0.);
    P = mael_mul(w,P)+vec2(1./247.,0.);
    P = mael_mul(w,P)+vec2(1./13.,0.);
    P = mael_mul(w,P)+vec2(1.,0.);
    P = mael_mul(w,P)+vec2(1.,0.);
    float size = max(length(P),1e-5);
    float high = 3.*log(size)-6.*log(r)-5.32401, turn = 3.*atan(P.y,P.x)-6.*atan(z.y,z.x);
    vec2 F = exp(min(high,40.))*vec2(cos(turn),sin(turn));
    float steep = 85.95*sqrt(length(F-vec2(1.,0.)))*r*r/size; // |d log F / dz|
    const float S = 1.4;
    float u = (turn+S*high)/TAU_+.5, du = max(1e-5,px*steep*sqrt(1.+S*S)/TAU_);
    u -= floor(u+.5);
    float t = tanh(high/4.), a = .25-.15*t, b = a+.085;
    vec3 ground = day == 1 ? hex(0xf6ecd6) : hex(0x101b33), ribbon = day == 1 ? hex(0x17305a) : hex(0xf2e4c4);
    vec3 seam = day == 1 ? hex(0xe0662f) : hex(0xe8743b), eye = day == 1 ? hex(0xe0662f) : hex(0xe8743b);
    vec3 c = mix(mix(ground,seam,mael_in(u,b,du)),ribbon,mael_in(u,a,du));
    vec3 mean = mix(mix(ground,seam,2.*b),ribbon,2.*a);
    c = mix(c,mean,smoothstep(.5,1.,du));
    // The eyes: a disc at V and one at C, each in a collar
    float d = max(1e-6,px*steep), v = (10.2-high)/d, k = (high+4.6)/d;
    c = mix(c,ribbon,clamp(.5-v,0.,1.)); c = mix(c,eye,clamp(.5-v-1.6/d,0.,1.));
    c = mix(c,ribbon,clamp(.5-k,0.,1.));
    return mix(c,mix(mix(ground,seam,.67),ribbon,.5),far(px,.35));
  }`,
  },
  {
    // F = ℘² on the lattice of squares, scaled to 1 at M: a pole of order 4 at V, a zero of order 4 at C. Lines where
    // arg F + s·log|F| stands still wind one way, those of arg F − s·log|F| the other, and a mirror swaps the two. Bands of
    // both kinds, laid over each other like two sheets of glass, leave petals.
    id: 'flow-dahlia', name: 'Dahlia', plane: 4, group: '*442',
    says: 'Left and right spirals of tinted glass cross, and their overlaps are petals: each flower counts its turn.',
    glsl: `
  float dahl_in(float u, float half_, float w) { u -= floor(u+.5); return clamp((half_-abs(u))/w+.5,0.,1.); }
  vec2 dahl_mul(vec2 a, vec2 b) { return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x); }
  vec3 design(vec2 p, float px) {
    // ℘(z+C) is −1/℘(z) in this scale, so the nearer of V and C is enough
    vec2 z = cellAt(p), other = cellAt(p-.5);
    float side = 1.;
    if (dot(other,other) < dot(z,z)) { z = other; side = -1.; }
    float r = length(z);
    if (r < 2e-3) { z = vec2(2e-3,0.); r = 2e-3; }
    // z²℘ = P(w), w = 9.45364·z⁴
    vec2 z2 = dahl_mul(z,z), w = 9.45364*dahl_mul(z2,z2), P = vec2(1.289e-4,0.);
    P = dahl_mul(w,P)+vec2(1.00553e-3,0.);
    P = dahl_mul(w,P)+vec2(7.5414e-3,0.);
    P = dahl_mul(w,P)+vec2(2./39.,0.);
    P = dahl_mul(w,P)+vec2(1./3.,0.);
    P = dahl_mul(w,P)+vec2(1.,0.);
    P = dahl_mul(w,P)+vec2(1.,0.);
    float size = length(P), high = 2.*log(size)-4.*log(r)-3.85589, turn = 2.*atan(P.y,P.x)-4.*atan(z.y,z.x);
    vec2 F = exp(min(high,40.))*vec2(cos(turn),sin(turn));
    float steep = 27.5008*sqrt(length(F-vec2(1.,0.))/size)*r; // |d log F / dz|
    high *= side; turn *= side;
    const float S = .7;
    float du = max(1e-5,px*steep*sqrt(1.+S*S)/TAU_), h = .3+.12*tanh(high/4.);
    float u = dahl_in((turn+S*high)/TAU_+.5,h,du), v = dahl_in((turn-S*high)/TAU_+.5,h,du);
    u = mix(u,2.*h,smoothstep(.5,1.,du)); v = mix(v,2.*h,smoothstep(.5,1.,du));
    vec3 none = day == 1 ? hex(0xf6ecd6) : hex(0x0f1d35), one = day == 1 ? hex(0x14545f) : hex(0x2a8c96);
    vec3 both = day == 1 ? hex(0xf0a32c) : hex(0xf6c65b);
    vec3 c = mix(mix(none,one,u+v-2.*u*v),both,u*v);
    // The eyes
    float d = max(1e-6,px*steep);
    c = mix(c,one,clamp(.5-(5.6-high)/d,0.,1.));
    c = mix(c,one,clamp(.5-(high+5.6)/d,0.,1.));
    return mix(c,mix(mix(none,one,.48),both,.36),far(px,.35));
  }`,
  },
];
