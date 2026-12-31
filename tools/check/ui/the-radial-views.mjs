import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { listNow, shut } from '../helpers/views-list.mjs';

// The radial views of the hyperbolic plane (src/radial-chart.js). His typed ask of Sat 19 Dec 2026:
//   "I want to experiment with views which make it easier to visualize orbifolds, with the central tile taking excessive
//    space, such as oooooo, so maybe Azimuthal equidistant / log-radial disc ... Hyperbolic equal-area disc ... Soft
//    radial pullback ... Give me an option to select some of those."
// The class: each of the four views, on surfaces with small tiles and with large ones, for what the Jets, the marks,
// the strands painter's prints, the Scrolls, the Clocks and the Weave draw, the number each view opens with on each
// surface, what a hand does, what the address keeps, and that no print chosen in one brings another view.
const RADIAL = ['equi', 'log', 'area', 'soft'];
const NAMES = { equi: 'Equidistant disc', log: 'Log-radial disc', area: 'Equal-area disc', soft: 'Soft disc' };
/** r = f(rho) of each view, with its number a, as radial-chart.js has it: the check's own copy, from his words. */
const profile = { equi: (rho, a) => rho / a, log: (rho, a) => Math.log1p(rho) / Math.log1p(a), area: (rho, a) => Math.sinh(rho / 2) / Math.sinh(a / 2), soft: (rho, a) => Math.tanh(rho / (2 * a)) };
/**
 * The number each view opens with, by the surface's tile: the check's own copy of the rule (radial-chart.js, radialStart),
 * from his figure for the equidistant disc: "a tile of radius ρ=3.3 occupies ~40% of the disc instead of 93%". The tile
 * is the disc of its area, of radius rho: its edge at 0.4 of the radius in the equidistant disc, the same reach in the
 * log-radial one, the edge at 0.55 in the soft one (which opens at 1.5 at least: at 1 it is Poincaré's), a dozen
 * tiles' area in the equal-area disc; held to the view's range, on a round number.
 */
const TILE = { '*642': Math.PI / 12, 3333: (4 * Math.PI) / 3, oooooo: 20 * Math.PI };
const RANGE = { equi: [2, 9], log: [2, 12], area: [2, 8], soft: [1, 4] };
const startOf = (id, sig) => {
  const area = TILE[sig], rho = Math.acosh(1 + area / (2 * Math.PI));
  const a = id === 'equi' || id === 'log' ? rho / 0.4 : id === 'area' ? 2 * Math.asinh(Math.sqrt((12 * area) / (4 * Math.PI))) : Math.max(1.5, rho / (2 * Math.atanh(0.55)));
  return Math.max(RANGE[id][0], Math.min(RANGE[id][1], Math.round(a / 0.05) * 0.05));
};
const state = (P) => P.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, zoom: s.zoom, print: s.print, address: s.address, kind: s.kind, param: s.chartParam }; });
/** The long list of views, as the right button opens it. */
const held = async (P) => { await P.click('#views-key', { button: 'right' }); await waitFrames(P, 6); return listNow(P); };
/** The pattern's own points (cone points, mirrors' corners): [name, rho from the picture's middle, x, y from the middle in px]. */
const pointsNow = (P) => P.evaluate(() => {
  const D = window.orbiflow.disc, sc = window.orbiflow.scene() || {};
  const pts = [];
  for (const c of sc.cones || []) if (c.p) pts.push(['c' + c.f, c.p]);
  for (const c of sc.corners || []) if (c.p && !c.ideal) pts.push(['k' + c.k, c.p]);
  const mid = D.toScreen([0, 0, 1]);
  return { mid, R: D.Rpx ? D.Rpx() : null, pts: pts.map(([l, q]) => { const at = D.toScreen(q); return at ? [l, Math.acosh(Math.max(1, q[2])), at[0] - mid[0], at[1] - mid[1]] : null; }).filter(Boolean) };
});
/** The picture's colours at points of the plane (on the hyperboloid, in the picture's own frame): [r, g, b] each, the mean of 3 x 3 px. */
const inkAt = (P, qs) => P.evaluate((qs) => {
  const D = window.orbiflow.disc, sh = window.orbiflow.shot(), k = Math.min(2, window.devicePixelRatio || 1), w = sh.w, h = sh.data.length / 4 / w;
  return qs.map((q) => {
    const at = D.toScreen(q);
    if (!at) return null;
    const x0 = Math.round(at[0] * k), y0 = Math.round(at[1] * k);
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const i = 4 * (y * w + x);
      r += sh.data[i]; g += sh.data[i + 1]; b += sh.data[i + 2]; n++;
    }
    return n ? [r / n, g / n, b / n] : null;
  });
}, qs);
const at = (rho, th) => [Math.sinh(rho) * Math.cos(th), Math.sinh(rho) * Math.sin(th), Math.cosh(rho)];

