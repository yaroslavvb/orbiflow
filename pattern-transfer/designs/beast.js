// An animal whose copies fill the plane, drawn once as a tile with bent sides.
//
// The tile begins as a kite whose corners are turning points. Two sides that meet in a turning point are one curve and the
// same curve turned, so what one animal bulges out the next one has as a hollow: they interlock whatever is drawn here.
// The birds stand on a finer net than the group's own, one that has turns enough to make them all alike. The colors
// belong to the coarser group, and so a neighbor can have another color and the pattern still goes to every surface.

/** A smooth curve through some points, as so many straight pieces that no corner shows. */
function smooth(points, n) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))], out = [];
  for (let k = 0; k <= n; k++) {
    const x = (k / n) * (points.length - 1), i = Math.min(points.length - 2, Math.floor(x)), t = x - i;
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  return out;
}
/** How far p is from a curve, below 0 in the lobes between it and the straight line from its first point to its last. */
const side = (name, points) => `
  const vec2 ${name}Of[${points.length}] = vec2[${points.length}](${points.map((p) => `vec2(${p.map((x) => x.toFixed(5)).join()})`).join()});
  float ${name}(vec2 p) {
    float d = 9., s = 1.; vec2 a = ${name}Of[${points.length - 1}];
    for (int i = 0; i < ${points.length}; i++) {
      vec2 b = ${name}Of[i], v = b-a, w = p-a;
      if (i > 0) { vec2 o = w-v*clamp(dot(w,v)/dot(v,v),0.,1.); d = min(d,dot(o,o)); }
      if ((a.y > p.y) != (b.y > p.y) && p.x < a.x+v.x*(p.y-a.y)/v.y) s = -s;
      a = b;
    }
    return s*sqrt(d);
  }`;

// ---- The birds. The tile: the tail at a turn of six (0, 0), the beak at a turn of three (1/2, 1/2√3), the shoulder at
// a turn of two (1/2, 0). Each point is given from the tail or from the beak: how far off, and how many degrees to the
// right of the line between them. The back turned by a sixth is the breast, and the crown turned by a third the throat.
const from = ([x, y], way, points) => points.map(([r, a]) => [x + r * Math.cos(((way - a) * Math.PI) / 180), y + r * Math.sin(((way - a) * Math.PI) / 180)]);
const shoulder = [0.5, 0], beak = [0.5, 0.5 / Math.sqrt(3)];
const back = smooth([...from([0, 0], 30, [[0, 0], [0.1, 26], [0.2, 16], [0.3, 3], [0.365, 2], [0.43, 14]]), shoulder], 18);
const crown = smooth([...from(beak, 210, [[0, 0], [0.05, -150], [0.1, -140], [0.15, -120], [0.18, -90], [0.2, -66], [0.24, -56]]), shoulder], 16);

export const designs = [
  {
    id: 'beast-birds', name: 'Birds', plane: 6, group: '632',
    says: 'One bird in three colors: red ones hold their tails together at each hub, and everywhere three colors meet beak to beak.',
    glsl: `${side('birdBack', back)}${side('birdCrown', crown)}
  vec3 birdColor(int c) {
    return day == 1 ? (c == 0 ? hex(0xd9532c) : c == 1 ? hex(0xf7e8c8) : hex(0x2b7a8c)) : (c == 0 ? hex(0xe0633a) : c == 1 ? hex(0xf1dfb9) : hex(0x2f8799));
  }
  // A leaf from one point to another, so much to each side.
  float birdLeaf(vec2 p, vec2 a, vec2 b, float h) {
    vec2 v = .5*(b-a), w = p-.5*(a+b); float l = length(v), r = (l*l+h*h)/(2.*h);
    w = vec2(dot(w,v),abs(dot(w,vec2(-v.y,v.x))))/l;
    return length(w+vec2(0.,r-h))-r;
  }
  vec3 design(vec2 p, float px) {
    const vec2 T = vec2(.5,.288675);
    vec2 g = R3*rot(p,-TAU_/12.), f = cellAt(g), at = g-f;
    px *= R3;
    int j = int(floor(2.*at.y/R3+.5)), i = int(floor(at.x-at.y/R3+.5)), kind = ((i-j)%3+3)%3;
    int k = int(mod(floor(atan(f.y,f.x)/TAU_*6.),6.));
    f = rot(f,-float(k)*TAU_/6.);
    f += 2e-5*(vec2(.3,.17)-f); // (never just beyond a side, where a lobe of the other side would count)
    int c = k%2 == 0 ? kind : (3-kind)%3;
    // The four sides of the kite that p lies in: who is beyond each, and how p looks from there.
    vec2 f1 = rot(f,-TAU_/6.), f2 = rot(f-T,TAU_/3.)+T;
    float a = birdBack(f), b = birdBack(f1), d = birdCrown(f), e = birdCrown(f2);
    vec2 q = f;
    int next = (3-c)%3; // around a tail: red all the way, or the two others in turn
    vec3 color = mix(birdColor(c),birdColor(next),inside(min(a,b),px));
    color = mix(color,birdColor((c+1)%3),inside(d,px));
    color = mix(color,birdColor((c+2)%3),inside(e,px));
    int own = c;
    if (a < 0.) { q = rot(f,TAU_/6.); own = next; }
    else if (b < 0.) { q = f1; own = next; }
    else if (d < 0.) { q = rot(f-T,-TAU_/3.)+T; own = (c+1)%3; }
    else if (e < 0.) { q = f2; own = (c+2)%3; }
    float edge = min(min(abs(a),abs(b)),min(abs(d),abs(e)));
    vec3 ink = day == 1 ? hex(0x1f2a36) : hex(0x0d151d);
    float fine = 1.-far(px,.05);
    vec2 u = rot(q,TAU_/6.); // upright: the tail at 0, the beak straight above it
    color = mix(color,birdColor(own == 1 ? 2 : 1),fine*inside(birdLeaf(u,vec2(-.085,.25),vec2(.185,.385),.055),px));
    color = mix(color,hex(0xf0a63a),fine*inside(length(u-vec2(0.,.57735))-.042,px));
    color = mix(color,ink,fine*inside(length(u-vec2(.088,.548))-.0155,px));
    // (thinner toward the tails, where as many lines come together as the surface asks)
    float r = length(q);
    color = mix(color,ink,fine*(1.-far(px,.4*r))*line(edge,min(.0095,.07*r),px));
    vec3 mean = (birdColor(0)+birdColor(1)+birdColor(2))/3.;
    return mix(color,mix(mean,ink,.12),far(px,.4));
  }`,
  },
];
