import { menuIdsOn, menuLabelsOn } from '../helpers/print-menu.mjs';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import {
  section, errors, emit, ok, waitFrames, stripAsThen, open, state, pickPrint, checkedPrint, rest, snap, diff, inked,
} from '../harness.mjs';

section('the prints of figures: Scrolls, Pinwheels, Commas', async () => {
  const STYLES = ['scrolls', 'pinwheels', 'drops'];
  const GROUND = { dark: '#000000', light: '#f3faf8' }, EDGE = { dark: '#0c1211', light: '#1d1d24' };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const toHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => toHex(hex(a).map((v, i) => v * (1 - t) + hex(b)[i] * t));
  /** How many pixels of the pattern are (nearly) each of the colours; a pixel counts for the first it is near. */
  const tally = (page, cols) => page.evaluate((cols) => {
    const sh = window.orbiflow.shot(), d = sh.data, n = new Array(cols.length).fill(0);
    for (let i = 0; i < d.length; i += 4) for (let k = 0; k < cols.length; k++) { const c = cols[k]; if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) <= 21) { n[k]++; break; } }
    return { n, all: d.length / 4 };
  }, cols.map(hex));
  const figs = (page) => page.evaluate(() => window.orbiflow.figures());
  const go = async (page, hash, sig, print) => {
    // (a frieze on its flat strip, where these figures were measured: in its ring, its first view since Sun 6 Dec
    // 2026, eight cells stand where three did, and the inner figures are a third of the size)
    await page.evaluate((h) => { location.hash = h; }, stripAsThen(hash));
    await page.waitForFunction(([sig, print]) => { const s = window.orbiflow.state(); return s.sig === sig && s.print === print && !s.moving; }, [sig, print], { timeout: 20000 }).catch(() => null);
    await rest(page);
  };

  // Scrolls now fills the Clocks' bands. The other two still sit on features.
  const { ctx, page: P } = await open(contextOf(pickDevices('laptop')[0]), 'k=2345&print=chain&marks=0', true, true);
  await rest(P);
  const seen = {};
  for (const k of STYLES) {
    await pickPrint(P, k); await P.waitForFunction((k) => window.orbiflow.state().print === k && !window.orbiflow.state().moving, k, { timeout: 15000 }).catch(() => null); await rest(P);
    const st = await state(P), f = await figs(P);
    const cols = f ? f.colors : [];
    const t = k === 'scrolls' ? null : await tally(P, [GROUND.dark, ...cols, ...cols.map((c) => mix(c, EDGE.dark, 0.62))]);
    if (k === 'scrolls') {
      const layout = await P.evaluate(() => window.orbiflow.clocks());
      const fill = await tally(P, [toHex(layout.classes[0]?.ink || [0, 0, 0])]);
      ok(st.dark && layout.on && layout.still && layout.drawn > 20 && layout.classes.length === 1 &&
        layout.classes[0].phase === 0.5 && fill.n[0] > 0.05 * fill.all,
        '2345 by night, static Scrolls covers the picture with full bands in the Clocks ink',
        `(${layout.drawn} scrolls, ${fill.n[0]} of ${fill.all} pixels in the ink)`);
    }
    seen[k] = { st, f, t, ticked: await checkedPrint(P), stats: await P.evaluate(() => window.orbiflow.commaStats()) };
    await snap(P, 'fig_' + k);
  }
  {
    const bad = [];
    for (const k of STYLES) {
      const { st, f, t, ticked, stats } = seen[k], n = f ? f.colors.length : 0;
      if (!(st.print === k && new RegExp('&print=' + k + '(&|$)').test(st.address) && !st.pane && ticked === k)) bad.push(`${k}: print ${st.print}, pane ${st.pane}, ticked ${ticked}, ${st.address}`);
      if (k === 'scrolls') continue;
      const fills = t.n.slice(1, 1 + n), edges = t.n.slice(1 + n);
      if (!(n === 4 && fills.every((v) => v > 400) && edges.every((v) => v > 60) && t.n[0] > 0.2 * t.all && (stats.round + stats.plain > 20 || st.chainGL))) bad.push(`${k}: of ${t.all} pixels the ground has ${t.n[0]}, the four figures ${fills.join(' ')}, their edges ${edges.join(' ')}; ${stats.round} + ${stats.plain} figures drawn`);
    }
    ok(bad.length === 0, 'Scrolls, Pinwheels and Commas on 2345 each have a ticked entry and address. Pinwheels and Commas keep all four feature colours and dark edges',
      bad.join(', '));
    const d1 = await diff(P, 'fig_scrolls', 'fig_pinwheels'), d2 = await diff(P, 'fig_scrolls', 'fig_drops'), d3 = await diff(P, 'fig_pinwheels', 'fig_drops');
    ok(Math.min(d1, d2, d3) > 0.03, 'the three are three pictures', `(${(100 * d1).toFixed(1)}, ${(100 * d2).toFixed(1)} and ${(100 * d3).toFixed(1)} % of the pixels differ)`);
    // (his note of Sun 6 Dec 2026, 15:52: "Get rid of the pinwheels category. It's not that informative". The print
    // is still the page's: shown, its name stands at the foot of the list, as Rings, Ripples and the Fluid do)
    const lp = await P.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].filter((x) => !x.hidden).map((x) => x.dataset.print).join());
    ok(lp === [...menuIdsOn(true), 'pinwheels', 'drops'].join() && seen.pinwheels.ticked === 'pinwheels', 'Pinwheels is checked while active. Its row stays when Commas appears at the foot of the list', `(${lp}; ticked ${seen.pinwheels.ticked})`);
  }

  // -- by day: the same figures on the light ground, with the light theme's edge
  {
    await P.evaluate(() => window.orbiflow.setTheme('light'));
    await P.waitForFunction(() => !window.orbiflow.state().dark); await rest(P); await waitFrames(P, 3);
    const f = await figs(P), cols = f.colors;
    const t = await tally(P, [GROUND.light, GROUND.dark, ...cols, ...cols.map((c) => mix(c, EDGE.light, 0.62))]);
    const fills = t.n.slice(2, 6), edges = t.n.slice(6);
    ok(t.n[0] > 0.2 * t.all && t.n[1] < 0.002 * t.all && fills.every((v) => v > 400) && edges.every((v) => v > 60), 'by day the same figures stand on the light ground, in the same colours, with the light theme\'s edge: the print follows the theme',
      `(of ${t.all} pixels the light ground has ${t.n[0]}, the dark one ${t.n[1]}; figures ${fills.join(' ')}; edges ${edges.join(' ')})`);
    await P.evaluate(() => window.orbiflow.setTheme('dark'));
    await P.waitForFunction(() => window.orbiflow.state().dark); await rest(P);
  }

  // -- the same print on every kind of surface: one look everywhere (the commas were pale green in the pane on some
  // surfaces and in the features' colours on the others)
  {
    // (typed, and as the page names it: a mirror's star is the plain one in its state)
    const SURF = [['3333', '3333'], ['23i', '23∞'], ['*2223', '*2223'], ['*2i3', '*2∞3'], ['o33', 'o33'], ['o2', 'o2'], ['2222', '2222'], ['*632', '*632'], ['22x', '22×'], ['ii', '∞∞'], ['5.', '5•'], ['*5.', '*5•'], ['532', '532'], ['*532', '*532']];
    const bad = [], meet = [];
    let looked = 0;
    for (const k of STYLES) for (const [typed, sig] of SURF) {
      await go(P, `k=${typed}&print=${k}&marks=0`, sig, k);
      const st = await state(P), f = await figs(P), ink = await inked(P, 'c2');
      looked++;
      if (!(st.sig === sig && st.print === k && !st.pane && ink > 6 && new RegExp('(^|&)print=' + k + '(&|$)').test(st.address) && (await checkedPrint(P)) === k)) bad.push(`${typed} in ${k}: ${st.sig} in ${st.print}, pane ${st.pane}, ${ink} inks`);
      if (k !== 'scrolls' && !f) bad.push(`${typed} in ${k} lacks feature geometry`);
      if (f && f.meeting.length) meet.push(`${typed} in ${k}: ${f.meeting.map((v) => `${v.a}~${v.b} ${v.need.toFixed(2)} over ${v.have.toFixed(2)}`).join(', ')}`);
    }
    ok(bad.length === 0, 'each of the three is drawn by the page itself on every kind of surface: with cone points, a cusp, mirrors and corners, a corner at infinity, handles, flat, a frieze, a rosette, a sphere', bad.length ? `(${bad.join('; ')})` : `(${looked} pictures)`);
    ok(meet.length === 0, 'Pinwheels and Commas each keep their feature discs disjoint as the surface opens', meet.length ? `(${meet.join('; ')})` : '');
  }

  // -- flat surfaces are laid by other code (euclidean.js): the dark edges are there too
  {
    const bad = [];
    for (const [typed, sig] of [['442', '442'], ['*632', '*632'], ['ii', '∞∞']]) {
      await go(P, `k=${typed}&print=drops&marks=0`, sig, 'drops');
      const f = await figs(P), cols = f ? f.colors : [];
      const t = await tally(P, [GROUND.dark, ...cols, ...cols.map((c) => mix(c, EDGE.dark, 0.62))]);
      const fills = t.n.slice(1, 1 + cols.length), edges = t.n.slice(1 + cols.length);
      if (!(cols.length >= 2 && fills.every((v) => v > 400) && edges.every((v) => v > 60))) bad.push(`${typed}: figures ${fills.join(' ')}, edges ${edges.join(' ')}`);
    }
    ok(bad.length === 0, 'on a flat surface with cone points (442), a polygon of mirrors in the plane (*632) and a frieze (∞∞), every feature\'s figures have their dark edge too', bad.length ? `(${bad.join('; ')})` : '');
  }

  // -- o2, where the old commas lie on each other: an end's figure is slid along its waist, and the three are fitted
  {
    await go(P, 'k=o2&print=drops&marks=0', 'o2', 'drops');
    const a = await figs(P);
    await snap(P, 'o2_d');
    await P.evaluate(() => window.orbiflow.setPrint('commas')); await P.waitForFunction(() => window.orbiflow.state().print === 'commas'); await rest(P);
    const b = await figs(P);
    await P.evaluate(() => window.orbiflow.setPrint('drops')); await P.waitForFunction(() => window.orbiflow.state().print === 'drops'); await rest(P);
    const c = await figs(P);
    await snap(P, 'o2_d2');
    const back = await diff(P, 'o2_d', 'o2_d2');
    const slid = a.shift.filter((s) => Math.abs(s) > 1e-9).length;
    ok(a.meeting.length === 0 && slid >= 1 && a.shift.every((s, i) => !s || a.kinds[i] === 'port') && a.size.every((s) => s > 0.4 && s <= 0.9) && b.print === 'commas' && b.shift.every((s) => s === 0) && b.meeting.length >= 1 && b.meeting[0].have < 0.6 * b.meeting[0].need && JSON.stringify(c.shift) === JSON.stringify(a.shift) && back < 0.002,
      'o2: the figure of an end of the handle stood right under the cone point (the old commas still lie on each other there); in edged Commas it is slid along its waist to where it has room and the three figures are fitted to each other, and coming back to the print gives the same picture',
      `(edged Commas: slid ${a.shift.map((s) => s.toFixed(2)).join(' ')}, sizes ${a.size.map((s) => s.toFixed(2)).join(' ')}, ${a.meeting.length} pairs meeting; the old commas: ${b.meeting.length} pairs, the worst ${b.meeting[0] ? b.meeting[0].have.toFixed(2) + ' apart for ' + b.meeting[0].need.toFixed(2) : '-'}; back in edged Commas ${(100 * back).toFixed(3)} % of the pixels differ)`);
  }

  // -- 2D fallback vs WebGL: the same figures, edges and all
  {
    await go(P, 'k=3333&print=drops&marks=0', '3333', 'drops');
    const f = await figs(P), cols = [GROUND.dark, ...f.colors, ...f.colors.map((c) => mix(c, EDGE.dark, 0.62))];
    // Disabling commas.glRest alone still allows the domain shader to draw
    // the figures. Open the same address without WebGL2 for a true 2D baseline.
    const fallback = await ctx.newPage();
    fallback.on('pageerror', (e) => errors.push(e.message));
    await fallback.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : get.call(this, kind, ...args);
      };
    });
    await fallback.goto(P.url());
    await fallback.waitForFunction(() => window.orbiflow?.state().print === 'drops');
    await rest(fallback);
    const t2 = await tally(fallback, cols), s2 = await fallback.evaluate(() => window.orbiflow.commaStats());
    await fallback.close();
    const tg = await tally(P, cols), sg = await P.evaluate(() => window.orbiflow.commaStats());
    const fills2 = t2.n.slice(1, 5), fillsG = tg.n.slice(1, 5), edges2 = t2.n.slice(5), edgesG = tg.n.slice(5);
    ok(s2.round + s2.plain > 20 && fills2.every(v => v > 400) && edges2.every(v => v > 60),
      'without WebGL2 all four colours and their edges appear in 2D', `(${s2.round} + ${s2.plain} figures)`);
    if (!(await state(P)).chainGL) { emit('n/a  this browser drew the figures without WebGL2'); }
    else ok(sg.round + sg.plain === 0 && fillsG.every((v, i) => v > 0.6 * fills2[i] && v < 1.6 * fills2[i]) && edgesG.every((v, i) => v > 0.3 * edges2[i]) && tg.n[0] > 0.85 * t2.n[0],
      'WebGL paints the same four figure colours and dark edges as the 2D fallback',
      `(2D figures ${fills2.join(' ')}, edges ${edges2.join(' ')}; WebGL figures ${fillsG.join(' ')}, edges ${edgesG.join(' ')})`);
  }

  // -- an old address still shows the old commas, pale green in the pane, under the entry Commas; picked from the
  // list, Commas is the comma with an edge, drawn by the page
  {
    await go(P, 'k=3333&print=commas&marks=0', '3333', 'commas');
    const a = await state(P), aTick = await checkedPrint(P);
    await pickPrint(P, 'drops'); await P.waitForFunction(() => window.orbiflow.state().print === 'drops'); await rest(P);
    const b = await state(P), bTick = await checkedPrint(P);
    const names = await P.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')].filter((x) => !x.hidden).map((x) => x.dataset.print + '=' + x.querySelector('.print-name').textContent).join(' '));
    ok(a.print === 'commas' && a.pane && aTick === 'drops' && /&print=commas(&|$)/.test(a.address) && b.print === 'drops' && !b.pane && bTick === 'drops' && /&print=drops(&|$)/.test(b.address) && names === menuIdsOn(true).map((id, i) => id + '=' + menuLabelsOn(true)[i]).join(' ') + ' pinwheels=Planks drops=Commas',
      'an address that names the old commas (print=commas) still shows them, in the pane, and ticks the list\'s Commas; Commas picked from the list is the comma with an edge, drawn by the page, and the address then says print=drops (the list still includes Pinwheels above Commas)',
      `(${a.address.slice(0, 60)}: pane ${a.pane}, ticked ${aTick}; then ${b.print}, pane ${b.pane}; ${names})`);
  }
  await ctx.close();
}, 16);
