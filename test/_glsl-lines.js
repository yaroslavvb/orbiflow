// _glsl-lines.js — a function of one of the page's shaders, run in Node: for a test that asks what a pixel shows by the very lines that the card runs and the numbers that it was told, and not by a copy of them that the test has.
//
// (_glsl.js runs a whole fragment shader at one texel. This one runs a single function of a program, with the uniforms as a pass has told them to a card, and says how a value changes from pixel to pixel)
//
// (The finer parts of what lies open were read otherwise by the card than the page and its tests took it: on the plane they were not read at all once a hand had slid that by nine repeats, and where two of them lie over one another
// the coarser was seen. Every test passed. Found Fri 25 Dec 2026)
//
//   listener(source)           -> { gl, told }: a card that does nothing but keep the uniforms that it is told, by name, as they stand (every one that the source declares is there, 0 at first)
//   glsl(source, uniforms)     -> (name, ...values) -> what that function returns, of a void one what it hands out, by name, and of main() all that it has by then, what it writes among it; null where the pixel is discarded.  uniforms: those, and what else the functions read by name. A sampler is a function (at, dx, dy) -> [r, g, b, a]
//   square(values)             -> a matrix to hand to such a function, of the numbers that uniformMatrix3fv is given
//   beside(move, f)            -> what f() returns at a pixel, with how each value changes from that to the next one across and up (dFdx, dFdy): move(0) puts what is told there, move(1) and move(2) at those two, and f is run there first
//
// Numbers are numbers, vectors arrays, and a matrix is its columns one after the other, as uniformMatrix3fv has it. It knows what those functions need: loops and branches, swizzles, products of vectors and matrices, and the
// built-in functions below. How a value changes from pixel to pixel (dFdx) is nothing here, but in `beside`. A sampler says how large its picture is by its `size`.

