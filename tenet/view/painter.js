// painter.js — draws a film of jets that run forward and backward in time.
//
// The film keeps the flow and never the ink. The flow is smooth, so a small stack of slices holds it. The ink is found
// at every pixel by walking along the flow: into the past for the ink of forward jets, until the walk comes to a mouth
// that was blowing, and into the future for the ink of backward jets, until it comes to a mouth that will be catching.
// So both kinds are equally sharp, at any size of the picture and at any moment, and no picture of ink is ever stored.
//
// A walk knows where it crossed the mouth (from lip to lip, −1 to 1) and when in the jet's own time. Those two numbers
// are the ink's coordinates: they never change as the ink is carried, so whatever is painted with them (bands, arrows,
// a bright head) is drawn on the ink itself.
//
// BAKE sums the blobs into slices of flow. HOP works out where each place goes in an eighth of a second, so that a walk
// of five seconds is forty looks and not a hundred and sixty. Most of a picture holds no ink, and a walk that finds none
// is the longest, so NET carries a net of points on each round's ink along with the flow, and MARK draws maps with it, one
// for each eighth of a second, that say coarsely and generously where there is ink and how old it is. All that is done once
// for a film. INK walks at every picture, but only where its map says so and only that far. SMALL and FINISH add a glow and
// show it.
import { beat, rounds } from '../engine/vortex.js';

const VS = `#version 300 es
out vec2 uv;
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(2.*p-1., 0., 1.); }`;

// Between the points of a grid the chip draws straight lines, and ink that has flown along those for seconds has a ripple at its edge,
// one wave to a cell. So the hops read the flow through a cubic spline, which has no corners. A spline smooths a little: where the
// flow bends by its Laplacian L it is off by L h²/6, for cells of size h. That is taken off here beforehand.
//
// Four slices of the film: the flow that carries the forward ink in rg, the backward ink's in ba. The two are one where nothing is blurred.
const BAKE = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 uv; layout(location=0) out vec4 a; layout(location=1) out vec4 b; layout(location=2) out vec4 c; layout(location=3) out vec4 d;
uniform sampler2D blobs; uniform int first; uniform vec2 reach; uniform float blur;
float ease; // two thirds of a cell of the grid; the Laplacian of a blob's flow is −4 w² exp(−r² w) times its turn
float curl(float r2, float w) { float s = r2*w, e = exp(-s); return (s < 1e-3 ? w*(1.-.5*s) : (1.-e)/r2) + ease*w*w*e; }
vec4 slice(int row) {
  vec2 x = (2.*uv - 1.)*reach, p = vec2(0.), q = p;
  vec3 head = texelFetch(blobs, ivec2(0,row), 0).xyz; int ahead = int(head.x), all = int(head.y), hands = int(head.z);
  for (int i = 0; i < all + hands; i++) {
    vec4 b = texelFetch(blobs, ivec2(i+1,row), 0);
    vec2 d = x - b.xy, v = b.z*vec2(-d.y, d.x); float r2 = dot(d,d);
    vec2 own = v*curl(r2, b.w), felt = blur > 0. ? v*curl(r2, 1./(1./b.w + blur*blur)) : own;
    p += i < ahead || i >= all ? own : felt; q += i < ahead ? felt : own;   // a stir, one of the last, turns both kinds alike
  }
  return vec4(p, q)/6.28318530718;
}
void main() { int most = textureSize(blobs, 0).y - 1; vec2 h = 2.*reach*fwidth(uv); ease = h.x*h.y/1.5; a = slice(first); b = slice(min(first + 1, most)); c = slice(min(first + 2, most)); d = slice(min(first + 3, most)); }`;

const STRAIGHT = 'vec4 look(vec2 x, float z) { return texture(film, vec3(.5 + .5*x/reach, z)); }';
// a cubic spline from four looks that the chip blends (Sigg and Hadwiger, 2005)
const SPLINE = `vec4 look(vec2 y, float z) {
  vec2 n = vec2(textureSize(film, 0).xy), x = (.5 + .5*y/reach)*n - .5, i = floor(x), f = x - i, g = 1. - f;
  vec2 a = g*g*g/6., b = (4. - 6.*f*f + 3.*f*f*f)/6., d = f*f*f/6., c = 1. - a - b - d, u = a + b, v = c + d, p = (i - .5 + b/u)/n, q = (i + 1.5 + d/v)/n;
  return u.y*(u.x*texture(film, vec3(p, z)) + v.x*texture(film, vec3(q.x, p.y, z))) + v.y*(u.x*texture(film, vec3(p.x, q.y, z)) + v.x*texture(film, vec3(q, z)));
}`;
const flowing = (look) => `
uniform highp sampler3D film; uniform vec2 reach; uniform float slices, room; uniform bool loop; // the texture has room for more slices than a draft fills
${look}
vec2 flow(vec2 x, float m, float dir) { // m counts slices of the film
  m = loop ? mod(m, slices - 1.) : clamp(m, 0., slices - 1.);
  vec4 f = look(x, (m + .5)/room);
  return dir > 0. ? f.rg : f.ba;
}
vec2 stride(vec2 x, float m, float dir, float go, float dt) { // a step of go slices into the ink's own past
  float h = -dir*go*dt, a = m - .5*dir*go, b = m - dir*go;
  vec2 k1 = flow(x, m, dir), k2 = flow(x + .5*h*k1, a, dir), k3 = flow(x + .5*h*k2, a, dir), k4 = flow(x + h*k3, b, dir);
  return h*(k1 + 2.*k2 + 2.*k3 + k4)/6.;
}`;

// Where the ink of a place was one hop earlier in its own time: forward ink in rg, backward ink in ba.
const HOP = `#version 300 es
precision highp float;
in vec2 uv; layout(location=0) out vec4 a; layout(location=1) out vec4 b; layout(location=2) out vec4 c; layout(location=3) out vec4 d;
${flowing(SPLINE)}
uniform float first, hop, dt;
vec2 walk(vec2 x, float at, float dir) {
  float end = at - dir*hop;
  if (!loop && (end < -.5 || end > slices - .5)) return vec2(0.);
  float m = loop ? at + slices - 1. : at; vec2 d = stride(x, m, dir, .5*hop, dt);
  return d + stride(x + d, m - .5*dir*hop, dir, .5*hop, dt);
}
vec4 both(float at) { vec2 x = (2.*uv - 1.)*reach; return vec4(walk(x, at, 1.), walk(x, at, -1.)); }
void main() { a = both(first); b = both(first + hop); c = both(first + 2.*hop); d = both(first + 3.*hop); }`;

export const JETS_MOST = 12;
/** Half the width of a mouth, inside the lips. */
const MOUTH = 0.086;
/** Seconds of film in one hop. */
const HOP_TIME = 0.125;
/** How much of the plane has cells as fine as they are meant to be: half its width times half its height. For more they grow, or jets that stand
 *  far out would fill a phone's memory. */
const LARGE = 6.5;
/** Slices and hops that a film may have before its textures must be made anew: drafts and films share one size. */
const ROOM = 193, HOP_ROOM = 49;
/** How far a hop may bend from the straight line between its ends. */
const RIM = '.05';

// Points of a net stand closer at both ends of a round, at the lips, and in the middle of a jet, which parts round the cap:
// there the ink is drawn out most.
const LEAN = 'float lean(float z) { return .5 - .5*cos(3.14159265*z); } float across(float z) { return sign(z)*lean(abs(z)); }';
/** The net on the ink of one round: so many points from lip to lip, and as many in time: a jet drawn out to threads needs both. */
const ACROSS = 64;
/** The size of a cell of the maps, in the plane, and how many maps stand side by side in one picture. */
const MAP_CELL = 0.02, MAPS = 7, MARK_RIM = '.012';
/** Seconds that a mark can tell of; ink never lives longer. */
const SPAN = '8.';
// One step of the nets. `next` is where the points are k steps after their rounds began: before a point is born it stands
// where the fluid was that will pass its place in the mouth. `net` files the step before.
const NET = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) out vec2 next; layout(location=1) out vec2 net;
${flowing(STRAIGHT)}
uniform sampler2D before, born; uniform float k, leap, dt, along;
${LEAN}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy); int r = at.y/${ACROSS}, row = r*${ACROSS};
  vec2 p = net = texelFetch(before, at, 0).xy;
  vec4 a = texelFetch(born, ivec2(0, r), 0), b = texelFetch(born, ivec2(1, r), 0); // mouth and heading; side, start, blow, half the mouth
  float x = b.z*lean(float(at.x)/(along - 1.)), s = across(2.*float(at.y - row)/${ACROSS - 1}. - 1.), h = leap*dt, end = k*h, from = end - h;
  if (from < x) { p = a.xy + s*b.w*vec2(-a.w, a.z); from = x; }
  float last = slices - 1., m = (b.y + from)/dt, go = (end - from)/dt*.5;
  if (b.x < 0.) m = last - m;
  if (loop) m = mod(m, last) + last; else if (abs(go) > leap) go = 0.; // past an end of the film its last slice goes on
  p += stride(p, m, b.x, -go, dt); p += stride(p, m + b.x*go, b.x, -go, dt);
  next = p;
}`;

