import { section, ok, waitFrames, settled, open, state, pickPrint, pick, rest, snap, discAt, inked } from '../harness.mjs';

section('his ask, Sun 29 Nov 2026: "For the Poincaré disk, reuse the poincare visualizer developed in https://spacesheep.dev/@yaroslavvb/two-features-two-handles page"', async () => {
  // (on 3333, by its address: the page itself opened on it until Tue 15 Dec 2026, when he asked for ∗642 as "the default view you land on".
  //  The four commas and the point P that are asked for here are of 3333)
  const P = (await open({ viewport: { width: 1440, height: 900 } }, 'k=3333')).page;
  const pane = () => P.evaluate(() => { const p = window.orbiflow.pane(); return p ? { gl: p.gl, shapes: p.shapes, kind: p.kind } : null; });
  // the two tones of that pane's print, counted in the Pattern pane as it is seen
  const tones = () => P.evaluate(() => { const d = window.orbiflow.shot().data; let ground = 0, ink = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (Math.abs(r - 154) < 14 && Math.abs(g - 213) < 14 && Math.abs(b - 204) < 14) ground++; else if (Math.abs(r - 79) < 16 && Math.abs(g - 163) < 16 && Math.abs(b - 151) < 16) ink++; } return { ground: ground / (d.length / 4), ink: ink / (d.length / 4) }; });
  let pn = await pane(), tn = await tones();
  ok((await state(P)).pane && pn && pn.kind === 'H' && pn.shapes === 4 && await P.evaluate(() => !!document.querySelector('#p2') && !!document.querySelector('.stage > canvas.pat-gl') && document.getElementById('p2').parentElement.dataset.pane === '1'), 'the pattern is drawn by the pane of Two features, two handles (its canvas, with its WebGL canvas behind), handed 3333 as one tile and four commas');
  ok(pn.gl, 'on its WebGL path');
  ok(tn.ground > 0.35 && tn.ink > 0.03, 'in that pane\'s own two tones: its ground, and the commas in its one ink', `(${(tn.ground * 100).toFixed(0)} % ground, ${(tn.ink * 100).toFixed(1)} % ink)`);
  ok(await P.evaluate(() => getComputedStyle(document.getElementById('c2')).pointerEvents === 'none' && Number(getComputedStyle(document.getElementById('c2')).zIndex) >= 2), 'this page\'s own canvas lies over it and lets every touch through');
  // a drag in the pane slides its print and this page's names and state as one
  const before = await P.evaluate(() => window.orbiflow.model().st.view.join());
  const at0 = await discAt(P, 0);
  const bx = await P.locator('#p2').boundingBox();
  await P.mouse.move(bx.x + bx.width / 2 + 10, bx.y + bx.height / 2 + 14); await P.mouse.down(); await P.mouse.move(bx.x + bx.width / 2 + 80, bx.y + bx.height / 2 - 30, { steps: 8 }); await P.mouse.up();
  await settled(P);
  const at1 = await discAt(P, 0);
  ok((await P.evaluate(() => window.orbiflow.model().st.view.join())) !== before && Math.hypot(at1[0] - at0[0], at1[1] - at0[1]) > 20 && (await state(P)).sel.length === 0, 'a drag slides the pane, and this page\'s own state goes with it (nothing is chosen)');
  // where this page says P is, the pane has drawn its mark: a tap there chooses P
  await P.mouse.click(at1[0], at1[1]);
  ok((await state(P)).sel.join() === 'f0', 'a tap where the page says P stands, after the slide, chooses P: the two agree on where things are');
  await P.evaluate(() => window.orbiflow.choose(null));
  // surfaces: the largest that the WebGL path takes, and the one it does not
  // (a surface typed after an old address comes up in the list's Commas, this page's own drawing, since Sun 6 Dec
  // 2026: the pane's commas are asked for by name)
  const paneCommas = async () => { await P.evaluate(() => window.orbiflow.setPrint('commas')); await P.waitForFunction(() => window.orbiflow.state().print === 'commas' && !!window.orbiflow.pane()); await waitFrames(P, 2); };
  await P.fill('#custom-in', 'ooo'); await P.waitForFunction(() => window.orbiflow.state().sig === 'ooo'); await waitFrames(P, 2);
  await paneCommas();
  pn = await pane();
  ok(pn && pn.gl && pn.shapes === 6, 'ooo (a tile of 30 edges): still the WebGL path, six commas');
  await P.fill('#custom-in', 'oooo'); await P.waitForFunction(() => window.orbiflow.state().sig === 'oooo'); await waitFrames(P, 2);
  await paneCommas();
  pn = await pane(); tn = await tones();
  ok(pn && !pn.gl && pn.shapes === 8 && tn.ground > 0.35 && tn.ink > 0.01, 'oooo (a tile of 42 edges, over the 32 that path takes): the pane draws it the other way, the same two tones', `(${(tn.ink * 100).toFixed(1)} % ink)`);
  // what the pane does not draw: the chainmail and 2222 are this page's own drawing
  await pick(P, '3333'); await P.waitForFunction(() => window.orbiflow.state().sig === '3333'); await waitFrames(P, 2);
  await pickPrint(P, 'chain'); await P.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(P, 2);
  ok(!(await state(P)).pane && await P.evaluate(() => document.getElementById('p2').parentElement.dataset.pane === '0' && getComputedStyle(document.getElementById('c2')).pointerEvents !== 'none') && (await inked(P, 'c2')) > 12, 'ticking chainmail: the page draws the pattern itself, as before');
  await pickPrint(P, 'commas'); await P.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(P, 2);
  ok((await state(P)).pane, 'and unticked, the pane again');
  await pick(P, '2222'); await P.waitForFunction(() => window.orbiflow.state().sig === '2222'); await waitFrames(P, 2);
  ok(!(await state(P)).pane && (await inked(P, 'c2')) > 6, '2222 (flat) is drawn by the page itself');
  await P.context().close();
  // his report, Mon 30 Nov 2026: "this cut is freezing up. It's extremely slow", on oo with a cut 6.4 long across both
  // handles (every slider step took 1.5 s: the pane's walk ran into its time limit on a tile lying off its frame's origin)
  const Z = (await open({ viewport: { width: 1440, height: 1000 } }, 'k=oo&p=BAc.bca&c=2_0.4127_1_o0/2_0.4127_2_o1/6.41665_0.114_3&a=-0.5873_-0.5873_0.4127_0.4127&v=1_0.9684561_2.4035359_-1.8998888&eye=1.494_-0.083_1')).page;
  const slow = await Z.evaluate(() => { const s = window.orbiflow.state(), out = {}; for (const [which, id, d] of [['tw', s.cuts[2].id, 0.004], ['len', s.cuts[2].id, 0.02], ['tw', s.cuts[0].id, 0.004]]) { const el = document.getElementById(which + id), v0 = Number(el.value), ts = []; for (let k = 1; k <= 9; k++) { el.value = String(v0 + d * k); const t = performance.now(); el.dispatchEvent(new Event('input', { bubbles: true })); ts.push(performance.now() - t); } el.dispatchEvent(new Event('change', { bubbles: true })); ts.sort((a, b) => a - b); out[which + id] = ts[4]; } return { pane: s.pane, len: window.orbiflow.state().cuts[2].len, worst: Math.max(...Object.values(out)) }; });
  ok(slow.pane && Math.abs(slow.len - 6.41665 - 0.18) < 0.02 && slow.worst < 200, 'oo with a cut 6.4 long: a step of its Twist, of its Length or of a waist\'s Twist is quick (it took 1.5 s)', `(the slowest of the three: ${slow.worst.toFixed(1)} ms a step)`);
  await Z.context().close();
  // his report, Mon 30 Nov 2026: "scrolled diagonally, a couple of swipes, and everything disappeared ... I just get a
  // blank Poincaré pattern" (v=0_0_NaN_NaN in the address): long two-finger swipes over the pattern, in the chainmail
  // (the page's own drawing) and in the pane, on the surface he had (oo* with a cut 8.7 long)
  for (const mode of ['&print=chain', '&print=commas']) {
    const W = (await open({ viewport: { width: 1440, height: 1000 } }, 'k=oo%2A&p=aBd.dce.eAb&c=2_0.387_1_o0/2_-0.314_2_o1/3.3_0_3_m0/8.67409_0.25_4/6.77904_0.25_0' + mode + '&a=0.6905_0_0_-0.6905_0')).page;
    const wb = await W.locator('.stage-disc').boundingBox();
    await W.mouse.move(wb.x + wb.width / 2, wb.y + wb.height / 2);
    for (let swipe = 0; swipe < 6; swipe++) { for (let i = 0; i < 14; i++) { await W.mouse.wheel(40 + 25 * swipe, 30 + 22 * swipe); await W.waitForTimeout(8); } await W.waitForTimeout(60); }
    await settled(W);
    const after = await W.evaluate(() => { const s = window.orbiflow.state(), mm = window.orbiflow.model(), sc = window.orbiflow.scene(); return { finite: mm.st.view.every(Number.isFinite), rows: sc ? sc.rows.length : 0, address: s.address, pane: s.pane, hash: decodeURIComponent(location.hash) }; });
    ok(after.finite && after.rows > 20 && !/NaN|Infinity/.test(after.address + after.hash) && (await inked(W, 'c2')) > 6, `six long diagonal swipes over the pattern (${/chain/.test(mode) ? 'the chainmail' : 'the pane'}): it is still there, and the address has a place for it`, `(${after.rows} rows of commas' places in the scene)`);
    await W.context().close();
  }
  // his note from the board, Mon 30 Nov 2026, on oo2 with the chainmail: "I only have a single color of the chainmail, and
  // I have the commas also. For the chainmail, I don't need the commas"
  const C = (await open({ viewport: { width: 1440, height: 900 } }, 'k=oo2&p=aAc.bBd.cd0&c=2_0_1_o0/2_0_2_o1/3.6_0_0/3.6_0_0&print=chain')).page;
  await waitFrames(C, 2);
  // (how much of the Pattern pane is in each feature's own colour)
  const inks = () => C.evaluate(() => { const d = window.orbiflow.shot().data, cols = ['#0072B2', '#D55E00', '#009E73', '#882E72', '#E69F00'].map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]), n = cols.map(() => 0); for (let i = 0; i < d.length; i += 4) cols.forEach((c, k) => { if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 36) n[k]++; }); return n.map((x) => x / (d.length / 4)); });
  const chained = await inks(), rimsOf = await C.evaluate(() => (window.orbiflow.collar() || []).map((c) => (c ? (c.open ? 'open' : 'ring') : 'none')).join());
  ok((await state(C)).print === 'chain' && !(await state(C)).pane && rimsOf === 'ring,open,open,open,open', 'oo2 with the chainmail: a collar round the cone point and a rim beside its waist for each of the four ends of handles', `(${rimsOf})`);
  ok(chained.every((x) => x > 0.004), 'each of the five in its own colour', `(${chained.map((x) => (x * 100).toFixed(1)).join(' ')} % of the pane)`);
  await pickPrint(C, 'commas'); await C.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(C, 2);
  await C.evaluate(() => window.orbiflow.usePane(false)); await waitFrames(C, 2);
  const commas = await inks();
  await C.evaluate(() => window.orbiflow.usePane(true)); await pickPrint(C, 'chain'); await C.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(C, 2);
  ok(commas[1] > 1.5 * chained[1] || commas[2] > 1.5 * chained[2] || commas[1] + commas[2] + commas[3] + commas[4] > 0.01, 'the commas of the ends are a filled print of their own (the page\'s own drawing, chainmail unticked)', `(${commas.map((x) => (x * 100).toFixed(1)).join(' ')} %)`);
  const beforeOo = await C.evaluate(() => window.orbiflow.state().print === 'chain' && !document.getElementById('print-pick').disabled);
  await pick(C, 'oo'); await C.waitForFunction(() => window.orbiflow.state().sig === 'oo'); await waitFrames(C, 2);
  ok(beforeOo && await C.evaluate(() => (window.orbiflow.collar() || []).filter(Boolean).length === 4 && !document.getElementById('print-pick').disabled), 'a surface with no cone point (oo) has its chainmail too: four rims');
  await C.context().close();
  // his ask, Mon 30 Nov 2026: "use different colors for the dashed line connecting the two points I selected and the cut
  // that separates them. Use the same color for the dashed line of the cut and the button which says Cut"
  const Q = (await open({ viewport: { width: 1440, height: 900 } }, 'k=33333')).page;
  // (by night and by day: each has its own colour for that button. The page was light when this was written and has been dark by itself since
  //  Fri 11 Dec 2026, and until Sun 27 Dec the day's colour stood here as a number)
  const dashed = {};
  for (const theme of ['dark', 'light']) {
    await Q.evaluate((theme) => { window.orbiflow.setTheme(theme); window.orbiflow.choose(null); window.orbiflow.choose({ f: 0 }); }, theme); await rest(Q);
    await snap(Q, 'one');
    await Q.evaluate(() => window.orbiflow.choose({ f: 1 })); await rest(Q);
    await snap(Q, 'two');
    dashed[theme] = await Q.evaluate(() => {
      const b = document.getElementById('cut'), button = getComputedStyle(b).backgroundColor, c = button.match(/\d+/g).map(Number);
      const count = (d) => { let n = 0; for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 30) n++; return n; };
      return { px: b.disabled ? 0 : count(window.__two) - count(window.__one), button };
    });
  }
  ok(dashed.dark.px > 300 && dashed.light.px > 300 && dashed.dark.button !== dashed.light.button, 'with two chosen, the cut round them is dashed in the colour of the Cut button (the arc between them stays in ink)', `(${Object.entries(dashed).map(([theme, x]) => `${theme}: ${x.px} pixels of its ${x.button} appear in the pattern`).join('; ')})`);
  await Q.context().close();
}, 24);
