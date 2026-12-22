// kaleido.js — the hero: ∗442, the square kaleidoscope, at tc=t4.r1.0.r2, with the law drawn exactly.
//
// Every copy of the piece holds the Clocks' scroll, laid as the Clocks lay it, and shows the Clocks' one-way wipe at
// its own part of the round, q_v(s) = frac(ε_v (s/T − τ_v/m)): the colour runs from the foot of the stem into the eye,
// then drains after itself from the foot. A copy whose value turns time round shows the home copy's film run
// backwards: its colour comes out of the eye towards the foot, then draws back into the foot. Every value comes from
// walking across the walls from home with law.js valMul (kaleido-core.js), and kaleido-check.mjs holds the picture
// against the app's own Clocks point by point. Blue ▶ keeps time; orange ◀ turns it round. While one of home's walls
// is highlighted, every wall like it is aqua: dashed while its two sides differ, solid at the moments they agree.
//
// mount(node, { reduced }) → { start, stop, theme }. A static layer (the tints, the empty scrolls, the walls, the
// marks) is drawn once per size and theme; a frame fills the eight values' scrolls into every copy (one path per value,
// laid by each copy's motion) and draws the highlighted walls.
import { el, canvas, row, chips, slider, button, readout, frames, colors, fmt } from './ui.js';
import { valKey, valMul } from '../law.js';
import {
  PIECE, T, M, PHI, NAMES, closeValues, valName, isBack, phaseAt, phaseGap, fillSpan, fillPoly, tiling, apply, HOME, wallMoments, freeSpot, wallSpot,
} from './kaleido-core.js';

const STYLE = `
[data-fig="kaleido"] .k-stage { position: relative; }
[data-fig="kaleido"] .k-strip { margin-top: 4px; }
[data-fig="kaleido"] .k-strip .fig-canvas { touch-action: pan-y; cursor: ew-resize; }
[data-fig="kaleido"] .k-goto { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; }
[data-fig="kaleido"] .k-goto:empty { display: none; }
[data-fig="kaleido"] .k-head { margin: 12px 0 0; font-size: 0.82rem; color: var(--ink-2); }
[data-fig="kaleido"] .k-head b { color: var(--ink); font-variant-numeric: tabular-nums; }
[data-fig="kaleido"] table.k-table { width: 100%; table-layout: fixed; border-collapse: separate; border-spacing: 4px; margin: 2px -4px 0; width: calc(100% + 8px); font-size: 0.82rem; }
[data-fig="kaleido"] .k-table th { font-weight: 600; color: var(--ink-2); text-align: left; padding: 4px 2px 0; border: 0; font-size: 0.78rem; }
[data-fig="kaleido"] .k-table td { border: 1px solid var(--grid); border-radius: 8px; padding: 5px 7px 6px; vertical-align: top; background: var(--surface); overflow: hidden; }
[data-fig="kaleido"] .k-table td.k-pair { border-color: var(--third); }
[data-fig="kaleido"] .k-table td.k-agree { box-shadow: inset 0 0 0 2px var(--third); }
[data-fig="kaleido"] .k-name { font-weight: 650; color: var(--ink); white-space: nowrap; }
[data-fig="kaleido"] .k-role { color: var(--ink-2); font-size: 0.72rem; line-height: 1.25; min-height: 1.25em; }
[data-fig="kaleido"] .k-q { font-variant-numeric: tabular-nums; color: var(--ink); font-size: 0.8rem; }
[data-fig="kaleido"] .k-bar { position: relative; height: 6px; border-radius: 3px; background: var(--grid); margin: 5px 0 3px; overflow: hidden; }
[data-fig="kaleido"] .k-fill { position: absolute; top: 0; bottom: 0; left: 0; width: 0; border-radius: 3px; }
[data-fig="kaleido"] .k-note { font-size: 0.78rem; color: var(--ink-2); margin: 4px 0 0; }
[data-fig="kaleido"] .k-ln { display: inline-block; width: 18px; height: 0; border-top: 2px dashed var(--third); margin-right: 5px; vertical-align: 3px; }
`;

/** A colour with an alpha, from #rgb / #rrggbb (or rgb()): canvas wants one string. */
function withAlpha(c, a) {
  const s = String(c).trim();
  let r, g, b;
  if (s[0] === '#') {
    const h = s.length === 4 ? s.slice(1).split('').map((x) => x + x).join('') : s.slice(1, 7);
    r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16);
  } else {
    const m = s.match(/[\d.]+/g);
    if (!m || m.length < 3) return s;
    [r, g, b] = m.map(Number);
  }
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

