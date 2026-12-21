// state-move.mjs — the page's state moved by a program, never by hand (docs/reports/refactor/design/spec-state.md, §1
// and §3, lane T2). Nothing here writes a file: tools/state-move.mjs and tools/state-census.mjs do, and only where they
// are told to. The parts:
//   * the parser (acorn, a devDependency) and a resolver of names: which binding an identifier means;
//   * the table of the page's state: its fields in six records (68 at 791c7f8, spec-state §1), and the parts that stay
//     as they are (nine since 504503a); every count of the tool and of its test follows the table, none is pinned;
//   * what src/page.js holds and hands out: its top-level `let`s, its bags (the object literals handed to a factory);
//   * the modes, each a list of edits over the old text with its proofs: `store`, `facade`, `reader`, `bags`, `pins`;
//   * the census of the page's state and its ratchet, test/state-census.baseline.json (tools/state-census.mjs).
// A mode's `--check` makes the move again from the base's text and holds the tree's file to it byte for byte, then
// proves of the tree's own text that un-moving it gives the base's text and that no moved name is left free.
//
// The tree's own tests run only when asked. test/state-move.test.js holds the tool on made-up trees in every run, and
// holds today's tree (the table against src/page.js, the store, the façade and the ten readers of the tree, the
// independent count, B's account, the committed census baseline) only with ORBIFLOW_STATE_TREE=1; without it each of
// those says in one line that it was not asked for, and how to ask. So no feature ever meets them (his word of Mon 14
// Dec 2026: a refactor's tools never slow feature work). A state lane runs them first, on the main it branches from:
// `ORBIFLOW_STATE_TREE=1 node --test test/state-move.test.js`. Where features have moved page.js since the table and
// the baseline were last made, the lane absorbs that as its own first commit, before its own work: for each new let a
// bag reaches, one row (its name in a record of RECORDS in tools/lib/state-move.mjs if it holds state, in PARTS if it
// holds a made object; every count follows the table, so the row is the whole of it), and the census baseline by `node
// tools/state-census.mjs --init`, its rise named with the commits that brought it. Each failure of a tree test names
// its remedy.
//
// Who raises the census, and who lowers it. test/state-census.baseline.json is the refactor's ratchet, held only where
// the tree's tests are asked for (ORBIFLOW_STATE_TREE=1): a feature never meets it, and pays nothing. A state lane
// absorbs what features added since the baseline was made as its own first commit, before its own work: `node
// tools/state-census.mjs --init`, then test/state-census.baseline.json committed, its rise named in the commit message
// with the commits that brought it (--init lists what rose). In the lane's own work the census may only fall: it lowers
// it with `node tools/state-census.mjs --tighten`, and a rise there stops the lane (spec-state §3).
import fs from 'node:fs';
import path from 'node:path';

// ─────────────────────────────────────────────────────────── the parser ───────────────────────────────────────────
// acorn and acorn-walk are devDependencies (package.json). A tree without them (no `npm install`) gets a plain error
// from parse(), and PARSER_MISSING says why, so that a test can say so instead of failing on an import.
let acorn = null, walk = null;
export let PARSER_MISSING = '';
try {
  acorn = await import('acorn');
  walk = await import('acorn-walk');
  if (!/^8\./.test(acorn.version)) PARSER_MISSING = `acorn ${acorn.version} is not the 8.x this tool was written for`;
} catch (e) {
  PARSER_MISSING = `acorn and acorn-walk are not installed here (devDependencies: run \`npm install --ignore-scripts --no-package-lock\`): ${e.code || e.message}`;
}

export function parse(code) {
  if (PARSER_MISSING) throw new Error(PARSER_MISSING);
  return acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowHashBang: true });
}
/** Every node of a tree with its ancestors (acorn-walk's fullAncestor): cb(node, ancestors), ancestors ending in node. */
export function eachNode(ast, cb) {
  if (PARSER_MISSING) throw new Error(PARSER_MISSING);
  walk.fullAncestor(ast, (node, _state, ancestors) => cb(node, ancestors));
}
export const parserVersion = () => (acorn ? `acorn ${acorn.version}` : 'none');

// ─────────────────────────────────────────────────────── names and scopes ─────────────────────────────────────────
// Enough of ECMAScript's scoping for the page's modules (modules are strict: a function declared in a block is the
// block's). It throws on a node type it has not been told about, so that nothing is passed over unseen.
export const isFn = (n) => !!n && (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression');

export function patNames(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier': out.push(p.name); break;
    case 'ObjectPattern': for (const q of p.properties) patNames(q.type === 'RestElement' ? q.argument : q.value, out); break;
    case 'ArrayPattern': for (const q of p.elements) patNames(q, out); break;
    case 'AssignmentPattern': patNames(p.left, out); break;
    case 'RestElement': patNames(p.argument, out); break;
    case 'MemberExpression': break;                 // an assignment target, not a binding
    default: throw new Error('pattern ' + p.type);
  }
  return out;
}

/** The identifiers a binding pattern declares, as nodes (a default's expression is not one). */
export function patIds(p, out = []) {
  if (!p) return out;
  switch (p.type) {
    case 'Identifier': out.push(p); break;
    case 'ObjectPattern': for (const q of p.properties) patIds(q.type === 'RestElement' ? q.argument : q.value, out); break;
    case 'ArrayPattern': for (const q of p.elements) patIds(q, out); break;
    case 'AssignmentPattern': patIds(p.left, out); break;
    case 'RestElement': patIds(p.argument, out); break;
    case 'MemberExpression': break;
    default: throw new Error('pattern ' + p.type);
  }
  return out;
}

/** The names a block-like list of statements declares lexically (let, const, class, function, import). */
function lexicalNames(stmts, names) {
  for (const s of stmts) {
    if (!s) continue;
    const d = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s;
    if (!d) continue;
    if (d.type === 'VariableDeclaration' && d.kind !== 'var') for (const x of d.declarations) patNames(x.id).forEach((n) => names.add(n));
    if ((d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') && d.id) names.add(d.id.name);
    if (d.type === 'ImportDeclaration') for (const sp of d.specifiers) names.add(sp.local.name);
  }
}
/** The `var`s under a node, up to (not into) nested functions. */
function varNames(n, names, top = true) {
  if (!n || typeof n.type !== 'string') return;
  if (!top && isFn(n)) return;
  if (n.type === 'VariableDeclaration' && n.kind === 'var') for (const x of n.declarations) patNames(x.id).forEach((v) => names.add(v));
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach((c) => varNames(c, names, false));
    else if (v && typeof v.type === 'string') varNames(v, names, false);
  }
}

/**
 * Every identifier that refers to a binding (a read, a write, a shorthand property's value), with the scope that
 * declares it. cb({ node, name, scope, shorthand, write, parent }); `scope` is { node, kind, names } or null (free:
 * a global, or a miss). A function has two scopes: its parameters' (and its own name's, and `arguments`), and its
 * body's, so that a parameter's default never sees a name the body declares. onScope(scope), if given, hears every
 * scope as it is made, the very objects the references' `scope` is (the census finds a local's binding by them).
 */
export function references(ast, cb, onScope = null) {
  const mk = (node, kind, names) => { const s = { node, kind, names }; if (onScope) onScope(s); return s; };
  const resolve = (name, stack) => { for (let i = stack.length - 1; i >= 0; i--) if (stack[i].names.has(name)) return stack[i]; return null; };
  const ref = (node, stack, extra) => cb({ node, name: node.name, scope: resolve(node.name, stack), ...extra });

  const blockScope = (node, stmts) => { const names = new Set(); lexicalNames(stmts, names); return mk(node, 'block', names); };

  // a binding pattern: names are declarations; defaults and computed keys are expressions
  const binding = (p, stack) => {
    if (!p) return;
    switch (p.type) {
      case 'Identifier': return;
      case 'ObjectPattern': for (const q of p.properties) { if (q.type === 'RestElement') binding(q.argument, stack); else { if (q.computed) expr(q.key, stack, q, 'key'); binding(q.value, stack); } } return;
      case 'ArrayPattern': for (const q of p.elements) binding(q, stack); return;
      case 'AssignmentPattern': binding(p.left, stack); expr(p.right, stack, p, 'right'); return;
      case 'RestElement': binding(p.argument, stack); return;
      default: throw new Error('binding ' + p.type);
    }
  };
  // an assignment target: names are writes of existing bindings
  const target = (p, stack, parent) => {
    if (!p) return;
    switch (p.type) {
      case 'Identifier': ref(p, stack, { write: true, parent }); return;
      case 'MemberExpression': expr(p, stack, parent, 'left'); return;
      case 'ObjectPattern':
        for (const q of p.properties) {
          if (q.type === 'RestElement') { target(q.argument, stack, q); continue; }
          if (q.computed) expr(q.key, stack, q, 'key');
          if (q.shorthand && q.value.type === 'Identifier') ref(q.value, stack, { write: true, shorthand: true, parent: q });
          else if (q.shorthand && q.value.type === 'AssignmentPattern') { ref(q.value.left, stack, { write: true, shorthand: true, parent: q }); expr(q.value.right, stack, q.value, 'right'); }
          else target(q.value, stack, q);
        }
        return;
      case 'ArrayPattern': for (const q of p.elements) target(q, stack, p); return;
      case 'AssignmentPattern': target(p.left, stack, p); expr(p.right, stack, p, 'right'); return;
      case 'RestElement': target(p.argument, stack, p); return;
      default: throw new Error('target ' + p.type);
    }
  };
  const fn = (node, stack) => {
    const pnames = new Set(['arguments']);
    for (const p of node.params) patNames(p).forEach((n) => pnames.add(n));
    if (node.type === 'FunctionExpression' && node.id) pnames.add(node.id.name);
    if (node.type === 'ArrowFunctionExpression') pnames.delete('arguments');
    const params = stack.concat([mk(node, 'params', pnames)]);
    for (const p of node.params) binding(p, params);
    if (node.body.type === 'BlockStatement') {
      const names = new Set(); lexicalNames(node.body.body, names); varNames(node.body, names, true);
      const body = params.concat([mk(node.body, 'body', names)]);
      for (const s of node.body.body) stmt(s, body);
    } else expr(node.body, params, node, 'body');
  };
  const expr = (node, stack, parent, key) => {
    if (!node) return;
    switch (node.type) {
      case 'Identifier': ref(node, stack, { write: false, parent, key }); return;
      case 'Literal': case 'ThisExpression': case 'Super': case 'MetaProperty': case 'TemplateElement': case 'PrivateIdentifier': return;
      case 'TemplateLiteral': for (const e of node.expressions) expr(e, stack, node); return;
      case 'TaggedTemplateExpression': expr(node.tag, stack, node); expr(node.quasi, stack, node); return;
      case 'ArrayExpression': for (const e of node.elements) expr(e, stack, node); return;
      case 'ObjectExpression':
        for (const p of node.properties) {
          if (p.type === 'SpreadElement') { expr(p.argument, stack, p); continue; }
          if (p.computed) expr(p.key, stack, p, 'key');
          if (p.shorthand) ref(p.value, stack, { write: false, shorthand: true, parent: p });
          else expr(p.value, stack, p, 'value');
        }
        return;
      case 'FunctionExpression': case 'ArrowFunctionExpression': fn(node, stack); return;
      case 'ClassExpression': cls(node, stack); return;
      case 'UnaryExpression': case 'SpreadElement': case 'AwaitExpression': case 'YieldExpression': expr(node.argument, stack, node, 'argument'); return;
      case 'UpdateExpression': if (node.argument.type === 'Identifier') ref(node.argument, stack, { write: true, parent: node }); else expr(node.argument, stack, node); return;
      case 'BinaryExpression': case 'LogicalExpression': expr(node.left, stack, node); expr(node.right, stack, node); return;
      case 'AssignmentExpression': target(node.left, stack, node); expr(node.right, stack, node, 'right'); return;
      case 'ConditionalExpression': expr(node.test, stack, node); expr(node.consequent, stack, node); expr(node.alternate, stack, node); return;
      case 'CallExpression': case 'NewExpression': expr(node.callee, stack, node, 'callee'); for (const a of node.arguments) expr(a, stack, node, 'arguments'); return;
      case 'MemberExpression': expr(node.object, stack, node, 'object'); if (node.computed) expr(node.property, stack, node, 'property'); return;
      case 'ChainExpression': expr(node.expression, stack, node); return;
      case 'SequenceExpression': for (const e of node.expressions) expr(e, stack, node); return;
      case 'ParenthesizedExpression': expr(node.expression, stack, node); return;
      case 'ImportExpression': expr(node.source, stack, node); if (node.options) expr(node.options, stack, node); return;
      default: throw new Error('expression ' + node.type);
    }
  };
  const cls = (node, stack) => {
    const inner = stack.concat([mk(node, 'class', new Set(node.id ? [node.id.name] : []))]);
    if (node.superClass) expr(node.superClass, inner, node);
    for (const el of node.body.body) {
      if (el.type === 'StaticBlock') { const s2 = inner.concat([blockScope(el, el.body)]); varNames(el, s2[s2.length - 1].names, true); for (const s of el.body) stmt(s, s2); continue; }
      if (el.computed) expr(el.key, inner, el, 'key');
      if (el.value) expr(el.value, inner, el, 'value');
    }
  };
  const stmt = (node, stack) => {
    if (!node) return;
    switch (node.type) {
      case 'ExpressionStatement': expr(node.expression, stack, node, 'expression'); return;
      case 'VariableDeclaration': for (const d of node.declarations) { binding(d.id, stack); expr(d.init, stack, d, 'init'); } return;
      case 'FunctionDeclaration': fn(node, stack); return;
      case 'ClassDeclaration': cls(node, stack); return;
      case 'ReturnStatement': case 'ThrowStatement': expr(node.argument, stack, node, 'argument'); return;
      case 'IfStatement': expr(node.test, stack, node); stmt(node.consequent, stack); stmt(node.alternate, stack); return;
      case 'BlockStatement': { const inner = stack.concat([blockScope(node, node.body)]); for (const s of node.body) stmt(s, inner); return; }
      case 'ForStatement': {
        const names = new Set(); if (node.init && node.init.type === 'VariableDeclaration' && node.init.kind !== 'var') lexicalNames([node.init], names);
        const inner = stack.concat([mk(node, 'for', names)]);
        if (node.init) { if (node.init.type === 'VariableDeclaration') stmt(node.init, inner); else expr(node.init, inner, node); }
        expr(node.test, inner, node); expr(node.update, inner, node); stmt(node.body, inner); return;
      }
      case 'ForInStatement': case 'ForOfStatement': {
        const names = new Set(); if (node.left.type === 'VariableDeclaration' && node.left.kind !== 'var') lexicalNames([node.left], names);
        const inner = stack.concat([mk(node, 'for', names)]);
        if (node.left.type === 'VariableDeclaration') stmt(node.left, inner); else target(node.left, inner, node);
        expr(node.right, inner, node); stmt(node.body, inner); return;
      }
      case 'WhileStatement': case 'DoWhileStatement': expr(node.test, stack, node); stmt(node.body, stack); return;
      case 'TryStatement':
        stmt(node.block, stack);
        if (node.handler) {
          const inner = stack.concat([mk(node.handler, 'catch', new Set(node.handler.param ? patNames(node.handler.param) : []))]);
          binding(node.handler.param, inner);
          const b = inner.concat([blockScope(node.handler.body, node.handler.body.body)]);
          for (const s of node.handler.body.body) stmt(s, b);
        }
        stmt(node.finalizer, stack); return;
      case 'SwitchStatement': {
        expr(node.discriminant, stack, node);
        const names = new Set(); for (const c of node.cases) lexicalNames(c.consequent, names);
        const inner = stack.concat([mk(node, 'switch', names)]);
        for (const c of node.cases) { expr(c.test, inner, c); for (const s of c.consequent) stmt(s, inner); }
        return;
      }
      case 'LabeledStatement': stmt(node.body, stack); return;
      case 'BreakStatement': case 'ContinueStatement': case 'EmptyStatement': case 'DebuggerStatement': return;
      case 'ImportDeclaration': return;
      case 'ExportNamedDeclaration': if (node.declaration) stmt(node.declaration, stack); else if (!node.source) for (const s of node.specifiers) ref(s.local, stack, { write: false, parent: s, exported: true }); return;
      case 'ExportDefaultDeclaration': if (node.declaration.type === 'FunctionDeclaration' || node.declaration.type === 'ClassDeclaration') stmt(node.declaration, stack); else expr(node.declaration, stack, node); return;
      case 'ExportAllDeclaration': return;
      default: throw new Error('statement ' + node.type);
    }
  };
  const top = new Set(); lexicalNames(ast.body, top); varNames(ast, top, true);
  const program = [mk(ast, 'module', top)];
  for (const s of ast.body) stmt(s, program);
}

/** Every name declared anywhere in a file, in any scope. */
export function allDeclared(ast) {
  const names = new Set();
  references(ast, () => {});                       // (throws on a node it does not know, before we trust the walk)
  eachNode(ast, (n) => {
    if (n.type === 'VariableDeclarator') patNames(n.id).forEach((x) => names.add(x));
    else if (isFn(n)) { if (n.id) names.add(n.id.name); for (const p of n.params) patNames(p).forEach((x) => names.add(x)); }
    else if ((n.type === 'ClassDeclaration' || n.type === 'ClassExpression') && n.id) names.add(n.id.name);
    else if (n.type === 'ImportSpecifier' || n.type === 'ImportDefaultSpecifier' || n.type === 'ImportNamespaceSpecifier') names.add(n.local.name);
    else if (n.type === 'CatchClause' && n.param) patNames(n.param).forEach((x) => names.add(x));
  });
  return names;
}

// ─────────────────────────────────────────────────────────── edits ───────────────────────────────────────────────
/** Apply edits { a, b, text } (old offsets, none overlapping) to a text. Edits at one point keep their given order. */
export function applyEdits(code, list) {
  const sorted = list.map((e, i) => ({ ...e, i })).sort((x, y) => x.a - y.a || x.b - y.b || x.i - y.i);
  let out = '', at = 0;
  for (const e of sorted) {
    if (e.a < at) throw new Error(`edits overlap at ${e.a} (${e.kind || 'edit'})`);
    out += code.slice(at, e.a) + e.text;
    at = e.b;
  }
  return out + code.slice(at);
}
/** The first place two texts differ, with a little of each around it ('' when they are the same). */
export function firstDifference(a, b) {
  if (a === b) return '';
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const line = a.slice(0, i).split('\n').length;
  return `line ${line}, byte ${i}: ${JSON.stringify(a.slice(Math.max(0, i - 50), i + 60))} against ${JSON.stringify(b.slice(Math.max(0, i - 50), i + 60))}`;
}
export const lineOfOffset = (code, at) => code.slice(0, at).split('\n').length;
export const readText = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');

// ───────────────────────────────────────────────────── what page.js holds ─────────────────────────────────────────
/** A callee's text (`createPageLoop`, `pageFidelity.initTelemetry`); '' for anything else. */
export const calleeName = (c) => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed && c.property.type === 'Identifier' ? (calleeName(c.object) ? calleeName(c.object) + '.' + c.property.name : '') : '');
/** A bag: an object literal handed to one of the page's factories (a create* or install* call, or a part's initTelemetry). */
export const isBagCall = (name) => /^(?:create|install)[A-Z]/.test(name) || /\.initTelemetry$/.test(name);

/**
 * What a page module holds and hands out: its imports, its top-level `let`s (each declarator with its statement), its
 * bags in order, and every reference to a top-level binding, each with the bag it stands in (if any).
 */
export function readPage(code) {
  const ast = parse(code);
  const imports = new Map();                         // local name → source ('./page-loop.js')
  const importedAs = new Map();                      // local name → the name its file exports it by ('default', '*' for a namespace)
  const lets = new Map();                            // name → { name, stmt, decl, index, line, init }
  const topNames = new Map();                        // every top-level name → its kind ('let', 'const', 'function', 'class', 'import')
  let lastImport = null;
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration') {
      lastImport = node;
      for (const s of node.specifiers) {
        imports.set(s.local.name, node.source.value);
        importedAs.set(s.local.name, s.type === 'ImportDefaultSpecifier' ? 'default' : s.type === 'ImportNamespaceSpecifier' ? '*' : s.imported.type === 'Identifier' ? s.imported.name : String(s.imported.value));
        topNames.set(s.local.name, 'import');
      }
      continue;
    }
    const d = node.type === 'ExportNamedDeclaration' ? node.declaration : node;
    if (!d) continue;
    if (d.type === 'VariableDeclaration') {
      d.declarations.forEach((decl, index) => {
        for (const n of patNames(decl.id)) topNames.set(n, d.kind);
        if (d.kind === 'let' && decl.id.type === 'Identifier') lets.set(decl.id.name, { name: decl.id.name, stmt: d, decl, index, line: d.loc.start.line, init: decl.init });
      });
    } else if (d.type === 'FunctionDeclaration' && d.id) topNames.set(d.id.name, 'function');
    else if (d.type === 'ClassDeclaration' && d.id) topNames.set(d.id.name, 'class');
  }
  // a part made by a factory (`const pageFidelity = createPageFidelity({…})`): its methods' bags go to that file
  const madeBy = new Map();
  for (const node of ast.body) {
    if (node.type !== 'VariableDeclaration') continue;
    for (const d of node.declarations) if (d.id.type === 'Identifier' && d.init && d.init.type === 'CallExpression' && imports.has(calleeName(d.init.callee))) madeBy.set(d.id.name, imports.get(calleeName(d.init.callee)));
  }
  const bags = [];                                   // { callee, file, call, obj, line, ordinal, depth, receiver }
  eachNode(ast, (n, anc) => {
    if (n.type !== 'CallExpression') return;
    const callee = calleeName(n.callee);
    if (!isBagCall(callee) || callee === 'createPageState') return;
    for (const obj of n.arguments) if (obj.type === 'ObjectExpression') {
      const [head, method] = callee.split('.');
      const file = method ? madeBy.get(head) || `(${head})` : imports.get(callee) || '(page)';
      bags.push({ callee, file, receiver: method || callee, call: n, obj, line: n.loc.start.line, depth: anc.filter(isFn).length });
    }
  });
  bags.sort((x, y) => x.obj.start - y.obj.start);
  const seen = new Map();
  for (const b of bags) { const k = b.callee; seen.set(k, (seen.get(k) || 0) + 1); b.ordinal = seen.get(k); b.id = b.ordinal > 1 ? `${b.callee}#${b.ordinal}` : b.callee; }
  const bagOf = (at) => { let best = null; for (const b of bags) if (b.obj.start <= at && at < b.obj.end && (!best || b.obj.start > best.obj.start)) best = b; return best; };
  const refs = [];                                   // { node, name, top, write, shorthand, bag, parent }
  references(ast, ({ node, name, scope, write, shorthand, parent }) => {
    refs.push({ node, name, top: !!scope && scope.kind === 'module', write: !!write, shorthand: !!shorthand, parent, bag: bagOf(node.start) });
  });
  return { code, ast, imports, importedAs, lets, topNames, bags, refs, lastImport };
}

