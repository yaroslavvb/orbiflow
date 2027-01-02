// The candidates, each a print as Mini has them: an id, a name, a shader and what that reads of the surface.
//
// A pattern is a rule for a point seen from the nearest site (sites.js) or from the middle of its tile (tile.js). Both are
// given in a frame that belongs to the copy, so a mirror image of the copy has the mirror image of the rule, and nothing
// here asks which surface it is on.
import { range, TAU } from '../mini/math.js';
import { prints } from '../mini/prints.js';
import quotient from '../mini/prints/quotient.js';
import { MOST, sitesOf, standing } from './sites.js';
import { SIDES, cornersAt, evenSeed, tileOf } from './tile.js';

/** What a hand can set, with what it is at the start: [low, high, step, start, name, what it says at its two ends]. */
export const KNOBS = {
  stir: [-1, 1, 0.01, 0.34, 'Stir', 'left', 'right'],
  lean: [-1, 1, 0.01, 0.45, 'Lean', 'left', 'right'],
  size: [0.3, 1, 0.01, 0.94, 'Size', 'small', 'touching'],
  bend: [-1, 1, 0.01, 0.55, 'Bend', 'in', 'out'],
  slant: [-90, 90, 1, 32, 'Slant', '−90°', '90°'],
  pitch: [2, 14, 0.5, 6, 'Stripes', 'few', 'many'],
  figure: [0.3, 1.6, 0.01, 1.1, 'Figure', 'small', 'large'],
  turn: [-180, 180, 1, 0, 'Turn', '−180°', '180°'],
  line: [0, 3, 0.05, 1, 'Lines', 'none', 'bold'],
  contrast: [0.1, 1, 0.01, 0.8, 'Contrast', 'quiet', 'strong'],
};
export const FIGURES = ['comma', 'F', 'R', 'foot', 'arrow', 'circle'];
export const COLOURS = ['one', 'hands', 'places', 'conway'];
export const usual = () => ({ ...Object.fromEntries(Object.entries(KNOBS).map(([k, v]) => [k, v[3]])), shape: 0, colours: 1, day: 0, seed: null });

const common = `
  uniform float stir, lean, size_, bend, slant, pitch, figure, turn_, linew, contrast;
  uniform int shape, colours, day;
  const vec3 PLACE[12] = vec3[](${'0072B2 D55E00 009E73 B65FCF E69F00 56B4E9 CC79A7 8C6D1F 6F7FE8 2F9E44 44AA99 BB5566'
    .split(' ')
    .map((h) => `vec3(${h.match(/../g).map((x) => (parseInt(x, 16) / 255).toFixed(4))})`)});
  vec3 groundOf() { return day == 1 ? vec3(.965,.968,.975) : vec3(.085,.09,.11); }
  vec3 inkLine() { return day == 1 ? vec3(.07,.09,.13) : vec3(.03,.04,.06); }
  // A colour for a side and a place. mirrored: the place lies on a mirror.
  vec3 hueOf(float hand, int place, bool mirrored) {
    if (colours == 1) return mirrored ? vec3(.56,.59,.64) : hand > 0. ? vec3(.16,.50,.78) : vec3(.90,.50,.13);
    if (colours == 2) return PLACE[place%12];
    if (colours == 3) return mirrored ? vec3(.82,.20,.22) : vec3(.13,.42,.80);
    return vec3(.16,.50,.78);
  }
  // The same colour from its deep tone, 0, to its light one, 1.
  vec3 toned(vec3 hue, float t) {
    t = .5+(t-.5)*contrast;
    return t < .5 ? mix(hue*.34,hue,2.*t) : mix(hue,mix(hue,vec3(1.),.74),2.*t-1.);
  }
  float cover_(float d, float px) { return clamp(.5-d/max(px,1e-6),0.,1.); } // of a pixel, by what ends d away
  float stroke(float d, float half_, float px) { return clamp(half_/px+.5-abs(d)/px,0.,1.)*min(1.,2.*half_/px+.25); }
  float sineOf(float d) { return curvature > 0. ? sin(d) : curvature < 0. ? sinh(d) : d; }
  float farFrom(vec3 w) { float r = length(w.xy); return curvature > 0. ? atan(r,w.z) : curvature < 0. ? asinh(r) : r; }
  vec2 about(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c*v.x-s*v.y,s*v.x+c*v.y); }
  // A point as the frame of a motion has it.
  vec3 seenIn(vec4 into, float hand, vec3 p) { return placeOf(after(into,hand,stand(p))); }
`;

