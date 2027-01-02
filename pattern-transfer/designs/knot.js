// Two patterns after Celtic and Insular ornament, both of 632: turns alone, so each has a hand.
export const designs = [
  {
    id: 'knot-ring',
    name: 'Ringed knot',
    plane: 6,
    group: '632',
    says: 'Green bands weave through gold rings, always over and then under, around petal stars and small triskeles.',
    // Made with a compass. A strand goes from the middle of one edge at V to the middle of the next: an arc about E out of
    // M, then one about T round the tip. It crosses its neighbor at M and the ring of V twice.
    glsl: `
  const float kr_W = .036, kr_L = .0085, kr_RING = .335;
  const vec2 kr_M = vec2(.5,0.);
  // How far q is from the strand between the rays of 0 and of 60 degrees.
  float kr_strand(vec2 q) {
    const vec2 up = vec2(.8660254,.5);
    float side = dot(q,vec2(-.5,.8660254));
    if (side > 0.) q -= 2.*side*vec2(-.5,.8660254); // (it is its own image in the ray of 30 degrees)
    const float Rt = .1;
    const vec2 T = .315*up, n = vec2(-.5,-.8660254);
    vec2 w = kr_M-T;
    float R1 = (dot(w,w)-Rt*Rt)/(2.*(Rt-dot(w,n)));
    vec2 E = kr_M+R1*n, J = mix(T,E,Rt/(Rt+R1));       // the two arcs meet at J
    vec2 j = J-E, m = kr_M-E, e = q-E;
    float a = (m.x*e.y-m.y*e.x >= 0. && e.x*j.y-e.y*j.x >= 0.) ? abs(length(e)-R1) : min(length(q-kr_M),length(q-J));
    vec2 t = q-T, k = J-T;
    float b = (k.x*t.y-k.y*t.x <= 0.) ? abs(length(t)-Rt) : length(q-J);
    return min(a,b);
  }
  void kr_band(inout vec3 c, float d, vec3 fill, vec3 ink, float px) {
    c = mix(c,ink,inside(d-kr_W-kr_L,px));
    c = mix(c,fill,inside(d-kr_W+kr_L,px));
  }
  vec3 design(vec2 p, float px) {
    bool light = day == 1;
    vec3 ground = light ? hex(0xf6eedb) : hex(0x14202b), ink = light ? hex(0x1d2a33) : hex(0x070c12);
    vec3 green = light ? hex(0x1f7a6b) : hex(0x3fb39c), gold = light ? hex(0xe9a92c) : hex(0xf0b63f), red = light ? hex(0xb8402a) : hex(0xe0664a);
    vec2 q = wedge(p);
    vec3 c = ground;
    // the triskele at C: three drops that chase each other, each a round head with a tail that thins to a point
    vec2 t = q-vec2(.5,.5/R3);
    float u = atan(t.y,t.x)+.35, third = TAU_/3., l = length(t), d = 9.;
    u -= third*floor(u/third);
    for (int i = 0; i < 2; i++) { // (the drop of this third, and the head of the one before)
      float v = u-third*float(i), g = clamp(v/1.5,0.,1.);
      vec2 at = (.092+.014*g)*vec2(cos(g*1.5),sin(g*1.5));
      d = min(d,length(l*vec2(cos(v),sin(v))-at)-.044*(1.-g)*(1.+.5*g));
    }
    c = mix(c,red,inside(d,px));
    // now about M: q between the rays of -30 and of 30 degrees
    if (atan(q.y,q.x) > TAU_/12.) q = rot(q,-TAU_/6.);
    vec2 h = vec2(1.,0.)-q;
    float r = length(q), over = min(kr_strand(q),kr_strand(h)), under = min(kr_strand(rot(q,TAU_/6.)),kr_strand(rot(h,TAU_/6.)));
    if (r > .415) { kr_band(c,under,green,ink,px); kr_band(c,over,green,ink,px); }
    else { kr_band(c,over,green,ink,px); kr_band(c,abs(r-kr_RING),gold,ink,px); kr_band(c,under,green,ink,px); }
    // and a petal at V between every two strands
    c = mix(c,red,inside(.9*(abs(q.y)-.9*(q.x-.045)*(.175-q.x)/.13),px));
    vec3 mean = light ? hex(0x97977f) : hex(0x465143);
    return mix(c,mean,far(px,.09));
  }`,
  },
  {
    id: 'knot-scroll',
    name: 'Triskele scroll',
    plane: 6,
    group: '632',
    says: 'Three trumpet arms leave every triskele and wind into the eyes, with an S-shaped leaf turning between each pair of eyes.',
    // Every arm is a logarithmic spiral about V that comes from C. Turned into another number of arms it still is one.
    glsl: `
  const float ks_K = 1.1, ks_C = .57735027;
  // How far u, seen from a V, is outside its arms. They are thickest half way, and end round at C.
  float ks_arms(vec2 u) {
    float r = max(length(u),1e-4), w = TAU_/6., n = 1./sqrt(1.+ks_K*ks_K), b = ks_K*log(r/ks_C), a = atan(u.y,u.x)-.5*w-b;
    a -= w*floor(a/w+.5);
    float past = max(0.,n*(r-ks_C+ks_K*r*(a+b)))*step(.45,r);
    return length(vec2(n*r*a,past))-(.04+.022*smoothstep(ks_C,.36,r))*smoothstep(0.,.3,r);
  }
  vec3 design(vec2 p, float px) {
    bool light = day == 1;
    vec3 ground = light ? hex(0xf7eeda) : hex(0x1a1d2e), ink = light ? hex(0x1b2440) : hex(0x080a14);
    vec3 band = light ? hex(0x27528f) : hex(0x6fa3e0), leaf = light ? hex(0xd9622b) : hex(0xe8793d), gold = light ? hex(0xf0b840) : hex(0xf3c552);
    vec2 q = wedge(p);
    float s = .016, r = length(q);
    float d = -s*log(exp(-ks_arms(q)/s)+exp(-ks_arms(q-vec2(1.,0.))/s)+exp(-ks_arms(q-vec2(.5,.5*R3))/s));
    vec3 c = ground;
    c = mix(c,leaf,inside(.042-d,px));
    c = mix(c,ink,inside(d-.009,px));
    c = mix(c,band,inside(d+.009,px));
    c = mix(c,ink,inside(r-.088,px));
    c = mix(c,gold,inside(r-.07,px));
    vec3 mean = light ? hex(0x757483) : hex(0x5a6074);
    return mix(c,mean,far(px,.1));
  }`,
  },
];