// ───────────────────────────────────────── the table of the page's state (spec-state §1) ──────────────────────────
// The fields in six records (68 at 791c7f8), split as in the trial (S/design/state-steps2/out/page-state.js) without
// its `parts`: the made objects stay `let`s handed by name. A new piece of state is one row here (and in
// src/page-state.js's PAGE once it exists); the tool refuses a page.js whose bags reach a `let` the table does not name,
// and says the remedy (tableRemedy). A new made object held in a `let` is a part, by §1's own reason: clocksView, since
// 504503a (Mon 14 Dec, `let pageLoop = null, clocksView = null;`, assigned by `clocksView = createClocksView({…})`, as
// pageLoop is by createPageLoop), the ninth (the third look's must M-1). A part need not be a let on an older tree
// (clocksView was a const at 791c7f8): nothing moves a part. No count of the table is pinned, here or in the test (the
// fifth look's must M5-1: the guard "68 fields and 9 parts", a bound of 77 and the test's 68s made a new let cost
// seven edits): a row is the whole of a new piece of state.
export const ROOT = 'page';
export const RECORDS = Object.freeze({
  view: Object.freeze(['m', 'feats', 'featAt', 'chartKind', 'uhpAngle', 'zoomAxis', 'riemannView', 'patZoom', 'home', 'gone', 'trip', 'moves', 'movedAt']),
  choice: Object.freeze(['sel', 'pv', 'active', 'printWant', 'marksHis', 'openCut', 'centreAt']),
  hand: Object.freeze(['glide', 'pendingSlide', 'slideUntil', 'slideRestTimer', 'probe', 'probedSlideId', 'goCaught', 'twisting', 'twistOff', 'zKeyHeld', 'inTick', 'lastPanAddrAt', 'lastWheelAt', 'lastInputAt', 'lastGestureTouch']),
  figure: Object.freeze(['L', 'now3', 'phases', 'phaseAt', 'layoutStale', 'eyeAt', 'eyeSeen', 'guestEye', 'guestFrame', 'guestFigure', 'guestOpaque3', 'cuffSet', 'zipSteps', 'addrQuiet']),
  layout: Object.freeze(['mainTab', 'decomposing', 'toy', 'toyAsked', 'addrLast', 'urlDebug']),
  pane: Object.freeze(['dirty2', 'dirty3', 'sc', 'scStale', 'scOnlyLines', 'scMoves', 'scKey', 'tagsSeeded', 'collar', 'collarFor', 'collarFast', 'sharpAnchor', 'cutInkCached', 'flagsSnap', 'knobsSnap']),
});
/** The parts: made objects, handed by name, never fields (a part could be read before it is made). */
export const PARTS = Object.freeze(['disc', 'fluid', 'pageLoop', 'about', 'zipView', 'unfView', 'catalogUI', 'bookWalks', 'clocksView', 'sigFieldCtrl', 'printMenuUI', 'surfaceViews', 'tcDialog', 'pathUI', 'centreUI', 'viewUI']);
export const FIELDS = Object.freeze(Object.entries(RECORDS).flatMap(([rec, names]) => names.map((name) => Object.freeze({ name, rec }))));
export const REC_OF = new Map(FIELDS.map((f) => [f.name, f.rec]));
const PART_SET = new Set(PARTS);
/** The ten page parts (§1) whose bags take `page`; the engines keep their narrow getters. */
export const PAGE_PARTS = Object.freeze(['page-loop.js', 'page-fidelity.js', 'play-controller.js', 'page-scene.js', 'page-api.js', 'page-ui-input.js', 'page-pane.js', 'page-views.js', 'page-cards.js', 'tc-ui.js']);
{
  // (a name twice is refused; how many there are is the table's own, and nothing here pins it)
  const seen = new Set();
  for (const f of FIELDS) { if (seen.has(f.name) || PART_SET.has(f.name)) throw new Error('the table names twice: ' + f.name); seen.add(f.name); }
  if (PART_SET.size !== PARTS.length) throw new Error('the table names a part twice');
}
const fieldPath = (name, root = ROOT) => `${root}.${REC_OF.get(name)}.${name}`;
/** A `page.<rec>.<field>` text with every field's prefix taken off. */
export const stripPrefixes = (s, root = ROOT) => s.replace(new RegExp(`\\b${root}\\.(${Object.keys(RECORDS).join('|')})\\.([A-Za-z_$][\\w$]*)\\b`, 'g'), (all, rec, f) => (REC_OF.get(f) === rec ? f : all));

/** The lets the bags reach: referenced anywhere inside an object literal handed to a factory (the façade is no bag). */
export function reachedLets(P) {
  const out = new Set();
  for (const r of P.refs) if (r.top && P.lets.has(r.name) && r.bag && r.bag.callee !== 'createPageState') out.add(r.name);
  return out;
}
/**
 * The table against a page.js: the fields that are not a top-level let (a mode refuses them: it moves each field's
 * let), the parts that are not one here (said, never refused: a part is not moved, and was a const on an older tree),
 * what the bags reach that the table does not name, and the fields no bag reaches now.
 */
export function tableAgainst(P) {
  const reached = reachedLets(P);
  const notLet = [...REC_OF.keys()].filter((n) => !P.lets.has(n));
  const partsNotLet = PARTS.filter((n) => !P.lets.has(n));
  const unnamed = [...reached].filter((n) => !REC_OF.has(n) && !PART_SET.has(n));
  const unreached = [...REC_OF.keys()].filter((n) => !reached.has(n));
  return { reached, notLet, partsNotLet, unnamed, unreached };
}

// ─────────────────────────────────── the tree's own tests, and the remedy each failure names ──────────────────────
/** The variable that asks test/state-move.test.js for its tests of today's tree, and the command that runs them. */
export const TREE_FLAG = 'ORBIFLOW_STATE_TREE';
export const TREE_ASK = `${TREE_FLAG}=1 node --test test/state-move.test.js`;
/** The one line each of those tests skips with, when it is not asked for. */
export const TREE_SKIP = `a test of today's tree, run only when asked (a state lane runs it first, on the main it branches from; a feature never meets it): ${TREE_ASK}`;
/** Where the table stands, by the name a state lane edits. */
export const TABLE_FILE = 'tools/lib/state-move.mjs';
/**
 * A call of a factory that makes a part (`clocksView = createClocksView({…})`, `fluid = createFluidLoop({…})`): a
 * create* call, the state's own aside. Not `new …`: `featAt = new Map()` is a field, a collection the page keeps.
 */
const isMaker = (n) => !!n && n.type === 'CallExpression' && /^create[A-Z]/.test(calleeName(n.callee).split('.').pop()) && calleeName(n.callee) !== 'createPageState';
/**
 * What a state lane does about the table where a tree test meets it: for each let the bags reach that the table does
 * not name, one line with its place, the bags that reach it, and the row (or the part) that is the whole of the
 * remedy; for each field of the table that is no top-level let of page.js, what its row becomes; then one line on what
 * follows (nothing else to edit: every count follows the table; then the census, once). The table's test, the façade,
 * the store and the reader each end their refusal with these lines. [] when the table holds.
 */
export function tableRemedy(P, t = tableAgainst(P)) {
  const lines = [];
  const kin = Object.entries(RECORDS).map(([rec, names]) => `${rec} (${names.slice(0, 3).join(', ')}, …)`).join(', ');
  for (const name of t.unnamed) {
    const l = P.lets.get(name);
    const bags = [...new Set(P.refs.filter((r) => r.top && r.name === name && r.bag && r.bag.callee !== 'createPageState').map((r) => r.bag.id))];
    // a made object: the let starts as one, or is assigned one anywhere in page.js
    const makes = [];
    if (l && isMaker(l.init)) makes.push(l.init);
    for (const r of P.refs) if (r.top && r.name === name && r.write && r.parent && r.parent.type === 'AssignmentExpression' && r.parent.left === r.node && isMaker(r.parent.right)) makes.push(r.parent.right);
    const made = makes[0] ? `${calleeName(makes[0].callee)}(…) at line ${makes[0].loc.start.line}` : null;
    const where = `${name} (src/page.js:${l ? l.line : '?'}, reached by the bag${bags.length > 1 ? 's' : ''} of ${bags.join(', ') || '?'})`;
    lines.push(made
      ? `${where}: a let the table does not name. It is assigned ${made}: a made object, so a part: add '${name}' to PARTS in ${TABLE_FILE} (as clocksView was). If it holds state instead, it is a row of a record of RECORDS there.`
      : `${where}: a let the table does not name. If it holds state, it is one row: add '${name}' to the record of RECORDS in ${TABLE_FILE} whose fields are its kin: ${kin}. If it holds a made object, add it to PARTS there instead.`);
  }
  for (const name of t.notLet) lines.push(`${name}: a field of the table (${REC_OF.get(name)}) that is no top-level let of page.js. If its let went, its row goes: take '${name}' out of RECORDS in ${TABLE_FILE}; if it is declared another way now, the table says what it is.`);
  if (lines.length) {
    const facade = findFacade(P);
    // (a let a bag reaches came with a key that hands it, so the census rose with it; a field once a row has its getter
    // counted besides. A field whose let went moves the census only if a bag handed it)
    const census = t.unnamed.length ? '(the census rose with the key that hands the let, and counts the getter of a new field once it is a row)' : 'if the census moved with it';
    lines.push(`That is the whole remedy: every count of the tool and of its test follows the table${facade ? '; with the façade made (F has landed), the same row in src/page-state.js\'s PAGE and its two accessors in the façade of src/page.js' : ''}. Then \`node tools/state-census.mjs --init\` ${census}, in the same commit: a state lane's first, before its own work. A feature never meets this (${TREE_FLAG}=1 asks for it).`);
  }
  return lines;
}

/** A literal initializer becomes its row's `init` (spec-state §3, S); anything computed stays an assignment. */
export function isLiteralInit(node, P) {
  if (!node) return true;                                              // `let x;`: its init is undefined
  const freeGlobal = (n) => n.type === 'Identifier' && ['Infinity', 'NaN', 'undefined'].includes(n.name) && !P.topNames.has(n.name);
  switch (node.type) {
    case 'Literal': return !node.regex;
    case 'TemplateLiteral': return node.expressions.length === 0;
    case 'Identifier': return freeGlobal(node) && node.name === 'undefined';
    case 'UnaryExpression': return (node.operator === '-' || node.operator === '+') && ((node.argument.type === 'Literal' && typeof node.argument.value === 'number') || freeGlobal(node.argument));
    case 'ArrayExpression': return node.elements.every((e) => e && e.type !== 'SpreadElement' && isLiteralInit(e, P));
    default: return false;
  }
}

/** The table's 68 rows as src/page-state.js's PAGE would hold them: { name, rec, from, init (a literal's text, or null
 * when computed), computed (its text) }, in the table's order. `table` prints them; `table --check` holds F's file. */
export function tableRows(P) {
  const t = tableAgainst(P);
  if (t.notLet.length) throw new Error(`table: not a top-level let of page.js: ${t.notLet.join(', ')}\n${tableRemedy(P, { ...t, unnamed: [] }).join('\n')}`);
  return FIELDS.map(({ name, rec }) => {
    const l = P.lets.get(name);
    const literal = isLiteralInit(l.init, P);
    return { name, rec, from: `src/page.js:${l.line}`, init: !l.init ? 'undefined' : literal ? P.code.slice(l.init.start, l.init.end) : null, computed: literal ? null : P.code.slice(l.init.start, l.init.end) };
  });
}

// the head that stands after the last import once the storage has moved (store), and the import the façade adds
export const PAGE_IMPORT = `import { createPageState } from './page-state.js';`;
export const HEAD_COMMENT = `// The page's state: six records built from one table (page-state.js), owned here and handed whole.`;

/** The façade, if page.js has one: the top-level `const page = createPageState({ get f() {…}, set f(v) {…}, … });`. */
export function findFacade(P, root = ROOT) {
  for (const node of P.ast.body) {
    if (node.type !== 'VariableDeclaration' || node.kind !== 'const' || node.declarations.length !== 1) continue;
    const d = node.declarations[0];
    if (d.id.type !== 'Identifier' || d.id.name !== root) continue;
    if (!d.init || d.init.type !== 'CallExpression' || calleeName(d.init.callee) !== 'createPageState') continue;
    const obj = d.init.arguments[0] && d.init.arguments[0].type === 'ObjectExpression' ? d.init.arguments[0] : null;
    return { stmt: node, obj, a: node.start, b: node.end };
  }
  return null;
}

/** Where a statement's block of leading comments begins (comments right above it, no blank line between). */
function leadingStart(code, at) {
  let i = code.lastIndexOf('\n', at - 1) + 1;                         // the start of the statement's line
  for (;;) {
    const prevEnd = i - 1;                                             // the '\n' that ends the line above
    if (prevEnd < 0) return i;
    const prevStart = code.lastIndexOf('\n', prevEnd - 1) + 1;
    const line = code.slice(prevStart, prevEnd).trim();
    if (line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) { i = prevStart; continue; }
    return i;
  }
}

// ──────────────────────────────────────────────── mode `store` (spec-state §3, wave 4) ────────────────────────────
/**
 * The references to a field that may run before its `let` has (spec-state §6, risk 1: a `let` threw there, and the
 * throw may be caught; after S a field gives its init and the code goes on). Two ways in:
 *   * lexical: inside a top-level statement that begins above the let (in a closure; or not, and then it runs at load);
 *   * reached: inside a top-level function declaration that stands below the let (one above it is lexical already)
 *     and is named, directly or through other function declarations, by a statement above the let: a declaration is
 *     hoisted, so it can be called from above its own line. A name counts wherever it stands in the statement (a call,
 *     a handler handed out, a value kept), so the list is everything that could run early, not what does.
 * (A const, a class or a let below the let cannot run before it: its own line comes after.) The façade (F) is no
 * statement of the page's own reads: its accessors go with S. It is reached through `page`: where a statement above a
 * field's let hands or reads `page` (a bag that takes it), a part can read the field through the façade before its let
 * has run, and the field's getter is listed so. Returns { lexical, reached, list }: list holds each as text,
 * `toy@808 (in syncOpen, which line 303 reaches: stage → choose → syncOpen)`, lexical first, each in the order of the page.
 */
export function readsBeforeLet(P, { fields = [...REC_OF.keys()], root = ROOT } = {}) {
  const facade = findFacade(P, root);
  const topStmtOf = (n) => P.ast.body.find((s) => s.start <= n.start && n.end <= s.end);
  const fnRanges = [];
  eachNode(P.ast, (n) => { if (isFn(n)) fnRanges.push([n.start, n.end]); });
  const inClosure = (n) => fnRanges.some(([a, b]) => a <= n.start && n.end <= b);
  const decls = new Map();                                     // a top-level function declaration's name → its statement
  for (const s of P.ast.body) {
    const d = s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' ? s.declaration : s;
    if (d && d.type === 'FunctionDeclaration' && d.id) decls.set(d.id.name, s);
  }
  const refsIn = new Map();                                    // a top-level statement → the module's names it references, in order
  for (const r of P.refs) {
    if (!r.top) continue;
    const t = topStmtOf(r.node);
    if (!refsIn.has(t)) refsIn.set(t, []);
    refsIn.get(t).push(r);
  }
  // what a statement names that can run its code: a function declaration, or `page` (the façade's accessors)
  const named = (stmt) => {
    const out = [];
    if (facade && stmt === facade.stmt) return out;
    for (const r of refsIn.get(stmt) || []) if ((decls.has(r.name) || (facade && r.name === root)) && !out.includes(r.name)) out.push(r.name);
    return out;
  };
  const lexical = [], reached = [];
  const wanted = new Set(fields);
  for (const l of [...P.lets.values()].sort((x, y) => x.stmt.start - y.stmt.start || x.index - y.index)) {
    if (!wanted.has(l.name)) continue;
    const at = l.stmt.start;
    const above = P.ast.body.filter((s) => s.start < at && !(facade && s === facade.stmt));
    for (const s of above) for (const r of refsIn.get(s) || []) if (r.name === l.name) lexical.push({ name: l.name, line: r.node.loc.start.line, at: r.node.start, text: `${l.name}@${r.node.loc.start.line}${inClosure(r.node) ? '' : ' (not in a closure)'}` });
    // the function declarations the statements above name, through each other, breadth first: each with how it is reached
    const how = new Map(), queue = [];
    for (const s of above) for (const g of named(s)) if (!how.has(g)) { how.set(g, { from: s.loc.start.line, path: [g] }); queue.push(g); }
    while (queue.length) {
      const g = queue.shift();
      if (g === root) continue;                              // (the façade names nothing that runs)
      for (const h of named(decls.get(g))) if (!how.has(h)) { how.set(h, { from: how.get(g).from, path: [...how.get(g).path, h] }); queue.push(h); }
    }
    for (const [g, w] of how) {
      if (g === root) {
        // the façade made above the let and handed out above it: the field's getter can run before its let
        if (facade.a >= at) continue;
        const r = (refsIn.get(facade.stmt) || []).find((x) => x.name === l.name);
        if (r) reached.push({ name: l.name, line: r.node.loc.start.line, at: r.node.start, text: `${l.name}@${r.node.loc.start.line} (the façade's accessor, which line ${w.from} reaches: ${w.path.join(' → ')})` });
        continue;
      }
      const d = decls.get(g);
      if (d.start < at) continue;
      for (const r of refsIn.get(d) || []) if (r.name === l.name) reached.push({ name: l.name, line: r.node.loc.start.line, at: r.node.start, text: `${l.name}@${r.node.loc.start.line} (in ${g}, which line ${w.from} reaches: ${w.path.join(' → ')})` });
    }
  }
  // (in the page's order; two references of one field on one line, reached one way, are one line to read)
  const byPlace = (x, y) => x.at - y.at || (x.text < y.text ? -1 : 1);
  const once = (xs) => { const seen = new Set(); return xs.sort(byPlace).filter((x) => (seen.has(x.text) ? false : seen.add(x.text))); };
  const lex = once(lexical), rch = once(reached);
  return { lexical: lex, reached: rch, list: [...lex, ...rch].map((x) => x.text) };
}

/**
 * The storage moves: each field's `let` goes (a literal initializer becomes its row's `init`; a computed one stays an
 * assignment where it stood), every reference to it becomes `page.<rec>.<field>`, the façade goes, and
 * `const page = createPageState();` stands after the imports (before any top-level line can read a field). The parts
 * and the lets no bag reaches stay as they are.
 * Returns { code, edits, rows, stats, tdz, calls }; edits carry `kind`: ref, short, decl, head, facade. tdz: the
 * references that may run before their field's let has (readsBeforeLet), lexical and reached, for S to read.
 */
