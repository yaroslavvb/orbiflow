// wall.js — the figure "wall" (section "Its symmetry"): walls in 1+1 D. Above, the strip now: one line of space with
// the home cell and its copies, a dot looping in the home cell over the 6 s period, with a trail of its last 0.9 s.
// Below, the space-time diagram: x across, t up, one period, every dot's world-line. A wall either keeps time or turns
// it round, with an offset in quarters; a wall that turns time round is a half-turn of the (x, t) plane about its two
// mirror moments, marked ◆ on the wall, where the two sides show the same moment (the wall glows). A second wall makes
// the 1-D kaleidoscope D∞ = ⟨a, b | a², b²⟩, and the figure names its space-time group (Xu and Wu) by building it.
// Every number comes from code/law.js through wall-core.js.
import { el, colors, canvas, row, chips, toggle, slider, button, frames, fmt, part, mod } from './ui.js';
import { T, M, value, homeX, cellValues, cellX, homeTime, dotAt, wallValue, mirrorMoments, wallKind, timeMotion, valName, classifyTiming, nearestOffsets } from './wall-core.js';

const TRAIL = 0.9;   // seconds of the home's past the trail shows
const FLASH = 0.3;   // seconds either side of a mirror moment that the wall glows

const STYLE = `
[data-fig="wall"] .wl-canvas { position: relative; }
[data-fig="wall"] .fig-row[hidden] { display: none; }
[data-fig="wall"] .wl-read { margin: 10px 0 0; }
[data-fig="wall"] .wl-read p { font-size: 0.86rem; color: var(--ink-2); margin: 0 0 6px; line-height: 1.5; font-variant-numeric: tabular-nums; }
[data-fig="wall"] .wl-read b { color: var(--ink); }
[data-fig="wall"] .wl-read .wl-group { color: var(--ink); }
[data-fig="wall"] .wl-moments { min-height: 44px; }
[data-fig="wall"] .wl-moments .fig-label { margin-right: 4px; }
[data-fig="wall"] .wl-sep { flex-basis: 100%; height: 0; }
[data-fig="wall"] .fig-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2px solid var(--ink-2); margin-right: 5px; vertical-align: 3px; }
[data-fig="wall"] .fig-legend .ln.glide { border-top-style: dashed; }
[data-fig="wall"] .fig-legend .ln.turn { border-top-style: dotted; }
[data-fig="wall"] .fig-legend .dia { color: var(--third); margin-right: 4px; }
`;

/** The Xu–Wu name as text with subscripts: P2m_xg_t → P2m(x)g(t). */
function nameNode(name) {
  const out = el('b');
  for (const part of name.split(/(_[xt])/)) {
    if (!part) continue;
    if (part[0] === '_') out.append(el('sub', {}, part[1])); else out.append(part);
  }
  return out;
}

/** Seconds as the figure writes them: 0.75 s, 3 s. */
const sec = (x) => `${fmt(x, 2)} s`;

