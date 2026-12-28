// frame-count.mjs: what a frame asks of the browser, counted: the calls of the canvas and of the card, the pixels shaded, what is sent, made and waited for, and the lines of script that are run for it.
//
// A frame's time is the machine's as much as the page's: on the mini one frame of the default view took 5 to 40 ms on Mon 28 Dec 2026, by what else ran there, and nothing can be held to such a number on a busy machine.
// What a frame asks for is the page's alone. On a clock that a tool turns (the ruler's, tools/perf/stepped-cost.mjs), with a card that answers at once and workers that are waited for (goldenOwn, golden.mjs), it is the same
// in every run, to the last call. So it can be a budget (tools/perf/budget.mjs).
//
// Three parts: what goes into the page before its own scripts (countingPage); the script's own work, from the browser's count of how often each block of it was run (linesRun); and who asked, by the page's own files (mapOf).

/** The numbers of a frame, in the order they are told in. The last two are a whole phase's, for nothing should be made while a picture moves; the others a frame's. */
export const UNITS = Object.freeze({
  passes: 'passes of the card', px: 'pixels shaded', corners: 'corners drawn', calls: 'calls of the card', paint: 'calls of the 2D canvas', sent: 'bytes sent to the card', waits: 'questions that the page waits for', programs: 'programs made', allotted: 'bytes allotted',
});
export const OF_THE_WHOLE = Object.freeze(['programs', 'allotted']);

/**
 * Given to a page after its clock and before its own scripts (some of the page keeps these functions as it finds them). It counts between open() and shut(), a frame at a time (beat()):
 *   open(named)     from here on;   named: and by whom it was asked, which takes a while
 *   exact(on)       in the frames in which it is on, a draw that is no full screen is drawn once more to see how many pixels it covers (three corners are the whole viewport, and counted without). It takes a ms or two a draw, so not every frame
 *   beat()          a frame is over
 *   shut()          → { beats, blind: how many meshes could not be asked for their pixels, of: { unit: [a frame's mean, or the whole; the most of one frame] }, who: [{ on: the canvas, at: the functions that the call came through, <unit>: … }] }
 *   aside(f)        what the tool itself does with a canvas or the page is not counted
 */
