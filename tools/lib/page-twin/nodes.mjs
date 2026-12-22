// nodes.mjs — the tree of the document: what holds what, and how it is changed. Every change a script asks for is a line of
// the log; every change at all goes to the mutation observers (observers.mjs) and turns world.version.
import { world } from './world.mjs';
import { looked, nameOf, numberElement, say, text } from './log.mjs';
import { EventTarget } from './events.mjs';
import { fits, readSelector, within } from './selectors.mjs';

/** Those who are told of every change of the tree: functions of a record as MutationObserver has it. */
export const watchers = new Set();
export function changed(record) {
  world.version++;
  for (const watch of watchers) watch({ addedNodes: [], removedNodes: [], ...record });
}

export class Node extends EventTarget {
  constructor() { super(); this.parentNode = null; this.childNodes = []; }
  get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; }
  get isConnected() { return this.getRootNode() === world.document; }
  get ownerDocument() { return world.document; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes.at(-1) || null; }
  get nextSibling() { return this.beside_(1); }
  get previousSibling() { return this.beside_(-1); }
  beside_(d) { const all = this.parentNode?.childNodes; return (all && all[all.indexOf(this) + d]) || null; }
  hasChildNodes() { return this.childNodes.length > 0; }
  contains(node) {
    for (let at = node; at; at = at.parentNode) if (at === this) return true;
    return false;
  }
  getRootNode() {
    let at = this;
    while (at.parentNode) at = at.parentNode;
    return at;
  }
  compareDocumentPosition(other) {
    if (other === this) return 0;
    const wayDown = (node) => { const way = []; for (let at = node; at; at = at.parentNode) way.unshift(at); return way; };
    const a = wayDown(this), b = wayDown(other);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    if (i === a.length) return Node.DOCUMENT_POSITION_CONTAINED_BY | Node.DOCUMENT_POSITION_FOLLOWING;
    if (i === b.length) return Node.DOCUMENT_POSITION_CONTAINS | Node.DOCUMENT_POSITION_PRECEDING;
    const among = a[i - 1].childNodes;
    return among.indexOf(a[i]) < among.indexOf(b[i]) ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
  }

  // the changes themselves, silent: the browser's own (a parser's, a clone's) and what the methods below come to
  put_(node, before = null) {
    if (node.nodeType === 11) { for (const child of [...node.childNodes]) this.put_(child, before); return node; }
    if (node.parentNode) node.parentNode.take_(node);
    const at = before ? this.childNodes.indexOf(before) : -1;
    this.childNodes.splice(at < 0 ? this.childNodes.length : at, 0, node);
    node.parentNode = this;
    changed({ type: 'childList', target: this, addedNodes: [node] });
    return node;
  }
  take_(node) {
    const at = this.childNodes.indexOf(node), { document } = world;
    if (at >= 0) {
      this.childNodes.splice(at, 1);
      if (document?.active_ && node.contains(document.active_)) document.active_ = null;
    }
    node.parentNode = null;
    changed({ type: 'childList', target: this, removedNodes: [node] });
    return node;
  }
  empty_() { for (const child of [...this.childNodes]) this.take_(child); }
  words_(v) {
    this.empty_();
    if (v !== null && v !== undefined && String(v) !== '') this.put_(new Text(v));
  }

  appendChild(node) { say(`appendChild ${nameOf(this)} ${text(node)}`); return this.put_(node); }
  insertBefore(node, before) { say(`insertBefore ${nameOf(this)} ${text(node)} ${text(before)}`); return this.put_(node, before); }
  removeChild(node) { say(`removeChild ${nameOf(this)} ${text(node)}`); return this.take_(node); }
  replaceChild(node, old) {
    say(`replaceChild ${nameOf(this)} ${text(node)} ${text(old)}`);
    this.put_(node, old);
    return this.take_(old);
  }
  clone_(deep) {
    const copy = this.copy_();
    if (deep) for (const child of this.childNodes) copy.put_(child.clone_(true));
    return copy;
  }
  cloneNode(deep = false) {
    const copy = this.clone_(deep);
    say(`clone ${text(this)}${deep ? ' and all in it' : ''}${copy.nodeType === 1 ? ` as ${numberElement(copy)}` : ''}`);
    return copy;
  }
  get textContent() { return this.childNodes.map((c) => (c.nodeType === 8 ? '' : c.textContent)).join(''); }
  set textContent(v) { say(`set ${nameOf(this)}.textContent = ${text(v)}`); this.words_(v); }
}
Object.assign(Node, {
  ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8, DOCUMENT_NODE: 9, DOCUMENT_FRAGMENT_NODE: 11, DOCUMENT_POSITION_PRECEDING: 2,
  DOCUMENT_POSITION_FOLLOWING: 4, DOCUMENT_POSITION_CONTAINS: 8, DOCUMENT_POSITION_CONTAINED_BY: 16,
});

