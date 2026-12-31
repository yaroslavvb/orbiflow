// _gl-mock.js — the one stand-in WebGL2 context of the fluid's unit tests (the take-out lane fluid, row sw-37).
//
// The fluid's test files each held a copy of the same hand-built context, and the copies had drifted apart. What a
// context has is part of what it does: the engines ask `typeof gl.getExtension`, `typeof gl.checkFramebufferStatus`,
// `typeof gl.getUniformBlockIndex` and the like, and take another path when a member is missing. So the copies are
// kept member for member: createMockGl makes the whole context, and a file names the members its own copy did not have
// (`without`) and what its copy did its own way (`ext`, `completion`, `uniforms`, `shaders`; and `own`, a function of
// the context and its events that gives the members a file's copy had of its own, laid over the rest).
//
//   const { gl, events, finishCompile } = createMockGl({ shaders: [ZOOM_SHADERS, FLUID_SHADERS], uniforms: 'program' });
//   const env = mountCanvas(gl);   // document.createElement('canvas') hands out a canvas whose webgl2 context is gl
//   ...                            // env.overlayCanvas for createFluidGL, env.listeners for the context's events
//   env.restore();                 // puts document back
//
// What it records (events): programs linked; draws, all and by the tag of their fragment shader (its key in one of
// `shaders`, else 'unknown'; or what `tagOf` says of its source, told whole: wholeText; with `shaders: null` a program has no tag at all);
// uniforms by tag (`uniforms: 'program'`: what the program held at each draw; `'tag'`: uniform1i and uniform1f as they
// are set); programs, framebuffers, textures and vertex arrays deleted; texture uploads (texSubImageCalls;
// texSubImages too, made at the first); uniform blocks bound; the unit of uDisplayUv.
//
// A compile never fails and a link never fails. KHR_parallel_shader_compile: `ext: 'parallel'` offers it when
// `parallel` is set (else no extension at all), and `completion: true` answers COMPLETION_STATUS_KHR with the
// compile's state, which finishCompile() ends; `ext: 'empty'` answers every name with an empty object.

const KHR_COMPLETION = 0x91B1;

// Every constant of the copies, in the order the fullest of them had.
export const GL_ENUMS = Object.freeze({
  VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82,
  ACTIVE_UNIFORMS: 0x8b86, TEXTURE_2D: 0x0de1, TEXTURE_CUBE_MAP: 0x8513, TEXTURE_CUBE_MAP_POSITIVE_X: 0x8515,
  TEXTURE0: 0x84c0, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800,
  TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072,
  LINEAR: 0x2601, NEAREST: 0x2600, CLAMP_TO_EDGE: 0x812f, REPEAT: 0x2901,
  FRAMEBUFFER: 0x8d40, COLOR_ATTACHMENT0: 0x8ce0, FRAMEBUFFER_COMPLETE: 0x8cd5,
  RGBA16F: 0x881a, RG16F: 0x822f, R16F: 0x822d, RGBA32F: 0x8814, RG32F: 0x8230, RGBA8: 0x8058,
  RGBA: 0x1908, RG: 0x8227, RED: 0x1903, HALF_FLOAT: 0x140b, FLOAT: 0x1406, UNSIGNED_BYTE: 0x1401,
  UNIFORM_BUFFER: 0x8a11, DYNAMIC_DRAW: 0x88e8, COLOR_BUFFER_BIT: 0x4000,
  SCISSOR_TEST: 0x0c11, BLEND: 0x0be2, DEPTH_TEST: 0x0b71, CULL_FACE: 0x0b44,
  TRIANGLES: 0x0004, INVALID_INDEX: 0xffffffff, POINTS: 0x0000, ZERO: 0, ONE: 1, ONE_MINUS_SRC_ALPHA: 0x0303,
  CONSTANT_COLOR: 0x8001,
  INT: 0x1404, BOOL: 0x8b56,
  FLOAT_VEC2: 0x8b50, FLOAT_VEC3: 0x8b51, FLOAT_VEC4: 0x8b52,
  INT_VEC2: 0x8b53, FLOAT_MAT3: 0x8b5b,
  SAMPLER_2D: 0x8b5e, SAMPLER_CUBE: 0x8b60, SAMPLER_2D_ARRAY: 0x8dc1,
});

