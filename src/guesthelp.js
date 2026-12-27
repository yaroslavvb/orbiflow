// guesthelp.js — Accessible help-popover toggle, rAF opacity cross-fade, a guest's making in turns, and cone-point mark overlay for Surface guest views (Zip/Unfold).

import { markPath, marked } from './marks.js';
import { signLook } from './signs-gl.js';
import { requestFrame, cancelFrame } from './ahead.js';

const GUEST_MARK_PX = 20;
const GUEST_MARK_R = 6.2;

/** Wire button `key` to toggle popover `note` with focus handoff, Escape handling, and outside click dismissal. */
export function createHelp(key, note, { onToggle = null } = {}) {
  let open = false;
  if (!key || !note) return { isOpen: () => false, open() {}, close() {} };
  if (!note.hasAttribute('tabindex')) note.setAttribute('tabindex', '-1');
  const focusQuiet = (el) => { try { el.focus({ preventScroll: true }); } catch { /* ignore */ } };
  const set = (on, keyboard) => {
    on = !!on;
    if (on === open) return;
    open = on;
    key.setAttribute('aria-expanded', String(on));
    note.hidden = !on;
    if (on) focusQuiet(note);
    else if (keyboard || note.contains(document.activeElement)) focusQuiet(key);
    if (onToggle) onToggle(on);
  };
  key.setAttribute('aria-expanded', 'false');
  note.hidden = true;
  key.addEventListener('click', (ev) => { set(!open, true); ev.stopPropagation(); });
  document.addEventListener('pointerdown', (ev) => {
    if (!open || !(ev.target instanceof Node)) return;
    if (!note.contains(ev.target) && !key.contains(ev.target)) set(false, false);
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (!open || ev.key !== 'Escape') return;
    set(false, true);
    ev.preventDefault(); ev.stopPropagation();
  }, true);
  return { isOpen: () => open, open: () => set(true, true), close: () => set(false, false) };
}

/**
 * fade(parts, ms, done) -> a function that ends it at once
 *   parts   [{ els, from, to }]: the opacity of each of `els` runs from `from` to `to` (an opacity of 1 is written as
 *           none, so that an element at rest carries no style of this)
 * One picture gives way to another in the same box: never at a stroke. On the frame clock, and not by a CSS
 * transition (page.css: the page keeps clear of those, for the iPad's 120 Hz). ms 0: at once.
 */
export function fade(parts, ms, done = null) {
  const set = (u) => {
    for (const p of parts) {
      const v = p.from + (p.to - p.from) * u, s = v >= 0.999 ? '' : String(Math.round(Math.max(0, v) * 1000) / 1000);
      for (const el of p.els) if (el && el.style.opacity !== s) el.style.opacity = s;
    }
  };
  if (!(ms > 0) || typeof requestAnimationFrame !== 'function') { set(1); if (done) done(); return () => {}; }
  let id = 0, t0 = -1, over = false;
  const finish = () => { if (over) return; over = true; if (id) cancelAnimationFrame(id); id = 0; set(1); if (done) done(); };
  const tick = (t) => {
    id = 0;
    if (over) return;
    if (t0 < 0) t0 = t;
    const u = Math.min(1, (t - t0) / ms);
    set(u * u * (3 - 2 * u));
    if (u < 1) id = requestAnimationFrame(tick); else { over = true; if (done) done(); }
  };
  set(0);
  id = requestAnimationFrame(tick);
  return finish;
}

/** How long after its press a guest waits for the card to have made its programs, ms. Then all else stands still for them, as it did before. */
export const PROGRAMS_WITHIN_MS = 1500;

/**
 * What a guest takes to make, in turns: a piece of it to a frame of the page, which goes on drawing meanwhile and answers a hand.
 * Until Wed 23 Dec 2026 the press of Unfold or Zip it up made it all, and the page stood still for 80 to 420 ms on his machines.
 *   work   a generator: it yields after each piece, and is given true there where the rest is wanted at once
 *   -> { now, drop }   now(): all that is left, at once;   drop(): no more of it
 */
export function inTurns(work) {
  const turn = () => { id = work.next(false).done ? 0 : requestFrame(turn); }, drop = () => { cancelFrame(id); };
  let id = requestFrame(turn);
  return { drop, now() { drop(); while (!work.next(true).done); } };
}

