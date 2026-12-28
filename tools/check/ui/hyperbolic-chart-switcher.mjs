import {
  section, ok, waitFrames, open, state, pickPrint, viewsKeyOf, rest, pick, snap, diff, inked,
} from '../harness.mjs';
import { CHART } from '../helpers/chart.mjs';
import { HY } from '../helpers/hy.mjs';
import { uhpFrame } from '../helpers/uhp-frame.mjs';

// ---- hyperbolic chart switcher (disc / uhp / klein / band). Three words in a bar chose the chart until the evening of Thu
// 3 Dec 2026 (his note: "instead of a drop-down selecting Klein, one of three things, so maybe I should have some
// icons which I click, it alternates between the different types of visualizers. So there's three of them. So
// instead of a drop-down, it should be icons, and as I click through them, it cycles through the different
// visualization types"); then one icon at the top, whose press went to the next of the three. Since his notes of Mon
// 7 Dec 2026, 11:29 and 16:54, the icon is the key under the picture, and opens the list of them; the page's own
// step to the next one (orbiflow.nextView) goes through them in that order. The half-plane is off the list and out of
// the steps since Thu 17 Dec 2026 (his note of 16:34: "I think maybe I don't need the half-plane, just keep the band
// view; it's nicer"): a link that names it still opens it, and this section puts it up as a link does (setChart).
section('hyperbolic chart switcher', async () => {
  /** Step the chart on until it is `kind` (three steps at the most); the half-plane, which no step reaches, is put up as a link puts it up. */
  const toChart = async (pg, kind) => {
    if (kind === 'uhp' || kind === 'klein') await pg.evaluate((k) => window.orbiflow.setChart(k), kind);
    for (let i = 0; i < 4 && (await pg.evaluate(() => window.orbiflow.state().chart)) !== kind; i++) { await pg.evaluate(() => window.orbiflow.nextView()); await waitFrames(pg, 1); }
    await pg.waitForFunction((k) => window.orbiflow.state().chart === k, kind);
  };
  const barGeo = (pg) => pg.evaluate(() => {
    const s = document.getElementById('stage2').getBoundingClientRect();
    const b = document.getElementById('views-key').getBoundingClientRect();
    const r = document.getElementById('reset2').getBoundingClientRect();
    const cutEl = document.getElementById('cut');
    const c = cutEl.getClientRects().length ? cutEl.getBoundingClientRect() : null;
    const overlap = (a, q) => !!(q && a.left < q.right - 0.5 && a.right > q.left + 0.5 && a.top < q.bottom - 0.5 && a.bottom > q.top + 0.5);
    return {
      vis: !document.getElementById('views-key').disabled && document.getElementById('views-key').checkVisibility({ visibilityProperty: true }) && b.width >= 30 && b.height >= 30,
      one: document.querySelectorAll('.chart-cycle').length === 1 && !document.getElementById('chart-bar') && document.querySelectorAll('.chart-btn').length === 0,
      // (in the bar under the picture; on a wide window, where the picture is the window, in the column over its right side)
      inRow: (b.top >= s.bottom - 0.5 || (getComputedStyle(document.getElementById('slot-main')).position === 'fixed' && b.left >= document.querySelector('main.app').getBoundingClientRect().left)) && b.left >= 0 && b.right <= window.innerWidth,
      noResetOverlap: !overlap(b, r),
      noCutOverlap: !overlap(b, c),
      wide: document.documentElement.scrollWidth - window.innerWidth,
      b: { w: Math.round(b.width), h: Math.round(b.height) },
    };
  });
  const chartAt = async (pg, f) => pg.evaluate(([f, { y0, S }]) => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect();
    const st = window.orbiflow.state(), sc = window.orbiflow.scene(), pv = window.orbiflow.paintView && window.orbiflow.paintView();
    const W = r.width, H = r.height, cx = pv && Number.isFinite(pv.cx) ? pv.cx : W / 2, cy = pv && Number.isFinite(pv.cy) ? pv.cy : H / 2;
    const Rpx = pv && Number.isFinite(pv.Rpx) ? pv.Rpx : Math.max(10, (0.94 * Math.min(W, H)) / 2);
    const cosA = Math.cos(st.uhpAngle || 0), sinA = Math.sin(st.uhpAngle || 0);
    const proj = (p) => {
      if (st.chart === 'uhp') {
        const rx = cosA * p[0] - sinA * p[1], ry = sinA * p[0] + cosA * p[1];
        const k = S / Math.max(1e-9, p[2] - ry);
        return [r.left + cx + k * rx, r.top + y0 - k, k];
      }
      if (st.chart === 'klein') {
        const z = Math.max(1, p[2]);
        return [r.left + cx + (Rpx * p[0]) / z, r.top + cy - (Rpx * p[1]) / z, Rpx / (z * Math.sqrt(z))];
      }
      if (st.chart === 'band') { const s = r.height / Math.PI, c = Math.hypot(1, p[1]); return [r.left + r.width / 2 + s * Math.asinh(p[0] / c), r.top + r.height / 2 - s * Math.atan(p[1]), s / c]; }
      const k = Rpx / (1 + p[2]);
      return [r.left + cx + k * p[0], r.top + cy - k * p[1], k];
    };
    const bar = document.getElementById('chart-btn').getBoundingClientRect();
    const rst = document.getElementById('reset2').getBoundingClientRect();
    const cutEl = document.getElementById('cut'), cut = cutEl.getClientRects().length ? cutEl.getBoundingClientRect() : null;
    const nearBox = (x, y, q) => !!q && x >= q.left - 8 && x <= q.right + 8 && y >= q.top - 8 && y <= q.bottom + 8;
    const cands = sc.cones.filter((q) => q.f === f).map((q) => {
      const [sx, sy, k] = proj(q.p);
      return {
        sx, sy, k,
        clear: sx > r.left + 20 && sx < r.right - 20 && sy > r.top + 42 && sy < r.bottom - 52 && !nearBox(sx, sy, bar) && !nearBox(sx, sy, rst) && !nearBox(sx, sy, cut),
      };
    }).filter((q) => q.clear && q.k > 8);
    cands.sort((a, b) => b.k - a.k);
    return cands[0] ? [cands[0].sx, cands[0].sy] : null;
  }, [f, uhpFrame(...await pg.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return [r.width, r.height]; }))]);
  const dH = (p, q) => Math.acosh(Math.max(1, p[2] * q[2] - p[0] * q[0] - p[1] * q[1]));
  const conesFull = (pg, reach) => pg.evaluate((reach) => {
    window.orbiflow.shot();
    return window.orbiflow.scene().cones.filter((c) => !c.port && !c.corner && c.p[2] < Math.cosh(reach)).map((c) => ({ f: c.f, p: c.p, T: c.T }));
  }, reach);

  /** A hyperbolic surface as it stands in the half-plane: the line Play would go along, and the cusp that the chart has at infinity, or null. */
  const standOf = async (pg) => {
    const at = await pg.evaluate(() => {
      const st = window.orbiflow.state(), sc = window.orbiflow.scene(), r = document.getElementById('c2').getBoundingClientRect(), l = window.orbiflow.goLine();
      return { sig: st.sig, chart: st.chart, address: st.address, uhpAngle: st.uhpAngle, W: r.width, H: r.height, F: l ? l.F : null, len: l ? l.len : 0, ideal: (sc.ideal || []).concat(sc.tips || []).map((c) => c.X) };
    });
    const G = CHART.chartGeom('uhp', at.W, at.H, at.uhpAngle);
    return { ...at, G, atInf: at.ideal.map((X) => CHART.projectIdeal(G, X)).find((pt) => pt.atInf) || null };
  };
  /** Where the two ends of that line are in the picture: the one at infinity first. */
  const endsOf = ({ G, F }) => (F ? [1, -1].map((s) => CHART.projectIdeal(G, [s * F[0] + F[2], s * F[3] + F[5], s * F[6] + F[8]])).sort((a, b) => Number(b.atInf) - Number(a.atInf)) : []);
  /** The place that an address says, where it says one. */
  const placeOf = (at) => (/(?:^|&)v=([^&]*)/.exec(at.address) || [])[1] || '';
  const onLine = (at) => { const [up, down] = endsOf(at); return at.len > 0 && !!up && up.atInf && !down.atInf && Math.abs(down.x - at.W / 2) < 0.01; };

  for (const [vp, hash, mobile, label] of [
    [{ width: 1280, height: 900 }, '', false, 'desktop 1280x900'],
    [{ width: 390, height: 844 }, '', true, 'phone 390x844'],
    [{ width: 360, height: 740 }, '', true, 'phone 360x740'],
    [{ width: 390, height: 844 }, 'toy=1', true, 'phone 390x844 toy=1'],
  ]) {
    const cOpts = mobile ? { viewport: vp, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: vp };
    const { ctx: cc, page: P } = await open(cOpts, hash, true, true);
    await rest(P);
    const s0 = await state(P);
    const g0 = await barGeo(P);
    await P.evaluate(() => window.orbiflow.setDecompose(true));
    await waitFrames(P, 2);
    const g1 = await barGeo(P);
    const i0 = await viewsKeyOf(P);
    // (its name went on "Press for the upper half-plane." until his note of Thu 10 Dec 2026, 12:44: "I don't need
    // explanation for the view selector like Poincaré disk upper half-plane. I just need the, labels")
    ok(s0.chart === 'disc' && !/chart=/.test(s0.address) && i0.ready && i0.chart === 'disc' && i0.shown === 'ic-disc' && i0.text === '' && i0.label === 'View: Poincaré disc' && i0.title === 'Poincaré disc', `the views' key opens on the disc, with no chart= in the address: one picture, of the disc, and its name is that view's and no more (${label})`, `(${s0.address}; "${i0.label}"; ${i0.shown})`);
    ok(g0.vis && g0.one && g0.inRow && g0.noResetOverlap && g0.wide <= 0 && g1.vis && g1.inRow && g1.noResetOverlap && g1.noCutOverlap && g1.wide <= 0 && (!mobile || Math.min(g1.b.w, g1.b.h) >= 36), `the views are chosen with one key, the question mark in the bar under the picture, or in the column over a wide window's (since his note of Mon 7 Dec 2026, 11:29; till then a key in the field's row stepped through them), clear of the reset and of Cut${mobile ? ', and large enough to tap' : ''} (${label})`, `(${g1.b.w}x${g1.b.h})`);
    await cc.close();
  }

  const { ctx: cc, page: C } = await open({ viewport: { width: 1280, height: 900 } }, '', true, true);
  await C.evaluate(() => window.orbiflow.perf.tier(0));      // (the level held, for on a slow card it goes down between two pictures that are compared)
  await rest(C);

  await C.evaluate(() => window.orbiflow.setChart('uhp'));
  await rest(C);
  let stC = await state(C);
  let iC = await viewsKeyOf(C);
  ok(stC.chart === 'uhp' && /&chart=uhp/.test(stC.address) && iC.chart === 'uhp' && iC.shown === 'ic-uhp' && iC.label === 'View: Upper half-plane' && iC.title === 'Upper half-plane', 'the half-plane, put up as a link puts it up: the picture is drawn there, the icon shows a half-plane, and the address says so', `(${stC.address}; "${iC.label}")`);
  for (const pr of ['chain', 'pebbles', 'weave', 'commas']) {
    await pickPrint(C, pr);
    await C.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr);
    await waitFrames(C, 2);
    const nInk = await inked(C, 'c2');
    ok(nInk > 12, `uhp renders non-blank ink in ${pr}`, `(colors=${nInk})`);
  }
  await pickPrint(C, 'chain');
  await C.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(C, 2);

  // (a surface opens in the half-plane on the closed line that Play goes along, upright through the middle, since Tue 15 Dec
  //  2026: "From the default starting point, I want to make sure that, in the upper half-plane view, I can zoom out forever
  //  and zoom in forever". One end of that line is then what the chart has at infinity, where until then a cusp stood)
  await pick(C, '23∞');
  await rest(C);
  const typed = await standOf(C), [endUp, endDown] = endsOf(typed);
  ok(typed.sig === '23∞' && typed.chart === 'uhp' && onLine(typed) && !typed.atInf, '23∞ typed in uhp stands on the closed line of Play, upright through the middle: one end of it at infinity, the other on the rim under the middle', `(the line ${typed.len.toFixed(3)} long, its ends at ${endUp && endUp.atInf ? 'infinity' : endUp ? endUp.x.toFixed(1) : '?'} and ${endDown ? endDown.x.toFixed(1) : '?'} of ${typed.W} px across; ${typed.atInf ? 'a cusp' : 'no cusp'} at infinity)`);

  // (and seen on the disc then, its address says where it stands: a link opens the same picture)
  await C.evaluate(() => window.orbiflow.setChart('disc'));
  await rest(C);
  const viewOf = (pg) => pg.evaluate(() => { const { root, view } = window.orbiflow.model().st; return { root, view: view.slice(), address: window.orbiflow.state().address }; });
  const seen = await viewOf(C), { ctx: lc, page: L } = await open({ viewport: { width: 1280, height: 900 } }, seen.address, true, true);
  await rest(L);
  const linked = await viewOf(L), away = Math.max(...seen.view.map((v, i) => Math.abs(v - linked.view[i])));
  ok(!/chart=/.test(seen.address) && seen.root === linked.root && away < 1e-6, '23∞, typed in uhp and then seen on the disc, is the same picture by its link', `(${away.toExponential(1)} off; ${seen.address})`);
  await lc.close();
  await C.evaluate(() => window.orbiflow.setChart('uhp'));

  await pick(C, '3333');
  await rest(C);

  {
    await C.click('#reset2');
    await rest(C);
    for (let i = 0; i < 3; i++) { await snap(C, 'warm'); await waitFrames(C, 2); }
    const start = await conesFull(C, 2.4);
    await snap(C, 'uhp0');
    const box2 = await C.locator('#c2').boundingBox();
    const mx = box2.x + box2.width / 2, my = box2.y + box2.height * 0.56, rd = 75, N = 48;
    let halfMoved = 0;
    await C.mouse.move(mx + rd, my);
    await C.mouse.down();
    for (let i = 1; i <= N; i++) {
      const a = (2 * Math.PI * i) / N;
      await C.mouse.move(mx + rd * Math.cos(a), my + rd * Math.sin(a));
      await C.waitForTimeout(10);
      if (i === N / 2) {
        const mid = await conesFull(C, 6);
        halfMoved = Math.max(...start.map((c) => Math.min(...mid.filter((d) => d.f === c.f).map((d) => dH(c.p, d.p)))));
      }
    }
    await C.waitForTimeout(180);
    await C.mouse.up();
    await rest(C);
    await snap(C, 'uhp1');
    const end = await conesFull(C, 6);
    let posOff = 0, rotDeg = 0;
    for (const c of start) {
      let best = null, bd = 1e9;
      for (const d of end) if (d.f === c.f) { const dd = dH(c.p, d.p); if (dd < bd) { bd = dd; best = d; } }
      posOff = Math.max(posOff, bd);
      if (best) {
        const D = HY.mul(HY.inv(c.T), best.T);
        const ang = Math.abs((Math.atan2(D[3] - D[1], D[0] + D[4]) * 180) / Math.PI);
        rotDeg = Math.max(rotDeg, ang);
      }
    }
    const dp = await diff(C, 'uhp0', 'uhp1');
    ok(halfMoved > 0.25 && posOff < 1e-3 && rotDeg < 0.5 && dp < 0.01 && (await state(C)).sel.length === 0, 'uhp circular drag moves pattern and returns with < 0.5° rotation drift', `(half=${halfMoved.toFixed(2)}, off=${posOff.toExponential(1)}, rot=${rotDeg.toFixed(4)}°, diff=${(dp * 100).toFixed(2)}%)`);
  }

  await C.evaluate(() => window.orbiflow.nextView());
  await rest(C);
  stC = await state(C);
  iC = await viewsKeyOf(C);
  ok(stC.chart === 'disc' && !/chart=/.test(stC.address) && iC.chart === 'disc' && iC.shown === 'ic-disc' && iC.label === 'View: Poincaré disc', 'from the half-plane a press goes on to the Poincaré disc, and the address drops its chart=', `(${stC.address}; "${iC.label}")`);
  await toChart(C, 'klein');
  await rest(C);
  stC = await state(C);
  iC = await viewsKeyOf(C);
  ok(stC.chart === 'klein' && /&chart=klein/.test(stC.address) && iC.chart === 'klein' && iC.shown === 'ic-klein' && iC.label === 'View: Klein disc' && iC.title === 'Klein disc', 'a link/direct switch opens the Klein disc, and the address says so', `(${stC.address}; "${iC.label}")`);
  for (const pr of ['chain', 'pebbles', 'weave', 'commas']) {
    await pickPrint(C, pr);
    await C.waitForFunction((p) => window.orbiflow.state().print === p && !window.orbiflow.state().moving, pr);
    await waitFrames(C, 2);
    const nInk = await inked(C, 'c2');
    ok(nInk > 12, `klein renders non-blank ink in ${pr}`, `(colors=${nInk})`);
  }
  await pickPrint(C, 'chain');
  await C.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  await waitFrames(C, 2);

  {
    await C.click('#reset2');
    await rest(C);
    for (let i = 0; i < 3; i++) { await snap(C, 'warm'); await waitFrames(C, 2); }
    const start = await conesFull(C, 2.4);
    await snap(C, 'kl0');
    const box2 = await C.locator('#c2').boundingBox();
    const mx = box2.x + box2.width / 2, my = box2.y + box2.height / 2, rd = 75, N = 48;
    let halfMoved = 0;
    await C.mouse.move(mx + rd, my);
    await C.mouse.down();
    for (let i = 1; i <= N; i++) {
      const a = (2 * Math.PI * i) / N;
      await C.mouse.move(mx + rd * Math.cos(a), my + rd * Math.sin(a));
      await C.waitForTimeout(10);
      if (i === N / 2) {
        const mid = await conesFull(C, 6);
        halfMoved = Math.max(...start.map((c) => Math.min(...mid.filter((d) => d.f === c.f).map((d) => dH(c.p, d.p)))));
      }
    }
    await C.waitForTimeout(180);
    await C.mouse.up();
    await rest(C);
    await snap(C, 'kl1');
    const end = await conesFull(C, 6);
    let posOff = 0, rotDeg = 0;
    for (const c of start) {
      let best = null, bd = 1e9;
      for (const d of end) if (d.f === c.f) { const dd = dH(c.p, d.p); if (dd < bd) { bd = dd; best = d; } }
      posOff = Math.max(posOff, bd);
      if (best) {
        const D = HY.mul(HY.inv(c.T), best.T);
        const ang = Math.abs((Math.atan2(D[3] - D[1], D[0] + D[4]) * 180) / Math.PI);
        rotDeg = Math.max(rotDeg, ang);
      }
    }
    const dp = await diff(C, 'kl0', 'kl1');
    ok(halfMoved > 0.25 && posOff < 1e-3 && rotDeg < 0.5 && dp < 0.01 && (await state(C)).sel.length === 0, 'klein circular drag moves pattern and returns with < 0.5° rotation drift', `(half=${halfMoved.toFixed(2)}, off=${posOff.toExponential(1)}, rot=${rotDeg.toFixed(4)}°, diff=${(dp * 100).toFixed(2)}%)`);
  }

  await pick(C, '222f');
  await rest(C);
  const fKl = await inked(C, 'c2');
  ok((await state(C)).sig === '222f' && (await state(C)).chart === 'klein' && fKl > 12, '222f Open Funnels renders non-blank ink in klein', `(colors=${fKl})`);
  await toChart(C, 'uhp');
  await rest(C);
  const fUhp = await inked(C, 'c2');
  ok((await state(C)).chart === 'uhp' && fUhp > 12, '222f Open Funnels renders non-blank ink in uhp', `(colors=${fUhp})`);

  await pick(C, '3333');
  await rest(C);
  await C.evaluate(() => window.orbiflow.setDecompose(true));
  await waitFrames(C, 2);
  for (const ch of ['disc', 'uhp', 'klein', 'band']) {
    await toChart(C, ch);
    await rest(C);
    await C.keyboard.press('Escape');
    const p0 = await chartAt(C, 0), p1 = await chartAt(C, 1);
    if (p0) await C.mouse.click(p0[0], p0[1]);
    const sel1 = (await state(C)).sel.join(',');
    if (p1) await C.mouse.click(p1[0], p1[1]);
    const stSel = await state(C);
    ok(!!p0 && !!p1 && sel1 === 'f0' && stSel.sel.join(',') === 'f0,f1' && stSel.canCut, `tapping features with scissors on selects them in ${ch}`, `(${stSel.sel.join(',')})`);
    await C.keyboard.press('Escape');
    await waitFrames(C, 2);
  }

  // (round again: CHARTS_OFFERED is disc -> log -> band -> disc since Sun 20 Dec 2026, 11:24; from Klein's disc, which sits
  // under long press, a press steps to the Poincaré disc.)
  await toChart(C, 'klein'); await rest(C);
  await C.evaluate(() => window.orbiflow.nextView()); await rest(C);
  stC = await state(C); iC = await viewsKeyOf(C);
  ok(stC.chart === 'disc' && !/chart=/.test(stC.address) && iC.chart === 'disc' && iC.shown === 'ic-disc' && iC.label === 'View: Poincaré disc', 'from the Klein disc a press returns to the Poincaré disc, and the address drops its chart=', `(${stC.address}; "${iC.label}")`);
  await C.evaluate(() => window.orbiflow.nextView()); await rest(C);
  stC = await state(C); iC = await viewsKeyOf(C);
  ok(stC.chart === 'log' && /&chart=log/.test(stC.address) && iC.chart === 'log' && iC.label === 'View: Log-radial disc', 'from the Poincaré disc a press goes on to the log-radial disc, and the address says so', `(${stC.address.replace(/^.*[&]c=[^&]*/, '…')})`);
  await C.evaluate(() => window.orbiflow.nextView()); await rest(C);
  stC = await state(C); iC = await viewsKeyOf(C);
  ok(stC.chart === 'band' && /&chart=band/.test(stC.address) && iC.chart === 'band' && iC.shown === 'ic-band' && iC.label === 'View: Band' && iC.title === 'Band', 'from the log-radial disc a press goes on to the band, and the address says so', `(${stC.address}; "${iC.label}")`);
  await C.evaluate(() => window.orbiflow.nextView()); await rest(C);
  stC = await state(C);
  ok(stC.chart === 'disc', 'and from the band a press comes round to the Poincaré disc: the steps go round the three the list has', `(${stC.chart})`);
  await toChart(C, 'klein');
  await rest(C);
  await pick(C, '2222');
  await rest(C);
  const stE = await state(C);
  const barShowE = await C.evaluate(() => {
    const b = document.getElementById('chart-btn');
    return !document.getElementById('views-key').disabled && b.dataset.chart === 'plane';
  });
  const hashE = await C.evaluate(() => location.hash);
  ok(stE.kind === 'E' && stE.chart === 'plane' && barShowE && !/chart=/.test(stE.address) && !/chart=/.test(hashE), '2222 opens on plane with the views\' key ready (its drawing set to the plane) and no chart= in the address', `(${stE.address})`);
  await pick(C, '23');
  await rest(C);
  const stB = await state(C);
  const barHidB = await C.evaluate(() => document.getElementById('views-key').disabled);
  ok(stB.kind === 'B' && barHidB, 'a bad orbifold (23) has no views: their key is disabled', `(${stB.address})`);
  await pick(C, '3333');
  await rest(C);
  const stBack = await state(C);
  const barShowH = await C.evaluate(() => !document.getElementById('views-key').disabled && document.getElementById('chart-btn').dataset.chart === 'klein');
  ok(stBack.kind === 'H' && stBack.chart === 'klein' && barShowH && /&chart=klein/.test(stBack.address), 'back at 3333 the chart chosen is drawn again, and the views\' key is ready, its drawing set to it', `(${stBack.address})`);
  await cc.close();

  {
    const { ctx: r1c, page: R1 } = await open({ viewport: { width: 1280, height: 900 } }, 'k=23i&chart=uhp', true, true);
    await rest(R1);
    const s1 = await standOf(R1);
    const n1 = await inked(R1, 'c2');
    ok(s1.sig === '23∞' && s1.chart === 'uhp' && (await R1.getAttribute('#chart-btn', 'data-chart')) === 'uhp' && n1 > 12 && onLine(s1) && placeOf(s1) === placeOf(typed), 'reloading #k=23i&chart=uhp restores uhp chart, and the surface stands there as it did when it was typed', `(${s1.address})`);
    await r1c.close();
    // (the place that the disc opens in, said by a link: the picture of the books, a cusp at the top of the half-plane)
    const { ctx: r3c, page: R3 } = await open({ viewport: { width: 1280, height: 900 } }, 'k=23i&print=chain&chart=uhp&v=0_0_0.2746530722_0', true, true);
    await rest(R3);
    const s3 = await standOf(R3), top = s3.atInf;
    ok(s3.sig === '23∞' && s3.chart === 'uhp' && !!top && Number.isFinite(top.y) && top.y > 0 && top.y < s3.G.y0, 'a link that says the place the disc opens in puts the cusp of 23∞ at infinity with horizontal horocycle', `(y=${top ? top.y.toFixed(1) : 'none'}, y0=${s3.G.y0})`);
    await r3c.close();

    const { ctx: r2c, page: R2 } = await open({ viewport: { width: 1280, height: 900 } }, 'k=3333&chart=klein', true, true);
    await rest(R2);
    const s2 = await state(R2);
    const n2 = await inked(R2, 'c2');
    ok(s2.sig === '3333' && s2.chart === 'klein' && (await R2.getAttribute('#chart-btn', 'data-chart')) === 'klein' && n2 > 12, 'reloading #k=3333&chart=klein restores klein chart', `(${s2.address})`);
    await r2c.close();
  }
}, 24);