export function countingPage() {
  const C = (window.__count = {}), P = WebGL2RenderingContext.prototype, WHOLE = ['programs', 'allotted'], KEYS = ['passes', 'px', 'corners', 'calls', 'paint', 'sent', 'waits', ...WHOLE], kept = new WeakMap(), zero = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
  let on = false, named = false, exact = false, own = false, blind = 0, turn = 0, tick = 0, beats = 0, exacts = 0, meshes = 0, meshNow = 0, drawn = 0, every = 1, now = zero(), sum = zero(), most = zero(), who = new Map();

  // ---- who asks: the page's functions that a call came through, as `name@line` of the built page
  const callers = () => {
    if (!named) return '';
    const was = Error.stackTraceLimit; Error.stackTraceLimit = 16; const { stack } = new Error(); Error.stackTraceLimit = was;
    return stack.split('\n').filter((l) => l.includes(location.origin)).map((l) => { const m = /at (?:async )?(?:new )?(.*?)(?: \[as [^\]]+\])? ?\(?[^( ]*?:(\d+):\d+\)?$/.exec(l); return m ? `${(m[1] || '').split('.').pop()}@${m[2]}` : ''; }).join(' ');
  };
  const tell = (c, unit, n, at) => { let l = who.get(c); if (!l) who.set(c, (l = new Map())); let w = l.get(at); if (!w) l.set(at, (w = { ...zero(), mesh: 0 })); w[unit] += n; };
  const add = (c, unit, n, at = callers()) => { now[unit] += n; tell(c, unit, n, at); };
  /** One call. Every 64th says who it came from, for all of them would take longer than the picture. */
  const called = (c, unit) => { now[unit]++; if (!(tick++ & 63)) tell(c, unit, 64, callers()); };

  // ---- the card. Of its state only what says how much a draw shades: the viewport, the scissors and the program
  const stateOf = (gl) => { let s = kept.get(gl); if (!s) kept.set(gl, (s = { vp: null, cut: false, box: null, prog: null, by: new Map(), sizes: new WeakMap() })); return s; };
  const BYTES = { [P.RGBA32F]: 16, [P.RGB32F]: 12, [P.RGBA16F]: 8, [P.RG32F]: 8, [P.RGB16F]: 6, [P.RG16F]: 4, [P.R32F]: 4, [P.R32UI]: 4, [P.R16F]: 2, [P.RG8]: 2, [P.R8]: 1, [P.DEPTH_COMPONENT16]: 2, [P.DEPTH_COMPONENT24]: 4 }, texel = (f) => BYTES[f] || 4;
  const bytes = (d) => (!d || typeof d === 'number' ? 0 : d.byteLength ?? 4 * (d.width || 0) * (d.height || 0)), part = (d, from = 0, n = 0) => (d.BYTES_PER_ELEMENT || 1) * (n || (d.length ?? d.byteLength) - from);
  const boundTo = (gl, target) => gl.getParameter({ [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY }[target] || gl.TEXTURE_BINDING_CUBE_MAP) || gl;
  const made = (gl, target, w, h, f, { mips = 1, deep = 1, level = 0 } = {}) => { if (!level) stateOf(gl).sizes.set(boundTo(gl, target), w * h); if (on) add(gl.canvas, 'allotted', w * h * deep * texel(f) * (mips > 1 ? 4 / 3 : 1)); };
  const sent = (gl, n) => { if (on && n) add(gl.canvas, 'sent', n); }, waits = (gl) => add(gl.canvas, 'waits', 1), copies = (w, h) => (gl, a) => { const at = callers(); add(gl.canvas, 'px', Math.abs(w(a) * h(a)), at); add(gl.canvas, 'passes', 1, at); };
  /** What is kept in mind of a call whether it is counted or not. */
  const MIND = {
    viewport(gl, a) { stateOf(gl).vp = a; }, scissor(gl, a) { stateOf(gl).box = a; }, useProgram(gl, a) { stateOf(gl).prog = a[0]; },
    enable(gl, a) { if (a[0] === gl.SCISSOR_TEST) stateOf(gl).cut = true; }, disable(gl, a) { if (a[0] === gl.SCISSOR_TEST) stateOf(gl).cut = false; },
    // (a program's corners are asked for by its first shader, whose text is gone once it is linked and let go of)
    linkProgram(gl, a) { const vs = (gl.getAttachedShaders(a[0]) || []).find((s) => gl.getShaderParameter(s, gl.SHADER_TYPE) === gl.VERTEX_SHADER); stateOf(gl).by.set(a[0], { text: vs ? gl.getShaderSource(vs) : '', twin: null, at: '', turn: 0 }); if (on) add(gl.canvas, 'programs', 1); },
    deleteProgram(gl, a) { stateOf(gl).by.delete(a[0]); },
    texStorage2D(gl, a) { made(gl, a[0], a[3], a[4], a[2], { mips: a[1], deep: a[0] === gl.TEXTURE_CUBE_MAP ? 6 : 1 }); }, texStorage3D(gl, a) { made(gl, a[0], a[3], a[4], a[2], { mips: a[1], deep: a[5] }); },
    texImage2D(gl, a) { const src = a.length > 6 ? a[8] : a[5], [w, h] = a.length > 6 ? [a[3], a[4]] : [src?.width || 0, src?.height || 0]; made(gl, a[0], w, h, a[2], { level: a[1] }); sent(gl, bytes(src)); },
  };
  /** What the browser knows by itself, and nobody waits for: what is bound, the unit, the program, how pixels are packed, the card's limits. */
  const KNOWN = new Set(Object.getOwnPropertyNames(P).filter((k) => /_BINDING|^MAX_|PACK_|^ACTIVE_TEXTURE$|^CURRENT_PROGRAM$/.test(k)).map((k) => P[k]));
  /** What a call asks for. */
  const ASKS = {
    texSubImage2D(gl, a) { sent(gl, bytes(a.length > 7 ? a[8] : a[6])); }, texSubImage3D(gl, a) { sent(gl, bytes(a[10])); }, bufferSubData(gl, a) { sent(gl, part(a[2], a[3], a[4])); },
    bufferData(gl, a) { const n = typeof a[1] === 'number' ? a[1] : a[1] ? part(a[1], a[3], a[4]) : 0; add(gl.canvas, 'allotted', n); if (typeof a[1] !== 'number') sent(gl, n); },
    renderbufferStorage(gl, a) { add(gl.canvas, 'allotted', a[2] * a[3] * texel(a[1])); }, renderbufferStorageMultisample(gl, a) { add(gl.canvas, 'allotted', a[1] * a[3] * a[4] * texel(a[2])); },
    // (what is copied and what is made smaller is shaded too, though no program is asked)
    blitFramebuffer: copies((a) => a[6] - a[4], (a) => a[7] - a[5]), copyTexSubImage2D: copies((a) => a[6], (a) => a[7]), copyTexImage2D: copies((a) => a[5], (a) => a[6]),
    generateMipmap(gl, a) { add(gl.canvas, 'px', (stateOf(gl).sizes.get(boundTo(gl, a[0])) || 0) / 3); },
    // (each of these stands until the card or the driver has come so far. A picture that is read into a buffer of the card's own does not, nor does the question whether a program is there yet)
    readPixels(gl, a) { if (typeof a[6] !== 'number') waits(gl); }, getProgramParameter(gl, a) { if (a[1] !== 0x91b1) waits(gl); }, getParameter(gl, a) { if (!KNOWN.has(a[0])) waits(gl); },
    ...Object.fromEntries(['finish', 'getError', 'getBufferSubData', 'checkFramebufferStatus', 'getShaderParameter', 'getUniformLocation', 'getAttribLocation', 'getUniformBlockIndex', 'getUniform'].map((k) => [k, waits])),
  };
  for (const name of Object.getOwnPropertyNames(P)) if (/^uniform.*v$/.test(name)) ASKS[name] = (gl, a) => { const n = 4 * ((name.startsWith('uniformMatrix') ? a[2] : a[1])?.length || 0); add(gl.canvas, 'sent', n, 'numbers'); };

  /** A draw: how many corners, and of how many pixels. */
  function drew(gl, name, a) {
    const s = stateOf(gl), many = name.startsWith('drawArrays') ? a[2] : name === 'drawRangeElements' ? a[3] : a[1], times = /Instanced/.test(name) ? a[a.length - 1] : 1, p = s.by.get(s.prog), c = gl.canvas;
    let [x, y, w, h] = s.vp || [0, 0, c.width, c.height];
    if (s.cut && s.box) { const [u, v, i, j] = s.box, r = Math.min(x + w, u + i), t = Math.min(y + h, v + j); x = Math.max(x, u); y = Math.max(y, v); w = Math.max(0, r - x); h = Math.max(0, t - y); }
    // (who draws is asked once a program between open and shut: its first draw of all is its warming, src/first-draw.js, and says nothing of that)
    if (p && p.turn !== turn) { p.turn = turn; p.at = callers(); }
    const at = p ? p.at : callers();
    add(c, 'passes', 1, at); add(c, 'corners', many * times, at);
    if (many === 3 && times === 1 && a[0] === gl.TRIANGLES) { add(c, 'px', w * h, at); return; }
    // (of a frame with hundreds of them some sixty are asked, one in so many, and each speaks for those after it)
    if (w * h && many * times && drawn++ % every === 0 && exact) { const n = every * covered(gl, s, p, name, a); meshNow += n; tell(c, 'mesh', n, at); }
  }

  // ---- how many pixels a mesh covers. Its corners are drawn once more by the program's own first shader with a second one that says 1, each piece laid on top of the last, and what lies there is added up: overdraw counts, as it does for the card
  const ONE = '#version 300 es\nprecision highp float; out vec4 o; void main() { o = vec4(1.); }', ADD = '#version 300 es\nprecision highp float; uniform highp sampler2D t; out vec4 o; void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 16, z = textureSize(t, 0); float s = 0.; for (int k = 0; k < 256; k++) { ivec2 q = p + ivec2(k & 15, k >> 4); if (q.x < z.x && q.y < z.y) s += texelFetch(t, q, 0).r; } o = vec4(s); }';
  // (some of these the page has hooked on its contexts for its own count of draws, src/gpu-monitor.js: what the tool does goes by the prototype, past it)
  const bind = (gl, target, f) => P.bindFramebuffer.call(gl, target, f);
  const program = (gl, vs, fs, before = () => {}) => {
    const p = gl.createProgram(); for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); }
    before(p); P.linkProgram.call(gl, p); return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
  };
  const SET = { 0x1406: ['uniform1f'], 0x8b50: ['uniform2fv'], 0x8b51: ['uniform3fv'], 0x8b52: ['uniform4fv'], 0x1404: ['uniform1i'], 0x8b53: ['uniform2iv'], 0x8b54: ['uniform3iv'], 0x8b55: ['uniform4iv'], 0x1405: ['uniform1ui'], 0x8dc6: ['uniform2uiv'], 0x8dc7: ['uniform3uiv'], 0x8dc8: ['uniform4uiv'], 0x8b56: ['uniform1i'], 0x8b5a: ['uniformMatrix2fv', true], 0x8b5b: ['uniformMatrix3fv', true], 0x8b5c: ['uniformMatrix4fv', true] };
  function twinOf(gl, prog, kept) {
    if (kept.twin !== null) return kept.twin;
    const old = !/^\s*#version 300 es/.test(kept.text), p = kept.text && program(gl, kept.text, old ? 'precision highp float; void main() { gl_FragColor = vec4(1.); }' : ONE, (p) => { for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_ATTRIBUTES); i++) { const { name } = gl.getActiveAttrib(prog, i), at = gl.getAttribLocation(prog, name); if (at >= 0) gl.bindAttribLocation(p, at, name); } });
    if (!p) return (kept.twin = undefined);
    const give = [];
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const { name, size, type } = gl.getActiveUniform(p, i), [set, matrix] = SET[type] || ['uniform1i'];
      for (let k = 0; k < size; k++) { const one = size > 1 || /\[0\]$/.test(name) ? name.replace(/\[0\]$/, `[${k}]`) : name, from = gl.getUniformLocation(prog, one), to = gl.getUniformLocation(p, one); if (from && to) give.push(() => { const v = gl.getUniform(prog, from); if (matrix) gl[set](to, false, v); else gl[set](to, v); }); }
    }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORM_BLOCKS); i++) { const j = gl.getUniformBlockIndex(prog, gl.getActiveUniformBlockName(p, i)); give.push(() => gl.uniformBlockBinding(p, i, gl.getActiveUniformBlockParameter(prog, j, gl.UNIFORM_BLOCK_BINDING))); }
    return (kept.twin = { p, give });
  }
  function covered(gl, s, p, name, a) {
    own = true;
    const ask = (k) => gl.getParameter(k), is = (k) => gl.isEnabled(k), was = { draw: ask(gl.DRAW_FRAMEBUFFER_BINDING), read: ask(gl.READ_FRAMEBUFFER_BINDING), vao: ask(gl.VERTEX_ARRAY_BINDING), unit: ask(gl.ACTIVE_TEXTURE), vp: ask(gl.VIEWPORT), mask: ask(gl.COLOR_WRITEMASK), clear: ask(gl.COLOR_CLEAR_VALUE), pack: ask(gl.PIXEL_PACK_BUFFER_BINDING),
      on: [gl.BLEND, gl.DEPTH_TEST, gl.STENCIL_TEST, gl.SCISSOR_TEST].map((k) => [k, is(k)]), how: [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map(ask), eq: [gl.BLEND_EQUATION_RGB, gl.BLEND_EQUATION_ALPHA].map(ask) };
    let n = 0, sheet = 0;
    try {
      gl.activeTexture(gl.TEXTURE0); sheet = ask(gl.TEXTURE_BINDING_2D);
      const twin = p && twinOf(gl, s.prog, p), W = was.vp[0] + was.vp[2], H = was.vp[1] + was.vp[3];
      if (!twin) { blind++; return 0; }
      // (a context that draws into bytes alone has not asked for sheets of numbers yet)
      const T = (s.tools ??= gl.getExtension('EXT_color_buffer_float') && { add: program(gl, '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0, 1); }', ADD), vao: gl.createVertexArray(), W: 0, H: 0 });
      if (!T) { blind++; return 0; }
      if (T.W < W || T.H < H) {
        T.W = Math.max(T.W, W); T.H = Math.max(T.H, H); T.w = Math.ceil(T.W / 16); T.h = Math.ceil(T.H / 16);
        for (const [k, f, w, h] of [['big', gl.R16F, T.W, T.H], ['small', gl.R32F, T.w, T.h]]) {
          if (T[k]) { gl.deleteTexture(T[k].t); gl.deleteFramebuffer(T[k].f); }
          const t = gl.createTexture(), fb = P.createFramebuffer.call(gl); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, f, w, h); bind(gl, gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); T[k] = { t, f: fb };
        }
        T.said = new Float32Array(4 * T.w * T.h);
        gl.bindTexture(gl.TEXTURE_2D, sheet);                 // (the mesh may read its places from what is bound there, as the sparks of the Jets do)
      }
      bind(gl, gl.FRAMEBUFFER, T.big.f); gl.disable(gl.SCISSOR_TEST); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); if (was.on[3][1]) gl.enable(gl.SCISSOR_TEST);
      gl.useProgram(twin.p); for (const give of twin.give) give();
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.DEPTH_TEST); gl.disable(gl.STENCIL_TEST);
      P[name].apply(gl, a);
      gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); gl.bindVertexArray(T.vao); bind(gl, gl.FRAMEBUFFER, T.small.f); gl.viewport(0, 0, T.w, T.h); gl.useProgram(T.add); gl.bindTexture(gl.TEXTURE_2D, T.big.t);
      P.drawArrays.call(gl, gl.TRIANGLES, 0, 3); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.readPixels(0, 0, T.w, T.h, gl.RGBA, gl.FLOAT, T.said);
      for (let i = 0; i < T.said.length; i += 4) n += T.said[i];
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, sheet); gl.activeTexture(was.unit); gl.bindVertexArray(was.vao); bind(gl, gl.DRAW_FRAMEBUFFER, was.draw); bind(gl, gl.READ_FRAMEBUFFER, was.read); gl.viewport(...was.vp); gl.colorMask(...was.mask); gl.clearColor(...was.clear); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, was.pack);
      for (const [k, set] of was.on) if (set) gl.enable(k); else gl.disable(k);
      gl.blendFuncSeparate(...was.how); gl.blendEquationSeparate(...was.eq); gl.useProgram(s.prog); own = false;
    }
    return n;
  }

  for (const name of Object.getOwnPropertyNames(P)) {
    const f = Object.getOwnPropertyDescriptor(P, name).value, mind = MIND[name], asks = ASKS[name], draws = /^draw(Arrays|Elements|RangeElements)/.test(name);
    if (typeof f !== 'function' || name === 'constructor') continue;
    P[name] = function (...a) {
      if (!own && (on || mind)) { own = true; try { if (on) called(this.canvas, 'calls'); if (mind) mind(this, a); if (on && asks) asks(this, a); } finally { own = false; } if (on && draws) drew(this, name, a); }
      return f.apply(this, a);
    };
  }

  // ---- the 2D canvas, every call of it, and how much of it the large ones fill
  const PATH = { name: 'a path' }, FILLS = { drawImage: (a) => (a.length > 5 ? a[7] * a[8] : a.length > 3 ? a[3] * a[4] : (a[0].width || 0) * (a[0].height || 0)), fillRect: (a) => a[2] * a[3], clearRect: (a) => a[2] * a[3], putImageData: (a) => a[0].width * a[0].height };
  for (const G of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D, window.Path2D]) {
    for (const name of G ? Object.getOwnPropertyNames(G.prototype) : []) {
      const f = Object.getOwnPropertyDescriptor(G.prototype, name).value, fills = FILLS[name];
      if (typeof f !== 'function' || name === 'constructor') continue;
      G.prototype[name] = function (...a) {
        if (on && !own) {
          const c = this.canvas || PATH; called(c, 'paint');
          if (name === 'getImageData') add(c, 'waits', 1);
          if (fills) { const m = name === 'putImageData' ? { a: 1, b: 0, c: 0, d: 1 } : C.aside(() => this.getTransform()); add(c, 'px', Math.min(c.width * c.height, Math.abs(fills(a) * (m.a * m.d - m.b * m.c)))); }
        }
        return f.apply(this, a);
      };
    }
  }
  // (a canvas that takes another size is made anew, and what it had is gone)
  const CANVAS = HTMLCanvasElement.prototype;
  for (const side of ['width', 'height']) { const d = Object.getOwnPropertyDescriptor(CANVAS, side); Object.defineProperty(CANVAS, side, { ...d, set(v) { if (on && !own && v !== this[side]) add(this, 'allotted', 4 * v * (side === 'width' ? this.height : this.width)); d.set.call(this, v); } }); }
  for (const name of ['toDataURL', 'toBlob']) { const f = CANVAS[name]; CANVAS[name] = function (...a) { if (on && !own) add(this, 'waits', 1); return f.apply(this, a); }; }

  const nameOf = (c) => c.name || (c.id ? `#${c.id}` : c.className ? `.${String(c.className).trim().split(/\s+/).pop()}` : 'a canvas that nobody sees');
  C.open = (by = false) => { who = new Map(); now = zero(); sum = zero(); most = zero(); beats = exacts = meshes = meshNow = drawn = tick = blind = 0; every = 1; exact = false; named = by; turn++; on = true; };
  C.exact = (yes) => { exact = yes; };
  C.beat = () => { if (exact) { exacts++; meshes += meshNow; } for (const k of KEYS) { sum[k] += now[k]; most[k] = Math.max(most[k], now[k] + (k === 'px' ? meshNow : 0)); now[k] = 0; } every = Math.ceil(drawn / 64) || 1; drawn = meshNow = 0; beats++; };
  C.aside = (f) => { const was = own; own = true; try { return f(); } finally { own = was; } };
  C.shut = () => {
    on = exact = false;
    const n = Math.max(1, beats), m = Math.max(1, exacts), share = (k, v, mesh) => (WHOLE.includes(k) ? v : v / n) + (k === 'px' ? mesh / m : 0);
    return { beats, blind, of: Object.fromEntries(KEYS.map((k) => [k, [share(k, sum[k], meshes), most[k]]])), who: [...who].flatMap(([c, l]) => [...l].map(([at, w]) => ({ on: nameOf(c), at, ...Object.fromEntries(KEYS.map((k) => [k, share(k, w[k], w.mesh)]).filter(([, v]) => v)) }))) };
  };
}

