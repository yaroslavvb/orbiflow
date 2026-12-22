// dial.js — the period's circle: the values of the time law as motions of it, and their products.
//
// A value keeps time's direction (▶) or turns time round (◀), with an offset t in m-th parts of the period. On the
// period's circle (0 at the top, time running clockwise, T = 6 s round) a value that keeps time turns the circle by
// t/m; one that turns time round mirrors it in the axis through t/2m and t/2m + ½, and leaves those two moments where
// they are (the moments a copy across such a wall agrees with home). A·B is B first, then A (law.js valMul): two
// mirrors make a turn by twice the angle between their axes, and the order sets its way round, so ∗642's a·c = 3
// (¾ of the period) while c·a = 1 (¼). A moment x, which runs with the clock unless the reader asked for less motion,
// is drawn with where each value takes it. Every number comes from dial-core.js, which code/dial-check.mjs holds
// against the app's own valMul and imageOf.
//
// mount(node, { reduced }) → { start, stop, theme }. Each panel's circle, ticks, axes and marks are built when the
// values or the size change; a frame moves only the moment x, its images and the arrows between them.
import { el, svg, row, chips, toggle, slider, button, readout, frames, fmt, part } from './ui.js';
import { T, MS, value, nameOf, same, times, moveOf, motionOf, orderOf, generated, PRESETS } from './dial-core.js';

const STYLE = `
[data-fig="dial"] { container-type: inline-size; }
[data-fig="dial"] .d-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
@container (min-width: 600px) { [data-fig="dial"] .d-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
[data-fig="dial"] .d-panel { min-width: 0; border: 1px solid var(--grid); border-radius: 10px; padding: 7px 6px 7px; background: var(--surface); }
[data-fig="dial"] .d-panel.d-prod { border-color: var(--axis); }
[data-fig="dial"] .d-title { font-weight: 650; font-size: 0.9rem; color: var(--ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0 3px; }
[data-fig="dial"] .d-sub { font-size: 0.74rem; color: var(--ink-2); line-height: 1.3; min-height: 2.6em; padding: 0 3px; }
[data-fig="dial"] .d-svg { display: block; width: 100%; height: auto; max-width: 250px; margin: 2px auto 0; touch-action: pan-y; cursor: pointer; overflow: visible; font-family: var(--font); }
[data-fig="dial"] .d-map { font-size: 0.78rem; color: var(--ink); font-variant-numeric: tabular-nums; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
[data-fig="dial"] .d-fwd { color: var(--fwd); }
[data-fig="dial"] .d-back { color: var(--back); }
[data-fig="dial"] .d-who { font-weight: 700; color: var(--ink); min-width: 1.2em; }
[data-fig="dial"] .d-rim { fill: none; stroke: var(--axis); stroke-width: 1.5; }
[data-fig="dial"] .d-tick { stroke: var(--ink-2); stroke-width: 1.2; }
[data-fig="dial"] .d-half { stroke: var(--axis); stroke-width: 1; }
[data-fig="dial"] .d-lab { fill: var(--ink-2); font-size: 11px; text-anchor: middle; dominant-baseline: central; font-variant-numeric: tabular-nums; }
[data-fig="dial"] .d-lab.d-fix { fill: var(--third); font-weight: 700; }
[data-fig="dial"] .d-axis { stroke: currentColor; stroke-width: 1.7; stroke-dasharray: 6 4; }
[data-fig="dial"] .d-faint { stroke: var(--ink-2); stroke-width: 1; stroke-dasharray: 2 4; opacity: 0.5; }
[data-fig="dial"] .d-path { fill: none; stroke: var(--ink-2); stroke-width: 1.2; stroke-dasharray: 3 3; opacity: 0.75; }
[data-fig="dial"] .d-fixdot { fill: var(--third); stroke: var(--surface); stroke-width: 1.5; }
[data-fig="dial"] .d-mark { fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; }
[data-fig="dial"] .d-head { fill: currentColor; }
[data-fig="dial"] .d-img { fill: currentColor; stroke: var(--surface); stroke-width: 1.5; }
[data-fig="dial"] .d-x { fill: none; stroke: var(--ink); stroke-width: 2; }
[data-fig="dial"] .d-mid { fill: var(--surface); stroke: var(--ink-2); stroke-width: 1.3; }
[data-fig="dial"] .d-ctr { fill: currentColor; font-size: 16px; font-weight: 700; text-anchor: middle; dominant-baseline: central; }
[data-fig="dial"] .d-ctr2 { fill: var(--ink-2); font-size: 11px; text-anchor: middle; dominant-baseline: central; font-variant-numeric: tabular-nums; }
[data-fig="dial"] .d-group { font-size: 0.84rem; color: var(--ink-2); margin: 6px 0 0; line-height: 1.9; }
[data-fig="dial"] .d-gv { display: inline-block; min-width: 2.4em; padding: 0 6px; margin: 0 3px 0 0; border: 1px solid var(--grid); border-radius: 6px; background: var(--surface); font-weight: 650; text-align: center; font-variant-numeric: tabular-nums; line-height: 1.6; }
[data-fig="dial"] .d-legend .d-ring { display: inline-block; width: 9px; height: 9px; border-radius: 50%; border: 2px solid var(--ink); margin-right: 5px; vertical-align: -1px; }
[data-fig="dial"] .d-legend .d-dot { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: var(--ink-2); margin-right: 5px; vertical-align: -1px; }
`;

