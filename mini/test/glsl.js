// The functions of a shader, run in Node as they stand in its text. A vector is a list of numbers, and a matrix
// the list of its columns. `given` has the uniforms, as a pass gets them, and functions that stand in for those
// of the text, such as a look into a texture. No pixel has a neighbor here, so every slope is zero.
import { clamp, cross, mix, mod, range, total, unit } from '../math.js';

const isList = Array.isArray;
const isMatrix = (a) => isList(a) && isList(a[0]);
const copy = (a) => (isList(a) ? a.map(copy) : a);
// A function of numbers, for each part of its vectors in turn.
function each(f) {
  return function all(...args) {
    const long = args.find(isList);
    return long ? long.map((_, i) => all(...args.map((a) => (isList(a) ? a[i] : a)))) : f(...args);
  };
}
const times = each((a, b) => a * b);
const dot = (a, b) => (isList(a) ? total(a.map((x, i) => x * b[i])) : a * b);
const length = (a) => Math.sqrt(dot(a, a));
const places = (name) => Array.from(name, (letter) => 'xyzwrgbastpq'.indexOf(letter) % 4);
const vector =
  (n) =>
  (...parts) => {
    const all = parts.flat(2);
    return all.length > 1 ? all.slice(0, n) : Array(n).fill(all[0]);
  };
// So many columns, and so many rows.
function matrix(n, m = n) {
  const one = range(n).map((i) => range(m).map((j) => (i === j ? 1 : 0)));
  return (...parts) => {
    if (isMatrix(parts[0])) return one.map((column, i) => column.map((v, j) => parts[0][i]?.[j] ?? v));
    const all = parts.flat(2);
    return one.map((column, i) => column.map((v, j) => (all.length > 1 ? all[m * i + j] : v * all[0])));
  };
}
const lists = Object.fromEntries(
  [2, 3, 4].flatMap((n) => [
    ['vec' + n, vector(n)],
    ['mat' + n, matrix(n)],
    ...[2, 3, 4].map((m) => [`mat${n}x${m}`, matrix(n, m)]),
  ]),
);
const same =
  'sin cos tan asin acos sinh cosh tanh asinh acosh atanh exp log log2 sqrt abs floor ceil sign pow min max round';