const siteGLSL = `
  uniform vec4 siteIn[${MOST}], siteAt[${MOST}], siteIs[${MOST}]; // into its frame, out of it, and order, reach, number, kind
  uniform vec2 siteCorner[${MOST}];
  uniform int sites;
  struct Site {
    int i, number; vec3 w;
    float hand, order, reach;
    float far;    // from the site, or for a cusp from its horocycle, less inside
    float phase;  // how far round it the point is, in parts that the site's own turn brings into each other. At a corner
                  // from one mirror, 0, to the next one, .5
    float round_; // how fast that goes, in parts a unit of length
    float edge;   // how far the next site's ground is
    bool mirrored, ideal;
  };
  uniform vec3 mirrorAt[WALLS]; // zeros for a side that is none. (Mini's own walls are seen from the eye, not from the cell)
  // How far the nearest mirror is, for a point of the cell.
  float toMirror(vec3 p) {
    float d = 1e5;
    for (int i = 0; i < WALLS; i++) if (dot(mirrorAt[i],mirrorAt[i]) > 0.) d = min(d,abs(edgeDistance(dot(mirrorAt[i],p))));
    return d;
  }
  Site nearest(vec3 p) {
    float first = 1e9, second = 1e9;
    Site s; s.i = 0;
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= sites) break;
      vec4 is = siteIs[i];
      float hand = is.w < 0. ? -1. : 1.; int kind = int(abs(is.w)+.5)-1;
      vec3 w = seenIn(siteIn[i],hand,p);
      float d = (kind > 1 ? log(max(1e-9,w.y+w.z)) : farFrom(w))-is.y;
      if (d < first) { second = first; first = d; s.i = i; s.w = w; } else second = min(second,d);
    }
    vec4 is = siteIs[s.i]; int kind = int(abs(is.w)+.5)-1;
    s.hand = sign(is.w); s.order = is.x; s.reach = is.y; s.number = int(is.z+.5);
    s.mirrored = kind == 1 || kind == 3; s.ideal = kind > 1;
    s.far = first+s.reach; s.edge = .5*(second-first);
    if (s.ideal) { float y = s.w.y+s.w.z; s.phase = -s.w.x/y*s.order; s.round_ = s.order*y; }
    else { s.phase = atan(s.w.y,s.w.x)/TAU*s.order; s.round_ = s.order/(TAU*max(1e-5,abs(sineOf(s.far)))); }
    if (s.mirrored) s.phase = .5-abs(fract(s.phase)-.5);
    return s;
  }`;

const tileGLSL = `
  uniform vec4 sideIn[${SIDES}], sideOver[${SIDES}]; // into the frame of a side, and over it, back into the tile
  uniform vec3 sideLine[${SIDES}];
  uniform vec4 sideIs[${SIDES}]; // from, to, bow, wave
  uniform vec4 sideHas[${SIDES}]; // the hand of the motion over it, whether it shows, the angle to its neighbor
  uniform vec4 tileIn;
  uniform int sideCount;
  uniform float tileIn_;
  struct Tile {
    vec3 p;        // the point, in the tile about the seed
    float hand;    // of the steps there
    vec2 at;       // the point from the seed, in parts of the way to the nearest side
    float edge;    // how far the side of the tile is
    int side;      // and which one that is
  };
  float bentBy(int i, vec3 w) {
    vec4 is = sideIs[i];
    if (is.y-is.x < 1e-4) return 0.;
    float t = curvature > 0. ? atan(w.x,w.z) : curvature < 0. ? arsinh(w.x/max(1.,sqrt(1.+w.y*w.y))*1.) : w.x;
    float u = clamp((2.*t-is.x-is.y)/(is.y-is.x),-1.,1.), v = 1.-u*u;
    return bend*(.34*is.z*v*v+.62*is.w*u*v)*min(.9,.5*(is.y-is.x));
  }
  float beyond(int i, vec3 p, out vec3 w) {
    w = seenIn(sideIn[i],1.,p);
    return edgeDistance(w.y);
  }
  Tile tileAt(vec3 p, bool bent) {
    Tile t; t.hand = 1.;
    for (int n = 0; n < 24; n++) {
      int wall = -1; float most = 1e-6;
      for (int i = 0; i < ${SIDES}; i++) {
        if (i >= sideCount) break;
        float d = dot(sideLine[i],p);
        if (d > most) { most = d; wall = i; }
      }
      if (wall < 0) break;
      p = seenIn(sideOver[wall],sideHas[wall].x,p); t.hand *= sideHas[wall].x;
    }
    t.edge = 1e5; t.side = 0;
    int over = -1;
    for (int i = 0; i < ${SIDES}; i++) {
      if (i >= sideCount) break;
      if (sideHas[i].y < .5) continue;
      vec3 w; float d = beyond(i,p,w);
      if (bent && abs(d) < 1.2) d -= bentBy(i,w);
      if (-d < t.edge) { t.edge = -d; t.side = i; }
    }
    if (t.edge < 0.) { p = seenIn(sideOver[t.side],sideHas[t.side].x,p); t.hand *= sideHas[t.side].x; t.edge = -t.edge; }
    t.p = p;
    vec3 w = seenIn(tileIn,1.,p);
    t.at = w.xy/max(1e-7,length(w.xy))*farFrom(w)/tileIn_;
    return t;
  }`;