const GLSL_UNIFORM_TYPES = Object.freeze({
  float: GL_ENUMS.FLOAT, int: GL_ENUMS.INT, bool: GL_ENUMS.BOOL,
  vec2: GL_ENUMS.FLOAT_VEC2, vec3: GL_ENUMS.FLOAT_VEC3, vec4: GL_ENUMS.FLOAT_VEC4,
  ivec2: GL_ENUMS.INT_VEC2, mat3: GL_ENUMS.FLOAT_MAT3,
  sampler2D: GL_ENUMS.SAMPLER_2D, samplerCube: GL_ENUMS.SAMPLER_CUBE, sampler2DArray: GL_ENUMS.SAMPLER_2D_ARRAY,
});

// The names and types of the uniforms a shader declares, as getActiveUniform lists them; one line may declare several.
export const uniformDeclsOf = (src) => [...src.matchAll(/uniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+(?:\[\d+\])?(?:\s*,\s*\w+(?:\[\d+\])?)*)\s*;/g)]
  .flatMap((m) => m[2].split(',').map((one) => ({ name: one.trim().replace(/\[.*/, ''), type: GLSL_UNIFORM_TYPES[m[1]] || 0 })));
export const uniformNamesOf = (src) => uniformDeclsOf(src).map(({ name }) => name);

/** The whole text of a shader that was given with some of its uniforms written in (src/gl-utils.js, withFacts): a program goes by the name of that one here. */
export const wholeText = (src) => src.replace(/\bconst (\w+) (u[A-Z]\w*) = [^;\n]*;/g, 'uniform $1 $2;');
/** ... and what those are, by name. */
export const factsOf = (src) => Object.fromEntries([...src.matchAll(/\bconst \w+ (u[A-Z]\w*) = ([^;\n]*);/g)].map(([, name, value]) => [name, Number(value)]));
/** ... and the same as a uniform is told it, number by number (`vec4(0.0)`: four of them). (But not how strong the eddies of a second scale would be, which is told as well where a text says that there are none: src/fluid-shaders-common.js, atOneScale.) */
export const factNumbersOf = (src) => new Map([...src.matchAll(/\bconst (\w+) (u[A-Z]\w*) = (?:vec\d\()?([^;\n)]*)\)?;/g)].filter(([, , name]) => name !== 'uCascadeAmp').map(([, type, name, value]) => {
  const own = value.split(',').map(Number), many = Number(/^vec(\d)$/.exec(type)?.[1] ?? 1);
  return [name, own.length < many ? Array(many).fill(own[0]) : own];
}));

/** Assert balanced (), {}, and [] in GLSL source text. */
export function checkBalanced(src, label, assert) {
  let par = 0, br = 0, sq = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '(') par++; else if (c === ')') par--;
    else if (c === '{') br++; else if (c === '}') br--;
    else if (c === '[') sq++; else if (c === ']') sq--;
    assert.ok(par >= 0 && br >= 0 && sq >= 0, `${label}: unmatched closer '${c}' at ${i}`);
  }
  assert.equal(par, 0, `${label}: unbalanced () (${par})`);
  assert.equal(br, 0, `${label}: unbalanced {} (${br})`);
  assert.equal(sq, 0, `${label}: unbalanced [] (${sq})`);
}