export class Text extends Node {
  constructor(data = '') { super(); this.data_ = String(data); }
  get nodeType() { return 3; }
  get nodeName() { return '#text'; }
  get textContent() { return this.data_; }
  set textContent(v) { this.data = v; }
  get nodeValue() { return this.data_; }
  set nodeValue(v) { this.data = v; }
  get data() { return this.data_; }
  set data(v) {
    say(`set ${nameOf(this.parentNode)} text = ${text(String(v))}`);
    this.data_ = String(v);
    changed({ type: 'characterData', target: this });
  }
  copy_() { return new this.constructor(this.data_); }
  remove() { if (this.parentNode) this.parentNode.take_(this); }
}
export class Comment extends Text {
  get nodeType() { return 8; }
  get nodeName() { return '#comment'; }
}

const nodesOf = (list) => list.map((x) => (x?.nodeType ? x : new Text(x)));
/** What the document, a fragment and an element have in common: children that are elements, and a search among them. */
export const withChildren = (Base) => class extends Base {
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { return this.children.at(-1) || null; }
  get childElementCount() { return this.children.length; }
  /** Every element under this one, in the document's order. */
  all_(out = []) {
    for (const child of this.childNodes) if (child.nodeType === 1) { out.push(child); child.all_(out); }
    return out;
  }
  querySelectorAll(selector) {
    looked(`querySelectorAll ${selector}`);
    const chains = readSelector(selector);
    const found = within(this, () => this.all_().filter((el) => chains.some((c) => fits(el, c))));
    found.item = (i) => found[i] || null;
    return found;
  }
  querySelector(selector) {
    looked(`querySelector ${selector}`);
    const chains = readSelector(selector);
    return within(this, () => this.all_().find((el) => chains.some((c) => fits(el, c))) || null);
  }
  getElementsByTagName(tag) { return this.all_().filter((el) => tag === '*' || el.localName.toLowerCase() === tag.toLowerCase()); }
  getElementsByClassName(names) { return this.all_().filter((el) => names.split(/\s+/).every((n) => el.classes_().includes(n))); }
  append(...list) {
    say(`append ${nameOf(this)} ${list.map(text).join(' ')}`);
    for (const node of nodesOf(list)) this.put_(node);
  }
  prepend(...list) {
    say(`prepend ${nameOf(this)} ${list.map(text).join(' ')}`);
    const { firstChild } = this;
    for (const node of nodesOf(list)) this.put_(node, firstChild);
  }
  replaceChildren(...list) {
    say(`replaceChildren ${nameOf(this)} ${list.map(text).join(' ')}`);
    this.empty_();
    for (const node of nodesOf(list)) this.put_(node);
  }
  nodes_(list) { return nodesOf(list); }
};
export class DocumentFragment extends withChildren(Node) {
  get nodeType() { return 11; }
  get nodeName() { return '#document-fragment'; }
  copy_() { return new DocumentFragment(); }
  getElementById(id) { return this.all_().find((el) => el.id === id) || null; }
}
