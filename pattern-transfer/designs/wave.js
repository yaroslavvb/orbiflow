// After the Japanese tomoe: comma swirls that count the turns.
export const designs = [
  {
    id: 'wave-tomoe',
    name: 'Comma swirls',
    plane: 6,
    group: '632',
    says: 'Touching crests of swirling commas: count the commas in one and you know the turn that the surface makes there.',
    glsl: `
  // How far outside the nearest of n commas in a crest of radius 1: a round head within, and a tail that runs out along the rim.
  float tomoeOut(vec2 q, float n, float mid, float head, float sweep) {
    float r = length(q), w = TAU_/n, a = atan(q.y,q.x), d = 9.;
    a -= w*floor(a/w);
    for (int j = 0; j < 5; j++) {
      float t = a+w*float(j), s = clamp(t/sweep,0.,1.), e = 1.-s;
      float wide = head*pow(e,1.35), x = min(1.,1.7*s), rise = x*(2.-x), at = mix(mid,.92-wide,rise);
      // How steeply the edge on this side of the tail climbs, so that it is as soft as the others.
      float thins = -1.35*head*pow(e,.35);
      float climb = 3.4*(1.-x)*(.92-wide-mid)-rise*thins+(r > at ? thins : -thins);
      if (t < sweep) d = min(d,(abs(r-at)-wide)/length(vec2(1.,climb/(sweep*max(r,.1))))+.03*s*s*s*s);
    }
    for (int j = 0; j < 2; j++) { float t = a-w*float(j); d = min(d,length(r*vec2(cos(t),sin(t))-vec2(mid,0.))-head); }
    return d;
  }
  vec3 design(vec2 p, float px) {
    vec2 v = wedge(p), c = v-vec2(.5,.5/R3), m = v-vec2(.5,0.), m2 = rot(v,-TAU_/6.)-vec2(.5,0.);
    if (dot(m2,m2) < dot(m,m)) m = m2;
    const float RV = .385, RM = .097, RC = .174; // (circles that touch one another, with a thread of ground between)
    vec3 ground = day == 1 ? hex(0xf3ead8) : hex(0x0c1a33), ink = day == 1 ? hex(0x1d3a6e) : hex(0xe9e2d0);
    vec3 pale = day == 1 ? hex(0xfbf6ea) : hex(0x17356b), red = day == 1 ? hex(0xd1462f) : hex(0xee6a4a);
    vec3 col = ground;
    col = mix(col,ink,inside(length(v)-RV,px));
    col = mix(col,pale,inside(RV*tomoeOut(v/RV,6.,.52,.18,2.2),px));
    col = mix(col,red,inside(length(v)-.17*RV,px));
    col = mix(col,red,inside(length(c)-RC,px));
    col = mix(col,pale,inside(RC*tomoeOut(rot(c,.55)/RC,3.,.45,.255,2.9),px));
    col = mix(col,ink,inside(RM*tomoeOut(rot(m,.9)/RM,2.,.47,.36,3.3),px));
    return mix(col,day == 1 ? hex(0xb4a5a8) : hex(0x6f6a7a),far(px,.14));
  }`,
  },
];
