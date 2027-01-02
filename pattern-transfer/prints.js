// A pattern of the plane as a print of Mini's: the shader looks up where a place of the cell goes in the plane, and asks
// the pattern for its color there. Patterns are in designs/, each written for the plane alone.
import { prints as minis } from '../mini/prints.js';
import { apply } from '../mini/math.js';
import { PLANES, mirrorsOf } from './carry.js';
import { bake, carried } from './bake.js';
import { toolsGLSL } from './tools.js';
import { designs } from './designs.js';
import { sheetOf } from './yours.js';

/** What the page sets: how fine the pattern is, how far the map has settled, and light or dark. */
export const live = { finer: 1, settled: 1, day: 1, net: 0, version: 0, strokes: 0, size: 1024 };
const lastMap = new WeakMap();
/** Where a place of the cell goes in the plane, as the last picture of that surface had it. */
export function goesTo(scene, p) {
  const got = lastMap.get(scene);
  if (!got) return null;
  const q = apply(scene.local, p), h = scene.kind === 'E' ? 1 : 1 + q[2], N = Math.sqrt(got.numbers.length / 4);
  const [x, y] = [q[0] / h - got.box.x, q[1] / h - got.box.y].map((c) => Math.round((c / got.box.size) * N - 0.5)), i = 4 * (y * N + x);
  return x >= 0 && y >= 0 && x < N && y < N && got.numbers[i + 3] ? [got.numbers[i], got.numbers[i + 1]] : null;
}

const turnBy = (center, angle) => { const [c, s] = [Math.cos(angle), Math.sin(angle)], [x, y] = center; return [c, -s, x - c * x + s * y, s, c, y - s * x - c * y, 0, 0, 1]; };
/** The turns that lead from a place to the ones next to it, about the corners of the piece V, M, C, M'. */
function turnsOf(kind) {
  const { corners: [v, m, c], degree: [six, three] } = PLANES[kind], over = mirrorsOf(PLANES[kind].corners)[1], m2 = [over[0] * m[0] + over[1] * m[1] + over[2], over[3] * m[0] + over[4] * m[1] + over[5]];
  return [[v, 1 / six], [v, -1 / six], [c, 1 / three], [c, -1 / three], [m, 0.5], [m2, 0.5]].map(([p, t]) => turnBy(p, 2 * Math.PI * t));
}
const mapGLSL = `
  uniform sampler2D whereTo;
  uniform vec3 cellBox; // where the picture of the cell begins, and how wide it is
  uniform mat3 turns_[6];
  uniform float finer;
  uniform int day, net;
  // Four places next to each other can have gone to pieces of the plane that are not. Bring each one to the first.
  vec2 nextTo(vec2 a, vec2 b) {
    vec2 best = b; float least = dot(b-a,b-a);
    for (int i = 0; i < 6; i++) { vec2 c = (turns_[i]*vec3(b,1.)).xy; float d = dot(c-a,c-a); if (d < least) { least = d; best = c; } }
    return best;
  }
  struct Spot { vec2 at; float pixel; };
  Spot spotOf(Sample s) {
    vec3 q = local*s.p, r = local*s.right, u = local*s.up;
    float h = curvature == 0. ? 1. : 1.+q.z;
    vec2 c = q.xy/h, dr = (r.xy-c*(curvature == 0. ? 0. : r.z))/h, du = (u.xy-c*(curvature == 0. ? 0. : u.z))/h;
    float N = float(textureSize(whereTo,0).x);
    vec2 t = (c-cellBox.xy)/cellBox.z*N-.5, i = floor(t), f = t-i;
    ivec2 k = ivec2(clamp(i,vec2(0.),vec2(N-2.)));
    vec2 a = texelFetch(whereTo,k,0).xy, b = nextTo(a,texelFetch(whereTo,k+ivec2(1,0),0).xy);
    vec2 d = nextTo(a,texelFetch(whereTo,k+ivec2(0,1),0).xy), e = nextTo(b,texelFetch(whereTo,k+ivec2(1,1),0).xy);
    e = nextTo(a,e);
    mat2 J = mat2(mix(b-a,e-d,f.y),mix(d-a,e-b,f.x))*(N/cellBox.z); // how the plane goes by, for a step in the picture of the cell
    Spot o;
    o.at = finer*mix(mix(a,b,f.x),mix(d,e,f.x),f.y);
    vec2 x = J*dr, y = J*du;
    o.pixel = finer*sqrt(max(1e-14,.5*(dot(x,x)+dot(y,y))));
    return o;
  }`;

const numbers = (scene, kind) => {
  const own = carried(scene, kind);
  if (!own) throw Error('This surface has no net that carries a pattern.');
  return own;
};
const printOf = (design) => ({
  id: design.id, name: design.name,
  glsl: `${mapGLSL}${toolsGLSL(design.plane)}${design.glsl}
    vec3 paint(Sample s) {
      Spot o = spotOf(s);
      vec3 color = design(o.at,o.pixel);
      if (net == 1) color = mix(color,vec3(day == 1 ? 0. : 1.),.75*netLine(o.at/finer,o.pixel/finer));
      return color;
    }`,
  uniforms: () => ({ ...(design.yours && { drawn: null }), turns_: turnsOf(design.plane).flat(), finer: live.finer, day: live.day, net: live.net }),
  create({ field, gl }, scene) {
    numbers(scene, design.plane);
    let seen = -1, settled = -1, sheet, box, paper, strokes = -1;
    return () => {
      const anew = seen !== live.version;
      seen = live.version;
      if (settled !== live.settled) {
        settled = live.settled;
        const N = live.size, got = bake(scene, design.plane, N, settled);
        sheet = field(N, N, { format: 'RGBA32F' }, sheet);
        gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, got.numbers);
        box = [got.box.x, got.box.y, got.box.size];
        lastMap.set(scene, got);
      }
      if (design.yours && strokes !== live.strokes) {
        strokes = live.strokes;
        const canvas = sheetOf(design.plane);
        paper = field(canvas.width, canvas.height, { format: 'RGBA8' }, paper);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.bindTexture(gl.TEXTURE_2D, paper.texture);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      return { uniforms: { ...(paper && { drawn: paper }), whereTo: sheet, cellBox: box, finer: live.finer, day: live.day, net: live.net }, anew };
    };
  },
});
export const prints = designs.map(printOf);
for (const p of prints) if (!minis.some((q) => q.id === p.id)) minis.push(p);
