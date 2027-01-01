// path-dial.js — the dial of Play's card (path-pop.js): the closed lines a wallpaper can be played along, each to be
// taken both ways, and the arrow of the way Play takes.

import { fromMiddle, keepHand, svgEl } from './pop-card.js';

const rad = (d) => (d * Math.PI) / 180;
const CARDINALS = Object.freeze([[0, '→'], [90, '↑'], [180, '←'], [270, '↓']]);

/**
 * getPath() → { rate, dir }; getTicks(), getLineTicks() → degrees, the ways the dial has and those of them that are
 * mirrors' lines; wayOf(path) → the line of the list the path is, or null; ownDir(), activeDir() → degrees | null, the
 * page's own way and the one it is going now; choose(dir): the hand aims it.
 */
export function createPathDial({ doc, dial, getPath, getTicks, getLineTicks, wayOf, ownDir, activeDir, choose }) {
  let nodes = null, drawn = '', on = null;                                  // (on: the tick that the path is on, as it was drawn last)
  dial.setAttribute('viewBox', '-56 -56 112 112');

  function nodesOf() {
    if (nodes) return nodes;
    while (dial.firstChild) dial.removeChild(dial.firstChild);
    const ring = svgEl(doc, 'circle', { cx: 0, cy: 0, r: 40, class: 'path-ring' });
    const cardinals = CARDINALS.map(([deg, sym]) => {
      const c = Math.cos(rad(deg)), s = -Math.sin(rad(deg));
      const txt = svgEl(doc, 'text', {
        x: (49.5 * c).toFixed(2),
        y: (49.5 * s + 3.2).toFixed(2),
        class: 'path-cardinal',
        'text-anchor': 'middle',
      });
      txt.textContent = sym;
      return { deg, el: txt };
    });
    const ticksGroup = svgEl(doc, 'g', { class: 'path-ticks-group' });
    const lineArrow = svgEl(doc, 'path', { class: 'path-arrow' });
    const orbitArrow = svgEl(doc, 'path', { class: 'path-arrow path-orbit' });
    dial.append(ring);
    for (const item of cardinals) dial.append(item.el);
    dial.append(ticksGroup, lineArrow, orbitArrow);
    nodes = { cardinals, ticksGroup, tickPool: [], lineArrow, orbitArrow };
    return nodes;
  }

  const nearest = (deg) => {
    let best = null;
    for (const t of getTicks()) { const d = Math.abs(((t - deg + 540) % 360) - 180); if (best === null || d < best.d) best = { d, t }; }
    return best ? best.t : null;
  };

  /** What the dial has to show of the path `p`: the tick it is on, the way the arrow points, and the ticks themselves. */
  function reading(p, dState) {
    const isDeg = typeof p.dir === 'number', way = wayOf(p);
    // (with no way chosen too the arrow is where Play goes, or would: a swipe or a turn may have led it off the page's own way. Until Thu 31 Dec 2026 it showed that one yet)
    const live = isDeg ? null : dState ? dState.activeDir : activeDir();
    const own = dState ? dState.ownDir : ownDir();
    const at = isDeg ? dState?.lit ?? nearest(p.dir) : live !== null ? nearest(live) : own;
    const points = dState?.tickPoints || pointsOf(getTicks(), new Set(getLineTicks())), dot = points.find(({ deg }) => deg === at)?.angle ?? at;
    const shown = live !== null ? live : dot === null || dot === undefined ? null : p.rate < 0 ? (dot + 180) % 360 : dot;
    const isOrbit = p.dir !== null && way?.kind === 'orbit';
    return {
      p, isDeg, way, at, shown, isOrbit,
      // (Spin goes against the clock too, but as one sees it from infinity's side, and its key says which: play-ways.js, asSeen)
      cw: isOrbit && (dState?.isClock ?? (p.dir === 'cw' || (p.dir === 'spin' && !!way.name && !way.name.icon.isBack)) === p.rate > 0),
      orbitDeg: dState && Number.isFinite(dState.orbitDeg) ? dState.orbitDeg : 0,
      points,
    };
  }
  const pointsOf = (ticks, lines) => ticks.map((t) => ({ deg: t, angle: t, line: lines.has(t) }));
  const signature = ({ p, at, shown, isOrbit, cw, orbitDeg, points }) => [
    p.dir === null ? 'auto' : p.dir,
    p.rate < 0 ? -1 : 1,
    at,
    shown !== null ? shown.toFixed(2) : '',
    isOrbit ? `${cw ? 1 : 0}:${orbitDeg.toFixed(2)}` : '',
    points.map((pt) => `${pt.deg}:${pt.angle.toFixed(2)}:${pt.line ? 1 : 0}`).join(','),
  ].join('|');

  function drawCardinals({ isDeg, at }) {
    const ticks = getTicks();
    for (const c of nodes.cardinals) {
      const visible = ticks.includes(c.deg);
      c.el.style.display = visible ? '' : 'none';
      if (visible) c.el.setAttribute('class', 'path-cardinal' + (isDeg && at === c.deg ? ' on' : ''));
    }
  }
  function drawTicks({ isDeg, at, points }) {
    while (nodes.tickPool.length < points.length) {
      const c = svgEl(doc, 'circle', { class: 'path-tick' });
      nodes.tickPool.push(c);
      nodes.ticksGroup.appendChild(c);
    }
    for (let i = 0; i < nodes.tickPool.length; i++) {
      const el = nodes.tickPool[i];
      if (i >= points.length) {
        el.style.display = 'none';
        continue;
      }
      const pt = points[i];
      const isOn = isDeg && pt.deg === at;
      el.style.display = '';
      el.setAttribute('cx', (40 * Math.cos(rad(pt.angle))).toFixed(2));
      el.setAttribute('cy', (-40 * Math.sin(rad(pt.angle))).toFixed(2));
      el.setAttribute('r', isOn ? '4.6' : pt.line ? '2.8' : '2');
      el.setAttribute('class', 'path-tick' + (pt.line ? ' line' : ' can') + (isOn ? ' on' : ''));
      el.setAttribute('data-deg', String(pt.deg));
    }
  }
  /** Round a point an arrow bent round the middle, along a line a straight one, and none where the page has no way of its own. */
  function drawArrow({ p, shown, isOrbit, cw, orbitDeg }) {
    const { lineArrow, orbitArrow } = nodes;
    if (isOrbit) {
      lineArrow.style.display = 'none';
      orbitArrow.style.display = '';
      const dPath = cw
        ? 'M 0 -22 A 22 22 0 1 1 -19.05 11 M -23.5 3.5 L -19.05 11 L -12 8'
        : 'M 0 -22 A 22 22 0 1 0 19.05 11 M 23.5 3.5 L 19.05 11 L 12 8';
      orbitArrow.setAttribute('d', dPath);
      if (orbitDeg) orbitArrow.setAttribute('transform', `rotate(${orbitDeg.toFixed(2)})`);
      else orbitArrow.removeAttribute('transform');
    } else if (shown !== null) {
      orbitArrow.style.display = 'none';
      lineArrow.style.display = '';
      const c = Math.cos(rad(shown)), s = -Math.sin(rad(shown));
      lineArrow.setAttribute('d', `M ${(-22 * c).toFixed(2)} ${(-22 * s).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} M ${(26 * c - 9 * c + 6 * s).toFixed(2)} ${(26 * s - 9 * s - 6 * c).toFixed(2)} L ${(26 * c).toFixed(2)} ${(26 * s).toFixed(2)} L ${(26 * c - 9 * c - 6 * s).toFixed(2)} ${(26 * s - 9 * s + 6 * c).toFixed(2)}`);
      lineArrow.setAttribute('class', 'path-arrow' + (p.dir === null ? ' own' : ''));
    } else {
      lineArrow.style.display = 'none';
      orbitArrow.style.display = 'none';
    }
  }
  function draw(dState = null) {
    nodesOf();
    const now = reading(getPath(), dState), { p, at } = now, sig = signature(now);
    on = at;
    if (sig === drawn) return;
    drawn = sig;
    drawCardinals(now);
    drawTicks(now);
    drawArrow(now);
    dial.setAttribute('aria-valuenow', String(at === null || at === undefined ? 0 : at));
    dial.setAttribute('aria-valuetext', p.dir === null ? 'the page\'s own line, the shortest' : now.isDeg ? `${at} degrees` : (now.way?.label || String(p.dir)));
  }

  // ---- the hand on it: a press or a drag aims at the tick nearest to it, and an arrow key goes to the next one
  let held = false;
  const aimAt = (ev) => {
    const { x, y } = fromMiddle(dial, ev);
    if (Math.hypot(x, y) < 6 || !getTicks().length) return;
    const t = nearest(((Math.atan2(-y, x) * 180) / Math.PI + 360) % 360);
    const p = getPath();
    if (t !== null) choose(p.rate < 0 ? (t + 180) % 360 : t);
  };
  const letGo = () => { held = false; };
  dial.addEventListener('pointerdown', (ev) => { held = true; keepHand(dial, ev); aimAt(ev); ev.preventDefault(); });
  dial.addEventListener('pointermove', (ev) => { if (held) aimAt(ev); });
  dial.addEventListener('pointerup', letGo); dial.addEventListener('pointercancel', letGo);
  dial.addEventListener('keydown', (ev) => {
    const ticks = getTicks(), d = ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1 : 0;
    if (!d || !ticks.length) return;
    // (from the dot that is lit, or with no way chosen from the one by which Play would go as the pale arrow points)
    const p = getPath(), pale = p.dir === null && on !== null ? (p.rate < 0 ? (on + 180) % 360 : on) : null, at = typeof p.dir === 'number' ? on ?? nearest(p.dir) : nearest(pale ?? ownDir() ?? 0), i = ticks.indexOf(at);
    choose(ticks[(i + d + ticks.length) % ticks.length]);
    ev.preventDefault(); ev.stopPropagation();
  });

  return { draw, reset() { drawn = ''; } };
}