// ---- what the shaders read

const known = new WeakMap();
/** The sites and the tile of a scene, made once. */
export function groundOf(scene) {
  let own = known.get(scene);
  if (!own) known.set(scene, (own = { sites: sitesOf(scene) }));
  return own;
}
const pad = (list, size, n) => Object.assign(Array(size * n).fill(0), list.flat());
const tagOf = (s) => (s.kind + 1) * (s.hand < 0 ? -1 : 1);
function siteUniforms(scene) {
  const own = groundOf(scene), { G } = scene, { list } = own.sites;
  return (own.siteValues ??= {
    sites: list.length,
    mirrorAt: scene.normals.flatMap((n, i) => (scene.walls[i]?.what.type === 'mirror' ? n : [0, 0, 0])),
    siteIn: pad(list.map((s) => G.spinor(G.inverse(standing(s)))), 4, MOST),
    siteAt: pad(list.map((s) => G.spinor(standing(s))), 4, MOST),
    siteIs: pad(list.map((s) => [s.kind >= 2 ? 1 / s.period : s.order, s.reach, s.number, tagOf(s)]), 4, MOST),
  });
}
export const seedOf = (scene, knobs) => (knobs.seed === 'even' ? (groundOf(scene).even ??= evenSeed(scene, groundOf(scene).sites.motions)) : (knobs.seed ?? scene.center));
export function tileFor(scene, knobs) {
  const own = groundOf(scene), seed = seedOf(scene, knobs);
  if (own.seed !== seed) Object.assign(own, { seed, tile: tileOf(scene, seed), corners: null });
  return own.tile;
}
function tileUniforms(scene, knobs) {
  const { G } = scene, own = groundOf(scene), tile = tileFor(scene, knobs), { sides } = tile;
  if (own.tileFrom === tile) return own.tileValues;
  own.tileFrom = tile;
  return (own.tileValues = {
    sideCount: sides.length,
    tileIn: G.spinor(G.inverse(tile.frame)),
    tileIn_: tile.inradius,
    sideLine: pad(sides.map((s) => s.normal), 3, SIDES),
    sideOver: pad(sides.map((s) => G.spinor(s.inward)), 4, SIDES),
    sideIn: pad(sides.map((s) => G.spinor(G.inverse(s.frame))), 4, SIDES),
    sideIs: pad(sides.map((s) => [s.from, s.to, s.bow, s.wave]), 4, SIDES),
    sideHas: pad(sides.map((s) => [s.hand, s.shown ? 1 : 0, s.angle, 0]), 4, SIDES),
  });
}
function cornerUniforms(scene, knobs) {
  const own = groundOf(scene);
  tileFor(scene, knobs);
  own.corners ??= { siteCorner: pad(cornersAt(scene, own.sites, own.seed), 2, MOST) };
  return own.corners;
}
const knobUniforms = (k) => ({
  ...{ stir: k.stir, lean: k.lean, size_: k.size, bend: k.bend, slant: (k.slant * TAU) / 360, pitch: k.pitch },
  ...{ figure: k.figure, turn_: (k.turn * TAU) / 360, linew: k.line, contrast: k.contrast },
  ...{ shape: k.shape, colours: k.colours, day: k.day },
});

// ---- the patterns