const library = {
  ...lists,
  ...Object.fromEntries(same.split(' ').map((name) => [name, each(Math[name])])),
  ...Object.fromEntries(['dFdx', 'dFdy', 'fwidth'].map((name) => [name, each(() => 0)])),
  ...{ dot, length, cross, normalize: unit, ivec2: vector(2), float: Number, int: Math.trunc, bool: Boolean },
  ...{ clamp: each(clamp), mix: each(mix), mod: each(mod), fract: each((x) => mod(x, 1)) },
  atan: each((y, x) => (x === undefined ? Math.atan(y) : Math.atan2(y, x))),
  distance: (a, b) => length(library['-'](a, b)),
  inversesqrt: each((x) => 1 / Math.sqrt(x)),
  step: each((edge, x) => (x < edge ? 0 : 1)),
  smoothstep: each((a, b, x) => ((t) => t * t * (3 - 2 * t))(clamp((x - a) / (b - a), 0, 1))),
  '+': each((a, b) => a + b),
  '-': each((a, b) => a - b),
  '/': each((a, b) => a / b),
  '%': (a, b) => a % b,
  '*'(a, b) {
    if (isMatrix(b)) return b.map((column) => (isMatrix(a) ? library['*'](a, column) : dot(a, column)));
    if (!isMatrix(a)) return times(a, b);
    return a[0].map((_, i) =>
      dot(
        a.map((column) => column[i]),
        b,
      ),
    );
  },
  copy,
  get(o, name) {
    if (!isList(o)) return o[name];
    return name.length > 1 ? places(name).map((i) => o[i]) : o[places(name)[0]];
  },
  put(o, name, v) {
    if (isList(o)) places(name).forEach((i, k) => (o[i] = isList(v) ? v[k] : v));
    else o[name] = v;
    return v;
  },
  // A list of numbers as the array of vectors that it is, and a matrix, which comes by its rows.
  uniform(value, type, many) {
    const n = Number(/\d?$/.exec(type)[0]) || 1;
    if (/mat/.test(type)) return range(n).map((j) => range(n).map((i) => value[n * i + j]));
    return many && n > 1 ? range(value.length / n).map((i) => value.slice(n * i, n * i + n)) : value;
  },
};
// From the operators that bind last to those that bind first.
const order = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['+', '-'], ['*', '/', '%']];
const pattern = /\/\/.*|\s+|((?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|\w+|\+\+|--|[-+*/<>=!]=|&&|\|\||.)/g;

// The names that a card brings along, beside those of the library.
const card = 'true false uv result gl_FragCoord texture textureLod textureGrad texelFetch textureSize'.split(
  ' ',
);

function read(text, given) {
  const code = Array.from(text.matchAll(pattern), ([, token]) => token).filter(Boolean);
  const samplers = ['sampler2D', 'sampler2DArray'];
  const types = new Set(['float', 'int', 'bool', 'void', 'ivec2', ...samplers, ...Object.keys(lists)]);
  const known = new Set([...card, ...types, ...Object.keys(library), ...Object.keys(given)]);
  const uniforms = [];
  const reads = {}; // the names from outside that a function reads, by those that have a body
  let inside; // those of this one, and its own
  const back = {}; // which arguments of a function come back changed
  const whole = new Set(); // the names that are whole numbers just now
  let boxed = new Set(); // the arguments of this function that go back
  let at = 0;
  const next = () => code[at++];
  const take = (token) => code[at] === token && !!next();
  function want(token) {
    if (!take(token)) throw Error(`${token}, and not ${code.slice(at, at + 9).join(' ')}`);
  }
  // An expression in JavaScript, whether it is a whole number, and how to put a value in its place.
  const say = (js, isWhole = false, place) => ({ js, isWhole, place });
  const own = (name) => 'own_' + name + (boxed.has(name) ? '.v' : '');
  const call = (name, ...args) => `_[${JSON.stringify(name)}](${args.join()})`;
  function list(end) {
    const all = [];
    while (!take(end)) {
      all.push(expression());
      take(',');
    }
    return all;
  }
  function primary() {
    const token = next();
    if (/^[a-z_]/i.test(token) && !inside?.own.has(token)) inside?.names.add(token);
    if (token === '(') {
      const { js, isWhole } = expression();
      want(')');
      return say(`(${js})`, isWhole);
    }
    if (token === '+') return postfix();
    if (token === '-') {
      const { js, isWhole } = postfix();
      return say(call('-', 0, js), isWhole);
    }
    if (token === '!') return say('!' + postfix().js);
    if (/^[\d.]/.test(token)) return say(String(Number(token)), /^\d+$/.test(token));
    if (/^(true|false)$/.test(token)) return say(token);
    if (code[at] === '[' && code[at + 1] === ']') {
      at += 3; // a list with its numbers in brackets
      return say(`[${list(')').map(({ js }) => js)}]`);
    }
    if (!take('(')) return say(own(token), whole.has(token), (v) => `${own(token)} = ${v}`);
    const args = list(')').map(({ js, place }, i) =>
      back[token]?.includes(i) ? `{ get v() { return ${js}; }, set v(n) { ${place('n')}; } }` : js,
    );
    const isWhole = /^(int|ivec2|textureSize)$/.test(token) || whole.has(token);
    return say(token in back || token in given ? `own_${token}(${args})` : call(token, ...args), isWhole);
  }
  function postfix() {
    let a = primary();
    for (;;) {
      const { js, isWhole, place } = a;
      if (take('.')) {
        const name = JSON.stringify(next());
        a = say(call('get', js, name), isWhole, (v) => call('put', js, name, v));
      } else if (take('[')) {
        const [i] = list(']');
        a = say(`${js}[${i.js}]`, isWhole, (v) => `${js}[${i.js}] = ${v}`);
      } else if (take('++')) a = say(place(`${js} + 1`));
      else if (take('--')) a = say(place(`${js} - 1`));
      else return a;
    }
  }
  function binary(level = 0) {
    if (level === order.length) return postfix();
    let a = binary(level + 1);
    while (order[level].includes(code[at])) {
      const sign = next();
      const b = binary(level + 1);
      const isWhole = a.isWhole && b.isWhole;
      const js = level < 4 ? `(${a.js} ${sign} ${b.js})` : call(sign, a.js, b.js);
      a = say(sign === '/' && isWhole ? `Math.trunc(${js})` : js, isWhole);
    }
    return a;
  }
  function expression() {
    const a = binary();
    if (take('?')) {
      const b = expression();
      want(':');
      return say(`(${a.js} ? ${b.js} : ${expression().js})`, b.isWhole);
    }
    if (!/^[-+*/]?=$/.test(code[at])) return a;
    const [sign] = next();
    const b = expression().js;
    return say(a.place(sign === '=' ? call('copy', b) : call(sign, a.js, b)));
  }
  // The names that follow a type, each with what it begins with.
  function names(type, begin) {
    const all = [];
    do {
      const name = next();
      whole[/^i(nt|vec)/.test(type) ? 'add' : 'delete'](name);
      const size = take('[') && (list(']')[0]?.js ?? 1);
      all.push(`own_${name} = ${take('=') ? call('copy', expression().js) : begin(name, size)}`);
      if (inside) inside.own.add(name);
      else known.add(name);
    } while (take(','));
    return `let ${all.join()}`;
  }
  const nothing = (type) => () => (type in lists ? call(type, 0) : types.has(type) ? 0 : '{}');
  function some(end) {
    if (take(end)) return '';
    const isNew = take('const') || (types.has(code[at]) && /^\w/.test(code[at + 1]));
    if (!isNew)
      return list(end)
        .map(({ js }) => js)
        .join();
    const type = next();
    const js = names(type, nothing(type));
    want(end);
    return js;
  }
  function statement() {
    if (take('{')) return `{ ${block()} }`;
    if (take('if')) {
      want('(');
      return `if (${some(')')}) ${statement()} ${take('else') ? 'else ' + statement() : ''}`;
    }
    if (take('for')) {
      want('(');
      return `for (${some(';')}; ${some(';')}; ${some(')')}) ${statement()}`;
    }
    if (take('return')) return `return ${some(';')};`;
    if (take('discard')) return `return ${some(';')};`;
    if (/^(break|continue)$/.test(code[at])) return `${next()} ${some(';')};`;
    return some(';') + ';';
  }
  function block() {
    const all = [];
    while (!take('}')) all.push(statement());
    return all.join('\n');
  }
  function definition(type, name) {
    if (type === 'int') whole.add(name);
    const args = [];
    known.add(name);
    back[name] = [];
    boxed = new Set();
    while (!take(')')) {
      const words = [];
      while (!/^[,)]$/.test(code[at])) words.push(next());
      take(',');
      const [kind, arg] = words.slice(-2);
      whole[kind === 'int' ? 'add' : 'delete'](arg);
      if (/^(in)?out$/.test(words[0])) {
        back[name].push(args.length);
        boxed.add(arg);
      }
      args.push(arg);
    }
    if (take(';')) return '';
    want('{');
    inside = { own: new Set(args), names: (reads[name] ??= new Set()) };
    const copies = args.filter((arg) => !boxed.has(arg)).map((arg) => `own_${arg} = _.copy(own_${arg});`);
    const js = `function own_${name}(${args.map((arg) => 'own_' + arg)}) { ${copies.join(' ')}\n${block()} }`;
    inside = null;
    if (!(name in given)) return js;
    back[name] = [];
    return '';
  }
  const parts = [];
  while (at < code.length) {
    const token = next();
    if (token === ';') continue;
    if (token === 'struct') {
      known.add(code[at]);
      types.add(next());
      while (next() !== '}');
    } else if (token === 'uniform') {
      const type = next();
      parts.push(
        names(type, (name, size) => {
          uniforms.push({ name, type, size: size || 1 });
          return name in given && call('uniform', 'given.' + name, `'${type}'`, !!size);
        }),
      );
    } else if (token === 'const' || code[at + 1] !== '(') {
      const type = token === 'const' ? next() : token;
      parts.push(names(type, nothing(type)));
    } else {
      const name = next();
      want('(');
      parts.push(definition(token, name));
    }
  }
  // What the test has in place of the text, or beside it.
  const told = new Set(uniforms.map((u) => u.name));
  for (const name in given) if (!told.has(name)) parts.unshift(`const own_${name} = given.${name}`);
  const functions = Object.keys(reads).map((name) => `${name}: own_${name}`);
  const js = `${parts.join('\n;')}\nreturn { functions: { ${functions} }, sizes: [${uniforms.map((u) => u.size)}] };`;
  const { functions: all, sizes } = Function('_', 'given', js)(library, given);
  return { functions: all, uniforms: uniforms.map((u, i) => ({ ...u, size: sizes[i] })), reads, known };
}

export const functionsOf = (text, given = {}) => read(text, given).functions;

// The uniforms that main() can reach, as a card lists them. A text that is no GLSL throws, and so does a name that
// nobody declares.
export function uniformsOf(text) {
  const { uniforms, reads, known } = read(text.replace(/^\s*(#|precision|in |out ).*/gm, ''), {});
  const strangers = Object.values(reads).flatMap((names) => [...names].filter((name) => !known.has(name)));
  if (strangers.length) throw Error('nobody declares ' + [...new Set(strangers)]);
  const reached = new Set(['main']);
  for (const name of reached) reads[name]?.forEach((other) => reached.add(other));
  return uniforms.filter(({ name }) => reached.has(name));
}
