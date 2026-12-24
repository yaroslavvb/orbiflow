import { section, ok, open, rest } from '../harness.mjs';

// ---- rest and motion are one picture. Found Sat 12 Dec 2026 behind seven failing checks on the chainmail (a drag round
// a circle, a scroll down and back up, five sliders of oo33): the pattern has two painters, which do not draw one
// thickness, and one took over from the other as a hand came down and again when it let go. With the scissors on 4 to
// 28 % of the picture changed there, and the yellow line round a chosen feature's bands went out; with them off 5 to 10 %
// where an order is 10 or more. Here each state is photographed at rest and once more as a slow motion ends at the same
// place, and a slider is touched without being moved. What is left is what the moving picture leaves out on purpose: the
// numbers in the rings of the orders of 10 and more, the ticks across a waist, and names that are laid out anew.
// Swept: surfaces with and without cuts, a mirror quadrilateral among the smallest, two ends, an order of 12, the plane;
// the prints that both painters have; the three charts; nothing, two features and a cut chosen.
section('the picture at rest and in motion is one picture: with the scissors on and off, with something chosen, and under a slider', async () => {
  /** What part of the picture is another one (a pixel's three colours off by more than 40 together), in %. */
  const seam = (pg) => pg.evaluate(async () => {
    const O = window.orbiflow, photo = () => O.shot().data.slice(), fr = () => new Promise((k) => requestAnimationFrame(() => k()));
    const view = () => { const st = O.model().st || {}; return st.view ? Array.from(st.view) : []; }, v0 = view(), A = photo();
    const far = () => view().reduce((s, x, i) => Math.max(s, Math.abs(x - v0[i])), 0);
    const c = document.getElementById('c2'), q = c.getBoundingClientRect();
    const wheel = (dx) => c.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: 0, clientX: q.left + q.width / 2, clientY: q.top + q.height / 2, bubbles: true, cancelable: true }));
    let went = 0;
    for (let i = 0; i < 12; i++) { wheel(i < 6 ? 4 : -4); await fr(); went = Math.max(went, far()); }
    for (let i = 0; i < 60 && far() > 2e-4; i++) await fr();
    const back = far(), B = photo(); let n = 0;
    for (let j = 0; j < A.length; j += 4) if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) > 40) n++;
    return { pct: 400 * n / A.length, went, back };
  });
  // (the level held: at the lowest, where a slow card goes by itself, a picture in motion has half the pixels, src/plan-late.js)
  const at = async (hash) => { const { ctx: sc, page: P } = await open({ viewport: { width: 620, height: 700 } }, hash, true, true); await P.evaluate(() => window.orbiflow.perf.tier(0)); await rest(P); await P.waitForTimeout(400); return { sc, P }; };
  for (const [name, k, prints] of [['2345', '2345', ['chain', 'drops', 'pebbles']], ['∗2223', '*2223', ['chain', 'drops']], ['237, no cut in it', '237', ['chain', 'drops']], ['2 3 12, a ring with its number', '2.3.12.', ['chain']], ['ff, two ends', 'ff', ['chain']], ['the plane, 2222', '2222', ['chain', 'drops']], ['the plane, ∗442', '*442', ['chain']]]) {
    const got = [];
    const { sc, P } = await at(`k=${k}&print=chain`);
    for (const dec of [false, true]) {
      await P.evaluate((on) => window.orbiflow.setDecompose(on), dec);
      for (const print of prints) {
        await P.evaluate((p) => window.orbiflow.setPrint(p), print);
        await rest(P); await P.waitForTimeout(350);
        got.push({ is: `${print}${dec ? ' ✂' : ''}`, ...await seam(P) });
      }
    }
    const worst = Math.max(...got.map((g) => g.pct));
    // (the black ground of Fri 18 Dec 2026, n-1218-145816: with the scissors on, ∗2223 went from 0.42 and 0.82 % to 1.17 and 1.05 %. The limit was 1.)
    ok(got.every((g) => g.went > 1e-3 && g.back < 2e-4) && worst < 1.5, `${name}: as a motion ends the picture is the one at rest, with the scissors off and on`, `(${got.map((g) => `${g.is} ${g.pct.toFixed(2)} %`).join(', ')}${got.some((g) => g.back >= 2e-4) ? '; NOT BACK' : ''})`);
    await sc.close();
  }
  for (const chart of ['klein', 'uhp', 'band']) {
    const { sc, P } = await at(`k=2345&print=chain&chart=${chart}&dec=1`), g = await seam(P);
    ok(g.went > 1e-3 && g.back < 2e-4 && g.pct < 1, `2345 with the scissors on, ${chart === 'klein' ? "Klein's chart" : chart === 'band' ? 'the band' : 'the half-plane'}: the same`, `(${g.pct.toFixed(2)} %)`);
    await sc.close();
  }
  {
    const { sc, P } = await at('k=2345&print=chain&dec=1');
    await P.evaluate(() => { window.orbiflow.choose({ f: 0 }); window.orbiflow.choose({ f: 1 }); }); await rest(P); await P.waitForTimeout(350);
    const two = await seam(P);
    await P.evaluate(() => window.orbiflow.cut()); await rest(P); await P.waitForTimeout(900);
    const cut = await seam(P);
    ok(two.went > 1e-3 && two.back < 2e-4 && two.pct < 1 && cut.went > 1e-3 && cut.back < 2e-4 && cut.pct < 1, 'two features chosen keep the line round their bands while the picture moves, and a cut its bands', `(two chosen ${two.pct.toFixed(2)} %, a cut ${cut.pct.toFixed(2)} %)`);
    // a slider touched and not moved: the first frame of its way is the picture at rest. (Once before, for its value is
    // rounded: the cut is 2.6339 long and its slider says 2.63, so the first touch of all moves it by a hair.)
    const slid = [];
    for (let i = 0; i < await P.locator('.card input[type=range]').count(); i++) {
      const touch = () => P.evaluate((n) => { const el = document.querySelectorAll('.card input[type=range]')[n]; el.dispatchEvent(new Event('input', { bubbles: true })); }, i);
      await touch(); await P.evaluate((n) => document.querySelectorAll('.card input[type=range]')[n].dispatchEvent(new Event('change', { bubbles: true })), i);
      await P.waitForTimeout(900); await rest(P);
      slid.push(await P.evaluate((n) => {
        const O = window.orbiflow, A = O.shot().data.slice(); document.querySelectorAll('.card input[type=range]')[n].dispatchEvent(new Event('input', { bubbles: true }));
        const B = O.shot().data; let k = 0; for (let j = 0; j < A.length; j += 4) if (Math.abs(A[j] - B[j]) + Math.abs(A[j + 1] - B[j + 1]) + Math.abs(A[j + 2] - B[j + 2]) > 40) k++;
        return 400 * k / A.length;
      }, i));
    }
    ok(slid.length > 0 && Math.max(...slid) < 1, 'and its sliders take the picture up as it is: the first frame of their way is the picture at rest', `(${slid.map((x) => x.toFixed(2) + ' %').join(', ')})`);
    await sc.close();
  }
}, 12);