export function moveStore(code, { root = ROOT } = {}) {
  const P = readPage(code);
  const t = tableAgainst(P);
  if (t.notLet.length) throw new Error(`store: not a top-level let of page.js: ${t.notLet.join(', ')}\n${tableRemedy(P, { ...t, unnamed: [] }).join('\n')}`);
  const facade = findFacade(P, root);
  const declaredAnywhere = allDeclared(P.ast);
  if (!facade && declaredAnywhere.has(root)) throw new Error(`store: "${root}" is declared in page.js already, and is not the façade`);
  if (facade) {
    let n = 0;
    eachNode(P.ast, (x) => { if ((x.type === 'VariableDeclarator' && patNames(x.id).includes(root)) || (isFn(x) && x.params.some((p) => patNames(p).includes(root)))) n++; });
    if (n !== 1) throw new Error(`store: "${root}" is declared ${n} times in page.js; only the façade may declare it`);
  }
  const inFacade = (n) => !!facade && n.start >= facade.a && n.end <= facade.b;
  const edits = [], stats = { refs: 0, writes: 0, shorthand: 0, byRec: {}, byName: {} }, calls = [];
  const early = readsBeforeLet(P, { root });
  for (const r of P.refs) {
    if (!r.top || !REC_OF.has(r.name) || inFacade(r.node)) continue;
    if (r.parent && (r.parent.type === 'ExportSpecifier')) throw new Error(`store: ${r.name} is exported (line ${r.node.loc.start.line})`);
    const to = fieldPath(r.name, root);
    stats.refs++; if (r.write) stats.writes++;
    stats.byRec[REC_OF.get(r.name)] = (stats.byRec[REC_OF.get(r.name)] || 0) + 1;
    stats.byName[r.name] = (stats.byName[r.name] || 0) + 1;
    if (r.parent && (r.parent.type === 'CallExpression' || r.parent.type === 'NewExpression') && r.parent.callee === r.node) calls.push(`${r.name}@${r.node.loc.start.line}`);
    if (r.parent && r.parent.type === 'TaggedTemplateExpression' && r.parent.tag === r.node) calls.push(`${r.name}@${r.node.loc.start.line}`);
    if (r.shorthand) { stats.shorthand++; edits.push({ a: r.node.start, b: r.node.end, text: `${r.name}: ${to}`, kind: 'short' }); }
    else edits.push({ a: r.node.start, b: r.node.end, text: to, kind: 'ref' });
  }
  // the declarations: each let statement that holds a field is written again around the initializers it keeps
  const rows = [];
  const byStmt = new Map();
  for (const l of P.lets.values()) { if (!byStmt.has(l.stmt)) byStmt.set(l.stmt, []); byStmt.get(l.stmt).push(l); }
  for (const [stmt, ls] of byStmt) {
    if (!ls.some((l) => REC_OF.has(l.name))) continue;
    if (ls.length !== stmt.declarations.length) throw new Error(`store: the let at line ${stmt.loc.start.line} takes a pattern apart beside a field`);
    const pieces = ls.map((l) => {
      if (!REC_OF.has(l.name)) return { l, kind: 'keep' };
      const literal = isLiteralInit(l.init, P);
      rows.push({ name: l.name, rec: REC_OF.get(l.name), line: l.line, init: !l.init ? 'undefined' : literal ? code.slice(l.init.start, l.init.end) : null, computed: literal ? null : code.slice(l.init.start, l.init.end) });
      return { l, kind: literal ? 'drop' : 'assign' };
    });
    const shown = pieces.filter((p) => p.kind !== 'drop');
    if (!shown.length) {                                               // the whole statement goes, and its line if it held nothing else
      const lineStart = code.lastIndexOf('\n', stmt.start - 1) + 1;
      const lineEnd = code.indexOf('\n', stmt.end);
      const before = code.slice(lineStart, stmt.start), after = code.slice(stmt.end, lineEnd < 0 ? code.length : lineEnd);
      if (!before.trim() && !after.trim()) edits.push({ a: lineStart, b: lineEnd < 0 ? code.length : lineEnd + 1, text: '', kind: 'decl' });
      else edits.push({ a: stmt.start, b: stmt.end, text: '', kind: 'decl' });
      continue;
    }
    // the text between the initializers that stay (each keeps its own edits inside it)
    const texts = [''];
    let prev = null;
    shown.forEach((p, i) => {
      const { l } = p;
      let s = '';
      if (p.kind === 'keep') s += (i === 0 ? 'let ' : prev.kind === 'keep' ? ', ' : ' let ') + l.name;
      else s += (i === 0 ? '' : prev.kind === 'keep' ? '; ' : ' ') + fieldPath(l.name, root);
      texts[texts.length - 1] += s;
      if (l.decl.init) { texts[texts.length - 1] += code.slice(l.decl.id.end, l.decl.init.start); texts.push(''); }
      if (p.kind === 'assign') texts[texts.length - 1] += ';';
      prev = p;
    });
    if (prev.kind === 'keep') texts[texts.length - 1] += ';';
    const holes = shown.filter((p) => p.l.decl.init).map((p) => p.l.decl.init);
    const tail = code.slice(stmt.declarations[stmt.declarations.length - 1].end, stmt.end);
    if (tail.trim() !== ';') throw new Error(`store: the let at line ${stmt.loc.start.line} does not end in its own semicolon`);
    let cur = stmt.start;
    holes.forEach((h, k) => { edits.push({ a: cur, b: h.start, text: texts[k], kind: 'decl' }); cur = h.end; });
    edits.push({ a: cur, b: stmt.end, text: texts[texts.length - 1], kind: 'decl' });
  }
  // the head; the façade goes
  if (!P.lastImport) throw new Error('store: page.js has no import to stand after');
  const hasImport = P.imports.get('createPageState') === './page-state.js';
  const head = `${hasImport ? '' : '\n' + PAGE_IMPORT}\n\n${HEAD_COMMENT}\nconst ${root} = createPageState();`;
  edits.push({ a: P.lastImport.end, b: P.lastImport.end, text: head, kind: 'head' });
  if (facade) {
    const a = leadingStart(code, facade.a);
    let b = facade.b;
    if (code[b] === '\n') b++;
    if (code.slice(b, b + 1) === '\n' && code.slice(a - 2, a) === '\n\n') b++;      // and the blank line the façade added
    edits.push({ a, b, text: '', kind: 'facade' });
  }
  rows.sort((x, y) => FIELDS.findIndex((f) => f.name === x.name) - FIELDS.findIndex((f) => f.name === y.name));
  const out = applyEdits(code, edits);
  return { code: out, edits, rows, stats, tdz: early.list, tdzLexical: early.lexical.length, tdzReached: early.reached.length, calls, moved: rows.length, table: t, facade: !!facade };
}

// ────────────────────────────────────────────────── the proofs of a move ──────────────────────────────────────────
/** Every `page.<rec>.<field>` of the table (its `page` a binding, not free), each as an edit back to `<field>`. */
export function fieldChains(code, root = ROOT) {
  const ast = parse(code);
  const bound = new Set();
  references(ast, ({ node, name, scope }) => { if (name === root && scope) bound.add(node); });
  const chains = [];
  eachNode(ast, (n) => {
    if (n.type !== 'MemberExpression' || n.computed || n.optional || n.property.type !== 'Identifier') return;
    const o = n.object;
    if (o.type !== 'MemberExpression' || o.computed || o.optional || o.property.type !== 'Identifier' || o.object.type !== 'Identifier') return;
    if (!bound.has(o.object) || REC_OF.get(n.property.name) !== o.property.name) return;
    chains.push({ a: n.start, b: n.end, text: n.property.name, kind: 'collapse', node: n });
  });
  return { ast, chains };
}

/** The base's text again from a moved text: each edit's text, where the move put it, back to what it replaced. */
export function invertEdits(text, base, edits) {
  const sorted = edits.map((e, i) => ({ ...e, i })).sort((x, y) => x.a - y.a || x.b - y.b || x.i - y.i);
  let out = '', at = 0, shift = 0;
  for (const e of sorted) {
    const ta = e.a + shift;
    if (ta < at || text.slice(ta, ta + e.text.length) !== e.text) return null;
    out += text.slice(at, ta) + base.slice(e.a, e.b);
    at = ta + e.text.length;
    shift += e.text.length - (e.b - e.a);
  }
  return out + text.slice(at);
}

/**
 * Every `page.<rec>.<field>` of the table found by its form alone, with no resolver: the store's output declares `page`
 * once, at the top (moveStore refuses a page.js that declares it anywhere else), so each such chain is a field's.
 */
function chainsByForm(ast, root = ROOT) {
  const chains = [];
  eachNode(ast, (n) => {
    if (n.type !== 'MemberExpression' || n.computed || n.optional || n.property.type !== 'Identifier') return;
    const o = n.object;
    if (o.type !== 'MemberExpression' || o.computed || o.optional || o.property.type !== 'Identifier' || o.object.type !== 'Identifier' || o.object.name !== root) return;
    if (REC_OF.get(n.property.name) === o.property.name) chains.push({ a: n.start, b: n.end, text: n.property.name });
  });
  return chains;
}

/** The esbuild to ask: the platform's own binary where npm put it (not the node shim, which `--ignore-scripts` leaves). */
async function esbuildBinary() {
  let bin = null;
  try { const { findEsbuildBin } = await import('./esbuild.mjs'); bin = findEsbuildBin(); } catch { bin = null; }
  if (!bin) return null;
  const m = /^(.*[\\/]node_modules)[\\/]\.bin[\\/]esbuild$/.exec(bin);
  if (m) {
    const native = path.join(m[1], '@esbuild', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'esbuild.exe' : 'esbuild');
    if (fs.existsSync(native)) return native;
  }
  return bin;
}
export const WITNESS_TIMEOUT_MS = 120000;

/**
 * esbuild's renamer over one text (`--minify-identifiers`, one module, nothing bundled): every binding takes a name of
 * esbuild's own making, never a free one's. The text goes in a file, not on stdin (a pipe that once stood still under
 * load), with a time limit. Returns { stdout } or { why }.
 */
async function runEsbuild(bin, input, timeoutMs) {
  const os = await import('node:os');
  const { spawnSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'state-move-witness-'));
  let r;
  try {
    const file = path.join(dir, 'page.js');
    fs.writeFileSync(file, input);
    r = spawnSync(bin, [file, '--minify-identifiers', '--format=esm', '--log-level=error'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], timeout: timeoutMs, killSignal: 'SIGKILL' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  if (r.error && r.error.code === 'ETIMEDOUT') return { why: `esbuild did not answer in ${timeoutMs / 1000} s` };
  if (r.status !== 0) return { why: 'esbuild failed: ' + String(r.stderr || (r.error && r.error.message) || '').slice(0, 300) };
  return { stdout: r.stdout };
}

/**
 * The second witness, which does not use this file's resolver, both ways: esbuild's renamer (its own scopes). Each
 * field's chain in the moved text goes back to its bare name; a field's `let` is gone, so where the move made a chain
 * the name is then free, and a local of the field's name stays bound. Every identifier of a field's name under four
 * letters (esbuild's own names are that short) first takes a long alias the text does not hold, everywhere it stands,
 * which keeps every binding as it was. esbuild renames every binding and never a free name, so in its output each
 * field's free references are exactly as many as its chains: more, and the move left a reference as it was (under);
 * fewer, and it made a local's use a field (over). (An under and an over of one field would cancel: the counts are
 * by field, not by place.) The text goes to esbuild in a file, not on its stdin (a pipe that once stood still under
 * load), with a time limit. Returns { ran, installed, why, fields, chains, aliased, differ: [{ name, chains, free }],
 * under, over } (installed: an esbuild was found to ask, whether or not it answered).
 */
export async function esbuildWitness(code, { root = ROOT, timeoutMs = WITNESS_TIMEOUT_MS } = {}) {
  const res = { ran: false, installed: false, why: '', fields: 0, chains: 0, aliased: [], differ: [], under: [], over: [] };
  const bin = await esbuildBinary();
  if (!bin) { res.why = 'no esbuild here (a devDependency: npm install --ignore-scripts --no-package-lock)'; return res; }
  res.installed = true;
  const chains = chainsByForm(parse(code), root);
  const want = new Map();
  for (const c of chains) want.set(c.text, (want.get(c.text) || 0) + 1);
  const collapsed = applyEdits(code, chains);
  // the short names' aliases, each one the text does not hold
  const alias = new Map();
  for (const { name } of FIELDS) if (name.length < 4) {
    let a = `$stateMoveField_${name}$`;
    while (collapsed.includes(a)) a = '$' + a;
    alias.set(name, a);
  }
  const renames = [];
  eachNode(parse(collapsed), (n) => { if (n.type === 'Identifier' && alias.has(n.name)) renames.push({ a: n.start, b: n.end, text: alias.get(n.name) }); });
  const seenAt = new Set();
  const input = applyEdits(collapsed, renames.filter((e) => (seenAt.has(e.a) ? false : seenAt.add(e.a))));
  const r = await runEsbuild(bin, input, timeoutMs);
  if (r.why) { res.why = r.why; return res; }
  // in esbuild's output every binding has a name of its own making, never one a free reference holds: each identifier
  // the walk visits with a field's name (or its alias) is a free reference, read or written
  const free = new Map();
  const back = new Map([...alias].map(([n, a]) => [a, n]));
  eachNode(parse(r.stdout), (n) => {
    if (n.type !== 'Identifier') return;
    const name = back.get(n.name) || (REC_OF.has(n.name) && !alias.has(n.name) ? n.name : null);
    if (name) free.set(name, (free.get(name) || 0) + 1);
  });
  res.ran = true;
  res.fields = want.size;
  res.chains = chains.length;
  res.aliased = [...alias.keys()];
  for (const { name } of FIELDS) {
    const c = want.get(name) || 0, f = free.get(name) || 0;
    if (c === f) continue;
    res.differ.push({ name, chains: c, free: f });
    (f > c ? res.under : res.over).push(name);
  }
  return res;
}

/** The value of a literal initializer's text (the forms isLiteralInit takes: a literal, a template with no holes,
 * undefined, + or - of a number, Infinity, NaN or undefined, and arrays of these). */
export function literalValue(text) {
  if (PARSER_MISSING) throw new Error(PARSER_MISSING);
  const ev = (n) => {
    switch (n.type) {
      case 'Literal': if (n.regex) break; return n.value;
      case 'TemplateLiteral': if (n.expressions.length) break; return n.quasis[0].value.cooked;
      case 'Identifier': if (n.name === 'undefined') return undefined; if (n.name === 'Infinity') return Infinity; if (n.name === 'NaN') return NaN; break;
      case 'UnaryExpression': if (n.operator === '-') return -ev(n.argument); if (n.operator === '+') return +ev(n.argument); break;
      case 'ArrayExpression': if (n.elements.every((e) => e && e.type !== 'SpreadElement')) return n.elements.map(ev); break;
      default: break;
    }
    throw new Error(`not a literal initializer: ${text}`);
  };
  const node = acorn.parseExpressionAt(text, 0, { ecmaVersion: 'latest' });
  if (node.end !== text.length) throw new Error(`not a literal initializer: ${text}`);
  return ev(node);
}
/** Two values the same, as a field holds them: Object.is, and arrays element by element. */
export const sameValue = (a, b) => (Array.isArray(a) ? Array.isArray(b) && a.length === b.length && a.every((x, i) => sameValue(x, b[i])) : Object.is(a, b));
const showValue = (v) => (v === undefined ? 'undefined' : Object.is(v, -0) ? '-0' : typeof v === 'number' && !Number.isFinite(v) ? String(v) : Array.isArray(v) ? `[${v.map(showValue).join(', ')}]` : JSON.stringify(v));

/**
 * The rows of the page's state against src/page-state.js (the second review's must M-b): after S a field starts as its
 * row's init, where page.js's let started as its initializer, so a row that does not hold that initializer changes what
 * the page does from its first frame. rows: the store's (or the table's), { name, rec, init: the literal's text, or
 * null when computed, computed }. mod: pageStateModule's. Held: every field a row of its record and no row the table
 * lacks; a literal initializer's value is its row's init (arrays element by element); a computed one's row has init
 * undefined (the table's word: it stays an assignment where it stood, and a read before it gets the row's init); and
 * createPageState(), handed no façade, gives each field that value in a field the page can write (an array a fresh one
 * it can grow: not the row's own, not frozen). Returns { held, differ: [text], rows }.
 */
export function rowsAgainstPageState(rows, mod) {
  const differ = [];
  if (!mod || !mod.PAGE || typeof mod.PAGE !== 'object') return { held: false, differ: ['src/page-state.js exports no PAGE'], rows: 0 };
  for (const x of tableAgainstPageState(new Map(Object.entries(mod.PAGE).map(([name, row]) => [name, row && row.rec])))) differ.push(x);
  const want = new Map();
  for (const r of rows) {
    const row = mod.PAGE[r.name];
    if (!row || typeof row !== 'object') continue;                     // (said above: no row of its record)
    const value = r.computed === null ? literalValue(r.init) : undefined;
    want.set(r.name, { rec: r.rec, value });
    if (!('init' in row)) differ.push(`${r.name}: its row has no init (${r.computed === null ? `page.js's let starts it as ${r.init}` : 'a computed initializer: undefined'})`);
    else if (!sameValue(row.init, value)) differ.push(`${r.name}: its row's init is ${showValue(row.init)}, ${r.computed === null ? `page.js's let starts it as ${r.init}` : `and its initializer is computed (${r.computed}), which stays an assignment where it stood: the row's init is undefined`}`);
  }
  if (typeof mod.createPageState !== 'function') differ.push('src/page-state.js exports no createPageState');
  else {
    let made = null;
    try { made = mod.createPageState(); } catch (e) { differ.push(`createPageState() threw: ${e && e.message}`); }
    if (made) {
      const again = (() => { try { return mod.createPageState(); } catch { return null; } })();
      for (const [name, { rec, value }] of want) {
        const record = made[rec];
        if (!record || typeof record !== 'object') { differ.push(`createPageState().${rec}: no record`); continue; }
        const d = Object.getOwnPropertyDescriptor(record, name);
        if (!d) { differ.push(`createPageState().${rec}.${name}: no such field`); continue; }
        const now = 'value' in d ? d.value : d.get ? d.get.call(record) : undefined;
        if (!sameValue(now, value)) differ.push(`createPageState().${rec}.${name} starts as ${showValue(now)}, not ${showValue(value)}`);
        if (!('value' in d ? d.writable : !!d.set)) differ.push(`createPageState().${rec}.${name}: the page cannot write it`);
        if (Array.isArray(now)) {
          if (!Object.isExtensible(now) || Object.isFrozen(now)) differ.push(`createPageState().${rec}.${name}: an array the page cannot grow or write (a let's array literal could be)`);
          if (now === mod.PAGE[name].init) differ.push(`createPageState().${rec}.${name}: its row's own array, which a write would change for every state made after`);
          else if (again && again[rec] && again[rec][name] === now) differ.push(`createPageState().${rec}.${name}: one array for every state made, where each let made its own`);
        }
      }
    }
  }
  return { held: true, differ, rows: want.size };
}

/**
 * What a moved page.js is held to (store): it parses; un-moving it (each field's chain back to its name, then each
 * structural edit back to what it replaced) gives the base's text; no field's name is left free, and none is a
 * top-level binding still; its chains are as many as the base's references; and esbuild's renamer agrees, field by
 * field, both ways (esbuildWitness). Those before the witness are one-way: each collapses a chain back to its name,
 * so a local's use made a field collapses back too, and only the witness sees it. So when it is asked (`witness`, the
 * default) and cannot run, the proofs do not pass. And where the tree has its src/page-state.js (`pageState`, from
 * pageStateModule: null before F), each field's row holds what its let started as (rowsAgainstPageState).
 */
export async function proveStore(baseCode, newCode, move, { root = ROOT, witness = true, witnessTimeoutMs = WITNESS_TIMEOUT_MS, pageState } = {}) {
  // (a computed initializer stays an assignment, `page.<rec>.<field> = …;`: one chain more than the base's references)
  const expectedChains = move.stats.refs + move.rows.filter((r) => r.computed !== null).length;
  const res = { parses: false, identity: false, unmoved: false, firstDifference: '', left: [], stillLets: [], chains: 0, expectedChains, witness: null,
    rows: pageState ? rowsAgainstPageState(move.rows, pageState) : { held: false, differ: [], rows: 0, why: pageState === null ? 'no src/page-state.js in the tree (before F)' : 'not asked' } };
  let ast, chains;
  try { ({ ast, chains } = fieldChains(newCode, root)); res.parses = true; } catch (e) { res.parseError = e.message; res.ok = false; return res; }
  const T1 = applyEdits(newCode, chains);
  const structural = move.edits.filter((e) => e.kind !== 'ref').map((e) => ({ a: e.a, b: e.b, kind: e.kind, text: stripPrefixes(e.text, root) }));
  const T0 = applyEdits(baseCode, structural);
  res.identity = T1 === T0;
  if (!res.identity) res.firstDifference = firstDifference(T0, T1);
  res.unmoved = invertEdits(T1, baseCode, structural) === baseCode;
  references(ast, ({ node, name, scope }) => {
    if (!REC_OF.has(name)) return;
    if (!scope) res.left.push(`${name}@${node.loc.start.line}`);
    else if (scope.kind === 'module') res.stillLets.push(`${name}@${node.loc.start.line}`);
  });
  res.chains = chains.length;
  if (witness) res.witness = await esbuildWitness(newCode, { root, timeoutMs: witnessTimeoutMs });
  res.ok = res.parses && res.identity && res.unmoved && !res.left.length && !res.stillLets.length && res.chains === res.expectedChains
    && (!witness || (res.witness.ran && !res.witness.differ.length)) && !res.rows.differ.length;
  return res;
}

/** `store --check`: the tree's page.js is the move of the base's, byte for byte, and its own text passes the proofs. */
export async function checkStore(baseCode, treeCode, opts = {}) {
  const move = moveStore(baseCode, opts);
  const same = move.code === treeCode;
  const proofs = await proveStore(baseCode, treeCode, move, opts);
  return { ok: same && proofs.ok, same, firstDifference: same ? '' : firstDifference(move.code, treeCode), proofs, move };
}

// ──────────────────────────────────────────────────── mode `pins` ─────────────────────────────────────────────────
/**
 * Where a pin can stand: every test, and the browser checks (tools/check.mjs and its sections' folder). The tool's
 * command line lists them (tools/state-move.mjs); this file reads only the files it is handed, so that what imports
 * it is no folder scanner to the selector of tests. Not the mover's own test, whose made-up page is written in lines
 * page.js also holds: it reads page.js, and pins none of them.
 */
export const PIN_FOLDERS = Object.freeze(['test', 'tools/check']);
export const NOT_PINS = Object.freeze(['test/state-move.test.js']);
export const isPinFile = (rel) => /\.(?:js|mjs|cjs)$/.test(rel) && !NOT_PINS.includes(rel)
  && (rel === 'tools/check.mjs' || PIN_FOLDERS.some((d) => rel.startsWith(d + '/')));

/**
 * The string, template and regular-expression literals of a file, eight characters or more. null: it does not parse.
 * A template counts whole, when it has no hole: a piece of a template with holes is a fragment of a text the test
 * builds at run time, which this tool cannot know, so its standing in a source file says nothing of what the test
 * compares. (On 7fe34ba the pin files hold 1,612 such pieces, nearly all words of a message, " is not ", " against ";
 * and test/page-tape.test.js's `; }, set `, a piece of the façade text it writes into a copy of its own, held on
 * page.js after F and not after S: a pin with no rename, which stopped the store at S.)
 */
export function literalsOf(code) {
  let ast;
  try { ast = parse(code); } catch { try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true, allowReturnOutsideFunction: true }); } catch { return null; } }
  const out = [];
  eachNode(ast, (n, anc) => {
    if (n.type === 'Literal' && n.regex) {
      let re = null;
      try { re = new RegExp(n.regex.pattern, n.regex.flags.replace(/[gy]/g, '')); } catch { re = null; }
      if (re) out.push({ kind: 'regex', re, pattern: n.regex.pattern, flags: n.regex.flags, line: n.loc.start.line, a: n.start, b: n.end, raw: n.raw });
    } else if (n.type === 'Literal' && typeof n.value === 'string' && n.value.length >= 8) out.push({ kind: 'string', s: n.value, line: n.loc.start.line, a: n.start, b: n.end, raw: n.raw });
    else if (n.type === 'TemplateElement' && n.value.cooked && n.value.cooked.length >= 8 && anc[anc.length - 2].expressions.length === 0) out.push({ kind: 'template', s: n.value.cooked, line: n.loc.start.line, a: n.start, b: n.end, raw: n.value.raw });
  });
  return out.sort((x, y) => x.a - y.a);
}

