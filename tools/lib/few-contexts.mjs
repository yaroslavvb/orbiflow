// few-contexts.mjs — in a page, before its own script: a browser that keeps so many drawing contexts (WebGL2) and no more, and takes one from the page when it is told to.
//
// Chrome keeps eight for a page on Android and sixteen on a desk; for one more it takes away the one that was drawn with longest ago, and gives that back where it is asked to, for which it takes
// another (`--max-active-webgl-contexts=8` has it do so on a desk: tried on the mini, Mon 28 Dec 2026). This does the same in any browser, and in the one that is played in Node (tools/lib/page-twin/), by each
// context's own WEBGL_lose_context: what is taken is lost indeed. `window.__contexts` has the account of it.

/**
 * Runs in the page, and goes there as text: it uses nothing from outside itself.
 *   window.__contexts   { keeps, most: so many were open at a time, taken: whose were taken, in order; open(): whose are open now, by the canvas's id or its last class; lost(): whose are away though their canvas is in the pane and
 *                       nothing hides it; take(name): that one is taken now, as by a card that is reset. Was there one? }
 */
export function fewContexts(keeps) {
  const all = [], of = new WeakMap(), account = window.__contexts = { keeps, most: 0, taken: [] }, { getContext } = HTMLCanvasElement.prototype, P = WebGL2RenderingContext.prototype;
  let turn = 0;
  const live = () => all.filter(({ gl }) => !gl.isContextLost());
  const nameOf = ({ cv }) => cv.id || String(cv.className).split(' ').pop() || 'one that is not in the page';
  function admit(one = null) {
    for (let rest; (rest = live().filter((it) => it !== one)).length >= keeps;) {
      const old = rest.sort((a, b) => a.at - b.at)[0];
      account.taken.push(nameOf(old));
      old.own.loseContext();
    }
  }
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    if (kind !== 'webgl2' || all.some(({ cv }) => cv === this)) return getContext.call(this, kind, ...more);
    admit();
    const gl = getContext.call(this, kind, ...more);
    if (!gl) return gl;
    const own = gl.getExtension('WEBGL_lose_context'), ask = gl.getExtension, one = { cv: this, gl, own, at: ++turn };
    const extension = { loseContext() { own.loseContext(); }, restoreContext() { if (gl.isContextLost()) admit(one); own.restoreContext(); } };
    gl.getExtension = (name) => (name === 'WEBGL_lose_context' ? extension : ask.call(gl, name));
    all.push(one); of.set(gl, one);
    account.most = Math.max(account.most, live().length);
    return gl;
  };
  for (const name of ['clear', 'drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
    const own = P[name];
    P[name] = function (...args) { const it = of.get(this); if (it) it.at = ++turn; return own.apply(this, args); };
  }
  account.open = () => live().map(nameOf);
  account.take = (name) => { const it = live().filter((one) => nameOf(one) === name).sort((a, b) => b.at - a.at)[0]; if (it) it.own.loseContext(); return !!it; };
  const isSeen = (cv) => { for (let el = cv; el; el = el.parentElement) { const css = getComputedStyle(el); if (el.hidden || css.display === 'none' || (el === cv && css.visibility === 'hidden')) return false; } return cv.isConnected; };
  account.lost = () => all.filter(({ cv, gl }) => gl.isContextLost() && isSeen(cv)).map(nameOf);
}
/** … as a script of the page. */
export const fewContextsScript = (keeps) => `(${fewContexts})(${keeps});`;
