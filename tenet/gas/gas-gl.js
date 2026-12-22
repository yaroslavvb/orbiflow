// gas-gl.js: the lattice gas on the graphics chip, and its picture.
//
// Two gases that do not feel each other share one lattice: the jets that run forward blow into one, the jets that run
// backward into the other. Each obeys the same law in its own time (rule.js). The backward gas is run once through its own
// time, from the film's end to its start; after that, playing the film un-steps it, by the inverse of the law, and its ink
// gathers by itself into the mouths it is about to have left. Nothing is recorded: a few snapshots only make it quick to
// go to another moment. Both gases lie in one texture, four words to a node, so one pass moves both.

import { LABELS, MOVES, PARTS, ROW, blowing, keyOf, lattice, makeTable, plan, start } from './rule.js';

const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(2.*p - 1., 0., 1.); }`;
/** Only the boxes round the mouths that blow. */
const BOXES = `#version 300 es
uniform ivec4 box[${2 * LABELS}]; uniform ivec2 size;
void main() { vec4 b = vec4(box[gl_InstanceID]); gl_Position = vec4(2.*mix(b.xy, b.zw, vec2(gl_VertexID & 1, gl_VertexID >> 1))/vec2(size) - 1., 0., 1.); }`;

/** One move of both gases. A gas can stand in two ways: just after a collision, or just before it (the particles have
 *  come in, and nothing has happened yet). Going forward leads from after to after, going back from before to before, so
 *  either way every node only has to fetch from its neighbours. Where a gas turns round, one pass without a hop leads
 *  from one to the other. */
const LAW = (withMouths) => `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D gas, table, mouths;
uniform ivec2 size, way, hop;          // for each gas: 1 forward, -1 back, 0 as it is; and whether it hops
uniform uvec2 key, blow[${2 * LABELS}];
out uvec4 next;
uint mix32(uvec2 p, uint k) {
  uint h = (p.x*0x9e3779b1u) ^ (p.y*0x85ebca77u) ^ k;
  h = (h ^ (h >> 15))*0x2c1b3c6du; h = (h ^ (h >> 12))*0x297a2d39u;
  return h ^ (h >> 15);
}
uint some(uint w) { w |= w >> 1; w |= w >> 2; return w & 0x11111111u; } // one bit for each place that holds something
bool inked(uvec2 v) { return ((v.x | v.y) & 0xeeeeeeeeu) != 0u; }
uint filled(uint w) { w = some(w); w = (w | w >> 3) & 0x03030303u; w = (w | w >> 6) & 0x000f000fu; return (w | w >> 12) & 0xffu; }
uint turn(uint w, uint t) { uint m = w & 0xffffffu; return (w & 0xff000000u) | (((m << t) | (m >> (24u - t))) & 0xffffffu); }
void rest(inout uvec2 v, uint h) {
  uint s = (h >> 1 & 3u) << 3, a = v.x >> 24, b = v.y >> s & 0xffu;
  v = uvec2((v.x & 0xffffffu) | b << 24, (v.y & ~(0xffu << s)) | a << s);
}
void trade(inout uvec2 v, uint straight, uint h, bool back) {
  for (uint i = 0u; i < 4u; i++) {
    uint p = (((back ? 3u - i : i) + (h >> 3)) & 7u) << 2, there = p == 0u ? v.y : (v.y << p | v.y >> (32u - p));
    uint d = (v.x ^ there) & straight & (some(v.x) & some(there))*15u;
    v.x ^= d; v.y ^= p == 0u ? d : (d >> p | d << (32u - p));
  }
}
void collide(inout uvec2 v, uint h, bool back) {
  uint t = ((h >> 8 & 0xffffu)*6u >> 16) << 2;
  v.x = turn(v.x, t);
  uint r = texelFetch(table, ivec2(filled(v.x), (h & 1u) ^ (back ? 1u : 0u)), 0).r, straight = ~(some(r ^ 0x543210u)*15u) & 0xffffffu;
  bool trades = inked(v); // plain particles have nothing to trade
  if (trades && back) trade(v, straight, h, true);
  uint w = v.x;
  v.x = (w >> (r << 2 & 28u) & 15u) | (w >> (r >> 2 & 28u) & 15u) << 4 | (w >> (r >> 6 & 28u) & 15u) << 8 | (w >> (r >> 10 & 28u) & 15u) << 12
    | (w >> (r >> 14 & 28u) & 15u) << 16 | (w >> (r >> 18 & 28u) & 15u) << 20 | (w >> (r >> 22 & 28u) & 15u) << 24 | (w >> (r >> 26 & 28u) & 15u) << 28;
  if (trades && !back) trade(v, straight, h, false);
  v.x = turn(v.x, t == 0u ? 0u : 24u - t);
}
uint swap(uint v, uint a, uint b) { return v == a ? b : v == b ? a : v; }
void mouth(inout uvec2 v, uint map, int g, uint k0, uvec2 p, bool back) {
  for (int k = 0; k < 6; k++) {
    uint label = map >> 4*k & 15u; uvec2 b = blow[${LABELS}*g + int(label)];
    if (label == 0u || b.x == 0u) continue;
    bool push = (map >> (24 + k) & 1u) == 1u && mix32(p, k0 ^ uint(k + 1)*0x9e3779b9u) < b.y;
    uint a = v.x >> 4*k & 15u;
    if (push && !back) a = swap(a, 0u, 1u);
    a = swap(a, 1u, b.x);
    if (push && back) a = swap(a, 0u, 1u);
    v.x = (v.x & ~(15u << 4*k)) | a << 4*k;
  }
}
uvec2 moved(uvec2 v, uint map, int g, uvec2 p) {
  uint k = key[g], h = mix32(p, k);
  bool back = way[g] < 0;
  if (back) { collide(v, h, true); rest(v, h); }
  ${withMouths ? 'if (map != 0u) mouth(v, map, g, k, p, back);' : ''}
  if (!back) { rest(v, h); collide(v, h, false); }
  return v;
}
// the places of a node, each from the neighbour it comes from
uint gather(uint own, uint e, uint ne, uint nw, uint w, uint sw, uint se, int hop) {
  return hop == 0 ? own : (own & 0xff000000u) | (hop < 0
    ? (w & 0xfu) | (sw & 0xf0u) | (se & 0xf00u) | (e & 0xf000u) | (ne & 0xf0000u) | (nw & 0xf00000u)
    : (e & 0xfu) | (ne & 0xf0u) | (nw & 0xf00u) | (w & 0xf000u) | (sw & 0xf0000u) | (se & 0xf00000u));
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), m = size - 1; int o = p.y & 1;
  uvec4 own = texelFetch(gas, p, 0), t = (own & 0xfffu) << 12 | (own >> 12 & 0xfffu);
  bool left = p.x == 0, right = p.x == m.x, low = p.y == 0, high = p.y == m.y; // past the edge a node sees itself, turned round
  bvec4 out4 = bvec4(right && o == 1, left && o == 0, false, false);
  uvec4 e = right ? t : texelFetch(gas, p + ivec2(1, 0), 0), w = left ? t : texelFetch(gas, p - ivec2(1, 0), 0);
  uvec4 ne = high || out4.x ? t : texelFetch(gas, p + ivec2(o, 1), 0), nw = high || out4.y ? t : texelFetch(gas, p + ivec2(o - 1, 1), 0);
  uvec4 se = low || out4.x ? t : texelFetch(gas, p + ivec2(o, -1), 0), sw = low || out4.y ? t : texelFetch(gas, p + ivec2(o - 1, -1), 0);
  ${withMouths ? 'uvec2 map = texelFetch(mouths, p, 0).rg;' : 'const uvec2 map = uvec2(0u);'}
  next = own;
  if (way.x != 0) next.xy = moved(uvec2(gather(own.x, e.x, ne.x, nw.x, w.x, sw.x, se.x, hop.x), own.y), map.x, 0, uvec2(p));
  if (way.y != 0) next.zw = moved(uvec2(gather(own.z, e.z, ne.z, nw.z, w.z, sw.z, se.z, hop.y), own.w), map.y, 1, uvec2(p));
}`;

/** The forward gas of one snapshot beside the backward gas of another. */
const PAIR = `#version 300 es
precision highp usampler2D; uniform usampler2D one, two; out highp uvec4 c;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); c = uvec4(texelFetch(one, p, 0).rg, texelFetch(two, p, 0).ba); }`;

function program(gl, fs, vs = VS) {
  const p = gl.createProgram(), at = {};
  const parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, text]) => {
    const part = gl.createShader(type);
    gl.shaderSource(part, text); gl.compileShader(part); gl.attachShader(p, part);
    return part;
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p), ...parts.map((part) => gl.getShaderInfoLog(part))].join('\n'));
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) {
    const { name } = gl.getActiveUniform(p, i);
    at[name.replace('[0]', '')] = gl.getUniformLocation(p, name);
  }
  return { p, at };
}
const NOTHING = new Uint32Array(4);
const bind = (gl, unit, texture) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); };
function texture(gl, unit, format, w, h, filter, levels = 1) {
  const t = gl.createTexture(), set = (name, value) => gl.texParameteri(gl.TEXTURE_2D, gl[name], value);
  bind(gl, unit, t); gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
  set('TEXTURE_MAG_FILTER', filter); set('TEXTURE_MIN_FILTER', levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  set('TEXTURE_WRAP_S', gl.CLAMP_TO_EDGE); set('TEXTURE_WRAP_T', gl.CLAMP_TO_EDGE);
  return t;
}

/** Both gases on the chip. `own` is where each stands in its own time, in steps. */
export function makeRunner(gl) {
  const law = program(gl, LAW(false)), blows = program(gl, LAW(true), BOXES), pair = program(gl, PAIR);
  const table = texture(gl, 1, gl.R32UI, 256, 2, gl.NEAREST), blow = new Uint32Array(4 * LABELS), spare = [];
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 2, gl.RED_INTEGER, gl.UNSIGNED_INT, makeTable().table);
  let lat = null, plans = [], T = 6, map = null; // the film: its lattice, what its jets do, its seconds, and where the mouths lie
  let now = null, first = null, marks = [], own = [0, 0], after = [true, true], moved = 0; // the gases, and as they were at the snapshots
  const take = () => spare.pop() ?? texture(gl, 0, gl.RGBA32UI, lat.W, lat.H, gl.NEAREST);
  const lose = (t) => { if (t) { gl.deleteFramebuffer(t.frame); gl.deleteTexture(t); } };
  const drop = () => { for (const t of new Set([now, first, ...marks, ...spare])) lose(t); now = first = null; marks = []; spare.length = 0; };
  /** Draw into a texture, each of which has a frame of its own: to change what a frame holds costs more than to change frames. */
  function into(t) {
    const is = t.frame ??= gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, is); gl.viewport(0, 0, lat.W, lat.H);
    if (!t.held) { t.held = true; gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); }
  }

  /** Move each gas one step, forward (1) or back (-1), or leave it (0). A gas that turns round takes a pass to do so. */
  function pass(f, b) {
    const way = [f, b], hop = [0, 0], key = [0, 0], boxes = [];
    blow.fill(0);
    way.forEach((w, g) => {
      if (!w) return;
      const goes = w > 0 === after[g], step = own[g] - (w > 0 ? (goes ? 0 : 1) : goes ? 2 : 1);
      hop[g] = goes ? -w : 0; key[g] = keyOf(step); after[g] = w > 0;
      if (goes) own[g] += w;
      if (plans[g].mine.length) boxes.push(...blowing(plans[g], step, lat.steps, T, blow, 2 * LABELS * g));
    });
    const to = take();
    into(to);
    gl.clearBufferuiv(gl.COLOR, 0, NOTHING); // so that the chip need not fetch what was there; to invalidate it costs WebKit 3.7 ms
    bind(gl, 0, now); bind(gl, 1, table);
    for (const { p, at } of boxes.length ? [law, blows] : [law]) {
      gl.useProgram(p); gl.uniform1i(at.table, 1); gl.uniform2i(at.size, lat.W, lat.H);
      gl.uniform2iv(at.way, way); gl.uniform2iv(at.hop, hop); gl.uniform2uiv(at.key, key);
      if (p === law.p) { gl.drawArrays(gl.TRIANGLES, 0, 3); continue; }
      bind(gl, 2, map); gl.uniform1i(at.mouths, 2); gl.uniform4iv(at.box, boxes.flat()); gl.uniform2uiv(at.blow, blow);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, boxes.length);
    }
    spare.push(now); now = to; moved++;
  }
  return {
    get lat() { return lat; }, get plans() { return plans; }, get own() { return own; }, get after() { return after; }, get gas() { return now; },
    /** Goes up with every change of the gas. */
    get moved() { return moved; },
    pass,
    /** A new film: its lattice and what its jets do. The gas is at rest. */
    load(next, both, seconds) {
      if (!lat || next.W !== lat.W || next.H !== lat.H) {
        drop(); lat = next; gl.deleteTexture(map);
        const { W, H } = lat, gas = start(W, H), two = new Uint32Array(2 * gas.length);
        for (let i = 0; i < gas.length; i += 2) { two[2 * i] = two[2 * i + 2] = gas[i]; two[2 * i + 1] = two[2 * i + 3] = gas[i + 1]; }
        first = take(); bind(gl, 0, first); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, W, H, gl.RGBA_INTEGER, gl.UNSIGNED_INT, two);
        map = texture(gl, 2, gl.RG32UI, W, H, gl.NEAREST);
      }
      lat = next; plans = both; T = seconds;
      const mouths = new Uint32Array(2 * lat.W * lat.H);
      for (const g of [0, 1]) for (let i = 0; i < lat.W * lat.H; i++) mouths[2 * i + g] = plans[g].map[i];
      bind(gl, 2, map); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, lat.W, lat.H, gl.RG_INTEGER, gl.UNSIGNED_INT, mouths);
      spare.push(...marks.splice(0).filter((t) => t !== first)); if (now && now !== first) spare.push(now);
      while (spare.length > PARTS + 2) lose(spare.pop());
      now = null; this.mark(0); this.recall(0, 0);
    },
    /** Keep the gas as it is, as snapshot k. It must stand after a collision. */
    mark(k) { if (!k) { marks[0] = first; return; } marks[k] = now; now = null; moved++; this.recall(k, k); },
    has: (k) => !!marks[k],
    /** The forward gas as it was at snapshot f, and the backward gas as it was at snapshot b. */
    recall(f, b) {
      const to = take();
      into(to);
      gl.useProgram(pair.p); bind(gl, 0, marks[f]); bind(gl, 1, marks[b]); gl.uniform1i(pair.at.two, 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (now) spare.push(now);
      now = to; moved++; own = [f, b].map((k) => (k * lat.steps) / PARTS); after = [true, true];
    },
    /** The nodes of a part of the lattice, four words each: the forward gas's two and the backward gas's two. */
    read(x = 0, y = 0, w = lat.W, h = lat.H) {
      const out = new Uint32Array(4 * w * h);
      into(now); gl.readPixels(x, y, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_INT, out);
      return out;
    },
    write(x, y, node) { bind(gl, 0, now); gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, 1, 1, gl.RGBA_INTEGER, gl.UNSIGNED_INT, node); },
    free() { drop(); gl.deleteTexture(map); },
  };
}

// ---- the picture

/** What part of the particles at a node have ink, and of what colour. Its smaller copies are the average over more nodes. */
const SHARE = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform usampler2D gas; uniform vec4 ink[${2 * LABELS}];
layout(location = 0) out vec4 fore; layout(location = 1) out vec4 back;
uint many(uint w) { w |= w >> 1; w |= w >> 2; return (w & 0x11111111u)*0x11111111u >> 28; } // how many places hold something
vec4 share(uvec2 v, int g) {
  vec4 sum = vec4(0.);
  if (((v.x | v.y) & 0xeeeeeeeeu) == 0u) return sum;
  float all = float(many(v.x) + many(v.y));
  for (int k = 0; k < 8; k++, v >>= 4) sum += ink[${LABELS}*g + int(v.x & 15u)] + ink[${LABELS}*g + int(v.y & 15u)];
  return sum/all;
}
void main() { uvec4 v = texelFetch(gas, ivec2(gl_FragCoord.xy), 0); fore = share(v.xy, 0); back = share(v.zw, 1); }`;

