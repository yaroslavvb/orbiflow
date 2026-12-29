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
  for (const part of parts) {
    if (part.constructor === Object) for (const name in part) take(name, part[name]);
    else if (typeof part === 'function') node.live.push(() => node.replaceChildren(...[part()].flat()));
    else node.append(part);
  }
  return node;
}

// Bring a panel up to date if there is one, a parent before its children.
export function refresh(node) {
  if (!node) return;
  node.live?.forEach((read) => read());
  for (const child of node.children) refresh(child);
}

// Listeners that light up a generator in the picture, under a mouse or the keyboard focus, never
// under a touch.
export const lit = (preview, generator) => ({
  onpointerenter: ({ pointerType, buttons }) => pointerType !== 'touch' && !buttons && preview(generator),
  onpointerleave: () => preview(-1),
  onfocusin: ({ target }) => target.matches(':focus-visible') && preview(generator),
  onfocusout: () => preview(-1),
});

// A key that stands for a choice by its id, and is lit while that is the one. choose() gets a patch.
export const option = (kind, id, on, choose, ...parts) =>
  el('button', ...parts, { ['data-' + kind]: id, ariaPressed: on, onclick: () => choose({ [kind]: id }) });

// One of some keys of which one is always chosen. Tab reaches that one, and the arrows the others.
export const oneOf = (role, on) => ({
  role,
  [role === 'tab' ? 'ariaSelected' : 'ariaChecked']: on,
  tabIndex: on ? 0 : -1,
});
// The key an arrow leads to from this one. A group of keys has no ends.
const groups = '.keys, [role=radiogroup], [role=tablist]';
const arrows = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 };
export function neighbor({ key, target }) {
  const keys = [...(target.closest(groups)?.querySelectorAll('button:not([hidden])') ?? [])];
  return arrows[key] && keys.at((keys.indexOf(target) + arrows[key]) % keys.length);
}