/** The text a range of the old text becomes under a move's edits (null if an edit crosses its ends). */
function movedRange(edits, a, b, old) {
  const inside = [];
  for (const e of edits) {
    if (e.b <= a || e.a >= b) { if (!(e.a === e.b && e.a > a && e.a < b)) continue; }
    if (e.a < a || e.b > b) return null;
    inside.push({ ...e, a: e.a - a, b: e.b - a });
  }
  return { text: applyEdits(old.slice(a, b), inside), inside };
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/**
 * The rename a pin takes: the same move made on the literal. A string's text is found in the old file and moved with
 * it (its raw text must hold no escape, so that nothing but the rename changes in the test); a pattern's match is
 * found, each name the move rewrote inside it is renamed in the pattern where it stands as a whole word, as often as
 * the match holds it, and the new pattern must hold on the new text and strip back to the old one.
 */
function renamePin(pin, old, now, edits, root) {
  if (pin.kind === 'regex') {
    const m = pin.re.exec(old);
    if (!m) return { suggestion: null, why: 'its match is not found again' };
    const r = movedRange(edits, m.index, m.index + m[0].length, old);
    if (!r) return { suggestion: null, why: 'an edit crosses the ends of its match' };
    // a shorthand `{ x }` became `{ x: page.rec.x }`: not a rename a pattern can take by itself
    if (r.inside.some((e) => e.kind === 'short')) return { suggestion: null, why: 'its match holds a shorthand property written out' };
    if (r.inside.some((e) => e.kind === 'drop')) return { suggestion: null, why: 'its match holds a key that leaves its bag' };
    // each text an edit replaced inside the match, as often as it stands there, must stand as often in the pattern
    // (escaped as a pattern writes it; a name as a whole word), and is renamed there
    const groups = new Map();
    for (const e of r.inside) {
      const was = old.slice(e.a + m.index, e.b + m.index);
      if (!was) return { suggestion: null, why: 'its match holds an insertion' };
      const g = groups.get(was);
      if (g && g.text !== e.text) return { suggestion: null, why: `${was} becomes two texts inside its match` };
      groups.set(was, { text: e.text, count: (g ? g.count : 0) + 1 });
    }
    let src = pin.pattern;
    for (const [was, { text, count }] of groups) {
      const word = /^[A-Za-z_$][\w$]*$/.test(was);
      const find = new RegExp(word ? `(?<![\\\\\\w$.])${escapeRe(was)}(?![\\w$])` : escapeRe(escapeRe(was)), 'g');
      const hits = src.match(find) || [];
      if (hits.length !== count) return { suggestion: null, why: `${was} stands ${hits.length} times in the pattern, ${count} times in its match` };
      const into = escapeRe(text);
      src = src.replace(find, () => into);
    }
    let re;
    try { re = new RegExp(src, pin.flags.replace(/[gy]/g, '')); } catch (e) { return { suggestion: null, why: 'the renamed pattern does not compile' }; }
    if (!re.test(now)) return { suggestion: null, why: 'the renamed pattern does not hold on the new text' };
    return { suggestion: `/${src}/${pin.flags}`, why: '' };
  }
  const quoted = pin.kind === 'string' ? pin.raw.slice(1, -1) : pin.raw;
  if (quoted !== pin.s) return { suggestion: null, why: 'its raw text holds an escape' };
  for (let i = old.indexOf(pin.s); i >= 0; i = old.indexOf(pin.s, i + 1)) {
    if (edits.some((e) => e.kind === 'drop' && e.a < i + pin.s.length && e.b > i)) return { suggestion: null, why: 'it holds a key that leaves its bag' };
  }
  const at = [];
  for (let i = old.indexOf(pin.s); i >= 0; i = old.indexOf(pin.s, i + 1)) at.push(i);
  const renamed = new Set();
  for (const i of at) { const r = movedRange(edits, i, i + pin.s.length, old); if (!r) return { suggestion: null, why: 'an edit crosses its ends' }; renamed.add(r.text); }
  if (renamed.size !== 1) return { suggestion: null, why: `its ${at.length} places in the old text move to ${renamed.size} texts` };
  const text = [...renamed][0];
  if (!now.includes(text)) return { suggestion: null, why: 'its rename is not in the new text' };
  return { suggestion: pin.kind === 'string' ? pin.raw[0] + text + pin.raw[0] : text, why: '' };
}

/**
 * Which tests pin a line of source text that a move rewrites: every literal of a test (or a browser check) that names
 * a moved file and reads text is tried on the old text and on the new; a pin held on the old and does not on the new.
 * moved: [{ file: 'page.js', old, now, edits }]. Returns { readers, unparsed, pins: [{ file, line, of, kind, raw,
 * suggestion, why }] }.
 */
export function findPins(moved, { files, read, rootName = ROOT }) {
  if (!Array.isArray(files) || typeof read !== 'function') throw new Error('findPins: hand it the files to read and how to read one');
  let readers = 0, unparsed = 0;
  const pins = [];
  for (const rel of files) {
    const code = read(rel);
    const names = moved.filter((t) => code.includes(t.file));
    if (!names.length || !/readFileSync|readFile\(|\bread\(/.test(code)) continue;
    readers++;
    const lits = literalsOf(code);
    if (!lits) { unparsed++; continue; }
    for (const t of names) for (const l of lits) {
      const was = l.re ? l.re.test(t.old) : t.old.includes(l.s);
      if (!was) continue;
      const is = l.re ? l.re.test(t.now) : t.now.includes(l.s);
      if (is) continue;
      const r = renamePin(l, t.old, t.now, t.edits, rootName);
      pins.push({ file: rel, line: l.line, of: t.file, kind: l.kind, a: l.a, b: l.b, raw: l.kind === 'template' ? l.raw : l.raw, suggestion: r.suggestion, why: r.why });
    }
  }
  return { readers, unparsed, pins };
}

/**
 * The pinned tests of a move held to it (--check, tests too): each test of the base that pins a rewritten line must
 * stand in the tree as the base's with its pins' renames made, and nothing else. A test holding a pin the tool cannot
 * rename fails a strict check (store: "the two pins take the mover's rename, nothing else"); otherwise it owes a hand
 * edit, which the tool does not judge (the unit suite does): listed, with same: null.
 */
export function checkPinnedTests(moved, { files, readBase, readTree, strict = false }) {
  const r = findPins(moved, { files, read: readBase });
  const rows = [];
  const byFile = new Map();
  for (const p of r.pins) { if (!byFile.has(p.file)) byFile.set(p.file, []); byFile.get(p.file).push(p); }
  for (const [file, ps] of byFile) {
    const byHand = ps.filter((p) => p.suggestion === null).map((p) => `:${p.line} ${p.why}`);
    if (byHand.length && !strict) { rows.push({ file, pins: ps.length, byHand, same: null, firstDifference: '' }); continue; }
    const want = renamePins(readBase(file), ps);
    let tree = null;
    try { tree = readTree(file); } catch { tree = null; }
    rows.push({ file, pins: ps.length, byHand, same: tree === want, firstDifference: tree === want ? '' : firstDifference(want, tree || '') });
  }
  return { readers: r.readers, pins: r.pins.length, rows, ok: rows.every((x) => (x.same === null ? !strict : x.same && !x.byHand.length)) };
}

/** A test file with its pins' renames made (only where each has one; the others are left and listed). */
export function renamePins(code, pins) {
  const edits = pins.filter((p) => p.suggestion !== null).map((p) => ({ a: p.a, b: p.b, text: p.suggestion }));
  return applyEdits(code, edits);
}

// ─────────────────────────────────────────────── what a bag hands ─────────────────────────────────────────────────
/**
 * Each key of a bag, by kind: `get` (a getter of one let or field: `() => x`, `() => page.<rec>.x`), `set` (a setter:
 * `(v) => { x = v; }`), `value` (a let's value as it is at the call), `writer` (a closure that writes the page's
 * state), `closure` (any other function), `part` (a top-level const, function or import, by name), `other`.
 * For get, set and value, `of` names the let or field; for writer, `writes` names what it writes.
 */
export function bagKeys(P, bag, root = ROOT) {
  const topLet = (n) => n && n.type === 'Identifier' && P.lets.has(n.name) && P.refs.some((r) => r.node === n && r.top);
  const fieldChain = (n) => n && n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && n.object.type === 'MemberExpression'
    && !n.object.computed && n.object.object.type === 'Identifier' && n.object.object.name === root && REC_OF.get(n.property.name) === n.object.property.name ? n.property.name : null;
  const named = (n) => (topLet(n) ? n.name : fieldChain(n));
  const single = (fn) => {                       // the one expression a function returns or is
    if (fn.body.type !== 'BlockStatement') return { expr: fn.body };
    if (fn.body.body.length !== 1) return null;
    const st = fn.body.body[0];
    if (st.type === 'ReturnStatement') return { expr: st.argument, ret: true };
    if (st.type === 'ExpressionStatement') return { expr: st.expression };
    return null;
  };
  const out = [];
  for (const p of bag.obj.properties) {
    if (p.type !== 'Property') { out.push({ key: '...', kind: 'other', node: p }); continue; }
    const key = p.computed ? null : p.key.type === 'Identifier' ? p.key.name : String(p.key.value);
    const v = p.value;
    let kind = 'other', of = null, writes = [];
    // what the value writes of the page's state, wherever it stands in it (a closure, or one inside an object handed)
    const ws = new Set();
    for (const r of P.refs) if (r.top && r.write && P.lets.has(r.name) && r.node.start >= v.start && r.node.end <= v.end) ws.add(r.name);
    eachNode(v, (n) => { if (n.type === 'AssignmentExpression' || n.type === 'UpdateExpression') { const t = n.type === 'AssignmentExpression' ? n.left : n.argument; const f = fieldChain(t); if (f) ws.add(f); } });
    if (p.kind === 'get' || p.kind === 'set') kind = 'other';
    else if (v.type === 'Identifier') { if (topLet(v)) { kind = 'value'; of = v.name; } else if (P.topNames.has(v.name)) kind = 'part'; }
    else if (isFn(v)) {
      const one = single(v);
      if (v.params.length === 0 && one && (one.ret || v.body.type !== 'BlockStatement') && named(one.expr)) { kind = 'get'; of = named(one.expr); }
      else if (v.params.length === 1 && v.params[0].type === 'Identifier' && one && !one.ret && one.expr && one.expr.type === 'AssignmentExpression'
        && one.expr.operator === '=' && one.expr.right.type === 'Identifier' && one.expr.right.name === v.params[0].name && named(one.expr.left)) { kind = 'set'; of = named(one.expr.left); }
      else kind = 'closure';
    }
    if ((kind === 'closure' || kind === 'other' || kind === 'part') && ws.size) { kind = 'writer'; writes = [...ws].sort(); }
    out.push({ key, kind, of, writes, node: p, line: p.loc.start.line });
  }
  return out;
}
/** Is a bag one the façade hands `page` to: a page part's (§1's ten files) that hands a getter or setter of a field? */
export const takesPage = (P, bag) => PAGE_PARTS.includes(String(bag.file).replace(/^\.\//, '')) && bagKeys(P, bag).some((k) => (k.kind === 'get' || k.kind === 'set') && REC_OF.has(k.of));

// ─────────────────────────────────────────────── mode `facade` (spec-state §3, wave 1, F) ─────────────────────────
export const FACADE_COMMENT = [
  "// The page's state as records (page-state.js), a façade over the lets that hold it: each accessor reads or writes",
  "// its let where it stands, and is never called before that let has run, like the getters it stands beside.",
];
/** The façade's text: one line a field, both accessors, in the table's order. */
export function facadeText(root = ROOT) {
  if (REC_OF.has('v')) throw new Error('facade: a field named v would shadow the setters\' parameter');
  return [...FACADE_COMMENT, `const ${root} = createPageState({`, ...FIELDS.map(({ name }) => `  get ${name}() { return ${name}; }, set ${name}(v) { ${name} = v; },`), '});', ''].join('\n') + '\n';
}
/**
 * The façade (F, step 2): `const page = createPageState({ get f() { return f; }, set f(v) { f = v; }, … })` before
 * the first bag that takes it, the import of createPageState after the last import, and `page` handed to each bag of
 * the ten page parts that hands a getter or setter of a field (the engines' bags keep their narrow getters).
 */
export function moveFacade(code, { root = ROOT } = {}) {
  const P = readPage(code);
  const t = tableAgainst(P);
  if (t.notLet.length) throw new Error(`facade: not a top-level let of page.js: ${t.notLet.join(', ')}\n${tableRemedy(P, { ...t, unnamed: [] }).join('\n')}`);
  if (t.unnamed.length) throw new Error(`facade: the bags reach lets the table does not name: ${t.unnamed.join(', ')}\n${tableRemedy(P, { ...t, notLet: [] }).join('\n')}`);
  if (findFacade(P, root)) throw new Error('facade: page.js has its façade already');
  if (allDeclared(P.ast).has(root)) throw new Error(`facade: "${root}" is declared in page.js already`);
  if (!P.lastImport) throw new Error('facade: page.js has no import to stand after');
  const taking = P.bags.filter((b) => takesPage(P, b));
  if (!taking.length) throw new Error('facade: no bag of a page part hands a getter or setter of a field');
  const edits = [];
  if (P.imports.get('createPageState') !== './page-state.js') edits.push({ a: P.lastImport.end, b: P.lastImport.end, text: '\n' + PAGE_IMPORT, kind: 'import' });
  const first = taking[0];
  const firstStmt = P.ast.body.find((s) => s.start <= first.obj.start && first.obj.end <= s.end);
  const at = leadingStart(code, firstStmt.start);
  edits.push({ a: at, b: at, text: facadeText(root), kind: 'facade' });
  for (const b of taking) {
    if (b.obj.properties.some((p) => p.type === 'Property' && !p.computed && p.key.type === 'Identifier' && p.key.name === root)) throw new Error(`facade: the bag of ${b.id} has a key "${root}" already`);
    // `page` goes last, so that a test that reads a bag's first keys (telemetry-page.test.js: `initTelemetry({ app:`)
    // reads them still: on a line of its own before the closing brace, or after the last key of a one-line bag
    const props = b.obj.properties, p0 = props[0], last = props[props.length - 1];
    const closeLine = code.lastIndexOf('\n', b.obj.end - 1) + 1;
    if (!p0) throw new Error(`facade: the bag of ${b.id} is empty`);
    if (b.obj.loc.end.line > last.loc.end.line && /^,\s*$/.test(code.slice(last.end, closeLine)) && !code.slice(closeLine, b.obj.end - 1).trim()) {
      const lineStart = code.lastIndexOf('\n', p0.start - 1) + 1;
      const indent = code.slice(lineStart, p0.start);
      if (indent.trim()) throw new Error(`facade: the first key of ${b.id} does not begin its line`);
      edits.push({ a: closeLine, b: closeLine, text: `${indent}${root},\n`, kind: 'bag' });
    } else if (b.obj.loc.end.line === last.loc.end.line && /^\s*$/.test(code.slice(last.end, b.obj.end - 1))) {
      edits.push({ a: last.end, b: last.end, text: `, ${root}`, kind: 'bag' });
    } else throw new Error(`facade: the bag of ${b.id} ends in a form the tool does not write (${JSON.stringify(code.slice(last.end, b.obj.end))})`);
  }
  return { code: applyEdits(code, edits), edits, bags: taking.map((b) => b.id), before: first.id, table: t };
}

/**
 * What a page.js with its façade is held to: it parses; taking out what the façade put in gives the base's text; the
 * façade holds both accessors of every field of the table and nothing else, each naming the module's own let; every
 * `page` handed in a bag is the façade's; `page` is declared once.
 */
export function proveFacade(baseCode, newCode, move, { root = ROOT } = {}) {
  const res = { parses: false, unmoved: false, accessors: 0, wrongAccessors: [], missing: [], foreignPage: [], declaredPage: 0 };
  let P;
  try { P = readPage(newCode); res.parses = true; } catch (e) { res.parseError = e.message; res.ok = false; return res; }
  res.unmoved = invertEdits(newCode, baseCode, move.edits) === baseCode;
  const f = findFacade(P, root);
  const seen = new Map();
  if (f && f.obj) {
    for (const p of f.obj.properties) {
      const name = p.type === 'Property' && !p.computed && p.key.type === 'Identifier' ? p.key.name : null;
      const fn = p.value;
      const body = fn && fn.body && fn.body.type === 'BlockStatement' && fn.body.body.length === 1 ? fn.body.body[0] : null;
      let ok = false;
      if (name && REC_OF.has(name) && p.kind === 'get' && fn.params.length === 0 && body && body.type === 'ReturnStatement' && body.argument && body.argument.type === 'Identifier' && body.argument.name === name) ok = P.refs.some((r) => r.node === body.argument && r.top);
      if (name && REC_OF.has(name) && p.kind === 'set' && fn.params.length === 1 && fn.params[0].type === 'Identifier' && body && body.type === 'ExpressionStatement'
        && body.expression.type === 'AssignmentExpression' && body.expression.operator === '=' && body.expression.left.type === 'Identifier' && body.expression.left.name === name
        && body.expression.right.type === 'Identifier' && body.expression.right.name === fn.params[0].name) ok = P.refs.some((r) => r.node === body.expression.left && r.top);
      if (ok) { res.accessors++; seen.set(`${p.kind} ${name}`, true); } else res.wrongAccessors.push(`${name || '?'}@${p.loc.start.line}`);
    }
  }
  for (const { name } of FIELDS) for (const k of ['get', 'set']) if (!seen.has(`${k} ${name}`)) res.missing.push(`${k} ${name}`);
  eachNode(P.ast, (n) => { if ((n.type === 'VariableDeclarator' && patNames(n.id).includes(root)) || (isFn(n) && n.params.some((q) => patNames(q).includes(root)))) res.declaredPage++; });
  for (const b of P.bags) for (const p of b.obj.properties) {
    if (p.type !== 'Property' || p.computed || p.key.type !== 'Identifier' || p.key.name !== root) continue;
    const r = P.refs.find((x) => x.node === p.value);
    if (!r || !r.top || !f) res.foreignPage.push(`${b.id}@${p.loc.start.line}`);
  }
  res.ok = res.parses && res.unmoved && !!f && res.accessors === 2 * FIELDS.length && !res.wrongAccessors.length && !res.missing.length && res.declaredPage === 1 && !res.foreignPage.length;
  return res;
}
/** `facade --check`: the tree's page.js is the façade made on the base's, byte for byte, and passes the proofs. */
export function checkFacade(baseCode, treeCode, opts = {}) {
  const move = moveFacade(baseCode, opts);
  const same = move.code === treeCode;
  const proofs = proveFacade(baseCode, treeCode, move, opts);
  return { ok: same && proofs.ok, same, firstDifference: same ? '' : firstDifference(move.code, treeCode), proofs, move };
}

// ─────────────────────────────────────────────── mode `reader` (spec-state §3, wave 2) ────────────────────────────
/**
 * A tree's src/page-state.js (F writes it), loaded: { file, PAGE, createPageState }, or null before F. The module
 * imports nothing (spec-state §1), so loading it runs nothing of the page.
 */
export async function pageStateModule(root) {
  const file = path.join(root, 'src/page-state.js');
  if (!fs.existsSync(file)) return null;
  const { pathToFileURL } = await import('node:url');
  const mod = await import(pathToFileURL(file).href + `?t=${fs.statSync(file).mtimeMs}`);
  return { file: 'src/page-state.js', PAGE: mod.PAGE, createPageState: mod.createPageState };
}
/**
 * The record's rows as src/page-state.js holds them, once it exists (F writes it): name → rec. null before.
 * A mode that writes page.<rec>.<field> refuses a field whose record there is not the table's (§6, risk 2).
 */
export async function pageStateRows(root) {
  const mod = await pageStateModule(root);
  if (!mod || !mod.PAGE) return null;
  return new Map(Object.entries(mod.PAGE).map(([name, row]) => [name, row && row.rec]));
}
export function tableAgainstPageState(rows) {
  if (!rows) return [];
  const out = [];
  for (const { name, rec } of FIELDS) if (rows.get(name) !== rec) out.push(`${name}: the table's ${rec}, page-state.js's ${rows.get(name) || 'none'}`);
  for (const name of rows.keys()) if (!REC_OF.has(name)) out.push(`${name}: in page-state.js, not in the table`);
  return out;
}

/** The functions of a file that receive a bag: each bag's factory (or a part's method), and any function of `deps`. */
function readerHosts(ast, receivers) {
  const hosts = [];
  eachNode(ast, (n) => {
    if (!isFn(n) || !n.params.length) return;
    const name = n.id ? n.id.name : null;
    const p0 = n.params[0];
    const pName = p0.type === 'Identifier' ? p0.name : p0.type === 'AssignmentPattern' && p0.left.type === 'Identifier' ? p0.left.name : null;
    const isReceiver = name && receivers.has(name) && n.type === 'FunctionDeclaration';
    if (!isReceiver && pName !== 'deps') return;
    const patterns = [];                             // { pattern, scopeNode }
    const pp = p0.type === 'ObjectPattern' ? p0 : p0.type === 'AssignmentPattern' && p0.left.type === 'ObjectPattern' ? p0.left : null;
    if (pp) patterns.push({ pattern: pp, scopeNode: n, stmt: null });
    if (pName && n.body.type === 'BlockStatement') {
      for (const s of n.body.body) if (s.type === 'VariableDeclaration') for (const d of s.declarations) {
        if (d.init && d.init.type === 'Identifier' && d.init.name === pName && d.id.type === 'ObjectPattern') patterns.push({ pattern: d.id, scopeNode: n.body, stmt: s });
      }
    }
    hosts.push({ fn: n, name: name || '(a function of deps)', param: pName, patterns, receiver: isReceiver ? name : null });
  });
  return hosts;
}

/**
 * What a reader sees in one receiving file (moveReader and readerEndState start here): the keys page.js's bags hand
 * it that are a field's getter or setter; the functions that receive them (hosts) and the patterns each takes them
 * apart with; every use of such a key with its kind: 'move' (a plain call: the reader rewrites it), or what keeps it:
 * 'optional' (`k?.()`), 'guard' (a test of its presence: `typeof k`, `k &&`, `k ?`, `if (k)`, `!k`, `k == null`),
 * 'guarded' (a call whose running such a test of its own key decides), 'written' (its key written in its host),
 * 'defaulted' (its key taken apart with a default), 'passed on', 'other'; and a bag taken apart away from the head of
 * its function. A getter or setter of a let the table does not name is refused (spec-state §6, risk 2): the reader
 * cannot map it.
 */
function readerSees(pageCode, code, file, root) {
  const P = readPage(pageCode);
  const bags = P.bags.filter((b) => String(b.file).replace(/^\.\//, '') === file);
  if (!bags.length) throw new Error(`reader: page.js hands no bag to ${file}`);
  const keys = new Map();                            // key → { how, field }
  const handed = new Map();                          // key → kinds seen, for a key that is a field's getter in one bag and something else in another
  const unmapped = [];
  for (const b of bags) for (const k of bagKeys(P, b, root)) {
    if (!k.key) continue;
    if ((k.kind === 'get' || k.kind === 'set') && !REC_OF.has(k.of) && !PART_SET.has(k.of)) unmapped.push({ text: `${b.id}.${k.key} (${k.kind}s ${k.of})`, of: k.of });
    const meaning = (k.kind === 'get' || k.kind === 'set') && REC_OF.has(k.of) ? `${k.kind} ${k.of}` : 'other';
    if (!handed.has(k.key)) handed.set(k.key, new Set());
    handed.get(k.key).add(meaning);
  }
  if (unmapped.length) throw new Error(`reader: the bags of ${file} hand a getter or setter of a let the table does not name: ${unmapped.map((u) => u.text).join(', ')}\n${tableRemedy(P, { unnamed: [...new Set(unmapped.map((u) => u.of))], notLet: [] }).join('\n')}`);
  const conflicts = [];
  for (const [key, ms] of handed) {
    if (ms.size > 1) { conflicts.push(`${key}: ${[...ms].join(' | ')}`); continue; }
    const [m] = ms;
    if (m !== 'other') keys.set(key, { how: m.split(' ')[0], field: m.split(' ')[1] });
  }
  if (conflicts.length) throw new Error(`reader: a key means two things in the bags of ${file}: ${conflicts.join('; ')}`);
  const ast = parse(code);
  const hosts = readerHosts(ast, new Set(bags.map((b) => b.receiver)));
  const missing = bags.filter((b) => !hosts.some((h) => h.receiver === b.receiver)).map((b) => b.receiver);
  if (missing.length) throw new Error(`reader: no function of ${file} receives the bag of ${missing.join(', ')}`);
  for (const h of hosts) for (const { pattern } of h.patterns) if (pattern.properties.some((q) => q.type === 'RestElement')) throw new Error(`reader: ${h.name} takes the rest of its bag (...): a key that left would change it`);
  // the parents of every node, for the kind of each use
  const parent = new Map();
  eachNode(ast, (n, anc) => { if (anc.length > 1) parent.set(n, anc[anc.length - 2]); });
  // the locals each destructure binds: (scope node, local name) → { host, key, prop }
  const locals = new Map();
  for (const h of hosts) for (const { pattern, scopeNode } of h.patterns) for (const q of pattern.properties) {
    if (q.type !== 'Property' || q.computed || q.key.type !== 'Identifier') continue;
    const local = q.value.type === 'Identifier' ? q.value : q.value.type === 'AssignmentPattern' && q.value.left.type === 'Identifier' ? q.value.left : null;
    if (!local || !keys.has(q.key.name)) continue;
    locals.set(`${scopeNode.start}:${local.name}`, { host: h, key: q.key.name, prop: q, pattern });
  }
  // every use of a key: a local taken apart, or deps.<key>
  const uses = [];                                   // { host, key, node (the callee: Identifier or MemberExpression), via }
  const refsOf = [];
  references(ast, (r) => refsOf.push(r));
  for (const r of refsOf) {
    if (!r.scope) continue;
    const hit = locals.get(`${r.scope.node.start}:${r.name}`);
    if (hit && (r.scope.node === hit.host.fn || r.scope.node === hit.host.fn.body)) uses.push({ host: hit.host, key: hit.key, node: r.node, via: 'local', shorthand: r.shorthand, write: r.write });
  }
  const paramRefs = new Set();
  for (const r of refsOf) if (r.scope && r.scope.kind === 'params') { const h = hosts.find((x) => x.fn === r.scope.node && x.param === r.name); if (h) paramRefs.add(r.node); }
  // a bag taken apart anywhere but at the head of its function is not the reader's to move: listed, never passed over
  const atHeads = new Set(hosts.flatMap((h) => h.patterns.map((x) => x.pattern)));
  const elsewhere = [];
  eachNode(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id.type === 'ObjectPattern' && n.init && paramRefs.has(n.init) && !atHeads.has(n.id)) elsewhere.push(n);
  });
  eachNode(ast, (n) => {
    if (n.type !== 'MemberExpression' || n.computed || n.property.type !== 'Identifier' || !keys.has(n.property.name) || !paramRefs.has(n.object)) return;
    const r = refsOf.find((x) => x.node === n.object);
    const host = hosts.find((x) => x.fn === r.scope.node);
    uses.push({ host, key: n.property.name, node: n, via: 'deps' });
  });
  // the kind of each use, first by the form around it
  const isNullish = (n) => !!n && ((n.type === 'Literal' && n.value === null && !n.regex) || (n.type === 'Identifier' && n.name === 'undefined'));
  /** Is a node the target of a write: an assignment's (taken apart as far as it goes), ++ or --, delete, a for-in/of's. */
  const isTarget = (n) => {
    let a = n, p = parent.get(a);
    while (p && (p.type === 'ArrayPattern' || p.type === 'ObjectPattern' || p.type === 'RestElement' || (p.type === 'AssignmentPattern' && p.left === a)
      || (p.type === 'Property' && p.value === a && parent.get(p) && parent.get(p).type === 'ObjectPattern'))) { a = p; p = parent.get(a); }
    if (!p) return false;
    if (p.type === 'AssignmentExpression' || p.type === 'ForInStatement' || p.type === 'ForOfStatement') return p.left === a;
    return (p.type === 'UpdateExpression' || (p.type === 'UnaryExpression' && p.operator === 'delete')) && a === n;
  };
  for (const u of uses) {
    const { how } = keys.get(u.key);
    const p = parent.get(u.node);
    if (u.write || (u.via === 'deps' && isTarget(u.node))) u.kind = 'written';
    else if (u.shorthand) u.kind = 'passed on';
    else if (p && p.type === 'CallExpression' && p.callee === u.node) {
      const pp = parent.get(p);
      if (p.optional || (pp && pp.type === 'ChainExpression')) u.kind = 'optional';
      else if (how === 'get' && p.arguments.length === 0) { u.kind = 'move'; u.call = p; }
      else if (how === 'set' && p.arguments.length === 1 && p.arguments[0].type !== 'SpreadElement' && pp && pp.type === 'ExpressionStatement') { u.kind = 'move'; u.call = p; }
      else u.kind = 'other';
    } else if (p && p.type === 'UnaryExpression' && p.operator === 'typeof') u.kind = 'guard';
    else if (p && (p.type === 'LogicalExpression' || p.type === 'ConditionalExpression' || p.type === 'IfStatement' || (p.type === 'UnaryExpression' && p.operator === '!'))) u.kind = 'guard';
    else if (p && p.type === 'BinaryExpression' && ['==', '!=', '===', '!=='].includes(p.operator) && isNullish(p.left === u.node ? p.right : p.left)) u.kind = 'guard';
    else if (p && (p.type === 'Property' || (p.type === 'CallExpression' && p.arguments.includes(u.node)) || p.type === 'VariableDeclarator' || p.type === 'ArrayExpression' || p.type === 'AssignmentExpression' || p.type === 'ReturnStatement')) u.kind = 'passed on';
    else u.kind = 'other';
  }
  // then by what the code around a use says of its key. A key written in its host (its local reassigned, or
  // deps.<key> assigned, updated or deleted) may no longer be the bag's getter there, and a key taken apart with a
  // default is one the code does without: every use of either in that host stays (the review's should S-d, R2).
  const hostKey = (u) => `${u.host.fn.start}:${u.key}`;
  const written = new Set(uses.filter((u) => u.kind === 'written').map(hostKey));
  const defaulted = new Set();
  for (const h of hosts) for (const { pattern } of h.patterns) for (const q of pattern.properties) {
    if (q.type === 'Property' && !q.computed && q.key.type === 'Identifier' && keys.has(q.key.name) && q.value.type === 'AssignmentPattern') defaulted.add(`${h.fn.start}:${q.key.name}`);
  }
  for (const u of uses) {
    if (u.kind !== 'move') continue;                 // (a use that stays anyway keeps the word of its own form)
    if (written.has(hostKey(u))) { u.kind = 'written'; delete u.call; } else if (defaulted.has(hostKey(u))) { u.kind = 'defaulted'; delete u.call; }
  }
  // A call whose running a test of its own key's presence decides is that test's (the review's must M-a): it stands in
  // a branch whose test asks (`typeof k === 'function' ? k() : d`, `k && k()`, `!k || k()`, `if (k) { … k() … }`), or
  // after an early exit that asks (`if (!k) return; … k()`), in its own function or in a closure made there. It stays a
  // call, listed 'guarded', so that the test still guards what it guarded; its key stays in the destructure, and B
  // keeps it in the bag. (A test of the key that decides nothing of the call, `{ v: k(), ok: typeof k === 'function' }`,
  // keeps nothing: that call moves.)
  const guardsOf = new Map();                        // key → its uses that test its presence
  for (const u of uses) if (u.kind === 'guard') { if (!guardsOf.has(u.key)) guardsOf.set(u.key, []); guardsOf.get(u.key).push(u.node); }
  const asks = (test, key) => !!test && (guardsOf.get(key) || []).some((g) => test.start <= g.start && g.end <= test.end);
  const leaves = (s) => !!s && (['ReturnStatement', 'ThrowStatement', 'BreakStatement', 'ContinueStatement'].includes(s.type) || (s.type === 'BlockStatement' && leaves(s.body[s.body.length - 1])));
  const guardedBy = (u) => {
    for (let a = u.call, p = parent.get(a); p; a = p, p = parent.get(p)) {
      const test = (p.type === 'ConditionalExpression' || p.type === 'IfStatement') && (a === p.consequent || a === p.alternate) ? p.test
        : p.type === 'LogicalExpression' && a === p.right ? p.left : null;
      if (asks(test, u.key)) return true;
      const list = p.type === 'BlockStatement' || p.type === 'Program' || p.type === 'StaticBlock' ? p.body : p.type === 'SwitchCase' ? p.consequent : null;
      const i = list ? list.indexOf(a) : -1;
      if (i > 0) for (const s of list.slice(0, i)) if (s.type === 'IfStatement' && (leaves(s.consequent) || leaves(s.alternate)) && asks(s.test, u.key)) return true;
    }
    return false;
  };
  for (const u of uses) if (u.kind === 'move' && guardedBy(u)) { u.kind = 'guarded'; delete u.call; }
  const at = (u) => `${u.via === 'deps' ? u.host.param + '.' : ''}${u.key}@${u.node.loc.start.line}`;
  return { P, bags, keys, ast, hosts, uses, elsewhere, at };
}

/**
 * Can a use in a host read the `page` the reader puts in the host's first pattern: has that binding run wherever the
 * use can run? A pattern of the parameters binds it at the head of the function (a use inside that pattern, in a
 * default, can run before it: refused, for such a host has no name to read `page` off); one in the body binds it at the
 * end of its statement. A use of a key that stands before that statement (only `deps.getX()` can: a local of the bag's
 * is bound by its pattern) reads `deps.page`: a `page` read there would stand in its const's dead zone (the review's
 * should S1). And so does a use inside a function declared at the top of the host's body when anything stands above
 * that statement: a declaration is hoisted, and a statement above could call it before the destructure has run (the
 * second review's should S-c).
 */
function readsBoundPage(h, node) {
  const first = h.patterns[0];
  if (node.start >= first.pattern.start && node.end <= first.pattern.end) {
    if (!first.stmt) throw new Error(`reader: ${h.name} takes its bag apart in its parameters, and a key's use stands in that pattern (line ${node.loc.start.line}): page could not be read there`);
    return false;
  }
  if (!first.stmt) return true;
  if (node.start < first.stmt.end) return false;
  const body = h.fn.body.body;
  if (body.indexOf(first.stmt) === 0) return true;
  return !body.some((s) => s.type === 'FunctionDeclaration' && s.start <= node.start && node.end <= s.end);
}

/**
 * A reader (wave 2): in one receiving file, each plain call of a field's getter becomes page.<rec>.<field>, each
 * setter called as a statement `page.<rec>.<field> = v`; a key whose every use moved leaves its destructure, and
 * `page` joins the function's first pattern (a function that takes its keys from `deps.` reads
 * `deps.page.<rec>.<field>`, and so does a use that stands before that pattern's statement). Any other use of a key
 * (a test of its presence and a call that test decides, called optionally, written to, taken with a default, passed
 * on, a setter whose value is used) stays as it is, and is listed; its key stays in the destructure. A file that reads
 * `page` already (its lane has landed) is not moved again: readerEndState holds it.
 * pageCode: page.js, whose bags say what each key is; code: the file; file: its name ('page-loop.js').
 */
export function moveReader(pageCode, code, file, { root = ROOT } = {}) {
  const { bags, keys, ast, hosts, uses, elsewhere, at } = readerSees(pageCode, code, file, root);
  if (allDeclared(ast).has(root)) throw new Error(`reader: ${file} declares "${root}" already${readsPage(code, root) ? ' (it reads page: its lane has landed; readerEndState holds it)' : ''}`);
  // a key leaves a host's destructure only if every use of it there moves
  const stays = new Set();
  for (const u of uses) if (u.kind !== 'move') stays.add(`${u.host.fn.start}:${u.key}`);
  const edits = [], marks = [], left = [];
  const moved = new Map();                            // host → Set(key)
  const usesPage = new Set();                         // hosts whose sites read `page` from their destructure
  for (const n of elsewhere) left.push({ at: `${n.init.name}@${n.loc.start.line}`, kind: 'taken apart away from the head of its function', key: '*', host: '' });
  let viaDeps = 0;
  for (const u of uses) {
    if (u.kind !== 'move') { left.push({ at: at(u), kind: u.kind, key: u.key, host: u.host.name }); continue; }
    const { how, field } = keys.get(u.key);
    const viaPage = u.host.patterns.length > 0 && readsBoundPage(u.host, u.node);
    if (!viaPage && u.host.patterns.length > 0) viaDeps++;
    const to = `${viaPage ? '' : u.host.param + '.'}${fieldPath(field, root)}`;
    if (viaPage) usesPage.add(u.host);
    if (!moved.has(u.host)) moved.set(u.host, new Set());
    moved.get(u.host).add(u.key);
    if (how === 'get') { edits.push({ a: u.call.start, b: u.call.end, text: to, kind: 'call' }); marks.push({ a: u.call.start, b: u.call.end, text: `⟦${field}⟧`, kind: 'call' }); }
    else {
      const arg = u.call.arguments[0];
      edits.push({ a: u.call.start, b: arg.start, text: `${to} = `, kind: 'call' }, { a: arg.end, b: u.call.end, text: '', kind: 'call' });
      marks.push({ a: u.call.start, b: arg.start, text: `⟦${field}⟧ = `, kind: 'call' }, { a: arg.end, b: u.call.end, text: '', kind: 'call' });
    }
  }
  // the destructures: a key whose every use moved leaves (its local is used nowhere else); `page` joins the first
  const structural = [], goneLocals = [];
  for (const h of hosts) {
    if (!h.patterns.length) continue;
    const gone = new Set();
    for (const { pattern } of h.patterns) for (const q of pattern.properties) {
      if (q.type !== 'Property' || q.computed || q.key.type !== 'Identifier' || !keys.has(q.key.name)) continue;
      const key = q.key.name;
      if (stays.has(`${h.fn.start}:${key}`)) continue;
      const usedHere = uses.some((u) => u.host === h && u.key === key);
      const movedHere = moved.has(h) && moved.get(h).has(key);
      if (usedHere && !movedHere) continue;
      if (!usedHere && !movedHere) continue;      // a key taken and never used: the census's business, not the reader's
      gone.add(q);
      goneLocals.push((q.value.type === 'AssignmentPattern' ? q.value.left : q.value).name);
    }
    const anyPage = usesPage.has(h);
    if (!gone.size && !anyPage) continue;
    const pattern = h.patterns[0].pattern;
    if (h.patterns.some(({ pattern: pt }) => pt.properties.some((q) => q.type === 'Property' && !q.computed && q.key.type === 'Identifier' && q.key.name === root))) throw new Error(`reader: ${h.name} takes a key "${root}" already`);
    for (const { pattern: pt } of h.patterns) structural.push(...dropProps(code, pt, pt.properties.filter((q) => gone.has(q)), pt === pattern && anyPage ? root : null));
  }
  edits.push(...structural);
  marks.push(...structural);
  const out = applyEdits(code, edits);
  const fieldsRead = [...new Set(uses.filter((u) => u.kind === 'move').map((u) => keys.get(u.key).field))].sort();
  return {
    code: out, edits, marks, left, file, hosts: hosts.map((h) => h.name), goneLocals: [...new Set(goneLocals)].sort(),
    receivers: [...new Set(bags.map((b) => b.receiver))].sort(), movedKeys: [...new Set(uses.filter((u) => u.kind === 'move').map((u) => u.key))].sort(),
    stats: { bags: bags.map((b) => b.id), keys: keys.size, gets: [...keys.values()].filter((k) => k.how === 'get').length, sets: [...keys.values()].filter((k) => k.how === 'set').length,
      reads: uses.filter((u) => u.kind === 'move' && keys.get(u.key).how === 'get').length,
      writes: uses.filter((u) => u.kind === 'move' && keys.get(u.key).how === 'set').length,
      viaDeps,
      keysLeft: [...new Set(left.map((l) => l.key))].sort(), fields: fieldsRead },
  };
}

/**
 * The tests that build a moved part with a bag of their own (the second review's should S-e): once a reader lane lands,
 * the part reads `page` where it called a getter, so a test that hands it the getters and no `page` fails there. In
 * each test that names the part's file: every call of one of its receivers (`createPlayController(…)`) whose bag (its
 * first object argument) hands a key the move reads through page and no `page`, or is made elsewhere (a name, a call,
 * a spread: to be looked at). Listed, never judged: the reader lane gives each a page stand-in made from the same
 * state, as section 4 of spec-state does not say who does. move: moveReader's; files: the tests; read(rel) a file.
 * Returns [{ file, line, receiver, how: 'own bag' | 'made elsewhere', keys }].
 */
export function findBuilders(move, { files, read }) {
  if (!Array.isArray(files) || typeof read !== 'function') throw new Error('findBuilders: hand it the files to read and how to read one');
  const out = [];
  const receivers = new Set(move.receivers || []), movedKeys = new Set(move.movedKeys || []);
  for (const rel of files) {
    const code = read(rel);
    if (!code.includes(move.file) || ![...receivers].some((r) => code.includes(r))) continue;
    let ast;
    try { ast = parse(code); } catch { try { ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true, allowReturnOutsideFunction: true }); } catch { continue; } }
    eachNode(ast, (n) => {
      if (n.type !== 'CallExpression') return;
      const name = n.callee.type === 'Identifier' ? n.callee.name : n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property.type === 'Identifier' ? n.callee.property.name : null;
      if (!receivers.has(name) || !n.arguments.length) return;
      const bag = n.arguments[0];
      const keyOf = (p) => (p.type === 'Property' && !p.computed ? (p.key.type === 'Identifier' ? p.key.name : String(p.key.value)) : null);
      if (bag.type === 'ObjectExpression' && bag.properties.every((p) => p.type === 'Property')) {
        if (bag.properties.some((p) => keyOf(p) === ROOT)) return;
        const keys = bag.properties.map(keyOf).filter((k) => movedKeys.has(k)).sort();
        if (keys.length) out.push({ file: rel, line: n.loc.start.line, receiver: name, how: 'own bag', keys });
      } else out.push({ file: rel, line: n.loc.start.line, receiver: name, how: 'made elsewhere', keys: [] });
    });
  }
  return out;
}

/** Does a part read `page` already (its reader lane has landed): it declares `page`, or reads `<x>.page.<rec>`. */
export function readsPage(code, root = ROOT) {
  const ast = parse(code);
  if (allDeclared(ast).has(root)) return true;
  let hit = false;
  eachNode(ast, (n) => {
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && RECORD_NAMES.has(n.property.name) && isPageHead(n.object, root) && n.object.type === 'MemberExpression') hit = true;
  });
  return hit;
}

/**
 * A part whose reader lane has landed, held to its end state (the lane's own test runs this once the move is made):
 * no use of a field's getter or setter the reader would still move (movable); `page` bound only where the reader puts
 * it (a key of a host's pattern: elsewhere lists any other); and no form of a record the census cannot see (unseen:
 * a record taken whole, a computed key, a name that is no field of its record). left: the uses that stay, listed.
 */
export function readerEndState(pageCode, code, file, { root = ROOT } = {}) {
  const { uses, ast, hosts, at } = readerSees(pageCode, code, file, root);
  const own = new Set();
  for (const h of hosts) for (const { pattern } of h.patterns) for (const q of pattern.properties) {
    if (q.type === 'Property' && !q.computed && q.key.type === 'Identifier' && q.key.name === root && q.value.type === 'Identifier' && q.value.name === root) own.add(q.value);
  }
  const elsewhere = [];
  eachNode(ast, (n) => {
    const ids = n.type === 'VariableDeclarator' ? patIds(n.id) : isFn(n) ? [...(n.id ? [n.id] : []), ...n.params.flatMap((q) => patIds(q))]
      : n.type === 'CatchClause' && n.param ? patIds(n.param) : (n.type === 'ClassDeclaration' || n.type === 'ClassExpression') && n.id ? [n.id]
        : n.type === 'ImportSpecifier' || n.type === 'ImportDefaultSpecifier' || n.type === 'ImportNamespaceSpecifier' ? [n.local] : [];
    for (const x of ids) if (x.name === root && !own.has(x)) elsewhere.push(`${root}@${x.loc.start.line}`);
  });
  return {
    reads: own.size > 0 || readsPage(code, root),
    movable: uses.filter((u) => u.kind === 'move').map(at),
    left: uses.filter((u) => u.kind !== 'move').map((u) => `${at(u)} (${u.kind})`),
    elsewhere: [...new Set(elsewhere)],
    unseen: chainForms(ast, root).unseen.map((u) => `${file}:${u.line} ${u.what}`),
  };
}

/**
 * Edits that take properties out of an object literal or pattern, kept in its own form, a run of neighbours at a time:
 * a run that holds whole lines takes its lines; one after a key on its line takes the comma before it (", a, b");
 * one at the head of the list or of its line takes the comma after it, up to the next key ("a, b, ").
 */
function dropRuns(code, props, drop, kind) {
  const edits = [];
  for (let i = 0; i < props.length; i++) {
    if (!drop.includes(props[i])) continue;
    let j = i;
    while (j + 1 < props.length && drop.includes(props[j + 1])) j++;
    const first = props[i], last = props[j], prev = props[i - 1], next = props[j + 1];
    const lineStart = code.lastIndexOf('\n', first.start - 1) + 1;
    const lineEnd = code.indexOf('\n', last.end);
    const before = code.slice(lineStart, first.start), after = code.slice(last.end, lineEnd < 0 ? code.length : lineEnd);
    if (!before.trim() && /^,?\s*$/.test(after) && lineEnd >= 0) edits.push({ a: lineStart, b: lineEnd + 1, text: '', kind });
    else if (prev && prev.loc.end.line === first.loc.start.line) edits.push({ a: prev.end, b: last.end, text: '', kind });
    else if (next) edits.push({ a: first.start, b: next.start, text: '', kind });
    else {
      const tailComma = code.slice(last.end).match(/^\s*,[ \t]*/);
      edits.push({ a: first.start, b: last.end + (tailComma ? tailComma[0].length : 0), text: '', kind });
    }
    i = j;
  }
  return edits;
}

/**
 * Edits that take properties out of an object pattern and add one shorthand, kept in the pattern's own form: a
 * property alone on its line takes its line with it; one among others takes its comma and the space after it; a key
 * added goes last, on a line of its own if the pattern's keys stand one to a line.
 */
function dropProps(code, pattern, drop, add) {
  const props = pattern.properties;
  const keep = props.filter((q) => !drop.includes(q));
  if (!keep.length && !add) throw new Error(`reader: every key of a destructure at line ${pattern.loc.start.line} would leave it`);
  // every key leaves and page joins: the keys' text becomes `page`, the pattern's own form around it kept (the review's
  // note N4: `const { , page } = deps;` was written, and refused by the parse proof)
  if (!keep.length) return [{ a: props[0].start, b: props[props.length - 1].end, text: add, kind: 'pattern' }];
  const edits = dropRuns(code, props, drop, 'pattern');
  if (add) {
    const last = props[props.length - 1];
    const closeLine = code.lastIndexOf('\n', pattern.end - 1) + 1;
    const oneALine = pattern.loc.end.line > last.loc.end.line && /^,\s*$/.test(code.slice(last.end, closeLine));
    if (oneALine) {
      const lineStart = code.lastIndexOf('\n', props[0].start - 1) + 1;
      edits.push({ a: closeLine, b: closeLine, text: `${code.slice(lineStart, props[0].start)}${add},\n`, kind: 'pattern' });
    } else {
      const tail = code.slice(last.end, pattern.end - 1);
      if (tail.trim() === ',') edits.push({ a: last.end + tail.indexOf(',') + 1, b: last.end + tail.indexOf(',') + 1, text: ` ${add},`, kind: 'pattern' });
      else edits.push({ a: last.end, b: last.end, text: `, ${add}`, kind: 'pattern' });
    }
  }
  return edits;
}

/** Every field's chain a reader writes, page.<rec>.<field> or <deps>.page.<rec>.<field> (the names bound), as marks. */
export function readerChains(code, root = ROOT) {
  const ast = parse(code);
  const bound = new Set();
  references(ast, ({ node, scope }) => { if (scope) bound.add(node); });
  const chains = [];
  eachNode(ast, (n) => {
    if (n.type !== 'MemberExpression' || n.computed || n.optional || n.property.type !== 'Identifier') return;
    const o = n.object;
    if (o.type !== 'MemberExpression' || o.computed || o.optional || o.property.type !== 'Identifier' || REC_OF.get(n.property.name) !== o.property.name) return;
    const head = o.object;
    const isRoot = head.type === 'Identifier' && head.name === root && bound.has(head);
    const isDeps = head.type === 'MemberExpression' && !head.computed && !head.optional && head.property.type === 'Identifier' && head.property.name === root
      && head.object.type === 'Identifier' && bound.has(head.object);
    if (isRoot || isDeps) chains.push({ a: n.start, b: n.end, text: '⟦' + n.property.name + '⟧', kind: 'chain', root: isRoot });
  });
  return { ast, chains };
}

/**
 * The reader's second witness, which does not use this file's resolver (the third look's should S-2: with a resolver
 * that did not visit a template literal's holes, `${getUhpAngle()}` was left free in page-loop.js and every proof of
 * the reader passed, its own check of names left free asking the same resolver). esbuild's renamer, on the old text and
 * on the moved one: it renames every binding and never a free name. The reader changes no free name (a call of a bound
 * getter becomes a chain of a bound `page`, or of `deps.page`; a setter's argument keeps its text), so every name
 * esbuild leaves free in the moved text is free as often in the old one. A key's local that left its destructure while
 * a use of it stayed is bound in the old text and free in the moved one: more. Counted: every name of four letters or
 * more (esbuild's own names are shorter); the locals the move takes out of a destructure (`watch`), and `page`, when
 * shorter, take a long alias first in both texts, wherever they stand. Returns { ran, installed, why, names (free names
 * counted in the old text), differ: [{ name, old, now }] }.
 */
export async function readerWitness(oldCode, newCode, { watch = [], root = ROOT, timeoutMs = WITNESS_TIMEOUT_MS } = {}) {
  const res = { ran: false, installed: false, why: '', names: 0, differ: [] };
  const bin = await esbuildBinary();
  if (!bin) { res.why = 'no esbuild here (a devDependency: npm install --ignore-scripts --no-package-lock)'; return res; }
  res.installed = true;
  const alias = new Map();
  for (const n of new Set([...watch, root])) if (n.length < 4) {
    let a = `$stateMoveLocal_${n}$`;
    while (oldCode.includes(a) || newCode.includes(a)) a = '$' + a;
    alias.set(n, a);
  }
  const back = new Map([...alias].map(([n, a]) => [a, n]));
  const freeNames = async (code) => {
    const renames = [], seenAt = new Set();
    eachNode(parse(code), (n) => { if (n.type === 'Identifier' && alias.has(n.name) && !seenAt.has(n.start)) { seenAt.add(n.start); renames.push({ a: n.start, b: n.end, text: alias.get(n.name) }); } });
    const r = await runEsbuild(bin, applyEdits(code, renames), timeoutMs);
    if (r.why) return { why: r.why };
    const free = new Map();
    eachNode(parse(r.stdout), (n) => {
      if (n.type !== 'Identifier') return;
      const name = back.get(n.name) || (n.name.length >= 4 ? n.name : null);
      if (name) free.set(name, (free.get(name) || 0) + 1);
    });
    return { free };
  };
  const was = await freeNames(oldCode);
  if (was.why) { res.why = `the old text: ${was.why}`; return res; }
  const now = await freeNames(newCode);
  if (now.why) { res.why = `the moved text: ${now.why}`; return res; }
  res.ran = true;
  res.names = was.free.size;
  for (const name of [...new Set([...was.free.keys(), ...now.free.keys()])].sort()) {
    const o = was.free.get(name) || 0, n = now.free.get(name) || 0;
    if (o !== n) res.differ.push({ name, old: o, now: n });
  }
  return res;
}

/**
 * What a reader's text is held to: it parses; with each field's chain marked, it is the old text with exactly the
 * moved calls marked and the destructures' edits made (so un-moving it gives the old text); every page it reads is a
 * binding of the file's own (the mover adds it to the destructure); no key that left a destructure is left free; and
 * esbuild's renamer agrees that no name is free in it that was not free as often in the old text (readerWitness: the
 * one proof that does not ask this file's resolver). Asked (`witness`, the default) and unable to run, the proofs do
 * not pass, as the store's.
 */
export async function proveReader(baseCode, newCode, move, { root = ROOT, witness = true, witnessTimeoutMs = WITNESS_TIMEOUT_MS } = {}) {
  const res = { parses: false, identity: false, unmoved: false, firstDifference: '', chains: 0, expectedChains: 0, left: [], freePage: 0, witness: null };
  let ast, chains;
  try { ({ ast, chains } = readerChains(newCode, root)); res.parses = true; } catch (e) { res.parseError = e.message; res.ok = false; return res; }
  const T1 = applyEdits(newCode, chains);
  const T0 = applyEdits(baseCode, move.marks);
  res.identity = T1 === T0;
  if (!res.identity) res.firstDifference = firstDifference(T0, T1);
  res.unmoved = invertEdits(T1, baseCode, move.marks) === baseCode;
  res.chains = chains.length;
  res.expectedChains = move.stats.reads + move.stats.writes;
  // the locals of the keys that left their destructures, by the move's own list (the review's note N5: they were read
  // back from the edits' text, and keys that left side by side ran together into one name)
  const gone = new Set(move.goneLocals || []);
  references(ast, ({ node, name, scope }) => {
    if (!scope && name === root) res.freePage++;
    if (!scope && gone.has(name)) res.left.push(name + '@' + node.loc.start.line);
  });
  if (witness) res.witness = await readerWitness(baseCode, newCode, { watch: [...gone], root, timeoutMs: witnessTimeoutMs });
  res.ok = res.parses && res.identity && res.unmoved && res.chains === res.expectedChains && !res.left.length && !res.freePage
    && (!witness || (res.witness.ran && !res.witness.differ.length));
  return res;
}
/** `reader <file> --check`: the tree's file is the reader's move of the base's, byte for byte, and passes the proofs. */
export async function checkReader(pageCode, baseCode, treeCode, file, opts = {}) {
  const move = moveReader(pageCode, baseCode, file, opts);
  const same = move.code === treeCode;
  const proofs = await proveReader(baseCode, treeCode, move, opts);
  return { ok: same && proofs.ok, same, firstDifference: same ? '' : firstDifference(move.code, treeCode), proofs, move };
}

// ─────────────────────────────────────────── the census (spec-state §1: a ratchet that may only fall) ─────────────
/** A file of the tree as the census reads it: its tree, its references, its scopes and its nodes' parents, made once. */
function fileFacts(code) {
  const ast = parse(code);
  const refs = [], scopes = [];
  references(ast, (r) => refs.push(r), (s) => scopes.push(s));
  const parent = new Map();
  eachNode(ast, (n, anc) => { if (anc.length > 1) parent.set(n, anc[anc.length - 2]); });
  const fns = new Map();                             // a function's name → its node (declared, or a const that holds one)
  eachNode(ast, (n) => {
    if (n.type === 'FunctionDeclaration' && n.id && !fns.has(n.id.name)) fns.set(n.id.name, n);
    if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isFn(n.init) && !fns.has(n.id.name)) fns.set(n.id.name, n.init);
  });
  return { code, ast, refs, parent, fns, scopes };
}
const scopeOf = (fx, node) => { const r = fx.refs.find((x) => x.node === node); return r ? r.scope : undefined; };

/**
 * What a receiver reads of the bag handed as its parameter at \`index\`: the keys it takes (a key taken apart counts
 * only if its local is used), and the keys it reads off the bag by name; the bag handed on to a function of the same
 * file is followed into it. null: the bag escapes where the census cannot follow it (spread, kept, handed elsewhere),
 * and then no key of it is called unread.
 */
function readsOfParam(fx, fn, index, seen = new Set()) {
  const tag = fn.start + ':' + index;
  if (seen.has(tag)) return new Set();
  seen.add(tag);
  let param = fn.params[index];
  if (!param) return new Set();
  if (param.type === 'AssignmentPattern') param = param.left;
  const out = new Set();
  // the scope a pattern's local is bound in: the innermost of the resolver's scopes that holds its declaration and
  // declares its name. (The nearest block was taken before, the look's should S4-2: the resolver binds a declaration of
  // a switch's case in the switch's own scope, of a class's static block in the block's, of a for's head in the loop's,
  // so a key read there was called unread, and B would have taken out of its bag a key its receiver calls.)
  const bindingScope = (id) => {
    let best = null;
    for (const s of fx.scopes) {
      if (!(s.node.start <= id.start && id.end <= s.node.end && s.names.has(id.name))) continue;
      if (!best || s.node.start > best.node.start || (s.node.start === best.node.start && s.node.end < best.node.end)) best = s;
    }
    return best;
  };
  const takenApart = (pattern) => {
    for (const q of pattern.properties) {
      if (q.type === 'RestElement') return false;
      if (q.computed || (q.key.type !== 'Identifier' && q.key.type !== 'Literal')) return false;
      const key = q.key.type === 'Identifier' ? q.key.name : String(q.key.value);
      const local = q.value.type === 'Identifier' ? q.value : q.value.type === 'AssignmentPattern' && q.value.left.type === 'Identifier' ? q.value.left : null;
      if (!local) { out.add(key); continue; }                          // a pattern inside a pattern reads its key
      // read when its local is used: a reference the resolver binds to that very scope (none found: read, to be safe)
      const scope = bindingScope(local);
      if (!scope || fx.refs.some((r) => r.scope === scope && r.name === local.name)) out.add(key);
    }
    return true;
  };
  if (param.type === 'ObjectPattern') return takenApart(param) ? out : null;
  if (param.type !== 'Identifier') return null;
  const uses = fx.refs.filter((r) => r.name === param.name && r.scope && r.scope.kind === 'params' && r.scope.node === fn);
  for (const r of uses) {
    const p = fx.parent.get(r.node);
    if (p && p.type === 'MemberExpression' && p.object === r.node) {
      if (p.computed) return null;
      out.add(p.property.name);
    } else if (p && p.type === 'VariableDeclarator' && p.init === r.node && p.id.type === 'ObjectPattern') {
      if (!takenApart(p.id)) return null;
    } else if (p && (p.type === 'CallExpression' || p.type === 'NewExpression') && p.arguments.includes(r.node) && p.callee.type === 'Identifier' && fx.fns.has(p.callee.name)) {
      const more = readsOfParam(fx, fx.fns.get(p.callee.name), p.arguments.indexOf(r.node), seen);
      if (more === null) return null;
      for (const k of more) out.add(k);
    } else if (p && p.type === 'UnaryExpression' && p.operator === 'typeof') continue;
    else return null;
  }
  return out;
}

/** The function of a file that receives a bag: the factory by its name, or a part's method by its own. */
function receiverIn(fx, bag) {
  const name = bag.receiver;
  const f = fx.fns.get(name);
  return f || null;
}

/** The census's word for a bag whose receiver it does not find in the file its factory comes from; the form follows. */
export const RECEIVER_LOST = 'its receiver is not found';
/**
 * Why the census finds no receiver for a bag in the file page.js takes its factory from, by the form that file (or
 * page.js's import) gives the factory, and what a state lane does about it: { why, remedy } (the sixth look's should
 * S6-1: the receivers' tree test failed with the bag's id alone, for three of these forms). The forms: a factory
 * imported by another name than its file exports it by; one the file re-exports (`export { f } from`, imported and
 * exported again, `export * from`); one the file holds as anything but a function (made by a call, a class); a part's
 * method the part's file declares no function for; no function of the name at all.
 */
function lostReceiver(P, b, fx, file) {
  const name = b.receiver;
  const method = b.callee.includes('.');
  const asked = method ? name : P.importedAs.get(b.callee) || name;          // the name its file exports it by
  const named = (n) => (n.type === 'Identifier' ? n.name : String(n.value));
  const top = fx.ast.body;
  let form = '', fix = '';
  if (asked !== name) {
    form = `${asked === 'default' ? `page.js imports ${file}'s default export as ${name}` : asked === '*' ? `page.js imports ${file} whole as ${name}` : `page.js imports ${asked} from ${file} as ${name}`}, and the census asks ${file} for a function named ${name}`;
    fix = `teach receiverIn to ask ${file} for ${asked === 'default' ? 'its default export' : asked === '*' ? 'the module whole' : `the name it exports, ${asked}`} (readPage keeps how page.js imports it: importedAs)`;
  }
  // re-exported: `export { f } from './x.js'` (or `{ g as f }`), imported and exported again, or `export * from`
  let from = null;
  if (!form) for (const s of top) {
    if (s.type === 'ExportNamedDeclaration' && s.source) for (const sp of s.specifiers) if (named(sp.exported) === asked) {
      from = s.source.value;
      form = named(sp.local) === asked ? `${file} re-exports ${asked} from ${from}` : `${file} re-exports ${named(sp.local)} of ${from} as ${asked}`;
    }
    if (s.type === 'ImportDeclaration') for (const sp of s.specifiers) if (sp.local.name === asked) { from = s.source.value; form = `${file} imports ${asked} from ${from} and exports it again`; }
  }
  if (!form) { const all = top.find((s) => s.type === 'ExportAllDeclaration' && !s.exported); if (all) { from = all.source.value; form = `${file} re-exports every name of ${from} (export *)`; } }
  if (from) { form += ', which the census does not follow'; fix = `teach census() to follow it into ${from}, where it takes a bag's file for receiverIn`; }
  // held as anything but a function: made by a call (`export const f = make(1)`), or a class
  if (!form) for (const s0 of top) {
    const s = s0.type === 'ExportNamedDeclaration' || s0.type === 'ExportDefaultDeclaration' ? s0.declaration : s0;
    if (!s) continue;
    const held = s.type === 'ClassDeclaration' && s.id && s.id.name === asked ? s
      : s.type === 'VariableDeclaration' ? (s.declarations.find((d) => d.id.type === 'Identifier' && d.id.name === asked && d.init) || {}).init : null;
    if (!held) continue;
    const text = fx.code.slice(held.start, held.end).replace(/\s+/g, ' ');
    const by = held.type === 'ClassDeclaration' ? 'as a class' : held.type === 'CallExpression' || held.type === 'NewExpression' ? `by a call, ${text.length > 60 ? text.slice(0, 59) + '…' : text}` : `as ${text.length > 60 ? text.slice(0, 59) + '…' : text}`;
    form = `${file} holds ${asked} ${by}, not a function the census reads`;
    fix = 'teach receiverIn to read the function it is, or, where none can be read, name this form where census() says why it reads no receiver (as it names a factory page.js declares itself), so that the bag stands whole by its form';
    break;
  }
  if (!form) {
    form = method ? `${file} declares no function named ${name}, the method page.js calls on ${b.callee.split('.')[0]} (a method of an object, or a function of another name)` : `${file} declares no function named ${asked}`;
    fix = `teach receiverIn where ${file} makes ${name}, or name the form where census() says why it reads no receiver`;
  }
  return {
    why: `${RECEIVER_LOST}: ${form}`,
    remedy: `Until the census reads it, it calls no key of this bag unread, and B leaves the bag whole. The remedy is the census's, in ${TABLE_FILE}: ${fix}; then \`${CENSUS_INIT}\` if the census moved. A feature never meets this (${TREE_FLAG}=1 asks for it).`,
  };
}
/**
 * What the receivers' tree test says where the census finds no receiver for a bag: one line a bag, with its place,
 * the form and the remedy (lostReceiver). [] when every receiver is found.
 */
export function receiverRemedy(c) {
  return c.bags.filter((b) => b.unread === null && b.why.startsWith(RECEIVER_LOST)).map((b) => `${b.id} (src/page.js:${b.line}, its factory from ${b.file}): ${b.why}. ${b.remedy}`);
}

/**
 * The places a write lands: the member expressions of an assignment's target, taken apart as far as it goes
 * (`({ a: page.view.m, b: [page.hand.glide] } = …)`, `[x, page.pane.sc] = …`), or the target itself.
 */
function targetMembers(t, out = []) {
  if (!t) return out;
  switch (t.type) {
    case 'MemberExpression': out.push(t); break;
    case 'ObjectPattern': for (const q of t.properties) targetMembers(q.type === 'RestElement' ? q.argument : q.value, out); break;
    case 'ArrayPattern': for (const q of t.elements) targetMembers(q, out); break;
    case 'AssignmentPattern': targetMembers(t.left, out); break;
    case 'RestElement': targetMembers(t.argument, out); break;
    default: break;
  }
  return out;
}
const RECORD_NAMES = new Set(Object.keys(RECORDS));
/** A text where a record's chain could stand on any head: a record's name between dots (`.view.`, `.view?.`). */
const RECORD_BETWEEN_DOTS = new RegExp(`\\.\\s*(?:${Object.keys(RECORDS).join('|')})\\s*\\??\\.`);
/** `page`, or `<x>.page` (a part that reads its keys off deps.): the head a field's chain stands on. */
const isPageHead = (h, root) => (h.type === 'Identifier' && h.name === root) || (h.type === 'MemberExpression' && !h.computed && !h.optional && h.property.type === 'Identifier' && h.property.name === root);

/**
 * Does a scope declare `page` as the state: `const page = createPageState(…)` (page.js's façade, or its head after S),
 * or `{ page }` taken from a bag (`const { …, page } = deps`, `function f({ page })`)? (references' scopes.)
 */
function declaresStatePage(scope, root) {
  const n = scope.node;
  const isPageKey = (q) => q.type === 'Property' && !q.computed && q.key.type === 'Identifier' && q.key.name === root;
  const fromPattern = (pat) => !!pat && pat.type === 'ObjectPattern' && pat.properties.some((q) => isPageKey(q)
    && (q.value.type === 'Identifier' ? q.value.name === root : q.value.type === 'AssignmentPattern' && q.value.left.type === 'Identifier' && q.value.left.name === root));
  if (scope.kind === 'params') return n.params.some((p) => fromPattern(p.type === 'AssignmentPattern' ? p.left : p));
  const stmts = scope.kind === 'module' || scope.kind === 'block' || scope.kind === 'body' ? n.body : scope.kind === 'switch' ? n.cases.flatMap((c) => c.consequent) : scope.kind === 'for' ? [n.init || n.left] : [];
  for (const s0 of stmts) {
    const s = s0 && s0.type === 'ExportNamedDeclaration' ? s0.declaration : s0;
    if (!s || s.type !== 'VariableDeclaration') continue;
    for (const d of s.declarations) {
      if (d.id.type === 'Identifier' && d.id.name === root && d.init && d.init.type === 'CallExpression' && calleeName(d.init.callee) === 'createPageState') return true;
      if (fromPattern(d.id)) return true;
    }
  }
  return false;
}

/**
 * What one file writes of the page's state through a chain, and the forms through which it could write a field the
 * census cannot name. writes: [{ field, node }] (an assignment's target, taken apart; ++ and --; delete). unseen:
 * [{ what, line }]: a record taken whole (`const v = page.view`, handed on), reached by a computed key
 * (`page.view[k]`), taken apart (`const { view } = page`), or a name that is no field of its record (`page.view.x`);
 * and (the second review's should S-b) the page itself going where a chain of it is no longer `page.<rec>.<field>`:
 * the state's `page` (bound by `const page = createPageState(…)`, by `{ page }` taken from a bag, or any `page` that
 * heads a chain of a record) anywhere but at the head of a chain or as a bag's `page` in page.js (handed on whole,
 * `page[k]`, `page.x`); `<x>.page` anywhere but at the head of a chain; `page['view']`, a record by a string key,
 * whatever `page` is; `{ page: other }`, the page taken under another name; and a record's chain on another head
 * (`st.view.m`). (A local named `page` that heads no chain of a record, as build-watch.js's and plan-pattern.js's, is
 * none of these.) isBagPage(node): the census says which `page` of page.js is a bag's.
 */
function chainForms(ast, root = ROOT, { isBagPage = () => false } = {}) {
  const writes = [], unseen = [];
  const parent = new Map();
  const carried = [];                                // every <x>.page, x a name: { x, heads, what, line }
  const at = (n) => n.loc.start.line;
  const isRecordKey = (p) => p.type === 'Literal' && typeof p.value === 'string' && RECORD_NAMES.has(p.value);
  const headName = (h) => (h.type === 'ThisExpression' ? 'this' : calleeName(h) || '(…)');
  eachNode(ast, (n, anc) => {
    if (anc.length > 1) parent.set(n, anc[anc.length - 2]);
    const p = anc[anc.length - 2];
    // a record's chain on another head: st.view.m
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && n.object.type === 'MemberExpression' && !n.object.computed
      && n.object.property.type === 'Identifier' && REC_OF.get(n.property.name) === n.object.property.name && !isPageHead(n.object.object, root)) {
      unseen.push({ what: `${headName(n.object.object)}.${n.object.property.name}.${n.property.name}: a chain of the page's records on another name`, line: at(n) });
    }
    // a record by a string key, whatever page is: page['view'], deps.page['view']
    if (n.type === 'MemberExpression' && n.computed && isRecordKey(n.property) && isPageHead(n.object, root)) unseen.push({ what: `${root}[${JSON.stringify(n.property.value)}]: a record reached by a string key`, line: at(n) });
    // <x>.page, for the pass below: anywhere but at the head of a chain of a record, if x carries the state
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && n.property.name === root && n.object.type === 'Identifier') {
      const heads = !!p && p.type === 'MemberExpression' && p.object === n && !p.computed && p.property.type === 'Identifier' && RECORD_NAMES.has(p.property.name);
      let what = null;
      if (!heads && p && p.type === 'MemberExpression' && p.object === n) {
        if (p.computed) { if (!isRecordKey(p.property)) what = `${n.object.name}.${root}[…]: a record reached by a computed key`; }
        else what = `${n.object.name}.${root}.${p.property.name || '#'}: no record of the page`;
      } else if (!heads) what = `${n.object.name}.${root}: the page handed on whole`;
      carried.push({ x: n.object, heads, what, line: at(n) });
    }
    // the page taken from a bag under another name, or taken apart there: { page: st }, { page: { view } }
    if (n.type === 'ObjectPattern') {
      for (const q of n.properties) {
        if (q.type !== 'Property' || q.computed || !((q.key.type === 'Identifier' && q.key.name === root) || (q.key.type === 'Literal' && q.key.value === root))) continue;
        const v = q.value.type === 'AssignmentPattern' ? q.value.left : q.value;
        if (!(v.type === 'Identifier' && v.name === root)) unseen.push({ what: `${root} taken under another name, or taken apart`, line: at(q) });
      }
    }
    let ts = null;
    if (n.type === 'AssignmentExpression') ts = targetMembers(n.left);
    else if (n.type === 'UpdateExpression' || (n.type === 'UnaryExpression' && n.operator === 'delete')) ts = targetMembers(n.argument);
    else if ((n.type === 'ForInStatement' || n.type === 'ForOfStatement') && n.left.type !== 'VariableDeclaration') ts = targetMembers(n.left);
    if (ts) for (const t of ts) {
      if (t.computed || t.property.type !== 'Identifier' || t.object.type !== 'MemberExpression') continue;
      const o = t.object;
      if (!o.computed && o.property.type === 'Identifier' && isPageHead(o.object, root) && REC_OF.get(t.property.name) === o.property.name) writes.push({ field: t.property.name, node: n });
    }
    // a record's forms: page.<rec> must be followed by .<one of its fields>
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier' && RECORD_NAMES.has(n.property.name) && isPageHead(n.object, root)) {
      const p = anc[anc.length - 2];
      const rec = n.property.name;
      if (p && p.type === 'MemberExpression' && p.object === n) {
        if (p.computed) unseen.push({ what: `${root}.${rec}[…]: a field reached by a computed key`, line: n.loc.start.line });
        else if (p.property.type === 'Identifier' && REC_OF.get(p.property.name) !== rec) unseen.push({ what: `${root}.${rec}.${p.property.name}: no field of ${rec}`, line: n.loc.start.line });
      } else unseen.push({ what: `${root}.${rec}: the record taken whole`, line: n.loc.start.line });
    }
    // page taken apart into its records
    const destructured = n.type === 'VariableDeclarator' ? (n.init && isPageHead(n.init, root) ? n.id : null)
      : n.type === 'AssignmentExpression' && n.operator === '=' && isPageHead(n.right, root) ? n.left : null;
    if (destructured && destructured.type === 'ObjectPattern' && destructured.properties.some((q) => q.type === 'RestElement' || q.computed || (q.key.type === 'Identifier' && RECORD_NAMES.has(q.key.name)))) {
      unseen.push({ what: `${root} taken apart into its records`, line: n.loc.start.line });
    }
  });
  // the bindings: the state's page anywhere but at the head of a chain of a record (or as a bag's page in page.js); and
  // <x>.page anywhere but at the head of one, where x (by its binding) heads such a chain somewhere in the file, so
  // carries the state (a part's deps): another x's .page (unfoldview.js's alpha.page, an opacity) is no state
  const refs = new Map();                            // the page's binding's scope (null: free) → its references
  const scopeOf = new Map();                         // every reference's node → its binding's scope
  references(ast, (r) => {
    scopeOf.set(r.node, r.scope || null);
    if (r.name === root) { const k = r.scope || null; if (!refs.has(k)) refs.set(k, []); refs.get(k).push(r); }
  });
  const carriers = new Map();                        // `<scope start>:<name>` → its <x>.page uses
  for (const c of carried) {
    const s = scopeOf.get(c.x);
    const k = `${s ? s.node.start + ':' + s.kind : 'free'}:${c.x.name}`;
    if (!carriers.has(k)) carriers.set(k, []);
    carriers.get(k).push(c);
  }
  for (const cs of carriers.values()) if (cs.some((c) => c.heads)) for (const c of cs) if (c.what) unseen.push({ what: c.what, line: c.line });
  const headsChain = (r) => { const p = parent.get(r.node); return !!p && p.type === 'MemberExpression' && p.object === r.node && !p.computed && p.property.type === 'Identifier' && RECORD_NAMES.has(p.property.name); };
  for (const [scope, rs] of refs) {
    if (!rs.some(headsChain) && !(scope && declaresStatePage(scope, root))) continue;   // a local of the name, not the state
    for (const r of rs) {
      if (headsChain(r)) continue;
      const p = parent.get(r.node);
      if (p && p.type === 'Property' && p.value === r.node && isBagPage(r.node)) continue;
      if (p && p.type === 'MemberExpression' && p.object === r.node) {
        if (p.computed) { if (!isRecordKey(p.property)) unseen.push({ what: `${root}[…]: a record reached by a computed key`, line: at(r.node) }); }
        else unseen.push({ what: `${root}.${p.property.name || '#'}: no record of the page`, line: at(r.node) });
      } else unseen.push({ what: `${root}: the page handed on whole${r.write ? ' (written to)' : ''}`, line: at(r.node) });
    }
  }
  return { writes, unseen: unseen.sort((x, y) => x.line - y.line || (x.what < y.what ? -1 : x.what > y.what ? 1 : 0)) };
}