/** How many cells of a net are marked together, along and across: most are far smaller than a cell of the maps. */
const BLOCK = 3;
// Each block of cells marks all that it covers in its map's eighth of a second, and a thin rim. It says how old the ink there
// is: the youngest and the oldest, for both kinds. A square is drawn about the block and cut to its shape.
const MARK_VS = `#version 300 es
precision highp float; precision highp sampler2D; precision highp sampler2DArray;
uniform sampler2DArray net; uniform sampler2D born; uniform vec2 reach, cell; uniform bool loop;
uniform float now, about, image, span, leap, life, along; flat out vec4 old, box, slab, sides;
const int B = ${BLOCK}, P = B + 1, A = ${ACROSS - 1}, ROWS = (A + B - 1)/B;
${LEAN}
vec2 curve(vec2 a, vec2 b, vec2 c, vec2 d, float f) { return .5*(2.*b + f*(c - a + f*(2.*a - 5.*b + 4.*c - d + f*(3.*(b - c) + d - a)))); }
vec2 normal(vec2 d) { return dot(d, d) > 1e-12 ? normalize(vec2(-d.y, d.x)) : vec2(1., 0.); }
void main() {
  int n = int(along) - 1, wide = (n + B - 1)/B, i = gl_VertexID%wide*B, j = gl_VertexID/wide, r = j/ROWS, k = min(i + B, n); vec4 b = texelFetch(born, ivec2(1, r), 0);
  j = j%ROWS*B; ivec2 at = ivec2(i, r*${ACROSS} + j), most = ivec2(k, r*${ACROSS} + min(j + B, A));
  float first = b.z*lean(float(i)/float(n)), last = b.z*lean(float(k)/float(n)), since = (b.x > 0. ? now : span - now) - b.y;
  if (loop) since = mod(since + about, span) - about + image*span; // ink may outlive the beginning of the next round
  old = box = slab = sides = vec4(0.); gl_Position = vec4(2., 2., 0., 1.); gl_PointSize = 1.;
  if (since + about < first || since - about - last > life) return;
  // where its points are a little before, now and a little after: all three times lie in two steps of the net, or all but, so five looks do
  int deep = textureSize(net, 0).z - 2, low = clamp(int(floor((since - about)/leap)), 0, deep); vec2 c[3*P*P];
  for (int q = 0; q < P*P; q++) {
    ivec2 e = min(at + ivec2(q%P, q/P), most); vec2 p[5];
    for (int k = 0; k < 5; k++) p[k] = texelFetch(net, ivec3(e, clamp(low + k - 1, 0, deep + 1)), 0).xy;
    if (low == 0) p[0] = 2.*p[1] - p[2]; // before the first step and after the last it goes straight on
    if (low >= deep) p[3] = 2.*p[2] - p[1];
    if (low + 1 >= deep) p[4] = 2.*p[3] - p[2];
    for (int t = 0; t < 3; t++) {
      float k = (since + float(t - 1)*about)/leap; int n = clamp(int(floor(k)), low, low + 1);
      float f = clamp(k - float(n), 0., 1.); n -= low; c[t*P*P + q] = curve(p[n], p[n + 1], p[n + 2], p[n + 3], f);
    }
  }
  vec2 o = c[P*P], x = c[P*P + B], y = c[P*P + P*B], z = c[2*P*P - 1], u = normal(x + z - o - y), v = normal(y + z - o - x); // its corners now
  box = vec4(c[0], -c[0]); slab = vec4(dot(c[0], u), -dot(c[0], u), dot(c[0], v), -dot(c[0], v)); float far = 0.;
  for (int q = 1; q < 3*P*P; q++) { box = max(box, vec4(c[q], -c[q])); slab = max(slab, vec4(dot(c[q], u), -dot(c[q], u), dot(c[q], v), -dot(c[q], v))); }
  for (int q = 0; q < P*P; q++) { // the longest side of a cell: a long one may bend further from the straight line
    vec2 e = c[P*P + q], f = q%P < B ? c[P*P + q + 1] - e : vec2(0.), g = q < P*B ? c[P*P + q + P] - e : vec2(0.); far = max(far, max(dot(f, f), dot(g, g)));
  }
  vec2 rim = .5*cell + ${MARK_RIM} + .06*sqrt(far), size = (box.xy + box.zw + 2.*rim)/cell;
  gl_Position = vec4(.5*(box.xy - box.zw)/reach, 0., 1.); gl_PointSize = max(size.x, size.y) + 1.;
  box += rim.xyxy; slab += vec4(vec2(dot(abs(u), rim)), vec2(dot(abs(v), rim))); sides = vec4(u, v);
  vec2 w = clamp(vec2(1. - max(0., since - about - last)/${SPAN}, (since + about - first)/${SPAN}), 0., 1.);
  old = b.x > 0. ? vec4(w, 0., 0.) : vec4(0., 0., w);
}`;
const MARK = `#version 300 es
precision highp float; flat in vec4 old, box, slab, sides; out vec4 c; uniform vec2 corner, reach, cell;
void main() {
  vec2 x = (gl_FragCoord.xy - corner)*cell - reach; float u = dot(x, sides.xy), v = dot(x, sides.zw);
  if (any(greaterThan(vec4(x, -x), box)) || any(greaterThan(vec4(u, -u, v, -v), slab))) discard;
  c = old;
}`;

