// render3d-messages.js — what the 3D pane (render3d.js) says when something cannot be done: once on the console, or in a
// line over the canvas.

import { MUTED } from '../folding/palette.js';

const LOST_TEXT = 'The 3D view paused: the browser reset its graphics.';

const warned = new Set();
export function warnOnce(msg) { if (!warned.has(msg)) { warned.add(msg); console.warn(msg); } }

/** This browser has no WebGL 2: said on the layer of the labels, if there is one. */
export function sayNoWebGL(labelLayer) {
  if (!labelLayer || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.className = 'r3d-message';
  el.style.cssText = 'position:absolute;left:0;right:0;top:40%;text-align:center;font:14px system-ui,sans-serif;padding:0 16px';
  el.textContent = 'This view needs WebGL 2, which this browser does not provide.';
  labelLayer.appendChild(el);
}

/**
 * While the context is lost nothing can be drawn: the canvas shows nothing, so the labels go too (they would float
 * in an empty pane, and stay those of the shape shown before), and a one-line message says why.
 */
export function createLostNote(canvas, labelLayer) {
  let note = null;
  function show() {
    if (note || typeof document === 'undefined') return;
    const host = canvas.parentElement || labelLayer;
    if (!host) return;
    const el = document.createElement('p');
    el.className = 'r3d-message';
    el.setAttribute('role', 'status');
    el.textContent = LOST_TEXT;
    el.style.cssText = 'position:absolute;margin:0;padding:0 16px;box-sizing:border-box;text-align:center;pointer-events:none;' +
      `font:14px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:${MUTED}`;
    host.appendChild(el);
    note = el;
    place();
  }
  function place() {                       // across the canvas, a little above its middle
    const el = note;
    if (!el) return;
    if (el.parentElement === canvas.parentElement) {
      el.style.left = canvas.offsetLeft + 'px'; el.style.width = canvas.offsetWidth + 'px';
      el.style.top = Math.round(canvas.offsetTop + 0.42 * canvas.offsetHeight) + 'px';
    } else { el.style.left = '0'; el.style.right = '0'; el.style.top = '42%'; }
  }
  function hide() { if (note) { note.remove(); note = null; } }
  return { show, place, hide };
}