const stirred = `
  ${quotient.glsl.replace('vec3 paint(Sample s)', 'vec3 pieces(Sample s)')}
  // Turn what lies about a site, all the way in its middle and not at all where its disc ends. Nothing of the surface's
  // symmetry is lost: a turn about the site goes with it, and a mirror image is turned the other way.
  vec3 paint(Sample s) {
    Site a = nearest(s.p);
    if (!a.mirrored && a.far < a.reach) {
      float hand = a.hand;
      vec3 w = a.w, r = placeDelta(siteIn[a.i],hand,s.p,s.right), u = placeDelta(siteIn[a.i],hand,s.p,s.up);
      if (a.ideal) {
        float y = w.y+w.z, g = 1.-exp(a.far-a.reach), T = 1./a.order, t = -2.*stir*T*g*g;
        float dg = -exp(a.far-a.reach)/y;
        mat3 h = horo(t); vec3 q = h*w, k = vec3(q.y+q.z,-q.x,q.x);
        r = h*r+k*(-4.*stir*T*g*dg*(r.y+r.z)); u = h*u+k*(-4.*stir*T*g*dg*(u.y+u.z));
        w = q;
      } else {
        float m = sineOf(a.reach); m *= m;
        float g = 1.-dot(w.xy,w.xy)/m, by = stir*TAU/2.*g*g, slope = -2.*stir*TAU/2.*g/m;
        vec2 q = about(w.xy,by);
        r.xy = about(r.xy,by)+vec2(-q.y,q.x)*slope*2.*dot(w.xy,r.xy);
        u.xy = about(u.xy,by)+vec2(-q.y,q.x)*slope*2.*dot(w.xy,u.xy);
        w.xy = q;
      }
      mat3 back = matrixOf(siteAt[a.i],hand);
      s.p = back*w; s.right = back*r; s.up = back*u;
    }
    // Light and deep are told inside the copy, not for the one who looks. So a mirror has the same tone on both its sides,
    // and a triangle that is the whole tile has one tone.
    float side = s.hand;
    s.hand = 1.;
    vec3 color = pieces(s);
    if (colours == 1 && side < 0.) color = color.bgr;
    return day == 1 ? mix(color,vec3(1.),.12) : color;
  }`;