const MAT = Symbol('columns'), mat = (n, v) => Object.assign([...v], { [MAT]: n }), isVec = Array.isArray;
const each = (f) => (...v) => { const n = Math.max(...v.map((x) => (isVec(x) ? x.length : 0))); return n ? Array.from({ length: n }, (_, i) => f(...v.map((x) => (isVec(x) ? x[i] : x)))) : f(...v); };
const dot = (a, b) => (isVec(a) ? a.reduce((s, v, i) => s + v * b[i], 0) : a * b), length = (a) => Math.sqrt(dot(a, a)), smooth = (a, b, x) => { const s = Math.max(0, Math.min(1, (x - a) / (b - a))); return s * s * (3 - 2 * s); };
const column = (m, j) => m.slice(j * m[MAT], (j + 1) * m[MAT]);
function times(a, b) {
  const m = a?.[MAT], n = b?.[MAT];
  if (m && n) return mat(n, Array.from({ length: n }, (_, j) => times(a, column(b, j))).flat());
  if (m && isVec(b)) return Array.from({ length: m }, (_, i) => b.reduce((s, v, j) => s + a[j * m + i] * v, 0));
  if (n && isVec(a)) return Array.from({ length: n }, (_, j) => dot(a, column(b, j)));
  return each((x, y) => x * y)(a, b);
}
const vec = (n) => (...v) => { const l = v.flat(); return l.length === 1 ? Array(n).fill(l[0]) : l.slice(0, n); };
const madeOf = (n) => (...v) => { const l = v.flat(); return mat(n, l.length === 1 ? Array.from({ length: n * n }, (_, i) => (i % (n + 1) ? 0 : l[0])) : l); };
const level = each(() => 0); let slope = level;
export function beside(move, f) {
  try {
    const heard = [0, 1, 2].map((n) => { const l = []; move(n); slope = (x) => { l.push(x); return level(x); }; f(); return l; }); let i = 0;
    move(0); slope = (x, way) => { const k = i++, a = heard[0][k], b = heard[way][k]; return b === undefined ? level(x) : each((p, q) => q - p)(a, b); };
    return f();
  } finally { slope = level; }
}
const OWN = {
  float: (x) => +(isVec(x) ? x[0] : x), int: (x) => Math.trunc(+x), vec2: vec(2), vec3: vec(3), vec4: vec(4), ivec2: (...v) => vec(2)(...v).map(Math.trunc), ivec3: (...v) => vec(3)(...v).map(Math.trunc), mat2: madeOf(2), mat3: madeOf(3), dot, length, distance: (a, b) => length(each((x, y) => x - y)(a, b)),
  abs: each(Math.abs), min: each(Math.min), max: each(Math.max), floor: each(Math.floor), sqrt: each(Math.sqrt), log: each(Math.log), exp: each(Math.exp), pow: each(Math.pow), sin: each(Math.sin), cos: each(Math.cos), asin: each(Math.asin), acos: each(Math.acos), sinh: each(Math.sinh), cosh: each(Math.cosh), asinh: each(Math.asinh), atanh: each(Math.atanh), sign: each(Math.sign), inversesqrt: each((x) => 1 / Math.sqrt(x)), mod: each((x, y) => x - y * Math.floor(x / y)), atan: each((y, x = 1) => Math.atan2(y, x)),
  fract: each((x) => x - Math.floor(x)), clamp: each((x, a, b) => Math.min(b, Math.max(a, x))), mix: each((a, b, t) => a + (b - a) * t), step: each((a, x) => +(x >= a)), smoothstep: each(smooth), normalize: (a) => { const l = length(a); return a.map((v) => v / l); },
  dFdx: (x) => slope(x, 1), dFdy: (x) => slope(x, 2), textureSize: (s) => s.size, texture: (s, at) => s(at), texelFetch: (s, at) => s(at.map((v, i) => (v + 0.5) / s.size[i])), textureLod: (s, at) => s(at), textureGrad: (s, at, dx, dy) => s(at, dx, dy), transpose: (m) => mat(m[MAT], m.map((_, i) => m[(i % m[MAT]) * m[MAT] + Math.floor(i / m[MAT])])),
};
const DISCARD = Symbol('discard'), RETURN = Symbol('return'), BREAK = Symbol('break'), CONTINUE = Symbol('continue');
const TYPE = /^(?:void|bool|int|float|i?vec[234]|mat[23])$/, ORDER = [['||'], ['&&'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/']], PLACE = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3 };
const DOES = { '||': (a, b) => a || b, '&&': (a, b) => a && b, '&': (a, b) => a & b, '==': (a, b) => String(a) === String(b), '!=': (a, b) => String(a) !== String(b), '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '+': each((a, b) => a + b), '-': each((a, b) => a - b), '*': times, '/': each((a, b) => a / b) };

/** One function's text as steps: each takes the values by name and does one thing. */
function made(text) {
  const words = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ' ').match(/\d*\.\d+(?:e[-+]?\d+)?|\d+\.?(?:e[-+]?\d+)?|[A-Za-z_]\w*|\+\+|--|\|\||&&|[-+*/=!<>]=|[^\s\w]/g);
  let i = 0;
  const next = () => words[i++], see = (w) => words[i] === w && !!++i, want = (w) => { if (words[i++] !== w) throw new Error(`${w} is wanted before ${words.slice(i - 1, i + 8).join(' ')}`); };
  /** A place that a value may go to: { get(v), set(v, x) }. */
  function atom() {
    const w = next();
    let it;
    if (w === '(') { const e = value(); want(')'); it = { get: e }; } else if (w === '-') { const e = atom().get; return { get: (v) => times(-1, e(v)) }; } else if (w === '!') { const e = atom().get; return { get: (v) => !e(v) }; } else if (/^[\d.]/.test(w)) { const n = +w; it = { get: () => n }; } else if (see('(')) {
      // (what a function hands out by an `out` goes to the name that stands there)
      const list = [], names = []; while (!see(')')) { names.push(words[i]); list.push(value()); see(','); }
      it = { get: (v) => { const f = OWN[w] ?? v[w]; if (typeof f !== 'function') throw new Error(`${w}() is not known here`); const x = f(...list.map((e) => e(v))); for (const [k, name] of f.hands ?? []) v[names[k]] = f.had[name]; return x; } };
    } else it = { get: w === 'true' ? () => true : w === 'false' ? () => false : (v) => { if (!(w in v)) throw new Error(`nobody has said what ${w} is`); return v[w]; }, set: (v, x) => { v[w] = x; } };
    for (;;) {
      const of = it;
      if (see('.')) { const at = [...next()].map((c) => PLACE[c]); it = { get: (v) => { const l = of.get(v); return at.length > 1 ? at.map((k) => l[k]) : l[at[0]]; }, set: (v, x) => { const l = [...of.get(v)]; at.forEach((k, n) => { l[k] = at.length > 1 ? x[n] : x; }); of.set(v, l); } }; } else if (see('[')) { const e = value(); want(']'); it = { get: (v) => { const l = of.get(v), k = e(v); return l[MAT] ? column(l, k) : l[k]; } }; } else if (see('++')) return { get: (v) => { const x = of.get(v); of.set(v, x + 1); return x; } }; else return it;
    }
  }
  function joined(level) {
    if (level === ORDER.length) return atom();
    let a = joined(level + 1);
    while (ORDER[level].includes(words[i])) { const does = DOES[next()], l = a.get, r = joined(level + 1).get, lazy = does === DOES['&&'] || does === DOES['||']; a = { get: lazy ? (v) => does(l(v), true) !== does(l(v), false) ? r(v) : l(v) : (v) => does(l(v), r(v)) }; }
    return a;
  }
  function value() {
    const a = joined(0);
    if (see('?')) { const yes = value(); want(':'); const no = value(); return (v) => (a.get(v) ? yes(v) : no(v)); }
    if (/^[-+*/]?=$/.test(words[i] ?? '')) { const w = next(), e = value(), does = DOES[w[0]]; return (v) => { const x = w === '=' ? e(v) : does(a.get(v), e(v)); a.set(v, x); return x; }; }
    return a.get;
  }
  function named() {
    if (!TYPE.test(words[i])) return value();
    next();
    const list = []; do { const name = next(), e = see('=') ? value() : () => 0; list.push((v) => { v[name] = e(v); }); } while (see(','));
    return (v) => list.forEach((f) => f(v));
  }
  function step() {
    if (see('{')) { const all = []; while (!see('}')) all.push(step()); return (v) => { for (const f of all) { const end = f(v); if (end) return end; } return null; }; }
    if (see('if')) { want('('); const e = value(); want(')'); const yes = step(), no = see('else') ? step() : () => null; return (v) => (e(v) ? yes(v) : no(v)); }
    if (see('for')) {
      want('('); const first = named(); want(';'); const on = value(); want(';'); const then = value(); want(')'); const body = step();
      return (v) => { for (first(v); on(v); then(v)) { const end = body(v); if (end === BREAK) break; if (end && end !== CONTINUE) return end; } return null; };
    }
    if (see('return')) { const e = see(';') ? () => 0 : value(); if (words[i - 1] !== ';') want(';'); return (v) => { v[RETURN] = e(v); return RETURN; }; }
    for (const [w, end] of [['discard', DISCARD], ['break', BREAK], ['continue', CONTINUE]]) if (see(w)) { want(';'); return () => end; }
    const e = named(); want(';'); return (v) => { e(v); return null; };
  }
  return step();
}

export const square = (values) => mat(Math.sqrt(values.length), values);

const WIDE = { vec2: 2, vec3: 3, vec4: 4, ivec2: 2, mat2: 4, mat3: 9, mat4: 16 };
/** The uniforms that a source declares: { name, type, wide: how many numbers one has, many: how many of them a list has, 0 where it is none }. */
const declared = (source) => [...source.matchAll(/uniform\s+(?:highp\s+|mediump\s+)?(\w+)\s+([^;]+);/g)].flatMap(([, type, names]) => names.split(',').map((w) => w.trim().match(/^(\w+)(?:\s*\[(\d+)\])?/)).filter(Boolean).map(([, name, many]) => ({ name, type, wide: WIDE[type] ?? 1, many: +(many ?? 0) })));

export function listener(source) {
  const all = new Map(declared(source).map((u) => [u.name, u])), one = ({ wide }) => (wide > 1 ? Array(wide).fill(0) : 0), told = Object.fromEntries([...all.values()].map((u) => [u.name, u.many ? Array.from({ length: u.many }, () => one(u)) : one(u)]));
  const keep = (name, list) => { const u = all.get(name); if (!u) return; const l = [...list]; told[name] = u.many ? Array.from({ length: u.many }, (_, i) => (i * u.wide < l.length ? (u.wide > 1 ? l.slice(i * u.wide, (i + 1) * u.wide) : l[i]) : one(u))) : u.wide > 1 ? l : +l[0]; };
  // (the places of the uniforms are their names, and whatever else is asked of it is a number or nothing)
  const own = { createBuffer: () => ({}), createVertexArray: () => ({}), isContextLost: () => false }, tells = (k) => (/v$/.test(k) ? (/^uniformMatrix/.test(k) ? (name, _, l) => keep(name, l) : keep) : (name, ...l) => keep(name, l));
  return { told, gl: new Proxy(own, { get: (o, k) => (k in o ? o[k] : /^uniform\w/.test(String(k)) ? tells(k) : /^[A-Z0-9_]+$/.test(String(k)) ? String(k) : () => null) }) };
}

export function glsl(source, uniforms) {
  const known = new Map(), matrices = new Map(declared(source).filter(({ type }) => type.startsWith('mat')).map(({ name, wide }) => [name, Math.sqrt(wide)]));
  // (they may be other ones from call to call, as from pixel to pixel; and a matrix is told as the card is told it, a row of numbers)
  const told = (k) => { const x = uniforms[k]; return matrices.has(k) && !x[MAT] ? mat(matrices.get(k), x) : x; };
  /** The function of that name in the source: its text is read as it is first called. */
  function find(name) {
    if (known.has(name)) return known.get(name);
    const m = new RegExp(`^\\s*(?:void|bool|int|float|i?vec[234]|mat[23])\\s+${name}\\s*\\(([^)]*)\\)\\s*\\{`, 'm').exec(source);
    if (!m) { known.set(name, null); return null; }
    let end = m.index + m[0].length, deep = 1; while (deep) { const c = source[end++]; if (c === '{') deep++; else if (c === '}') deep--; }
    const names = m[1].split(',').map((p) => p.trim().split(/\s+/).at(-1)).filter(Boolean), outs = /^\s*void/.test(m[0]) ? names.filter((n) => new RegExp(`\\bout\\s+\\w+\\s+${n}\\b`).test(m[1])) : null, body = made(`{${source.slice(m.index + m[0].length, end)}`);
    const run = (...values) => {
      // (what it does not declare itself it reads of what was told, or finds as another function)
      const own = Object.fromEntries(names.map((n, k) => [n, values[k]])), v = new Proxy(own, { has: (o, k) => k in o || k in uniforms || (typeof k === 'string' && !!find(k)), get: (o, k) => (k in o ? o[k] : k in uniforms ? told(k) : typeof k === 'string' ? find(k) ?? undefined : undefined) });
      if (body(v) === DISCARD) throw DISCARD;
      run.had = own;
      return name === 'main' ? own : outs ? Object.fromEntries(outs.map((n) => [n, own[n]])) : own[RETURN];
    };
    run.hands = names.flatMap((n, k) => (new RegExp(`\\bout\\s+\\w+\\s+${n}\\b`).test(m[1]) ? [[k, n]] : []));
    known.set(name, run); return run;
  }
  return (name, ...values) => { try { return find(name)(...values); } catch (e) { if (e === DISCARD) return null; throw e; } };
}