// ---------------------------------------------------------------------------------------------- outside the page

/** Small things that many draw through: whoever asked them is meant (src/README.md, "Small shared things"). */
const SHARED = /^src\/(?:gl-utils|gl-math|gpu-monitor|first-draw|fluid-pass-gl|programs-ahead|shader-compile|paint-2d|perf|in-steps)\.js$/;

/** So many signs, blanks left out, are told as a line of script: about what one of the built page's has. */
const LINE = 30;

/**
 * A page built with its names (node tools/build.mjs --no-minify), as a map: which file of src/ a line of it, or a place in its script, is from. The builder writes each file's name above it.
 *   ofLine(n)      'src/disc.js', or '' where it is none of the page's own
 *   ofCaller(at)   of the callers `name@line name@line …` the first that is no small shared thing: { file, name }
 *   signs(a, b)    how many signs, blanks left out, stand between two places of the text;   ofPlace(i)   the file that a place is in
 *   scriptOf(n)    where the script that is n signs long begins (a page has several, and one address for them all), or -1
 */
export function mapOf(html) {
  const files = [], starts = [0], before = new Uint32Array(html.length + 1);
  for (let i = 0; i < html.length; i++) { const c = html.charCodeAt(i); before[i + 1] = before[i] + (c > 32 ? 1 : 0); if (c === 10) starts.push(i + 1); }
  starts.forEach((from, n) => { const m = html.charCodeAt(from) > 47 ? null : /^[ \t]*\/\/ (?:\S*\/)?(src\/\S+\.js)[ \t\r]*$/.exec(html.slice(from, Math.min(from + 300, (starts[n + 1] ?? html.length + 1) - 1))); if (m) files.push([n + 1, m[1]]); });
  const last = (list, v, at) => { let lo = 0, hi = list.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (at(list[mid]) <= v) lo = mid + 1; else hi = mid; } return lo - 1; };
  const ofLine = (n) => files[last(files, n, (f) => f[0])]?.[1] ?? '';
  const ofCaller = (at) => { const all = at.split(' ').map((c) => { const i = c.lastIndexOf('@'), name = c.slice(0, i); return { name: name === '<anonymous>' ? '' : name, file: ofLine(Number(c.slice(i + 1))) }; }).filter((c) => c.file), one = all.find((c) => !SHARED.test(c.file)) ?? all[all.length - 1]; return one ? { file: one.file, name: all.slice(all.indexOf(one)).find((c) => c.name && c.file === one.file)?.name || 'a function with no name' } : { name: '', file: '' }; };
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => { const from = m.index + m[0].length; return { from, long: html.indexOf('</script', from) - from }; });
  return { named: files.length > 0, ofLine, ofCaller, ofPlace: (i) => ofLine(last(starts, i, (s) => s) + 1), signs: (a, b) => before[b] - before[a], scriptOf: (n) => scripts.find((s) => s.long === n)?.from ?? -1 };
}

