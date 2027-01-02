// Two bold tilings. In both, a tile stands about each turn V and one about each C, and they meet along one bent edge, which
// runs from a middle M to the next. Every other edge is a turned copy of it, so it may be bent in any way that leaves the
// middles where they are. Each tile is a wheel of two tones, whose seams are bent too: on a surface with mirrors a seam and
// its image then close to a petal, where a straight seam would lie in the mirror and vanish.

// How much of a pixel lies between two seams of a wheel, at the angles a and b and again every w.
const between = (name) => `
  float ${name}(float at, float r, float a, float b, float w, float px) {
    float x = at-.5*(a+b); x -= w*floor(x/w+.5); return inside((abs(x)-.5*(b-a))*r,px); }`;

const swell = `${between('tileSwellBetween')}
  vec3 design(vec2 p, float px) {
    float w = TAU_/FOLD, h = .5*w, wc = .5*TAU_-w;
    vec2 m = vec2(.5,0.), n = rot(m,w), c = vec2(.5,.5*tan(h)), q = wedge(p), v = q, u = q;
    // The edge is two arcs of a circle of one size: a swell out of the tile of V, then as large a bite into it.
    vec2 along = normalize(n-m), outward = vec2(cos(h),sin(h));
    float L = length(n-m), R = .25*L/sin(.7), deep = R*cos(.7), d;
    vec2 swellAt = m+.25*L*along-deep*outward, biteAt = m+.75*L*along+deep*outward;
    if (dot(q,outward) > .5*cos(h)) { // beyond the straight edge: in the swell of one of the tiles around C, or not
      d = 9.;
      for (int i = 0; i < 4; i++) { vec2 s = c+rot(q-c,wc*float(i)); float e = length(s-swellAt)-R; if (e < d) { d = e; v = s; } }
    } else { // within it: in the bite of one of the tiles around V, or not
      d = -9.;
      for (int i = -1; i < 2; i++) { vec2 s = rot(q,w*float(i)); float e = R-length(s-biteAt); if (e > d) { d = e; u = s; } }
    }
    vec3 A = day == 1 ? hex(0xf3a63b) : hex(0xe8973a), B = day == 1 ? hex(0xfaf0dc) : hex(0xf0dfba);
    vec3 C = day == 1 ? hex(0x123f5a) : hex(0x0c1c2c), D = day == 1 ? hex(0x2f86a6) : hex(0x1f6480);
    float r = length(v);
    vec3 one = mix(A,B,tileSwellBetween(atan(v.y,v.x),r,1.-2.*r,h+1.-2.*r/cos(h),w,px));
    vec2 t = u-c; r = length(t);
    float seam = .8*(1.-r/c.y)-.25*TAU_;
    vec3 two = mix(C,D,tileSwellBetween(atan(t.y,t.x),r,seam,seam+.5*wc,wc,px));
    return mix(mix(two,one,inside(d,px)),.27*A+.23*B+.22*C+.28*D,far(px,.22));
  }`;

const star = `${between('tileStarBetween')}
  vec3 design(vec2 p, float px) {
    float w = TAU_/FOLD, h = .5*w, wc = .5*TAU_-w, rb = .24, ab = h+.25;
    vec2 m = vec2(.5,0.), m2 = rot(m,w), c = vec2(.5,.5*tan(h)), q = wedge(p), b = rb*vec2(cos(ab),sin(ab));
    // The star's outline in this wedge: from the tip at M to a notch a little past the middle, and on to the next tip.
    vec2 s = normalize(b-m), t = normalize(m2-b);
    float d = min(dot(q-m,vec2(s.y,-s.x)),dot(q-b,vec2(t.y,-t.x))), r = length(q);
    vec3 A = day == 1 ? hex(0xf6b53c) : hex(0xf2ab35), B = day == 1 ? hex(0xd1432c) : hex(0xc43c28);
    vec3 C = day == 1 ? hex(0xf3ead8) : hex(0x3b7f93), D = day == 1 ? hex(0x17415c) : hex(0x10202f);
    // The seams of the star go to its tips and notches, and so do the ones of the wheel about C.
    vec3 one = mix(A,B,tileStarBetween(atan(q.y,q.x),r,.5-r,ab+.5-.5*r/rb,w,px));
    vec2 u = q-c, e = b-c; r = length(u);
    float notch = atan(e.y,e.x); if (notch > 0.) notch -= TAU_;
    vec3 two = mix(C,D,tileStarBetween(atan(u.y,u.x),r,notch+.9-.9*r/length(e),.9-.9*r/c.y-.25*TAU_,wc,px));
    return mix(mix(two,one,inside(d,px)),.24*A+.19*B+.3*C+.27*D,far(px,.22));
  }`;

export const designs = [
  { id: 'tile-swell', name: 'Swell', plane: 4, group: '442', glsl: swell,
    says: 'Warm and cool pinwheels lock along one wavy edge; look for how the count of blades changes from wheel to wheel.' },
  { id: 'tile-star', name: 'Folded stars', plane: 6, group: '632', glsl: star,
    says: 'Folded stars touch tip to tip around small dark pinwheels, and everything turns the same way; count the points of each star.' },
];
