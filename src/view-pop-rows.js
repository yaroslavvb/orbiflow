// view-pop-rows.js — the rows of the view's card (view-pop.js) that a hand slides or turns: the zoom with its marks, the
// view's own number, and the wheel that turns the picture.

import { clamp } from './gl-math.js';
import { wheelSlide } from './wheel-slide.js';
import { arrowStep, fromMiddle, keepHand, svgEl } from './pop-card.js';

/** The zooms the card marks under its slider. */
export const VIEW_ZOOM_DETENTS = Object.freeze([0.5, 1, 2, 4, 8, 100, 1000]);
/** Of those, the ones that go where the slider is long, as Riemann's sphere has it: a doubling is then too short a way for a mark each. */
const CLOSE_DETENTS = [0.5, 2, 4], DOUBLING_LEAST = 0.13;
/** The slider goes by the zoom's logarithm to base 2, so that a doubling is the same way anywhere on it. */
export const zoomOfSlider = (v) => 2 ** Number(v);
export const sliderOfZoom = (z) => Math.log2(Math.max(1e-9, z));
const RAISED = [...'⁰¹²³⁴⁵⁶⁷⁸⁹'];
/** A zoom as the card writes it: the number alone, a half as a fraction (as Play's card writes its pace), and from a hundred thousand on by its power of ten, 3·10⁷. */
export function zoomText(z) {
  if (!Number.isFinite(z) || !(z > 0)) return '';
  if (Math.abs(z - 0.5) < 0.005) return '½';
  if (z >= 99999.5) { const [first, power] = z.toExponential(0).split('e+'); return `${first === '1' ? '' : first + '·'}10${[...power].map((d) => RAISED[d]).join('')}`; }
  if (z >= 99.5) return String(Math.round(z));
  if (z >= 9.95) return z.toFixed(0);
  const t = z.toFixed(z < 0.995 ? 2 : 1);
  return t.replace(/\.0+$/, '').replace(/(\.\d*[1-9])0+$/, '$1');
}
/** Where a detent stands along the slider, 0 at its low end and 1 at its high end; null where the slider does not reach it. */
export function detentAt(z, min, max) {
  const lo = sliderOfZoom(min), hi = sliderOfZoom(max), v = sliderOfZoom(z);
  if (!(hi > lo) || v < lo - 1e-9 || v > hi + 1e-9) return null;
  return (v - lo) / (hi - lo);
}
/** The angle from a middle to a point, in the screen's own sense (clockwise as y grows downward), in radians. */
export const angleAt = (x, y) => Math.atan2(y, x);
/** The shorter way round from one angle to another, in (-pi, pi]. */
export const turnBetween = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d <= -Math.PI) d += 2 * Math.PI; return d; };

/**
 * Where a slider's number comes to rest: on `own` when it is within `snap` of it, and where the hand left it
 * otherwise. A radial view's number rests on the one its surface gives it (page-view-card.js, param), so that a hand can put it
 * back; with no `own`, or no `snap`, nothing rests anywhere.
 */
export const restOn = (v, own, snap) => (Number.isFinite(own) && snap > 0 && Math.abs(v - own) <= snap + 1e-9 ? own : v);

/** Is a hand on the slider? While it is, the slider stands where the hand put it, and the picture comes after it. */
function handOn(slider) {
  let held = false;
  const letGo = () => { held = false; };
  slider.addEventListener('pointerdown', () => { held = true; });
  slider.addEventListener('pointerup', letGo);
  slider.addEventListener('pointercancel', letGo);
  slider.addEventListener('blur', letGo);
  return { held: () => held, letGo };
}