/**
 * Project and update a pool of crystallographic cone-point (or cusp) SVG markers inside `container` over a render3d stage.
 * They are signs of the stage's too (signs-gl.js), which draws them itself in a frame that it exposes: then these are put away.
 * ahead: such a frame is about to be drawn (R.onExpose), and it is told where they stand as that has them; when it has been drawn nothing is left to do but to put
 * these away. (Told after it alone they stood in the next one where this one had them: each trailed its point by what that had moved, as a step of the zip played under a hand that turned the patch)
 * Returns how many it drew.
 */
export function placeGuestMarks(container, markEls, items, { R, cls = 'unf-mark', colorOf, checkHidden = true, hideBehind = false, ahead = false } = {}) {
  if (!container) return 0;
  const list = items || [];
  const okR = !!(R && R.ok !== false), told = markEls.told ?? -1;
  markEls.told = -1;
  if (!ahead && told >= 0 && okR && R.exposed) { container.style.visibility = 'hidden'; return told; }
  const behind = okR && checkHidden && list.length && typeof R.hidden === 'function' ? R.hidden(list.map((m) => m.p)) : null;
  const signs = [], away = ahead || (okR && !!R.exposed);
  let i = 0;
  if (!ahead && container.style.visibility !== (away ? 'hidden' : '')) container.style.visibility = away ? 'hidden' : '';
  for (const m of list) {
    const isBehind = !!(behind && behind[i]);
    const s = okR && !(hideBehind && isBehind) ? R.project(m.p) : null;
    const isCone = marked(m.order), col = colorOf ? colorOf(m) : String(m.color || '');
    const occ = isBehind ? (m.xray != null ? m.xray : 0.3) : 1;
    const alpha = (m.alpha == null ? 1 : m.alpha) * occ;
    const on = !!s && (s[2] || s[0] !== 0 || s[1] !== 0) && Number.isFinite(s[0] + s[1]) && alpha > 0.02;
    if (on) signs.push({ p: m.p, dx: 0, dy: 0, left: alpha, look: signLook({ sym: isCone ? m.order : 'cusp', box: GUEST_MARK_PX, r: GUEST_MARK_R, ink: col }) });
    if (away) { i++; continue; }
    let el = markEls[i];
    if (!el) {
      el = document.createElement('span');
      el.className = 'fig-label ' + cls;
      el._c = { shape: '', col: '', tf: '', op: '', vis: true };
      container.appendChild(el);
      markEls[i] = el;
    }
    i++;
    const c = el._c;
    const shapeKey = isCone ? String(m.order) : 'cusp';
    if (c.shape !== shapeKey) {
      c.shape = shapeKey;
      const body = isCone ? `<path d="${markPath(m.order, GUEST_MARK_R)}"/>` : '<circle cx="0" cy="0" r="3.8"/>';
      el.innerHTML = `<svg class="fig-mark" viewBox="-9 -9 18 18" width="${GUEST_MARK_PX}" height="${GUEST_MARK_PX}" aria-hidden="true" focusable="false">${body}</svg>`;
      c.col = '';
    }
    if (c.col !== col) { c.col = col; el.firstChild.style.fill = col; }
    el.dataset.order = String(m.order);
    if (m.onMirror !== undefined) el.dataset.mirror = m.onMirror ? '1' : '0';
    if (m.cls !== undefined) el.dataset.cls = String(m.cls);
    if (m.id !== undefined) el.dataset.id = String(m.id);
    if (m.kind !== undefined) el.dataset.kind = String(m.kind);
    if (c.vis !== on) { c.vis = on; el.style.visibility = on ? '' : 'hidden'; }
    if (!on) continue;
    const tf = `translate(${Math.round(s[0] * 4) / 4}px, ${Math.round(s[1] * 4) / 4}px) translate(-50%, -50%)`;
    if (c.tf !== tf) { c.tf = tf; el.style.transform = tf; }
    const op = alpha >= 0.999 ? '' : String(Math.round(alpha * 1000) / 1000);
    if (c.op !== op) { c.op = op; el.style.opacity = op; }
  }
  for (; i < markEls.length; i++) {
    const el = markEls[i];
    if (el._c.vis) { el._c.vis = false; el.style.visibility = 'hidden'; }
  }
  R?.setSigns?.(signs);
  if (ahead) markEls.told = signs.length;
  return away ? signs.length : 0;
}
