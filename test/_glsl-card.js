// _glsl-card.js — a program of the card run in plain Node: the shader's own text, read as it is handed to the card and worked out
// with the seven digits that the card has. So a test holds the words that are drawn with, and no second copy of them.
//
//   const sh = shader(WEAVE_VS);                       the text of a vertex or a fragment shader (the part of the language that src/ uses)
//   sh.set({ uChart: 0, uSize: [900, 700], ... });     uniforms and inputs, by their names: vectors as arrays, a matrix by its columns, a sampler
//                                                      as a function (uv) -> [r, g, b, a]. What was never told is nought. They stay until they are told anew
//   sh.run({ aStrip: [-1, 1] })                        a corner, or a pixel (gl_FragCoord): { gl_Position, every `out` by its name, the depth where the text tells it }, or null where it is thrown away
//   sh.call('proj', [x, y, z], 0)                      a function of it alone, with the uniforms as they stand: what it returns; where it has `out` places, [that, ...those]
//   beside(move, () => sh.call(...))                   the same with a pixel's neighbors: how each value changes to the next one across and up (dFdx, dFdy), which are nought else. move(0) puts what is told at the pixel, move(1) and move(2) at those two,
//                                                      and the function is run there first (as in _glsl-lines.js)
//
// (What a card may do otherwise: its sine and its logarithm are off by a few of the last digits, and these are not. Its asinh is the logarithm of x + sqrt(x x + 1), which has no digit left where x is a large number below nothing, and so is this one:
// two readers of a number on the band had noise there, Tue 29 Dec 2026.)

const f = Math.fround, DISCARD = { discard: true };
const SIZE = { float: 1, int: 1, uint: 1, bool: 1, vec2: 2, vec3: 3, vec4: 4, ivec2: 2, ivec3: 3, ivec4: 4, bvec2: 2, bvec3: 3, bvec4: 4, mat2: 2, mat3: 3, mat4: 4 };
const isType = (s) => s in SIZE || s === 'void' || /^sampler/.test(s);
const elemOf = (t) => (t.endsWith('[]') ? t.slice(0, -2) : /^vec|^float/.test(t) ? 'float' : /^ivec|^int/.test(t) ? 'int' : /^bvec|^bool/.test(t) ? 'bool' : /^mat/.test(t) ? `vec${t[3]}` : t);
const vecOf = (elem, n) => (n === 1 ? elem : `${{ float: 'vec', int: 'ivec', bool: 'bvec' }[elem]}${n}`);
const isScalar = (t) => t === 'float' || t === 'int' || t === 'uint' || t === 'bool';
const nought = (t, n = 0) => (t.endsWith('[]') ? Array.from({ length: n }, () => nought(t.slice(0, -2))) : t === 'bool' ? false : isScalar(t) ? 0 : /^mat/.test(t) ? Array.from({ length: SIZE[t] }, () => new Array(SIZE[t]).fill(0)) : /^sampler/.test(t) ? null : new Array(SIZE[t]).fill(0));
const copy = (v) => (Array.isArray(v) ? v.map(copy) : v);
const rounded = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(v, rounded) : typeof v === 'number' ? f(v) : v);

