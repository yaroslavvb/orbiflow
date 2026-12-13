// The card of Play's path (play-path.js): a pace and, on a wallpaper, a dial of its closed lines, each to be taken
// both ways. His note of Sun 6 Dec 2026, 18:41: "maybe like double click on the play button or long hold or
// something that's not obvious, which allows me to specify the play trajectory ... share it with people."
// It opens under the Play key when the key is held (or pressed with the right button, or the menu key).
// Until Fri 11 Dec 2026 it also had a head, a key "The other way", a link to copy and a key "The page's own". His
// notes of that day: 20:22, "simplify the menu I get when doing long hold on play. I, think I just need the speed.
// ... the other parts can be removed, like the play path"; 20:42, "I just saw the mark which lets me select the
// direction, so keep that selector. maybe get rid of the other way ... but can select the pace and direction ...
// it's too wordy." The address still carries the path (rate=, dir=), and a pace below nought there is the other
// way, as before: a link is the address itself.
import { PATH, RATE_SLIDER, rateOfSlider, sliderOfRate } from './play-path.js';
import { placeUnderBar } from './float-place.js';

const NS = 'http://www.w3.org/2000/svg';
const rad = (d) => (d * Math.PI) / 180;

/**
 * deps: { pop, key, getPath, setPath, can() → { rate, reverse, dir }, ticks() → degrees, ownDir() → degrees | null,
 *         onOpen(), onClose() }
 */
export function createPathPop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  const q = (id) => pop.querySelector('#' + id);
  const rate = q('path-rate'), rateOut = q('path-rate-out');
  const dirRow = q('path-dir-row'), dial = q('path-dial');
  let open = false, ticks = [], watch = 0;
  // (the slider's ends are the pace's: a quarter of the page's own, to sixteen times it)
  rate.min = String(RATE_SLIDER.min); rate.max = String(RATE_SLIDER.max);

  const nearest = (deg) => {
    let best = null;
    for (const t of ticks) { const d = Math.abs(((t - deg + 540) % 360) - 180); if (best === null || d < best.d) best = { d, t }; }
    return best ? best.t : null;
  };

  function drawDial() {
    const p = deps.getPath(), at = p.dir !== null ? nearest(p.dir) : deps.ownDir();
    const shown = at === null || at === undefined ? null : p.rate < 0 ? (at + 180) % 360 : at;
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    const add = (name, attrs) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); dial.appendChild(e); return e; };
    add('circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' });
    for (const t of ticks) add('circle', { cx: (40 * Math.cos(rad(t))).toFixed(2), cy: (-40 * Math.sin(rad(t))).toFixed(2), r: p.dir !== null && t === at ? 4.6 : 2.6, class: 'path-tick' + (p.dir !== null && t === at ? ' on' : ''), 'data-deg': t });
    if (shown !== null) {
      const c = Math.cos(rad(shown)), s = -Math.sin(rad(shown));
      add('path', { d: `M ${(-22 * c).toFixed(2)} ${(-22 * s).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} M ${(26 * c - 9 * c + 6 * s).toFixed(2)} ${(26 * s - 9 * s - 6 * c).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} L ${(26 * c - 9 * c - 6 * s).toFixed(2)} ${(26 * s - 9 * s + 6 * c).toFixed(2)}`, class: 'path-arrow' + (p.dir === null ? ' own' : '') });
    }
    dial.setAttribute('aria-valuenow', String(at === null || at === undefined ? 0 : at));
    dial.setAttribute('aria-valuetext', p.dir === null ? 'the page\'s own line, the shortest' : `${at} degrees`);
  }

  function sync() {
    if (!open) return;
    const p = deps.getPath(), can = deps.can();
    // (the slider is left where the hand put it while that still means the path's pace: in the middle it holds the
    //  page's own over a stretch, and a step of the keyboard must be able to leave it)
    if (rateOfSlider(rate.value) !== Math.abs(p.rate)) rate.value = String(sliderOfRate(p.rate));
    rate.disabled = !can.rate;
    rateOut.textContent = '×' + Math.abs(p.rate);
    dirRow.hidden = !can.dir;
    if (can.dir) { ticks = deps.ticks(); drawDial(); }
  }

  const set = (next) => { deps.setPath({ ...deps.getPath(), ...next }); sync(); };
  rate.addEventListener('input', () => { const p = deps.getPath(); set({ rate: Math.sign(p.rate) * rateOfSlider(rate.value) }); });
  const dialTo = (ev) => {
    const b = dial.getBoundingClientRect(), x = ev.clientX - (b.left + b.width / 2), y = ev.clientY - (b.top + b.height / 2);
    if (Math.hypot(x, y) < 6 || !ticks.length) return;
    const t = nearest(((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360);
    const p = deps.getPath();
    if (t !== null) set({ dir: p.rate < 0 ? (t + 180) % 360 : t });
  };
  let dialHeld = false;
  dial.addEventListener('pointerdown', (ev) => { dialHeld = true; try { dial.setPointerCapture(ev.pointerId); } catch { /* (no capture: the move is read while over the dial) */ } dialTo(ev); ev.preventDefault(); });
  dial.addEventListener('pointermove', (ev) => { if (dialHeld) dialTo(ev); });
  const dialUp = () => { dialHeld = false; };
  dial.addEventListener('pointerup', dialUp); dial.addEventListener('pointercancel', dialUp);
  dial.addEventListener('keydown', (ev) => {
    const d = ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1 : 0;
    if (!d || !ticks.length) return;
    const p = deps.getPath(), at = p.dir !== null ? nearest(p.dir) : nearest(deps.ownDir() ?? 0), i = ticks.indexOf(at);
    set({ dir: ticks[(i + d + ticks.length) % ticks.length] });
    ev.preventDefault(); ev.stopPropagation();
  });
  // (Escape shuts it wherever the keyboard is: a key of the card that went gray leaves it on the page)
  const esc = (ev) => { if (open && ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); } };
  const outside = (ev) => { if (open && !pop.contains(ev.target) && !(deps.key && deps.key.contains(ev.target))) close(false); };

  // (under the key, or where the bar of keys is right under it, under that: it lay over the two tabs, the prints, the
  //  views and the (i) wherever the row and the bar stand one over the other)
  function place() {
    const p = placeUnderBar(pop, { key: deps.key });
    pop.style.left = Math.round(p.left) + 'px';
    pop.style.top = Math.round(p.top) + 'px';
  }
  function openPop() {
    if (open) return;
    open = true; pop.hidden = false;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    sync(); place();
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc, true);
    window.addEventListener('resize', place);
    watch = setInterval(sync, 400);   // (the dial follows the surface as it is reshaped, and the page's own line as the picture is moved)
    if (deps.onOpen) deps.onOpen();
    rate.focus({ preventScroll: true });
  }
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', esc, true);
    window.removeEventListener('resize', place);
    clearInterval(watch);
    if (back && deps.key) deps.key.focus({ preventScroll: true });
    if (deps.onClose) deps.onClose();
  }
  return {
    open: openPop, close, sync, isOpen: () => open,
    state: () => ({ open, hold: PATH.hold, ticks: ticks.slice(), dirShown: !dirRow.hidden, words: (pop.textContent || '').replace(/\s+/g, ' ').trim() }),
  };
}
