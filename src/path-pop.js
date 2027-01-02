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
import { PATH, RATE_SLIDER, RATE_DETENTS, rateOfSlider, sliderOfRate } from './play-path.js';
import { capTo, placeUnderBar, putAt } from './float-place.js';
import { wheelSlide } from './wheel-slide.js';
import { genChipEl } from './gen-chip.js';
import { createPathDial } from './path-dial.js';
import { createPopFrame, watchLines, wordsOf } from './pop-card.js';

/**
 * A pace as the card writes it: the number alone, a fraction for a third, a half and a quarter. His note of Fri 18 Dec
 * 2026, 09:23: "you can drop the X mark … should just say 1, 4, and 8 without an X." Until then ×⅓, ×1, ×8.
 */
export const paceText = (r) => (r === 0.33 ? '⅓' : r === 0.5 ? '½' : r === 0.25 ? '¼' : String(r));
const TIP_TEXT = 'Set Play pace (¼–16), drag the dial to aim, or pick a generator to follow; press it again to let it go. Drag the pattern anytime while open.';

/** The pace: its slider, its number, and the marks under it. */
function createPaceRow({ rate, out, tickRow, getPath, set }) {
  const marks = tickRow ? [...tickRow.querySelectorAll('.path-detent')] : [];
  let drawn = '';
  // (the slider's ends are the pace's: a quarter of the page's own, to sixteen times it)
  rate.min = String(RATE_SLIDER.min); rate.max = String(RATE_SLIDER.max);

  // (the slider is left where the hand put it while that still means the path's pace: in the middle it holds the
  //  page's own over a stretch, and a step of the keyboard must be able to leave it)
  function draw(p, can) {
    const key = `${p.rate}|${can.rate ? 1 : 0}`;
    if (key === drawn) return;
    drawn = key;
    if (rateOfSlider(rate.value) !== Math.abs(p.rate)) rate.value = String(sliderOfRate(p.rate));
    rate.disabled = !can.rate;
    const absRate = Math.abs(p.rate);
    out.textContent = paceText(absRate);
    rate.setAttribute('aria-valuetext', out.textContent);
    for (const b of marks) {
      b.disabled = !can.rate;
      b.setAttribute('aria-pressed', String(absRate === Number(b.dataset.rate)));
    }
  }

  rate.addEventListener('input', () => { const p = getPath(); set({ rate: Math.sign(p.rate) * rateOfSlider(rate.value) }); });
  // (after a pointer drag ends inside a detent's band, settle the thumb squarely on the tick; keyboard steps are left free)
  const snapThumb = () => {
    const absRate = Math.abs(getPath().rate);
    if (RATE_DETENTS.includes(absRate)) rate.value = String(sliderOfRate(absRate));
  };
  rate.addEventListener('pointerup', snapThumb);
  rate.addEventListener('pointercancel', snapThumb);
  if (tickRow) tickRow.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.path-detent') : null;
    if (!b || b.disabled) return;
    const r = Number(b.dataset.rate);
    if (!Number.isFinite(r) || r <= 0) return;
    const p = getPath();
    rate.value = String(sliderOfRate(r));
    set({ rate: (p.rate < 0 ? -1 : 1) * r });
  });
  wheelSlide(rate, { over: rate.parentElement || rate });
  return { draw, reset() { drawn = ''; } };
}

/** Two ways of a list that undo each other: Left and Right of a strip, CCW and CW of a rosette and of a ring. */
const OTHER = { cw: 'ccw', ccw: 'cw' };
/** What a path's `dir` names at this pace, and the `dir` that goes along the way of a name: with a pace below nought, which a link may have, it is the other of two such ways. (The dial turns its dot about too. Until Thu 31 Dec 2026 such a link lit Right where the strip went to the left) */
const atPace = (dir, rate) => (rate < 0 ? OTHER[dir] ?? dir : dir);

