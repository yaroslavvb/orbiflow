// card.mjs — a graphics card that draws nothing: a WebGL2 context with every method and every constant of the real one, a
// tally of what it is told (tally.mjs), and the answers of a card of his device's kind. No shader is compiled: what a
// shader declares is read from its text, and every program links. A context is lost where somebody has it lost (WEBGL_lose_context),
// and comes back where the page wanted it kept and somebody asks for it: the events come in a later task, as a browser's do.
import { world } from './world.mjs';
import { SEED, hashNumber, hashText, looked, say } from './log.mjs';
import { Tally } from './tally.mjs';
import { fillPixels } from './canvas2d.mjs';
import { putTask } from './clock.mjs';
import { Event, tell } from './events.mjs';
import { EXTENSION_CONSTANTS, GL_CONSTANTS as GL } from '../gl-constants.mjs';
import { WEBGL2_METHODS } from '../gl-tape.mjs';

// (a program is ready, and a timer's answer there, so long after it was asked for; a frame costs the card 2 ms. They are linked side by side, as a Mac links them, and a short one
// is through before a long one: by that the page knows such a card, src/card-programs.js)
const COMPILE_MS = 30, SHORT_MS = 5, SHORT = 3000, TIMED_MS = 34, FRAME_NS = 2e6;

/** A thing the card made: its kind and its number, counted for each kind. */
class Thing {
  constructor(kind, number, more) {
    Object.assign(this, { kind_: kind, number_: number, name_: hashNumber(hashText(SEED, kind), number), ...more });
  }
  hash_() { return this.name_; }
  word_() { return `${this.kind_}${this.number_}`; }
}
class UniformLocation {
  constructor(program, name) { this.program_ = program; this.uniform_ = name; }
  hash_() { return (this.name_ ||= hashText(this.program_.hash_(), this.uniform_)); }
  word_() { return `${this.uniform_}@${this.program_.word_()}`; }
}

