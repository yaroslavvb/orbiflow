// _glsl.js — a shader's own text, run in Node. A test asks it what a fragment shader writes at one texel, with pictures that are functions
// of a place: what a wrong sign, a matrix the wrong way round or a missing factor does to the picture is seen without a card.
//
//   const run = glsl(source);                       // the text of a fragment shader (#version 300 es)
//   run({ uGain: 1, uMask: picture, … }, [x, y])    // the uniforms by name, gl_FragCoord.xy; gives { o: [r, g, b, a] }, each output by its name (and gl_FragDepth, where the text tells it), or {}: it lays nothing there
//   run.uniforms                                   // what it declares: [{ type, name, many }]
//
// A number is a number, a vector an array, a matrix { m } with its nine numbers by columns, as a uniform is given. A sampler is an object
// with at(place) for texture and textureLod (at(place, n) for the n-th of its smaller copies), fetch(cell) for texelFetch, and `size` for textureSize. The
// numbers of a uniform block are given by their own names, like the others. A shader that asks how much a number changes to the next texel (dFdx, dFdy) is
// run for that one too, as a card works out four at a time. It is as much of the language as the passes of time that runs backwards use (src/fluid-turn-shaders.js, src/fluid-far-shaders.js): no
// structs, no overloaded functions, no division of whole numbers (but beside a ^, which cuts what is no whole number); and it counts in doubles, where a card has 32 bits.

import { saidOnce } from './_glsl-card.js';

const TOKEN = /\s+|(\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\d+(?:[eE][-+]?\d+)?)|([A-Za-z_]\w*)|(\+\+|--|[-+*/]=|[=!<>]=|&&|\|\||[-+*/%^<>=!?:;,.(){}[\]])/gy;
const TYPES = new Set(['void', 'float', 'int', 'bool', 'vec2', 'vec3', 'vec4', 'ivec2', 'ivec3', 'mat2', 'mat3', 'mat4', 'sampler2D', 'samplerCube', 'sampler2DArray']);
const PRECEDENCE = { '||': 1, '&&': 2, '^': 3, '==': 4, '!=': 4, '<': 5, '>': 5, '<=': 5, '>=': 5, '+': 6, '-': 6, '*': 7, '/': 7, '%': 7 };
const PLACES = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };

/** f, a function of numbers, for vectors too: place by place, a number standing for a vector of itself. */
const each = (f) => (...v) => {
  const wide = v.find(Array.isArray);
  return wide ? wide.map((_, i) => f(...v.map((x) => (Array.isArray(x) ? x[i] : x)))) : f(...v);
};
const dot = (a, b) => (Array.isArray(a) ? a.reduce((s, x, i) => s + x * b[i], 0) : a * b), length = (a) => Math.sqrt(dot(a, a));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x)), fract = (x) => x - Math.floor(x);
const made = (n, whole) => (...v) => {
  const flat = v.flat(), out = flat.length === 1 ? Array(n).fill(flat[0]) : flat.slice(0, n);
  return whole ? out.map(Math.trunc) : out;
};
const placeByPlace = each((a, b) => a * b);
/** a * b, also with a matrix on either side. */
function times(a, b) {
  if (a.m && b.m) return { m: [0, 1, 2].flatMap((c) => times(a, b.m.slice(3 * c, 3 * c + 3))) };
  if (a.m) return [0, 1, 2].map((r) => a.m[r] * b[0] + a.m[3 + r] * b[1] + a.m[6 + r] * b[2]);
  if (b.m) return [0, 1, 2].map((c) => a[0] * b.m[3 * c] + a[1] * b.m[3 * c + 1] + a[2] * b.m[3 * c + 2]);
  return placeByPlace(a, b);
}