/** The paths by name: a key for each of `ways`, [{ id, label, title?, name?, kind? }]. The one whose id is null is the page's own. `goes()`: whether Play is on. */
function createWayList({ doc, box, isOpen, getPath, set, goes, onHover, onChosen, onRight }) {
  let ways = [], sig = '', lastOn = '';

  /** The line of the list that a path is, or null. (`trans…` is a slide by another name; and a line may have a number
   *  that the path has not, slide.0, or the path one that the line has not, orbit.2.) */
  function wayOf(p) {
    if (!ways.length || p.dir === null) return p.dir === null ? (ways.find((w) => w.id === null) || null) : null;
    const dirId = typeof p.dir === 'string' && p.dir.startsWith('trans') ? 'slide' + p.dir.slice(5) : atPace(p.dir, p.rate);
    const match = ways.find((w) => w.id === dirId);
    if (match) return match;
    if (typeof dirId === 'string') {
      const numbered = ways.find((w) => w.id === dirId + '.0');
      if (numbered) return numbered;
      if (dirId.startsWith('orbit.')) return ways.find((w) => w.id === 'orbit') || null;
    }
    return null;
  }

  function wayKey(w) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'path-way';
    b.dataset.way = w.id === null ? '' : String(w.id);
    b.title = w.title || w.label;
    // (the generator's one chip, gen-chip.js: its mark and its Fenchel–Nielsen name, as Reload's list and Time + Color show it)
    if (w.name) { b.setAttribute('aria-label', w.title || w.label); b.appendChild(genChipEl(doc, w.name)); }
    else b.textContent = w.label;
    return b;
  }
  function draw(p) {
    box.hidden = ways.length === 0;
    // (by all that a key says: Spin has one id and one word on Riemann's sphere and on the inverted plane, and goes the other way round there)
    const next = ways.map((w) => [w.id, w.label, w.title, w.name?.icon?.isBack ? 'back' : ''].join(':')).join('|');
    const way = wayOf(p);
    const on = way ? (way.id === null ? '' : String(way.id)) : (p.dir === null ? '' : String(p.dir));
    if (next !== sig) {
      sig = next;
      lastOn = '';
      while (box.firstChild) box.removeChild(box.firstChild);
      for (const w of ways) box.appendChild(wayKey(w));
      if (lit.at() !== null && !ways.some((w) => w.id === lit.at())) lit.off();
    }
    if (on !== lastOn || next === '') {
      lastOn = on;
      for (const b of box.children) b.setAttribute('aria-pressed', String(b.dataset.way === on));
    }
  }

  // (the way a hand is on has its generator lit over the picture; the page's own path has none)
  const lit = watchLines(box, '.path-way', { isOpen, valueOf: (b) => b.dataset.way || null, onLine: onHover });
  const keyAt = (ev) => { const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null; return b && !b.disabled ? b : null; };
  function press(b) {
    const raw = b.dataset.way, on = wayOf(getPath()), again = !!on && on.id !== null && String(on.id) === raw;
    // (the path that is on is put down by its own key: the page's own path again. Until Thu 17 Dec 2026 a key
    //  "Auto" stood first in the list for that; his note of 11:53: "it's unclear what they do". With Play off it is
    //  chosen, as any other is: his note of Wed 23 Dec 2026, 10:54, "when I select a trajectory … it should start
    //  playing right away". Until then its key put it down there too, and nothing went.)
    if (again && goes()) { set({ dir: null }); return; }
    const dir = raw === '' ? null : (/^\d+$/.test(raw) ? Number(raw) : atPace(raw, getPath().rate));
    if (!again) set({ dir });
    if (dir !== null) onChosen(dir);
  }
  // (a right press takes the picture to what the path goes round, and starts nothing: his note of Sat 19 Dec 2026, 12:58.
  //  A finger's slow tap comes as one too on Android, or a Pencil's: that is the tap it was meant as, and a click that may
  //  still come of it is not another, which would put the path down again.)
  let tapped = false;
  box.addEventListener('click', (ev) => {
    lit.pressed();
    const b = keyAt(ev), done = tapped;
    tapped = false;
    if (b && !done) press(b);
  });
  box.addEventListener('contextmenu', (ev) => {
    const b = keyAt(ev);
    if (!b || !b.dataset.way) return;
    ev.preventDefault();
    if (ev.pointerType === 'touch' || ev.pointerType === 'pen') { press(b); tapped = true; } else onRight(b.dataset.way);
  });
  for (const type of ['pointerdown', 'keydown']) box.addEventListener(type, () => { tapped = false; }, true);

  return { all: () => ways, take(next) { ways = next; }, wayOf, draw, drawn: () => sig, off: lit.off, reset() { lastOn = ''; } };
}

