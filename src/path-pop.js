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
import { placeUnderBar, watchBar } from './float-place.js';
import { wheelSlide } from './wheel-slide.js';
import { genChipEl } from './gen-chip.js';

const NS = 'http://www.w3.org/2000/svg';
const rad = (d) => (d * Math.PI) / 180;
const CARDINALS = Object.freeze([[0, '→'], [90, '↑'], [180, '←'], [270, '↓']]);
/**
 * A pace as the card writes it: the number alone, a fraction for a third, a half and a quarter. His note of Fri 18 Dec
 * 2026, 09:23: "you can drop the X mark … should just say 1, 4, and 8 without an X." Until then ×⅓, ×1, ×8.
 */
export const paceText = (r) => (r === 0.33 ? '⅓' : r === 0.5 ? '½' : r === 0.25 ? '¼' : String(r));
const TIP_TEXT = 'Set Play pace (¼–16), drag the dial to aim, or pick a generator to follow; press it again to let it go. Drag the pattern anytime while open.';

/**
 * deps: { pop, key, getPath, setPath, can() → { rate, reverse, dir }, ticks() → degrees,
 *         lineTicks?() → degrees, ways?() → [{ id, label, title, kind }],
 *         dialState?() → { ticks, lineTicks, tickPoints, ownDir, activeDir, orbitDeg },
 *         ownDir() → degrees | null, activeDir?() → degrees | null,
 *         onWayHover?(wayId | null), onWayChosen?(dir), onOpen(), onClose() }
 * onWayChosen: a path was chosen in the list by its key (not put down, and not aimed on the dial).
 */
