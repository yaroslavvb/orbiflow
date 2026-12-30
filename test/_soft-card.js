// _soft-card.js — a card that draws, in plain Node: what a painter sends it, its buffers, its arrays of corners and its uniforms, goes through the programs' own texts (_glsl-card.js), and the triangles over a grid of 256 to the pixel, an edge
// that two of them share to one of the two. So two ways to draw one picture can be laid over each other without a browser. It takes some microseconds for a corner and one or two for a pixel: for a picture of a hundred px or two.
//
//   const { gl, canvas, begin, picture } = softCard(w, h)     a context, the canvas that hands it out; begin(): from now on it draws (a painter first draws with each of its programs, to have it built); and the picture on it as it stands:
//                                                             w * h * 4 bytes, rows from the foot up
//
// It knows no textures, no depth and no multisampling, blends as `ONE, ONE_MINUS_SRC_ALPHA` or not at all, and takes every picture for one of w by h.
import { fakeCanvas } from './_dom.js';
import { createProxyMockGl, uniformNamesOf } from './_gl-mock.js';
import { shader } from './_glsl-card.js';

const GRID = 256, bytesOf = (v) => (typeof v === 'number' ? new Uint8Array(v) : v instanceof ArrayBuffer ? new Uint8Array(v.slice(0)) : new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));