/** What the card is for, in a few words: beside its key while a hand is on it, and for good once it is pressed. `moved()`: the card is another height. */
function createTip({ key, el, moved }) {
  let pinned = false;
  function show(want) {
    if (!el || !key) return;
    const on = !!(want || pinned);
    if (el.hidden !== !on) {
      el.textContent = on ? TIP_TEXT : '';
      el.hidden = !on;
      moved();
    }
    key.setAttribute('aria-expanded', String(pinned));
  }
  if (key) {
    key.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') show(true); });
    key.addEventListener('pointerleave', () => show(false));
    key.addEventListener('focus', () => show(true));
    key.addEventListener('blur', () => show(false));
    key.addEventListener('click', () => { pinned = !pinned; show(pinned); });
  }
  return {
    isShown: () => !!(el && !el.hidden),
    away() {
      pinned = false;
      if (el) { el.hidden = true; el.textContent = ''; }
      if (key) key.setAttribute('aria-expanded', 'false');
    },
  };
}

/**
 * deps: { pop, key, getPath, setPath, can() → { rate, reverse, dir }, ticks() → degrees,
 *         lineTicks?() → degrees, ways?() → [{ id, label, title, kind }],
 *         dialState?() → { ticks, lineTicks, tickPoints, ownDir, activeDir, orbitDeg },
 *         ownDir() → degrees | null, activeDir?() → degrees | null, goes?() → whether Play is on,
 *         onWayHover?(wayId | null), onWayChosen?(dir), onWayRight?(wayId), onAimed?(dir), onOpen(), onClose() }
 * onWayChosen: a path was chosen in the list by its key (not put down). onWayRight: its key was pressed with the right
 * button. onAimed: a path was aimed at on the dial.
 */