const sec = (x) => fmt(x, 2) + ' s';
const q3 = (q) => q.toFixed(3).replace(/^0/, '');

export default function mount(node, ctx = {}) {
  const reduced = !!ctx.reduced;
  node.append(el('style', {}, STYLE));

  // ---------------------------------------------------------------------------------------------------- the law
  const VALS = closeValues().list;                           // 0, r1, r2, 3, 1, r0, r3, 2 (imageOf's order)
  const ID = VALS[0];
  const role = new Map();                                    // value key -> 'home', 'across a', …
  role.set(valKey(ID), ['home']);
  NAMES.forEach((s, i) => { const k = valKey(PHI[i]); role.set(k, [...(role.get(k) || []), 'across ' + s]); });
  const BACKS = VALS.filter(isBack).length;
  const spotAC = freeSpot('ac', 0.04), spotAB = freeSpot('ab', 0.04);
  // (where each of home's walls is named: on the wall, clear of the scroll, clear of the names round corner ac,
  // and clear of the word "home", which stands in the room by corner ab; b's tag stands 0.24 from the right angle,
  // on a wall 2 long, so from a 443 px page up its edge clears that corner by 5 px or more and it reads as b's, not
  // the corner's, and it leaves 2 px or more to the scroll's band on either side of b)
  const wallAt = { a: wallSpot('a', 0.25, 0.45).at, b: wallSpot('b', 0.88, 0.88).at, c: wallSpot('c', 0.15, 0.2).at };
  const homeWall = Object.fromEntries(HOME.walls.map((W, i) => [W.name, { W, v: PHI[i], w: PHI[i], moments: wallMoments(PHI[i]) }]));

  // ---------------------------------------------------------------------------------------------------- state
  let s = reduced ? 0.75 : 0;          // the time, seconds into the period
  let playing = !reduced;
  let mode = 'none';                   // 'none', or the name of a wall of home: the walls like it are drawn
  let col = colors(node);

  // ---------------------------------------------------------------------------------------------------- the stage
  const stage = el('div', { class: 'k-stage' });
  node.append(stage);
  let view = null, tile = null, vis = [], stat = null, over = null, body = null;
  let ready = false;                   // (ui.canvas draws once while it is being made: nothing is drawn until all is)
  const cv = canvas(stage, {
    aspect: 0.58, min: 360, max: 540,
    label: `The square kaleidoscope ∗442 at tc=${PIECE.address}: a scroll in every copy of its triangle, each filling and draining once in ${T} s; the copies that turn time round run their round backwards.`,
    draw: () => { if (ready) { layout(); paint(); } },
  });
  const strip = el('div', { class: 'k-strip' });
  node.append(strip);
  const sv = canvas(strip, { aspect: 0, min: 46, max: 46, label: 'The period, 0 to 6 s, with the time now and the moments the highlighted walls agree', draw: () => { if (ready) paintStrip(); } });

  // ---------------------------------------------------------------------------------------------------- controls
  const r1 = row(node);
  const playBtn = button(r1, { text: '', onClick: () => setPlaying(!playing) });
  const ts = slider(r1, {
    label: 'Time', min: 0, max: T, step: 0.01, value: s, format: (x) => sec(x),
    onInput: (x) => { s = Math.min(x, T - 1e-9); setPlaying(false); draw(); tell(true); },
  });
  ts.node.querySelector('output')?.setAttribute('aria-live', 'off');
  const r2 = row(node);
  const modeChips = chips(r2, {
    label: 'Highlight',
    items: [
      { value: 'none', text: 'none', title: 'Draw every wall alike' },
      ...NAMES.filter((n) => homeWall[n].w.r).map((n) => ({ value: n, text: 'across ' + n, title: `Draw in aqua every wall like home's wall ${n}, and mark when its two sides agree` })),
    ],
    value: mode,
    onChange: (v) => { mode = v; layoutStatic(); draw(); paintGoto(); paintLegend(); tell(true); },
  });
  const goto = el('span', { class: 'k-goto', role: 'group', 'aria-label': 'Go to a moment the two sides agree' });
  r2.append(goto);
  const say = readout(node);
  const legend = el('div', { class: 'fig-legend' });
  node.append(legend);

  // ---------------------------------------------------------------------------------------------------- the table
  const head = el('p', { class: 'k-head' });
  node.append(head);
  const tbl = el('table', { class: 'k-table' });
  node.append(tbl);
  const cells = new Map();
  for (const back of [false, true]) {
    const group = VALS.filter((v) => isBack(v) === back).sort((a, b) => a.t - b.t);
    tbl.append(el('tr', {}, el('th', { colspan: group.length, scope: 'colgroup' }, back ? '◀ turn time round: they run their round backwards' : '▶ keep time: they run their round forwards')));
    const tr = el('tr');
    for (const v of group) {
      const fill = el('span', { class: 'k-fill', style: { background: back ? col.back : col.fwd } });
      const q = el('span', { class: 'k-q' });
      const td = el('td', {},
        el('div', { class: 'k-name' }, (back ? '◀ ' : '▶ ') + valName(v)),
        el('div', { class: 'k-role' }, ...((role.get(valKey(v)) || ['\u00a0']).map((r) => el('div', {}, r)))),
        el('div', { class: 'k-bar', title: 'The full part of the band, from the foot of the stem (left) to the eye (right)' }, fill),
        q);
      tr.append(td);
      cells.set(valKey(v), { td, fill, q, v });
    }
    tbl.append(tr);
  }
  node.append(el('p', { class: 'k-note' }, 'Each bar is its kind’s scroll laid straight: the foot of the stem on the left, the eye on the right. Blue fills rightwards and drains from the left; orange does the same backwards.'));

  head.append(
    el('b', {}, String(VALS.length)), ' kinds of copy, ', el('b', {}, String(BACKS)), ' of them turn time round. Each kind’s part of its round now, ',
    el('i', {}, 'q'), ' = frac(±(s/T − τ/m)), with T = ', el('b', {}, T + ' s'), ' and m = ', el('b', {}, String(M)), ':',
  );

  // ---------------------------------------------------------------------------------------------------- layout
  function layout() {
    const w = cv.w, h = cv.h;
    if (!w || !h) return;
    const across = w < 520 ? 7 : w < 760 ? 10 : 13.5;
    const k = w / across, centre = [0.15, 0.55];
    const box = { x0: centre[0] - w / 2 / k, x1: centre[0] + w / 2 / k, y0: centre[1] - h / 2 / k, y1: centre[1] + h / 2 / k };
    view = { k, centre, box, w, h };
    tile = tiling(box, PHI, M, { pad: 2.2 });
    const inView = (c) => {
      const xs = Object.values(c.corners).map((p) => p[0]), ys = Object.values(c.corners).map((p) => p[1]);
      return Math.max(...xs) > box.x0 && Math.min(...xs) < box.x1 && Math.max(...ys) > box.y0 && Math.min(...ys) < box.y1;
    };
    vis = tile.copies.filter(inView).map((c) => ({ ...c, key: valKey(c.v) }));
    body = pathOf(PIECE.scroll.poly);
    layoutStatic();
  }
  const sx = (p) => view.w / 2 + (p[0] - view.centre[0]) * view.k;
  const sy = (p) => view.h / 2 - (p[1] - view.centre[1]) * view.k;
  /** The canvas transform that lays the home piece's plane onto a copy, on the screen, in device pixels. */
  function copyTransform(g, A, dpr) {
    const k = view.k * dpr;
    g.setTransform(k * A[0], -k * A[3], k * A[1], -k * A[4], dpr * (view.w / 2 + view.k * (A[2] - view.centre[0])), dpr * (view.h / 2 - view.k * (A[5] - view.centre[1])));
  }
  function pathOf(poly) {
    const p = new Path2D();
    poly.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])));
    p.closePath();
    return p;
  }

  function layoutStatic() {
    if (!view) return;
    const dpr = cv.dpr, W = cv.canvas.width, H = cv.canvas.height;
    if (!stat) stat = document.createElement('canvas');
    if (stat.width !== W || stat.height !== H) { stat.width = W; stat.height = H; }
    const g = stat.getContext('2d');
    const dark = (getComputedStyle(node).getPropertyValue('color-scheme') || '').includes('dark') || isDarkInk(col.ink);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = col.surface;
    g.fillRect(0, 0, W, H);
    // the copies, tinted by the way they run, and their empty scrolls
    const tri = pathOf(HOME.poly);
    for (const c of vis) {
      copyTransform(g, c.A, dpr);
      g.fillStyle = withAlpha(c.back ? col.back : col.fwd, dark ? 0.055 : 0.045);
      g.fill(tri);
      g.fillStyle = withAlpha(col.ink, dark ? 0.13 : 0.085);
      g.fill(body);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the walls
    g.lineCap = 'round';
    g.strokeStyle = col.axis;
    g.lineWidth = 1;
    g.beginPath();
    for (const wl of tile.walls) { g.moveTo(sx(wl.P), sy(wl.P)); g.lineTo(sx(wl.Q), sy(wl.Q)); }
    g.stroke();
    // what is written over the scrolls, drawn after them: home's outline, the walls' names, the copies' directions
    if (!over) over = document.createElement('canvas');
    if (over.width !== W || over.height !== H) { over.width = W; over.height = H; }
    const o = over.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, W, H);
    o.setTransform(dpr, 0, 0, dpr, 0, 0);
    o.strokeStyle = col.ink;
    o.lineWidth = 1.6;
    o.lineJoin = 'round';
    o.beginPath();
    HOME.poly.forEach((p, i) => (i ? o.lineTo(sx(p), sy(p)) : o.moveTo(sx(p), sy(p))));
    o.closePath();
    o.stroke();
    // each copy's direction; round home's corner where a meets c, each copy's value too: the eight kinds once each
    const corner = HOME.corners.ac.at, fs = Math.max(10, Math.min(12, Math.round(view.k * 0.17)));
    o.textAlign = 'center';
    o.textBaseline = 'middle';
    for (const c of vis) {
      const p = apply(c.A, spotAC.at), ring = Math.hypot(c.corners.ac[0] - corner[0], c.corners.ac[1] - corner[1]) < 1e-6;
      const isHome = ring && c.key === valKey(ID);
      o.font = `${ring ? 650 : 600} ${fs}px ${col.font}`;
      o.globalAlpha = ring ? 1 : 0.62;
      haloText(o, (c.back ? '◀' : '▶') + (ring ? ' ' + c.name : ''), sx(p), sy(p), isHome ? col.ink : col.ink2, col.surface);
      o.globalAlpha = 1;
    }
    // "home", in the room by its corner where a meets b
    o.font = `650 ${fs}px ${col.font}`;
    haloText(o, 'home', sx(spotAB.at), sy(spotAB.at), col.ink, col.surface);
    // the names of home's walls, on the walls
    o.font = `italic 650 ${fs + 1}px ${col.font}`;
    for (const W of HOME.walls) tag(o, W.name, sx(wallAt[W.name]), sy(wallAt[W.name]), fs + 1);
  }
  /** A wall's name in a small rounded tag that sits on the wall. */
  function tag(g, text, x, y, size) {
    const w = Math.max(size + 6, g.measureText(text).width + 10), h = size + 6, r = h / 2;
    g.beginPath();
    g.moveTo(x - w / 2 + r, y - h / 2);
    g.arcTo(x + w / 2, y - h / 2, x + w / 2, y + h / 2, r);
    g.arcTo(x + w / 2, y + h / 2, x - w / 2, y + h / 2, r);
    g.arcTo(x - w / 2, y + h / 2, x - w / 2, y - h / 2, r);
    g.arcTo(x - w / 2, y - h / 2, x + w / 2, y - h / 2, r);
    g.closePath();
    g.fillStyle = col.surface;
    g.fill();
    g.strokeStyle = col.ink;
    g.lineWidth = 1.2;
    g.stroke();
    g.fillStyle = col.ink;
    g.fillText(text, x, y + 0.5);
  }
  function isDarkInk(ink) { const m = withAlpha(ink, 1).match(/[\d.]+/g); return m ? (Number(m[0]) + Number(m[1]) + Number(m[2])) / 3 > 128 : false; }
  function haloText(g, text, x, y, ink, halo) {
    g.lineWidth = 3;
    g.strokeStyle = withAlpha(halo, 0.85);
    g.strokeText(text, x, y);
    g.fillStyle = ink;
    g.fillText(text, x, y);
  }

  // ---------------------------------------------------------------------------------------------------- a frame
  /** How near the two sides of the walls like home's wall `name` are to agreeing: 1 when they agree, 0 a little way off. */
  function agreement(name) {
    const hw = homeWall[name];
    if (!hw) return 0;
    const gap = phaseGap(phaseAt(ID, s), phaseAt(hw.v, s));
    return Math.max(0, 1 - gap / 0.03);
  }
  function paint() {
    if (!view || !stat || !over) return;
    const g = cv.g, dpr = cv.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(stat, 0, 0);
    // the full part of each kind's scroll, laid into every copy of that kind
    const full = new Map();
    for (const v of VALS) { const P = fillPoly(phaseAt(v, s)); full.set(valKey(v), P.length ? pathOf(P) : null); }
    for (const c of vis) {
      const P = full.get(c.key);
      if (!P) continue;
      copyTransform(g, c.A, dpr);
      g.fillStyle = c.back ? col.back : col.fwd;
      g.fill(P);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the walls like home's wall `mode`: aqua, dashed while their two sides differ, solid and wide as they agree
    if (mode !== 'none') {
      const hw = homeWall[mode], key = valKey(hw.w), kk = agreement(mode);
      const fam = tile.walls.filter((wl) => valKey(wl.w) === key);
      g.lineCap = 'round';
      if (kk > 0) {
        g.strokeStyle = withAlpha(col.third, 0.28 * kk);
        g.lineWidth = 2 + 7 * kk;
        g.setLineDash([]);
        g.beginPath();
        for (const wl of fam) { g.moveTo(sx(wl.P), sy(wl.P)); g.lineTo(sx(wl.Q), sy(wl.Q)); }
        g.stroke();
      }
      g.strokeStyle = col.third;
      g.lineWidth = 1.6 + 1.2 * kk;
      g.setLineDash(kk > 0.5 ? [] : [5, 4]);
      g.beginPath();
      for (const wl of fam) { g.moveTo(sx(wl.P), sy(wl.P)); g.lineTo(sx(wl.Q), sy(wl.Q)); }
      g.stroke();
      g.setLineDash([]);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(over, 0, 0);
  }

  function paintStrip() {
    const g = sv.g, w = sv.w, h = sv.h;
    if (!w) return;
    g.setTransform(sv.dpr, 0, 0, sv.dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const x0 = 16, x1 = w - 16, y = 22, X = (t) => x0 + ((x1 - x0) * t) / T;
    g.strokeStyle = col.axis;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    g.font = `11px ${col.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    // (the m parts of the period, and the halves of each part, where the walls turn time)
    for (let i = 0; i <= 2 * M; i++) {
      const t = (i * T) / (2 * M), major = i % 2 === 0;
      g.strokeStyle = major ? col.ink2 : col.axis;
      g.beginPath(); g.moveTo(X(t), y - (major ? 5 : 3)); g.lineTo(X(t), y + (major ? 5 : 3)); g.stroke();
      if (major) { g.fillStyle = col.ink2; g.fillText(i === 2 * M ? fmt(t, 2) + ' s' : fmt(t, 2), X(t), y + 8); }
    }
    // the moments the highlighted walls agree
    if (mode !== 'none') {
      const mo = homeWall[mode].moments;
      g.textBaseline = 'bottom';
      for (const t of mo.times) {
        g.fillStyle = col.third;
        g.beginPath(); g.moveTo(X(t), y - 6); g.lineTo(X(t) + 6, y); g.lineTo(X(t), y + 6); g.lineTo(X(t) - 6, y); g.closePath(); g.fill();
        g.fillStyle = col.ink;
        g.fillText(sec(t), X(t), y - 8);
      }
    }
    // now
    g.strokeStyle = col.ink;
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(X(s), y - 9); g.lineTo(X(s), y + 9); g.stroke();
  }

  function paintTable() {
    const pair = mode === 'none' ? null : [valKey(ID), valKey(homeWall[mode].v)];
    for (const { td, fill, q, v } of cells.values()) {
      const ph = phaseAt(v, s), [a, b] = fillSpan(ph);
      fill.style.left = (a * 100).toFixed(2) + '%';
      fill.style.width = ((b - a) * 100).toFixed(2) + '%';
      q.textContent = 'q = ' + q3(ph);
      const on = !!pair && pair.includes(valKey(v));
      td.classList.toggle('k-pair', on);
      td.classList.toggle('k-agree', on && sameNow(mode));
    }
  }

  function draw() { paint(); paintStrip(); paintTable(); }

  // ---------------------------------------------------------------------------------------------------- words
  function paintGoto() {
    goto.replaceChildren();
    if (mode === 'none') return;
    for (const t of homeWall[mode].moments.times) {
      const b = el('button', { type: 'button', class: 'fig-button', title: `Pause at ${sec(t)}, when the two sides of the walls like ${mode} agree` }, 'at ' + sec(t));
      b.addEventListener('click', () => { s = t; setPlaying(false); ts.set(s); draw(); tell(true); });
      goto.append(b);
    }
  }
  let said = '';
  /** Whether home and the copy across home's wall `name` show the same now, as the table prints it (three decimals). */
  const sameNow = (name) => q3(phaseAt(ID, s)) === q3(phaseAt(homeWall[name].v, s));
  function tell(force = false) {
    let text;
    if (mode === 'none') {
      text = `Home and its seven neighbours round the corner where a meets c are the ${VALS.length} kinds of copy; the ${BACKS} marked ◀ run their round backwards. Highlight a wall to see when its two sides agree.`;
    } else {
      const hw = homeWall[mode], mo = hw.moments, off = fmt((hw.w.t * T) / M, 2);
      const claim = `Across ${mode} (${valName(hw.w)}: time turns round, t ↦ ${off} s − t) the two sides agree at ${sec(mo.times[0])} and ${sec(mo.times[1])}, and so do those of every aqua wall.`;
      let now;
      if (playing) now = agreement(mode) > 0.5 ? ' They agree now.' : '';
      else {
        const qa = q3(phaseAt(ID, s)), qb = q3(phaseAt(hw.v, s));
        now = sameNow(mode) ? ` At ${sec(s)} home and the copy across ${mode} are both at q = ${qa}: they agree.` : ` At ${sec(s)} home is at q = ${qa}, the copy across ${mode} at q = ${qb}.`;
      }
      text = claim + now;
    }
    if (text !== said || force) { said = text; say.say(text); }
  }
  /** The legend: the two directions, and the aqua walls only while a wall is highlighted, as they are drawn. */
  function paintLegend() {
    const items = [
      el('span', {}, el('span', { class: 'sw', style: { background: col.fwd } }), '▶ keeps time'),
      el('span', {}, el('span', { class: 'sw', style: { background: col.back } }), '◀ turns time round'),
    ];
    if (mode !== 'none') {
      items.push(el('span', {}, el('span', { class: 'k-ln', style: { borderTopColor: col.third } }),
        `walls like ${mode}: dashed while their two sides differ, solid when they agree`));
    }
    legend.replaceChildren(...items);
  }

  // ---------------------------------------------------------------------------------------------------- time
  function setPlaying(on) {
    playing = on;
    playBtn.textContent = on ? '❚❚ Pause' : '▶ Play';
    playBtn.title = on ? 'Pause' : `Play the period (${T} s)`;
    if (on && visible) loop.start();
    if (!on) loop.stop();
  }
  let visible = false, lastKK = 0;
  const loop = frames((dt) => {
    if (playing) s = (s + dt) % T;
    ts.set(s);
    draw();
    if (playing && mode !== 'none') {
      const kk = agreement(mode);
      if ((kk > 0.5) !== (lastKK > 0.5)) tell();
      lastKK = kk;
    }
  });

  // (a press or a drag on the period strip sets the time)
  let dragging = false;
  const fromStrip = (e) => {
    const r = sv.canvas.getBoundingClientRect(), x0 = 16, x1 = r.width - 16;
    s = Math.max(0, Math.min(T - 1e-9, ((e.clientX - r.left - x0) / (x1 - x0)) * T));
    setPlaying(false); ts.set(s); draw();
  };
  sv.canvas.addEventListener('pointerdown', (e) => { dragging = true; sv.canvas.setPointerCapture?.(e.pointerId); fromStrip(e); });
  sv.canvas.addEventListener('pointermove', (e) => { if (dragging) fromStrip(e); });
  const end = () => { if (dragging) { dragging = false; tell(true); } };
  sv.canvas.addEventListener('pointerup', end);
  sv.canvas.addEventListener('pointercancel', end);

  ready = true;
  setPlaying(playing);
  paintLegend();
  paintGoto();
  tell(true);
  layout();
  draw();

  return {
    start() { visible = true; if (playing) loop.start(); else draw(); },
    stop() { visible = false; loop.stop(); },
    still() { if (playing) setPlaying(false); },
    theme() {
      col = colors(node);
      for (const { fill, v } of cells.values()) fill.style.background = isBack(v) ? col.back : col.fwd;
      layoutStatic(); paintLegend(); draw();
    },
  };
}