const list = [
  {
    id: 'stirred', name: 'Stirred quotient', knobs: ['stir'], sites: true, paints: false,
    glsl: `
      mat3 horo(float t) { float h = .5*t*t; return transpose(mat3(1.,t,t,-t,1.-h,-h,t,h,1.+h)); }
      vec3 placeDelta(vec4 into, float hand, vec3 p, vec3 d) { return matrixOf(into,hand)*d; }
      ${stirred}`,
    more: (scene) => quotient.uniforms(scene),
  },
  {
    id: 'ratchet', name: 'Ratchet', knobs: ['lean', 'contrast', 'line'], sites: true,
    glsl: `
      // The tone climbs all the way round to the next tooth and falls there. Between two mirrors it climbs and comes back.
      vec3 paint(Sample s) {
        Site a = nearest(s.p);
        float px = s.pixel*inradius, t, jump = 0.;
        vec3 hue = hueOf(s.hand*a.hand,a.number,a.mirrored);
        if (a.mirrored) t = 2.*a.phase;
        else {
          float r = a.ideal ? exp(-max(0.,a.far-a.reach+1.)) : a.far/max(.2,a.reach);
          float f = a.phase+lean*.55*(a.ideal ? -a.far*.5 : r);
          t = fract(f);
          float wide = px*length(vec2(a.round_,lean*.55/max(.2,a.reach)));
          t = mix(t,.5,smoothstep(.3,1.,wide));
          t = t > 1.-wide ? mix(t,t-1.,0.)*(1.-t)/max(wide,1e-6) : t;
        }
        t = mix(.5,t,smoothstep(0.,.16*min(1.,abs(a.reach)+.35),a.edge)*.85+.15);
        vec3 color = toned(hue,t);
        return mix(color,inkLine(),.75*stroke(a.edge,.35*linew*dpr*px*.5,px));
      }`,
  },
  {
    id: 'pinwheel', name: 'Pinwheels', knobs: ['lean', 'size', 'line'], sites: true,
    glsl: `
      // A badge on every site: blades that swirl where the plane only turns, and a star with straight arms between mirrors.
      vec3 paint(Sample s) {
        Site a = nearest(s.p);
        float px = s.pixel*inradius, t;
        vec3 hue = hueOf(s.hand*a.hand,a.number,a.mirrored), ground = groundOf();
        float R = a.ideal ? a.reach-(1.-size_)*1.2 : a.reach*size_;
        float rim = a.far-R;
        float r = a.ideal ? 0. : clamp(a.far/R,0.,1.);
        float slope = a.mirrored ? 0. : lean*.9;
        float f = a.phase+(a.ideal ? -slope*.5*(a.far-R) : slope*r*r);
        float wide = px*length(vec2(a.round_,a.ideal ? .5*slope : 2.*slope*r/R));
        // The blades are a half of the way round, thinner toward the middle.
        float g = a.mirrored ? .25-a.phase : abs(fract(f)-.5)-.25;
        float blade = smoothstep(-.5,.5,g/max(wide,1e-6));
        blade = mix(blade,.5,smoothstep(.35,1.1,wide));
        vec3 color = mix(toned(hue,.12),toned(hue,.8),blade);
        color = mix(ground,color,cover_(rim,px));
        vec3 glass = colours == 3 ? vec3(.82,.20,.22) : day == 1 ? vec3(.55,.58,.63) : vec3(.62,.66,.72);
        if (rim > 0.) color = mix(color,glass,stroke(toMirror(s.p),.5*linew*dpr*px,px));
        return mix(color,inkLine(),.8*stroke(rim,.45*linew*dpr*px,px));
      }`,
  },
  {
    id: 'snub', name: 'Snub tiling', knobs: ['contrast', 'line'], sites: true, tile: true, corners: true, seeded: true,
    glsl: `
      // Join each image of the point to its next ones. Round a cone that makes a polygon, turned off every axis.
      vec3 paint(Sample s) {
        float px = s.pixel*inradius;
        Tile t = tileAt(s.p,false);
        vec3 color = toned(hueOf(s.hand*t.hand,0,false),.92);
        if (colours > 1) color = day == 1 ? vec3(.90,.91,.93) : vec3(.80,.82,.86);
        float rim = 1e5;
        for (int i = 0; i < ${MOST}; i++) {
          if (i >= sites) break;
          vec4 is = siteIs[i]; int kind = int(abs(is.w)+.5)-1; vec2 c = siteCorner[i];
          if (is.x < 1.5 && kind < 2) continue;
          if (kind == 0 && is.x < 2.5) continue;
          float hand = sign(is.w), in_;
          vec3 w = seenIn(siteIn[i],hand,s.p);
          if (kind > 1) {
            float T = 1./is.x, y = w.y+w.z, X = w.x/y+c.x, Y = 1./y, at = T*(fract(X/T+.5)-.5);
            if (kind == 2) { at = T*(fract(X/T)-.5); in_ = (at*at+Y*Y-T*T/4.-c.y*c.y)/(2.*sqrt(T*T/4.+c.y*c.y)*Y); }
            else {
              float u = abs(T*(fract(w.x/y/T+.5)-.5)), v = abs(T*(fract(c.x/T+.5)-.5)), q = T/2.-u, z = T/2.-v;
              float a = (u*u+Y*Y-v*v-c.y*c.y)/(2.*sqrt(v*v+c.y*c.y)*Y), b = (q*q+Y*Y-z*z-c.y*c.y)/(2.*sqrt(z*z+c.y*c.y)*Y);
              in_ = min(a,b);
            }
            in_ = arsinh(in_);
          } else if (farFrom(w) > c.y+.02) continue;
          else {
            float n = is.x, half_ = PI/n, a = atan(w.y,w.x), r = length(w.xy), z = curvature == 0. ? 1. : w.z;
            float S = sineOf(c.y), C = curvature > 0. ? cos(c.y) : curvature < 0. ? cosh(c.y) : 1.;
            if (kind == 0) {
              float b = mod(a-c.x,2.*half_)-half_, k = S*cos(half_);
              // the chord stands at the distance whose sine and cosine are as k to C
              float m = curvature == 0. ? 1. : sqrt(C*C+curvature*k*k);
              in_ = curvature == 0. ? k-r*cos(b) : (k*z-C*r*cos(b))/m;
            } else {
              float u = abs(mod(a+half_,2.*half_)-half_), v = abs(mod(c.x+half_,2.*half_)-half_);
              float k1 = S*cos(v), k2 = S*cos(half_-v);
              float m1 = curvature == 0. ? 1. : sqrt(C*C+curvature*k1*k1), m2 = curvature == 0. ? 1. : sqrt(C*C+curvature*k2*k2);
              in_ = curvature == 0. ? min(k1-r*cos(u),k2-r*cos(half_-u)) : min((k1*z-C*r*cos(u))/m1,(k2*z-C*r*cos(half_-u))/m2);
            }
            in_ = edgeDistance(in_);
          }
          if (in_ > -px) {
            vec3 fill = toned(hueOf(s.hand*hand,int(is.z+.5),kind == 1 || kind == 3),colours < 2 ? .28+.4*fract(is.x*.37) : .5);
            color = mix(color,fill,cover_(-in_,px));
            rim = min(rim,abs(in_));
          }
        }
        // The lines go from the middle of the tile straight to its neighbors.
        vec3 w = seenIn(tileIn,1.,t.p); float d = 1e5;
        for (int i = 0; i < ${SIDES}; i++) {
          if (i >= sideCount) break;
          // (a line that leaves the tile by another side is another tile's to draw; round a cone it is the polygon's rim)
          if (sideHas[i].y < .5 || sideIs[i].x > 1e-4 || sideIs[i].y < -1e-4) continue;
          vec2 way = vec2(cos(sideHas[i].z),sin(sideHas[i].z));
          if (dot(way,w.xy) > 0.) d = min(d,abs(edgeDistance(dot(vec2(-way.y,way.x),w.xy))));
        }
        return mix(color,inkLine(),stroke(min(d,rim),.75*linew*dpr*px,px));
      }`,
  },
  {
    id: 'bent', name: 'Bent tiles', knobs: ['bend', 'line', 'contrast'], tile: true, seeded: true,
    glsl: `
      // One tile to a copy, with Escher's edges. A side on a mirror cannot bend.
      vec3 paint(Sample s) {
        float px = s.pixel*inradius;
        Tile t = tileAt(s.p,true);
        float hand = s.hand*t.hand;
        // A tone across the tile, from its tail to its head.
        vec2 v = about(t.at,-turn_);
        vec3 color = toned(hueOf(hand,0,false),clamp(.55+.26*v.x+.1*v.y,0.,1.));
        float p2 = px/tileIn_;
        float eye = length(v-vec2(.34,.3))-.15;
        color = mix(color,vec3(.97),cover_(eye,p2));
        color = mix(color,vec3(.05,.06,.09),cover_(length(v-vec2(.38,.31))-.075,p2));
        return mix(color,inkLine(),stroke(t.edge,.8*linew*dpr*px,px));
      }`,
    extra: ['turn'],
  },
  {
    id: 'figure', name: 'One figure', knobs: ['figure', 'turn', 'line'], tile: true, seeded: true, shaped: true,
    glsl: `
      float box(vec2 p, vec2 a, vec2 b) { vec2 d = abs(p-.5*(a+b))-.5*abs(b-a); return length(max(d,0.))+min(0.,max(d.x,d.y)); }
      float oval(vec2 p, vec2 c, vec2 r) { p -= c; float k = length(p/r); return k*(k-1.)/max(1e-4,length(p/(r*r))); }
      float comma(vec2 p) { // one half of the sign of yin and yang
        p /= .92;
        float side = max(length(p)-1.,-p.x);
        return .92*min(length(p-vec2(0.,.5))-.5,max(side,.5-length(p+vec2(0.,.5))));
      }
      float figureAt(vec2 p) {
        if (shape == 0) return comma(p);
        if (shape == 1) return min(min(box(p,vec2(-.45,-.75),vec2(-.15,.75)),box(p,vec2(-.45,.47),vec2(.5,.75))),box(p,vec2(-.45,-.08),vec2(.28,.18)));
        if (shape == 2) {
          float bowl = abs(length((p-vec2(.08,.36))*vec2(1.,1.))-.27)-.13; bowl = p.x < .08 ? min(box(p,vec2(-.4,.5),vec2(.08,.76)),box(p,vec2(-.4,-.04),vec2(.08,.22))) : bowl;
          vec2 a = p-vec2(.0,.02), b = vec2(.38,-.72); float leg = length(a-b*clamp(dot(a,b)/dot(b,b),0.,1.))-.14;
          return min(min(box(p,vec2(-.5,-.75),vec2(-.22,.76)),bowl),max(leg,-p.y-.75));
        }
        if (shape == 3) {
          float d = min(oval(p,vec2(-.02,.2),vec2(.33,.36)),oval(p,vec2(.05,-.5),vec2(.23,.3)));
          vec2 m = p-vec2(.08,-.15); d = min(d,box(m,vec2(-.14,-.3),vec2(.16,.3))-.02);
          d = min(d,length(p-vec2(-.26,.68))-.15); d = min(d,length(p-vec2(-.03,.73))-.1); d = min(d,length(p-vec2(.15,.67))-.085);
          d = min(d,length(p-vec2(.28,.56))-.075); return min(d,length(p-vec2(.37,.42))-.065);
        }
        if (shape == 4) { // half an arrow
          float shaft = box(p,vec2(-.75,-.1),vec2(.45,.1));
          vec2 a = p-vec2(.75,-.1); float head = max(max(-a.y,(a.x+a.y)*.7071),-(a.x+.72)); return min(shaft,head);
        }
        return abs(length(p)-.6)-.07;
      }
      vec3 paint(Sample s) {
        float px = s.pixel*inradius;
        Tile t = tileAt(s.p,false);
        float hand = s.hand*t.hand, p2 = px/(tileIn_*figure*.95);
        vec2 v = about(t.at/(figure*.95),-turn_);
        vec3 hue = hueOf(hand,0,false), color = groundOf();
        // The ground of a copy, just enough to see where it ends.
        color = mix(color,hue,day == 1 ? .1 : .13);
        color = mix(color,mix(color,hue,.55),stroke(t.edge,.4*linew*dpr*px,px));
        float d = figureAt(v);
        // As in the International Tables: a circle, and one with a comma in it for the other hand.
        if (shape == 5 && hand < 0.) d = min(d,comma(v*2.4)/2.4);
        return mix(color,toned(hue,day == 1 ? .35 : .78),cover_(d,p2));
      }`,
  },
  {
    id: 'grain', name: 'Slanted grain', knobs: ['slant', 'pitch', 'contrast', 'line'], tile: true, seeded: true,
    glsl: `
      // Stripes at one slant in every copy. They meet as a herringbone at a mirror, and as a pinwheel round a cone.
      vec3 paint(Sample s) {
        float px = s.pixel*inradius;
        Tile t = tileAt(s.p,false);
        float a = slant+sideHas[0].z, f = .5*pitch*dot(t.at,vec2(-sin(a),cos(a)));
        float wide = .5*pitch*px/tileIn_;
        float g = abs(fract(f)-.5)-.25, on = smoothstep(-.5,.5,g/max(wide,1e-6));
        on = mix(on,.5,smoothstep(.35,1.1,wide));
        vec3 hue = hueOf(s.hand*t.hand,0,false);
        vec3 color = mix(toned(hue,.2),toned(hue,.82),on);
        return mix(color,inkLine(),.8*stroke(t.edge,.5*linew*dpr*px,px));
      }`,
  },
];

