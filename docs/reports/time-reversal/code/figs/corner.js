// corner.js — the figure "corner" (section "The equations"): two mirrors a and b meeting at a corner of order p, each
// with its switch (keeps time / turns it round), and Period ÷ m. The m × m grid of offsets (τa, τb) is filled where the
// pair fits the corner's three relations a², b², (ab)^p — law.js offsetsFit on their twisted rows (corner-core.js) —
// and the rows stand beside it as equations, with (ab)^p written out letter by letter. Pick a cell (tap it, or move the
// chosen pair with the arrow keys or the four buttons under the grid) to multiply the relations out with law.js valMul
// and see each come back, or not. A turning that is no map onto Z/2 (p odd, one mirror turning) is refused, as the
// group refuses it. Nothing moves, so nothing runs: no start or stop.
import { el, svg, row, chips, toggle, readout, button, fmt, part, mod } from './ui.js';
import { PS, MS, T, grid, walk, sectors, trace, sup } from './corner-core.js';

const STYLE = `
[data-fig="corner"] .cn-body { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr)); gap: 12px 22px; align-items: start; margin-top: 12px; }
[data-fig="corner"] .cn-left, [data-fig="corner"] .cn-right { min-width: 0; }
[data-fig="corner"] .cn-draw { display: block; width: 100%; max-width: 250px; height: auto; margin: 0 auto; font-family: var(--font); }
[data-fig="corner"] .cn-grid { display: block; width: 100%; max-width: 380px; height: auto; margin: 0 auto; font-family: var(--font); touch-action: manipulation; }
[data-fig="corner"] .cn-grid:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; border-radius: 6px; }
[data-fig="corner"] .cn-eqs { margin: 8px 0 0; padding: 0; list-style: none; font-size: 0.86rem; color: var(--ink-2); }
[data-fig="corner"] .cn-eqs li { margin: 0 0 7px; line-height: 1.45; }
[data-fig="corner"] .cn-eqs .rel { display: inline-block; min-width: 3.1em; color: var(--ink); font-weight: 650; }
[data-fig="corner"] .cn-eqs .eqn { color: var(--ink); font-variant-numeric: tabular-nums; }
[data-fig="corner"] .cn-eqs .why { color: var(--ink-2); }
[data-fig="corner"] .cn-trace { font-family: var(--mono); font-size: 0.8rem; color: var(--ink-2); overflow-wrap: anywhere; }
[data-fig="corner"] .cn-count { text-align: center; font-size: 0.86rem; color: var(--ink-2); margin: 4px 0 0; font-variant-numeric: tabular-nums; }
[data-fig="corner"] .cn-steps { justify-content: center; gap: 6px; margin-top: 8px; }
[data-fig="corner"] .cn-steps .fig-label { flex-basis: 100%; text-align: center; margin: 0; }
[data-fig="corner"] .cn-steps .fig-button { min-width: 56px; font-variant-numeric: tabular-nums; }
[data-fig="corner"] .cn-count b { color: var(--ink); }
[data-fig="corner"] .cn-round { text-align: center; font-size: 0.84rem; color: var(--ink-2); margin: 2px 0 0; min-height: 1.4em; }
[data-fig="corner"] .cn-walk { font-size: 0.86rem; color: var(--ink-2); margin: 10px 0 0; line-height: 1.55; font-variant-numeric: tabular-nums; }
[data-fig="corner"] .cn-walk b { color: var(--ink); }
[data-fig="corner"] .cn-refuse { margin: 10px 0 0; padding: 8px 10px; border-left: 3px solid var(--bad); background: var(--code-bg); border-radius: 6px; font-size: 0.86rem; color: var(--ink); }
[data-fig="corner"] .cn-refuse .fig-button { margin-top: 8px; }
[data-fig="corner"] .nw { white-space: nowrap; }
[data-fig="corner"] .ok { color: var(--ok); font-weight: 700; }
[data-fig="corner"] .no { color: var(--bad); font-weight: 700; }
[data-fig="corner"] .cn-sector-fwd { fill: var(--fwd-soft); }
[data-fig="corner"] .cn-sector-back { fill: var(--back-soft); }
[data-fig="corner"] .cn-home { fill: none; stroke: var(--ink); stroke-width: 1.6; }
[data-fig="corner"] .cn-ray { stroke: var(--axis); stroke-width: 1; }
[data-fig="corner"] .cn-ray-fwd { stroke: var(--fwd); }
[data-fig="corner"] .cn-ray-back { stroke: var(--back); }
[data-fig="corner"] .cn-gen { stroke-width: 3; stroke-linecap: round; }
[data-fig="corner"] .cn-txt { fill: var(--ink); font-size: 11px; }
[data-fig="corner"] .cn-txt2 { fill: var(--ink-2); font-size: 10px; }
[data-fig="corner"] .cn-glyph-fwd { fill: var(--fwd); font-size: 11px; }
[data-fig="corner"] .cn-glyph-back { fill: var(--back); font-size: 11px; }
[data-fig="corner"] .cn-arc { fill: none; stroke: var(--ink-2); stroke-width: 1; }
[data-fig="corner"] .cn-cell { fill: transparent; stroke: var(--grid); stroke-width: 1; cursor: pointer; }
[data-fig="corner"] .cn-cell.fit { fill: var(--third); fill-opacity: 0.72; stroke: var(--surface); }
[data-fig="corner"] .cn-dot { fill: var(--surface); pointer-events: none; }
[data-fig="corner"] .cn-sel { fill: none; stroke: var(--ink); stroke-width: 2.6; pointer-events: none; }
[data-fig="corner"] .cn-frame { fill: none; stroke: var(--axis); stroke-width: 1; pointer-events: none; }
[data-fig="corner"] .cn-veil { fill: var(--surface); fill-opacity: 0.86; pointer-events: none; }
`;