const TYPES = {
  float: 'FLOAT', vec2: 'FLOAT_VEC2', vec3: 'FLOAT_VEC3', vec4: 'FLOAT_VEC4', int: 'INT', ivec2: 'INT_VEC2', ivec3: 'INT_VEC3',
  ivec4: 'INT_VEC4', uint: 'UNSIGNED_INT', uvec2: 'UNSIGNED_INT_VEC2', uvec3: 'UNSIGNED_INT_VEC3', uvec4: 'UNSIGNED_INT_VEC4', bool: 'BOOL',
  bvec2: 'BOOL_VEC2', bvec3: 'BOOL_VEC3', bvec4: 'BOOL_VEC4', mat2: 'FLOAT_MAT2', mat3: 'FLOAT_MAT3', mat4: 'FLOAT_MAT4',
  sampler2D: 'SAMPLER_2D', samplerCube: 'SAMPLER_CUBE', sampler2DArray: 'SAMPLER_2D_ARRAY', sampler3D: 'SAMPLER_3D', usampler2D: 'UNSIGNED_INT_SAMPLER_2D',
};
const typeOf = (type) => GL[TYPES[type]] ?? refuse(`a type it does not know: ${type}`);
const refuse = (words) => { throw new Error(words); };
const PRECISION = '(?:(?:highp|mediump|lowp)\\s+)?';
const NUMBERS = /#define\s+(\w+)\s+(\d+)\b|\bint\s+(\w+)\s*=\s*(\d+)\s*;/g, BLOCKS = /\buniform\s+(\w+)\s*\{/g;
const UNIFORMS = new RegExp(`\\buniform\\s+${PRECISION}(\\w+)\\s+([^;{}]+);`, 'g');
const AT_PLACE = String.raw`(?:layout\s*\(\s*location\s*=\s*(\d+)\s*\)\s*)?`;
const INPUTS = new RegExp(`${AT_PLACE}\\b(?:in|attribute)\\s+${PRECISION}(\\w+)\\s+(\\w+)\\s*;`, 'g');
/** A uniform that the page has written into the text (src/gl-utils.js, withFacts): its type, its name, its numbers. (But not uCascadeAmp, how strong the eddies of a second scale would be: that is told as well where a text says that there are none.) */
const FACTS = /\bconst\s+(\w+)\s+(u[A-Z]\w*)\s*=\s*(?:vec\d\()?([^;\n)]*)\)?\s*;/g;
/** What a program's two shaders declare, read from their text: its uniforms (each once), its blocks, its vertex shader's inputs. */
function declaredBy(program) {
  if (program.declared_) return program.declared_;
  const uniforms = new Map(), blocks = new Set(), inputs = [], facts = new Map();
  for (const { type_, source_ } of program.shaders_) {
    const source = source_.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, ' ');
    const numbers = new Map([...source.matchAll(NUMBERS)].map(([, a, x, b, y]) => [a ?? b, Number(x ?? y)]));
    for (const [, name] of source.matchAll(BLOCKS)) blocks.add(name);
    for (const [, type, names] of source.matchAll(UNIFORMS)) {
      for (const one of names.split(',')) {
        const [, name, many] = /(\w+)\s*(?:\[\s*(\w+)\s*\])?\s*$/.exec(one.replace(/\[\s*(\w+)\s*\*\s*(\w+)\s*\]/, (_, a, b) => `[${(numbers.get(a) ?? Number(a)) * (numbers.get(b) ?? Number(b))}]`)) ?? refuse(`a uniform it cannot read: ${type} ${one}`);
        const size = many === undefined ? 1 : Number(many) || (numbers.get(many) ?? refuse(`an array whose size is no number: ${one}`));
        if (!uniforms.has(name)) uniforms.set(name, { name: many === undefined ? name : `${name}[0]`, size, type: typeOf(type) });
      }
    }
    if (world.card.holdsFacts) {
      for (const [, type, name, value] of source.matchAll(FACTS)) {
        if (name === 'uCascadeAmp') continue;
        const own = value.split(',').map(Number), many = Number(/^vec(\d)$/.exec(type)?.[1] ?? 1);
        uniforms.set(name, { name, size: 1, type: typeOf(type) }); facts.set(name, own.length < many ? Array(many).fill(own[0]) : own);
      }
    }
    if (type_ !== GL.VERTEX_SHADER) continue;
    for (const [, at, type, name] of source.matchAll(INPUTS)) inputs.push({ name, type, location: at === undefined ? inputs.length : Number(at) });
  }
  return (program.declared_ = { uniforms, blocks: [...blocks], inputs, facts });
}
/**
 * With `holdsFacts` (openOnCard's `facts`) the card lists a uniform that is written into a program's text among the others, as no card does. So the page tells the program of it, and a draw that was told another value than the text has is refused: a picture is drawn by a text that does not hold there.
 */
function refuseUntrue(program) {
  for (const [name, value] of program?.told_ ?? []) {
    const fact = declaredBy(program).facts.get(name);
    if (fact && value.some((x, i) => Number(x) !== fact[i])) refuse(`a program is told ${name} = ${value.map(Number).join(', ')}, and its text has ${fact.join(', ')}`);
  }
}

/** The limits of the card, by the constant that asks for them. An Apple chip's; the phones' are as large where the page looks. */
const LIMITS = {
  MAX_TEXTURE_SIZE: 8192, MAX_CUBE_MAP_TEXTURE_SIZE: 8192, MAX_RENDERBUFFER_SIZE: 8192, MAX_3D_TEXTURE_SIZE: 2048,
  MAX_ARRAY_TEXTURE_LAYERS: 256,
  MAX_TEXTURE_IMAGE_UNITS: 16, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_DRAW_BUFFERS: 8,
  MAX_COLOR_ATTACHMENTS: 8, MAX_SAMPLES: 4, MAX_UNIFORM_BLOCK_SIZE: 65536, MAX_UNIFORM_BUFFER_BINDINGS: 24, MAX_VERTEX_ATTRIBS: 16,
  MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_VERTEX_UNIFORM_VECTORS: 1024, MAX_VARYING_VECTORS: 30,
  RENDERER: 'WebKit WebGL', VENDOR: 'WebKit', VERSION: 'WebGL 2.0 (OpenGL ES 3.0 Chromium)',
  SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00',
  UNPACK_ALIGNMENT: 4, PACK_ALIGNMENT: 4,
};
const LIMIT_OF = new Map(Object.entries(LIMITS).map(([name, value]) => [GL[name], value]));
const EXT = Object.assign({}, ...Object.values(EXTENSION_CONSTANTS));

