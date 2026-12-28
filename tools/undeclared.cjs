// undeclared.cjs — the names that a file of src/ uses and neither declares nor imports: what a syntax check does not see, and the build does not say.
//
//   node --expose-internals tools/undeclared.cjs [files]     each such name once for a file, with its line; ends 1 where there is one. Without files: all of src/ but what the build writes itself
//
// (Thu 24 Dec 2026: src/page-guests.js used two names that it had never imported. The page's boot catches what an address throws and goes to its own surface, so every address of another surface with
// `unf=` in it opened ∗642 without a word, and 40 files of unit tests passed.) It reads the text with the parser that Node has for itself, which needs that flag, and knows nothing of types.
const fs = require('fs');
const acorn = require('internal/deps/acorn/acorn/dist/acorn');
const KNOWN = new Set(('globalThis window document console Math Number String Boolean Object Function Array Map Set WeakMap WeakSet WeakRef Symbol Promise Proxy Reflect JSON Date RegExp Error TypeError RangeError Infinity NaN undefined isNaN isFinite parseInt parseFloat ' +
  'Float32Array Float64Array Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array Int32Array Uint32Array DataView ArrayBuffer SharedArrayBuffer Atomics BigInt encodeURIComponent decodeURIComponent encodeURI decodeURI escape unescape ' +
  'setTimeout clearTimeout setInterval clearInterval queueMicrotask requestAnimationFrame cancelAnimationFrame performance navigator location history localStorage sessionStorage fetch URL URLSearchParams Blob File FileReader Image Path2D DOMMatrix DOMMatrixReadOnly DOMPoint DOMRect ' +
  'getComputedStyle matchMedia addEventListener removeEventListener dispatchEvent Event CustomEvent MouseEvent PointerEvent KeyboardEvent TouchEvent WheelEvent MessageChannel Worker OffscreenCanvas createImageBitmap ImageBitmap ImageData HTMLElement HTMLCanvasElement HTMLInputElement Element Node SVGElement ' +
  'ResizeObserver IntersectionObserver MutationObserver PerformanceObserver WebGL2RenderingContext WebGLRenderingContext CanvasRenderingContext2D AbortController AbortSignal TextEncoder TextDecoder crypto scheduler visualViewport screen CSS Intl structuredClone arguments process Buffer innerWidth innerHeight devicePixelRatio self parent top name GPUBufferUsage GPUTextureUsage GPUShaderStage GPUMapMode caches indexedDB alert confirm FontFace isSecureContext crossOriginIsolated requestIdleCallback cancelIdleCallback AudioContext Audio XMLHttpRequest FinalizationRegistry ClipboardItem ReportingObserver HTMLDialogElement reportError Headers Response Request atob btoa EventSource').split(' '));
