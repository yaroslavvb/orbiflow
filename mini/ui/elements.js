// A panel reads like its markup: el('div#id.class', { props }, child, …).
//
// A prop is a property where the element has one by that name, an attribute
// where it does not and a listener when it begins with "on". A label is the
// tooltip and the accessible name at once.
//
// Anything given as a function follows the viewer, and refresh() reads it
// again: a prop, or the content of the element. One called live simply runs.
export function el(selector, ...parts) {
  const [tag, ...marks] = selector.split(/(?=[#.])/);
  const node = document.createElement(tag);
  node.live = [];
  if (tag === 'button') node.type = 'button';
  for (const mark of marks) {
    if (mark[0] === '#') node.id = mark.slice(1);
    else node.classList.add(mark.slice(1));
  }
  function take(name, value) {
    const set = (v) => (name in node ? (node[name] = v) : node.setAttribute(name, v));
    if (name === 'label') for (const same of ['title', 'ariaLabel']) take(same, value);
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (typeof value === 'function') node.live.push(name === 'live' ? value : () => set(value()));
    else if (value !== undefined) set(value);
  }
  function fill(content) {
    if (content !== undefined) node.replaceChildren(...[content].flat());
  }
  for (const part of parts) {
    if (part.constructor === Object) for (const name in part) take(name, part[name]);
    else if (typeof part === 'function') node.live.push(() => fill(part()));
    else node.append(part);
  }
  return node;
}

// Bring a panel up to date, a parent before its children.
export function refresh(node) {
  node.live?.forEach((read) => read());
  for (const child of node.children) refresh(child);
}

// Content made from a list of the viewer, and made again only when another
// list takes its place, so a chip keeps the focus through every other change.
export function each(read, make) {
  let shown;
  return () => {
    const list = read();
    if (list === shown) return;
    shown = list;
    return make(list);
  };
}

// Listeners that show something under a mouse or the keyboard focus, never under a touch.
export const lit = (show) => ({
  onpointerenter: ({ pointerType, buttons }) => pointerType !== 'touch' && !buttons && show(true),
  onpointerleave: () => show(false),
  onfocusin: ({ target }) => target.matches(':focus-visible') && show(true),
  onfocusout: () => show(false),
});

// The key an arrow leads to from this one. A group of keys has no ends.
const groups = '.keys, [role=radiogroup], [role=tablist]';
const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
export function neighbor({ key, target }) {
  const keys = [...(target.closest(groups)?.querySelectorAll('button:not([hidden])') ?? [])];
  return arrows[key] && keys.at((keys.indexOf(target) + arrows[key]) % keys.length);
}