const PAINT = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D;
uniform sampler2D fore, back, fore0, back0; uniform usampler2D gas; // the shares now, and those that fade from view
uniform vec4 view, place, place0;       // the middle of the picture and half its size, in the plane; from the plane to the shares
uniform vec3 ring;                      // round a particle that was changed: where, and how far the ring has gone (at 1 it is gone)
uniform vec2 screen, both, middle;      // the picture in pixels; which of the two gases there are; the lattice's middle, in nodes
uniform ivec2 nodes, after; uniform int meet; uniform float fine, dim, dpr, old; uniform vec4 ink[${2 * LABELS}];
out vec4 colour;
// the shares, smoothed by a cubic spline over nodes of the copy \`level\`
vec4 look(sampler2D t, vec2 uv, float level) {
  vec2 n = vec2(textureSize(t, int(level))), p = uv*n - .5, i = floor(p), f = p - i, g = 1. - f;
  vec2 w0 = g*g*g/6., w1 = 2./3. - .5*f*f*(2. - f), w3 = f*f*f/6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
  vec2 lo = (i - .5 + w1/a)/n, hi = (i + 1.5 + w3/b)/n;
  return a.y*(a.x*textureLod(t, lo, level) + b.x*textureLod(t, vec2(hi.x, lo.y), level))
    + b.y*(a.x*textureLod(t, vec2(lo.x, hi.y), level) + b.x*textureLod(t, hi, level));
}
// ink spreads in the gas: the curve gives back some of the edge it lost
vec4 cloud(sampler2D t, vec2 uv, float level, inout vec3 far) {
  vec4 a = mix(look(t, uv, floor(level)), look(t, uv, floor(level) + 1.), fract(level)), wide = look(t, uv, fine > 160. ? 4. : 3.);
  float share = max(0., a.a + .5*(a.a - wide.a)), full = 1. - exp(-pow(share/.36, 1.5));
  far += wide.rgb;
  return vec4(a.rgb/max(a.a, 1e-3)*(.72 + .4*a.a)*full, full);
}
// where the two kinds of ink meet they add, share the place, put each other out, or flash: as in the painter
vec3 clouds(sampler2D one, sampler2D two, vec2 uv, float level) {
  vec3 far = vec3(0.);
  vec4 a = cloud(one, uv, level, far), b = cloud(two, uv, level, far);
  float k = meet == 0 ? 0. : meet == 1 ? .5 : 1.;
  vec3 c = a.rgb*(1. - k*b.a) + b.rgb*(1. - k*a.a);
  if (meet == 3) c += 1.5*pow(a.a*b.a, .8)*vec3(1.,.96,.88);
  return c + .3*far*(1. - .6*max(a.a, b.a));
}
// The particles of one gas at a node, seen from near. A moving one is a dart on its half of a link: on the way out after a
// collision, on the way in before one. One at rest is a dot, each place with a spot of its own. Where there are two gases
// each keeps to its side of the link.
vec4 darts(uvec2 v, vec2 d, int g, float px) {
  float phi = atan(d.y, d.x), s = floor(phi/1.0471976 + .5), two = both.x*both.y, side = two*(g == 0 ? 1. : -1.), i = floor(phi/.62831853 + .5);
  vec2 u = vec2(cos(s*1.0471976), sin(s*1.0471976)), at = vec2(cos(i*.62831853), sin(i*.62831853));
  int k = (int(s) + (after[g] == 1 ? 6 : 9)) % 6, r = (int(i) + 10) % 10;
  float a = dot(d, u), b = abs(u.x*d.y - u.y*d.x - .062*side), t = after[g] == 1 ? (a - .15)/.35 : (.5 - a)/.35;
  float dart = clamp(((.08 - .02*two)*min(t/.25, (1. - t)/.75) - b)*px*.95 + .5, 0., 1.)*step(0., t)*step(t, 1.);
  float spot = clamp((.026 - distance(d, at*(side < 0. ? .06 : .115)))*px + .5, 0., 1.);
  uint moves = v.x >> 4*k & 15u, rests = (r < 2 ? v.x >> 4*(r + 6) : v.y >> 4*(r - 2)) & 15u, label = dart > spot ? moves : rests;
  return label == 0u ? vec4(0.) : vec4(label == 1u ? vec3(.16,.17,.2) : 1.1*ink[${LABELS}*g + int(label)].rgb, 1.)*max(dart, spot);
}
void main() {
  vec2 q = view.xy + (gl_FragCoord.xy/screen*2. - 1.)*view.zw, p = q*fine + middle;
  float unit = .5*screen.x/view.z, px = unit/fine, zoom = max(1., .5*float(nodes.x)/(view.z*fine)); // pixels to the plane's unit, and to a node
  // smooth in the whole view; from nearer the grain shows, and then the particles
  float level = clamp(3. - .25*log2(224./fine) - .8*log2(zoom), 1., 3.), near = smoothstep(5., 10., px/dpr);
  vec3 c = clouds(fore, back, q*place.xy + place.zw, level);
  if (old > 0.) c = mix(c, clouds(fore0, back0, q*place0.xy + place0.zw, level), old);
  if (near > 0.) { // the nearest node, of the two rows about this place
    vec2 best = vec2(9.); ivec2 node = ivec2(0);
    for (int i = 0; i < 2; i++) {
      float y = floor(p.y/${ROW}) + float(i), o = .5*mod(y, 2.), x = floor(p.x - o + .5); vec2 d = p - vec2(x + o, y*${ROW});
      if (dot(d, d) < dot(best, best)) { best = d; node = ivec2(x, y); }
    }
    if (all(greaterThanEqual(node, ivec2(0))) && all(lessThan(node, nodes))) {
      uvec4 v = texelFetch(gas, node, 0); vec4 f = both.x*darts(v.xy, best, 0, px), b = both.y*darts(v.zw, best, 1, px);
      c = mix(c, mix(.55, .28, smoothstep(12., 40., px))*c + f.rgb*(1. - b.a) + b.rgb, near);
    }
  }
  c = dim*c/(1. + .22*max(c.r, max(c.g, c.b)));
  c += ring.z < 1. ? (1. - ring.z)*clamp(1.5 - abs(distance(q, ring.xy)*unit/dpr - 6. - 34.*sqrt(ring.z)), 0., 1.) : 0.;
  colour = vec4(pow(min(c*1.14, 1.), vec3(.92)), 1.);
}`;

const MEETS = { add: 0, blend: 1, cancel: 2, flash: 3 }, LEVELS = 5;
/** Forward ink red, backward ink blue: a light tone and a deep one, as the painter's. */
const RED = [[1, 0.45, 0.25], [0.86, 0.12, 0.08]], BLUE = [[0.3, 0.72, 1], [0.05, 0.32, 0.9]];
/** The shares lie in a picture whose sides can be halved without a rest: else a smaller copy skips nodes. */
const even = (n) => Math.ceil(n / 2 ** (LEVELS - 1)) * 2 ** (LEVELS - 1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), most = (list) => Math.max(...list.map(Math.abs));

/** Nodes to the plane's unit: a first guess from the device, and then what its chip has shown it can do. A lattice fits when
 *  the chip can make a film at twice the speed of playing while the page's pictures still come on time; and playing itself
 *  has the last word. */
const FINEST = 224, COARSEST = 96, TEST = 2, FULLY = 3;
const guess = () => (!matchMedia('(pointer: coarse)').matches ? FINEST : Math.min(screen.width, screen.height) > 600 ? 176 : 128);
/** The lattice that costs so many times as much: nodes in both ways, and steps to the second, grow together. */
const costing = (times, own) => clamp(8 * Math.floor((own * Math.cbrt(times)) / 8), COARSEST, FINEST);
let fits = 0, proven = 0;  // the lattice for the next film; the most work that has been played without a fault
let rest = 40;             // milliseconds between two pictures of the page when the chip has little to do
const work = ({ W, H, steps }) => W * H * steps;
const isLate = (gap) => gap > Math.max(24, 1.4 * rest) && gap < 200;
/** Seconds in which a picture gives way to another, and how bright the gas is while its film is being made. */
const FADE = 0.3, MAKING = 0.45;

/** The gas on a canvas of its own, as the stage asks for it. `fine` fixes the lattice; without it the chip decides. */
export function makeGas(canvas, { fine = 0 } = {}) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL2');
  let run, share, paint, film = null, last = null;                    // the film on show or being made; what draw was last asked for
  let touched = false, ended = false, ring = null, trust = 0;         // a particle was changed; the film has since been at an end; how even play was
  let sheets, drawn, old, lit = 0, before = 0, wide = 0, dpr = 1;     // the shares now and before, how much of those is left, the light

  function build() { run = makeRunner(gl); share = program(gl, SHARE); paint = program(gl, PAINT); sheets = [null, null]; drawn = ''; old = 0; }
  build();
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    const was = film;
    build(); film = null;
    if (was) load(was).then(() => last && draw(last));
  });

  // ---- the film

  const picture = () => new Promise(requestAnimationFrame);
  /** A chip that was taken away comes back, and then the film is made again. */
  const restored = () => new Promise((go) => canvas.addEventListener('webglcontextrestored', () => go(film?.ready), { once: true }));
  /** Which of the two gases any jet blows into: 1 or 0. The other is not run. */
  const live = () => run.plans.map(({ mine }) => +(mine.length > 0));

  /** How often the page's pictures come before the chip is given anything to do: the middle one of five times. */
  async function calm() {
    const gaps = [];
    for (let was = await picture(), t; gaps.length < 5; was = t) { t = await picture(); gaps.push(t - was); }
    rest = clamp(gaps.sort((a, b) => a - b)[2], 4, rest);
  }
  /** Run each gas once through its own time, some steps in every picture of the page, and keep a snapshot at every eighth. */
  async function shoot(mine) {
    if (gl.isContextLost()) return restored();
    const { jets, T, half, home } = mine, own = fine || fits || guess(), lat = lattice(half, own), each = lat.steps / PARTS;
    turnPage();
    run.load(lat, [1, -1].map((dir) => plan(jets, lat, { T, dir, home })), T);
    touched = ended = false;
    const go = live(), all = each * (!go[0] && !go[1] ? 0 : home ? PARTS / 2 : PARTS);
    let ran = 0, pace = TEST, next = own, before = 0, seen = 0, late = 0, lately = 0;
    if (all) await calm();
    while (ran < all) {
      const t = await picture(), gap = t - before, slow = +(++seen > 4 && isLate(gap));
      before = t; late += slow; lately += 0.1 * (slow - lately);
      if (film !== mine) return film?.ready; // another film was asked for meanwhile
      if (gl.isContextLost()) return restored();
      if (lately > 0.3) { // too much for this chip: slower, and if it is slow already, a coarser lattice, at once while little is lost by it
        if (pace === TEST && work(lat) > proven) next = costing(0.5, own);
        if (!fine && next < own && ran < all / 3) { fits = next; return shoot(mine); }
        pace = TEST; lately = 0;
      }
      const end = each * (Math.floor(ran / each) + 1), n = Math.min(end - ran, Math.round((pace * lat.steps * rest) / 1000 / T));
      for (let i = 0; i < n; i++) run.pass(...go);
      ran += n; mine.progress = Math.max(mine.progress, ran / all); // a start on another lattice does not send it back
      if (ran === end) run.mark(ran / each);
      if (ran === each) pace = FULLY;
    }
    if (all && !fine) fits = next === own && pace === FULLY && late < seen / 20 ? costing(FULLY / TEST, own) : next;
    turnPage();
    mine.done = true; trust = 0;
  }
  /** Playing for two seconds with hardly a late picture proves a lattice, and many late ones refute it: for the next film. */
  function judge(gap, steps) {
    const { fine: own, steps: all } = run.lat;
    if (fine || !steps || gap > 200 || steps > 2 + (1.2 * gap * all) / 1000 / film.T) return; // at rest, or taken to another moment by hand
    trust += isLate(gap) ? -20 : 1;
    if (trust > 120) { trust = 120; fits = Math.max(fits, own); proven = Math.max(proven, work(run.lat)); }
    if (trust < -100) { trust = 0; proven = 0; fits = costing(0.5, own); }
  }

  /** Bring the gases to the film's moment `now`, or as near as the time of one picture allows. True when they are there.
   *  Playing runs each gas by its law, step for step; a snapshot is taken up only for a moment too far to be run to. */
  function follow(now) {
    const { T, home } = film, { steps } = run.lat, each = steps / PARTS, n = clamp(Math.round((now / T) * steps), 0, steps), m = Math.min(n, steps - n);
    const go = live(), goal = home ? [m, m] : [n, steps - n], near = goal.map((v) => Math.round(v / each)), end = m < steps / 180;
    const ways = () => goal.map((v, g) => go[g] * (v - run.own[g])), away = () => most(ways());
    let left = Math.round((FULLY * steps) / 60 / T);
    // what was changed stays changed until the film has been at one of its ends
    const heal = touched && ended && (!end || away() > steps / 60);
    if (heal) { turnPage(); touched = ended = false; }
    if (heal || (!touched && away() > left && most(goal.map((v, g) => go[g] * (v - near[g] * each))) < away())) run.recall(...near);
    for (; left > 0 && away(); left--) run.pass(...ways().map(Math.sign));
    if (touched && end && !away()) ended = true;
    return !away();
  }

  /** Take one moving particle near a place out of each gas. From now on both go on from what is left. */
  function poke(x, y) {
    if (!film?.done || gl.isContextLost()) return;
    const { W, H, fine: f, middle } = run.lat, at = [x * f + middle[0], y * f + middle[1]], n = 7;
    const X = clamp(Math.round(at[0]) - 3, 0, W - n), Y = clamp(Math.round(at[1] / ROW) - 3, 0, H - n), nodes = run.read(X, Y, n, n);
    run.plans.forEach(({ mine }, g) => {
      let best = null, least = Infinity;
      for (let i = 0; mine.length && i < n * n; i++) for (let k = 0; k < MOVES; k++) if (nodes[4 * i + 2 * g] >>> (4 * k) & 15) {
        const py = Y + Math.floor(i / n), d = Math.hypot(X + (i % n) + (py & 1) / 2 - at[0], py * ROW - at[1]);
        if (d < least) { least = d; best = [i, k]; }
      }
      if (!best) return;
      const [i, k] = best;
      nodes[4 * i + 2 * g] &= ~(15 << (4 * k));
      run.write(X + (i % n), Y + Math.floor(i / n), nodes.subarray(4 * i, 4 * i + 4));
      touched = true; ended = false;
    });
    ring = { x, y, since: performance.now() };
  }

  // ---- the picture

  /** From here on the shares go to the other sheet, and what is on this one fades from view. */
  function turnPage() { if (sheets[0]) { sheets.reverse(); old = 1; drawn = ''; } }
  function sheet(w, h) {
    const frame = gl.createFramebuffer(), kinds = [0, 1].map(() => texture(gl, 3, gl.RGBA8, w, h, gl.LINEAR, LEVELS));
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    kinds.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    return { w, h, frame, kinds };
  }
  /** Put the shares of the gas as it stands on the sheet, with their smaller copies. */
  function shares(ink) {
    const { W, H, fine: f, middle } = run.lat, w = even(W), h = even(H);
    if (sheets[0]?.w !== w || sheets[0].h !== h) {
      if (sheets[0]) { gl.deleteFramebuffer(sheets[0].frame); sheets[0].kinds.forEach((t) => gl.deleteTexture(t)); }
      sheets[0] = sheet(w, h);
    }
    sheets[0].place = [f / w, f / ROW / h, (middle[0] + 0.25) / w, (middle[1] / ROW + 0.5) / h];
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheets[0].frame); gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(share.p); bind(gl, 0, run.gas); gl.uniform4fv(share.at.ink, ink); gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const t of sheets[0].kinds) { bind(gl, 3, t); gl.generateMipmap(gl.TEXTURE_2D); }
  }
  /** The colour of every label of both gases, and after it 1; for nothing and for plain particles 0. */
  function inks(jets, cue) {
    const out = new Float32Array(8 * LABELS);
    run.plans.forEach(({ mine }, g) => {
      for (const { i, label, tones } of mine) for (let t = 0; t < tones; t++) {
        const [a, b] = cue === 'redblue' ? (g ? BLUE : RED) : [jets[i].light, jets[i].deep];
        out.set([...a.map((v, c) => (tones < 2 ? (v + b[c]) / 2 : t ? b[c] : v)), 1], 4 * (LABELS * g + label + t));
      }
    });
    return out;
  }

  function draw(o) {
    last = o;
    if (!film || gl.isContextLost()) return !!film;
    const { now, view, jets, cue, meet, dim } = o, moved = run.moved, there = film.done && follow(now), { W, H, fine: f, middle } = run.lat;
    const ink = inks(jets.length === film.jets.length ? jets : film.jets, cue), key = [run.moved, ...ink].join();
    const t = performance.now(), part = Math.min(100, t - before) / 1000 / FADE, light = film.done ? 1 : MAKING, age = ring ? (t - ring.since) / 700 : 1;
    if (film.done) judge(t - before, run.moved - moved);
    before = t; old = Math.max(0, old - part); lit = lit < light ? Math.min(light, lit + part) : Math.max(light, lit - part);
    if (age >= 1) ring = null;
    if (drawn !== key) { drawn = key; shares(ink); }
    if (wide !== canvas.width) { wide = canvas.width; dpr = wide / (canvas.clientWidth || wide); } // asks for the layout only when it changed
    const { p, at } = paint, [is, was] = [sheets[0], sheets[1] ?? sheets[0]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.useProgram(p); bind(gl, 0, run.gas);
    [...is.kinds, ...was.kinds].forEach((kind, i) => { bind(gl, 3 + i, kind); gl.uniform1i(at[['fore', 'back', 'fore0', 'back0'][i]], 3 + i); });
    gl.uniform4f(at.view, ...view); gl.uniform4f(at.place, ...is.place); gl.uniform4f(at.place0, ...was.place);
    gl.uniform3f(at.ring, ring?.x ?? 0, ring?.y ?? 0, Math.min(1, age));
    gl.uniform2f(at.screen, canvas.width, canvas.height); gl.uniform2f(at.both, ...live()); gl.uniform2f(at.middle, ...middle);
    gl.uniform2i(at.nodes, W, H); gl.uniform2i(at.after, ...run.after.map(Number)); gl.uniform1i(at.meet, MEETS[meet] ?? 1); gl.uniform4fv(at.ink, ink);
    gl.uniform1f(at.fine, f); gl.uniform1f(at.dim, dim * lit); gl.uniform1f(at.dpr, dpr); gl.uniform1f(at.old, old);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return !there || !!ring || old > 0 || lit < 1;
  }

  /** Resolves when the film can be drawn. The same film again is there at once. */
  function load({ jets, T, half, home }) {
    const key = JSON.stringify([jets.map((j) => [j.x, j.y, j.angle, j.time, j.rounds, j.phase, j.blow, j.speed]), T, half, !!home]);
    if (film?.key !== key) { const mine = film = { jets, T, half, home: !!home, key, progress: 0, done: false }; mine.ready = shoot(mine); }
    return film.ready;
  }
  return {
    load, draw, poke,
    get progress() { return film?.progress ?? 0; },
    /** The gases themselves, for whoever tests them. */
    get run() { return run; },
    free() { film = null; run.free(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