export function createMockGl({
  shaders = [], tagOf = null, ext = 'empty', parallel = false, completion = false, uniforms = null, without = [], own = null,
} = {}) {
  let nextId = 1;
  let compileDone = !parallel;
  const events = {
    programsCompiled: 0,
    drawArraysCalls: 0,
    drawsByTag: new Map(),
    uniformsByTag: new Map(),
    deletedPrograms: 0,
    deletedFbos: 0,
    deletedTextures: 0,
    deletedVaos: 0,
    texSubImageCalls: 0,
    uboBindings: 0,
    lastDisplayUvUnit: -1,
    refused: [],
  };
  const uniformNames = new Map();
  const uniformTypes = new Map();
  const lastUniforms = new Map();
  let curProg = null;
  const nameOf = tagOf || ((src) => {
    for (const table of shaders) for (const [k, v] of Object.entries(table)) if (v === src) return k;
    return 'unknown';
  });
  const tagShader = (src) => nameOf(wholeText(src));
  // uniforms: 'program' keeps what each program was given and copies it under the tag at each draw.
  const keep = (loc, val) => {
    if (!loc || !loc.p) return;
    let rec = lastUniforms.get(loc.p);
    if (!rec) { rec = Object.create(null); lastUniforms.set(loc.p, rec); }
    rec[loc.name] = val;
  };
  // uniforms: 'tag' writes uniform1i and uniform1f under the program's tag as they are set.
  const byTag = (loc, val) => {
    if (!loc || !loc.p || !loc.name) return;
    const tag = loc.p.tag || 'unknown';
    let rec = events.uniformsByTag.get(tag);
    if (!rec) { rec = {}; events.uniformsByTag.set(tag, rec); }
    rec[loc.name] = val;
  };
  // A uniform that is written into a program's text (src/gl-utils.js, withFacts) is listed with the others here, which no card does: what the page tells the program of it is held against the text, and a draw that was told another value is refused. (The page may
  // catch that: `events.refused` has them all.)
  const refusal = (p) => { for (const [name, value] of p?.toldFacts || []) if (value.some((x, i) => Number(x) !== p.facts.get(name)[i])) return `${p.tag || 'a program'} is told ${name} = ${value.map(Number).join(', ')}, and its text has ${p.facts.get(name).join(', ')}`; return ''; };
  const hold = (loc, ...value) => { if (loc?.p?.facts?.has(loc.name)) (loc.p.toldFacts ||= new Map()).set(loc.name, value); };
  const kept = uniforms === 'program';
  const scalar = kept ? keep : uniforms === 'tag' ? byTag : () => {};
  const vector = kept ? keep : () => {};
  const gl = {
    ...GL_ENUMS,
    getExtension: ext === 'parallel'
      ? (name) => (parallel && name === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: KHR_COMPLETION } : null)
      : () => ({}),
    createProgram: shaders ? () => ({ id: nextId++, uniforms: [], tag: '' }) : () => ({ id: nextId++, uniforms: [] }),
    deleteProgram: () => { events.deletedPrograms++; },
    createShader: (type) => ({ id: nextId++, type, src: '' }),
    deleteShader: () => {},
    shaderSource: (s, src) => { s.src = src; },
    compileShader: (s) => { s.uniforms = uniformDeclsOf(wholeText(s.src)); s.facts = factNumbersOf(s.src); },
    getShaderParameter: () => true,
    getShaderInfoLog: () => '',
    attachShader: (p, s) => {
      if (s.uniforms) p.uniforms.push(...s.uniforms);
      if (s.facts?.size) p.facts = new Map([...(p.facts || []), ...s.facts]);
      if (shaders && s.type === GL_ENUMS.FRAGMENT_SHADER) p.tag = tagShader(s.src);
    },
    linkProgram: (p) => {
      events.programsCompiled++;
      const seen = new Map();
      for (const entry of p.uniforms) {
        const name = typeof entry === 'string' ? entry : entry.name;
        const type = typeof entry === 'string' ? 0 : entry.type;
        if (!seen.has(name)) seen.set(name, type);
      }
      // Keep p.uniforms as string names for tests that call p.uniforms.includes('...').
      p.uniforms = [...seen.keys()];
      uniformNames.set(p, p.uniforms);
      uniformTypes.set(p, [...seen.entries()].map(([name, type]) => ({ name, type })));
    },
    getProgramParameter: (p, pname) => {
      if (completion && pname === KHR_COMPLETION) return compileDone;
      if (pname === GL_ENUMS.LINK_STATUS) return true;
      if (pname === GL_ENUMS.ACTIVE_UNIFORMS) return (uniformNames.get(p) || []).length;
      return 0;
    },
    getProgramInfoLog: () => '',
    getActiveUniform: (p, i) => (uniformTypes.get(p) || [])[i] || { name: (uniformNames.get(p) || [])[i] },
    getUniformLocation: (p, name) => ({ p, name }),
    getUniformBlockIndex: () => 0,
    uniformBlockBinding: () => { events.uboBindings++; },
    useProgram: (p) => { curProg = p; },
    createVertexArray: () => ({ id: nextId++ }),
    deleteVertexArray: () => { events.deletedVaos++; },
    bindVertexArray: () => {},
    createBuffer: () => ({ id: nextId++ }),
    bindBuffer: () => {},
    bufferData: () => {},
    bufferSubData: () => {},
    bindBufferBase: () => {},
    createTexture: () => ({ id: nextId++ }),
    deleteTexture: () => { events.deletedTextures++; },
    bindTexture: () => {},
    activeTexture: () => {},
    texParameteri: () => {},
    texImage2D: () => {},
    texSubImage2D: () => { events.texSubImageCalls++; events.texSubImages = (events.texSubImages || 0) + 1; },
    createFramebuffer: () => ({ id: nextId++ }),
    deleteFramebuffer: () => { events.deletedFbos++; },
    bindFramebuffer: () => {},
    framebufferTexture2D: () => {},
    checkFramebufferStatus: () => GL_ENUMS.FRAMEBUFFER_COMPLETE,
    viewport: () => {},
    scissor: () => {},
    clearColor: () => {},
    clear: () => {},
    enable: () => {},
    disable: () => {},
    blendFunc: () => {},
    blendColor: () => {},
    drawArrays: () => {
      const said = refusal(curProg);
      if (said) { events.refused.push(said); throw new Error(said); }
      events.drawArraysCalls++;
      const tag = curProg ? curProg.tag : 'unknown';
      events.drawsByTag.set(tag, (events.drawsByTag.get(tag) || 0) + 1);
      if (kept && curProg && lastUniforms.has(curProg)) events.uniformsByTag.set(tag, { ...lastUniforms.get(curProg) });
    },
    drawArraysInstanced: () => gl.drawArrays(),
    drawElementsInstanced: () => {},
    blitFramebuffer: () => {},
    uniform1i: (l, x) => { if (l && l.name === 'uDisplayUv') events.lastDisplayUvUnit = x; hold(l, x); scalar(l, x); },
    uniform1iv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniform2i: (l, x, y) => vector(l, [x, y]),
    uniform2iv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniform1f: (l, x) => { hold(l, x); scalar(l, x); },
    uniform1fv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniform2f: (l, x, y) => { hold(l, x, y); vector(l, [x, y]); },
    uniform3f: (l, x, y, z) => { hold(l, x, y, z); vector(l, [x, y, z]); },
    uniform4f: (l, x, y, z, w) => { hold(l, x, y, z, w); vector(l, [x, y, z, w]); },
    uniform2fv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniform3fv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniform4fv: (l, v) => vector(l, kept ? Array.from(v) : v),
    uniformMatrix3fv: () => {},
  };
  if (ext === null) delete gl.getExtension;
  for (const name of without) {
    if (!(name in gl)) throw new Error(`_gl-mock: no member ${name} to leave out`);
    delete gl[name];
  }
  if (own) Object.assign(gl, own(gl, events));
  return { gl, events, finishCompile() { compileDone = true; } };
}