/**
 * How many lines of the page's script were run, from the browser's own count of how often each block of each function was (Profiler.takePreciseCoverage: exact, and the same on every machine). A block's signs are those that are in no
 * block and in no function inside it. → { lines, by: { 'src/file.js function': lines } }
 *   url      the page's own: the tool's scripts are none of the page's
 *   begins   a Map that the caller keeps for a page, from its scripts to where each begins in its HTML: the whole of a script is told of only once, when it is run
 */
export function linesRun(result, map, url, begins = new Map()) {
  const by = {}; let lines = 0;
  for (const s of result) {
    if (s.url.split('#')[0] !== url) continue;
    if (!begins.has(s.scriptId)) begins.set(s.scriptId, map.scriptOf(Math.max(0, ...s.functions.map((f) => f.ranges[0].endOffset))));
    const from = begins.get(s.scriptId), open = [];
    if (from < 0) continue;
    const blocks = s.functions.flatMap((f) => f.ranges.map((r) => ({ ...r, name: f.functionName, of: f.ranges[0].startOffset }))).sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
    const run = (b, signs) => { if (!signs) return; b.key ??= `${map.ofPlace(from + b.of) || 'the page'} ${b.name || '(no name)'}`; by[b.key] = (by[b.key] || 0) + signs / LINE; lines += signs / LINE; };
    for (const b of blocks) {
      while (open.length && open[open.length - 1].endOffset <= b.startOffset) open.pop();
      const n = map.signs(from + b.startOffset, from + b.endOffset), round = open[open.length - 1];
      run(b, n * b.count); if (round) run(round, -n * round.count);
      open.push(b);
    }
  }
  return { lines, by };
}
