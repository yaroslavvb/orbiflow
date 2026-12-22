// selectors.mjs — CSS selectors, read and matched against the stand-in's elements: tags, #ids, .classes, [attributes], the
// four combinators, and the states the page's own code and style sheet ask for. A state it does not know matches nothing
// (:hover, :active); a selector it cannot read throws, as a browser does.
import { world } from './world.mjs';
import { say } from './log.mjs';

const known = new Map();
/**
 * A selector as a list of chains: [{ how, tests, key }, …], each chain matched from its last part up. `key`: what a part
 * asks of an element first, '#id', '.class', 'tag' or '' (layout.mjs sorts the style sheet's rules by it).
 */
export function readSelector(source) {
  if (!known.has(source)) known.set(source, new Reader(source.trim()).list());
  return known.get(source);
}
export const matches = (el, source) => readSelector(source).some((chain) => fits(el, chain));

let scope = null;
/** `run` with :scope standing for this element. */
export function within(el, run) {
  scope = el?.nodeType === 1 ? el : null;
  try { return run(); } finally { scope = null; }
}

/** Whether an element is what a chain describes: its last part's tests, then what stands before it in the tree. */
export function fits(el, chain, at = chain.length - 1) {
  if (!el || el.nodeType !== 1 || !chain[at].tests.every((test) => test(el))) return false;
  if (at === 0) return true;
  const { how } = chain[at];
  if (how === '>') return fits(el.parentElement, chain, at - 1);
  if (how === ' ') {
    for (let up = el.parentElement; up; up = up.parentElement) if (fits(up, chain, at - 1)) return true;
    return false;
  }
  const before = siblingsOf(el).slice(0, siblingsOf(el).indexOf(el)).reverse();
  return (how === '+' ? before.slice(0, 1) : before).some((s) => fits(s, chain, at - 1));
}
const siblingsOf = (el) => (el.parentNode ? el.parentNode.children : [el]);
const siblingAt = (el, d) => siblingsOf(el)[siblingsOf(el).indexOf(el) + d];

const ATTRIBUTE = /^\[\s*([\w:-]+)\s*(?:([~^$*|]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+))\s*(?:i\s*)?)?\]/;
const HOLDS = {
  '=': (x, v) => x === v,
  '^=': (x, v) => v !== '' && x.startsWith(v),
  '$=': (x, v) => v !== '' && x.endsWith(v),
  '*=': (x, v) => v !== '' && x.includes(v),
  '~=': (x, v) => x.split(/\s+/).includes(v),
  '|=': (x, v) => x === v || x.startsWith(`${v}-`),
};
const STATES = {
  root: (el) => el === world.document.documentElement,
  scope: (el) => el === (scope || world.document.documentElement),
  checked: (el) => !!el.checked,
  disabled: (el) => el.attrs_.has('disabled'),
  enabled: (el) => !el.attrs_.has('disabled'),
  focus: (el) => world.document.activeElement === el,
  'focus-visible': (el) => world.document.activeElement === el,
  'focus-within': (el) => el.contains(world.document.activeElement),
  'first-child': (el) => !siblingAt(el, -1),
  'last-child': (el) => !siblingAt(el, 1),
  'only-child': (el) => siblingsOf(el).length === 1,
  empty: (el) => !el.childNodes.length,
  open: (el) => el.attrs_.has('open'),
  link: (el) => el.attrs_.has('href'),
};
const PARTS_OF_BOX = /^(before|after|selection|placeholder|backdrop)$/;

/** :nth-child's argument as a test of a place counted from 1. */
function nth(words) {
  if (words === 'odd') return (p) => p % 2 === 1;
  if (words === 'even') return (p) => p % 2 === 0;
  const m = /^([+-]?\d*)n\s*([+-]\s*\d+)?$/.exec(words);
  if (!m) return (p) => p === Number(words);
  const a = /\d/.test(m[1]) ? Number(m[1]) : m[1] === '-' ? -1 : 1, b = Number((m[2] || '0').replace(/\s/g, ''));
  return (p) => (a === 0 ? p === b : (p - b) / a >= 0 && (p - b) % a === 0);
}

class Reader {
  constructor(source) { this.source = source; this.at = 0; }
  rest() { return this.source.slice(this.at); }
  take(pattern) {
    const m = pattern.exec(this.rest());
    if (m) this.at += m[0].length;
    return m;
  }
  fail() {
    say(`ERROR (a selector) the stand-in cannot read ${this.source} at "${this.rest().slice(0, 20)}"`);
    throw new world.window.SyntaxError(`no selector: ${this.source}`);
  }
  list() {
    const chains = [];
    while (this.at < this.source.length) {
      const chain = [{ how: '', ...this.compound() }];
      for (let m; (m = this.take(/^\s*([>+~])\s*|^\s+(?!\s*,|$)/));) chain.push({ how: m[1] || ' ', ...this.compound() });
      chains.push(chain);
      if (!this.take(/^\s*,\s*|^\s*$/)) this.fail();
    }
    return chains;
  }
  compound() {
    const tests = [], from = this.at;
    let tag = '', id = '', name = '';
    for (let m; this.at < this.source.length;) {
      if (this.take(/^\*/)) continue;
      if (this.at === from && (m = this.take(/^[a-z][\w-]*/i))) tag = m[0].toLowerCase();
      else if ((m = this.take(/^#((?:[\w-]|\\.)+)/))) id = m[1].replace(/\\(.)/g, '$1');
      else if ((m = this.take(/^\.([\w-]+)/))) { name = m[1]; const one = name; tests.push((el) => el.classes_().includes(one)); }
      else if ((m = this.take(ATTRIBUTE))) tests.push(attributeTest(m));
      else if ((m = this.take(/^(::?)([\w-]+)/))) tests.push(this.state(m));
      else break;
    }
    if (this.at === from) this.fail();
    if (tag) tests.unshift((el) => el.localName.toLowerCase() === tag);
    if (id) tests.unshift((el) => el.id === id);
    return { tests, key: id ? `#${id}` : name ? `.${name}` : tag };
  }
  state([, colons, name]) {
    const words = this.rest()[0] === '(' ? this.bracketed() : null;
    if (colons === '::' || PARTS_OF_BOX.test(name)) return () => false;
    if (words !== null) {
      if (name === 'nth-child') { const place = nth(words.trim()); return (el) => place(siblingsOf(el).indexOf(el) + 1); }
      const inner = readSelector(name === 'has' ? words.replace(/^\s*[>+~]\s*/, '') : words);
      const any = (el) => inner.some((c) => fits(el, c));
      if (name === 'not') return (el) => !any(el);
      if (name === 'is' || name === 'where') return any;
      if (name === 'has') return (el) => el.all_().some(any);
    }
    return STATES[name] || (() => false);
  }
  /** What stands in the brackets here, brackets within it included. */
  bracketed() {
    let depth = 1, end = this.at + 1;
    for (; depth && end < this.source.length; end++) depth += this.source[end] === '(' ? 1 : this.source[end] === ')' ? -1 : 0;
    if (depth) this.fail();
    const words = this.source.slice(this.at + 1, end - 1);
    this.at = end;
    return words;
  }
}
function attributeTest([, name, how, ...quoted]) {
  const value = quoted.find((v) => v !== undefined);
  return (el) => { const x = el.attrs_.get(name); return x !== undefined && (!how || HOLDS[how](x, value)); };
}
