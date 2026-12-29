import {
  section, ok, waitFrames, settled, open, state, openPrints, pickPrint, rest, snap, diff, inked, setRange,
} from '../harness.mjs';
import { crowdedAt, markMost } from '../../../src/marks.js';
import { mirrorOn } from '../helpers/mirror-ink.mjs';

section('∞ after a ∗ (his ask, Tue 1 Dec 2026: "follow this advice of Neon to implement * infintiy combinations … in the visualizer")', async () => {
  const { page: K } = await open({ viewport: { width: 1280, height: 860 } }, 'k=22*i', true);
  let ks = await state(K);
  ok(ks.sig === '22*∞' && ks.print === 'chain' && !ks.pane && (await inked(K, 'c2')) > 12 && (await K.inputValue('#custom-in')) === '22∗∞' && (await K.getAttribute('#custom-in', 'data-on')) === '1', 'the address k=22*i opens 22∗∞, drawn in the chainmail, and the field says it, with the star the page writes');
  ok(ks.feats.join() === 'f0,f1,c1' && ks.cuts.length === 1 && ks.cuts[0].crown === 0 && ks.cuts[0].corners.join() === 'Infinity' && (await K.locator('.feat').allTextContents()).join(' ') === 'P2 Q2 ∗∞' && (await K.locator('.card input[type=range]').count()) === 2, 'two cone points and a crown ∗∞, whose neck has the one Length and Twist there is');
  // (the page's own figure, bare or under its print, has a cup with a tongue; the shape that the scissors cut, body-figure.js, has the crown's name there, and no sign)
  const cup = await K.evaluate(() => {
    const P = window.orbiflow.stage.pose, own = P.named ?? P, on = own.marks?.({ f: [0, 0, -1] }).filter((q) => q.end?.key === 'c1' && !q.number), e = own.pieces.flatMap((p) => p.ends ?? []).find((q) => q.kind === 'crown');
    return on ? (on.length === 1 && !on[0].order ? 'named' : '') : e?.corners.join() === 'Infinity' ? 'a tongue' : '';
  });
  ok(cup && await K.evaluate(() => { const sc = window.orbiflow.scene(); return sc.segs.length >= 20 && sc.segs.every((g) => g.length === 4 && g[3].length >= 1 && g[2] > 0) && sc.ideal.some((q) => q.tip); }), 'every stretch of its mirror runs to a corner at infinity, which is a dot on the rim; on the surface the cup has a tongue, or on the shape that is cut its name', `(${cup || 'neither'})`);
  ok(await K.evaluate(() => {
    const sc = window.orbiflow.scene(), cut = window.orbiflow.state().cuts[0], want = Math.asinh(1 / Math.sinh(cut.len / 2)), necks = sc.lines.filter((l) => !l.mirror && String(l.c) === String(cut.id));
    const nOf = ([a, b]) => { const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], k = 1 / Math.sqrt(n[0] * n[0] + n[1] * n[1] - n[2] * n[2]); return n.map((x) => x * k); };
    let seen = 0, worst = 0;
    for (const g of sc.segs) {
      if (Math.min(g[0][2], g[1][2]) > Math.cosh(2.6)) continue;
      const n = nOf(g);
      let best = Infinity;
      for (const l of necks) { const c = Math.abs(n[0] * l.n[0] + n[1] * l.n[1] - n[2] * l.n[2]); if (c > 1) best = Math.min(best, Math.acosh(c)); }
      seen++; worst = Math.max(worst, Math.abs(best - want));
    }
    return necks.length > 0 && seen >= 4 && worst < 1e-6;
  }), 'its mirror stands off the neck by the d of sinh(l/2) sinh d = 1');
  // its two sliders move the pattern
  await snap(K, 'ki0');
  await setRange(K, 1, 0.2); await waitFrames(K, 2);
  await snap(K, 'ki1');
  await setRange(K, 0, 3.1); await waitFrames(K, 2);
  await snap(K, 'ki2');
  ks = await state(K);
  ok((await diff(K, 'ki0', 'ki1')) > 0.02 && (await diff(K, 'ki1', 'ki2')) > 0.02 && Math.abs(ks.cuts[0].tw - 0.2) < 1e-9 && Math.abs(ks.cuts[0].len - 3.1) < 1e-9, 'the neck\'s Twist moves the pattern, and its Length');
  await setRange(K, 1, 0); await setRange(K, 0, 2.4); await waitFrames(K, 2);
  // a tap inside the corner's horocycle chooses the crown
  const atTip = () => K.evaluate(() => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect(), R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2), sc = window.orbiflow.scene();
    const b = sc.ideal.filter((q) => q.tip).sort((u, v) => u.X[2] - v.X[2])[0], z = b.X[2], r0 = (z - 1) / (z + 1), rc = (1 + r0) / 2, dl = Math.hypot(b.X[0], b.X[1]);
    return [r.left + r.width / 2 + (R * rc * b.X[0]) / dl, r.top + r.height / 2 - (R * rc * b.X[1]) / dl];
  });
  let kt = await atTip();
  await K.mouse.click(kt[0], kt[1]); await waitFrames(K, 2);
  ok((await state(K)).sel.join() === 'c1', 'a tap at the corner, inside its horocycle, chooses the crown');
  await K.evaluate(() => window.orbiflow.choose(null)); await waitFrames(K, 2);
  // the commas at the corner are drawn by the page itself, two hands by turns
  await pickPrint(K, 'commas'); await K.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(K, 2);
  ks = await state(K);
  ok(ks.print === 'commas' && !ks.pane && (await inked(K, 'c2')) > 4 && await K.evaluate(() => { const sc = window.orbiflow.scene(); return sc.corners.filter((q) => q.ideal).length >= 4; }), 'the commas of a corner at infinity are drawn by the page itself');
  // swiped into the corner: the middle stops 2 inside its horocycle of length 1, as in a cusp
  const deepK = () => K.evaluate(() => { const sc = window.orbiflow.scene(), m = window.orbiflow.model(); let b = null; for (const q of sc.ideal) if (q.tip && (!b || q.X[2] < b.X[2])) b = q; return { depth: -Math.log(b.X[2]), z: b.X[2], dir: [b.X[0] / b.X[2], b.X[1] / b.X[2]], ok: m.st.view.every(Number.isFinite) }; });
  for (let k = 0; k < 4; k++) {
    const d = await deepK();
    await K.evaluate(async ([dx, dy]) => { const c = document.getElementById('c2'), r = c.getBoundingClientRect(), frame = () => new Promise((res) => requestAnimationFrame(() => res())); for (let i = 0; i < 10; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); await frame(); } for (let i = 0; i < 30; i++) await frame(); }, [60 * d.dir[0], -60 * d.dir[1]]);
  }
  await settled(K);
  const dk = await deepK();
  ok(dk.ok && dk.depth > 1.9 && dk.depth < 2.001 && (await inked(K, 'c2')) > 4, 'swiped into the corner four times: the middle stands 2 inside its horocycle and no deeper, the picture whole', 'depth ' + dk.depth.toFixed(3));
  // (how much of a line's ink a pixel has is told on the way from the ground to a whole line, by night and by day. The page was light when this was written, and has been dark by itself since Fri 11 Dec 2026: what was
  //  looked for until Sun 27 Dec, a blue gray on a pale ground, is nowhere in the dark picture, and no wedge would have been seen either)
  const fanIn = async (theme) => {
    await K.evaluate((theme) => window.orbiflow.setTheme(theme), theme); await rest(K);
    // (gone, whole: how near two of the lines stand where they are gone, and where they are all there, px; and how far the corner's own mark goes: marks.js, crowdedAt and cuspArcParams)
    const { width, height } = K.viewportSize(), most = markMost(width, height), { lo: gone, hi: whole } = crowdedAt(most), own = 3.2 * most;
    return K.evaluate(({ z, dir, ground, line, gone, whole, own }) => {
      const c = document.getElementById('c2'), r = c.getBoundingClientRect(), sh = window.orbiflow.shot(), k = sh.w / r.width, R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2);
      const ex = r.width / 2 + R * dir[0], ey = r.height / 2 - R * dir[1], r0 = Math.sqrt((4 * R * gone) / z), r1 = Math.sqrt((4 * R * whole) / z), h = sh.data.length / 4 / sh.w;
      const [wr, wg, wb] = line.map((v, i) => v - ground[i]), full = wr * wr + wg * wg + wb * wb, d = sh.data;
      const inkAt = (x, y) => {
        const X = Math.round(x * k), Y = Math.round(y * k), i = 4 * (Y * sh.w + X);
        if (X < 0 || Y < 0 || X >= sh.w || Y >= h) return 0;
        const pr = d[i] - ground[0], pg = d[i + 1] - ground[1], pb = d[i + 2] - ground[2], t = (pr * wr + pg * wg + pb * wb) / full;
        return Math.hypot(pr - t * wr, pg - t * wg, pb - t * wb) < 24 ? t : 0;
      };
      const o = { near: 0, nearAll: 0, far: 0, farAll: 0, r0, r1 };
      for (let y = Math.floor(ey - 1.6 * r1); y <= ey + 1.6 * r1; y++) for (let x = Math.floor(ex - 1.6 * r1); x <= ex + 1.6 * r1; x++) {
        const rr = Math.hypot(x - ex, y - ey), q = Math.hypot(x - r.width / 2, y - r.height / 2);
        if (q > R - 3) continue;
        // (near by it is the corner's own mark: its dot on the rim, and since his word of Mon 14 Dec 2026 the arrow that turns about it, marks.js, cuspArcParams)
        if (rr > own && rr < 0.85 * r0) { o.nearAll++; if (inkAt(x, y) > 0.08) o.near++; }
        else if (rr > 1.15 * r1 && rr < 1.6 * r1) { o.farAll++; if (inkAt(x, y) > 0.5) o.far++; }
      }
      return o;
    }, { ...dk, ...mirrorOn(theme === 'dark'), gone, whole, own });
  };
  const fans = { 'by day': await fanIn('light'), 'by night': await fanIn('dark') };
  ok(Object.values(fans).every((fan) => fan.nearAll > 2000 && fan.near === 0 && fan.far > 0.05 * fan.farAll), 'close to the corner no line is drawn, and farther off all of them are: no solid wedge', `(${Object.entries(fans).map(([when, fan]) => `${when}: within ${(0.85 * fan.r0).toFixed(0)} px of it ${fan.near} of ${fan.nearAll} pixels hold a line's ink; from ${(1.15 * fan.r1).toFixed(0)} px on ${((100 * fan.far) / fan.farAll).toFixed(0)} %`).join('; ')})`);
  await K.click('#reset2'); await waitFrames(K, 2);
  ok((await deepK()).depth < 0, 'Centre brings the picture back out');
  await K.fill('#custom-in', ''); await K.type('#custom-in', '2*i'); await K.waitForFunction(() => window.orbiflow.state().sig === '2*∞'); await waitFrames(K, 2);
  ok((await state(K)).sig === '2*∞' && (await state(K)).kind === 'E' && (await inked(K, 'c2')) > 4, '2∗∞ opens directly as a Euclidean frieze');
  await K.fill('#custom-in', ''); await K.type('#custom-in', '33*2i'); await K.waitForFunction(() => window.orbiflow.state().sig === '33*2∞'); await waitFrames(K, 2);
  ks = await state(K);
  ok(ks.sig === '33*2∞' && /^k=33\*2i&/.test(ks.address) && !/∞/.test(ks.address) && ks.cuts[0].corners.join() === '2,Infinity' && (await inked(K, 'c2')) > 4, 'typing 33*2i gives 33∗2∞, a crown with a corner of each kind, and an address with no ∞ in it', ks.address.slice(0, 40));
  await K.fill('#custom-in', ''); await K.type('#custom-in', '222*i'); await K.waitForFunction(() => window.orbiflow.state().sig === '222*∞'); await waitFrames(K, 2);
  // (the list of prints is opened at once, while the shape that the scissors cut is still being made beside the pattern. It was shut under the hand as that shape came, on Thu 24 Dec 2026,
  // and this section broke off here)
  await openPrints(K, true); await rest(K);
  ok(await K.evaluate(() => document.getElementById('print-pick').getAttribute('aria-expanded') === 'true' && !document.getElementById('print-menu').hidden), 'the list of prints, opened while the surface just typed is still being made, stays open till a print is chosen');
  await pickPrint(K, 'chain'); await K.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(K, 2);
  for (let i = 0; i < 3; i++) { await snap(K, 'warm'); await waitFrames(K, 2); }
  await snap(K, 'kc0');
  await K.click('.feat[data-key="c1"]'); await K.click('.feat[data-key="f2"]');
  ks = await state(K);
  ok(ks.sig === '222*∞' && ks.sel.join() === 'c1,f2' && ks.canCut, '222∗∞: its crown and a cone point can be cut off together');
  await K.click('#cut'); await settled(K);
  await K.evaluate(() => window.orbiflow.choose(null)); await waitFrames(K, 2);
  await snap(K, 'kc1');
  ks = await state(K);
  ok(ks.cuts.length === 2 && ks.pieces.length === 2 && (await diff(K, 'kc0', 'kc1')) < 0.004, 'Cut: two cards, the neck and the cut, and the chainmail stays where it was', `(${((await diff(K, 'kc0', 'kc1')) * 100).toFixed(3)} % of its pixels differ)`);
  await setRange(K, 3, 0.2); await waitFrames(K, 2);
  await snap(K, 'kc2');
  ok((await diff(K, 'kc1', 'kc2')) > 0.02, 'the cut\'s Twist moves the pattern');
  const kAddr = (await state(K)).address;
  const { page: K2 } = await open({ viewport: { width: 1280, height: 860 } }, kAddr, true);
  const k2 = await state(K2);
  ok(k2.sig === '222*∞' && k2.cuts.length === 2 && Math.abs(k2.cuts[1].tw - 0.2) < 1e-4, 'the address brings the cut surface back');
  await K2.context().close();
  await K.fill('#custom-in', ''); await K.type('#custom-in', 'o*i'); await K.waitForFunction(() => window.orbiflow.state().sig === 'o*∞'); await waitFrames(K, 2);
  ks = await state(K);
  ok(ks.sig === 'o*∞' && ks.cuts.length === 2 && (await inked(K, 'c2')) > 4 && (await K.locator('.card input[type=range]').count()) === 4, 'o∗∞: a handle and a crown, four numbers');
  await K.context().close();
  const { page: Kp } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=22*i', true);
  ok(await Kp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && (await inked(Kp, 'c2')) > 12 && (await state(Kp)).sig === '22*∞', 'a phone: 22∗∞ is drawn and nothing sticks out sideways');
  { const lineOf = () => Kp.evaluate(() => { const el = document.getElementById('hint3'); return { onFigure: getComputedStyle(el).display !== 'none', text: (document.getElementById('sub3').textContent || '').trim(), dec: window.orbiflow.state().dec, none: document.getElementById('cut').dataset.none }; });
    // (22∗∞ is one pair of pants: nothing to cut, Cut is gray, and no line asks for a tap. 222∗∞ takes a cut. The line
    //  was on the figure too until Sat 12 Dec 2026, and said there what the one by the features says)
    const bare = await lineOf();
    await Kp.evaluate(() => { location.hash = 'k=222*i&dec=1'; });
    await Kp.waitForFunction(() => window.orbiflow.state().sig === '222*∞' && !window.orbiflow.state().moving, null, { timeout: 20000 }).catch(() => null);
    await rest(Kp);
    const line = await lineOf();
    ok(bare.dec && !bare.onFigure && bare.none === '1' && !/\btap\b/i.test(bare.text) && line.dec && !line.onFigure && line.none === '0' && /^Tap two features$/.test(line.text), 'a phone: the line by the features says what to tap, and nothing is written on the figure, of tapping it or of turning it (his note of Sat 5 Dec 2026, 23:23: "get rid of the \'drag to turn\' description"); where nothing can be cut (22∗∞, one pair of pants) no line asks for a tap', `(222∗∞: "${line.text}", ${line.onFigure ? 'and a line on the figure' : 'nothing on the figure'}; the scissors are ${line.dec ? 'on' : 'off'}; 22∗∞: "${bare.text}", Cut ${bare.none === '1' ? 'gray' : 'not gray'})`); }
  await Kp.context().close();
  const { page: Kd } = await open({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' }, 'k=22*i', true);
  ok((await state(Kd)).sig === '22*∞' && (await inked(Kd, 'c2')) > 12, 'dark: 22∗∞ opens and paints');
  await Kd.context().close();
}, 14);
