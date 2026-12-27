import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// The radial views of the hyperbolic plane (src/radial-chart.js). His typed ask of Sat 19 Dec 2026:
//   "I want to experiment with views which make it easier to visualize orbifolds, with the central tile taking excessive
//    space, such as oooooo, so maybe Azimuthal equidistant / log-radial disc ... Hyperbolic equal-area disc ... Soft
//    radial pullback ... Give me an option to select some of those."
// The class: each of the four views, on surfaces with small tiles and with large ones, for what the Jets, the marks,
// the strands painter's prints, the Scrolls, the Clocks and the Weave draw, the number each view opens with on each
// surface, what a hand does, what the address keeps, and what the one print that is not drawn in them yet does instead.
const RADIAL = ['equi', 'log', 'area', 'soft'];
const NAMES = { equi: 'Equidistant disc', log: 'Log-radial disc', area: 'Equal-area disc', soft: 'Soft disc' };
/** r = f(rho) of each view, with its number a, as radial-chart.js has it: the check's own copy, from his words. */
const profile = { equi: (rho, a) => rho / a, log: (rho, a) => Math.log1p(rho) / Math.log1p(a), area: (rho, a) => Math.sinh(rho / 2) / Math.sinh(a / 2), soft: (rho, a) => Math.tanh(rho / (2 * a)) };
/**
 * The number each view opens with, by the surface's tile: the check's own copy of the rule (radial-chart.js, radialStart),
 * from his figure for the equidistant disc: "a tile of radius ρ=3.3 occupies ~40% of the disc instead of 93%". The tile
 * is the disc of its area, of radius rho: its edge at 0.4 of the radius in the equidistant disc, the same reach in the
 * log-radial one, the edge at 0.55 in the soft one (which opens at 1.5 at least: at 1 it is Poincaré's), a dozen
 * tiles' area in the equal-area disc; held to the slider's range and step.
 */
const TILE = { '*642': Math.PI / 12, 3333: (4 * Math.PI) / 3, oooooo: 20 * Math.PI };
const RANGE = { equi: [2, 9], log: [2, 12], area: [2, 8], soft: [1, 4] };
const startOf = (id, sig) => {
  const area = TILE[sig], rho = Math.acosh(1 + area / (2 * Math.PI));
  const a = id === 'equi' || id === 'log' ? rho / 0.4 : id === 'area' ? 2 * Math.asinh(Math.sqrt((12 * area) / (4 * Math.PI))) : Math.max(1.5, rho / (2 * Math.atanh(0.55)));
  return Math.max(RANGE[id][0], Math.min(RANGE[id][1], Math.round(a / 0.05) * 0.05));
};
const state = (P) => P.evaluate(() => { const s = window.orbiflow.state(); return { chart: s.chart, zoom: s.zoom, print: s.print, address: s.address, kind: s.kind, param: s.chartParam }; });
const card = (P) => P.evaluate(() => window.orbiflow.viewCard.state());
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