const PARTS = { 2: 'halves', 3: 'thirds', 4: 'quarters', 6: 'sixths', 8: 'eighths', 12: 'twelfths' };
const PART = { 2: 'half', 3: 'third', 4: 'quarter', 6: 'sixth', 8: 'eighth', 12: 'twelfth' };
const NAMES = ['a', 'b'];
// the four steps of the chosen pair, as the arrow keys make them on the grid: τa across, τb up, one part at a time
const STEPS = [
  { text: 'τa −', da: -1, db: 0, key: '←' }, { text: 'τa +', da: 1, db: 0, key: '→' },
  { text: 'τb −', da: 0, db: -1, key: '↓' }, { text: 'τb +', da: 0, db: 1, key: '↑' },
];

/** A motion of the period's circle in seconds: t ↦ t, t ↦ t + 3 s, t ↦ −t + 1.5 s. */
function motionText(v, m) {
  const c = mod((v.t * T) / m, T), lead = v.r ? '−t' : 't';
  return c ? `t ↦ ${lead} + ${fmt(c)} s` : `t ↦ ${lead}`;
}

/** A twisted row as an equation in τa and τb: "6τa − 6τb ≡ 0 (mod 4)". Null when every number is 0. */
function equation(c, m) {
  const terms = [];
  c.forEach((x, i) => {
    if (!x) return;
    const mag = Math.abs(x) === 1 ? '' : String(Math.abs(x));
    terms.push({ neg: x < 0, text: `${mag}τ${NAMES[i]}` });
  });
  if (!terms.length) return null;
  const s = terms.map((t, i) => (i === 0 ? (t.neg ? '−' : '') + t.text : (t.neg ? ' − ' : ' + ') + t.text)).join('');
  return `${s} ≡ 0 (mod ${m})`;
}