/** What the made functions call by $: the arithmetic, and the language's own functions. */
const LIB = {
  GONE: Symbol('discard'),
  add: each((a, b) => a + b), sub: each((a, b) => a - b), mul: times, div: each((a, b) => a / b), rest: each((a, b) => a % b), neg: each((a) => -a),
  get: (v, names) => (names.length === 1 ? v[PLACES[names]] : [...names].map((n) => v[PLACES[n]])),
  put(v, names, x) { const out = v.slice(); [...names].forEach((n, i) => { out[PLACES[n]] = names.length === 1 ? x : x[i]; }); return out; },
  float: (x) => +x, int: (x) => Math.trunc(x), dFdx: null, dFdy: null, mat2: (a, b, c, d) => [[a, b], [c, d]], mat3: (...v) => ({ m: v.length === 1 ? [v[0], 0, 0, 0, v[0], 0, 0, 0, v[0]] : v.flat() }), mat4: (x) => [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((r) => (r === c ? x : 0))), greaterThan: each((a, b) => a > b), any: (v) => v.some(Boolean), vec2: made(2), vec3: made(3), vec4: made(4), ivec2: made(2, true), ivec3: made(3, true),
  dot, length, normalize: (a) => { const l = length(a); return a.map((x) => x / l); },
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  inversesqrt: each((x) => 1 / Math.sqrt(x)), fract: each(fract), mod: each((x, y) => x - y * Math.floor(x / y)), clamp: each(clamp),
  mix: each((a, b, t) => a + (b - a) * t), step: each((e, x) => (x < e ? 0 : 1)),
  smoothstep: each((a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }),
  atan: each((y, x = 1) => Math.atan2(y, x)),
  fwidth: each(() => 0),                                   // (a cell alone does not know how much a number changes to the next)
  ...Object.fromEntries(['abs', 'floor', 'ceil', 'sqrt', 'sin', 'cos', 'sinh', 'cosh', 'asin', 'asinh', 'atanh', 'min', 'max', 'pow', 'exp', 'log', 'sign'].map((name) => [name, each(Math[name])])),
  texture: (s, at) => s.at(at), textureLod: (s, at, n) => s.at(at, n), texelFetch: (s, cell) => s.fetch(cell), textureSize: (s) => s.size,
};

/** The text without its comments and its lines for the preprocessor; a #define with arguments is put in where it is called. */
function plain(source) {
  let text = saidOnce(source).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');
  for (const [, name, args, body] of text.matchAll(/^\s*#define\s+(\w+)\(([^)]*)\)\s+(.*)$/gm)) {
    const names = args.split(',').map((a) => a.trim());
    text = text.replace(new RegExp(`(?<!#define\\s+)\\b${name}\\(([^()]*)\\)`, 'g'), (_, given) => names.reduce((s, a, i) => s.replace(new RegExp(`\\b${a}\\b`, 'g'), given.split(',')[i].trim()), body));
  }
  return text.replace(/^\s*#.*$/gm, '');
}
function tokensOf(text) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex, m = TOKEN.exec(text);
    if (!m) throw new Error(`a letter that is not known: ${text.slice(at, at + 40)}`);
    if (m[1] || m[2] || m[3]) out.push(m[0]);
  }
  return out;
}