/** The knobs that the running prints read. Who changes one says so by `anew`. */
export const live = { knobs: usual(), version: 0 };
export function valuesFor(pattern, scene, knobs) {
  return {
    ...knobUniforms(knobs),
    ...(pattern.sites && siteUniforms(scene)),
    ...(pattern.tile && tileUniforms(scene, knobs)),
    ...(pattern.corners && cornerUniforms(scene, knobs)),
  };
}
const made = list.map((pattern) => ({
  ...pattern,
  glsl: common + (pattern.sites ? siteGLSL : '') + (pattern.tile ? tileGLSL : '') + pattern.glsl,
  uniforms: (scene) => ({ ...pattern.more?.(scene), ...valuesFor(pattern, scene, live.knobs) }),
  // Mini asks a print that moves for its numbers at every picture. So a slider is seen in the next one.
  create(gpu, scene) {
    let seen = -1;
    return () => {
      const anew = seen !== live.version;
      seen = live.version;
      return { uniforms: valuesFor(pattern, scene, live.knobs), anew };
    };
  },
}));
export const patterns = [{ ...quotient, id: 'quotient', name: 'Quotient (today)', knobs: [] }, ...made];
for (const p of made) if (!prints.some((q) => q.id === p.id)) prints.push(p);
export const patternOf = (id) => patterns.find((p) => p.id === id) ?? patterns[1];
export const figureRange = range(FIGURES.length);