export default function mount(node, ctx = {}) {
  if (!document.getElementById('fig-style-wall')) document.head.append(el('style', { id: 'fig-style-wall' }, STYLE));
  const st = { two: false, a: { turn: 1, t: 1 }, b: { turn: 0, t: 0 }, s: ctx.reduced ? 2 : 0.3, playing: !ctx.reduced };
  let col = colors(node), model = build(), paths = null, visible = false, cv = null;

  // the picture
  const box = el('div', { class: 'wl-canvas' });
  node.append(box);
  cv = canvas(box, { aspect: 0.62, min: 380, max: 560, label: '', draw: () => draw() });
  const legend = el('div', { class: 'fig-legend' });
  node.append(legend);

  // time
  const rT = row(node);
  const playBtn = button(rT, { text: st.playing ? 'Pause' : 'Play', title: 'Play or pause the loop', onClick: () => setPlaying(!st.playing) });
  playBtn.dataset.k = 'play';
  const tS = slider(rT, { label: 'Time', min: 0, max: T, step: 0.01, value: st.s, format: (v) => sec(v), onInput: (v) => { st.s = v; setPlaying(false); draw(); } });
  tS.input.dataset.k = 'time';

  // the walls
  const rW = row(node);
  const count = chips(rW, {
    label: 'Walls', value: 1,
    items: [{ value: 1, text: 'One wall', title: 'A wall at x = 0: home on one side, its copy on the other' },
      { value: 2, text: 'Two walls', title: 'A second wall b at x = 1: the copies make the 1-D kaleidoscope D∞' }],
    onChange: (v) => { st.two = v === 2; fitOffsets(); rebuild(); },
  });
  count.node.dataset.k = 'walls';
  const wallRow = (name) => {
    const r = row(node);
    const sw = toggle(r, { label: '', on: !!st[name].turn, title: `Whether wall ${name} turns time round`, onChange: (on) => setTurn(name, on) });
    sw.node.dataset.k = 'turn-' + name;
    sw.node.setAttribute('aria-label', `Time reversal of wall ${name}`);
    const ch = chips(r, { label: `${name}'s offset`, items: offItems(name), value: st[name].t, onChange: (v) => { st[name].t = v; note(''); rebuild(); } });
    ch.node.dataset.k = 'offset-' + name;
    // a grey chip says why when pressed (its title says it too)
    ch.node.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b && b.getAttribute('aria-disabled') === 'true') note(b.title);
    });
    return { r, sw, ch };
  };
  const W = { a: wallRow('a'), b: wallRow('b') };
  const rM = row(node, 'wl-moments');

  // what the walls do, and the group
  const read = el('div', { class: 'wl-read' });
  const motion = { a: el('p', { 'data-k': 'motion-a' }), b: el('p', { 'data-k': 'motion-b' }) };
  const groupLine = el('p', { class: 'wl-group', 'data-k': 'group' });
  const noteLine = el('p', { class: 'fig-readout', 'aria-live': 'polite', 'data-k': 'note' });
  read.append(motion.a, motion.b, groupLine, noteLine);
  node.append(read);

  const loop = frames((dt) => { st.s = mod(st.s + dt, T); tS.set(st.s); draw(); });

  function offItems(name) {
    const turn = st[name].turn;
    return [0, 1, 2, 3].map((k) => ({
      value: k, text: part(k, M),
      title: turn ? (k ? `${name}: backwards, ${part(k, M)} of a period later` : `${name}: backwards`) : (k ? `${name}: ${part(k, M)} of a period later` : `${name}: at the same time`),
      disabled: !turn && k % 2 === 1,
      why: `A mirror that keeps time takes 0 or ½: ${name}² must come back.`,
    }));
  }

  function note(text) { noteLine.textContent = text; }

  /** After a switch: the offsets nearest the ones set that fit (law.js offsetsNear), as the card does. */
  function fitOffsets() {
    const near = nearestOffsets(st.a.turn, st.b.turn, st.two, [st.a.t, st.b.t]);
    let changed = 0;
    if (near[0] !== st.a.t) { st.a.t = near[0]; changed++; }
    if (st.two && near[1] !== st.b.t) { st.b.t = near[1]; changed++; }
    note(changed === 1 ? 'One delay changed to fit the symmetry.' : changed > 1 ? `${changed} delays changed to fit the symmetry.` : '');
  }

  function setTurn(name, on) { st[name].turn = on ? 1 : 0; fitOffsets(); rebuild(); }

  function setPlaying(on) {
    st.playing = on;
    playBtn.textContent = on ? 'Pause' : 'Play';
    if (on && visible) loop.start(); else loop.stop();
  }

  /** Everything that follows from the settings: the cells and their values, the walls, the group. */
  function build() {
    const a = value(st.a.turn, st.a.t), b = value(st.b.turn, st.b.t);
    const k0 = st.two ? -2 : -1, k1 = st.two ? 2 : 0;
    const cells = st.two ? cellValues(a, b, M, k0 - 1, k1 + 1) : cellValues(a, b, M, k0, k1);
    const walls = [];
    for (let j = st.two ? k0 : 0; j <= (st.two ? k1 + 1 : 0); j++) {
      const w = wallValue(cells, j, M);
      walls.push({ x: j, w, kind: wallKind(w), moments: mirrorMoments(w, M), name: j === 0 ? 'a' : j === 1 ? 'b' : '' });
    }
    return { a, b, k0, k1, cells, walls, group: st.two ? classifyTiming(a, b, M) : null };
  }

  function rebuild() {
    model = build(); paths = null;
    for (const name of ['a', 'b']) {
      const w = W[name], on = !!st[name].turn;
      w.sw.set(on);
      w.sw.node.querySelector('.fig-switch-text').textContent = on ? `${name} turns time round` : `${name} keeps time`;
      // the same buttons, their state brought up to date (recreating them would lose the keyboard's place)
      const items = offItems(name), buttons = w.ch.node.querySelectorAll('button');
      items.forEach((it, i) => {
        const b = buttons[i];
        if (it.disabled) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
        b.title = it.disabled ? it.why : it.title;
      });
      w.ch.set(st[name].t);
    }
    W.b.r.hidden = !st.two;
    count.set(st.two ? 2 : 1);
    writeText();
    writeMoments();
    writeLegend();
    draw();
  }

  /** The legend: only what the picture holds now. */
  function writeLegend() {
    const kinds = new Set(model.walls.map((w) => w.kind)), back = [...model.cells.values()].some((v) => v.r);
    const items = [el('span', {}, el('span', { class: 'sw', style: { background: 'var(--fwd)' } }), '▶ keeps time')];
    if (back) items.push(el('span', {}, el('span', { class: 'sw', style: { background: 'var(--back)' } }), '◀ turns time round'));
    if (kinds.has('half-turn')) items.push(el('span', {}, el('span', { class: 'ln turn' }), 'wall that turns time round'), el('span', {}, el('span', { class: 'dia' }, '◆'), 'its mirror moments'));
    if (kinds.has('mirror')) items.push(el('span', {}, el('span', { class: 'ln' }), 'mirror'));
    if (kinds.has('glide')) items.push(el('span', {}, el('span', { class: 'ln glide' }), 'glide: half a period later'));
    items.push(el('span', {}, el('span', { class: 'ln', style: { borderTopStyle: 'dashed', borderTopWidth: '1px' } }), 'from the home\'s point to the copy\'s dot'));
    legend.replaceChildren(...items);
  }

  /** A wall's motion of the (x, t) plane, in words. */
  function motionOf(name, x0, w) {
    const { eps, c } = timeMotion(w, M);
    const xs = x0 ? `${2 * x0} − x` : '−x';
    const ts = (eps < 0 ? '−t' : 't') + (c ? ` + ${sec(c)}` : '');
    const kids = [el('b', {}, name), ': (x, t) ↦ (', xs, ', ', ts, '), '];
    const k = wallKind(w);
    if (k === 'half-turn') {
      const [c1, c2] = mirrorMoments(w, M);
      kids.push('a half-turn of the (x, t) plane about ', el('b', {}, `(${x0}, ${sec(c1)})`), ' and ', el('b', {}, `(${x0}, ${sec(c2)})`),
        `: the copy runs backwards (its trail leads) and shows the home's own moment only at ${sec(c1)} and ${sec(c2)}.`);
    } else if (k === 'mirror') {
      kids.push('a mirror: the copy is the home\'s mirror image at the same moment, so its two sides always agree.');
    } else {
      kids.push(`a glide: the copy is the home's mirror image ${sec(c)} later, so its two sides never show the same moment.`);
    }
    return kids;
  }

  function writeText() {
    motion.a.replaceChildren(...motionOf('a', 0, model.a));
    motion.b.hidden = !st.two;
    if (st.two) motion.b.replaceChildren(...motionOf('b', 1, model.b));
    groupLine.hidden = !st.two;
    if (st.two) {
      const g = model.group, holds = [];
      if (g.mirrorX) holds.push('mirror lines');
      if (g.glideX) holds.push('glide lines');
      if (g.half) holds.push('half-turns');
      if (g.tRef) holds.push('glides that turn time round');
      const list = holds.length > 1 ? holds.slice(0, -1).join(', ') + ' and ' + holds[holds.length - 1] : holds[0];
      groupLine.replaceChildren('Space-time group (Xu and Wu): ', nameNode(g.name), `, a pattern of type ${g.iuc} in the (x, t) plane${g.name[0] === 'C' ? ' on a centred lattice' : ''}, with ${list}.`);
    }
    const desc = st.two
      ? `Space-time diagram of two walls: a ${model.a.r ? 'turns time round' : 'keeps time'} with offset ${part(model.a.t, M)}, b ${model.b.r ? 'turns time round' : 'keeps time'} with offset ${part(model.b.t, M)}; the group is ${model.group.name.replace(/_/g, '')}.`
      : `Space-time diagram of one wall that ${model.a.r ? 'turns time round' : 'keeps time'}, offset ${part(model.a.t, M)}: the home on the right of x = 0, its copy on the left.`;
    cv.canvas.setAttribute('aria-label', desc);
  }

  /** Buttons that go to each mirror moment of the home's walls. */
  function writeMoments() {
    rM.replaceChildren();
    const walls = model.walls.filter((w) => w.name && (w.name === 'a' || st.two));
    const any = walls.some((w) => w.moments);
    rM.append(el('span', { class: 'fig-label' }, any ? 'Go to a mirror moment' : 'No wall turns time round: no mirror moment'));
    for (const w of walls) {
      if (!w.moments) continue;
      for (const c of w.moments) {
        const b = button(rM, { text: `${w.name}: ${sec(c)}`, title: `Stop at ${sec(c)}, when the two sides of ${w.name} show the same moment`, onClick: () => { setPlaying(false); st.s = c; tS.set(c); draw(); } });
        b.dataset.k = `moment-${w.name}-${fmt(c, 2)}`;
      }
    }
  }

  // ---- drawing ----------------------------------------------------------------------------------------------------
  function layout() {
    const w = cv.w, h = cv.h, L = 52, R = w - 10;
    const strip = { top: 22, bot: 48 }, plot = { top: 92, bot: h - 34 };
    const x0 = model.k0, x1 = model.k1 + 1;
    const px = (x) => L + ((x - x0) / (x1 - x0)) * (R - L);
    const py = (t) => plot.bot - (t / T) * (plot.bot - plot.top);
    return { w, h, L, R, strip, plot, px, py };
  }

  /** The world-lines in pixels, for this size (they do not move with time). */
  function worldLines(lay) {
    const N = 240, out = [];
    for (let k = model.k0; k <= model.k1; k++) {
      const v = model.cells.get(k), pts = [];
      for (let i = 0; i <= N; i++) { const s = (i * T) / N; pts.push([lay.px(dotAt(k, v, s, M)), lay.py(s)]); }
      out.push({ k, v, pts });
    }
    return out;
  }

  const circ = (a, b) => { const d = mod(a - b, T); return Math.min(d, T - d); };
  const flashOf = (w) => (w.moments ? Math.max(0, ...w.moments.map((c) => 1 - circ(st.s, c) / FLASH)) : 0);

  function wallStroke(g, kind) {
    g.setLineDash(kind === 'glide' ? [7, 5] : kind === 'half-turn' ? [2, 4] : []);
  }

  function draw() {
    if (!cv || !cv.w) return;
    const g = cv.g, lay = layout(), { px, py, strip, plot, L, R } = lay;
    if (!paths || paths.w !== lay.w || paths.h !== lay.h) paths = { w: lay.w, h: lay.h, lines: worldLines(lay) };
    g.save();
    g.clearRect(0, 0, lay.w, lay.h);
    g.fillStyle = col.surface; g.fillRect(0, 0, lay.w, lay.h);
    const font = (wt, size) => `${wt} ${size}px ${col.font}`;
    const s = st.s;

    // ---- the strip now
    g.font = font(600, 11); g.fillStyle = col.ink2; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('now', 6, (strip.top + strip.bot) / 2);
    for (let k = model.k0; k <= model.k1; k++) {
      const v = model.cells.get(k), xa = px(k), xb = px(k + 1);
      g.globalAlpha = 0.14; g.fillStyle = v.r ? col.back : col.fwd; g.fillRect(xa, strip.top, xb - xa, strip.bot - strip.top); g.globalAlpha = 1;
      const cx = (xa + xb) / 2, wide = xb - xa > 120;
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = font(650, 11); g.fillStyle = col.ink;
      g.fillText(k === 0 ? 'home ▶' : `${v.r ? '◀' : '▶'} ${valName(v)}`, cx, strip.top - 7);
      g.font = font(500, 10.5); g.fillStyle = col.ink2;
      g.fillText(`${wide ? 'shows ' : ''}${sec(homeTime(v, s, M))}`, cx, strip.bot + 14);
    }
    for (const w of model.walls) {
      const x = px(w.x), f = flashOf(w);
      if (f > 0) { g.globalAlpha = 0.65 * f; g.strokeStyle = col.third; g.lineWidth = 9; g.beginPath(); g.moveTo(x, strip.top - 3); g.lineTo(x, strip.bot + 3); g.stroke(); g.globalAlpha = 1; }
      g.strokeStyle = col.ink2; g.lineWidth = w.name ? 2 : 1.2; wallStroke(g, w.kind);
      g.beginPath(); g.moveTo(x, strip.top - 2); g.lineTo(x, strip.bot + 2); g.stroke(); g.setLineDash([]);
    }
    const yc = (strip.top + strip.bot) / 2;
    for (let k = model.k0; k <= model.k1; k++) {
      const v = model.cells.get(k), th = homeTime(v, s, M), c = v.r ? col.back : col.fwd;
      for (let i = 9; i >= 1; i--) {
        const d = (i / 9) * TRAIL, x = px(cellX(k, homeX(th - d)));
        g.globalAlpha = 0.55 * (1 - d / TRAIL) + 0.05; g.fillStyle = c;
        g.beginPath(); g.arc(x, yc, 4.2 * (1 - 0.55 * (d / TRAIL)), 0, 2 * Math.PI); g.fill();
      }
      g.globalAlpha = 1; g.fillStyle = c; g.strokeStyle = col.surface; g.lineWidth = 1.5;
      g.beginPath(); g.arc(px(cellX(k, homeX(th))), yc, 5.5, 0, 2 * Math.PI); g.fill(); g.stroke();
    }

    // ---- the space-time diagram
    g.lineWidth = 1; g.strokeStyle = col.grid; g.setLineDash([]);
    g.font = font(500, 10.5); g.fillStyle = col.ink2; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let j = 0; j <= M; j++) {
      const t = (j * T) / M, y = py(t);
      g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke();
      g.fillText(j === M ? `${fmt(t)} s` : fmt(t), L - 6, y);
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillText('t', 6, plot.top - 8);
    for (let k = model.k0; k <= model.k1; k++) {
      const v = model.cells.get(k);
      g.globalAlpha = 0.07; g.fillStyle = v.r ? col.back : col.fwd; g.fillRect(px(k), plot.top, px(k + 1) - px(k), plot.bot - plot.top); g.globalAlpha = 1;
    }
    // walls and their mirror moments (the moments of home's own walls are named later, over the lines)
    const marks = [];
    for (const w of model.walls) {
      const x = px(w.x), f = flashOf(w);
      g.strokeStyle = col.ink2; g.lineWidth = w.name ? 1.8 : 1.1; wallStroke(g, w.kind);
      g.beginPath(); g.moveTo(x, plot.top); g.lineTo(x, plot.bot); g.stroke(); g.setLineDash([]);
      g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.font = font(700, 12); g.fillStyle = col.ink;
      if (w.name) g.fillText(w.name, x, plot.bot + 16);
      if (!w.moments) continue;
      for (const c of w.moments) {
        const y = py(c), on = Math.max(0, 1 - circ(s, c) / FLASH);
        if (on > 0) { g.globalAlpha = 0.35 * on; g.fillStyle = col.third; g.beginPath(); g.arc(x, y, 15, 0, 2 * Math.PI); g.fill(); g.globalAlpha = 1; }
        diamond(g, x, y, 6.5, col.third, col.surface);
        if (w.name) marks.push({ x, y, text: sec(c) });
      }
    }
    // the home's own walls' mirror moments, on the t axis too
    g.strokeStyle = col.third; g.lineWidth = 3;
    for (const w of model.walls) {
      if (!w.name || !w.moments) continue;
      for (const c of w.moments) { const y = py(c); g.beginPath(); g.moveTo(L - 3, y); g.lineTo(L + 7, y); g.stroke(); }
    }
    // world-lines, and the stretch the trail shows (for a backward copy it lies ahead, above now)
    for (const ln of paths.lines) {
      const c = ln.v.r ? col.back : col.fwd;
      g.strokeStyle = c; g.lineWidth = 1.8; g.beginPath();
      ln.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.globalAlpha = 0.4; g.lineWidth = 5; g.lineCap = 'round';
      const ahead = !!ln.v.r, N = 24;
      g.beginPath();
      let lap = null;
      for (let i = 0; i <= N; i++) {
        const u = ahead ? s + (i / N) * TRAIL : s - (i / N) * TRAIL, here = Math.floor(u / T);
        const x = px(dotAt(ln.k, ln.v, mod(u, T), M)), y = py(mod(u, T));
        if (here !== lap) g.moveTo(x, y); else g.lineTo(x, y);   // a new piece where the stretch runs past 0 or T
        lap = here;
      }
      g.stroke(); g.globalAlpha = 1; g.lineCap = 'butt';
    }
    // how the copies beside home come from it: the home's point at the moment a copy shows, joined to the copy's dot
    // (through a centre of the half-turn, across the mirror, or across and half a period along for a glide)
    const homePts = [];
    for (const k of st.two ? [-1, 1] : [-1]) {
      const v = model.cells.get(k), th = homeTime(v, s, M);
      const hx = px(homeX(th)), hy = py(th), cx = px(dotAt(k, v, s, M)), cy = py(s);
      g.strokeStyle = col.ink2; g.lineWidth = 1.1; g.setLineDash([4, 4]);
      g.beginPath(); g.moveTo(hx, hy); g.lineTo(cx, cy); g.stroke(); g.setLineDash([]);
      homePts.push([hx, hy]);
    }
    // now
    const yn = py(s);
    g.strokeStyle = col.ink; g.globalAlpha = 0.55; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(L, yn); g.lineTo(R, yn); g.stroke(); g.globalAlpha = 1;
    // each mirror moment of home's walls, named just above its ◆ on a plate of its own: at that moment the now line,
    // the dashed line and both dots run level through the ◆, so a name beside it would be struck through; the plate
    // goes over the lines and under the dots, which are drawn after it
    g.font = font(600, 10.5); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const mk of marks) plate(g, mk.text, mk.x, mk.y - 9, col.ink, col.surface);
    for (const [hx, hy] of homePts) {
      g.fillStyle = col.surface; g.strokeStyle = col.fwd; g.lineWidth = 2;
      g.beginPath(); g.arc(hx, hy, 4.5, 0, 2 * Math.PI); g.fill(); g.stroke();
    }
    for (let k = model.k0; k <= model.k1; k++) {
      const v = model.cells.get(k);
      g.fillStyle = v.r ? col.back : col.fwd; g.strokeStyle = col.surface; g.lineWidth = 1.5;
      g.beginPath(); g.arc(px(dotAt(k, v, s, M)), yn, 5, 0, 2 * Math.PI); g.fill(); g.stroke();
    }
    g.font = font(650, 10.5); g.textAlign = 'right'; g.textBaseline = 'middle';
    pill(g, sec(s), L - 4, yn, col.ink, col.surface);
    g.textAlign = 'right'; g.textBaseline = 'alphabetic'; g.font = font(500, 10.5); g.fillStyle = col.ink2;
    g.fillText('x', R, lay.h - 6);
    g.restore();
  }

  function diamond(g, x, y, r, fill, edge) {
    g.fillStyle = fill; g.strokeStyle = edge; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); g.stroke();
  }
  /** A name centred on x, on a plate whose foot is at y (the font and textAlign 'center', textBaseline 'middle' set). */
  function plate(g, text, x, y, ink, bg) {
    const w = g.measureText(text).width + 8, h = 16;
    g.fillStyle = bg; g.globalAlpha = 0.92; g.fillRect(x - w / 2, y - h, w, h); g.globalAlpha = 1;
    g.fillStyle = ink; g.fillText(text, x, y - h / 2 + 0.5);
  }
  function pill(g, text, xr, y, ink, bg) {
    const w = g.measureText(text).width + 8;
    g.fillStyle = bg; g.globalAlpha = 0.92; g.fillRect(xr - w, y - 8, w + 2, 16); g.globalAlpha = 1;
    g.fillStyle = ink; g.fillText(text, xr - 2, y);
  }

  rebuild();
  return {
    start() { visible = true; if (st.playing) loop.start(); },
    stop() { visible = false; loop.stop(); },
    still() { if (st.playing) setPlaying(false); },
    theme() { col = colors(node); draw(); },
  };
}
