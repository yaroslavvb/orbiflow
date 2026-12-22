// seam.js — the figure "seam" (section "The seam"): the mark across a seam. Against the signed distance d to the seam
// (d < 0 in a copy that runs forwards, d > 0 in one that runs backwards) it draws whose side a place is on, a(d), how
// much of the other side's ink it still shows, v(d), and how much of the film's flow it takes, w(d); below them, the
// colour each place shows, turnOver of the fluid's ink Y and the film's ink F (premultiplied, over the figure), and the
// colour the law asks for there: the place at −d with the two inks changed over. The two strips are one at g = 1 and
// part below it. Every number comes from seam-core.js, which is src/tc-turn.js's own code (checked by compareWithApp).
import { el, colors, canvas, row, chips, slider, button, readout, fmt } from './ui.js';
import { ZONE_442, REACH_442, PIECE_442, INK_Y, INK_F, FLOW_EDGE, markAt, pictureAt, partnerAt, swapGap, seamStep, flowWholeAt } from './seam-core.js';

const STYLE = `
[data-fig="seam"] .fig-slider { flex: 1 1 260px; max-width: none; }
[data-fig="seam"] .fig-value { min-width: 6.2em; }
[data-fig="seam"] .fig-legend .ln { display: inline-block; width: 18px; height: 0; border-top: 2.5px solid; margin-right: 5px; vertical-align: 3px; }
[data-fig="seam"] .fig-legend .ln.dash { border-top-style: dashed; }
[data-fig="seam"] .seam-canvas { cursor: ew-resize; }
`;

function injectStyle() {
  if (document.getElementById('fig-style-seam')) return;
  document.head.append(el('style', { id: 'fig-style-seam' }, STYLE));
}

function textAt(c, s, x, y, { color, size = 11, weight = 400, align = 'left', base = 'alphabetic', font }) {
  c.font = `${weight} ${size}px ${font}`;
  c.fillStyle = color; c.textAlign = align; c.textBaseline = base;
  c.fillText(s, x, y);
}
function path(c, pts, { color, width = 1.5, dash = null, alpha = 1 }) {
  if (pts.length < 2) return;
  c.save();
  c.globalAlpha = alpha; c.strokeStyle = color; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'butt';
  if (dash) c.setLineDash(dash);
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.stroke();
  c.restore();
}
function dot(c, x, y, r, fill, stroke = null, width = 1.5) {
  c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); }
}
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
/** A small number as 2.2 × 10⁻¹⁶; a number of any size as plain decimals. */
function num(x, d = 4) {
  if (x === 0) return '0';
  if (Math.abs(x) >= 1e-3) return fmt(x, d);
  const e = Math.floor(Math.log10(Math.abs(x))), m = x / 10 ** e;
  return `${fmt(m, 1)} × 10${String(e).split('').map((ch) => SUP[ch]).join('')}`;
}
const rgba = (p) => `[${p.map((x) => fmt(x, 4)).join(', ')}]`;
/** A premultiplied colour as a canvas fill: the canvas lays it over what is there, which is premultiplied over. */
function fillOf(p) {
  const a = Math.max(0, Math.min(1, p[3]));
  if (!(a > 0)) return 'rgba(0, 0, 0, 0)';
  const ch = (i) => Math.round(255 * Math.max(0, Math.min(1, p[i] / a)));
  return `rgba(${ch(0)}, ${ch(1)}, ${ch(2)}, ${a})`;
}

const SPANS = [
  { value: 0.75, text: 'To each copy’s middle', title: `d from −0.75 to 0.75: the middle of each copy is δ = ${fmt(PIECE_442.depth, 3)} from the seam` },
  { value: 0.25, text: 'Near the seam', title: 'd from −0.25 to 0.25: the zone, closer' },
];
const MARKS = [
  { value: 'soft', text: 'Two exposures', title: 'The mark of ee0f1160: a goes from 0 to 1 across the zone ζ' },
  { value: 'hard', text: 'Hard mark', title: 'ζ = 0: a jumps from 0 to 1 at the seam' },
];
const ZMIN = 0.005, ZMAX = 0.338, RMAX = 0.7;