/** The JavaScript of a shader: its functions, and what it declares. */
function translate(source) {
  const tokens = tokensOf(plain(source)), uniforms = [], outs = [], code = [], functions = new Map();
  let at = 0;
  const peek = (k = 0) => tokens[at + k], next = () => tokens[at++], isName = (t) => /^[A-Za-z_]/.test(t || '');
  const eat = (t) => { if (next() !== t) throw new Error(`${t} is awaited at: ${tokens.slice(Math.max(0, at - 12), at + 6).join(' ')}`); };
  const has = (t) => (peek() === t ? (at++, true) : false);
  const until = (t) => { while (next() !== t); };

  function list(end) { const out = []; while (!has(end)) { out.push(expression()); has(','); } return out; }
  /** A call: of the shader's own function, whose `out` arguments are given back beside its value, or of the language's. */
  function call(name, args) {
    const own = functions.get(name);
    if (!own) { if (!(name in LIB)) throw new Error(`no function ${name}`); return `$.${name}(${args.join(', ')})`; }
    const outer = own.map((isOut, i) => (isOut ? args[i] : null)).filter(Boolean);
    return outer.length ? `($r = ${name}(${args.join(', ')}), ${outer.map((a, i) => `${a} = $r[${i + 1}]`).join(', ')}, $r[0])` : `${name}(${args.join(', ')})`;
  }
  function primary() {
    const t = next();
    let code = t;
    if (t === '(') { code = `(${expression()})`; eat(')'); } else if (t === '-') return `$.neg(${primary()})`; else if (t === '!') return `!${primary()}`;
    else if (isName(t) && has('(')) code = call(t, list(')'));
    for (;;) {
      if (has('.')) code = `$.get(${code}, '${next()}')`; else if (has('[')) { code = `${code}[${expression()}]`; eat(']'); } else return code;
    }
  }
  const NAMES = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '%': 'rest' };
  function binary(least) {
    let left = primary();
    while (PRECEDENCE[peek()] >= least) {
      const op = next(), right = binary(PRECEDENCE[op] + 1);
      left = NAMES[op] ? `$.${NAMES[op]}(${left}, ${right})` : `(${left} ${op} ${right})`;
    }
    return left;
  }
  function expression() {
    const c = binary(1);
    if (!has('?')) return c;
    const yes = expression(); eat(':');
    return `(${c} ? ${yes} : ${expression()})`;
  }
  /** `x = …`, `x.yz += …`, `k++`, `k--`, or a call by itself. */
  function assignment() {
    if (isName(peek()) && /^(\+\+|--)$/.test(peek(1))) return next() + next();
    const start = at, whole = next(), cell = has('[') ? `[${expression()}]` : '', name = whole + cell;
    if (cell) eat(']');
    const part = has('.') ? next() : '';
    if (!/^([-+*/]?=)$/.test(peek() || '')) { at = start; return expression(); }
    const op = next(), value = expression(), old = part ? `$.get(${name}, '${part}')` : name, now = op === '=' ? value : `$.${NAMES[op[0]]}(${old}, ${value})`;
    return part ? `${name} = $.put(${name}, '${part}', ${now})` : `${name} = ${now}`;
  }
  function declaration() {
    next();
    const parts = [];
    do {
      const name = next();
      if (has('[')) { parts.push(`${name} = Array(${expression()}).fill(0)`); eat(']'); } else parts.push(has('=') ? `${name} = ${expression()}` : name);
    } while (has(','));
    return `let ${parts.join(', ')}`;
  }
  const isType = () => TYPES.has(peek()) && isName(peek(1));
  function statement(given) {
    if (has('{')) { let out = '{'; while (!has('}')) out += statement(given); return out + '}'; }
    if (has('if')) { eat('('); const c = expression(); eat(')'); const yes = statement(given); return `if (${c}) ${yes}${has('else') ? ` else ${statement(given)}` : ''}`; }
    if (has('for')) {
      eat('('); const from = isType() ? declaration() : assignment(); eat(';'); const c = expression(); eat(';'); const step = assignment(); eat(')');
      return `for (${from}; ${c}; ${step}) ${statement(given)}`;
    }
    if (has('return')) { const value = has(';') ? '' : (() => { const e = expression(); eat(';'); return e; })(); return `return ${given(value)};`; }
    if (has('break')) { eat(';'); return 'break;'; }
    if (has('continue')) { eat(';'); return 'continue;'; }
    if (has('discard')) { eat(';'); return 'throw $.GONE;'; }
    has('const');
    const out = isType() ? declaration() : assignment();
    eat(';');
    return out + ';';
  }
  function aFunction(name) {
    const params = [];
    while (!has(')')) { const isOut = has('out') || has('inout'); has('in'); next(); params.push({ isOut, name: next() }); has(','); }
    functions.set(name, params.map((p) => p.isOut));
    const outer = params.filter((p) => p.isOut).map((p) => p.name), given = (value) => (outer.length ? `[${value || 'undefined'}, ${outer.join(', ')}]` : value);
    let body = statement(given);
    if (outer.length) body = `${body.slice(0, -1)}return ${given('')};}`;
    code.push(`function ${name}(${params.map((p) => p.name).join(', ')}) ${body}`);
  }
  while (at < tokens.length) {
    if (has('precision')) { until(';'); continue; }
    if (has('layout')) until(')');
    if (has('uniform')) {
      const declared = () => {
        if (/^(highp|mediump|lowp)$/.test(peek())) next();
        const type = next();
        do { const name = next(), many = has('['); if (many) until(']'); uniforms.push({ type, name, many }); } while (has(','));
        eat(';');
      };
      if (peek(1) !== '{') { declared(); continue; }
      next(); eat('{');
      while (!has('}')) declared();
      eat(';');
      continue;
    }
    if (has('out')) { next(); outs.push(next()); eat(';'); continue; }
    if (has('const')) { code.push(`${declaration()};`); eat(';'); continue; }
    next();
    const name = next();
    eat('(');
    aFunction(name);
  }
  return { uniforms, outs, code };
}