export default function mount(node, ctx = {}) {
  if (!document.getElementById('fig-style-corner')) document.head.append(el('style', { id: 'fig-style-corner' }, STYLE));
  const st = { p: 6, m: 4, ra: 1, rb: 0, ta: 1, tb: 0 };

  // the controls
  const r1 = row(node);
  const pChips = chips(r1, {
    label: 'Corner of order p',
    items: PS.map((p) => ({ value: p, text: String(p), title: `Two mirrors at an angle of π/${p}: (ab)${sup(p)} = 1` })),
    value: st.p, onChange: (p) => { st.p = p; render(); },
  });
  pChips.node.dataset.k = 'p';
  const mChips = chips(r1, {
    label: 'Period ÷',
    items: MS.map((m) => ({ value: m, text: String(m), title: `Offsets in ${PARTS[m]} of the period` })),
    value: st.m,
    onChange: (m) => {
      const re = (t) => mod(Math.round((t * m) / st.m), m);
      st.ta = re(st.ta); st.tb = re(st.tb); st.m = m; render();
    },
  });
  mChips.node.dataset.k = 'm';
  const r2 = row(node);
  const sw = [0, 1].map((i) => {
    const t = toggle(r2, {
      label: '', on: !!(i ? st.rb : st.ra),
      title: `Whether mirror ${NAMES[i]} turns time round`,
      onChange: (on) => { if (i) st.rb = on ? 1 : 0; else st.ra = on ? 1 : 0; render(); },
    });
    t.node.dataset.k = 'turn-' + NAMES[i];
    t.node.setAttribute('aria-label', `Time reversal of mirror ${NAMES[i]}`);
    return t;
  });

  // the body: the corner and its equations on the left, the grid on the right
  const body = el('div', { class: 'cn-body' });
  node.append(body);
  const left = el('div', { class: 'cn-left' }), right = el('div', { class: 'cn-right' });
  body.append(left, right);
  const draw = svg('svg', { class: 'cn-draw', viewBox: '0 0 250 224', role: 'img' });
  const round = el('p', { class: 'cn-round' });
  const eqs = el('ul', { class: 'cn-eqs' });
  left.append(draw, round, eqs);
  const G = svg('svg', { class: 'cn-grid', viewBox: '0 0 310 310', tabindex: '0', role: 'group' });
  const count = el('p', { class: 'cn-count' });
  right.append(G, count);
  // (at ÷8 and ÷12 a cell is narrower than a finger, so the chosen pair also moves by these, 44 px and more)
  const steps = row(right, 'cn-steps');
  steps.setAttribute('role', 'group');
  steps.setAttribute('aria-label', 'Move the chosen pair');
  steps.append(el('span', { class: 'fig-label' }, 'Move the chosen pair'));
  const stepBtns = STEPS.map((d) => {
    const b = button(steps, { text: d.text, onClick: () => move(d.da, d.db) });
    b.dataset.k = 'step-' + (d.da ? 'a' : 'b') + (d.da + d.db > 0 ? '+' : '-');
    return { b, d };
  });
  const refuse = el('div', { class: 'cn-refuse', hidden: true });
  const walkLine = readout(node, 'cn-walk');
  node.append(refuse);

  // a cell of the grid: by click, or by the arrow keys while the grid has the focus, or by the buttons under it
  G.addEventListener('click', (e) => {
    const c = e.target.closest('[data-ta]');
    if (!c) return;
    st.ta = Number(c.dataset.ta); st.tb = Number(c.dataset.tb); render();
  });
  G.addEventListener('keydown', (e) => {
    const d = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!d) return;
    e.preventDefault();
    move(d[0], d[1]);
  });
  /** The chosen pair, da parts along τa and db along τb, round the period (from m − 1 the next is 0). */
  function move(da, db) { st.ta = mod(st.ta + da, st.m); st.tb = mod(st.tb + db, st.m); render(); }

  function render() {
    const { p, m, ra, rb, ta, tb } = st;
    const g = grid(p, ra, rb, m), wk = walk(p, ra, rb, ta, tb, m), sc = sectors(p, ra, rb, ta, tb, m);
    sw[0].node.querySelector('.fig-switch-text').textContent = ra ? 'a turns time round' : 'a keeps time';
    sw[1].node.querySelector('.fig-switch-text').textContent = rb ? 'b turns time round' : 'b keeps time';
    sw[0].set(!!ra); sw[1].set(!!rb);
    pChips.set(p); mChips.set(m);
    drawCorner(p, m, sc, wk, g.ok);
    drawGrid(g, m);
    writeEquations(g, p, ra, rb, m);
    count.replaceChildren(...(g.ok
      ? [el('b', {}, String(g.count)), ` of ${m * m} pairs fit`, g.count === m * m ? ' (every pair)' : '']
      : [el('b', {}, '0'), ` of ${m * m} pairs fit: this turning does not fit the group`]));
    writeWalk(wk, g, p, m);
    writeRefusal(g, p, ra, rb);
  }

  // the two mirrors at the angle π/p, the 2p copies of the home sector around the corner, each marked ▶ or ◀ and with
  // its value, found by walking round from home (corner-core.js sectors)
  function drawCorner(p, m, sc, wk, ok) {
    // home points right: its walls b and a at −π/2p and +π/2p; sector j is centred on the angle jπ/p
    const cx = 108, cy = 112, R = 86, P = (r, th) => [cx + r * Math.cos(th), cy - r * Math.sin(th)];
    const kids = [], n = 2 * p, step = Math.PI / p, edge = (j) => (j - 0.5) * step;
    const wedge = (j, cls) => {
      const [x0, y0] = P(R, edge(j)), [x1, y1] = P(R, edge(j + 1));
      return svg('path', { d: `M${cx},${cy} L${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 0 0 ${x1.toFixed(2)},${y1.toFixed(2)} Z`, class: cls });
    };
    for (let j = 0; j < n; j++) kids.push(wedge(j, sc.values[j].r ? 'cn-sector-back' : 'cn-sector-fwd'));
    // every wall of the copies: the wall between sectors j − 1 and j, coloured by its own value v(j)·v(j − 1)⁻¹
    for (let j = 0; j < n; j++) {
      const [x, y] = P(R, edge(j));
      const prev = sc.values[mod(j - 1, n)], cur = j === 0 ? sc.arrival : sc.values[j];
      kids.push(svg('line', { x1: cx, y1: cy, x2: x.toFixed(2), y2: y.toFixed(2), class: 'cn-ray ' + (!!prev.r !== !!cur.r ? 'cn-ray-back' : 'cn-ray-fwd') }));
    }
    // home and its two walls: b below, a above
    kids.push(wedge(0, 'cn-home'));
    for (const [i, th] of [[1, edge(0)], [0, edge(1)]]) {
      const turns = i ? wk.b.r : wk.a.r, [x, y] = P(R, th), [lx, ly] = P(R + 15, th);
      kids.push(svg('line', { x1: cx, y1: cy, x2: x.toFixed(2), y2: y.toFixed(2), class: 'cn-gen ' + (turns ? 'cn-ray-back' : 'cn-ray-fwd') }));
      kids.push(svg('text', { x: lx.toFixed(1), y: (ly + 4).toFixed(1), 'text-anchor': 'middle', class: 'cn-txt', 'font-weight': '700' }, `${NAMES[i]} ${turns ? '◀' : '▶'}`));
    }
    kids.push(svg('text', { x: (cx + R + 7).toFixed(1), y: (cy + 4).toFixed(1), 'text-anchor': 'start', class: 'cn-txt', 'font-weight': '700' }, 'home'));
    // the angle π/p at the corner
    const ar = 21, [ax0, ay0] = P(ar, edge(0)), [ax1, ay1] = P(ar, edge(1)), [tx, ty] = P(R * 0.4, 0);
    kids.push(svg('path', { d: `M${ax0.toFixed(2)},${ay0.toFixed(2)} A${ar},${ar} 0 0 0 ${ax1.toFixed(2)},${ay1.toFixed(2)}`, class: 'cn-arc' }));
    kids.push(svg('text', { x: tx.toFixed(1), y: (ty + 3.5).toFixed(1), 'text-anchor': 'middle', class: 'cn-txt2' }, `π/${p}`));
    // each sector's direction and value; home's own direction near its rim
    for (let j = 0; j < n; j++) {
      const v = sc.values[j], mid = j * step;
      const [gx, gy] = P(R * (j ? 0.6 : 0.72), mid), [vx, vy] = P(R * 0.86, mid);
      kids.push(svg('text', { x: gx.toFixed(1), y: (gy + 4).toFixed(1), 'text-anchor': 'middle', class: v.r ? 'cn-glyph-back' : 'cn-glyph-fwd' }, v.r ? '◀' : '▶'));
      if (j) kids.push(svg('text', { x: vx.toFixed(1), y: (vy + 3.5).toFixed(1), 'text-anchor': 'middle', class: 'cn-txt2' }, (v.r ? 'r' : '') + v.t));
    }
    draw.replaceChildren(...kids);
    const back = sc.values.filter((v) => v.r).length;
    draw.setAttribute('aria-label', `Two mirrors at an angle of π/${p}: ${2 * p} copies of the home sector around the corner, ${back} of them running backwards.`);
    // what home is reached as, after walking once round the corner across all 2p walls
    const arr = sc.arrival, home = !arr.r && arr.t === 0;
    round.replaceChildren(
      `Once round the corner, across ${2 * p} walls, home comes back as `,
      el('b', { class: 'nw' }, motionText(arr, m)), '\u00a0',
      home ? el('span', { class: 'ok' }, '✓') : el('span', { class: 'no' }, '✗'),
      home ? '' : arr.r ? ': turned round' : `: ${fmt(mod((arr.t * T) / m, T))} s late`,
    );
  }

  // the m × m grid of (τa, τb): τa across, τb up; a filled cell fits all three relations
  function drawGrid(g, m) {
    const L = 40, B = 40, top = 6, W = 310 - L - 6, cs = W / m, kids = [];
    const fs = m >= 12 ? 9.5 : 10.5;
    for (let ta = 0; ta < m; ta++) for (let tb = 0; tb < m; tb++) {
      const x = L + ta * cs, y = top + (m - 1 - tb) * cs, fit = g.fits[ta][tb];
      kids.push(svg('rect', { x: x.toFixed(2), y: y.toFixed(2), width: cs.toFixed(2), height: cs.toFixed(2), class: 'cn-cell' + (fit ? ' fit' : ''), 'data-ta': ta, 'data-tb': tb },
        svg('title', {}, `τa = ${part(ta, m)}, τb = ${part(tb, m)}: ${fit ? 'fits' : 'does not fit'}`)));
      if (fit) kids.push(svg('circle', { cx: (x + cs / 2).toFixed(2), cy: (y + cs / 2).toFixed(2), r: Math.min(4, cs * 0.14).toFixed(2), class: 'cn-dot' }));
    }
    kids.push(svg('rect', { x: L, y: top, width: W, height: W, class: 'cn-frame' }));
    if (!g.ok) {
      kids.push(svg('rect', { x: L, y: top + W / 2 - 18, width: W, height: 36, class: 'cn-veil' }));
      kids.push(svg('text', { x: L + W / 2, y: top + W / 2 + 4, 'text-anchor': 'middle', class: 'cn-txt', 'font-weight': '700' }, 'No turning: nothing fits'));
    }
    const sx = L + st.ta * cs, sy = top + (m - 1 - st.tb) * cs;
    kids.push(svg('rect', { x: (sx + 1).toFixed(2), y: (sy + 1).toFixed(2), width: (cs - 2).toFixed(2), height: (cs - 2).toFixed(2), rx: 2, class: 'cn-sel' }));
    for (let k = 0; k < m; k++) {
      kids.push(svg('text', { x: (L + (k + 0.5) * cs).toFixed(2), y: top + W + 14, 'text-anchor': 'middle', class: 'cn-txt2', style: { fontSize: fs + 'px' } }, String(k)));
      kids.push(svg('text', { x: L - 6, y: (top + (m - 1 - k + 0.5) * cs + 3.5).toFixed(2), 'text-anchor': 'end', class: 'cn-txt2', style: { fontSize: fs + 'px' } }, String(k)));
    }
    kids.push(svg('text', { x: L + W / 2, y: top + W + 32, 'text-anchor': 'middle', class: 'cn-txt' }, `τa, in ${PARTS[m]} of the period`));
    kids.push(svg('text', { x: 12, y: top + W / 2, 'text-anchor': 'middle', class: 'cn-txt', transform: `rotate(-90 12 ${top + W / 2})` }, `τb, in ${PARTS[m]}`));
    G.replaceChildren(...kids);
    G.setAttribute('aria-label', `The ${m} by ${m} pairs of offsets (τa, τb); ${g.count} fit. The arrow keys, or the four buttons under the grid, move the chosen pair, now τa = ${part(st.ta, m)}, τb = ${part(st.tb, m)}.`);
    for (const { b, d } of stepBtns) {
      const name = d.da ? 'τa' : 'τb', up = d.da + d.db > 0, last = part(m - 1, m);
      b.title = `${name} one ${PART[m]} ${up ? `more: from ${last} it goes round to 0` : `less: from 0 it goes round to ${last}`}. On the grid the ${d.key} key does the same.`;
    }
  }

  // the three relations as equations in the offsets, from their twisted rows
  function writeEquations(g, p, ra, rb, m) {
    const items = g.rows.map((r, i) => {
      const li = el('li', {}, el('span', { class: 'rel' }, r.name));
      if (r.sign < 0) {
        const turns = ra ? 'a' : 'b';
        li.append(el('span', { class: 'eqn' }, 'turns time round'), el('span', { class: 'why' },
          `: ${turns} is crossed ${p} times on the way round, an odd number, so the corner would turn time an odd number of times.`));
        return li;
      }
      const eq = equation(r.c, m);
      if (!eq) {
        const why = i < 2 ? `${NAMES[i]} turns time round, so crossing it twice costs nothing` : 'the terms below cancel in pairs';
        li.append(el('span', { class: 'eqn' }, '0 = 0'), el('span', { class: 'why' }, `, no condition: ${why}.`));
      } else {
        const always = r.c.every((x) => mod(x, m) === 0);
        li.append(el('span', { class: 'eqn' }, eq), el('span', { class: 'why' }, always ? `: true for every pair at ÷${m}.` : '.'));
      }
      return li;
    });
    // (ab)^p letter by letter: a letter after an odd number of turned letters counts −1
    const tr = trace(p, ra, rb).map((t) => `${t.coef > 0 ? '+' : '−'}τ${NAMES[t.g]}`).join(' ');
    items[2].append(el('br'), el('span', { class: 'cn-trace' }, tr));
    eqs.replaceChildren(...items);
  }

  // the chosen pair, multiplied out (law.js valMul): does each relation come back?
  function writeWalk(wk, g, p, m) {
    const kids = [
      `τa = ${part(st.ta, m)}, τb = ${part(st.tb, m)}: a is `, el('b', { class: 'nw' }, motionText(wk.a, m)), ', b is ', el('b', { class: 'nw' }, motionText(wk.b, m)), '. ',
    ];
    wk.prods.forEach((x, i) => {
      kids.push(i ? ' · ' : '', `${x.name} comes back as `, el('b', { class: 'nw' }, motionText(x.v, m)), '\u00a0', x.back ? el('span', { class: 'ok' }, '✓') : el('span', { class: 'no' }, '✗'));
    });
    kids.push(wk.fits ? '. The pair fits.' : '. The pair does not fit.');
    walkLine.node.replaceChildren(...kids);
  }

  // the refusal: a turning that is no map onto Z/2, and how Orbiflow avoids it (one press turns both mirrors)
  function writeRefusal(g, p, ra, rb) {
    if (g.ok) { refuse.hidden = true; refuse.replaceChildren(); return; }
    const other = ra ? 'b' : 'a';
    refuse.hidden = false;
    refuse.replaceChildren(
      el('span', {}, `No turning: the corner (ab)${sup(p)} would turn time an odd number of times. At a corner of odd order the two mirrors turn time round together; in Orbiflow one press of the switch turns both.`),
      el('br'),
    );
    button(refuse, {
      text: `Turn ${other} round too`, title: `Make mirror ${other} turn time round as well, as the card does`,
      // (the press takes the refusal, and this key, away: the focus goes to the switch it turned on, which now says so)
      onClick: () => { st.ra = 1; st.rb = 1; render(); sw[other === 'a' ? 0 : 1].node.focus(); },
    });
  }

  render();
  return { theme() { render(); } };
}