section('his ask of Sat 19 Dec 2026: the four radial views (equidistant, log-radial, equal-area, soft) are in the long list of views, draw the Jets and the marks where their profiles say, and are held by the hand, the address and the list', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);

  // 1. Chosen from the long list: the view, its name, its drawing on the key, the short list's fourth line, the address.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=jets'), ALL = ['disc', 'log', 'band', 'klein', 'equi', 'area', 'soft'];
    await rest(P).catch(() => {});
    const bad = [];
    for (const id of RADIAL) {
      // (each view keeps its place in the list, whichever is in front: a hand that goes through them finds each where it was)
      const l = await held(P);
      if (l.ids.join() !== ALL.join() || !l.pics || l.gray.length || l.names[ALL.indexOf(id)] !== NAMES[id]) bad.push(`with ${l.on} in front the list is ${JSON.stringify([l.ids, l.names, l.gray])}`);
      await P.click('#views-rows .views-row[data-view="' + id + '"]');
      await rest(P).catch(() => {});
      await P.waitForTimeout(200);
      const s = await state(P);
      const key = await P.evaluate(() => { const k = document.getElementById('chart-btn'); return k ? k.dataset.chart : ''; });
      const keyPic = await P.evaluate(() => { const pic = document.querySelector('#views-key .views-keyic svg'); return pic ? pic.outerHTML.length : 0; });
      if (s.chart !== id || key !== id || !keyPic) bad.push(id + ': ' + JSON.stringify({ chart: s.chart, key, keyPic }));
      if (!new RegExp('(?:^|&)chart=' + id + '(?:&|$)').test(s.address) || /reach=|pull=/.test(s.address)) bad.push(id + ': the address ' + s.address.slice(0, 120));
      if (!s.param || Math.abs(s.param.v - startOf(id, '*642')) > 1e-9 || s.param.v !== s.param.start) bad.push(id + ': its own number ' + JSON.stringify(s.param));
    }
    // (the short list, by a press: its three and the one in front, ticked)
    await P.click('#views-key');
    await waitFrames(P, 8);
    const l = await P.evaluate(() => { const v = window.orbiflow.views(); return { open: v.open, rows: v.rows.map((r) => [r.id, r.on, r.pic, r.name]) }; });
    if (!l.open || JSON.stringify(l.rows) !== JSON.stringify([['disc', false, true, 'Poincaré disc'], ['log', false, true, 'Log-radial disc'], ['band', false, true, 'Band'], ['soft', true, true, 'Soft disc']])) bad.push('the list: ' + JSON.stringify(l));
    await P.click('#views-rows .views-row[data-view="disc"]');
    await rest(P).catch(() => {});
    const l2 = await P.evaluate(() => window.orbiflow.views().rows.map((r) => r.id));
    if ((await state(P)).chart !== 'disc' || JSON.stringify(l2) !== JSON.stringify(['disc', 'log', 'band'])) bad.push('chosen away from, the list is ' + JSON.stringify(l2));
    await ctx.close();
    ok(bad.length === 0, 'under the Jets the long list has the short one\'s three views, Klein\'s disc and the other radial ones, each with its drawing and each in its place whichever is in front; each chosen comes in front with its drawing on the key, chart= in the address and the number that its surface gives it, which the address does not name; the short list has the one in front as a fourth line while it is there', bad.join('; '));
  }

  // 2. Where things are drawn. The marks: a point rho from the middle stands at the radius R f(rho). The print: the
  //    same picture at the same points of the plane as Poincare's disc has (the Jets held still; the view zoomed until
  //    its middle is as large as the disc's, so that a pixel there is the same piece of the plane in both). The Jets,
  //    whose painter turns a pixel into its point, the strands painter's prints, laid out vertex by vertex, and since
  //    Sun 27 Dec 2026 the scrolls' painter and the woven bands'. (His notes of 20 Dec, 11:24, and of 22 Dec, 11:56: the
  //    log-radial disc is in his short list of views, the Clocks and the Weave in that of prints.)
  const drawnBad = [], drawnTold = [];
  // (the figures, Commas and Pinwheels, are drawn there too, by the same projection; in Poincaré's disc they are the
  //  pane's, another painter with its own ground, so that this comparison has nothing to set them beside)
  // (the Quotient's tiles on 3333, where the tiles round the middle differ in colour: on ∗642 they are all of one)
  const SHOWN = [['jets', '*642'], ['jets', '3333'], ['pebbles', '*642'], ['pebbles', '3333'], ['quotient', '3333'], ['chain', '*642'],
    ['scrolls', '*642'], ['scrolls', '3333'], ['scrolls', 'oooooo'], ['clocks', '3333'], ['weave', '*642'], ['weave', '3333']];
  for (const [print, sig] of SHOWN) {
    const { ctx, page: P } = await openBare(desk, 'k=' + encodeURIComponent(sig) + '&print=' + print + '&marks=' + (print === 'jets' ? 1 : 0));
    await rest(P).catch(() => {});
    if (print === 'jets') await P.waitForTimeout(2500);             // (the ink spreads)
    if (print === 'jets' || print === 'clocks') await P.evaluate(() => window.orbiflow.setPrintPaused(true));
    await waitFrames(P, 8);
    // (points of the plane where the disc's picture is lit: from a grid near the middle. The page's own copy of the scrolls, which leave the ground bare, lies on white: there, where it is inked)
    const cand = [];
    for (let i = 0; i < 13; i++) for (let j = 0; j < 18; j++) cand.push(at(0.12 + 0.07 * i, 0.31 + (j * 2 * Math.PI) / 18));
    const inDisc = await inkAt(P, cand);
    const lit = cand.map((q, i) => [q, inDisc[i]]).filter(([, c]) => c && c[0] + c[1] + c[2] > 150 && Math.min(...c) < 245);
    if (lit.length < 12) { drawnBad.push(`${print} ${sig}: only ${lit.length} lit points in the disc`); await ctx.close(); continue; }
    const qs = lit.map(([q]) => q), want = lit.map(([, c]) => c);
    const off = (a, b) => (a && b ? (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3 : 255);
    // (and other points, each farther out by a part and turned a little round: another piece of the picture, which
    //  must not pass. Turned alone they would fall on tiles of the same colour too often: these pictures are rings
    //  of like tiles round the middle. The scrolls are all of one ink, and on ∗642 half a radian round stands the next: so
    //  the first way of these by which the disc's own picture is another at two points in five.)
    let other = null;
    for (const [far, round] of [[1.6, 0.5], [1.3, 0.26], [1.45, 0.17], [1.2, 0.35]]) {
      other = qs.map((q) => at(Math.acosh(q[2]) * far, Math.atan2(q[1], q[0]) + round));
      const there = await inkAt(P, other);
      if (there.filter((c, i) => off(c, want[i]) < 42).length < 0.6 * qs.length) break;
    }
    for (const id of RADIAL) {
      await P.evaluate((id) => window.orbiflow.setChart(id), id);
      await rest(P).catch(() => {});
      if ((await state(P)).chart !== id) { drawnBad.push(`${print} ${sig}: no ${id}`); continue; }
      // (the view's number on this surface: the page's, which must be the rule's)
      const a = startOf(id, sig), has = ((await state(P)).param || {}).v;
      if (!(Math.abs(has - a) < 1e-9)) { drawnBad.push(`${print} ${sig} ${id}: opens at ${has}, the rule says ${a}`); continue; }
      // (the marks)
      if (print === 'jets') {
        const pn = await pointsNow(P);
        let worst = 0, n = 0;
        for (const [, rho, x, y] of pn.pts) { if (rho > a * 0.95 && id !== 'soft') continue; if (rho > 5) continue; worst = Math.max(worst, Math.abs(Math.hypot(x, y) - pn.R * profile[id](rho, a))); n++; }
        if (!(n >= 6 && worst < 0.01)) drawnBad.push(`${sig} ${id}: ${n} of the pattern's points, the worst ${worst.toFixed(3)} px off its radius`);
      }
      // (the picture: the middle as large as the disc's is at zoom 1, where it has R / 2 px to the unit)
      const f0 = { equi: 1 / a, log: 1 / Math.log1p(a), area: 1 / (2 * Math.sinh(a / 2)), soft: 1 / (2 * a) }[id];
      await P.evaluate((z) => window.orbiflow.setZoom(z), 0.5 / f0);
      await rest(P).catch(() => {});
      await waitFrames(P, 6);
      const got = await inkAt(P, qs);
      const turned = await inkAt(P, other);
      const same = got.filter((c, i) => off(c, want[i]) < 42).length / qs.length, wrong = turned.filter((c, i) => off(c, want[i]) < 42).length / qs.length;
      // (a thin strand's edge falls on other pixels in another view: the strands of Voronoi and the figures agree less than a filled picture)
      const least = print === 'chain' ? 0.6 : 0.8;
      if (!(same >= least && wrong <= same - 0.25)) drawnBad.push(`${print} ${sig} ${id}: ${(100 * same).toFixed(0)} % of ${qs.length} lit points have the disc's picture (and ${(100 * wrong).toFixed(0)} % of the points farther out and round)`);
      drawnTold.push(`${print} ${sig} ${id} ${(100 * same).toFixed(0)}/${(100 * wrong).toFixed(0)}`);
      await P.evaluate(() => { window.orbiflow.setZoom(1); window.orbiflow.setChart('disc'); });
      await rest(P).catch(() => {});
    }
    await ctx.close();
  }
  ok(drawnBad.length === 0 && drawnTold.length === 4 * SHOWN.length,
    'in each radial view the pattern\'s points stand at the radius its profile gives them, and the picture is the one Poincaré\'s disc has at the same points of the plane (not the one farther out and round): the Jets\' ink, the Pebbles, the Quotient\'s tiles, Voronoi, the Scrolls, the Clocks and the Weave',
    drawnBad.length ? drawnBad.join(' | ') : '(% of lit points alike / of other points: ' + drawnTold.join(', ') + ')');

  // 3. The hand: a drag slides the picture as if it held the middle, wherever it begins; a zoom ends at 8; the view's
  //    own number moves the rim. A mouse on the laptop, a finger on the phone and the iPad.
  const handBad = [], handTold = [];
  for (const [devId, id] of [['laptop', 'equi'], ['laptop', 'area'], ['pixel-10', 'equi'], ['ipad-chrome', 'soft'], ['laptop', 'log']]) {
    const opts = contextOf(pickDevices(devId)[0]), touch = !!opts.hasTouch;
    const { ctx, page: P } = await openBare(opts, 'k=*642&print=jets&marks=1&chart=' + id);
    await rest(P).catch(() => {});
    const c2 = await P.locator('#c2').boundingBox();
    const p0 = await pointsNow(P);
    const home = p0.pts.find(([l, rho]) => rho < 1e-6);                         // (∗642 opens with a corner at the middle)
    if (!home) { handBad.push(`${devId} ${id}: no point at the middle`); await ctx.close(); continue; }
    // (the hand comes down far from the middle, 0.6 of the way to the rim, and goes 60 px right and 24 down)
    const x0 = c2.x + p0.mid[0] - 0.6 * p0.R * 0.8, y0 = c2.y + p0.mid[1] + 0.6 * p0.R * 0.6, dx = 60, dy = 24;
    if (touch) {
      const cdp = await ctx.newCDPSession(P);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
      for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (dx * i) / 12, y: y0 + (dy * i) / 12, id: 1 }] }); await P.waitForTimeout(24); }
      await P.waitForTimeout(260);                                              // (held still: no fling)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await cdp.detach();
    } else {
      await P.mouse.move(x0, y0);
      await P.mouse.down();
      for (let i = 1; i <= 12; i++) { await P.mouse.move(x0 + (dx * i) / 12, y0 + (dy * i) / 12); await P.waitForTimeout(24); }
      await P.waitForTimeout(260);
      await P.mouse.up();
    }
    await rest(P).catch(() => {});
    const p1 = await pointsNow(P);
    // (the picture slid as the hand went, at the middle's scale: the corner that stood at the middle is now as far
    //  from it as the hand went px, over R f'(0) px to the unit, and is drawn at the radius the view gives that far:
    //  the hand's own way in the equidistant disc, a little short of it where the view draws farther things smaller)
    const a0 = startOf(id, '*642'), f0 = { equi: 1 / a0, log: 1 / Math.log1p(a0), area: 1 / (2 * Math.sinh(a0 / 2)), soft: 1 / (2 * a0) }[id];
    const went = Math.hypot(dx, dy), drawn = p1.R * profile[id](went / (p1.R * f0), a0);
    const ex = (dx / went) * drawn, ey = (dy / went) * drawn;
    let best = Infinity;
    for (const [l, , x, y] of p1.pts) if (l === home[0]) best = Math.min(best, Math.hypot(x - ex, y - ey));
    // (a zoom asked past the end stops at 8; Poincare's disc goes on)
    await P.evaluate(() => window.orbiflow.setZoom(40));
    await rest(P).catch(() => {});
    const z = (await state(P)).zoom;
    await P.evaluate(() => window.orbiflow.setZoom(1));
    await rest(P).catch(() => {});
    handTold.push(`${devId} ${id}: ${best.toFixed(1)} px`);
    // (a touch's first px go to telling a drag from a tap: the slide may fall that short)
    if (!(best < (touch ? 9 : 3) && Math.abs(z - 8) < 1e-9)) handBad.push(`${devId} ${id}: the middle's corner is ${best.toFixed(1)} px from where the hand went; a zoom to 40 stands at ${z}`);
    await ctx.close();
  }
  ok(handBad.length === 0 && handTold.length === 5,
    'a drag that begins far from the middle slides the picture by what the hand went at the middle\'s scale: the middle\'s own point stands where the view draws a point that far off (a mouse, a finger on the phone and on the iPad); and a zoom ends at 8',
    handBad.length ? handBad.join(' | ') : '(' + handTold.join(', ') + ')');

  // 4. The view's own number, where an address gives it another than the surface does: the picture goes by it, and the page's address keeps it.
  {
    const B = await openBare(desk, 'k=*642&print=jets&marks=1&chart=equi&reach=4');
    await rest(B.page).catch(() => {});
    const s = await state(B.page), p = await pointsNow(B.page);
    let worst = 0, n = 0;
    for (const [, rho, x, y] of p.pts) { if (rho > 3.8) continue; worst = Math.max(worst, Math.abs(Math.hypot(x, y) - p.R * (rho / 4))); n++; }
    await B.ctx.close();
    // (and one that is out of the view's range is held to it: the soft disc's pull, 1 to 4)
    const C = await openBare(desk, 'k=*642&print=jets&chart=soft&pull=40');
    await rest(C.page).catch(() => {});
    const c3 = await state(C.page);
    await C.ctx.close();
    ok(n >= 6 && worst < 0.01 && s.chart === 'equi' && Math.abs(s.param.v - 4) < 1e-9 && /(?:^|&)reach=4(?:&|$)/.test(s.address) && c3.param.v === 4 && /(?:^|&)pull=4(?:&|$)/.test(c3.address),
      'an address with reach=4 opens the equidistant disc out to 4, and the page\'s own says so; a number out of range is held to the view\'s (pull=40 is 4)',
      JSON.stringify({ worst, n, address: s.address.slice(-70), param: s.param, pull: c3.param }));
  }

  // 5. Every print is drawn in them: a link opens one there, and one that is chosen in such a view keeps it. (Draw on 19 Dec 2026, the Clocks on the 20th and the Scrolls on the 22nd, each taken in the
  //    log-radial disc, threw him back into Poincaré's, until Sun 27 Dec. A print that comes without them has the four gray, "Not with this print": page-charts.js, whyNotView, and test/views-list-forms.test.js.)
  {
    const bad = [], KEEP = ['jets', 'fields', 'clocks', 'weave', 'quotient', 'pebbles', 'draw', 'waves', 'kagome', 'scrolls'];
    const { ctx, page: P } = await openBare(desk, 'k=3333&print=scrolls&chart=log');
    await rest(P).catch(() => {});
    const s0 = await state(P);
    for (const print of KEEP) {
      await P.evaluate((p) => window.orbiflow.setPrint(p), print);
      await rest(P).catch(() => {});
      const s1 = await state(P), lit = await P.evaluate(() => { const sh = window.orbiflow.shot(); let n = 0; for (let i = 0; i < sh.data.length; i += 4 * 97) if (sh.data[i] + sh.data[i + 1] + sh.data[i + 2] > 150) n++; return n / (sh.data.length / (4 * 97)); });
      if (s1.print !== print || s1.chart !== 'log' || !/chart=log/.test(s1.address)) bad.push('the ' + print + ' chosen in the log-radial disc: ' + JSON.stringify({ print: s1.print, chart: s1.chart }));
      if (!(lit > 0.004)) bad.push(`the ${print}: ${(100 * lit).toFixed(1)} % of the picture is lit`);
    }
    const l = await held(P);
    await ctx.close();
    ok(bad.length === 0 && s0.chart === 'log' && s0.print === 'scrolls' && l.whole && !l.gray.length,
      'a link opens the Scrolls in the log-radial disc, every other print that is chosen there keeps the view and is drawn in it, Draw, the Waves and the Ripples among them, and no view of the list is gray',
      bad.length ? bad.join('; ') : `(${KEEP.join(', ')})`);
  }

  // 6. A surface with large tiles, the case he named: the tile at the middle is drawn back from the rim.
  {
    const { ctx, page: P } = await openBare(desk, 'k=oooooo&print=jets&marks=1');
    await rest(P).catch(() => {});
    const told = [];
    let good = true, inDisc = NaN;
    for (const id of ['disc', ...RADIAL]) {
      await P.evaluate((id) => window.orbiflow.setChart(id), id);
      await rest(P).catch(() => {});
      // (how far out the middle tile's own lines come nearest: the line of the scene that comes nearest the middle)
      const near = await P.evaluate(() => {
        const D = window.orbiflow.disc, sc = window.orbiflow.scene() || {}, mid = D.toScreen([0, 0, 1]);
        let best = Infinity;
        for (const l of sc.lines || []) {
          if (!l.n) continue;
          const d = Math.asinh(Math.abs(l.n[2]) / Math.sqrt(Math.max(1e-12, l.n[0] * l.n[0] + l.n[1] * l.n[1] - l.n[2] * l.n[2])));
          if (d < best) best = d;
        }
        if (!Number.isFinite(best)) return null;
        const at = D.toScreen([Math.sinh(best), 0, Math.cosh(best)]);
        return { rho: best, r: at ? (at[0] - mid[0]) / D.Rpx() : null, lines: (sc.lines || []).length };
      });
      told.push(id + ' ' + (near && near.r !== null ? near.r.toFixed(2) : 'none'));
      if (!near || near.r === null || !(near.lines > 0)) good = false;
      else if (id === 'disc') { inDisc = near.r; if (!(near.r > 0.85)) good = false; }
      else if (!(near.r < inDisc - 0.2)) good = false;
      // (his figure: "a tile of radius ρ=3.3 occupies ~40% of the disc instead of 93%")
      if (id === 'equi' && near && !(Math.abs(near.r - 0.4) < 0.06)) good = false;
    }
    await ctx.close();
    ok(good, 'oooooo, the surface he named: the nearest line of its tiling stands more than 0.85 of the way to the rim in Poincaré\'s disc, each radial view draws it at least a fifth of the radius nearer the middle, and the equidistant disc opens with it at about 0.4 of the radius, his figure', '(' + told.join(', ') + ')');
  }

  // 7. The number a view opens with is the surface's: far out for large tiles, near for small ones, and the address names
  //    none. An address's own lasts for as long as its surface does, through that one's sliders, and goes with it: nothing on
  //    the page could put it back. (The view's card had a slider for it from Sat 19 to Mon 28 Dec 2026.)
  {
    const bad = [], told = [];
    const numberOf = async (P) => ((await state(P)).param || {}).v;
    for (const sig of ['*642', '3333', 'oooooo']) {
      for (const id of RADIAL) {
        const { ctx, page: P } = await openBare(desk, 'k=' + encodeURIComponent(sig) + '&print=pebbles&chart=' + id);
        await rest(P).catch(() => {});
        const s = await state(P), v = await numberOf(P), want = startOf(id, sig);
        if (s.chart !== id || !(Math.abs(v - want) < 1e-9) || /reach=|pull=/.test(s.address)) bad.push(`${sig} ${id}: opens at ${v} (the rule: ${want}), ${s.address.slice(-50)}`);
        if (id === 'equi') told.push(`${sig} ${v}`);
        await ctx.close();
      }
    }
    // (large tiles open farther out than small ones, in every view)
    for (const id of RADIAL) if (!(startOf(id, 'oooooo') > startOf(id, '3333') - 1e-9 && startOf(id, '3333') >= startOf(id, '*642') && startOf(id, 'oooooo') > startOf(id, '*642'))) bad.push(id + ': the rule does not open large tiles farther out');
    const { ctx, page: P } = await openBare(desk, 'k=oooooo&print=pebbles&chart=equi&reach=5');
    await rest(P).catch(() => {});
    /** Another surface, by its name typed into the signature's field: no link, so nothing is asked of the view. */
    const typeSig = async (sig) => {
      await P.fill('#custom-in', sig);
      await P.press('#custom-in', 'Enter');
      await rest(P).catch(() => {});
      await P.waitForTimeout(350);
    };
    const sLent = await state(P), vLent = await numberOf(P);
    if (!(Math.abs(vLent - 5) < 1e-9) || !/(?:^|&)reach=5(?:&|$)/.test(sLent.address)) bad.push(`an address's 5 on oooooo: ${vLent}, ${sLent.address.slice(-50)}`);
    // (one of the surface's own sliders moved leaves it)
    const slid = await P.evaluate(() => {
      const el = document.querySelector('#cards input[type="range"]');
      if (!el) return null;
      const v = Number(el.value), lo = Number(el.min), hi = Number(el.max), to = hi - v > v - lo ? v + (hi - v) * 0.25 : v - (v - lo) * 0.25;
      el.value = String(to);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return [v, Number(el.value)];
    });
    await rest(P).catch(() => {});
    await P.waitForTimeout(300);
    const vSlid = await numberOf(P), sSlid = await state(P);
    if (!slid || !(Math.abs(slid[1] - slid[0]) > 1e-6) || !(Math.abs(vSlid - 5) < 1e-9) || sSlid.chart !== 'equi') bad.push(`one of oooooo's sliders moved (${JSON.stringify(slid)}): the reach is ${vSlid}, the view ${sSlid.chart}`);
    // (another surface typed, and the first one again: each opens by its own tile, and stays in the view)
    for (const sig of ['*642', 'oooooo']) {
      await typeSig(sig);
      const v = await numberOf(P), s = await state(P);
      if (s.chart !== 'equi' || !s.address.replace('∗', '*').includes(sig) || !(Math.abs(v - startOf('equi', sig)) < 1e-9) || /reach=/.test(s.address)) bad.push(`${sig} typed after it: ${v} (its own is ${startOf('equi', sig)}), ${s.address.slice(-60)}`);
    }
    // (a link with a number, and the same without one)
    for (const [more, want] of [['&reach=4', 4], ['', startOf('equi', '3333')]]) {
      await P.evaluate((m) => { window.location.hash = '#k=3333&print=pebbles&chart=equi' + m; }, more);
      await rest(P).catch(() => {});
      await P.waitForTimeout(300);
      const v = await numberOf(P), s = await state(P);
      if (s.chart !== 'equi' || !(Math.abs(v - want) < 1e-9) || /reach=/.test(s.address) !== !!more) bad.push(`a link to 3333${more || ' with no number'}: ${v}, ${s.address.slice(-60)}`);
    }
    await ctx.close();
    ok(bad.length === 0,
      'each view opens with the number its surface\'s tile gives it, in the four views on ∗642, 3333 and oooooo (the equidistant disc at 2, 2.75 and 7.7: large tiles far out, small ones near), and the address names no number; one that an address gives lasts through the surface\'s own sliders, and the next surface typed in opens by its own tile, as does a link that names none',
      bad.length ? bad.join(' | ') : '(the equidistant disc opens at: ' + told.join(', ') + ')');
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