/** The name a bag's key goes by in the census: its own, `[computed]`, or `...` for a spread. */
const keyName = (k) => (k.key === null ? '[computed]' : k.key);

/**
 * The census of the page's state: for each bag, the keys it hands by name (\`page\`, the record itself, not counted in a page part's bag),
 * its getters and setters of a field with the field each gets or sets, and the keys its receiver never reads; for
 * each field, the files that write it: page.js itself (its own writes outside its bags and outside the façade, whose
 * accessors are the façade and not page.js writing; F's --check holds what the façade holds), the receiver of a setter
 * or of a closure that writes it, and any file of src/ that writes page.<rec>.<field> (in page.js, a write inside a bag
 * is the bag's receiver's); and the forms through which a file could write a field the census cannot name (unseen:
 * chainForms says which: a record taken whole, by a computed or string key, or taken apart; a name no field of its
 * record; the page handed on, or taken under another name; a record's chain on another head). A bag's key `page` is
 * the record itself and not counted only where it hands page.js's state to one of the ten page parts (F's bags); handed
 * to an engine's bag, it is a key like any other, and the page handed on whole. readFile(rel) gives a file of the tree
 * ('src/page.js'); files: every file of src/ to read for writes ('src/…'), which the caller lists (this file lists no
 * folder: tools/state-census.mjs and the test do).
 */