/**
 * What `gl` is asked to draw from now on, as the passes a card that draws by tiles makes of it: one begins with the first clear or draw into
 * a target, and ends where another target is bound or coarser copies are made of a picture. take() hands over those since the last call:
 * { fbo, size: [w, h], cleared: it begins with a clear, draws: [{ tag, over: it is laid over what is there, box: [x, y, w, h] or null }] }.
 */
export function watchPasses(gl) {
  let passes = [], pass = null, fbo = null, size = null, tag = 'unknown', over = false, boxed = false, box = null;
  const lay = (name, fn) => { const was = gl[name]; gl[name] = (...a) => { fn(...a); return was ? was(...a) : undefined; }; };
  const now = () => { if (!pass) passes.push(pass = { fbo, size, cleared: false, draws: [] }); pass.size = size; return pass; };
  const draw = () => { now().draws.push({ tag, over, box: boxed ? box : null }); };
  const turn = (on) => (what) => { if (what === gl.BLEND) over = on; if (what === gl.SCISSOR_TEST) boxed = on; };
  lay('bindFramebuffer', (target, to) => { if (to !== fbo) { fbo = to; pass = null; } });
  lay('generateMipmap', () => { pass = null; });
  lay('useProgram', (p) => { tag = p && p.tag ? p.tag : 'unknown'; });
  lay('enable', turn(true));
  lay('disable', turn(false));
  lay('viewport', (x, y, w, h) => { size = [w, h]; });
  lay('scissor', (...a) => { box = a; });
  lay('clear', () => { if (!now().draws.length) pass.cleared = true; });
  lay('drawArrays', draw);
  lay('drawArraysInstanced', draw);
  return { take() { const all = passes; passes = []; pass = null; return all; } };
}