// A quarter of the picture's size, for the glow.
const SMALL = `#version 300 es
precision highp float; in vec2 uv; out vec4 c; uniform sampler2D ink; uniform vec2 px;
void main() { c = .25*(texture(ink, uv + px) + texture(ink, uv - px) + texture(ink, uv + vec2(px.x, -px.y)) + texture(ink, uv + vec2(-px.x, px.y))); }`;

const INK = `#version 300 es
precision highp float; precision highp sampler2DArray;
in vec2 uv; out vec4 colour;
${flowing(STRAIGHT)}
uniform sampler2DArray hops; uniform highp usampler2D busy;
uniform sampler2D marks; uniform bool masked; uniform ivec3 atlas; uniform float pitch; // a map's size, how many stand side by side, slices of flow from one to the next
uniform vec4 view;                    // the middle of the picture and half its width and height, in the plane
uniform vec4 cut; uniform bool block; // a line through the plane: then the picture is that line, with time upward
uniform vec2 jitter;
uniform float now, dt, hop, life, fade, mouth, bands;
uniform int count, meet, cue;
uniform vec4 jets[${JETS_MOST}];      // place, heading
uniform vec4 looks[${JETS_MOST}];     // which way in time (1, -1, 0), seconds between rounds, seconds before the first, seconds a round blows
uniform vec4 more[${JETS_MOST}];      // rounds in the film
uniform vec3 deep[${JETS_MOST}], light[${JETS_MOST}];

// Seconds since the round began in which a jet's own moment lies, or -1 where it does not blow.
float since(int j, float own) {
  float T = (slices - 1.)*dt, x = own - looks[j].z;
  if (loop) x = mod(x, T);
  float n = floor(x/looks[j].y);
  if (x < 0. || n >= more[j].x) return -1.;
  x -= n*looks[j].y;
  return x > looks[j].w ? -1. : x;
}
// The ink itself, painted by its own coordinates: across the mouth (-1 to 1), and seconds since its round began.
vec4 paint(int j, float s, float x, float dir, float old) {
  float blow = looks[j].w, r = abs(s);
  float full = smoothstep(1., .84, r)*smoothstep(0., .035, x)*smoothstep(blow, blow - .05, x);
  float along = x; vec3 a = deep[j], b = light[j];
  if (cue == 1) along += .2*(1. - r) - .1;                                // arrowheads that point down the jet
  if (cue == 4) { a = dir > 0. ? vec3(.86,.12,.08) : vec3(.05,.32,.9); b = dir > 0. ? vec3(1.,.45,.25) : vec3(.3,.72,1.); }
  float tone = smoothstep(.3, .7, .5 + .5*cos(6.2832*along/bands));
  vec3 c = mix(a, b, tone);
  if (cue == 1) c *= .5 + .6*tone;
  if (cue == 2) { float z = 1. - x/blow; c = mix(.14*a, 1.6*mix(a, b, z), pow(max(z, 0.), 1.6)); } // a comet: bright where it began, and no bands
  else c = mix(c, vec3(1.), .8*exp(-x/.045 - 2.*old));                     // a round begins with a flash, soon gone
  c *= .5 + .5*sqrt(max(0., 1. - r*r));                                    // a thread is round
  if (cue == 3 && dir < 0.) { float e = smoothstep(.5, .8, r) + smoothstep(.1, .04, x) + smoothstep(blow-.12, blow-.06, x); c *= .12 + 1.1*min(1., e); }
  return vec4(c, 1.)*full;
}
float age, there; // seconds between the ink that was found and its mouth, and how much of the place it fills: old ink is dim, but it is there
vec4 ink(vec2 x, float m, float dir, vec2 mark) {
  float young = (1. - mark.x)*${SPAN} - .06, old = mark.y*${SPAN} + .06; // the marks say how old the ink about here is
  float layer = dir > 0. ? floor(m/hop + 1e-4) : ceil(m/hop - 1e-4), go = abs(m - layer*hop);
  float last = (slices - 1.)/hop, start = m; vec4 sum = vec4(0.); vec2 p = x;
  if (loop) { m += slices - 1.; start = m; layer += last; }
  int most = int(ceil(life/(hop*dt))) + 1;
  for (int i = 0; i < most; i++) {
    if (go > 1e-3) {
      if (!loop && (layer < 0. || layer > last)) break;
      float past = abs(start - m)*dt;
      if (past > old) break;
      // the jets of this kind that blow in this hop; none need be asked about while the ink is still too young
      uint blows = past + go*dt > young ? texelFetch(busy, ivec2(int(loop ? mod(layer, last) : layer), dir > 0. ? 0 : 1), 0).r : 0u;
      vec2 end = p + (i == 0 ? stride(p, m, dir, go, dt) : dir > 0.
        ? texture(hops, vec3(.5 + .5*p/reach, loop ? mod(layer + 1., last) : layer + 1.)).rg
        : texture(hops, vec3(.5 + .5*p/reach, loop ? mod(layer - 1., last) : layer - 1.)).ba);
      bool known = false; vec2 u, v;
      for (int j = 0; blows >> j != 0u; j++) if ((blows >> j & 1u) != 0u) { // did the hop come through this mouth?
        vec2 way = jets[j].zw, side = vec2(-way.y, way.x), e = p - jets[j].xy, f = end - jets[j].xy; float a = dot(e, way), b = dot(f, way), z = a/(a - b);
        if (a <= 0. || b > 0. || abs(dot(mix(e, f, z), side)) > mouth + ${RIM}) continue;
        // where exactly: its path is a cubic from end to end, that leaves and arrives with the flow there
        if (!known) { u = -dir*go*dt*flow(p, m, dir); v = -dir*go*dt*flow(end, m - dir*go, dir); known = true; }
        vec2 q = 3.*(f - e) - 2.*u - v, r = 2.*(e - f) + u + v;
        vec4 k = vec4(a, dot(u, way), dot(q, way), dot(r, way));
        for (int i = 0; i < 3; i++) z = clamp(z - (k.x + z*(k.y + z*(k.z + z*k.w)))/min(k.y + z*(2.*k.z + 3.*z*k.w), -1e-4), 0., 1.);
        float s = dot(e + z*(u + z*(q + z*r)), side)/mouth;
        if (abs(s) >= 1.) continue;
        float tc = m - dir*go*z, own = dir > 0. ? tc*dt : (slices - 1. - tc)*dt, x = since(j, loop ? own + 8.*(slices - 1.)*dt : own);
        if (x < 0.) continue;
        float a1 = abs(start - tc)*dt;
        vec4 found = paint(j, s, x, dir, a1);
        if (found.a > .02) age = min(age, a1);
        found *= (1. - there)*smoothstep(life, life - .8, a1);
        sum += exp(-a1/fade)*found; there += found.a;
      }
      p = end;
      if (there > .985) break;
    }
    m = layer*hop; layer -= dir; go = hop;
  }
  return sum;
}
// For each kind of ink how young and how old it is hereabouts; nothing where there is none.
vec4 marked(vec2 x, float m) {
  ivec2 at = ivec2(floor((.5 + .5*x/reach)*vec2(atlas.xy))); int k = int(floor(m/pitch + .5));
  if (loop) k = k%int((slices - 1.)/pitch + .5);
  return any(lessThan(at, ivec2(0))) || any(greaterThanEqual(at, atlas.xy)) ? vec4(0.) : texelFetch(marks, ivec2(k%atlas.z, k/atlas.z)*atlas.xy + at, 0);
}
void main() {
  vec2 at = 2.*(uv + jitter) - 1., x = view.xy + at*view.zw; float m = now/dt;
  if (block) { x = mix(cut.xy, cut.zw, .5 + .5*at.x); m = (.5 + .5*at.y)*(slices - 1.); }
  vec4 w = masked ? marked(x, m) : vec4(1.);
  age = 1e3; there = 0.; vec4 a = w.x > 0. ? ink(x, m, 1., w.xy) : vec4(0.); float since = age, fills = there;
  age = 1e3; there = 0.; vec4 b = w.z > 0. ? ink(x, m, -1., w.zw) : vec4(0.); float until = age;
  // No two things are in one place. What came out of one mouth and will go into another is claimed by both kinds: it belongs to the
  // one that is nearer in time, so it changes hands half-way, and a line of light shows where. Or else the two put each other out.
  // The line is as wide everywhere, for the slope of the difference says how many dots away it is; where the ink is drawn out so thin
  // that a dot holds many moments there is none.
  float late = until - since, slope = length(vec2(dFdx(late), dFdy(late))), off = late/clamp(slope, 1e-5, .1), mine = meet == 1 ? 0. : clamp(.5 + off, 0., 1.), its = meet == 1 ? 0. : 1. - mine;
  colour = a*(1. - there*(1. - mine)) + b*(1. - fills*(1. - its));
  if (meet == 0) colour.rgb += fills*there*exp(-.5*off*off)*smoothstep(.1, .03, slope)*vec3(1.,.96,.88);
}`;