export function census(readFile, { root = ROOT, files = null } = {}) {
  if (!Array.isArray(files)) throw new Error('census: hand it the files of src/ to read for writes (files: [\'src/…\']); tools/state-census.mjs lists them');
  const P = readPage(readFile('src/page.js'));
  const facade = findFacade(P, root);
  const inFacade = (n) => !!facade && n.start >= facade.a && n.end <= facade.b;
  // a bag's `page` that is the page's state (page.js's `const page = createPageState(…)`, the façade or the head after
  // S) is the record itself, and not counted, in a bag of the ten page parts, where F hands it; a key `page` that hands
  // anything else is a key like any other (the second review's note N-c), and so is the state handed to any other bag
  // (an engine's: the third look's should S-1, spec §1 "the engines keep their narrow getters"), which is also the page
  // handed on whole
  const statePage = (v) => !!facade && !!v && v.type === 'Identifier' && v.name === root && P.refs.some((r) => r.node === v && r.top);
  const isStatePageKey = (k) => k.key === root && k.node.type === 'Property' && !k.node.computed && statePage(k.node.value);
  const partBag = (b) => PAGE_PARTS.includes(String(b.file).replace(/^\.\//, ''));
  const bagPages = new Set();
  for (const b of P.bags) if (partBag(b)) for (const q of b.obj.properties) if (q.type === 'Property' && !q.computed && q.key.type === 'Identifier' && q.key.name === root && statePage(q.value)) bagPages.add(q.value);
  const facts = new Map();
  const factsOf = (file) => {
    if (!facts.has(file)) { let code = null; try { code = readFile('src/' + file); } catch { code = null; } facts.set(file, code === null ? null : fileFacts(code)); }
    return facts.get(file);
  };
  const bags = [];
  const writers = new Map(FIELDS.map((f) => [f.name, new Set()]));
  for (const b of P.bags) {
    const file = String(b.file).replace(/^\.\//, '');
    const keys = bagKeys(P, b, root).filter((k) => !(partBag(b) && isStatePageKey(k)));
    const of = {};
    for (const k of keys) if ((k.kind === 'get' || k.kind === 'set') && REC_OF.has(k.of)) of[keyName(k)] = `${k.kind} ${k.of}`;
    const getters = keys.filter((k) => k.kind === 'get' && REC_OF.has(k.of)).length;
    const setters = keys.filter((k) => k.kind === 'set' && REC_OF.has(k.of)).length;
    for (const k of keys) {
      if (k.kind === 'set' && REC_OF.has(k.of)) writers.get(k.of).add(file);
      if (k.kind === 'writer') for (const w of k.writes) if (writers.has(w)) writers.get(w).add(file);
    }
    let unread = null, why = '', remedy = '';
    const fx = /^\(/.test(file) ? null : factsOf(file);
    const fn = fx ? receiverIn(fx, b) : null;
    // (a bag whose factory page.js does not import names its own form: the fifth look's should S5-3, V7; one whose
    // receiver its file does not declare names its form and its remedy: the sixth look's should S6-1)
    if (!fx) why = file === '(page)' ? `its factory, ${b.callee}, is not imported: page.js's own function, or a global, where the census reads no receiver` : /^\(/.test(file) ? `a method of ${b.callee.split('.')[0]}, which no factory page.js imports makes: the census reads no receiver` : 'its file is not read';
    else if (!fn) ({ why, remedy } = lostReceiver(P, b, fx, file));
    else {
      const read = readsOfParam(fx, fn, b.call.arguments.indexOf(b.obj));
      if (read === null) why = 'the bag escapes where the census cannot follow it';
      else unread = keys.map((k) => k.key).filter((k) => k && !read.has(k)).sort();
    }
    const names = keys.map(keyName).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
    bags.push({ id: b.id, file, line: b.line, handed: keys.length, getters, setters, keys: names, of: Object.fromEntries(Object.entries(of).sort(([x], [y]) => (x < y ? -1 : 1))), unread, why, ...(remedy ? { remedy } : {}) });
  }
  // page.js's own writes of its lets (outside its bags and its façade)
  for (const r of P.refs) if (r.top && r.write && REC_OF.has(r.name) && !r.bag && !inFacade(r.node)) writers.get(r.name).add('page.js');
  // every file's writes of a chain, and what the census cannot see
  const unseen = [];
  const take = (ast, file) => {
    const f = chainForms(ast, root, file === 'page.js' ? { isBagPage: (node) => bagPages.has(node) } : {});
    for (const w of f.writes) {
      const bag = file === 'page.js' ? P.bags.find((b) => b.obj.start <= w.node.start && w.node.end <= b.obj.end) : null;
      writers.get(w.field).add(bag ? String(bag.file).replace(/^\.\//, '') : file);
    }
    // (src/page-state.js, F's, makes the records: it holds them whole by its nature, and is no form the census lacks)
    if (file !== 'page-state.js') for (const u of f.unseen) unseen.push(`${file}:${u.line} ${u.what}`);
  };
  take(P.ast, 'page.js');
  const others = [...new Set(files)].filter((rel) => rel !== 'src/page.js' && /^src\/.+\.(?:m|c)?js$/.test(rel)).sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  for (const rel of others) {
    const file = rel.slice('src/'.length);
    const code = facts.has(file) && facts.get(file) ? null : readFile(rel);
    // (a file that names no `page` cannot hold a chain of it: an identifier or a property of that name holds its
    // letters, or an escape of them; nor a record's chain on another name unless a record's name stands between dots)
    if (code !== null && !code.includes(root) && !code.includes('\\u') && !RECORD_BETWEEN_DOTS.test(code)) continue;
    take(code === null ? facts.get(file).ast : parse(code), file);
  }
  const sum = (k) => bags.reduce((s, b) => s + b[k], 0);
  return {
    bags,
    writers: Object.fromEntries(FIELDS.map(({ name }) => [name, [...writers.get(name)].sort()])),
    unseen,
    looked: others.length + 1,
    totals: { bags: bags.length, handed: sum('handed'), getters: sum('getters'), setters: sum('setters'), unread: bags.reduce((s, b) => s + (b.unread ? b.unread.length : 0), 0), unknown: bags.filter((b) => b.unread === null).length },
  };
}

/**
 * The census as its baseline keeps it: only what may only fall. Each bag's keys by name and its getters' and setters'
 * fields (a key swapped for another, or a getter made one of another field, keeps the counts and changes the names),
 * with their counts; each field's writers; the forms the census cannot see; the totals. (The unread keys are no
 * measure: a reader lane makes the getters it moves unread, and the bags lane takes them out.)
 */
export function censusMeasures(c) {
  return {
    bags: Object.fromEntries(c.bags.map((b) => [b.id, { file: b.file, handed: b.handed, getters: b.getters, setters: b.setters, keys: b.keys, of: b.of }])),
    writers: c.writers,
    unseen: c.unseen,
    totals: { handed: c.totals.handed, getters: c.totals.getters, setters: c.totals.setters },
  };
}
const countsOf = (list) => { const m = new Map(); for (const x of list) m.set(x, (m.get(x) || 0) + 1); return m; };
/**
 * The ratchet: each measure of a census against its baseline. rose: what the baseline does not allow (a bag it does
 * not know, a key it does not list for that bag, a getter or setter of another field, a number above it, a writer it
 * does not list, a form it cannot see that it does not list, a total above it); fell: what is lower (the baseline may
 * be tightened to it). A baseline whose totals are not the sums of its bags is refused: it was changed by hand. The
 * census passes when nothing rose.
 */
export function ratchet(measures, baseline) {
  const rose = [], fell = [];
  const bb = baseline.bags || {};
  for (const [id, m] of Object.entries(measures.bags)) {
    const b = bb[id];
    if (!b) { if (m.handed || m.getters || m.setters) rose.push(id + ': a bag the baseline does not know (' + m.handed + ' keys: ' + m.keys.join(', ') + ')'); continue; }
    for (const k of ['handed', 'getters', 'setters']) { if (m[k] > b[k]) rose.push(id + '.' + k + ': ' + b[k] + ' → ' + m[k]); else if (m[k] < b[k]) fell.push(id + '.' + k + ': ' + b[k] + ' → ' + m[k]); }
    if (!Array.isArray(b.keys) || !b.of) { rose.push(id + ': the baseline holds no names for this bag (an old baseline: --init it again)'); continue; }
    const now = countsOf(m.keys), was = countsOf(b.keys);
    for (const [k, n] of now) if (n > (was.get(k) || 0)) rose.push(`${id}: a key the baseline does not list, ${k}${was.get(k) ? ` (${n} times, the baseline ${was.get(k)})` : ''}`);
    for (const [k, n] of was) if (n > (now.get(k) || 0)) fell.push(`${id}: no longer hands ${k}`);
    for (const [k, v] of Object.entries(m.of)) if (b.of[k] !== v) rose.push(`${id}.${k}: ${v}, the baseline ${b.of[k] ? b.of[k] : 'no getter or setter of a field'}`);
    for (const [k, v] of Object.entries(b.of)) if (m.of[k] !== v && !(k in m.of)) fell.push(`${id}.${k}: no longer the ${v.split(' ')[0]}ter of ${v.split(' ')[1]}`);
  }
  for (const id of Object.keys(bb)) if (!measures.bags[id]) fell.push(id + ': gone');
  for (const [f, ws] of Object.entries(measures.writers)) {
    const was = (baseline.writers || {})[f] || [];
    for (const w of ws) if (!was.includes(w)) rose.push(f + ': a writer the baseline does not list, ' + w);
    for (const w of was) if (!ws.includes(w)) fell.push(f + ': no longer written by ' + w);
  }
  if (!Array.isArray(baseline.unseen)) rose.push('the baseline holds no list of the forms the census cannot see (an old baseline: --init it again)');
  else {
    // (by its words and file, not its line: a line moves when lines above it come or go)
    const key = (u) => u.replace(/^([^:]+):\d+ /, '$1 ');
    const now = countsOf(measures.unseen.map(key)), was = countsOf(baseline.unseen.map(key));
    for (const [u, n] of now) if (n > (was.get(u) || 0)) rose.push(`a form the census cannot see: ${measures.unseen.find((x) => key(x) === u)}`);
    for (const [u, n] of was) if (n > (now.get(u) || 0)) fell.push(`no longer: ${u}`);
  }
  // the totals: the baseline's own must be the sums of its bags, and the tree's may not be above them
  const sums = { handed: 0, getters: 0, setters: 0 };
  for (const b of Object.values(bb)) for (const k of Object.keys(sums)) sums[k] += b[k] || 0;
  for (const k of Object.keys(sums)) {
    const t = baseline.totals ? baseline.totals[k] : undefined;
    if (t !== sums[k]) rose.push(`the baseline's totals.${k} is ${t}, and its bags' ${k} sum to ${sums[k]}: the baseline was changed by hand`);
    else if (measures.totals[k] > t) rose.push(`totals.${k}: ${t} → ${measures.totals[k]}`);
    else if (measures.totals[k] < t) fell.push(`totals.${k}: ${t} → ${measures.totals[k]}`);
  }
  return { rose, fell, ok: rose.length === 0 };
}

// ───────────────────────────────── the census's baseline: who raises it, and who lowers it ───────────────────────────
// The refactor runs during feature work and must not slow it (his word of Mon 14 Dec 2026, on golden frames: "the point
// of golden frames is to simply refactor during regular feature development. It just slows things down"). So the
// census, like every test of today's tree, is held only where a state lane asks for it (ORBIFLOW_STATE_TREE=1), and a
// feature pays nothing (the fifth look's must M5-1: a new let a bag reaches still cost a feature seven edits of this
// lane's files after the one command the round before had promised it). A state lane absorbs what features added as its
// first commit, and its own work may only lower the census.
/** The census's baseline as a path of the tree, and the two commands that write it. */
export const CENSUS_BASELINE = 'test/state-census.baseline.json';
export const CENSUS_INIT = 'node tools/state-census.mjs --init';
export const CENSUS_TIGHTEN = 'node tools/state-census.mjs --tighten';
/** The census's own word on who may change its baseline: `state-census --help` prints it, and this file's head and
 * tools/state-census.mjs's say it in the same words (test/state-move.test.js holds both). */
export const CENSUS_WHO = `Who raises the census, and who lowers it. ${CENSUS_BASELINE} is the refactor's ratchet, held only where the tree's tests are asked for (${TREE_FLAG}=1): a feature never meets it, and pays nothing. A state lane absorbs what features added since the baseline was made as its own first commit, before its own work: \`${CENSUS_INIT}\`, then ${CENSUS_BASELINE} committed, its rise named in the commit message with the commits that brought it (--init lists what rose). In the lane's own work the census may only fall: it lowers it with \`${CENSUS_TIGHTEN}\`, and a rise there stops the lane (spec-state §3).`;
/** The word on the tree's own tests: this file's head says it, and both command lines' --help print it. */
export const TREE_WORD = `The tree's own tests run only when asked. test/state-move.test.js holds the tool on made-up trees in every run, and holds today's tree (the table against src/page.js, the store, the façade and the ten readers of the tree, the independent count, B's account, the committed census baseline) only with ${TREE_FLAG}=1; without it each of those says in one line that it was not asked for, and how to ask. So no feature ever meets them (his word of Mon 14 Dec 2026: a refactor's tools never slow feature work). A state lane runs them first, on the main it branches from: \`${TREE_ASK}\`. Where features have moved page.js since the table and the baseline were last made, the lane absorbs that as its own first commit, before its own work: for each new let a bag reaches, one row (its name in a record of RECORDS in ${TABLE_FILE} if it holds state, in PARTS if it holds a made object; every count follows the table, so the row is the whole of it), and the census baseline by \`${CENSUS_INIT}\`, its rise named with the commits that brought it. Each failure of a tree test names its remedy.`;
/** The sentence each refusal of a rise ends with: who meets it, what that one runs and commits, and when a rise stops a lane. */
export const CENSUS_RAISE = `The census rose above the baseline: a change since it was made added state to the page (the ROSE lines above; \`git log --oneline -S '<a name of a ROSE line>' -- src/\` finds the commit that brought it). A state lane meets this first, on the main it branches from, and absorbs it as its own first commit, before its own work: run \`${CENSUS_INIT}\`, then commit ${CENSUS_BASELINE}, the rise named in the commit message with the commits that brought it. In the lane's own work after that the census may only fall: a rise there stops the lane (spec-state §3), and \`${CENSUS_TIGHTEN}\` lowers it.`;
/** The baseline's \`about\`, its first key: what it holds, and who may change it. */
export const CENSUS_ABOUT = 'The census of the page\'s state (tools/state-census.mjs; spec-state §1): what may only fall in the refactor\'s own lanes. bags: each bag page.js hands a part, by its call (a second bag of one call is #2), with the keys it hands by name (page, the record itself, not counted in a bag of the ten page parts; handed to any other bag it is a key like any other), how many, and its getters and setters of a field with the field each gets or sets (of). writers: each field\'s files that write it (page.js outside its bags and its façade, the receiver of a setter or of a closure that writes it, any file of src/ that writes page.<rec>.<field>). unseen: the forms through which a file could write a field the census cannot name. totals: the sums of the bags. Held only where the tree\'s tests are asked for (ORBIFLOW_STATE_TREE=1), so never in a feature\'s run: a state lane absorbs what features added as its first commit (--init, its rise named with the commits that brought it), and in its own work only lowers it (--tighten).';
/** The baseline's text, as --init and --tighten write it. */
export const censusBaselineText = (measures) => JSON.stringify({ about: CENSUS_ABOUT, ...measures }, null, 1) + '\n';

/**
 * What tools/state-census.mjs does with its baseline, with no file system, so that a test holds it whole: 'check' holds
 * the census to the baseline (exit 1 on a rise, which it names, and then the sentence CENSUS_RAISE); 'tighten' lowers
 * the baseline to what fell (refused while anything rose); 'init' writes the baseline from the census, over the one
 * there if there is one, and lists what rose and fell against it, for the commit message. census: census()'s result;
 * baseline: the baseline there, parsed, or null; unreadable: why the file there could not be parsed (init writes over
 * it; check and tighten stop); file: the baseline's name to say. Returns { exit, lines, write }: write is the
 * baseline's new text, or null (write nothing).
 */
export function censusCommand(mode, { census: c, baseline = null, unreadable = '', file = CENSUS_BASELINE } = {}) {
  if (!['init', 'check', 'tighten'].includes(mode)) throw new Error(`censusCommand: the mode is init, check or tighten, not ${mode}`);
  const measures = censusMeasures(c);
  const lines = [];
  if (mode === 'init') {
    lines.push(`state-census: wrote ${file}: ${c.totals.bags} bags, ${c.totals.handed} keys, ${c.totals.getters} getters and ${c.totals.setters} setters of a field; ${c.unseen.length} forms it cannot see; ${c.looked} files of src/ read for writes`);
    if (unreadable) lines.push(`state-census: the file that was there could not be read (${unreadable}); written over`);
    else if (baseline) {
      const r = ratchet(measures, baseline);
      if (!r.rose.length && !r.fell.length) lines.push('state-census: the baseline that was there holds the same measures');
      else {
        lines.push(`state-census: against the baseline that was there, ${r.rose.length} measures rose and ${r.fell.length} fell${r.rose.length ? ' (name the rise in the commit message of the change that adds this state)' : ''}:`);
        for (const x of r.rose) lines.push(`  ROSE ${x}`);
        for (const x of r.fell) lines.push(`  fell ${x}`);
      }
    }
    return { exit: 0, lines, write: censusBaselineText(measures) };
  }
  if (unreadable) return { exit: 2, lines: [`state-census: the baseline at ${file} cannot be read (${unreadable}); \`${CENSUS_INIT}\` writes it again`], write: null };
  if (!baseline) return { exit: 2, lines: [`state-census: no baseline at ${file}; \`${CENSUS_INIT}\` writes one`], write: null };
  const r = ratchet(measures, baseline);
  const bagSum = (k) => Object.values(baseline.bags || {}).reduce((s, b) => s + (b[k] || 0), 0);
  lines.push(`state-census --${mode}: ${c.totals.bags} bags, ${c.totals.handed} keys (the baseline ${baseline.totals && baseline.totals.handed}, its bags' sum ${bagSum('handed')}), ${c.totals.getters} getters (${baseline.totals && baseline.totals.getters}, ${bagSum('getters')}), ${c.totals.setters} setters (${baseline.totals && baseline.totals.setters}, ${bagSum('setters')}); ${c.unseen.length} forms it cannot see (${Array.isArray(baseline.unseen) ? baseline.unseen.length : 'none listed'}); ${c.looked} files of src/ read for writes`);
  for (const x of r.rose) lines.push(`  ROSE ${x}`);
  for (const x of r.fell) lines.push(`  fell ${x}`);
  if (!r.ok) {
    lines.push(`state-census: ${r.rose.length} measures rose above ${file}${mode === 'tighten' ? '; nothing written' : ''}.`, CENSUS_RAISE);
    return { exit: 1, lines, write: null };
  }
  if (mode === 'tighten') {
    if (!r.fell.length) { lines.push('state-census: nothing fell; the baseline stands'); return { exit: 0, lines, write: null }; }
    lines.push(`state-census: the baseline lowered by ${r.fell.length} measures (${file})`);
    return { exit: 0, lines, write: censusBaselineText(measures) };
  }
  lines.push(r.fell.length ? `state-census: ok; ${r.fell.length} measures fell (\`${CENSUS_TIGHTEN}\` lowers the baseline to them)` : 'state-census: ok, at the baseline');
  return { exit: 0, lines, write: null };
}

// ──────────────────────────────────────────────── mode `bags` (spec-state §3, wave 3) ──────────────────────────────
/** Can a value be dropped from a bag with nothing else lost: working it out calls nothing, writes nothing. */
export function sideEffectFree(n) {
  if (!n) return true;
  switch (n.type) {
    case 'Identifier': case 'Literal': case 'ThisExpression': case 'ArrowFunctionExpression': case 'FunctionExpression': case 'ClassExpression':
      return n.type !== 'ClassExpression' || (!n.superClass && n.body.body.every((el) => !el.computed && !el.static));
    case 'TemplateLiteral': return n.expressions.every(sideEffectFree);
    case 'ArrayExpression': return n.elements.every((e) => !e || (e.type !== 'SpreadElement' && sideEffectFree(e)));
    case 'ObjectExpression': return n.properties.every((q) => q.type === 'Property' && !q.computed && sideEffectFree(q.value));
    case 'MemberExpression': return !n.computed && sideEffectFree(n.object);
    case 'UnaryExpression': return n.operator !== 'delete' && sideEffectFree(n.argument);
    case 'BinaryExpression': case 'LogicalExpression': return sideEffectFree(n.left) && sideEffectFree(n.right);
    case 'ConditionalExpression': return sideEffectFree(n.test) && sideEffectFree(n.consequent) && sideEffectFree(n.alternate);
    default: return false;
  }
}

/** Edits that take properties out of a bag, kept in its own form (dropRuns). */
function dropKeys(code, obj, drop) {
  if (drop.length === obj.properties.length) throw new Error('bags: every key of the bag at line ' + obj.loc.start.line + ' would leave it');
  return dropRuns(code, obj.properties, drop, 'drop');
}

/**
 * The bags lane (B): every key no receiver reads leaves its bag (or only the bags named), but \`page\` and a key
 * whose value calls or writes something as the bag is made (each listed). readFile(rel) gives a file of the tree; page.js
 * is its 'src/page.js'; files: the files of src/, for the census.
 */
export function moveBags(readFile, { only = null, root = ROOT, files = null } = {}) {
  const code = readFile('src/page.js');
  const P = readPage(code);
  const c = census(readFile, { root, files });
  const known = new Set(c.bags.map((b) => b.id));
  if (only) for (const id of only) if (!known.has(id)) throw new Error('bags: page.js has no bag ' + id + ' (' + [...known].join(', ') + ')');
  const edits = [], taken = [], left = [];
  for (const b of P.bags) {
    if (only && !only.includes(b.id)) continue;
    const row = c.bags.find((x) => x.id === b.id);
    if (row.unread === null) { left.push({ bag: b.id, key: '*', why: row.why }); continue; }
    const drop = [];
    for (const q of b.obj.properties) {
      // a spread hands what the census counts as one key, `...`, which no receiver reads by that name: B takes no key
      // out of it, and lists it (the fifth look's should S5-3, V10: it was neither taken nor listed)
      if (q.type === 'SpreadElement') { if (row.unread.includes('...')) left.push({ bag: b.id, key: '...', why: 'a spread: the census counts what it hands as one key, "...", and B takes no key out of it' }); continue; }
      if (q.type !== 'Property' || q.computed) continue;
      const key = q.key.type === 'Identifier' ? q.key.name : String(q.key.value);
      if (!row.unread.includes(key)) continue;
      // (a key `page` is counted only outside the page parts' bags, where the state handed is the census's rise: B
      // never takes it out, and says so)
      if (key === root) { left.push({ bag: b.id, key, why: `a key named ${root}, which B never takes out` }); continue; }
      if (!sideEffectFree(q.value)) { left.push({ bag: b.id, key, why: 'its value is worked out as the bag is made, and could do something' }); continue; }
      drop.push(q);
      taken.push({ bag: b.id, key, line: q.loc.start.line });
    }
    if (drop.length) edits.push(...dropKeys(code, b.obj, drop));
  }
  return { code: applyEdits(code, edits), edits, taken, left, census: c, only };
}

/**
 * B's account of the census's unread keys (in the bags it was asked to move), key by key: each is taken, or left with its reason (a spread, a value worked
 * out as the bag is made, a key named page); a bag whose receiver the census cannot read is left whole, `*`, and counts
 * no key. { unread, taken, left (keys), whole (bags), missing, extra, lines }: missing, an unread key B neither takes
 * nor lists; extra, a key B takes or lists that the census does not call unread; each named with its form. lines: what
 * a failure says (none when the account is whole), so that a test's message names the form, not a sum.
 */
export function bagsAccount(move) {
  const c = move.census;
  const form = (key) => (key === '...' ? 'a spread' : key === '[computed]' ? 'a key by a computed name' : 'a key');
  const counts = (list) => { const m = new Map(); for (const x of list) { const k = `${x.bag}\u0000${x.key}`; m.set(k, (m.get(k) || 0) + 1); } return m; };
  const unread = c.bags.filter((b) => !move.only || move.only.includes(b.id)).flatMap((b) => (b.unread || []).map((key) => ({ bag: b.id, key })));
  const leftKeys = move.left.filter((l) => l.key !== '*');
  const whole = move.left.filter((l) => l.key === '*');
  const have = counts([...move.taken, ...leftKeys]), want = counts(unread);
  const missing = [], extra = [];
  for (const [k, n] of want) for (let i = have.get(k) || 0; i < n; i++) { const [bag, key] = k.split('\u0000'); missing.push({ bag, key, form: form(key) }); }
  for (const [k, n] of have) for (let i = want.get(k) || 0; i < n; i++) { const [bag, key] = k.split('\u0000'); extra.push({ bag, key, form: form(key) }); }
  const lines = [];
  if (missing.length || extra.length) {
    lines.push(`bags: B's account of the keys nobody reads is not whole (${unread.length} unread on this tree; ${move.taken.length} taken, ${leftKeys.length} left with a reason, ${whole.length} bags left whole):`);
    for (const m of missing) lines.push(`  ${m.bag}: ${m.form}, ${JSON.stringify(m.key)}, is unread, and B neither takes it nor lists it: moveBags in ${TABLE_FILE} lists what it leaves, with its reason`);
    for (const m of extra) lines.push(`  ${m.bag}: ${m.form}, ${JSON.stringify(m.key)}, is taken or listed by B, and the census does not call it unread`);
    for (const w of whole) lines.push(`  (${w.bag}: left whole, ${w.why}; no key of it is counted)`);
  }
  return { unread: unread.length, taken: move.taken.length, left: leftKeys.length, whole: whole.map((w) => w.bag), missing, extra, lines };
}

/**
 * What the bags' move is held to: it parses; putting the keys back gives the base's text; and the census after it is
 * the census before less exactly the keys taken (each bag's keys, getters and setters by exactly its own), with every
 * bag it took from read whole now, and no writer gained.
 */
export function proveBags(readBase, newCode, move, { root = ROOT, files = null } = {}) {
  const res = { parses: false, unmoved: false, exactly: false, gained: [], stillUnread: [], differences: [] };
  try { parse(newCode); res.parses = true; } catch (e) { res.parseError = e.message; res.ok = false; return res; }
  const base = readBase('src/page.js');
  res.unmoved = invertEdits(newCode, base, move.edits) === base;
  const after = census((rel) => (rel === 'src/page.js' ? newCode : readBase(rel)), { root, files });
  const before = move.census;
  const P0 = readPage(base);
  for (const b of before.bags) {
    const a = after.bags.find((x) => x.id === b.id);
    const gone = move.taken.filter((t) => t.bag === b.id);
    const kinds = new Map(bagKeys(P0, P0.bags.find((x) => x.id === b.id), root).map((k) => [k.key, k]));
    const goneGet = gone.filter((t) => kinds.get(t.key).kind === 'get' && REC_OF.has(kinds.get(t.key).of)).length;
    const goneSet = gone.filter((t) => kinds.get(t.key).kind === 'set' && REC_OF.has(kinds.get(t.key).of)).length;
    if (!a) { res.differences.push(b.id + ': gone'); continue; }
    if (a.handed !== b.handed - gone.length) res.differences.push(b.id + '.handed: ' + b.handed + ' less ' + gone.length + ' is not ' + a.handed);
    if (a.getters !== b.getters - goneGet) res.differences.push(b.id + '.getters: ' + b.getters + ' less ' + goneGet + ' is not ' + a.getters);
    if (a.setters !== b.setters - goneSet) res.differences.push(b.id + '.setters: ' + b.setters + ' less ' + goneSet + ' is not ' + a.setters);
    if (gone.length && a.unread && a.unread.some((k) => gone.some((t) => t.key === k))) res.stillUnread.push(b.id);
  }
  for (const [f, ws] of Object.entries(after.writers)) for (const w of ws) if (!before.writers[f].includes(w)) res.gained.push(f + ': ' + w);
  res.exactly = !res.differences.length;
  res.ok = res.parses && res.unmoved && res.exactly && !res.gained.length && !res.stillUnread.length;
  return res;
}
/** `bags --check`: the tree's page.js is the bags' move of the base's, byte for byte, and passes the proofs. */
export function checkBags(readBase, treePage, opts = {}) {
  const move = moveBags(readBase, opts);
  const same = move.code === treePage;
  const proofs = proveBags(readBase, treePage, move, opts);
  return { ok: same && proofs.ok, same, firstDifference: same ? '' : firstDifference(move.code, treePage), proofs, move };
}