/** Lightweight Proxy WebGL2 stub that synthesizes enum constants and create* handles (viscosity.test, waves.test). */
export function createProxyMockGl() {
  let id = 1;
  const names = new Map(), known = {
    getExtension: () => ({}), getParameter: () => 16384, getError: () => 0, isContextLost: () => false,
    getShaderParameter: () => true, getShaderInfoLog: () => '', getProgramInfoLog: () => '', getUniformBlockIndex: () => 0,
    shaderSource: (sh, src) => { sh.uniforms = uniformNamesOf(src); },
    attachShader: (p, sh) => { p.uniforms = [...new Set([...(p.uniforms || []), ...(sh.uniforms || [])])]; },
    getProgramParameter: (p, what) => (what === gl.ACTIVE_UNIFORMS ? (p.uniforms || []).length : true),
    getActiveUniform: (p, i) => ({ name: p.uniforms[i] }), getUniformLocation: (p, name) => ({ name }),
    checkFramebufferStatus: () => gl.FRAMEBUFFER_COMPLETE,
  };
  const gl = new Proxy(known, {
    get(t, k) {
      if (k in t || typeof k !== 'string') return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) { if (!names.has(k)) names.set(k, 0x4000 + names.size); return names.get(k); }
      return k.startsWith('create') ? () => ({ id: id++ }) : () => {};
    },
  });
  return gl;
}

// The page's side: document.createElement('canvas') gives a canvas whose webgl2 context is gl, and the overlay that
// createFluidGL takes; listeners holds what the engine listens for on its canvas (webglcontextlost, ...).
export function mountCanvas(gl) {
  const listeners = new Map();
  const createdCanvas = {
    className: '', width: 0, height: 0, style: {}, attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k]; },
    addEventListener(t, fn) { listeners.set(t, fn); },
    getContext: (k) => (k === 'webgl2' ? gl : null),
  };
  const overlayCanvas = { parentElement: { insertBefore() {} } };
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => createdCanvas };
  return {
    overlayCanvas, listeners,
    restore() { if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc; },
  };
}