/** Whether the card has an extension: those the page asks for, but two that a browser of his may lack. */
function has(name) {
  if (name === 'KHR_parallel_shader_compile') return world.card.compilesBeside;
  if (name === 'EXT_disjoint_timer_query_webgl2') return world.card.timesItself;
  return name in EXTENSION_CONSTANTS || name === 'WEBGL_lose_context';
}

/** By which a context is lost and had back (the object stays through a loss, unlike the other extensions'). */
function loserOf(context) {
  let mayCome = false;
  const hear = (type) => { const e = new Event(type, { cancelable: true }); tell(context.canvas, e); return e.defaultPrevented; };
  return {
    loseContext() {
      if (context.isLost_) return;
      say('a context is lost');
      context.isLost_ = true; mayCome = false;
      putTask(() => { mayCome = hear('webglcontextlost'); });
    },
    restoreContext() {
      if (!context.isLost_ || !mayCome) return;
      putTask(() => { if (!context.isLost_) return; say('a context is there again'); context.isLost_ = false; hear('webglcontextrestored'); });
    },
  };
}
/** What the card answers. A method that is not here answers nothing. The first list only asks: it is not in the tally. */
const QUESTIONS = {
  getError: () => GL.NO_ERROR,
  isContextLost() { return this.isLost_; },
  getContextAttributes() {
    return {
      alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false,
      powerPreference: 'default', desynchronized: false, failIfMajorPerformanceCaveat: false, ...this.options_,
    };
  },
  getSupportedExtensions: () => [...Object.keys(EXTENSION_CONSTANTS), 'WEBGL_lose_context'].filter(has),
  getExtension(name) {
    say(`extension ${name}`);
    if (!has(name)) return null;
    if (name === 'WEBGL_lose_context') return (this.loser_ ||= loserOf(this));
    return { ...EXTENSION_CONSTANTS[name] };
  },
  getParameter(name) {
    const { window, card } = world;
    if (name === EXT.UNMASKED_RENDERER_WEBGL) return card.renderer;
    if (name === EXT.UNMASKED_VENDOR_WEBGL) return card.vendor;
    if (name === EXT.MAX_TEXTURE_MAX_ANISOTROPY_EXT) return 16;
    if (name === EXT.GPU_DISJOINT_EXT) return false;
    if (name === GL.MAX_VIEWPORT_DIMS) return window.Int32Array.of(8192, 8192);
    if (name === GL.ALIASED_POINT_SIZE_RANGE) return window.Float32Array.of(1, 511);
    if (name === GL.VIEWPORT) return window.Int32Array.from(this.viewport_);
    if (name === GL.FRAMEBUFFER_BINDING) return this.target_;
    if (name === GL.CURRENT_PROGRAM) return this.program_;
    return LIMIT_OF.get(name) ?? 0;
  },
  getShaderParameter: () => true,
  getShaderInfoLog: () => '',
  getProgramInfoLog: () => '',
  getProgramParameter(program, name) {
    if (name === EXT.COMPLETION_STATUS_KHR) return world.now >= program.linkedAt_ + (program.shaders_.reduce((n, shader) => n + shader.source_.length, 0) < SHORT ? SHORT_MS : COMPILE_MS);
    const { uniforms, blocks, inputs } = declaredBy(program);
    if (name === GL.ACTIVE_UNIFORMS) return uniforms.size;
    if (name === GL.ACTIVE_ATTRIBUTES) return inputs.length;
    return name === GL.ACTIVE_UNIFORM_BLOCKS ? blocks.length : true;
  },
  getActiveUniform: (program, i) => [...declaredBy(program).uniforms.values()][i] ?? null,
  getActiveAttrib(program, i) {
    const input = declaredBy(program).inputs[i];
    return input ? { name: input.name, type: typeOf(input.type), size: 1 } : null;
  },
  getUniformLocation(program, name) {
    if (!program.locations_.has(name)) {
      const declared = declaredBy(program).uniforms.has(name.replace(/[[.].*$/, ''));
      program.locations_.set(name, declared ? new UniformLocation(program, name) : null);
    }
    return program.locations_.get(name);
  },
  getAttribLocation: (program, name) => declaredBy(program).inputs.find((x) => x.name === name)?.location ?? -1,
  getUniformBlockIndex: (program, name) => { const i = declaredBy(program).blocks.indexOf(name); return i < 0 ? GL.INVALID_INDEX : i; },
  getActiveUniformBlockParameter: () => 1024,
  getUniformIndices: (program, names) => names.map((_, i) => i),
  getActiveUniforms: (program, indices) => indices.map((i) => i * 16),
  getInternalformatParameter: () => world.window.Int32Array.of(4, 2),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
  getTexParameter: () => 0,
  checkFramebufferStatus: () => GL.FRAMEBUFFER_COMPLETE,
  getSyncParameter: () => GL.SIGNALED,
  getQueryParameter: (query, name) => (name === GL.QUERY_RESULT_AVAILABLE ? world.now >= query.endedAt_ + TIMED_MS : FRAME_NS),
  getBufferSubData() {},
};
const tells = (at, ...value) => { if (at && world.card.holdsFacts && declaredBy(at.program_).facts.has(at.uniform_)) (at.program_.told_ ??= new Map()).set(at.uniform_, value); };
const ANSWERS = {
  uniform1i: tells, uniform1f: tells, uniform2f: tells, uniform3f: tells, uniform4f: tells,
  drawArrays() { refuseUntrue(this.program_); },
  createShader(type) { return this.make_('shader', { type_: type, source_: '' }); },
  createProgram() { return this.make_('program', { shaders_: [], locations_: new Map(), linkedAt_: 0, declared_: null }); },
  shaderSource(shader, source) { shader.source_ = String(source); },
  attachShader(program, shader) { program.shaders_.push(shader); },
  linkProgram(program) { Object.assign(program, { linkedAt_: world.now, declared_: null, locations_: new Map() }); },
  useProgram(program) { this.program_ = program; },
  viewport(...box) { this.viewport_ = box; },
  bindFramebuffer(which, target) { if (which !== GL.READ_FRAMEBUFFER) this.target_ = target; },
  beginQuery(which, query) { this.query_ = query; },
  endQuery() { if (this.query_) this.query_.endedAt_ = world.now; },
  fenceSync() { return this.make_('sync'); },
  clientWaitSync: () => GL.ALREADY_SIGNALED,
  readPixels(x, y, w, h, format, type, into) {
    if (into?.length) fillPixels(into, /Float/.test(into[Symbol.toStringTag]) ? 1 / 255 : 1);
  },
};

export class WebGL2RenderingContext {
  constructor(canvas, options) {
    this.canvas = canvas;
    const inner = {
      options_: options, tally_: new Tally(canvas), made_: {}, viewport_: [0, 0, canvas.width, canvas.height], target_: null,
      program_: null, query_: null, spaces_: {}, isLost_: false, loser_: null,
    };
    for (const [name, value] of Object.entries(inner)) Object.defineProperty(this, name, { value, writable: true });
  }
  get drawingBufferWidth() { return this.canvas.width; }
  get drawingBufferHeight() { return this.canvas.height; }
  make_(kind, more) { return new Thing(kind, (this.made_[kind] = (this.made_[kind] || 0) + 1), more); }
  sized_() {}
}
for (const name of WEBGL2_METHODS) {
  const isQuestion = name in QUESTIONS || /^(get|is)[A-Z]/.test(name), made = /^create(\w+)$/.exec(name)?.[1].toLowerCase();
  const makes = made && function () { return this.make_(made); }, exists = /^is[A-Z]/.test(name) ? (x) => !!x : null;
  const answer = QUESTIONS[name] || ANSWERS[name] || makes || exists;
  WebGL2RenderingContext.prototype[name] = function (...args) {
    if (isQuestion) looked(`card ${name}`); else this.tally_.call(name, args);
    // (what the stand-in cannot do is a line of the log: the page may catch the error, and go on without what it was making)
    try { return answer?.apply(this, args); } catch (e) { say(`ERROR (the card's ${name}) ${e.message}`); throw e; }
  };
}
for (const name of ['drawingBufferColorSpace', 'unpackColorSpace']) {
  Object.defineProperty(WebGL2RenderingContext.prototype, name, {
    get() { return this.spaces_[name] ?? 'srgb'; },
    set(v) { this.tally_.call(name, [v]); this.spaces_[name] = v; },
  });
}
for (const [name, value] of Object.entries(GL)) {
  Object.defineProperty(WebGL2RenderingContext, name, { value, enumerable: true });
  Object.defineProperty(WebGL2RenderingContext.prototype, name, { value, enumerable: true });
}