function names(p, out) { // the names that a pattern binds
  if (!p) return;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach((q) => names(q.type === 'RestElement' ? q.argument : q.value, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach((q) => names(q, out));
  else if (p.type === 'AssignmentPattern') names(p.left, out);
  else if (p.type === 'RestElement') names(p.argument, out);
}
let bad = 0;
const path = require('path'), SRC = path.join(__dirname, '..', 'src');
// (the four that tools/build.mjs writes itself: tools/lib/by-case.mjs, GENERATED)
const WRITTEN = ['cards-data.js', 'famous-data.js', 'geo-worker-data.js', 'surface-worker-data.js', 'play-cache-data.js'];
const ours = () => fs.readdirSync(SRC).filter((f) => f.endsWith('.js') && !WRITTEN.includes(f)).map((f) => path.join(SRC, f));
for (const f of process.argv.length > 2 ? process.argv.slice(2) : ours()) {
  let ast; const src = fs.readFileSync(f, 'utf8');
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true }); } catch (e) { console.log(`${f}: ${e.message}`); bad++; continue; }
  const said = new Set();
  const scope = (up) => ({ up, has: new Set() });
  const look = (s, n) => { for (; s; s = s.up) if (s.has.has(n)) return true; return KNOWN.has(n); };
  const hoist = (body, s) => { // let, const, class, function and import of this block; var of the whole function
    for (const n of body) {
      const d = /^Export/.test(n.type) && n.declaration ? n.declaration : n;
      if (d.type === 'VariableDeclaration') d.declarations.forEach((v) => { const o = []; names(v.id, o); o.forEach((x) => s.has.add(x)); });
      else if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) s.has.add(d.id.name);
      else if (d.type === 'ImportDeclaration') d.specifiers.forEach((x) => s.has.add(x.local.name));
    }
  };
  const vars = (n, s) => { // var, deep
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((x) => vars(x, s)); return; }
    if (typeof n.type !== 'string' || /Function/.test(n.type)) return;
    if (n.type === 'VariableDeclaration' && n.kind === 'var') n.declarations.forEach((v) => { const o = []; names(v.id, o); o.forEach((x) => s.has.add(x)); });
    for (const k in n) if (k !== 'loc') vars(n[k], s);
  };
  const use = (n, s) => { if (!look(s, n.name)) { const k = `${n.name}`; if (!said.has(k)) { said.add(k); bad++; console.log(`${f}:${n.loc.start.line}: ${n.name}`); } } };
  const pat = (p, s) => { // the defaults and keys in a pattern
    if (!p) return;
    if (p.type === 'ObjectPattern') p.properties.forEach((q) => { if (q.type === 'RestElement') pat(q.argument, s); else { if (q.computed) go(q.key, s); pat(q.value, s); } });
    else if (p.type === 'ArrayPattern') p.elements.forEach((q) => pat(q, s));
    else if (p.type === 'AssignmentPattern') { pat(p.left, s); go(p.right, s); } else if (p.type === 'RestElement') pat(p.argument, s);
    else if (p.type === 'MemberExpression') go(p, s); else if (p.type === 'Identifier') use(p, s);
  };
  function go(n, s) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach((x) => go(x, s)); return; }
    switch (n.type) {
      case 'Identifier': use(n, s); return;
      case 'Program': hoist(n.body, s); vars(n.body, s); go(n.body, s); return;
      case 'ImportDeclaration': case 'ExportAllDeclaration': return;
      case 'ExportNamedDeclaration': if (n.declaration) go(n.declaration, s); else if (!n.source) n.specifiers.forEach((x) => use(x.local, s)); return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': {
        const t = scope(s); if (n.type === 'FunctionExpression' && n.id) t.has.add(n.id.name);
        n.params.forEach((p) => { const o = []; names(p, o); o.forEach((x) => t.has.add(x)); });
        n.params.forEach((p) => pat(p, t));
        if (n.body.type === 'BlockStatement') { const b = scope(t); hoist(n.body.body, b); vars(n.body.body, b); go(n.body.body, b); } else go(n.body, t);
        return;
      }
      case 'ClassDeclaration': case 'ClassExpression': { const t = scope(s); if (n.id) t.has.add(n.id.name); go(n.superClass, s); go(n.body, t); return; }
      case 'MethodDefinition': case 'PropertyDefinition': if (n.computed) go(n.key, s); go(n.value, s); return;
      case 'BlockStatement': case 'StaticBlock': { const t = scope(s); hoist(n.body, t); go(n.body, t); return; }
      case 'SwitchStatement': { const t = scope(s); go(n.discriminant, s); n.cases.forEach((c) => hoist(c.consequent, t)); n.cases.forEach((c) => { go(c.test, t); go(c.consequent, t); }); return; }
      case 'ForStatement': case 'ForInStatement': case 'ForOfStatement': { const t = scope(s); for (const k of ['init', 'left']) if (n[k]?.type === 'VariableDeclaration') hoist([n[k]], t); for (const k of ['init', 'left', 'right', 'test', 'update', 'body']) go(n[k], t); return; }
      case 'CatchClause': { const t = scope(s), o = []; names(n.param, o); o.forEach((x) => t.has.add(x)); go(n.body, t); return; }
      case 'VariableDeclaration': n.declarations.forEach((d) => { pat(d.id, s); go(d.init, s); }); return;
      case 'AssignmentExpression': pat(n.left, s); go(n.right, s); return;
      case 'MemberExpression': go(n.object, s); if (n.computed) go(n.property, s); return;
      case 'Property': if (n.computed) go(n.key, s); go(n.value, s); return;
      case 'LabeledStatement': go(n.body, s); return;
      case 'BreakStatement': case 'ContinueStatement': return;
      case 'MetaProperty': return;
      default: for (const k in n) if (k !== 'loc' && k !== 'type') go(n[k], s);
    }
  }
  go(ast, scope(null));
}
console.log(bad ? `${bad} undeclared` : 'every name is declared');
process.exitCode = bad ? 1 : 0;