export function createPathPop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, leftOn: () => false, state: () => ({ open: false }) };
  const doc = pop.ownerDocument;
  const q = (id) => pop.querySelector('#' + id);
  const rate = q('path-rate'), dirRow = q('path-dir-row'), dial = q('path-dial'), closeBtn = q('path-close');
  const waysBox = q('path-ways') || (() => {
    const el = doc.createElement('div');
    el.className = 'path-ways';
    el.id = 'path-ways';
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Play paths');
    dirRow.appendChild(el);
    return el;
  })();
  let ticks = [], lineTicks = [], raf = 0;
  let pressed = false;        // (the last press opened the card or was on it, and the Tab key has not been used since: leftOn)

  const getPath = () => deps.getPath();
  const set = (next) => { deps.setPath({ ...deps.getPath(), ...next }); sync(); };
  const frame = createPopFrame({ pop, key: deps.key, place, close, keys: (ev) => { if (ev.key === 'Tab') pressed = false; }, onOpen: deps.onOpen, onClose: deps.onClose });
  doc.addEventListener('pointerdown', (ev) => { pressed = pop.contains(ev.target); }, true);
  const pace = createPaceRow({ rate, out: q('path-rate-out'), tickRow: q('path-ticks'), getPath, set });
  const ways = createWayList({
    doc, box: waysBox, isOpen: frame.isOpen, getPath, set,
    goes: () => typeof deps.goes !== 'function' || !!deps.goes(),
    onHover: (id) => { if (typeof deps.onWayHover === 'function') deps.onWayHover(id); },
    onChosen: (dir) => { if (typeof deps.onWayChosen === 'function') deps.onWayChosen(dir); },
    onRight: (id) => { if (typeof deps.onWayRight === 'function') deps.onWayRight(id); },
  });
  const dirs = createPathDial({
    doc, dial, getPath, getTicks: () => ticks, getLineTicks: () => lineTicks, wayOf: ways.wayOf,
    ownDir: () => deps.ownDir(), activeDir: () => (typeof deps.activeDir === 'function' ? deps.activeDir() : null),
    choose: (dir) => { set({ dir }); if (typeof deps.onAimed === 'function') deps.onAimed(dir); },
  });
  const tip = createTip({ key: q('path-help'), el: q('path-tip'), moved: place });

  function sync() {
    if (!frame.isOpen()) return;
    const p = getPath(), can = deps.can();
    pace.draw(p, can);
    const were = ways.drawn();
    ways.take(can.dir && typeof deps.ways === 'function' ? deps.ways() : []);
    const dState = can.dir && typeof deps.dialState === 'function' ? deps.dialState() : null;
    ticks = can.dir ? (dState ? dState.ticks : deps.ticks()) : [];
    lineTicks = can.dir ? (dState ? dState.lineTicks : (typeof deps.lineTicks === 'function' ? deps.lineTicks() : [])) : [];
    const showDir = can.dir && (ticks.length > 0 || ways.all().length > 0);
    const wasHidden = dirRow.hidden;
    const wasDialHidden = dial.hidden;
    dirRow.hidden = !showDir;
    dial.hidden = !showDir || ticks.length === 0;
    if (showDir) {
      if (!dial.hidden) dirs.draw(dState);
      ways.draw(p);
      dirRow.classList.toggle('no-dial', dial.hidden);
    }
    if (wasHidden !== dirRow.hidden || wasDialHidden !== dial.hidden || were !== ways.drawn()) place();
  }

  const tickLoop = () => {
    raf = 0;
    if (!frame.isOpen()) return;
    if (!pop.hidden && !doc.hidden) sync();
    if (frame.isOpen()) raf = requestAnimationFrame(tickLoop);
  };

  if (closeBtn) closeBtn.addEventListener('click', (ev) => close(ev.detail === 0));
  const winBlur = () => { if (frame.isOpen()) ways.off(); };

  // (under the key, or where the bar of keys is right under it, under that: it lay over the two tabs, the prints, the
  //  views and the (i) wherever the row and the bar stand one over the other)
  function place() {
    if (!frame.isOpen()) return;
    pop.style.maxHeight = '';
    const spot = placeUnderBar(pop, { key: deps.key });
    putAt(pop, spot);
    // (it ends over the next key of the page, and a list that is too long for that scrolls in it: ooooooo has 24 paths)
    capTo(pop, spot.room, 200);
  }
  function openPop() {
    if (frame.isOpen()) return;
    pressed = true;
    frame.show();
    pace.reset(); ways.reset(); dirs.reset();
    sync(); place();
    frame.listen();
    if (typeof window !== 'undefined') window.addEventListener('blur', winBlur);
    if (!raf) raf = requestAnimationFrame(tickLoop);
    rate.focus({ preventScroll: true });
  }
  function close(back = false) {
    if (!frame.isOpen()) return;
    frame.hide();
    tip.away();
    ways.off();
    frame.unlisten();
    if (typeof window !== 'undefined') window.removeEventListener('blur', winBlur);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    frame.left(back);
  }
  return {
    open: openPop, close, sync, isOpen: frame.isOpen,
    /** The keyboard is at `el` since the card opened, which puts it on the pace, or since a press on the card, which leaves it on the key that was clicked, or in Safari on none; and not because the Tab key took it there. */
    leftOn: (el) => frame.isOpen() && pressed && (!el || el === doc.body || pop.contains(el)),
    state: () => ({
      open: frame.isOpen(),
      hold: PATH.hold,
      ticks: ticks.slice(),
      lineTicks: lineTicks.slice(),
      ways: ways.all().map((w) => ({ id: w.id, label: w.label })),
      dirShown: !dirRow.hidden,
      dialShown: !dial.hidden,
      tipShown: tip.isShown(),
      words: wordsOf(pop),
    }),
  };
}
