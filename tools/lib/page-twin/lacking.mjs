// lacking.mjs — what the page asks of its browser and this one has not. A name that is not there is only `undefined`: the page
// takes the way it has for an older browser, alike in both builds, and no line of a log says so. For --coverage, which lists
// them (navigator.serviceWorker, document.featurePolicy); the head of tools/page-twin.mjs says where a new one is put. The
// elements are not watched: each asks its own members so often that a walk would take twenty times as long.
export const lacking = { names: null };

// (the page's own names begin with two underscores, the stand-in's end with one; and log.mjs asks what a thing is)
const OWN = /^__|_$|^(?:nodeType|media|constructor)$/;
const watched = new WeakSet();
/** Above each of these objects, by the name to call it: one who writes down what is asked of it and nothing has. */
export function watchNames(objects) {
  if (!lacking.names) return;
  for (const [who, object] of Object.entries(objects)) {
    if (watched.has(object)) continue;
    watched.add(object);
    const above = Object.getPrototypeOf(object);
    const isLacking = (name) => typeof name === 'string' && !OWN.test(name) && !Reflect.has(above, name);
    const note = (name) => { if (isLacking(name)) lacking.names.add(`${who}.${name}`); };
    Object.setPrototypeOf(object, new Proxy(above, {
      has(_, name) { note(name); return Reflect.has(above, name); },
      get(_, name, asked) { note(name); return Reflect.get(above, name, asked); },
    }));
  }
}