export function softCard(w, h) {
  const known = createProxyMockGl(), screen = { px: new Uint8Array(4 * w * h) }, bare = { at: [], index: null };
  let target = screen, array = null, vao = bare, prog = null, blends = false, clear = [0, 0, 0, 0], isOn = false;

  /** A program's two texts, read once, and which of its corners' numbers and of its uniforms are which. */
  function programOf({ texts }) {
    const [vs, fs] = texts, inputs = [...vs.matchAll(/layout\(location=(\d+)\) in \w+ (\w+);/g)].map(([, at, name]) => ({ at: Number(at), name })), flats = new Set([...vs.matchAll(/flat out \w+ ([\w, ]+);/g)].flatMap((m) => m[1].split(',').map((s) => s.trim())));
    const lists = Object.fromEntries([...(vs + fs).matchAll(/uniform vec(\d) (\w+)\[/g)].map(([, n, name]) => [name, Number(n)]));
    return { vs: shader(vs), fs: shader(fs), inputs, flats, lists, told: {} };
  }
  const now = () => (prog.read ??= programOf(prog));
  const tell = (loc, ...v) => { if (loc && isOn) { const p = now(), n = p.lists[loc.name], flat = v.flatMap((x) => (typeof x === 'number' ? [x] : Array.from(x))); p.told[loc.name] = n ? Array.from({ length: flat.length / n }, (_, i) => flat.slice(n * i, n * i + n)) : flat.length === 1 ? flat[0] : flat; } };

  /** What the array has for a corner: number i of the mesh, or of the places where it goes on by the copy. */
  function cornerOf(p, i, copy) {
    const got = {};
    for (const { at, name } of p.inputs) {
      const { size, isBytes, stride, off, buf, each } = vao.at[at], from = off + stride * (each ? copy : i), view = new DataView(buf.bytes.buffer);
      got[name] = Array.from({ length: size }, (_, k) => (isBytes ? buf.bytes[from + k] : view.getFloat32(from + 4 * k, true)));
      if (size === 1) [got[name]] = got[name];
    }
    const { gl_Position: [x, y], ...out } = p.vs.run(got);
    return { x: Math.round(((x + 1) / 2) * w * GRID), y: Math.round(((y + 1) / 2) * h * GRID), out };
  }

  function lay(p, x, y, out) {
    const ink = p.fs.run({ ...out, gl_FragCoord: [x + 0.5, y + 0.5, 0, 1] })?.o;
    if (!ink) return;
    for (let c = 0, i = 4 * (y * w + x); c < 4; c++, i++) target.px[i] = Math.round(Math.min(1, Math.max(0, ink[c])) * 255 + (blends ? target.px[i] * (1 - Math.min(1, ink[3])) : 0));
  }
  function triangle(p, a, b, c) {
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!area) return;
    const [u, v, s] = area > 0 ? [a, b, c] : [a, c, b], edges = [[v, s], [s, u], [u, v]], last = c.out, names = Object.keys(a.out);
    const lo = (k, n) => Math.max(0, Math.floor(Math.min(u[k], v[k], s[k]) / GRID) - 1), hi = (k, n) => Math.min(n - 1, Math.ceil(Math.max(u[k], v[k], s[k]) / GRID) + 1);
    for (let y = lo('y'); y <= hi('y', h); y++) for (let x = lo('x'); x <= hi('x', w); x++) {
      const px = GRID * x + GRID / 2, py = GRID * y + GRID / 2, far = edges.map(([q, r]) => (r.x - q.x) * (py - q.y) - (r.y - q.y) * (px - q.x));
      if (far.some((d, i) => d < 0 || (d === 0 && !(edges[i][1].y < edges[i][0].y || (edges[i][1].y === edges[i][0].y && edges[i][1].x < edges[i][0].x))))) continue;
      const mix = (name) => { const [q, r, t] = [u, v, s].map(({ out }) => out[name]), [i, j, k] = far.map((d) => d / Math.abs(area)), at = (m, n, o) => m * i + n * j + o * k; return typeof q === 'number' ? at(q, r, t) : q.map((_, n) => at(q[n], r[n], t[n])); };
      lay(p, x, y, Object.fromEntries(names.map((name) => [name, p.flats.has(name) ? last[name] : mix(name)])));
    }
  }
  function draw(mode, count, copies, numberOf) {
    if (!isOn) return;
    const p = now();
    p.vs.set(p.told); p.fs.set(p.told);
    if (!p.inputs.length) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) lay(p, x, y, {}); return; }            // (a pass over the whole picture)
    for (let copy = 0; copy < copies; copy++) {
      const made = new Map(), at = (i) => { const k = numberOf(i); if (!made.has(k)) made.set(k, cornerOf(p, k, copy)); return made.get(k); };
      if (mode === known.TRIANGLES) for (let i = 0; i + 2 < count; i += 3) triangle(p, at(i), at(i + 1), at(i + 2));
      else for (let i = 0; i + 2 < count; i++) triangle(p, at(i), at(i + 1), at(i + 2));
    }
  }

  const own = {
    shaderSource(sh, src) { sh.src = src; sh.uniforms = uniformNamesOf(src); },
    attachShader(p, sh) { (p.texts ??= []).push(sh.src); known.attachShader(p, sh); },
    createBuffer: () => ({ bytes: null }), createVertexArray: () => ({ at: [], index: null }), createFramebuffer: () => ({ px: new Uint8Array(4 * w * h) }),
    bindBuffer(what, b) { if (what === known.ELEMENT_ARRAY_BUFFER) vao.index = b; else array = b; },
    bufferData(what, data) { (what === known.ELEMENT_ARRAY_BUFFER ? vao.index : array).bytes = bytesOf(data); },
    bufferSubData(_what, off, data) { array.bytes.set(bytesOf(data), off); },
    bindVertexArray(v) { vao = v || bare; },
    enableVertexAttribArray(i) { vao.at[i] ??= {}; },
    vertexAttribPointer(i, size, type, _norm, stride, off) { Object.assign((vao.at[i] ??= {}), { size, isBytes: type === known.UNSIGNED_BYTE, stride, off, buf: array }); },
    vertexAttribDivisor(i, n) { (vao.at[i] ??= {}).each = n > 0; },
    useProgram(p) { prog = p; },
    bindFramebuffer(_what, fb) { target = fb || screen; },
    enable(what) { if (what === known.BLEND) blends = true; }, disable(what) { if (what === known.BLEND) blends = false; },
    clearColor(...rgba) { clear = rgba; }, clear() { for (let i = 0; i < target.px.length; i++) target.px[i] = Math.round(255 * clear[i & 3]); },
    drawArrays: (mode, first, count) => draw(mode, count, 1, (i) => first + i),
    drawArraysInstanced: (mode, first, count, copies) => draw(mode, count, copies, (i) => first + i),
    drawElementsInstanced(mode, count, type, from, copies) { if (!isOn) return; const list = new (type === known.UNSIGNED_INT ? Uint32Array : Uint16Array)(vao.index.bytes.buffer); draw(mode, count, copies, (i) => list[from / list.BYTES_PER_ELEMENT + i]); },
  };
  const gl = new Proxy(known, { get: (it, k) => (k in own ? own[k] : /^uniform\d/.test(String(k)) ? tell : it[k]) });
  return { gl, canvas: fakeCanvas({ gl, width: w, height: h, className: 'chain-gl' }), begin() { isOn = true; }, picture: () => screen.px.slice() };
}