export default function mount(node, ctx = {}) {
  void ctx;
  injectStyle();
  let C = colors(node), ready = false;
  let hard = false, zone = ZONE_442, reachSet = REACH_442, gain = 1, span = 0.75, probe = 0.042;
  const zoneOf = () => (hard ? 0 : zone);
  const reachOf = () => (hard ? reachSet : Math.max(reachSet, zone)); // the app holds R ≥ ζ (turnReach)

  const cv = canvas(node, { aspect: 0.48, min: 400, max: 450, label: 'The mark across a seam: a, v and w against the distance to the seam, the colour each place shows, the colour the law asks for there, and their difference', draw: () => draw() });
  cv.canvas.classList.add('seam-canvas');

  const r1 = row(node);
  const markChips = chips(r1, { label: 'The mark', items: MARKS, value: 'soft', onChange: (v) => { hard = v === 'hard'; update(); } });
  const spanChips = chips(r1, { label: 'Show', items: SPANS, value: span, onChange: (v) => { span = v; probe = Math.max(-span, Math.min(span, probe)); update(); } });
  const r2 = row(node);
  const zoneS = slider(r2, { label: 'Zone ζ', min: ZMIN, max: ZMAX, step: 0.001, value: zone, format: (x) => (hard ? '0 (hard)' : fmt(x, 3)), onInput: (x) => { zone = x; update(); } });
  zoneS.input.setAttribute('aria-label', 'The zone ζ, where a goes from 0 to 1');
  const reachS = slider(r2, { label: 'Reach R', min: 0, max: RMAX, step: 0.001, value: reachSet, format: (x) => fmt(x, 3), onInput: (x) => { reachSet = x; update(); } });
  reachS.input.setAttribute('aria-label', 'The reach R, from which on the other side’s ink is gone');
  const r3 = row(node);
  const gainS = slider(r3, { label: 'Film in, g', min: 0, max: 1, step: 0.01, value: gain, format: (x) => fmt(x, 2), onInput: (x) => { gain = x; update(); } });
  gainS.input.setAttribute('aria-label', 'How much of the film is in, g, from 0 to 1');
  gainS.input.title = 'How much of the film is in: nothing until a period of it is kept, then it comes in over 0.6 s and stays at 1';
  const probeS = slider(r3, { label: 'Place d', min: -span, max: span, step: 0.001, value: probe, format: (x) => fmt(x, 3), onInput: (x) => { probe = x; update(); } });
  probeS.input.setAttribute('aria-label', 'The place d whose numbers are read out below (or drag across the picture)');
  button(r3, { text: '442’s mark', title: `Back to the mark of 442 at t2.0.r0: ζ = ${fmt(ZONE_442, 3)}, R = ${fmt(REACH_442, 5)}, g = 1`, onClick: () => { hard = false; zone = ZONE_442; reachSet = REACH_442; gain = 1; update(); } });

  const leg = el('div', { class: 'fig-legend' });
  node.append(leg);
  const outProbe = readout(node), outMark = readout(node);

  function legend() {
    const sw = (p) => el('span', { class: 'sw', style: { background: fillOf(p), boxShadow: `inset 0 0 0 1px ${C.axis}` } });
    leg.replaceChildren(
      el('span', {}, el('span', { class: 'ln', style: { borderColor: C.third } }), 'a: whose side (0 the fluid’s, 1 the film’s)'),
      el('span', {}, el('span', { class: 'ln dash', style: { borderColor: C.ink2 } }), 'v: how much of the other side’s ink shows'),
      el('span', {}, el('span', { class: 'ln dash', style: { borderColor: C.back } }), `w: how much of the film’s flow it takes, smoothstep(0.5, ${FLOW_EDGE}, a) · g`),
      el('span', {}, el('span', { class: 'sw', style: { background: C.third, opacity: 0.3 } }), 'the zone, |d| < ζ'),
      el('span', {}, sw(INK_Y), `Y, the fluid’s ink ${rgba(INK_Y)}`),
      el('span', {}, sw(INK_F), `F, the film’s ink ${rgba(INK_F)}`),
    );
  }

  function say() {
    const z = zoneOf(), R = reachOf();
    const m = markAt(probe, z, R, gain), p = pictureAt(probe, z, R, gain);
    const side = probe < 0 ? 'in the copy that runs forwards ▶' : probe > 0 ? 'in the copy that runs backwards ◀' : 'on the seam';
    outProbe.say(`At d = ${fmt(probe, 3)}, ${side}: a = ${fmt(m.a, 4)}, v = ${fmt(m.v, 4)}, w = ${fmt(m.w, 4)}; the place shows ${rgba(p)} (r, g, b, α, premultiplied).`);
    const gap = swapGap(z, R, gain, span, 1201);
    const law = gap.worst === 0 ? 'The colour shown and the colour the law asks for are the same at every place.'
      : gap.worst < 1e-9 ? `The colour shown and the colour the law asks for differ by ${num(gap.worst)} at most: round-off.`
      : `The colour shown and the colour the law asks for differ by up to ${fmt(gap.worst, 4)} (at d = ${fmt(gap.at, 3)}): the law holds only with the film wholly in, g = 1.`;
    let line;
    if (hard) {
      line = `The mark is hard: a jumps from 0 to 1 at the seam, and the colour steps there by ${fmt(seamStep(0, R, gain), 4)}${R > 0 ? ` (by ${fmt(seamStep(0, 0, gain), 4)} with no reach)` : ''}. ${law}`;
    } else {
      const whole = flowWholeAt(z), on = pictureAt(0, z, R, gain);
      line = `On the seam a = ½ and v = 1: each exposure over the other, ${rgba(on)}. The film’s flow is all there is (w = g) from d = ${fmt(whole.dist, 4)} on, ${fmt(whole.zones, 4)} of the zone. The other side’s ink is gone from |d| = ${fmt(R, 3)} on${R === zone && reachSet < zone ? ' (R is held at ζ)' : ''}. ${law}`;
    }
    outMark.say(line);
  }

  // where the picture's columns are, for the hand
  let geo = null;
  function draw() {
    if (!ready) return;
    const { g: c, w, h } = cv;
    // too narrow to draw in: a figure hidden while the page boots has a box 1 px wide, and the strips below need the
    // plot's width (w − 42) to be more than nothing
    if (!w || !h || w < 60) return;
    c.clearRect(0, 0, w, h);
    const font = C.font, z = zoneOf(), R = reachOf(), D = span;
    const L = 30, Rx = w - 12, X = (d) => L + ((d + D) / (2 * D)) * (Rx - L);
    const top = 40, bot = h - 172, Y = (v) => bot - v * (bot - top - 24);
    geo = { L, Rx, D };
    textAt(c, 'The mark across a seam', 2, 14, { color: C.ink, size: 12, weight: 600, font });
    // the two sides
    c.save();
    c.globalAlpha = 0.07; c.fillStyle = C.fwd; c.fillRect(L, top, X(0) - L, bot - top);
    c.fillStyle = C.back; c.fillRect(X(0), top, Rx - X(0), bot - top);
    c.restore();
    // the names of the two sides, each on a plate of the figure's ground so that the lines behind do not cross them
    const plated = (s, x, align) => {
      c.font = `400 10.5px ${font}`;
      const tw = c.measureText(s).width, x0 = align === 'right' ? x - tw : x;
      c.save(); c.globalAlpha = 0.85; c.fillStyle = C.surface; c.fillRect(x0 - 3, top + 3, tw + 6, 14); c.restore();
      textAt(c, s, x, top + 14, { color: C.ink2, size: 10.5, align, font });
    };
    // the zone, the reach, the middle of each copy and the seam, with their names above the plot
    if (z > 0) { c.save(); c.globalAlpha = 0.16; c.fillStyle = C.third; c.fillRect(X(-z), top, X(z) - X(-z), bot - top); c.restore(); }
    const names = [];
    for (const sgn of [-1, 1]) {
      if (R > 0 && R < D) { path(c, [[X(sgn * R), top], [X(sgn * R), bot]], { color: C.ink2, width: 1, dash: [2, 3] }); names.push([X(sgn * R), 'R']); }
      if (PIECE_442.depth < D) { path(c, [[X(sgn * PIECE_442.depth), top], [X(sgn * PIECE_442.depth), bot]], { color: C.axis, width: 1 }); names.push([X(sgn * PIECE_442.depth), 'δ']); }
      if (z > 0 && X(z) - X(0) >= 22) names.push([X(sgn * z), 'ζ']);
    }
    names.push([X(0), 'seam']);
    for (const [x, s] of names) textAt(c, s, x, top - 6, { color: C.ink2, size: 10.5, weight: s === 'seam' ? 600 : 400, align: 'center', font });
    path(c, [[X(0), top - 2], [X(0), bot]], { color: C.ink, width: 1, alpha: 0.7 });
    plated('▶ runs forwards: the fluid', L + 5, 'left');
    plated('runs backwards: the film ◀', Rx - 5, 'right');
    for (const v of [0, 0.5, 1]) {
      path(c, [[L, Y(v)], [Rx, Y(v)]], { color: v === 0 ? C.axis : C.grid, width: 1 });
      textAt(c, v === 0.5 ? '½' : String(v), L - 6, Y(v) + 4, { color: C.ink2, size: 10, align: 'right', font });
    }
    // the curves, one point a pixel, and the seam itself
    const n = Math.max(60, Math.round(Rx - L)), ds = [];
    for (let i = 0; i <= n; i++) ds.push(-D + (2 * D * i) / n);
    ds.push(-1e-9, 0, 1e-9);
    ds.sort((p, q) => p - q);
    const ms = ds.map((d) => markAt(d, z, R, gain));
    path(c, ds.map((d, i) => [X(d), Y(ms[i].a)]), { color: C.third, width: 3 });
    path(c, ds.map((d, i) => [X(d), Y(ms[i].v)]), { color: C.ink2, width: 2, dash: [6, 4] });
    path(c, ds.map((d, i) => [X(d), Y(ms[i].w)]), { color: C.back, width: 2, dash: [6, 4] });
    // their names, where each stands apart
    {
      const dv = -Math.min(R, D) / 2, mv = markAt(dv, z, R, gain);
      if (R > 0) textAt(c, 'v', X(dv) - 6, Y(mv.v) - 5, { color: C.ink, size: 11.5, weight: 600, align: 'right', font });
      const de = D * 0.9, me = markAt(de, z, R, gain);
      // below the lines: above them, at 1, stand the names of the two sides
      if (Math.abs(me.a - me.w) < 1e-9) textAt(c, 'a = w', X(de), Y(me.a) + 15, { color: C.ink, size: 11.5, weight: 600, align: 'center', font });
      else if (me.a - me.w < 0.14) textAt(c, 'a, w', X(de), Y(me.w) + 15, { color: C.ink, size: 11.5, weight: 600, align: 'center', font });
      else {
        textAt(c, 'a', X(de), Y(me.a) + 15, { color: C.ink, size: 11.5, weight: 600, align: 'center', font });
        textAt(c, 'w', X(de), Y(me.w) + 15, { color: C.ink, size: 11.5, weight: 600, align: 'center', font });
      }
    }
    // the axis: d
    const tick = D > 0.5 ? 0.2 : 0.1;
    for (let k = -Math.floor(D / tick + 1e-9); k <= Math.floor(D / tick + 1e-9); k++) {
      const d = k * tick;
      path(c, [[X(d), bot], [X(d), bot + 4]], { color: C.axis, width: 1 });
      textAt(c, fmt(d, 2), X(d), bot + 15, { color: C.ink2, size: 10, align: 'center', font });
    }
    textAt(c, 'd', Rx, bot + 15, { color: C.ink2, size: 10.5, weight: 600, align: 'right', font });
    // the strips: the colour each place shows, the colour the law asks for, and how far apart they are
    const sh = 26, y1 = bot + 40, y2 = y1 + sh + 22, y3 = y2 + sh + 26, dh = 30;
    const titled = (long, short, y) => {
      c.font = `600 11px ${font}`;
      textAt(c, c.measureText(long).width <= Rx - 2 ? long : short, 2, y, { color: C.ink, size: 11, weight: 600, font });
    };
    titled('The colour each place shows', 'The colour each place shows', y1 - 6);
    titled('The colour the law asks for: the place at −d, the two inks changed over', 'The colour the law asks for: at −d, inks changed over', y2 - 6);
    titled('How far apart they are (the largest channel, 0 to 0.5)', 'How far apart (the largest channel, 0 to 0.5)', y3 - 6);
    c.fillStyle = C.surface; c.fillRect(L, y1, Rx - L, sh); c.fillRect(L, y2, Rx - L, sh);
    const cols = Math.round(Rx - L), diff = new Float64Array(cols);
    for (let i = 0; i < cols; i++) {
      const d = -D + (2 * D * (i + 0.5)) / cols;
      const p = pictureAt(d, z, R, gain), q = partnerAt(d, z, R, gain);
      c.fillStyle = fillOf(p); c.fillRect(L + i, y1, 1.02, sh);
      c.fillStyle = fillOf(q); c.fillRect(L + i, y2, 1.02, sh);
      diff[i] = Math.max(...p.map((x, j) => Math.abs(x - q[j])));
    }
    for (const y of [y1, y2]) {
      c.strokeStyle = C.axis; c.lineWidth = 1; c.strokeRect(L + 0.5, y + 0.5, Rx - L - 1, sh - 1);
      path(c, [[X(0), y - 4], [X(0), y]], { color: C.ink, width: 1 });
      path(c, [[X(0), y + sh], [X(0), y + sh + 4]], { color: C.ink, width: 1 });
    }
    path(c, [[L, y3 + dh], [Rx, y3 + dh]], { color: C.axis, width: 1 });
    path(c, [[L, y3], [Rx, y3]], { color: C.grid, width: 1 });
    const worst = diff.reduce((p, q) => Math.max(p, q), 0);
    if (worst > 1e-9) {
      c.beginPath(); c.moveTo(L, y3 + dh);
      for (let i = 0; i < cols; i++) c.lineTo(L + i + 0.5, y3 + dh - Math.min(1, diff[i] / 0.5) * dh);
      c.lineTo(Rx, y3 + dh); c.closePath();
      c.save(); c.globalAlpha = 0.35; c.fillStyle = C.ink2; c.fill(); c.restore();
    } else {
      textAt(c, worst === 0 ? 'none at any place' : `none to see: ${num(worst)} at most, round-off`, X(0), y3 + dh - 9, { color: C.ink2, size: 10.5, align: 'center', font });
    }
    // the place whose numbers are read out
    const xp = X(probe), mp = markAt(probe, z, R, gain);
    path(c, [[xp, top], [xp, bot]], { color: C.ink, width: 1, alpha: 0.5 });
    dot(c, xp, Y(mp.a), 4, C.third, C.surface, 1.5);
    dot(c, xp, Y(mp.v), 4, C.ink2, C.surface, 1.5);
    dot(c, xp, Y(mp.w), 3.5, C.back, C.surface, 1.5);
    for (const y of [y1, y2]) { c.strokeStyle = C.ink; c.lineWidth = 1.5; c.strokeRect(xp - 2.5, y - 2.5, 5, sh + 5); }
  }

  // drag across the picture to move the place read out
  let dragging = false;
  const fromEvent = (e) => {
    if (!geo) return;
    const box = cv.canvas.getBoundingClientRect(), x = e.clientX - box.left;
    const d = -geo.D + ((x - geo.L) / (geo.Rx - geo.L)) * 2 * geo.D;
    probe = Math.round(Math.max(-geo.D, Math.min(geo.D, d)) * 1000) / 1000;
    update();
  };
  cv.canvas.addEventListener('pointerdown', (e) => { dragging = true; cv.canvas.setPointerCapture(e.pointerId); fromEvent(e); });
  cv.canvas.addEventListener('pointermove', (e) => { if (dragging) fromEvent(e); });
  const end = () => { dragging = false; };
  cv.canvas.addEventListener('pointerup', end);
  cv.canvas.addEventListener('pointercancel', end);

  function update() {
    markChips.set(hard ? 'hard' : 'soft');
    spanChips.set(span);
    zoneS.set(zone);
    zoneS.input.disabled = hard;
    zoneS.input.title = hard ? 'Off while the mark is hard: there is no zone (ζ = 0)' : 'The zone ζ: the app makes it 1.5 nozzle radii, held under half a copy’s depth';
    zoneS.node.style.opacity = hard ? '0.45' : '';
    reachS.set(reachSet);
    reachS.input.title = 'The reach R: the app makes it ¾ of a copy’s depth, and never less than ζ';
    gainS.set(gain);
    probeS.input.min = String(-span); probeS.input.max = String(span);
    probeS.set(probe);
    say(); draw();
  }

  function theme() { C = colors(node); legend(); draw(); }
  ready = true;
  legend(); update();
  return { start() {}, stop() {}, theme };
}