section('his ask of Sat 19 Dec 2026: the four radial views (equidistant, log-radial, equal-area, soft) are in the view\'s card, draw the Jets and the marks where their profiles say, and are held by the hand, the address and the list', async () => {
  const err0 = errors.length;
  const desk = contextOf(pickDevices('laptop')[0]);

  // 1. Chosen from the card: the view, its name, its drawing on the key, the list's fourth line, the address, a reload.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=jets');
    await rest(P).catch(() => {});
    const bad = [];
    await P.click('#views-key', { button: 'right' });
    await waitFrames(P, 6);
    const c0 = await card(P);
    if (JSON.stringify(c0.views.map((v) => v.id)) !== JSON.stringify(['disc', 'log', 'band', 'klein', 'equi', 'area', 'soft']) || !c0.views.every((v) => v.pic && !v.why) || c0.param) bad.push('the card: ' + JSON.stringify({ views: c0.views, param: c0.param }));
    const oneRow = await P.evaluate(() => { const b = [...document.querySelectorAll('#view-views .view-opt')].map((e) => Math.round(e.getBoundingClientRect().top)); return new Set(b).size; });
    if (oneRow !== 1) bad.push('the seven views stand in ' + oneRow + ' rows');
    for (const id of RADIAL) {
      await P.click('#view-views .view-opt[data-view="' + id + '"]');
      await rest(P).catch(() => {});
      await P.waitForTimeout(200);
      const s = await state(P), c = await card(P);
      const key = await P.evaluate(() => { const k = document.getElementById('chart-btn'); return k ? k.dataset.chart : ''; });
      const keyPic = await P.evaluate((id) => { const pic = document.querySelector('#views-key .views-keyic svg, #views-key svg.views-pic'); return pic ? pic.outerHTML.length : 0; }, id);
      if (s.chart !== id || c.now !== id || c.nowName !== NAMES[id] || key !== id || !keyPic) bad.push(id + ': ' + JSON.stringify({ chart: s.chart, now: c.now, name: c.nowName, key, keyPic }));
      // (each view keeps its place in the card, whichever is in front: a hand that goes through them finds each where it was)
      if (JSON.stringify(c.views.map((v) => v.id)) !== JSON.stringify(['disc', 'log', 'band', 'klein', 'equi', 'area', 'soft'])) bad.push(id + ' in front: the card\'s views stand as ' + c.views.map((v) => v.id).join(' '));
      if (!new RegExp('(?:^|&)chart=' + id + '(?:&|$)').test(s.address) || /reach=|pull=/.test(s.address)) bad.push(id + ': the address ' + s.address.slice(0, 120));
      const want = { name: id === 'soft' ? 'Pull' : 'Reach', v: startOf(id, '*642') };
      if (!c.param || c.param.name !== want.name || Math.abs(c.param.v - want.v) > 1e-9 || !(c.param.min <= want.v && want.v < c.param.max) || c.param.min !== RANGE[id][0] || c.param.max !== RANGE[id][1] || !c.turnShown) bad.push(id + ': its own number ' + JSON.stringify(c.param));
      if (!/Zoom/.test(c.words) || !new RegExp(want.name).test(c.words) || /[.!?](\s|$)/.test(c.words)) bad.push(id + ': the card\'s words: ' + c.words);
    }
    // (the list, by a press: its three and the one in front, ticked)
    await P.click('#views-key');
    await waitFrames(P, 8);
    const l = await P.evaluate(() => { const v = window.orbiflow.views(); return { open: v.open, rows: v.rows.map((r) => [r.id, r.on, r.pic, r.name]) }; });
    if (!l.open || JSON.stringify(l.rows) !== JSON.stringify([['disc', false, true, 'Poincaré disc'], ['log', false, true, 'Log-radial disc'], ['band', false, true, 'Band'], ['soft', true, true, 'Soft disc']])) bad.push('the list: ' + JSON.stringify(l));
    await P.click('#views-rows .views-row[data-view="disc"]');
    await rest(P).catch(() => {});
    const l2 = await P.evaluate(() => window.orbiflow.views().rows.map((r) => r.id));
    if ((await state(P)).chart !== 'disc' || JSON.stringify(l2) !== JSON.stringify(['disc', 'log', 'band'])) bad.push('chosen away from, the list is ' + JSON.stringify(l2));
    await ctx.close();
    ok(bad.length === 0, 'under the Jets the card has the list\'s three views and the four radial ones in one row, each with its drawing and each in its place whichever is in front; each chosen comes in front with its name, its drawing on the key, chart= in the address and its own number (Reach, or the soft disc\'s Pull); the list has the one in front as a fourth line while it is there', bad.join('; '));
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
    ['scrolls', '*642'], ['scrolls', '3333'], ['scrolls', 'oooooo'], ['clocks', '3333'], ['weave', '3333'], ['weave', 'oooooo']];
  for (const [print, sig] of SHOWN) {
    const { ctx, page: P } = await openBare(desk, 'k=' + encodeURIComponent(sig) + '&print=' + print + '&marks=' + (print === 'jets' ? 1 : 0));
    await rest(P).catch(() => {});
    if (print === 'jets') await P.waitForTimeout(2500);             // (the ink spreads)
    if (print === 'jets' || print === 'clocks') await P.evaluate(() => window.orbiflow.setPrintPaused(true));
    await waitFrames(P, 8);
    // (points of the plane where the disc's picture is lit: from a grid near the middle)
    const cand = [];
    for (let i = 0; i < 13; i++) for (let j = 0; j < 18; j++) cand.push(at(0.12 + 0.07 * i, 0.31 + (j * 2 * Math.PI) / 18));
    const inDisc = await inkAt(P, cand);
    const lit = cand.map((q, i) => [q, inDisc[i]]).filter(([, c]) => c && c[0] + c[1] + c[2] > 150);
    if (lit.length < 12) { drawnBad.push(`${print} ${sig}: only ${lit.length} lit points in the disc`); await ctx.close(); continue; }
    const qs = lit.map(([q]) => q), want = lit.map(([, c]) => c);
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
      // (and other points, each 1.6 times as far out and half a radian round: another piece of the picture, which
      //  must not pass. Turned alone they would fall on tiles of the same colour too often: these pictures are rings
      //  of like tiles round the middle.)
      const turned = await inkAt(P, qs.map((q) => {
        const rho = Math.acosh(q[2]) * 1.6, th = Math.atan2(q[1], q[0]) + 0.5;
        return [Math.sinh(rho) * Math.cos(th), Math.sinh(rho) * Math.sin(th), Math.cosh(rho)];
      }));
      const off = (a, b) => (a && b ? (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / 3 : 255);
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
    'in each radial view the pattern\'s points stand at the radius its profile gives them, and the picture is the one Poincaré\'s disc has at the same points of the plane (not the one farther out and round): the Jets\' ink, the Pebbles, the Quotient\'s tiles and Voronoi',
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

  // 4. The view's own number: the card's slider moves the rim's reach, the address keeps it, and a link opens with it.
  {
    const { ctx, page: P } = await openBare(desk, 'k=*642&print=jets&marks=1&chart=equi');
    await rest(P).catch(() => {});
    await P.click('#views-key', { button: 'right' });
    await waitFrames(P, 6);
    const before = await pointsNow(P);
    await P.evaluate(() => { const el = document.getElementById('view-param'); el.value = '4'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await rest(P).catch(() => {});
    await P.waitForTimeout(350);
    const after = await pointsNow(P), s = await state(P), c = await card(P);
    let worst = 0, n = 0;
    for (const [, rho, x, y] of after.pts) { if (rho > 3.8) continue; worst = Math.max(worst, Math.abs(Math.hypot(x, y) - after.R * (rho / 4))); n++; }
    const link = s.address;
    await ctx.close();
    const B = await openBare(desk, link);
    await rest(B.page).catch(() => {});
    const s2 = await state(B.page), p2 = await pointsNow(B.page);
    let worst2 = 0;
    for (const [, rho, x, y] of p2.pts) { if (rho > 3.8) continue; worst2 = Math.max(worst2, Math.abs(Math.hypot(x, y) - p2.R * (rho / 4))); }
    // (and a link whose number is out of the view's range is held to it: the soft disc's pull, 1 to 4)
    await B.ctx.close();
    const C = await openBare(desk, 'k=*642&print=jets&chart=soft&pull=40');
    await rest(C.page).catch(() => {});
    await C.page.click('#views-key', { button: 'right' });
    await waitFrames(C.page, 6);
    const c3 = await card(C.page);
    await C.ctx.close();
    ok(n >= 6 && worst < 0.01 && /(?:^|&)reach=4(?:&|$)/.test(s.address) && c.param && Math.abs(c.param.v - 4) < 1e-9 && c.param.text === '4' && before.pts.length > 0
      && s2.chart === 'equi' && /(?:^|&)reach=4(?:&|$)/.test(s2.address) && worst2 < 0.01 && c3.param && c3.param.name === 'Pull' && c3.param.v === 4,
      'the card\'s Reach at 4 draws the equidistant disc out to 4, the address says reach=4, and the link opens the same picture; a link\'s number out of range is held to the view\'s (pull=40 is 4)',
      JSON.stringify({ worst, n, address: s.address.slice(-70), param: c.param, anew: [s2.chart, worst2], pull: c3.param }));
  }

  // 5. The one print a radial view does not draw yet, Draw: a link opens Poincare's disc; the card's four are gray and say
  //    why; and chosen in a radial view it brings the disc. The others keep the view, by a link and by the list. (His Clocks
  //    of 20 Dec 2026 and his Scrolls of 22 Dec, each taken in the log-radial disc, brought the disc too, until Sun 27 Dec)
  {
    const bad = [];
    const A = await openBare(desk, 'k=*642&print=draw&chart=equi');
    await rest(A.page).catch(() => {});
    const sa = await state(A.page);
    const keyA = await A.page.evaluate(() => document.getElementById('chart-btn').dataset.chart);
    if (sa.chart !== 'disc' || /chart=/.test(sa.address) || keyA !== 'disc') bad.push('a link to Draw in the equidistant disc: ' + JSON.stringify({ chart: sa.chart, key: keyA, address: sa.address.slice(-60) }));
    await A.page.click('#views-key', { button: 'right' });
    await waitFrames(A.page, 6);
    const ca = await card(A.page);
    if (!RADIAL.every((id) => (ca.views.find((v) => v.id === id) || {}).why === 'Not with this print') || ca.views.filter((v) => v.why).length !== 4) bad.push('the card under Draw: ' + JSON.stringify(ca.views));
    const b = await A.page.locator('#view-views .view-opt[data-view="log"]').boundingBox();
    await A.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await A.page.waitForTimeout(250);
    const said = await A.page.evaluate(() => [...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && (e.textContent || '').trim() === 'Not with this print' && e.getBoundingClientRect().width > 0));
    if ((await state(A.page)).chart !== 'disc' || !said) bad.push('a press on a gray view: ' + JSON.stringify({ chart: (await state(A.page)).chart, said }));
    await A.ctx.close();
    const B = await openBare(desk, 'k=*642&print=scrolls&chart=log');
    await rest(B.page).catch(() => {});
    const s0 = await state(B.page);
    for (const print of ['jets', 'clocks', 'weave', 'waves', 'scrolls', 'draw']) {
      await B.page.evaluate((p) => window.orbiflow.setPrint(p), print);
      await rest(B.page).catch(() => {});
      const s1 = await state(B.page), want = print === 'draw' ? 'disc' : 'log';
      if (s1.print !== print || s1.chart !== want || /chart=log/.test(s1.address) !== (want === 'log')) bad.push('the ' + print + ' chosen in the log-radial disc: ' + JSON.stringify({ print: s1.print, chart: s1.chart }));
    }
    await B.ctx.close();
    ok(bad.length === 0 && s0.chart === 'log' && s0.print === 'scrolls',
      'the Scrolls open in the log-radial disc by a link, and the Jets, the Clocks, the Weave and the Ripples chosen there keep it. Draw, which a radial view does not draw yet: a link that names both opens Poincaré\'s disc, the card\'s four radial views are gray and a press on one says "Not with this print" and changes nothing, and Draw chosen in a radial view brings the disc',
      bad.length ? bad.join('; ') : JSON.stringify({ chart: s0.chart, print: s0.print }));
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

  // 7. The number a view opens with is the surface's: far out for large tiles, near for small ones; the address names
  //    none until a hand sets one. A hand's number is his: it lasts through the surface's own sliders and through a
  //    change of surface (principle 5; and two surfaces are compared at one reach), until the hand puts the slider
  //    back on the surface's own, where it comes to rest. A link says what it means: its number, or the surface's.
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
    const { ctx, page: P } = await openBare(desk, 'k=oooooo&print=pebbles&chart=equi');
    await rest(P).catch(() => {});
    const slide = async (v) => {
      await P.click('#views-key', { button: 'right' });
      await waitFrames(P, 6);
      await P.evaluate((v) => { const el = document.getElementById('view-param'); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
      await rest(P).catch(() => {});
      await P.waitForTimeout(350);
      await P.evaluate(() => window.orbiflow.viewCard.close());
    };
    /** Another surface, by its name typed into the signature's field: no link, so nothing is asked of the view. */
    const typeSig = async (sig) => {
      await P.fill('#custom-in', sig);
      await P.press('#custom-in', 'Enter');
      await rest(P).catch(() => {});
      await P.waitForTimeout(350);
    };
    // (a hand's 5 on oooooo: the address names it)
    await slide(5);
    const sHand = await state(P), vHand = await numberOf(P);
    if (!(Math.abs(vHand - 5) < 1e-9) || !/(?:^|&)reach=5(?:&|$)/.test(sHand.address)) bad.push(`a hand's 5 on oooooo: ${vHand}, ${sHand.address.slice(-50)}`);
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
    // (another surface chosen: the hand's 5 is kept there, and named in its address)
    await typeSig('*642');
    const vKept = await numberOf(P), sKept = await state(P);
    if (sKept.chart !== 'equi' || !/642/.test(sKept.address) || !(Math.abs(vKept - 5) < 1e-9) || !/(?:^|&)reach=5(?:&|$)/.test(sKept.address) || !(Math.abs(sKept.param.start - startOf('equi', '*642')) < 1e-9)) bad.push(`∗642 typed after it: the reach is ${vKept} (its own would be ${sKept.param && sKept.param.start}), ${sKept.address.slice(-60)}`);
    // (the slider put back near ∗642's own comes to rest on it: the number is the surface's again, the address names none)
    await slide(startOf('equi', '*642') + 0.05);
    const vBack = await numberOf(P), sBack = await state(P);
    if (!(Math.abs(vBack - startOf('equi', '*642')) < 1e-9) || /reach=/.test(sBack.address)) bad.push(`the slider put back by ∗642's own: ${vBack}, ${sBack.address.slice(-60)}`);
    // (and so the next surface opens by its own tile)
    await typeSig('oooooo');
    const vNext = await numberOf(P), sNext = await state(P);
    if (!/oooooo/.test(sNext.address) || !(Math.abs(vNext - startOf('equi', 'oooooo')) < 1e-9) || /reach=/.test(sNext.address)) bad.push(`oooooo typed after that: ${vNext}, ${sNext.address.slice(-60)}`);
    // (a hand's number again, then a link that names none: the link's surface opens by its own tile)
    await slide(4);
    await P.evaluate(() => { window.location.hash = '#k=3333&print=pebbles&chart=equi'; });
    await rest(P).catch(() => {});
    await P.waitForTimeout(300);
    const vLink = await numberOf(P), sLink = await state(P);
    if (sLink.chart !== 'equi' || !(Math.abs(vLink - startOf('equi', '3333')) < 1e-9) || /reach=/.test(sLink.address)) bad.push(`a link to 3333 with no number, after a hand's 4: ${vLink}, ${sLink.address.slice(-60)}`);
    await ctx.close();
    ok(bad.length === 0,
      'each view opens with the number its surface\'s tile gives it, in the four views on ∗642, 3333 and oooooo (the equidistant disc at 2, 2.75 and 7.7: large tiles far out, small ones near), and the address names no number; a hand\'s 5 is in the address, lasts through one of the surface\'s own sliders and through another surface typed in; the slider put back by that surface\'s own number rests on it, and the next surface then opens by its own tile; a link that names no number opens by the surface\'s',
      bad.length ? bad.join(' | ') : '(the equidistant disc opens at: ' + told.join(', ') + ')');
  }
  ok(errors.length === err0, 'no error on the page', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