// Moving ink is one look a pixel, often of a coarser picture, so its edges have stairs. They are smoothed along the edge and
// not across it (after Lottes, FXAA, 2009), dot by dot of that picture. Ink drawn out thinner than a dot is hit here and missed
// there; the mean of the dots around it stands for it. Ink at rest is averaged over many looks and needs none of this.
const EVEN = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D ink, small; uniform vec2 px;
float bright(vec4 c) { float l = dot(c.rgb, vec3(.3, .59, .11)); return l/(1. + l); }
void main() {
  vec4 m = texture(ink, uv); float a = bright(texture(ink, uv + vec2(-px.x, px.y))), b = bright(texture(ink, uv + px)), c = bright(texture(ink, uv - px)), d = bright(texture(ink, uv + vec2(px.x, -px.y))), e = bright(m);
  float low = min(e, min(min(a, b), min(c, d))), high = max(e, max(max(a, b), max(c, d))); colour = m; if (high - low < .03) return;
  vec2 way = vec2(c + d - a - b, b + d - a - c); // along the edge
  way = clamp(way/(min(abs(way.x), abs(way.y)) + max((a + b + c + d)*.03, 1./128.)), -6., 6.)*px;
  vec4 near = .5*(texture(ink, uv - way/6.) + texture(ink, uv + way/6.)), wide = .5*near + .25*(texture(ink, uv - .5*way) + texture(ink, uv + .5*way)); float w = bright(wide);
  vec4 round = textureLod(small, uv, 0.);
  colour = mix(round, w < low || w > high ? near : wide, smoothstep(.1, .3, bright(round)/high));
}`;

const FINISH = `#version 300 es
precision highp float;
in vec2 uv; out vec4 colour;
uniform sampler2D ink, small; uniform float glow, shots, dim, soft; uniform vec3 ground;
// a coarser picture is enlarged by a cubic spline, which leaves no corners: four looks that the chip blends (Sigg and Hadwiger, 2005)
vec4 enlarged() {
  vec2 n = vec2(textureSize(ink, 0)), x = uv*n - .5, i = floor(x), f = x - i, g = 1. - f;
  vec2 a = g*g*g/6., b = (4. - 6.*f*f + 3.*f*f*f)/6., d = f*f*f/6., c = 1. - a - b - d, u = a + b, v = c + d, p = (i - .5 + b/u)/n, q = (i + 1.5 + d/v)/n;
  return u.y*(u.x*texture(ink, p) + v.x*texture(ink, vec2(q.x, p.y))) + v.y*(u.x*texture(ink, vec2(p.x, q.y)) + v.x*texture(ink, q));
}
void main() {
  vec4 a = texture(ink, uv)/shots; if (soft > 0.) a = mix(a, enlarged()/shots, soft);
  vec3 far = (textureLod(small, uv, 1.).rgb + textureLod(small, uv, 2.5).rgb + textureLod(small, uv, 4.).rgb)/(3.*shots);
  vec3 c = a.rgb + glow*far*(1. - .6*a.a);
  c = ground*(1. - dim*a.a) + dim*c/(1. + .22*max(c.r, max(c.g, c.b)));
  colour = vec4(pow(min(c*1.14, 1.), vec3(.92)), 1.);
}`;

function program(gl, fs, vs = VS) {
  const p = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const at = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); at[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
  return { p, at };
}

/**
 * A painter on a canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {object} o  { cell: the size of a cell of the flow's slices, in the plane; hopCell: of the hops' }
 */
export function createPainter(canvas, { cell = 0.03, hopCell = 0.01 } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This page needs WebGL 2.');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This page needs a graphics chip that can draw into half floats.');
  // the nets are carried in full floats; a chip that cannot draw those walks everywhere, and is slower
  const nets = !!gl.getExtension('EXT_color_buffer_float'), most = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  const bake = program(gl, BAKE), leap = program(gl, HOP), ink = program(gl, INK), small = program(gl, SMALL), even = program(gl, EVEN), finish = program(gl, FINISH), cast = nets && program(gl, NET), mark = nets && program(gl, MARK, MARK_VS);
  const vao = gl.createVertexArray(), into = gl.createFramebuffer(), four = gl.createFramebuffer();
  const table = gl.createTexture(), wet = gl.createTexture(), evened = gl.createTexture(), glowing = gl.createTexture(), ping = [gl.createTexture(), gl.createTexture()];
  /** What one film needs on the chip. There are two: one is drawn from while the next film is made ready in the other. */
  const reel = () => ({ film: null, reach: [1.25, 1.25], coarser: 1, hop: 4, layers: 0, volume: null, hops: null, shape: '', room: 0, hopRoom: 0, busy: gl.createTexture(), born: gl.createTexture(), net: null, netShape: '', netKey: '', charted: false, marks: gl.createTexture(), atlas: [0, 0], atlasShape: '' });
  let front = reel(), back = reel(), making = null, over = 0, dry = '', pinged = '';

  const bind = (unit, kind, texture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, texture); };
  const filter = (kind, how) => {
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(kind, k, how);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(kind, k, gl.CLAMP_TO_EDGE);
  };
  const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  const begin = (shader, frame, w, h) => { gl.disable(gl.BLEND); gl.bindVertexArray(vao); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, w, h); gl.useProgram(shader.p); return shader.at; };
  const onFilm = (at, r) => {
    bind(1, gl.TEXTURE_3D, r.volume);
    gl.uniform1i(at.film, 1); gl.uniform2f(at.reach, ...r.reach); gl.uniform1f(at.slices, r.film.setup.K + 1); gl.uniform1f(at.room, r.room);
    gl.uniform1i(at.loop, r.film.setup.loop ? 1 : 0); gl.uniform1f(at.dt, r.film.setup.T / r.film.setup.K);
  };
  /** Hang four layers of a texture, from `first` on, in the frame; those past the end are left out. */
  const hang = (texture, first, end) => {
    const on = [0, 1, 2, 3].map((i) => first + i < end);
    on.forEach((yes, i) => gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, yes ? texture : null, 0, yes ? first + i : 0));
    gl.drawBuffers(on.map((yes, i) => (yes ? gl.COLOR_ATTACHMENT0 + i : gl.NONE)));
  };

  /** Make a film ready in a reel, one pass at a time: each step sets up all it needs, for pictures are drawn in between. It
   *  yields what the pass costs: about the milliseconds that a good laptop's chip takes for it. */
  function* make(r, film, view, how) {
    const { wide, table: rows, setup: { K, T } } = film, K1 = K + 1, reach = [view[2] + 0.25, view[3] + 0.25];
    let hop = Math.max(1, Math.round(HOP_TIME * K / T));
    while (K % hop) hop--;
    const layers = K / hop + 1, coarser = Math.max(1, Math.sqrt(reach[0] * reach[1] / LARGE)), [w, h, hw, hh] = [cell, hopCell].flatMap((size) => reach.map((v) => Math.round(2 * v / (size * coarser))));
    Object.assign(r, { film, reach, coarser, hop, layers, netKey: '' });
    if (r.shape !== [w, h, hw, hh].join() || r.room < K1 || r.hopRoom < layers) {
      Object.assign(r, { shape: [w, h, hw, hh].join(), room: Math.max(K1, ROOM), hopRoom: Math.max(layers, HOP_ROOM) }); gl.deleteTexture(r.volume); gl.deleteTexture(r.hops);
      bind(1, gl.TEXTURE_3D, r.volume = gl.createTexture()); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA16F, w, h, r.room); filter(gl.TEXTURE_3D, gl.LINEAR);
      bind(2, gl.TEXTURE_2D_ARRAY, r.hops = gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, hw, hh, r.hopRoom); filter(gl.TEXTURE_2D_ARRAY, gl.LINEAR);
    }
    bind(0, gl.TEXTURE_2D, table); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, K1, 0, gl.RGBA, gl.FLOAT, rows); filter(gl.TEXTURE_2D, gl.NEAREST);
    for (let m = 0; m < K1; m += 4) {
      const at = begin(bake, four, w, h);
      bind(0, gl.TEXTURE_2D, table); gl.uniform1i(at.blobs, 0); gl.uniform2f(at.reach, ...reach); gl.uniform1f(at.blur, film.blur); gl.uniform1i(at.first, m);
      hang(r.volume, m, K1); full(); yield w * h * wide / 6e6;
    }
    for (let l = 0; l < layers; l += 4) {
      const at = begin(leap, four, hw, hh);
      onFilm(at, r); gl.uniform1f(at.hop, hop); gl.uniform1f(at.first, l * hop);
      hang(r.hops, l, layers); full(); yield 0.12;
    }
    if (how?.jets) yield* weave(r, how);
  }

  /** Which jets blow in which hop, and the nets on their ink. */
  const netKeyOf = ({ jets, life = 5, mouth = MOUTH }) => JSON.stringify([life, mouth, jets.map((j) => [j.x, j.y, j.angle, j.time, j.phase, j.rounds, j.blow])]);
  function* weave(r, { jets, life = 5, mouth = MOUTH }) {
    const { setup } = r.film, { T, K, loop } = setup, all = [], live = new Uint32Array(2 * r.layers), pad = T / K, H = (r.hop * T) / K;
    let long = 0;
    jets.forEach((jet, j) => {
      for (const [a, b] of rounds(jet, setup)) for (const side of [1, -1]) {
        if (jet.time !== 0 && jet.time !== side) continue;
        all.push([jet.x, jet.y, Math.cos(jet.angle), Math.sin(jet.angle), side, a, b - a, mouth]);
        long = Math.max(long, b - a);
        // a hop ends at a layer: forward ink walks down to it, backward ink up to it
        for (let l = 0; l < r.layers; l++) for (const shift of loop ? [-T, 0, T] : [0]) {
          const from = side > 0 ? l * H : T - l * H; // the hop in the jet's own time, from its end on
          if (from + H + pad > a + shift && from - pad < b + shift) live[l + (side > 0 ? 0 : r.layers)] |= 1 << j;
        }
      }
    });
    bind(4, gl.TEXTURE_2D, r.busy); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, r.layers, 2, 0, gl.RED_INTEGER, gl.UNSIGNED_INT, live); filter(gl.TEXTURE_2D, gl.NEAREST);
    r.netKey = netKeyOf({ jets, life, mouth });
    r.charted = nets && all.length * ACROSS <= most;
    if (r.charted) yield* chart(r, all, { life, long, H });
  }

  /** The nets on the ink of all the film's rounds, and then the maps. */
  function* chart(r, all, { life, long, H }) {
    const { T, K, loop } = r.film.setup, many = all.length, along = many > 24 ? 49 : 64, high = many * ACROSS, steps = Math.ceil((Math.min(life, T) + long) / H) + 2; // a longer step would miss a stir, or a turn round a fast eddy
    if (many) {
      bind(5, gl.TEXTURE_2D, r.born); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 2, many, 0, gl.RGBA, gl.FLOAT, new Float32Array(all.flat())); filter(gl.TEXTURE_2D, gl.NEAREST);
      if (r.netShape !== [along, high, steps].join()) {
        r.netShape = [along, high, steps].join(); gl.deleteTexture(r.net);
        bind(6, gl.TEXTURE_2D_ARRAY, r.net = gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG16F, along, high, steps); filter(gl.TEXTURE_2D_ARRAY, gl.NEAREST);
      }
      if (pinged !== [along, high].join()) {
        pinged = [along, high].join();
        for (const t of ping) { bind(7, gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, along, high, 0, gl.RG, gl.FLOAT, null); filter(gl.TEXTURE_2D, gl.NEAREST); }
      }
    }
    for (let k = 0; many && k <= steps; k++) { // each pass makes step k and files step k - 1
      const at = begin(cast, four, along, high);
      onFilm(at, r); bind(5, gl.TEXTURE_2D, r.born); bind(7, gl.TEXTURE_2D, ping[1 - (k % 2)]);
      gl.uniform1i(at.born, 5); gl.uniform1i(at.before, 7); gl.uniform1f(at.leap, r.hop); gl.uniform1f(at.along, along); gl.uniform1f(at.k, k);
      for (const i of [2, 3]) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, null, 0, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ping[k % 2], 0);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, k ? r.net : null, 0, Math.max(0, k - 1));
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, k ? gl.COLOR_ATTACHMENT1 : gl.NONE]);
      full(); yield 0.1;
    }
    const [mw, mh] = r.atlas = r.reach.map((v) => Math.ceil(2 * v / (MAP_CELL * r.coarser))), W = mw * MAPS, Y = mh * Math.ceil(r.layers / MAPS);
    if (r.atlasShape !== [W, Y].join()) {
      r.atlasShape = [W, Y].join();
      bind(7, gl.TEXTURE_2D, r.marks); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, Y, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); filter(gl.TEXTURE_2D, gl.NEAREST);
    }
    for (let k = 0; k < r.layers; k += 4) {
      bind(7, gl.TEXTURE_2D, null); const at = begin(mark, into, W, Y);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.marks, 0);
      if (!k) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
      if (!many) return;
      gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE); gl.enable(gl.SCISSOR_TEST);
      bind(5, gl.TEXTURE_2D, r.born); bind(6, gl.TEXTURE_2D_ARRAY, r.net);
      gl.uniform1i(at.net, 6); gl.uniform1i(at.born, 5); gl.uniform2f(at.reach, ...r.reach); gl.uniform2f(at.cell, 2 * r.reach[0] / mw, 2 * r.reach[1] / mh); gl.uniform1i(at.loop, loop ? 1 : 0);
      gl.uniform1f(at.about, H / 2 + 0.002); gl.uniform1f(at.span, T); gl.uniform1f(at.leap, H); gl.uniform1f(at.life, life); gl.uniform1f(at.along, along);
      for (let i = k; i < Math.min(k + 4, r.layers); i++) {
        const box = [(i % MAPS) * mw, Math.floor(i / MAPS) * mh, mw, mh];
        gl.viewport(...box); gl.scissor(...box); gl.uniform2f(at.corner, box[0], box[1]); gl.uniform1f(at.now, i * H);
        for (const image of loop && long > 1 ? [0, 1] : [0]) { gl.uniform1f(at.image, image); gl.drawArrays(gl.POINTS, 0, Math.ceil((along - 1) / BLOCK) * Math.ceil((ACROSS - 1) / BLOCK) * many); }
      }
      gl.disable(gl.SCISSOR_TEST); gl.blendEquation(gl.FUNC_ADD);
      yield many / 24;
    }
  }

  const one = new Uint8Array(4);
  const painter = {
    /** Wait until the chip has drawn what it was asked for. */
    finish() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one); },
    /**
     * Take a solved film. Its flow is baked, slice by slice, over a plane that reaches a little past the view.
     * @param {object} how  { jets, life, mouth }: as they will be drawn; and `slowly`: make it ready behind the film on show, by more()
     */
    load(film, view, { slowly = false, ...how } = {}) { making = make(back, film, view, how); over = 0; if (!slowly) painter.more(Infinity); },
    /** Go on with the film being made ready, for about so many milliseconds of a good chip; a pass that takes longer is paid for the
     *  next time. True when nothing is waiting: then the new film is on show. */
    more(ms) {
      for (over += ms; making && over > 0;) { const { done, value } = making.next(); if (done) { making = null; [front, back] = [back, front]; } else over -= value; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return !making;
    },
    /**
     * Draw the film at a moment. `shot` counts the pictures of a still that are averaged: 0 starts anew.
     * @param {object} o  { now, view: [x, y, half width, half height], jets, life, fade, meet, cue, mouth, bands, glow, scale, shot, cut }
     */
    draw({ now, view, jets, life = 5, fade = 5, meet = 1, cue = 0, mouth = MOUTH, bands = 0.26, glow = 0.35, scale = 1, shot = 0, cut = null, dim = 1, ground = [0, 0, 0], masked = true }) {
      const w = Math.max(8, Math.round(canvas.width * scale)), h = Math.max(8, Math.round(canvas.height * scale)), [sw, sh] = [w, h].map((v) => (v + 3) >> 2), r = front;
      if (r.netKey !== netKeyOf({ jets, life, mouth })) for (const _ of weave(r, { jets, life, mouth }));
      masked = masked && r.charted;
      if (dry !== `${w},${h}`) {
        dry = `${w},${h}`; shot = 0;
        for (const t of [evened, wet]) { bind(3, gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); filter(gl.TEXTURE_2D, gl.LINEAR); }
        bind(0, gl.TEXTURE_2D, glowing); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, sw, sh, 0, gl.RGBA, gl.HALF_FLOAT, null); filter(gl.TEXTURE_2D, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      bind(3, gl.TEXTURE_2D, null);
      let at = begin(ink, into, w, h);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wet, 0);
      if (shot) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); }
      const { T, K, loop } = r.film.setup, flat = (f) => new Float32Array(jets.flatMap(f));
      onFilm(at, r); bind(2, gl.TEXTURE_2D_ARRAY, r.hops); bind(4, gl.TEXTURE_2D, r.busy); bind(7, gl.TEXTURE_2D, r.marks);
      gl.uniform1i(at.hops, 2); gl.uniform1i(at.busy, 4); gl.uniform1i(at.marks, 7); gl.uniform1i(at.masked, masked ? 1 : 0); gl.uniform3i(at.atlas, ...r.atlas, MAPS); gl.uniform1f(at.pitch, r.hop);
      gl.uniform4f(at.view, ...view); gl.uniform1i(at.block, cut ? 1 : 0); gl.uniform4f(at.cut, ...(cut ?? [0, 0, 0, 0]));
      const [jx, jy] = shot ? [(shot * 0.7548776662) % 1 - 0.5, (shot * 0.5698402910) % 1 - 0.5] : [0, 0];
      gl.uniform2f(at.jitter, jx / w, jy / h);
      gl.uniform1f(at.now, now); gl.uniform1f(at.hop, r.hop); gl.uniform1f(at.life, life); gl.uniform1f(at.fade, fade); gl.uniform1f(at.mouth, mouth); gl.uniform1f(at.bands, bands);
      gl.uniform1i(at.count, jets.length); gl.uniform1i(at.meet, meet); gl.uniform1i(at.cue, cue);
      if (jets.length) {
        gl.uniform4fv(at.jets, flat((j) => [j.x, j.y, Math.cos(j.angle), Math.sin(j.angle)]));
        gl.uniform4fv(at.looks, flat((j) => { const { each, first, blow } = beat(j, r.film.setup); return [j.time, each, first, blow]; }));
        gl.uniform4fv(at.more, flat((j) => [beat(j, r.film.setup).n, 0, 0, 0]));
        gl.uniform3fv(at.deep, flat((j) => j.deep)); gl.uniform3fv(at.light, flat((j) => j.light));
      }
      full();
      bind(0, gl.TEXTURE_2D, null); at = begin(small, into, sw, sh);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glowing, 0);
      bind(3, gl.TEXTURE_2D, wet); gl.uniform1i(at.ink, 3); gl.uniform2f(at.px, 1 / w, 1 / h);
      full();
      bind(0, gl.TEXTURE_2D, glowing); gl.generateMipmap(gl.TEXTURE_2D);
      if (!shot) {
        at = begin(even, into, w, h);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, evened, 0);
        gl.uniform1i(at.ink, 3); gl.uniform1i(at.small, 0); gl.uniform2f(at.px, 1 / w, 1 / h);
        full();
        bind(3, gl.TEXTURE_2D, evened);
      }
      at = begin(finish, null, canvas.width, canvas.height);
      gl.uniform1i(at.ink, 3); gl.uniform1i(at.small, 0); gl.uniform1f(at.glow, glow); gl.uniform1f(at.shots, shot + 1); gl.uniform1f(at.soft, Math.min(1, 2.5 * (canvas.width / w - 1))); gl.uniform1f(at.dim, dim); gl.uniform3f(at.ground, ...ground);
      full();
    },
    /** The ink of a picture drawn small and without its glow, as light: four numbers to a dot. */
    sample(o) {
      painter.draw({ ...o, scale: 160 / canvas.width, shot: 0 });
      const [w, h] = dry.split(',').map(Number), light = new Float32Array(4 * w * h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wet, 0);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, light); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return light;
    },
  };
  return painter;
}