/** The point of the circle (centre c, c; radius r) at the part f of the period: 0 at the top, clockwise. */
const at = (c, r, f) => [c + r * Math.sin(2 * Math.PI * f), c - r * Math.cos(2 * Math.PI * f)];
/** The way round the circle (clockwise) at the part f, as a unit vector. */
const along = (f) => [Math.cos(2 * Math.PI * f), Math.sin(2 * Math.PI * f)];
/** A part of the period in seconds, as the figure writes it (0 to 6, never 6). */
function secs(f) {
  let s = Math.round(f * T * 100) / 100;
  if (s >= T) s -= T;
  return fmt(s, 2);
}
const setA = (n, attrs) => { for (const k in attrs) n.setAttribute(k, attrs[k]); };
/** A whole number as a superscript: 4 → ⁴. */
const sup = (k) => String(k).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('');

export default function mount(node, ctx = {}) {
  const reduced = !!ctx.reduced;
  node.append(el('style', {}, STYLE));

  // ---------------------------------------------------------------------------------------------------- state
  const first = PRESETS[0];
  let m = first.m;
  let A = value(first.A[0], first.A[1], m), B = value(first.B[0], first.B[1], m);
  let names = { A: first.A[2], B: first.B[2] };   // the letters a preset gave, until A or B is set by hand
  let x = 0.5 / T;                                // the moment, in parts of the period
  let playing = !reduced, visible = false, ready = false, size = 0;

  const LA = () => names.A || 'A', LB = () => names.B || 'B';
  const vText = (v) => (v.r ? '◀ ' : '▶ ') + nameOf(v);
  const vSpan = (v) => el('span', { class: v.r ? 'd-back' : 'd-fwd' }, vText(v));
  /** A motion in words: a turn by ¾ (4.5 s), a mirror at 0.75 s and 3.75 s, or no motion. */
  function what(v) {
    const mo = motionOf(v, m);
    if (mo.kind === 'still') return 'no motion: every moment stays';
    if (mo.kind === 'turn') return `a turn by ${part(v.t, m)} (${secs(mo.by)}\u00a0s)`;
    return `a mirror at ${secs(mo.fixed[0])}\u00a0s and ${secs(mo.fixed[1])}\u00a0s`;
  }

  // ---------------------------------------------------------------------------------------------------- panels
  const grid = el('div', { class: 'd-grid' });
  node.append(grid);
  const PANELS = ['A', 'B', 'AB', 'BA'].map((id) => {
    const p = { id, prod: id.length === 2 };
    p.title = el('div', { class: 'd-title' });
    p.sub = el('div', { class: 'd-sub' });
    p.svg = svg('svg', { class: 'd-svg', role: 'img' });
    p.map = el('div', { class: 'd-map' });
    p.node = el('div', { class: 'd-panel' + (p.prod ? ' d-prod' : '') }, p.title, p.sub, p.svg, p.map);
    grid.append(p.node);
    const pick = (e) => {
      const r = p.svg.getBoundingClientRect();
      if (!r.width) return;
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      if (Math.hypot(dx, dy) < 6) return;
      const f = Math.atan2(dx, -dy) / (2 * Math.PI);
      setPlaying(false);
      setX(f - Math.floor(f));
    };
    p.svg.addEventListener('pointerdown', (e) => { p.down = true; pick(e); });
    p.svg.addEventListener('pointermove', (e) => { if (p.down && e.buttons) pick(e); });
    for (const k of ['pointerup', 'pointercancel', 'pointerleave']) p.svg.addEventListener(k, () => { p.down = false; });
    return p;
  });

  /** What a panel shows: its value, and for a product the value done first and the one done after. */
  function spec(p) {
    if (p.id === 'A') return { v: A };
    if (p.id === 'B') return { v: B };
    if (p.id === 'AB') return { v: times(A, B, m), first: B, then: A, order: [LB(), LA()], name: `${LA()}·${LB()}` };
    return { v: times(B, A, m), first: A, then: B, order: [LA(), LB()], name: `${LB()}·${LA()}` };
  }

  function words(p) {
    const sp = spec(p);
    p.title.replaceChildren();
    if (!p.prod) {
      const who = p.id, letter = names[who];
      p.title.append(el('span', {}, who + (letter ? ` = ${letter}` : '') + ' = '), vSpan(sp.v));
      p.sub.textContent = what(sp.v);
    } else {
      const who = p.id === 'AB' ? 'A·B' : 'B·A';
      p.title.append(el('span', {}, who + (names.A && names.B ? ` = ${sp.name}` : '') + ' = '), vSpan(sp.v));
      p.sub.textContent = `${sp.order[0]} first, then ${sp.order[1]}: ${what(sp.v)}`;
    }
    p.svg.setAttribute('aria-label', `${p.title.textContent}: ${p.sub.textContent}`);
  }

  function build(p) {
    const S = size, c = S / 2, R = S / 2 - 26, sp = spec(p), v = sp.v, mo = motionOf(v, m);
    const cls = v.r ? 'd-back' : 'd-fwd';
    p.geo = { c, R, sp, v, mo };
    const g = p.svg;
    g.replaceChildren();
    setA(g, { viewBox: `0 0 ${S} ${S}`, width: S, height: S });
    g.append(svg('circle', { class: 'd-rim', cx: c, cy: c, r: R }));
    for (let k = 0; k < 2 * m; k++) {                 // the m parts, and their halves (where mirrors may stand)
      const f = k / (2 * m), big = k % 2 === 0, d = big ? 5 : 3;
      const [x1, y1] = at(c, R - d, f), [x2, y2] = at(c, R + d, f);
      g.append(svg('line', { class: big ? 'd-tick' : 'd-half', x1, y1, x2, y2 }));
    }
    const fixed = mo.kind === 'mirror' ? mo.fixed : [];
    const label = (f) => (Math.abs(f) < 1e-9 ? '0 s' : secs(f));
    for (let k = 0; k < m; k++) {
      const f = k / m;
      if (fixed.some((q) => Math.abs(q - f) < 1e-9)) continue;
      const [lx, ly] = at(c, R + 15, f);
      g.append(svg('text', { class: 'd-lab', x: lx, y: ly }, label(f)));
    }
    if (sp.first) {                                    // the two factors' mirrors, faint
      for (const w of [sp.first, sp.then]) {
        const mw = motionOf(w, m);
        if (mw.kind !== 'mirror') continue;
        const [x1, y1] = at(c, R + 2, mw.fixed[0]), [x2, y2] = at(c, R + 2, mw.fixed[1]);
        g.append(svg('line', { class: 'd-faint', x1, y1, x2, y2 }));
      }
    }
    if (mo.kind === 'mirror') {
      const [x1, y1] = at(c, R + 7, fixed[0]), [x2, y2] = at(c, R + 7, fixed[1]);
      g.append(svg('line', { class: 'd-axis ' + cls, x1, y1, x2, y2 }));
    }
    if (mo.kind === 'turn') {
      g.append(svg('text', { class: 'd-ctr ' + cls, x: c, y: c - 7 }, '+' + part(v.t, m)));
      g.append(svg('text', { class: 'd-ctr2', x: c, y: c + 11 }, secs(mo.by) + ' s'));
    }
    p.path = sp.first ? svg('polyline', { class: 'd-path' }) : null;
    p.mark = svg('path', { class: 'd-mark ' + cls });
    p.head = svg('polygon', { class: 'd-head ' + cls });
    p.mid = sp.first ? svg('circle', { class: 'd-mid', r: 3.5 }) : null;
    p.img = svg('circle', { class: 'd-img ' + cls, r: 5.5 });
    p.xr = svg('circle', { class: 'd-x', r: 7 });
    g.append(...[p.path, p.mark, p.head].filter(Boolean));
    for (const f of fixed) {                           // the moments the mirror leaves where they are
      const [fx, fy] = at(c, R, f), [lx, ly] = at(c, R + 15, f);
      g.append(svg('circle', { class: 'd-fixdot', cx: fx, cy: fy, r: 4.5 }));
      g.append(svg('text', { class: 'd-lab d-fix', x: lx, y: ly }, label(f)));
    }
    g.append(...[p.mid, p.img, p.xr].filter(Boolean));
    p.mapText = '';
  }

  const head = (n, tx, ty, u) => {
    const [ux, uy] = u, nx = -uy, ny = ux;
    n.setAttribute('points', `${tx},${ty} ${tx - 9 * ux + 4.5 * nx},${ty - 9 * uy + 4.5 * ny} ${tx - 9 * ux - 4.5 * nx},${ty - 9 * uy - 4.5 * ny}`);
  };

  function paintPanel(p) {
    if (!p.geo) return;
    const { c, R, sp, v, mo } = p.geo;
    const xi = moveOf(v, m, x);
    const [x0, y0] = at(c, R, x), [x1, y1] = at(c, R, xi);
    setA(p.xr, { cx: x0, cy: y0 });
    setA(p.img, { cx: x1, cy: y1 });
    if (sp.first) {
      const [xm, ym] = at(c, R, moveOf(sp.first, m, x));
      setA(p.mid, { cx: xm, cy: ym });
      p.path.setAttribute('points', `${x0},${y0} ${xm},${ym} ${x1},${y1}`);
    }
    if (mo.kind === 'turn') {
      const r = R - 15, back = 6 / (2 * Math.PI * r), end = mo.by - back;
      const [a0, b0] = at(c, r, x), [a1, b1] = at(c, r, x + end);
      p.mark.setAttribute('d', `M${a0} ${b0}A${r} ${r} 0 ${end > 0.5 ? 1 : 0} 1 ${a1} ${b1}`);
      const [tx, ty] = at(c, r, x + mo.by);
      head(p.head, tx, ty, along(x + mo.by));
    } else if (mo.kind === 'mirror') {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
      if (L < 20) { p.mark.setAttribute('d', ''); p.head.setAttribute('points', ''); }
      else {
        const u = [dx / L, dy / L], tx = x1 - 7 * u[0], ty = y1 - 7 * u[1];
        p.mark.setAttribute('d', `M${x0 + 7 * u[0]} ${y0 + 7 * u[1]}L${tx - 6 * u[0]} ${ty - 6 * u[1]}`);
        head(p.head, tx, ty, u);
      }
    } else { p.mark.setAttribute('d', ''); p.head.setAttribute('points', ''); }
    // the words: the moment to 0.05 s, and where the values take that moment (exact at that grain)
    const q = Math.round(x * T / 0.05) * 0.05 / T;
    const t = sp.first
      ? `○ ${secs(q)} ↦ ${secs(moveOf(sp.first, m, q))} ↦ ● ${secs(moveOf(v, m, q))}\u00a0s`
      : `○ ${secs(q)}\u00a0s ↦ ● ${secs(moveOf(v, m, q))}\u00a0s`;
    if (t !== p.mapText) { p.mapText = t; p.map.textContent = t; }
  }

  // ---------------------------------------------------------------------------------------------------- controls
  const ctl = el('div', { class: 'd-controls' });
  node.append(ctl);
  const offItems = () => Array.from({ length: m }, (_, k) => ({
    value: k, text: part(k, m), title: `offset ${k}: ${part(k, m)} of the period, ${secs(k / m)} s`,
  }));
  const valueRow = (who) => {
    const r = row(ctl, 'd-val');
    r.append(el('span', { class: 'd-who', 'aria-hidden': 'true' }, who));
    const cur = () => (who === 'A' ? A : B);
    const put = (v) => { if (who === 'A') A = v; else B = v; names = { A: null, B: null }; refresh(); };
    const sw = toggle(r, {
      label: 'turns time round', on: !!cur().r,
      title: `Off: ${who} keeps time's direction (▶), a turn of the circle. On: ${who} turns time round (◀), a mirror of it.`,
      onChange: (on) => put(value(cur().t, on, m)),
    });
    sw.node.setAttribute('aria-label', `${who} turns time round`);
    const off = chips(r, { label: 'offset', items: offItems(), value: cur().t, onChange: (t) => put(value(t, cur().r, m)) });
    off.node.setAttribute('aria-label', `${who}'s offset`);
    return { sw, off };
  };
  const rowA = valueRow('A'), rowB = valueRow('B');

  const rowM = row(ctl);
  const mChips = chips(rowM, {
    label: 'm', value: m,
    items: MS.map((k) => ({ value: k, text: String(k), title: `the period in ${k} parts of ${fmt(T / k, 2)} s` })),
    onChange: (k) => {
      const re = (v) => value(Math.round(v.t * k / m), v.r, k);   // the same part of the period, to the nearest k-th
      A = re(A); B = re(B); m = k; names = { A: null, B: null };
      refresh();
    },
  });
  mChips.node.setAttribute('aria-label', 'm: the parts of the period an offset counts in');
  const sets = el('div', { class: 'fig-chips', role: 'group', 'aria-label': 'Set A and B' }, el('span', { class: 'fig-label' }, 'Set'));
  rowM.append(sets);
  for (const pr of PRESETS) {
    button(sets, {
      text: pr.text, title: pr.title,
      onClick: () => {
        m = pr.m;
        A = value(pr.A[0], pr.A[1], m); B = value(pr.B[0], pr.B[1], m);
        names = { A: pr.A[2], B: pr.B[2] };
        refresh();
      },
    });
  }

  const rowP = row(ctl);
  const play = button(rowP, { text: '', title: 'Run the moment x round the circle with the clock, one turn in 6 s', onClick: () => setPlaying(!playing) });
  const xs = slider(rowP, {
    label: 'Moment x', min: 0, max: T, step: 0.05, value: x * T, format: (s) => fmt(s, 2) + ' s',
    onInput: (s) => { setPlaying(false); setX(s / T); },
  });
  xs.node.querySelector('output')?.setAttribute('aria-live', 'off');

  const say = readout(node);
  const group = el('p', { class: 'd-group' });
  node.append(group);
  node.append(el('div', { class: 'fig-legend d-legend' },
    el('span', {}, el('span', { class: 'd-ring', 'aria-hidden': 'true' }), 'x, a moment of the period'),
    el('span', {}, el('span', { class: 'd-dot', 'aria-hidden': 'true' }), 'where the value takes it'),
    el('span', {}, el('span', { class: 'sw', style: { background: 'var(--fwd)' } }), '▶ keeps time: a turn'),
    el('span', {}, el('span', { class: 'sw', style: { background: 'var(--back)' } }), '◀ turns time round: a mirror'),
    el('span', {}, el('span', { class: 'sw', style: { background: 'var(--third)' } }), 'the two moments a mirror leaves where they are'),
  ));

  // ---------------------------------------------------------------------------------------------------- the words
  function verdict() {
    const AB = times(A, B, m), BA = times(B, A, m), a = LA(), b = LB();
    if (same(AB, BA)) {
      let why;
      if (same(A, B)) why = `${a} and ${b} are the same value`;
      else if (!A.r && !A.t) why = `${a} moves nothing`;
      else if (!B.r && !B.t) why = `${b} moves nothing`;
      else if (!A.r && !B.r) why = 'two turns add up the same in either order';
      else if (A.r && B.r) why = 'the two mirrors stand at right angles, and either order makes the half turn';
      else why = 'a half turn and a mirror can be done in either order';
      return `${a}·${b} = ${b}·${a} = ${nameOf(AB)}: here the order does not matter (${why}).`;
    }
    const head = `${a}·${b} = ${nameOf(AB)} but ${b}·${a} = ${nameOf(BA)}: the order matters.`;
    if (A.r && B.r) {
      return `${head} Two mirrors make a turn by twice the angle between them, and the order sets its way round: `
        + `${b} first, then ${a}, turns the circle by ${part(AB.t, m)} (${secs(AB.t / m)}\u00a0s); `
        + `${a} first, then ${b}, by ${part(BA.t, m)} (${secs(BA.t / m)}\u00a0s). Done ${orderOf(AB, m)} times, each comes back: `
        + `(${a}·${b})${sup(orderOf(AB, m))}\u00a0=\u00a0(${b}·${a})${sup(orderOf(BA, m))}\u00a0=\u00a00.`;
    }
    const fa = motionOf(AB, m).fixed, fb = motionOf(BA, m).fixed;
    return `${head} A mirror and a turn make a mirror, and the order moves it: ${a}·${b} mirrors at `
      + `${secs(fa[0])}\u00a0s and ${secs(fa[1])}\u00a0s, ${b}·${a} at ${secs(fb[0])}\u00a0s and ${secs(fb[1])}\u00a0s.`;
  }

  function groupLine() {
    const gen = generated([A, B], m);
    const keep = gen.filter((v) => !v.r).length, turn = gen.length - keep;
    group.replaceChildren(
      el('span', {}, `Products of ${LA()} and ${LB()} give ${gen.length} value${gen.length === 1 ? '' : 's'}`
        + (gen.length === 2 * m ? ` (all ${2 * m} there are at m = ${m})` : '')
        + `, ${keep} keeping time and ${turn} turning it round: `),
      ...gen.flatMap((v) => [el('span', { class: 'd-gv ' + (v.r ? 'd-back' : 'd-fwd') }, vText(v)), ' ']),
    );
  }

  // ---------------------------------------------------------------------------------------------------- drawing
  function measure() {
    const r = PANELS[0].svg.getBoundingClientRect();
    return Math.max(150, Math.min(250, Math.floor(r.width || 190)));
  }
  function rebuild() { for (const p of PANELS) build(p); paint(); }
  function paint() { for (const p of PANELS) paintPanel(p); }

  let chipsM = m;                       // the m the offset chips were made for (made again only when m changes, so a
                                        // pressed chip keeps the keyboard's focus)
  function refresh() {
    rowA.sw.set(!!A.r); rowB.sw.set(!!B.r);
    if (chipsM !== m) { chipsM = m; rowA.off.setItems(offItems()); rowB.off.setItems(offItems()); }
    rowA.off.set(A.t); rowB.off.set(B.t);
    mChips.set(m);
    for (const p of PANELS) words(p);
    say.say(verdict());
    groupLine();
    rebuild();
  }

  function setX(f) {
    x = f - Math.floor(f);
    xs.set(Math.round(x * T * 20) / 20);
    paint();
  }

  const loop = frames((dt) => {
    if (!playing) return;
    x = (x + dt / T) % 1;
    xs.set(Math.round(x * T * 20) / 20);
    paint();
  });

  function setPlaying(on) {
    playing = on;
    play.textContent = on ? '❚❚ Pause' : '▶ Play';
    play.title = on ? 'Stop the moment x where it is' : 'Run the moment x round the circle with the clock, one turn in 6 s';
    if (on && visible) loop.start(); else loop.stop();
  }

  if (typeof ResizeObserver === 'function') {
    new ResizeObserver(() => {
      if (!ready) return;
      const s = measure();
      if (s !== size) { size = s; rebuild(); }
    }).observe(grid);
  }

  size = measure();
  ready = true;
  setPlaying(playing);
  refresh();

  return {
    start() { visible = true; if (playing) loop.start(); else paint(); },
    stop() { visible = false; loop.stop(); },
    still() { if (playing) setPlaying(false); },
    theme() { paint(); },
  };
}
