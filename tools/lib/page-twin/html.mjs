// html.mjs — HTML read into nodes and written out again, for the HTML the page is made of and writes itself: tags with their
// attributes, SVG inside, comments, script and style as they stand. No repair of broken HTML beyond a closing tag too many.
import { Comment, DocumentFragment, Text } from './nodes.mjs';
import { createElement } from './elements.mjs';

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const RAW = new Set(['script', 'style']), RAW_BUT_ENTITIES = new Set(['textarea', 'title']);
const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', times: '×', minus: '−', middot: '·', hellip: '…',
  ndash: '–', mdash: '—', rarr: '→', larr: '←', infin: '∞',
};
const unescaped = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (whole, name) => {
  if (name[0] === '#') return String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
  return ENTITIES[name] ?? whole;
});
const escaped = (s) => s.replace(/&/g, '&amp;').replace(/\u00a0/g, '&nbsp;');

// a comment, a doctype, a closing tag, or an opening tag with its attributes and its slash
const ONE_ATTRIBUTE = String.raw`\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?`, NAME = String.raw`[a-z][\w:-]*`;
const TAG = new RegExp(String.raw`<!--([^]*?)-->|<!doctype[^>]*>|</(${NAME})\s*>|<(${NAME})((?:${ONE_ATTRIBUTE}|\s*/(?!>))*)\s*(/?)>`, 'gi');
const ATTRIBUTE = /([^\s=>/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

/** The nodes of a text, in a fragment. `isSvg`: it is written into an SVG element. */
export function parseHtml(source, isSvg = false) {
  const root = new DocumentFragment(), open = [{ node: root, isSvg }], lower = source.toLowerCase();
  const add = (node) => { const { node: at } = open.at(-1); at.childNodes.push(node); node.parentNode = at; };
  const words = (from, to) => { if (to > from) add(new Text(unescaped(source.slice(from, to)))); };
  let last = 0;
  TAG.lastIndex = 0;
  for (let m; (m = TAG.exec(source));) {
    const [tag, comment, closing, opening, attributes, slash] = m;
    words(last, m.index);
    last = TAG.lastIndex;
    if (tag.startsWith('<!--')) add(new Comment(comment));
    else if (closing) {
      const at = open.findLastIndex((o, i) => i > 0 && o.node.localName.toLowerCase() === closing.toLowerCase());
      if (at > 0) open.length = at;
    } else if (opening) {
      const inside = open.at(-1), svg = opening.toLowerCase() === 'svg' || (inside.isSvg && inside.node.localName !== 'foreignObject');
      const name = svg ? opening : opening.toLowerCase(), el = createElement(name, svg);
      for (const [, key, ...quoted] of attributes.matchAll(ATTRIBUTE)) {
        const k = svg ? key : key.toLowerCase();
        if (!el.attrs_.has(k)) el.attrs_.set(k, unescaped(quoted.find((v) => v !== undefined) ?? ''));
      }
      add(el);
      if (VOID.has(name) || (svg && slash)) continue;
      if (!svg && (RAW.has(name) || RAW_BUT_ENTITIES.has(name))) {
        const end = lower.indexOf(`</${name}`, last), to = end < 0 ? source.length : end, body = source.slice(last, to);
        if (body) { const node = new Text(RAW.has(name) ? body : unescaped(body)); el.childNodes.push(node); node.parentNode = el; }
        last = TAG.lastIndex = end < 0 ? source.length : source.indexOf('>', end) + 1;
        continue;
      }
      open.push({ node: el, isSvg: svg });
    }
  }
  words(last, source.length);
  return root;
}

export function htmlOf(node) {
  if (node.nodeType === 8) return `<!--${node.data}-->`;
  if (node.nodeType === 3 && RAW.has(node.parentNode?.localName)) return node.data;
  if (node.nodeType === 3) return escaped(node.data).replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const attributes = [...node.attrs_].map(([k, v]) => ` ${k}="${escaped(v).replace(/"/g, '&quot;')}"`).join('');
  return `<${node.localName}${attributes}>${VOID.has(node.localName) ? '' : `${node.innerHTML}</${node.localName}>`}`;
}