/** One number at a time, for numbers and for vectors alike; a number beside a vector stands for each of its places. (`one`: for numbers alone, which is most of it.) */
const each = (one) => Object.assign((a, b, c) => {
  const v = Array.isArray(a) ? a : Array.isArray(b) ? b : Array.isArray(c) ? c : null;
  if (!v) return one(a, b, c);
  const r = new Array(v.length);
  for (let i = 0; i < r.length; i++) r[i] = one(a === v || Array.isArray(a) ? a[i] : a, b === v || Array.isArray(b) ? b[i] : b, c === v || Array.isArray(c) ? c[i] : c);
  return r;
}, { one });
const dot = (a, b) => { if (!Array.isArray(a)) return f(a * b); let s = f(a[0] * b[0]); for (let i = 1; i < a.length; i++) s = f(s + f(a[i] * b[i])); return s; };
const length = (a) => f(Math.sqrt(dot(a, a))), sub = each((a, b) => f(a - b));
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, f(f(x - a) / f(b - a)))); return f(f(t * t) * f(3 - f(2 * t))); };
const matVec = (M, v) => M[0].map((_, r) => { let s = f(M[0][r] * v[0]); for (let c = 1; c < M.length; c++) s = f(s + f(M[c][r] * v[c])); return s; });
const MATHS = Object.fromEntries(['abs', 'sign', 'floor', 'ceil', 'sqrt', 'exp', 'log', 'log2', 'sin', 'cos', 'tan', 'asin', 'acos', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh'].map((n) => { const by = Math[n]; return [n, each((x) => f(by(x)))]; }));
/** What the language has built in: how it is worked out. What it returns is the kind of its first vector, unless RETURNS says. */
const BUILT = {
  ...MATHS, asinh: each((x) => f(Math.log(f(x + f(Math.sqrt(f(f(x * x) + 1))))))), dot, length, pow: each((x, y) => f(x ** y)), exp2: each((x) => f(2 ** x)), round: each((x) => Math.floor(x + 0.5)),
  fract: each((x) => f(x - Math.floor(x))), inversesqrt: each((x) => f(1 / Math.sqrt(x))), atan: each((y, x) => f(x === undefined ? Math.atan(y) : Math.atan2(y, x))),
  mod: each((x, y) => f(x - f(y * Math.floor(f(x / y))))), min: each((a, b) => (b < a ? b : a)), max: each((a, b) => (a < b ? b : a)), clamp: each((x, a, b) => Math.min(Math.max(x, a), b)),
  mix: each((a, b, t) => (typeof t === 'boolean' ? (t ? b : a) : f(f(a * f(1 - t)) + f(b * t)))), step: each((e, x) => (x < e ? 0 : 1)), smoothstep: each(smooth),
  distance: (a, b) => length(sub(a, b)), normalize: (a) => { const l = length(a); return a.map((x) => f(x / l)); },
  cross: (a, b) => [f(f(a[1] * b[2]) - f(a[2] * b[1])), f(f(a[2] * b[0]) - f(a[0] * b[2])), f(f(a[0] * b[1]) - f(a[1] * b[0]))],
  determinant: (M) => (M.length === 2 ? f(f(M[0][0] * M[1][1]) - f(M[1][0] * M[0][1])) : dot(M[0], BUILT.cross(M[1], M[2]))), transpose: (M) => M[0].map((_, r) => M.map((c) => c[r])),
  lessThanEqual: (a, b) => a.map((x, i) => x <= b[i]), lessThan: (a, b) => a.map((x, i) => x < b[i]), greaterThan: (a, b) => a.map((x, i) => x > b[i]), greaterThanEqual: (a, b) => a.map((x, i) => x >= b[i]), textureSize: (s) => s?.size || [1, 1], any: (a) => a.some(Boolean), all: (a) => a.every(Boolean), not: (a) => a.map((x) => !x),
  // (a pixel stands alone here, with none beside it to differ from, but in `beside`)
  fwidth: (a) => OPS['+'](MATHS.abs(slope(a, 1)), MATHS.abs(slope(a, 2))), dFdx: (a) => slope(a, 1), dFdy: (a) => slope(a, 2),
  texture: (s, uv) => rounded(s(uv)), textureLod: (s, uv, lod) => rounded(s(uv, lod)), textureGrad: (s, uv, dx, dy) => rounded(s(uv, dx, dy)), texelFetch: (s, at, lod) => rounded(s(at, lod, true)),
};
/** How a value changes from a pixel to the next: of one that stands alone not at all. */
const level = (a) => nought(Array.isArray(a) ? `vec${a.length}` : 'float');
let slope = level;
export function beside(move, run) {
  try {
    const heard = [0, 1, 2].map((n) => { const all = []; move(n); slope = (a) => { all.push(a); return level(a); }; run(); return all; }); let i = 0;
    move(0); slope = (a, way) => { const k = i++, b = heard[way][k]; return b === undefined ? level(a) : sub(b, heard[0][k]); };
    return run();
  } finally { slope = level; }
}
const RETURNS = { lessThanEqual: 'bvec3', lessThan: 'bvec2', greaterThan: 'bvec2', greaterThanEqual: 'bvec2', textureSize: 'ivec2', dot: 'float', length: 'float', distance: 'float', determinant: 'float', any: 'bool', all: 'bool', texture: 'vec4', textureLod: 'vec4', textureGrad: 'vec4', texelFetch: 'vec4' };
const OPS = { '+': each((a, b) => f(a + b)), '-': sub, '*': each((a, b) => f(a * b)), '/': each((a, b) => f(a / b)) };
const INTS = { '+': each((a, b) => (a + b) | 0), '-': each((a, b) => (a - b) | 0), '*': each(Math.imul), '/': each((a, b) => (a / b) | 0), '%': each((a, b) => a % b), '&': each((a, b) => a & b), '|': each((a, b) => a | b), '^': each((a, b) => a ^ b), '<<': each((a, b) => a << b), '>>': each((a, b) => a >> b) };
const same = (a, b) => (Array.isArray(a) ? a.every((x, i) => same(x, b[i])) : a === b);

/** What a piece of a program says once, however often it is brought along: between an #ifndef of a name that is defined there and its #endif. */
export function saidOnce(src) {
  const said = new Set();
  return src.replace(/^[ \t]*#ifndef (\w+)\n[ \t]*#define \1\n([\s\S]*?)^[ \t]*#endif[^\n]*$/gm, (_, name, text) => (said.has(name) ? '' : (said.add(name), text)));
}

/** The text in words, the comments left out. */
function wordsOf(src) {
  const text = saidOnce(src).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ').replace(/^\s*#[^\n]*$/gm, ' ');
  return text.match(/(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?[fuU]?|[A-Za-z_]\w*|<<=|>>=|\+\+|--|<<|>>|<=|>=|==|!=|&&|\|\||\^\^|[-+*/%&|^]=|[^\s\w]/g) || [];
}

/** The text of a program, as JavaScript: read once from its first word to its last. */
function read(src) {
  const w = wordsOf(src), globals = new Map(), functions = new Map(), body = [], first = [];
  let at = 0, scopes = [globals], made = 0, inside = null;
  const peek = (s, k = 0) => w[at + k] === s, take = (s) => (peek(s) ? (at++, true) : false);
  const want = (s) => { if (!take(s)) throw new Error(`the shader's text: ${s} is wanted at "${w.slice(Math.max(0, at - 8), at + 6).join(' ')}"`); };
  const find = (n) => { for (let i = scopes.length - 1; i >= 0; i--) if (scopes[i].has(n)) return scopes[i].get(n); throw new Error(`the shader's text: nobody has said what ${n} is`); };
  const within = (go) => { scopes.push(new Map()); try { return go(); } finally { scopes.pop(); } };
  const typeHere = () => { while (['const', 'highp', 'mediump', 'lowp', 'flat', 'smooth', 'in', 'out', 'inout', 'uniform'].includes(w[at])) at++; return w[at++]; };
  const value = (e) => (e.place && !isScalar(e.t) ? `copy(${e.js})` : e.js);

  // ---- an expression: { t, js, place: may it be written to, set(js): the words that write there }
  const number = (s) => (/[.eE]/.test(s) || /f$/.test(s) ? { t: 'float', js: String(f(parseFloat(s))) } : { t: /u$/i.test(s) ? 'uint' : 'int', js: String(parseInt(s, 10)) });
  const spot = (t, js) => ({ t, js, place: true, set: (v) => `(${js} = ${v})` });
  const made1 = (t, args) => {                                                // a value of the kind t, made of others
    if (isScalar(t)) return { t, js: { float: `f(Number(${args[0].js}))`, int: `Math.trunc(Number(${args[0].js}))`, uint: `(Math.trunc(${args[0].js}) >>> 0)`, bool: `Boolean(${args[0].js})` }[t] };
    if (/^mat/.test(t)) return { t, js: args.length === 1 && isScalar(args[0].t) ? `Array.from({ length: ${SIZE[t]} }, (_, c) => Array.from({ length: ${SIZE[t]} }, (_, r) => (r === c ? ${args[0].js} : 0)))` : args.every((a) => !isScalar(a.t)) ? `[${args.map(value).join(', ')}]` : `cols([${args.map((a) => a.js).join(', ')}], ${SIZE[t]})` };
    const to = { float: 'f(Number(x))', int: 'Math.trunc(Number(x))', bool: 'Boolean(x)' }[elemOf(t)];
    if (args.length === 1 && isScalar(args[0].t)) return { t, js: `new Array(${SIZE[t]}).fill(((x) => ${to})(${args[0].js}))` };
    return { t, js: `[${args.map((a) => (isScalar(a.t) ? a.js : `...${a.js}`)).join(', ')}].slice(0, ${SIZE[t]})${args.every((a) => elemOf(a.t) === elemOf(t)) ? '' : `.map((x) => ${to})`}` };
  };
  const call = (n, args) => {
    const all = functions.get(n), fn = all && all.find((g) => g.params.length === args.length && g.params.every((p, i) => p.t === args[i].t));
    if (fn) {
      const outs = fn.params.map((p, i) => ({ p, a: args[i] })).filter(({ p }) => p.out), js = `${fn.js}(${args.map(value).join(', ')})`;
      if (!outs.length) return { t: fn.t, js };
      const r = `r${made++}`; inside.temps.push(r);
      return { t: fn.t, js: `(${r} = ${js}, ${outs.map(({ a }, i) => a.set(`${r}[${i + 1}]`)).join(', ')}, ${r}[0])` };
    }
    if (!(n in BUILT)) throw new Error(`the shader's text: there is no function ${n}(${args.map((a) => a.t).join(', ')})`);
    const wide = args.find((a) => !isScalar(a.t) && !/^sampler/.test(a.t)), whole = args.every((a) => elemOf(a.t) === 'int');
    return { t: RETURNS[n] || (whole || !wide ? (whole ? args[0].t : 'float') : wide.t), js: `${wide || !BUILT[n].one ? 'B' : 'S'}.${n}(${args.map((a) => a.js).join(', ')})` };
  };
  const list = (end) => { const got = []; if (!take(end)) { do got.push(expr()); while (take(',')); want(end); } return got; };
  const primary = () => {
    let e;
    if (take('(')) { const x = wholeExpr(); want(')'); e = { t: x.t, js: `(${x.js})` }; } else if (/^[\d.]/.test(w[at]) && w[at] !== '.') e = number(w[at++]);
    else if (peek('true') || peek('false')) e = { t: 'bool', js: w[at++] };
    else if (isType(w[at])) {
      const t = w[at++];
      if (take('[')) { if (!peek(']')) expr(); want(']'); want('('); e = { t: `${t}[]`, js: `[${list(')').map(value).join(', ')}]` }; } else { want('('); e = made1(t, list(')')); }
    } else if (peek('(', 1)) { const n = w[at]; at += 2; e = call(n, list(')')); } else { const n = w[at++], v = find(n); e = spot(v.t, v.js); }
    for (;;) {
      if (take('[')) {
        const i = expr(), o = e; want(']');
        e = { t: elemOf(o.t), js: `${o.js}[${i.js}]`, place: o.place, set: (v) => `(${o.js}[${i.js}] = ${v})` };
      } else if (take('.')) {
        const o = e, ix = [...w[at++]].map((c) => Math.max('xyzw'.indexOf(c), 'rgba'.indexOf(c), 'stpq'.indexOf(c)));
        e = ix.length === 1 ? { t: elemOf(o.t), js: `${o.js}[${ix[0]}]`, place: o.place, set: (v) => `(${o.js}[${ix[0]}] = ${v})` }
          : { t: vecOf(elemOf(o.t), ix.length), js: `pick(${o.js}, ${JSON.stringify(ix)})`, set: (v) => `put(${o.js}, ${JSON.stringify(ix)}, ${v})` };
      } else if (peek('++') || peek('--')) { const by = w[at++][0], o = e; e = { t: o.t, js: `(${o.set(math(by, o, { t: o.t, js: '1' }).js)} ${by === '+' ? '-' : '+'} 1)` }; } else return e;
    }
  };
  const unary = () => {
    if (take('+')) return unary();
    if (take('-')) { const e = unary(); return { t: e.t, js: isScalar(e.t) ? `(-${e.js})` : `neg(${e.js})` }; }
    if (take('!')) { const e = unary(); return { t: 'bool', js: `!${e.js}` }; }
    if (peek('++') || peek('--')) { const by = w[at++][0], o = unary(); return { t: o.t, js: o.set(math(by, o, { t: o.t, js: '1' }).js) }; }
    return primary();
  };
  /** a op b, by what the two are. */
  const math = (op, a, b) => {
    if (elemOf(a.t) === 'int' || elemOf(a.t) === 'uint') return { t: isScalar(a.t) ? b.t : a.t, js: `I[${JSON.stringify(op)}](${a.js}, ${b.js})` };
    if (/^mat/.test(a.t) && op === '*' && !isScalar(b.t)) return { t: b.t, js: /^mat/.test(b.t) ? `${b.js}.map((c) => matVec(${a.js}, c))` : `matVec(${a.js}, ${b.js})` };
    if (/^mat/.test(b.t) && op === '*' && !isScalar(a.t)) return { t: a.t, js: `${b.js}.map((c) => B.dot(${a.js}, c))` };
    if (/^mat/.test(a.t)) return { t: a.t, js: `${a.js}.map((c) => O[${JSON.stringify(op)}](c, ${b.js}))` };
    if (a.t !== b.t && !isScalar(a.t) && !isScalar(b.t)) throw new Error(`the shader's text: ${a.t} ${op} ${b.t}`);
    if (elemOf(a.t) !== elemOf(b.t)) throw new Error(`the shader's text: ${a.t} ${op} ${b.t}, and the card turns no number into another kind by itself`);
    return { t: isScalar(a.t) ? b.t : a.t, js: isScalar(a.t) && isScalar(b.t) ? `f(${a.js} ${op} ${b.js})` : `O[${JSON.stringify(op)}](${a.js}, ${b.js})` };
  };
  const RANKS = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
  const binary = (rank) => {
    if (rank === RANKS.length) return unary();
    let a = binary(rank + 1);
    while (RANKS[rank].includes(w[at])) {
      const op = w[at++], b = binary(rank + 1);
      if (op === '&&' || op === '||') a = { t: 'bool', js: `(${a.js} ${op} ${b.js})` };
      else if (op === '^^') a = { t: 'bool', js: `(${a.js} !== ${b.js})` };
      else if (op === '==' || op === '!=') a = { t: 'bool', js: `${op === '==' ? '' : '!'}same(${a.js}, ${b.js})` };
      else if (rank === 7) a = { t: 'bool', js: `(${a.js} ${op} ${b.js})` };
      else a = math(op, a, b);
    }
    return a;
  };
  const expr = () => {
    const a = binary(0);
    if (take('?')) { const b = expr(); want(':'); const c = expr(); return { t: b.t, js: `(${a.js} ? ${value(b)} : ${value(c)})` }; }
    if (take('=')) { const b = expr(); if (b.t !== a.t) throw new Error(`the shader's text: a ${b.t} is written where a ${a.t} stands`); return { t: a.t, js: a.set(value(b)) }; }
    if (/^[-+*/%&|^]=$/.test(w[at])) { const op = w[at++][0], b = expr(); return { t: a.t, js: a.set(math(op, a, b).js) }; }
    return a;
  };
  const wholeExpr = () => { let e = expr(); while (take(',')) { const b = expr(); e = { t: b.t, js: `${e.js}, ${b.js}` }; } return e; };

  // ---- a statement
  const newName = (t, n) => { const v = { t, js: `${n}$${made++}` }; scopes[scopes.length - 1].set(n, v); return v; };
  /** Names of one kind, and what they begin with: [{ v, js }]. */
  const declared = () => {
    const t0 = typeHere(), out = [];
    do {
      const n = w[at++]; let t = t0, many = 0, js = null;
      if (take('[')) { many = peek(']') ? 0 : Number(expr().js); want(']'); t = `${t0}[]`; }
      if (take('=')) { const e = expr(); if (e.t !== t) throw new Error(`the shader's text: ${t} ${n} begins as a ${e.t}`); js = value(e); }
      out.push({ v: newName(t, n), n, t, many, js: js ?? JSON.stringify(nought(t, many)) });
    } while (take(','));
    want(';');
    return out;
  };
  const back = (e) => (inside.outs.length ? `return [${[e ? value(e) : 'undefined', ...inside.outs.map((p) => p.js)].join(', ')}];` : e ? `return ${value(e)};` : 'return;');
  const statement = () => {
    if (take('{')) return within(() => { const s = []; while (!take('}')) s.push(statement()); return `{ ${s.join('\n')} }`; });
    if (take(';')) return ';';
    if (take('if')) { want('('); const c = wholeExpr(); want(')'); const yes = statement(); return `if (${c.js}) { ${yes} }${take('else') ? ` else { ${statement()} }` : ''}`; }
    if (take('while')) { want('('); const c = wholeExpr(); want(')'); return `while (${c.js}) { ${statement()} }`; }
    if (take('for')) return within(() => {
      want('('); const begin = statement(), c = peek(';') ? { js: 'true' } : wholeExpr(); want(';'); const step = peek(')') ? { js: '' } : wholeExpr(); want(')');
      return `{ ${begin} for (; ${c.js}; ${step.js}) { ${statement()} } }`;
    });
    if (take('return')) { const e = peek(';') ? null : wholeExpr(); want(';'); return back(e); }
    if (take('discard')) { want(';'); return 'throw DISCARD;'; }
    if (take('break')) { want(';'); return 'break;'; }
    if (take('continue')) { want(';'); return 'continue;'; }
    if (w[at] === 'const' || /^(?:high|medium|low)p$/.test(w[at]) || (isType(w[at]) && !peek('(', 1) && !peek('[', 1))) return declared().map(({ v, js }) => `let ${v.js} = ${js};`).join(' ');
    const e = wholeExpr(); want(';'); return `${e.js};`;
  };

  // ---- the text itself: what it is told and hands on, its own numbers, its functions
  const told = new Map(), handed = [];
  for (const [n, t] of [['gl_Position', 'vec4'], ['gl_FragCoord', 'vec4'], ['gl_FragDepth', 'float'], ['gl_PointSize', 'float'], ['gl_VertexID', 'int'], ['gl_InstanceID', 'int'], ['gl_FrontFacing', 'bool']]) { const v = newName(t, n); told.set(n, { ...v, first: nought(t) }); if (n === 'gl_Position' || (n === 'gl_FragDepth' && src.includes(n))) handed.push(n); }
  const names = (kind, more) => { for (const d of more) { told.set(d.n, { ...d.v, first: nought(d.t, d.many) }); if (kind === 'out') handed.push(d.n); } };
  while (at < w.length) {
    if (take(';')) continue;
    if (take('precision')) { at += 2; want(';'); continue; }
    if (take('layout')) { want('('); while (!take(')')) at++; }
    const kind = ['uniform', 'in', 'out'].find((k) => peek(k) || (peek('flat') && peek(k, 1)) || (peek('highp') && peek(k, 1)));
    if (kind) {
      if (kind === 'uniform' && peek('{', 2)) { at += 3; while (!take('}')) names(kind, declared()); if (!peek(';')) at++; want(';'); } else names(kind, declared());
      continue;
    }
    if (!(peek('(', 2) && isType(w[at]) && w[at - 1] !== 'const')) { for (const { v, js } of declared()) { body.push(`let ${v.js};`); first.push(`${v.js} = ${js};`); } continue; }
    const t = w[at], n = w[at + 1]; at += 3;
    within(() => {
      const params = [];
      while (!take(')')) {
        if (peek('void') && peek(')', 1)) { at++; continue; }
        const out = peek('out') || peek('inout'); let kindOf = typeHere(); const name = w[at++];
        if (take('[')) { expr(); want(']'); kindOf += '[]'; }
        params.push({ t: kindOf, out, js: newName(kindOf, name).js }); take(',');
      }
      if (take(';')) return;
      const fn = { t, params, js: `${n}$${made++}`, name: n };
      functions.set(n, [...(functions.get(n) || []), fn]);
      inside = { outs: params.filter((p) => p.out), temps: [] };
      const words = statement();
      body.push(`function ${fn.js}(${params.map((p) => p.js).join(', ')}) { ${inside.temps.map((r) => `let ${r};`).join(' ')} ${words} ${inside.outs.length ? back(null) : ''} }`);
      inside = null;
    });
  }
  const js = `const { f, copy, same, pick, put, neg, cols, matVec, B, S, O, I, DISCARD } = H;
${[...told].map(([, v]) => `let ${v.js} = ${JSON.stringify(v.first)};`).join('\n')}
${body.join('\n')}
return { set: { ${[...told].map(([n, v]) => `${n}: (v) => { ${v.js} = v; }`).join(', ')} },
  begin() { ${first.join(' ')} ${handed.map((n) => `${told.get(n).js} = ${JSON.stringify(told.get(n).first)};`).join(' ')} },
  main() { main$(); return { ${handed.map((n) => `${n}: ${told.get(n).js}`).join(', ')} }; },
  fn: { ${[...functions].map(([n, all]) => `${n}: ${all[all.length - 1].js}`).join(', ')} } };`;
  return { js: js.replace('main$()', functions.has('main') ? `${functions.get('main')[0].js}()` : ''), told };
}

const HELP = {
  f, copy, same, matVec, DISCARD, B: BUILT, S: Object.fromEntries(Object.entries(BUILT).filter(([, b]) => b.one).map(([n, b]) => [n, b.one])), O: OPS, I: INTS, neg: (v) => v.map((x) => (Array.isArray(x) ? HELP.neg(x) : -x)),
  pick: (v, ix) => ix.map((i) => v[i]), put: (v, ix, from) => { ix.forEach((i, k) => { v[i] = from[k]; }); return from; }, cols: (v, n) => Array.from({ length: v.length / n }, (_, c) => v.slice(n * c, n * c + n)),
};

export function shader(src) {
  const { js, told } = read(src), at = new Function('H', js)(HELP);
  const set = (values) => {
    for (const [n, v] of Object.entries(values)) {
      if (!told.has(n)) continue;                                             // (a card, too, takes no notice of a name that its program has not)
      const t = told.get(n).t;
      at.set[n](typeof v === 'function' || v === null ? v : elemOf(t) === 'int' || elemOf(t) === 'bool' ? copy(v) : rounded(v));
    }
  };
  at.begin();
  return {
    set, has: (n) => told.has(n),
    run(values = {}) { set(values); at.begin(); try { return at.main(); } catch (e) { if (e === DISCARD) return null; throw e; } },
    call: (n, ...args) => at.fn[n](...args.map(rounded)),
  };
}