/** The zoom: its slider, its number, and the marks under it. zoom() → { z, min, max, end? } | null: the slider goes from min to max, and the picture no further in than `end`, where that is nearer; zoomBy(dLog). */
export function createZoomRow({ row, zoomIn, out, ticks, zoom, zoomBy }) {
  let range = '', asked = null;
  const hand = handOn(zoomIn);
  // (the slider goes by a logarithm: a reader is told the zoom itself)
  const write = (z) => { out.textContent = zoomText(z); zoomIn.setAttribute('aria-valuetext', out.textContent); };

  function sync(force = false) {
    const zs = zoom();
    if (!zs || !(zs.z > 0)) { row.hidden = true; ticks.hidden = true; return; }
    row.hidden = false;
    const key = `${zs.min}|${zs.max}`;
    if (key !== range || force) {
      range = key;
      zoomIn.min = String(sliderOfZoom(zs.min)); zoomIn.max = String(sliderOfZoom(zs.max));
      const long = 1 / (sliderOfZoom(zs.max) - sliderOfZoom(zs.min)) < DOUBLING_LEAST;
      let shown = 0;
      for (const b of ticks.children) {
        const z = Number(b.dataset.zoom), at = detentAt(z, zs.min, zs.max);
        b.hidden = at === null || (long && CLOSE_DETENTS.includes(z));
        if (!b.hidden) { b.style.setProperty('--at', at.toFixed(6)); shown++; }
      }
      ticks.hidden = shown === 0;
    }
    // (while a hand holds the slider it stands where the hand put it; the picture comes after it, eased)
    if (!hand.held()) {
      const v = clamp(sliderOfZoom(zs.z), Number(zoomIn.min), Number(zoomIn.max));
      if (Math.abs(Number(zoomIn.value) - v) > 0.004) zoomIn.value = String(v);
      asked = null;
    }
    write(zs.z);
    for (const b of ticks.children) b.setAttribute('aria-pressed', String(Math.abs(zs.z / Number(b.dataset.zoom) - 1) < 0.01));
  }
  /** The picture is asked to go the way from where it was last asked to (or stands) to the zoom `z`; where it ends sooner, the slider stands at its end. */
  function zoomTo(z) {
    const zs = zoom();
    if (!zs || !(zs.z > 0)) return;
    const want = clamp(z, zs.min, zs.end ?? zs.max), from = asked !== null ? asked : zs.z;
    const d = Math.log(want) - Math.log(from);
    asked = want;
    if (want < z) zoomIn.value = String(sliderOfZoom(want));
    if (Math.abs(d) > 1e-6) zoomBy(d);
  }

  zoomIn.addEventListener('input', () => {
    if (!zoom()) return;                                                     // (a surface with no picture: its row is not shown)
    zoomTo(zoomOfSlider(zoomIn.value));
    write(asked !== null ? asked : zoom().z);
  });
  ticks.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.path-detent') : null;
    if (!b || b.hidden) return;
    const z = Number(b.dataset.zoom);
    if (!(z > 0)) return;
    zoomIn.value = String(sliderOfZoom(z));
    zoomTo(z);
  });
  wheelSlide(zoomIn, { over: zoomIn.parentElement || zoomIn });

  return {
    sync,
    reset() { range = ''; asked = null; hand.letGo(); },
    state: () => ({
      slider: Number(zoomIn.value), min: Number(zoomIn.min), max: Number(zoomIn.max), zoomText: out.textContent,
      detents: [...ticks.children].filter((b) => !b.hidden).map((b) => Number(b.dataset.zoom)),
    }),
  };
}

/**
 * The view's own number (a radial view's reach, the soft disc's pull): there where the view has one.
 * param() → { name, v, min, max, own?, snap? } | null; setParam(v).
 */
export function createParamRow({ pop, row, name, paramIn, out, param, setParam }) {
  let range = '', hand = null;
  const numberNow = () => (typeof param === 'function' ? param() : null);
  const text = (v) => String(Math.round(v * 100) / 100);

  function sync() {
    if (!row) return;
    const pr = numberNow();
    // (the card is told whether the row is there: a phone's card lays its rows out by it, page.css)
    const has = pr ? '1' : '0';
    if (pop.dataset.param !== has) pop.dataset.param = has;
    if (!pr) { if (!row.hidden) row.hidden = true; range = ''; return; }
    if (row.hidden) row.hidden = false;
    const key = `${pr.name}|${pr.min}|${pr.max}`;
    if (key !== range) {
      range = key;
      name.textContent = pr.name; paramIn.setAttribute('aria-label', pr.name);
      paramIn.min = String(pr.min); paramIn.max = String(pr.max);
    }
    if (!hand.held() && Math.abs(Number(paramIn.value) - pr.v) > 1e-6) paramIn.value = String(pr.v);
    out.textContent = text(pr.v);
  }

  if (paramIn) {
    hand = handOn(paramIn);
    paramIn.addEventListener('input', () => {
      // (the slider comes to rest on the surface's own number, where the page says there is one: put back there, the
      //  number is the surface's again and follows the next surface)
      const pr = numberNow();
      const at = Number(paramIn.value), v = pr ? restOn(at, pr.own, pr.snap) : at;
      if (v !== at) paramIn.value = String(v);
      if (typeof setParam === 'function') setParam(v);
      out.textContent = text(v);
    });
    wheelSlide(paramIn, { over: paramIn.parentElement || paramIn });
  }

  return {
    sync,
    reset() { range = ''; if (hand) hand.letGo(); },
    state: () => (row && !row.hidden ? { name: name.textContent, v: Number(paramIn.value), min: Number(paramIn.min), max: Number(paramIn.max), text: out.textContent } : null),
  };
}