/** What a uniform is, of the numbers a card is given for it: an array of vectors by their size, a matrix by its columns. */
function given({ type, many }, value) {
  if (type === 'mat3') return many ? Array.from({ length: value.length / 9 }, (_, i) => ({ m: Array.from(value.slice(9 * i, 9 * i + 9)) })) : { m: Array.from(value.m || value) };
  const size = { vec2: 2, vec3: 3, vec4: 4 }[type];
  if (!many || !size) return value;
  return Array.from({ length: value.length / size }, (_, i) => Array.from(value.slice(size * i, size * i + size)));
}

export function glsl(source) {
  const { uniforms, outs, code } = translate(source);
  const names = uniforms.map((u) => u.name), deep = /\bgl_FragDepth\b/.test(plain(source)) ? ['gl_FragDepth'] : [], body = `let $r, gl_FragCoord, gl_FragDepth${outs.map((o) => `, ${o} = [0, 0, 0, 0]`).join('')};\nlet ${names.join(', ')};\n${code.join('\n')}
return ($u, $at) => { ({ ${names.join(', ')} } = $u); gl_FragCoord = [$at[0], $at[1], 0, 1]; try { main(); } catch (e) { if (e !== $.GONE) throw e; return {}; } return { ${[...outs, ...deep].join(', ')} }; };`;
  // (a picture may be drawn by the same program as the one it is read for: each call that comes within another has a copy of its own)
  const make = new Function('$', body), copies = [], sloped = /\bdFd[xy]\b/.test(plain(source));
  let within = 0;
  /**
   * One that asks for slopes, run for the texel beside it and for the one above it in its four first: each says what it had where it asked, one after
   * another, and what it had there less what this one has is the slope.
   */
  function runSloped() {
    const lib = Object.create(LIB), run = make(lib), none = each(() => 0);
    return (values, at) => {
      const told = [[1, 0], [0, 1]].map((step) => {
        const seen = [], k = step.indexOf(1), by = Math.floor(at[k]) % 2 ? -1 : 1, note = (axis) => (v) => { if (axis === k) seen.push(v); return none(v); };
        lib.dFdx = note(0); lib.dFdy = note(1);
        run(values, [at[0] + by * step[0], at[1] + by * step[1]]);
        return { seen, by, n: 0 };
      });
      [lib.dFdx, lib.dFdy] = told.map((t) => (v) => each((next, here) => t.by * (next - here))(t.seen[t.n++], v));
      return run(values, at);
    };
  }
  function ask(values, at) {
    const run = copies[within] ||= sloped ? runSloped() : make(LIB);
    within++;
    try { return run(Object.fromEntries(uniforms.map((u) => [u.name, values[u.name] === undefined ? 0 : given(u, values[u.name])])), at); } finally { within--; }
  }
  return Object.assign(ask, { uniforms });
}