export function createPathPop(deps) {
  const pop = deps.pop;
  if (!pop) return { open() {}, close() {}, isOpen: () => false, sync() {}, state: () => ({ open: false }) };
  const doc = pop.ownerDocument;
  const q = (id) => pop.querySelector('#' + id);
  const rate = q('path-rate'), rateOut = q('path-rate-out'), tickRow = q('path-ticks');
  const detentBtns = tickRow ? [...tickRow.querySelectorAll('.path-detent')] : [];
  const dirRow = q('path-dir-row'), dial = q('path-dial');
  const closeBtn = q('path-close'), helpBtn = q('path-help'), tipEl = q('path-tip');
  const waysBox = (() => {
    let el = q('path-ways');
    if (!el && dirRow) {
      el = doc.createElement('div');
      el.className = 'path-ways';
      el.id = 'path-ways';
      el.setAttribute('role', 'group');
      el.setAttribute('aria-label', 'Play paths');
      dirRow.appendChild(el);
    }
    return el;
  })();
  if (dial) dial.setAttribute('viewBox', '-56 -56 112 112');
  let open = false, ticks = [], lineTicks = [], ways = [], waySig = '', raf = 0, stopBar = null;
  let lastDialSig = '', lastRateKey = '', lastWaysActive = '';
  let tipPinned = false, hoveredWay = null, hoverKind = '', pointerClickingWays = false;
  // (the slider's ends are the pace's: a quarter of the page's own, to sixteen times it)
  rate.min = String(RATE_SLIDER.min); rate.max = String(RATE_SLIDER.max);

  const svgEl = (name, attrs = {}) => {
    const e = doc.createElementNS(NS, name);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  };
  let dialNodes = null;
  function ensureDialNodes() {
    if (dialNodes || !dial) return dialNodes;
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    const ring = svgEl('circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' });
    const cardinals = CARDINALS.map(([deg, sym]) => {
      const c = Math.cos(rad(deg)), s = -Math.sin(rad(deg));
      const txt = svgEl('text', {
        x: (49.5 * c).toFixed(2),
        y: (49.5 * s + 3.2).toFixed(2),
        class: 'path-cardinal',
        'text-anchor': 'middle',
      });
      txt.textContent = sym;
      return { deg, el: txt };
    });
    const ticksGroup = svgEl('g', { class: 'path-ticks-group' });
    const lineArrow = svgEl('path', { class: 'path-arrow' });
    const orbitArrow = svgEl('path', { class: 'path-arrow path-orbit' });
    dial.append(ring);
    for (const item of cardinals) dial.append(item.el);
    dial.append(ticksGroup, lineArrow, orbitArrow);
    dialNodes = { ring, cardinals, ticksGroup, tickPool: [], lineArrow, orbitArrow };
    return dialNodes;
  }

  const nearest = (deg) => {
    let best = null;
    for (const t of ticks) { const d = Math.abs(((t - deg + 540) % 360) - 180); if (best === null || d < best.d) best = { d, t }; }
    return best ? best.t : null;
  };

  const activeWayOf = (p) => {
    if (!ways.length || p.dir === null) return p.dir === null ? (ways.find((w) => w.id === null) || null) : null;
    const dirId = typeof p.dir === 'string' && p.dir.startsWith('trans') ? 'slide' + p.dir.slice(5) : p.dir;
    const match = ways.find((w) => w.id === dirId);
    if (match) return match;
    if (typeof dirId === 'string') {
      const numbered = ways.find((w) => w.id === dirId + '.0');
      if (numbered) return numbered;
      if (dirId.startsWith('orbit.')) return ways.find((w) => w.id === 'orbit') || null;
    }
    return null;
  };

  function drawDial(dState = null) {
    const nodes = ensureDialNodes();
    if (!nodes) return;
    const p = deps.getPath();
    const isDeg = typeof p.dir === 'number';
    const activeWay = activeWayOf(p);
    const lineSet = new Set(lineTicks);
    const liveDir = !isDeg && p.dir !== null
      ? (dState ? dState.activeDir : (typeof deps.activeDir === 'function' ? deps.activeDir() : null))
      : null;
    const ownDir = dState ? dState.ownDir : deps.ownDir();
    const at = isDeg ? nearest(p.dir) : (liveDir !== null ? nearest(liveDir) : ownDir);
    const shown = isDeg
      ? (at === null || at === undefined ? null : p.rate < 0 ? (at + 180) % 360 : at)
      : liveDir !== null
        ? liveDir
        : (at === null || at === undefined ? null : p.rate < 0 ? (at + 180) % 360 : at);
    const tickPoints = dState?.tickPoints || ticks.map((t) => ({ deg: t, angle: t, line: lineSet.has(t) }));
    const orbitDeg = dState && Number.isFinite(dState.orbitDeg) ? dState.orbitDeg : 0;
    const isOrbit = p.dir !== null && activeWay?.kind === 'orbit';
    const cw = isOrbit && (p.dir === 'cw' ? p.rate > 0 : p.rate < 0);
    const sig = [
      p.dir === null ? 'auto' : p.dir,
      p.rate < 0 ? -1 : 1,
      at,
      shown !== null ? shown.toFixed(2) : '',
      isOrbit ? `${cw ? 1 : 0}:${orbitDeg.toFixed(2)}` : '',
      tickPoints.map((pt) => `${pt.deg}:${pt.angle.toFixed(2)}:${pt.line ? 1 : 0}`).join(','),
    ].join('|');
    if (sig === lastDialSig) return;
    lastDialSig = sig;

    for (const c of nodes.cardinals) {
      const visible = ticks.includes(c.deg);
      c.el.style.display = visible ? '' : 'none';
      if (visible) c.el.setAttribute('class', 'path-cardinal' + (isDeg && at === c.deg ? ' on' : ''));
    }
    while (nodes.tickPool.length < tickPoints.length) {
      const c = svgEl('circle', { class: 'path-tick' });
      nodes.tickPool.push(c);
      nodes.ticksGroup.appendChild(c);
    }
    for (let i = 0; i < nodes.tickPool.length; i++) {
      const el = nodes.tickPool[i];
      if (i >= tickPoints.length) {
        el.style.display = 'none';
        continue;
      }
      const pt = tickPoints[i];
      const isOn = isDeg && pt.deg === at;
      el.style.display = '';
      el.setAttribute('cx', (40 * Math.cos(rad(pt.angle))).toFixed(2));
      el.setAttribute('cy', (-40 * Math.sin(rad(pt.angle))).toFixed(2));
      el.setAttribute('r', isOn ? '4.6' : pt.line ? '2.8' : '2');
      el.setAttribute('class', 'path-tick' + (pt.line ? ' line' : ' can') + (isOn ? ' on' : ''));
      el.setAttribute('data-deg', String(pt.deg));
    }

    if (isOrbit) {
      nodes.lineArrow.style.display = 'none';
      nodes.orbitArrow.style.display = '';
      const dPath = cw
        ? 'M 0 -22 A 22 22 0 1 1 -19.05 11 M -23.5 3.5 L -19.05 11 L -12 8'
        : 'M 0 -22 A 22 22 0 1 0 19.05 11 M 23.5 3.5 L 19.05 11 L 12 8';
      nodes.orbitArrow.setAttribute('d', dPath);
      if (orbitDeg) nodes.orbitArrow.setAttribute('transform', `rotate(${orbitDeg.toFixed(2)})`);
      else nodes.orbitArrow.removeAttribute('transform');
    } else if (shown !== null) {
      nodes.orbitArrow.style.display = 'none';
      nodes.lineArrow.style.display = '';
      const c = Math.cos(rad(shown)), s = -Math.sin(rad(shown));
      nodes.lineArrow.setAttribute('d', `M ${(-22 * c).toFixed(2)} ${(-22 * s).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} M ${(26 * c - 9 * c + 6 * s).toFixed(2)} ${(26 * s - 9 * s - 6 * c).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} L ${(26 * c - 9 * c - 6 * s).toFixed(2)} ${(26 * s - 9 * s + 6 * c).toFixed(2)}`);
      nodes.lineArrow.setAttribute('class', 'path-arrow' + (p.dir === null ? ' own' : ''));
    } else {
      nodes.lineArrow.style.display = 'none';
      nodes.orbitArrow.style.display = 'none';
    }
    dial.setAttribute('aria-valuenow', String(at === null || at === undefined ? 0 : at));
    dial.setAttribute('aria-valuetext', p.dir === null ? 'the page\'s own line, the shortest' : isDeg ? `${at} degrees` : (activeWay?.label || String(p.dir)));
  }

  function renderWays(p) {
    if (!waysBox) return;
    waysBox.hidden = ways.length === 0;
    const sig = ways.map((w) => `${w.id === null ? '' : w.id}:${w.label}`).join('|');
    const activeWay = activeWayOf(p);
    const active = activeWay ? (activeWay.id === null ? '' : String(activeWay.id)) : (p.dir === null ? '' : String(p.dir));
    if (sig !== waySig) {
      waySig = sig;
      lastWaysActive = '';
      while (waysBox.firstChild) waysBox.removeChild(waysBox.firstChild);
      for (const w of ways) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'path-way';
        b.dataset.way = w.id === null ? '' : String(w.id);
        b.title = w.title || w.label;
        // (the generator's one chip, gen-chip.js: its mark and its Fenchel–Nielsen name, as Reload's list and Time + Color show it)
        if (w.name) { b.setAttribute('aria-label', w.title || w.label); b.appendChild(genChipEl(doc, w.name)); }
        else b.textContent = w.label;
        waysBox.appendChild(b);
      }
      if (hoveredWay !== null && !ways.some((w) => w.id === hoveredWay)) setWayHover(null, '');
    }
    if (active !== lastWaysActive || sig === '') {
      lastWaysActive = active;
      for (const b of waysBox.children) {
        b.setAttribute('aria-pressed', String(b.dataset.way === active));
      }
    }
  }

  function setWayHover(wayId, kind) {
    const next = wayId === undefined ? null : wayId;
    if (next === hoveredWay && kind === hoverKind) return;
    if (next === hoveredWay) { hoverKind = kind; return; }
    hoveredWay = next;
    hoverKind = next === null ? '' : kind;
    if (typeof deps.onWayHover === 'function') deps.onWayHover(next);
  }

  function setTip(show) {
    if (!tipEl || !helpBtn) return;
    const want = !!(show || tipPinned);
    if (tipEl.hidden !== !want) {
      tipEl.textContent = want ? TIP_TEXT : '';
      tipEl.hidden = !want;
      place();
    }
    helpBtn.setAttribute('aria-expanded', String(tipPinned));
  }

  function sync() {
    if (!open) return;
    const p = deps.getPath(), can = deps.can();
    // (the slider is left where the hand put it while that still means the path's pace: in the middle it holds the
    //  page's own over a stretch, and a step of the keyboard must be able to leave it)
    const rateKey = `${p.rate}|${can.rate ? 1 : 0}`;
    if (rateKey !== lastRateKey) {
      lastRateKey = rateKey;
      if (rateOfSlider(rate.value) !== Math.abs(p.rate)) rate.value = String(sliderOfRate(p.rate));
      rate.disabled = !can.rate;
      const absRate = Math.abs(p.rate);
      rateOut.textContent = paceText(absRate);
      for (const b of detentBtns) {
        b.disabled = !can.rate;
        b.setAttribute('aria-pressed', String(absRate === Number(b.dataset.rate)));
      }
    }
    const prevWaySig = waySig;
    ways = can.dir && typeof deps.ways === 'function' ? deps.ways() : [];
    const dState = can.dir && typeof deps.dialState === 'function' ? deps.dialState() : null;
    ticks = can.dir ? (dState ? dState.ticks : deps.ticks()) : [];
    lineTicks = can.dir ? (dState ? dState.lineTicks : (typeof deps.lineTicks === 'function' ? deps.lineTicks() : [])) : [];
    const showDir = can.dir && (ticks.length > 0 || ways.length > 0);
    const wasHidden = dirRow.hidden;
    const wasDialHidden = dial.hidden;
    dirRow.hidden = !showDir;
    dial.hidden = !showDir || ticks.length === 0;
    if (showDir) {
      if (!dial.hidden) drawDial(dState);
      renderWays(p);
      dirRow.classList.toggle('no-dial', dial.hidden);
    }
    if (wasHidden !== dirRow.hidden || wasDialHidden !== dial.hidden || prevWaySig !== waySig) place();
  }

  const tickLoop = () => {
    raf = 0;
    if (!open) return;
    if (!pop.hidden && !doc.hidden) sync();
    if (open) raf = requestAnimationFrame(tickLoop);
  };

  const set = (next) => { deps.setPath({ ...deps.getPath(), ...next }); sync(); };
  rate.addEventListener('input', () => { const p = deps.getPath(); set({ rate: Math.sign(p.rate) * rateOfSlider(rate.value) }); });
  // (after a pointer drag ends inside a detent's band, settle the thumb squarely on the tick; keyboard steps are left free)
  const snapThumb = () => {
    const absRate = Math.abs(deps.getPath().rate);
    if (RATE_DETENTS.includes(absRate)) rate.value = String(sliderOfRate(absRate));
  };
  rate.addEventListener('pointerup', snapThumb);
  rate.addEventListener('pointercancel', snapThumb);
  if (tickRow) tickRow.addEventListener('click', (ev) => {
    const b = ev.target instanceof Element ? ev.target.closest('.path-detent') : null;
    if (!b || b.disabled) return;
    const r = Number(b.dataset.rate);
    if (!Number.isFinite(r) || r <= 0) return;
    const p = deps.getPath();
    rate.value = String(sliderOfRate(r));
    set({ rate: (p.rate < 0 ? -1 : 1) * r });
  });
  if (waysBox) {
    waysBox.addEventListener('pointerdown', (ev) => {
      pointerClickingWays = true;
      if (ev.pointerType === 'touch') setWayHover(null, '');
    }, true);
    waysBox.addEventListener('pointerup', () => { setTimeout(() => { pointerClickingWays = false; }, 0); }, true);
    waysBox.addEventListener('pointercancel', () => { pointerClickingWays = false; if (hoverKind !== 'key') setWayHover(null, ''); }, true);
    const hoverEvent = (ev) => {
      if (!open || ev.buttons || (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen')) return;
      const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null;
      if (!b) { if (hoverKind !== 'key') setWayHover(null, ''); return; }
      const raw = b.dataset.way;
      setWayHover(raw === '' ? null : raw, ev.pointerType);
    };
    waysBox.addEventListener('pointerover', hoverEvent);
    waysBox.addEventListener('pointermove', hoverEvent);
    waysBox.addEventListener('pointerleave', () => { if (hoverKind !== 'key') setWayHover(null, ''); });
    waysBox.addEventListener('focusin', (ev) => {
      if (!open || pointerClickingWays) return;
      const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null;
      if (!b) return;
      const raw = b.dataset.way;
      setWayHover(raw === '' ? null : raw, 'key');
    });
    waysBox.addEventListener('focusout', (ev) => {
      if (hoverKind !== 'key') return;
      const next = ev.relatedTarget instanceof Element ? ev.relatedTarget.closest('.path-way') : null;
      if (!next || !waysBox.contains(next)) setWayHover(null, '');
    });
    waysBox.addEventListener('click', (ev) => {
      pointerClickingWays = false;
      const b = ev.target instanceof Element ? ev.target.closest('.path-way') : null;
      if (!b || b.disabled) return;
      const raw = b.dataset.way;
      // (the path that is on is put down by its own key: the page's own path again. Until Thu 17 Dec 2026 a key
      //  "Auto" stood first in the list for that; his note of 11:53: "it's unclear what they do")
      const on = activeWayOf(deps.getPath());
      if (on && on.id !== null && String(on.id) === raw) { set({ dir: null }); return; }
      const dir = raw === '' ? null : (/^\d+$/.test(raw) ? Number(raw) : raw);
      set({ dir });
      if (dir !== null && typeof deps.onWayChosen === 'function') deps.onWayChosen(dir);
    });
  }
  if (closeBtn) closeBtn.addEventListener('click', (ev) => close(ev.detail === 0));
  if (helpBtn) {
    helpBtn.addEventListener('pointerenter', (ev) => { if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') setTip(true); });
    helpBtn.addEventListener('pointerleave', () => setTip(false));
    helpBtn.addEventListener('focus', () => setTip(true));
    helpBtn.addEventListener('blur', () => setTip(false));
    helpBtn.addEventListener('click', () => { tipPinned = !tipPinned; setTip(tipPinned); });
  }
  wheelSlide(rate, { over: rate.parentElement || rate });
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
    const p = deps.getPath(), at = typeof p.dir === 'number' ? nearest(p.dir) : nearest(deps.ownDir() ?? 0), i = ticks.indexOf(at);
    set({ dir: ticks[(i + d + ticks.length) % ticks.length] });
    ev.preventDefault(); ev.stopPropagation();
  });
  // (Escape shuts it wherever the keyboard is: a key of the card that went gray leaves it on the page)
  const esc = (ev) => { if (open && ev.key === 'Escape') { close(true); ev.preventDefault(); ev.stopPropagation(); } };
  const winBlur = () => { if (open) setWayHover(null, ''); };

  // (under the key, or where the bar of keys is right under it, under that: it lay over the two tabs, the prints, the
  //  views and the (i) wherever the row and the bar stand one over the other)
  function place() {
    if (!open) return;
    const p = placeUnderBar(pop, { key: deps.key });
    pop.style.left = Math.round(p.left) + 'px';
    pop.style.top = Math.round(p.top) + 'px';
  }
  function openPop() {
    if (open) return;
    // (the other cards go first: what is up when the card is placed is what stays up beside it)
    if (deps.onOpen) deps.onOpen();
    open = true; pop.hidden = false;
    lastDialSig = ''; lastRateKey = ''; lastWaysActive = '';
    if (deps.key) deps.key.setAttribute('aria-expanded', 'true');
    sync(); place();
    doc.addEventListener('keydown', esc, true);
    if (typeof window !== 'undefined') window.addEventListener('blur', winBlur);
    stopBar = watchBar(pop.ownerDocument, place);
    if (!raf) raf = requestAnimationFrame(tickLoop);
    rate.focus({ preventScroll: true });
  }
  function close(back = false) {
    if (!open) return;
    open = false; pop.hidden = true;
    tipPinned = false;
    if (tipEl) { tipEl.hidden = true; tipEl.textContent = ''; }
    if (helpBtn) helpBtn.setAttribute('aria-expanded', 'false');
    setWayHover(null, '');
    if (deps.key) deps.key.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('keydown', esc, true);
    if (typeof window !== 'undefined') window.removeEventListener('blur', winBlur);
    if (stopBar) { stopBar(); stopBar = null; }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (back && deps.key) deps.key.focus({ preventScroll: true });
    if (deps.onClose) deps.onClose();
  }
  return {
    open: openPop, close, sync, isOpen: () => open,
    state: () => ({
      open,
      hold: PATH.hold,
      ticks: ticks.slice(),
      lineTicks: lineTicks.slice(),
      ways: ways.map((w) => ({ id: w.id, label: w.label })),
      dirShown: !dirRow.hidden,
      dialShown: !dial.hidden,
      tipShown: !!(tipEl && !tipEl.hidden),
      words: (pop.textContent || '').replace(/\s+/g, ' ').trim(),
    }),
  };
}
