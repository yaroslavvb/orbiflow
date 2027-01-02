// Vines and leaves: a whirl of leaves on S-shaped stems, after the wallpapers of William Morris.

// A leaf on an arc from a to b, which bows to the left by half an angle h (negative: to the right) and has the half-width w.
// Gives how far outside its edge p is, how far left of the rib, and how far along it from 0 to 1.
const leafGLSL = (name) => `
  vec3 ${name}(vec2 p, vec2 a, vec2 b, float h, float w, float full) {
    vec2 v = b-a; float l = length(v), s = sign(h), k = abs(h), R = .5*l/sin(k); v /= l;
    vec2 m = p-.5*(a+b), q = vec2(dot(m,v),s*dot(m,vec2(-v.y,v.x))+R*cos(k));
    float g = atan(q.x,q.y), u = clamp(.5+.5*g/k,0.,1.), t = length(q)-R;
    float e = pow(u,full)*(1.-u), top = pow(full/(1.+full),full)/(1.+full), wide = w*e/top;
    float slope = w/top*(full*pow(max(u,.02),full-1.)*(1.-u)-pow(u,full))/(2.*k*R);
    float d = (abs(t)-wide)/sqrt(1.+slope*slope);
    if (abs(g) > k) d = min(length(p-a),length(p-b));
    return vec3(d,s*t,u);
  }`;

export const designs = [
  {
    id: 'vine-whirl', name: 'Leaf whirl', plane: 6, group: '632',
    says: 'Flowers joined by S-shaped stems; the big leaves between them all curl the same way.',
    glsl: `${leafGLSL('vwLeaf')}
  void vwNear(inout vec3 best, vec3 d) { if (d.x < best.x) best = d; }
  vec3 design(vec2 p, float px) {
    vec2 q = wedge(p), C = vec2(.5,.5/R3), M = vec2(.5,0.), N = vec2(.25,.5*R3*.5);
    vec3 big = vec3(9.), small = vec3(9.); float stem = 9.;
    // The turns about V, C and both M's lead to everything that reaches into this wedge.
    for (int i = 0; i < 7; i++) {
      vec2 z = i == 0 ? q : i == 1 ? rot(q,TAU_/6.) : i == 2 ? rot(q,-TAU_/6.) : i == 3 ? C+rot(q-C,TAU_/3.) : i == 4 ? C+rot(q-C,-TAU_/3.) : i == 5 ? 2.*M-q : 2.*N-q;
      vec3 s = vwLeaf(z,vec2(0.),M,-.62,.001,1.);
      if (s.z > 0. && s.z < 1.) stem = min(stem,abs(s.y));
      vwNear(big,vwLeaf(z,vec2(.225,-.075),vec2(.415,.30),-1.05,.072,.7));
      vwNear(small,vwLeaf(z,vec2(.30,-.07),vec2(.235,.085),-1.0,.034,.8));
    }
    bool light = day == 1;
    vec3 ground = light ? hex(0xf4ead2) : hex(0x16233f), ink = light ? hex(0x1b2a49) : hex(0x070c1a);
    vec3 green = light ? hex(0x2f7f74) : hex(0x3f9b8b), pale = light ? hex(0x86bfa5) : hex(0xa9d9bd);
    vec3 red = light ? hex(0xd9562f) : hex(0xf0764a), gold = hex(0xf6c453);
    float o = .011;
    vec3 c = ground;
    c = mix(c,ink,inside(stem-.02,px)); c = mix(c,green,inside(stem-.009,px));
    c = mix(c,ink,inside(small.x-o,px));
    c = mix(c,green,inside(small.x,px));
    c = mix(c,ink,inside(big.x-o,px));
    c = mix(c,mix(green,pale,inside(-big.y,px)),inside(big.x,px));
    c = mix(c,ink,inside(max(abs(big.y)-.006*(1.-big.z),big.x),px));
    float r = length(q), a = atan(q.y,q.x), b = 6.*a-9.*r, f = (r-.145-.035*cos(b))*.85;
    c = mix(c,ink,inside(f-o,px));
    c = mix(c,red,inside(f,px));
    c = mix(c,ink,inside(max(abs(sin(.5*b))*r*.33-.0045,max(f,.05-r)),px));
    c = mix(c,ink,inside(r-.058,px));
    c = mix(c,gold,inside(r-.046,px));
    return mix(c,light ? hex(0x93a295) : hex(0x40585b),far(px,.13));
  }`,
  },
];
