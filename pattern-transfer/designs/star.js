// Straps about round stars, by polygons in contact: from the middle of each side of a tiling of regular polygons two
// straps leave at one angle, and bend where they meet the next. All tiles here are regular and all angles alike, so a
// place needs to know only its own tile: what lies across a side is the mirror picture of it. Which strap is over goes
// by the turn from the side to the strap, one way for every crossing. So each strap goes over and under in turn.
const strapsGLSL = (id) => `
  // Of a tile with n sides: q as seen from its middle, a side's middle at the angle from, and how far off that is.
  // Gives how far the strap is (x), whether q is in the star (y), how far the upper strap is (z) and how far along it (w).
  vec4 ${id}_tile(vec2 q, float n, float from, float r, float lean, out vec2 at) {
    float w = TAU_/n, a = atan(q.y,q.x)-from, l = length(q);
    a -= w*floor(a/w+.5);
    at = l*vec2(cos(a),sin(a));
    vec2 e = at-vec2(r,0.), d = vec2(-sin(lean),cos(lean)), m = vec2(e.x,abs(e.y));
    float side = m.x*d.y-m.y*d.x;
    return vec4(abs(side),side,abs(e.x*d.y-e.y*d.x),abs(dot(e,d)));
  }
  // The straps over a ground: first all of them, then at each crossing the upper one once more.
  vec3 ${id}_lay(vec3 c, vec4 t, float wide, float rim, float reach, vec3 strap, vec3 ink, float px) {
    float near = t.w < reach ? 1. : 0.;
    c = mix(c,ink,inside(t.x-wide-rim,px));
    vec3 low = mix(strap,mix(strap,ink,.55),near*(1.-smoothstep(wide+rim,wide*2.6+rim,t.z)));
    c = mix(c,low,inside(t.x-wide,px));
    c = mix(c,ink,near*inside(t.z-wide-rim*1.25,px));
    return mix(c,strap,near*inside(t.z-wide,px));
  }`;
export const designs = [
  {
    id: 'star-twelve', name: 'Woven stars', plane: 6, group: '632',
    says: 'Straps weave over and under round stars of twelve, six and four points; each turn of the surface sets its own star.',
    glsl: `${strapsGLSL('twelve')}
  vec3 design(vec2 p, float px) {
    vec2 q = wedge(p), mid = vec2(.5,.5/R3), at;
    // The tiles: twelve sides about V, six about C, four about M.
    float s = .21132487, r12 = .39433757, r6 = .18301270, r4 = .5*s, lean = 1.10;
    vec3 ink = day == 1 ? hex(0x14213d) : hex(0x070b16), strap = day == 1 ? hex(0xfbf3df) : hex(0xe9dcc0);
    vec3 ground = day == 1 ? hex(0x2a9d98) : hex(0x14595c), big = day == 1 ? hex(0x1d3f7a) : hex(0x17284f);
    vec3 gold = day == 1 ? hex(0xf0b232) : hex(0xe0a22c), red = day == 1 ? hex(0xd9562f) : hex(0xc04a28);
    vec4 t = twelve_tile(q,12.,0.,r12,lean,at);
    vec3 star = big, c;
    if (at.x < r12) {
      vec2 e = vec2(at.x-.19,abs(at.y));
      star = mix(big,gold,inside(e.x*cos(1.05)+e.y*sin(1.05),px));
    } else {
      vec2 o = q-mid; vec2 h;
      t = twelve_tile(o,6.,TAU_/12.,r6,lean,h);
      star = gold;
      if (h.x > r6) { vec2 m = q.y < q.x*.57735 ? q-vec2(.5,0.) : rot(q,-TAU_/6.)-vec2(.5,0.); t = twelve_tile(m,4.,0.,r4,lean,h); star = red; }
    }
    c = t.y < 0. ? star : ground;
    c = twelve_lay(c,t,.0165,.0075,.06,strap,ink,px);
    return mix(c,day == 1 ? hex(0x7b9286) : hex(0x6b7161),far(px,.16));
  }`,
  },
];