/** The turn: a wheel that is turned by the hand, and the picture turns as far. turnBy(radians, clockwise on the screen positive). */
export function createTurnRow({ pop, row, dial, canTurn, turnBy }) {
  let turned = 0, held = null, arm = null;

  function armOfDial() {
    if (arm || !dial) return arm;
    dial.setAttribute('viewBox', '-56 -56 112 112');
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    dial.append(svgEl(dial.ownerDocument, 'circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' }));
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6, r0 = k % 3 === 0 ? 32 : 35;
      dial.append(svgEl(dial.ownerDocument, 'path', { d: `M ${(r0 * Math.cos(a)).toFixed(2)} ${(r0 * Math.sin(a)).toFixed(2)} L ${(38 * Math.cos(a)).toFixed(2)} ${(38 * Math.sin(a)).toFixed(2)}`, class: 'view-dial-tick' + (k % 3 === 0 ? ' major' : '') }));
    }
    arm = svgEl(dial.ownerDocument, 'g', { class: 'view-dial-hand' });
    arm.append(svgEl(dial.ownerDocument, 'path', { d: 'M 0 0 L 0 -40', class: 'view-dial-arm' }), svgEl(dial.ownerDocument, 'circle', { cx: 0, cy: -40, r: 6.5, class: 'view-dial-knob' }));
    dial.append(arm);
    return arm;
  }
  function draw() {
    const hand = armOfDial();
    if (!hand) return;
    const deg = (turned * 180) / Math.PI;
    hand.setAttribute('transform', `rotate(${deg.toFixed(2)})`);
    const shown = ((Math.round(deg) % 360) + 360) % 360;
    dial.setAttribute('aria-valuenow', String(shown));
    dial.setAttribute('aria-valuetext', `${shown} degrees`);
  }
  function turn(a) {
    if (!Number.isFinite(a) || !a || !canTurn()) return;
    turned += a;
    turnBy(a);
    draw();
  }
  function sync() {
    const can = !!canTurn();
    if (row.hidden !== !can) { row.hidden = !can; if (!can) { turned = 0; held = null; } }
    // (the styles lay the other rows out by whether the wheel is there)
    pop.dataset.turn = can ? '1' : '0';
    if (can) draw();
  }

  if (dial) {
    dial.addEventListener('pointerdown', (ev) => {
      const p = fromMiddle(dial, ev);
      held = { id: ev.pointerId, a: Math.hypot(p.x, p.y) >= 6 ? angleAt(p.x, p.y) : null };
      keepHand(dial, ev);
      ev.preventDefault();
    });
    dial.addEventListener('pointermove', (ev) => {
      if (!held || ev.pointerId !== held.id) return;
      const p = fromMiddle(dial, ev);
      if (Math.hypot(p.x, p.y) < 6) return;                 // (at the middle the hand has no angle)
      const a = angleAt(p.x, p.y);
      if (held.a !== null) turn(turnBetween(held.a, a));
      held.a = a;
    });
    const up = (ev) => { if (held && ev.pointerId === held.id) held = null; };
    dial.addEventListener('pointerup', up); dial.addEventListener('pointercancel', up);
    dial.addEventListener('keydown', (ev) => {
      const fine = (5 * Math.PI) / 180, coarse = Math.PI / 4;
      const d = arrowStep(ev);
      if (d) { turn(d * (ev.shiftKey ? coarse : fine)); ev.preventDefault(); ev.stopPropagation(); return; }
      // (Home turns it back as far as the card has turned it)
      if (ev.key === 'Home' && Math.abs(turned) > 1e-9) { const back = -turned; turn(back); turned = 0; draw(); ev.preventDefault(); ev.stopPropagation(); }
    });
  }

  return {
    sync,
    /** The picture is another, or has gone home: the wheel stands where it began. */
    begin() { turned = 0; },
    reset() { turned = 0; held = null; },
    state: () => ({ turnShown: !row.hidden, turned }),
  };
}
