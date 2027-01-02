import { section, ok, waitFrames, settled, open, state, rest } from '../harness.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

section('his note with a screen of oooo, Sun 29 Nov 2026: "Can you make sure that the URL encoded whatever I\'m doing on the screen"', async () => {
  // (with the first pair of pants in the middle, as oooo opened until Fri 1 Jan 2027: about the middle of its tile, where it opens now, cut 7 is never far)
  const { ctx, page: A } = await open({ viewport: { width: 1440, height: 1500 } }, 'k=oooo&v=0_-1.5707963268_0.5554884231_1.5707963268');
  await A.waitForFunction(() => window.orbiflow.state().sig === 'oooo'); await waitFrames(A, 2);
  await A.evaluate(() => { const f = window.orbiflow; f.choose({ c: 1, s: 0 }); f.choose({ c: 1, s: 1 }); f.cut(); }); await settled(A);
  await A.evaluate(() => { const f = window.orbiflow; f.choose({ c: 2, s: 0 }); f.choose({ c: 2, s: 1 }); f.cut(); }); await settled(A);
  let sA = await state(A);
  await A.evaluate(([a, b]) => { const f = window.orbiflow; f.choose({ c: a }); f.choose({ c: b }); f.cut(); }, [sA.cuts[4].id, sA.cuts[5].id]); await settled(A);
  sA = await state(A);
  const c7 = sA.cuts[6].id;
  ok(sA.cuts.length === 7 && sA.cuts[6].sides.map((x) => x.length).join() === '4,4', 'oooo with his three cuts: cut 7 parts handles 1 and 2 from handles 3 and 4');
  // a slider moved as a drag moves it: input after input, and no letting go until told
  const drag = async (id, which, to, { steps = 10, release = true } = {}) => {
    const q = `#${which}${id}`, from = Number(await A.inputValue(q));
    for (let i = 1; i <= steps; i++) { await A.evaluate(([q, v]) => { const el = document.querySelector(q); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); }, [q, from + ((to - from) * i) / steps]); await A.waitForTimeout(35); }
    if (release) { await A.evaluate((q) => document.querySelector(q).dispatchEvent(new Event('change', { bubbles: true })), q); await waitFrames(A, 2); }
  };
  const inSight = () => A.evaluate(() => window.orbiflow.scene().cones.filter((c) => c.p[2] < Math.cosh(2.4)).map((c) => [c.f, c.p]));
  const movedOf = async (before) => { const now = await A.evaluate(() => window.orbiflow.scene().cones.map((c) => [c.f, c.p])); return before.filter(([f, p]) => !now.some(([g, q]) => g === f && p[2] * q[2] - p[0] * q[0] - p[1] * q[1] < 1 + 5e-9)).length; };
  // From where the picture stands the Twist of cut 7 moves nothing in plain sight: what it moves is at the rim. At
  // first the page only said so and flashed the target; he read that as a fault again the next day (Mon 30 Nov 2026,
  // "moving the 2 controls doesn't seem to do anything"), and from then the picture slid to the cut while its slider
  // moved. On Fri 11 Dec 2026, 21:59, he took that back: "don't do it automatically. I already have a centering
  // button in there. So I want to be able to twist different handles without moving the pattern location." And of the
  // sentence about it, 22:00: "removed the need to have this message ... so we can get rid of that message." Now the
  // picture stays and nothing is said; the target on its card, lit, brings the cut to the middle.
  const gapOf = (id) => A.evaluate((id) => { let best = 9; for (const l of window.orbiflow.scene().lines) if (String(l.c) === String(id)) best = Math.min(best, Math.asinh(Math.abs(l.n[2]))); return best; }, id);
  let seen = await inSight();
  const farOff = await gapOf(c7), viewFar = await A.evaluate(() => window.orbiflow.model().st.view.join()), saidWas = (await A.textContent('#status')) || '';
  await A.hover(`.card[data-cut="${c7}"]`); await A.focus(`#tw${c7}`); await waitFrames(A, 2);
  ok(farOff > 1.5 && (await A.evaluate(() => window.orbiflow.model().st.view.join())) === viewFar, 'cut 7 is far from the middle of the pattern; pointing at its card, or putting the keys on its slider, moves nothing', `(its nearest line passes ${farOff.toFixed(2)} from the centre, ${seen.length} commas in sight)`);
  await drag(c7, 'tw', 0.15, { release: false });
  ok((await state(A)).gliding === null && (await gapOf(c7)) > 1.5, 'its Twist moved, nothing in sight moved with it: the picture stays where it is and does not set out for cut 7', `(its line ${(await gapOf(c7)).toFixed(2)} from the centre)`);
  await A.evaluate((q) => document.querySelector(q).dispatchEvent(new Event('change', { bubbles: true })), `#tw${c7}`); await settled(A);
  const saidFar = (await A.textContent('#status')) || '', litFar = await A.evaluate((id) => { const k = document.querySelector(`.card[data-cut="${id}"] .show`); return !!k && k.dataset.far === '1'; }, c7);
  ok((await gapOf(c7)) > 1.5 && saidFar === saidWas && !/cut 7|at the rim|target/i.test(saidFar) && litFar, 'and it has not gone there when the slider is let go; the page says nothing of it (his note of Fri 11 Dec 2026, 22:00), and the target on its card is lit', `(the line passes ${(await gapOf(c7)).toFixed(2)} from the centre; "${saidFar.slice(0, 80)}"; lit ${litFar})`);
  const swiped = await gapOf(c7);
  const viewBefore = await A.evaluate(() => window.orbiflow.model().st.view.join());
  await A.hover(`.card[data-cut="${sA.cuts[4].id}"]`); await A.focus(`#tw${sA.cuts[5].id}`); await waitFrames(A, 2);
  ok((await A.evaluate(() => window.orbiflow.model().st.view.join())) === viewBefore, 'pointing at another card, or putting the keys on another slider, moves the pattern not at all');
  await A.click(`.card[data-cut="${c7}"] .show`); await settled(A);
  const gap = await A.evaluate((id) => { let best = 9; for (const l of window.orbiflow.scene().lines) if (String(l.c) === String(id)) best = Math.min(best, Math.asinh(Math.abs(l.n[2]))); return best; }, c7);
  ok(swiped > 0.8 && gap < 0.01 && /middle/.test(await A.textContent('#status')), 'the target on its card brings cut 7 to the middle of the pattern, and the page says so', `(its line passed ${swiped.toFixed(2)} from the centre, and passes ${gap.toFixed(4)})`);
  seen = await inSight();
  await drag(c7, 'tw', -0.2);
  const n7 = await movedOf(seen);
  ok(n7 >= 1 && n7 < seen.length && (await state(A)).gliding === null, 'and now its Twist moves what lies across it, in plain sight, while the side the picture stands on keeps still: the picture slides no more', `(${n7} of ${seen.length} commas in sight move)`);
  // ---- the address: everything on the screen
  const box3 = await A.locator('#c3').boundingBox(), box2 = await A.locator('#c2').boundingBox();
  await A.mouse.move(box3.x + box3.width / 2, box3.y + box3.height / 2); await A.mouse.down(); await A.mouse.move(box3.x + box3.width / 2 + 80, box3.y + box3.height / 2 + 26, { steps: 6 }); await A.mouse.up();
  await A.mouse.move(box2.x + box2.width / 2, box2.y + box2.height / 2); await A.mouse.down(); await A.mouse.move(box2.x + box2.width / 2 - 60, box2.y + box2.height / 2 + 45, { steps: 6 }); await A.mouse.up();
  await A.evaluate((id) => { window.orbiflow.choose(null); window.orbiflow.choose({ c: id }); window.orbiflow.choose({ c: 3, s: 1 }); }, c7);
  await rest(A); await A.waitForTimeout(350);
  sA = await state(A);
  const addr = sA.address;
  ok(/&v=/.test(addr) && /&eye=/.test(addr) && /&g=/.test(addr) && /&s=/.test(addr) && !/cuts=/.test(addr) && /^[A-Za-z0-9_.=&\/*-]+$/.test(addr), 'the address holds where the pattern stands, where the figure is looked at from, how it stands and what is chosen', `(${addr.length} characters)`);
  ok((await A.evaluate(() => decodeURIComponent(location.hash.slice(1)))) === addr, 'and it is what the address bar shows');
  const shot = (pg) => pg.evaluate(() => { const S = window.orbiflow.stage, pts = []; for (const p of S.pose.pieces) { pts.push(p.c); for (const e of p.ends) pts.push(e.tip || e.rimC); } const d = window.orbiflow.shot().data; return { pts, eye: [...S.q, S.view.zoom], px: Array.from(d.filter((_, i) => i % 4 === 0 && (i / 4) % 7 === 0)), chips: [...document.querySelectorAll('.feat')].map((b) => b.textContent.trim() + (b.dataset.inside ? '.' : '') + b.getAttribute('aria-pressed')).join(' '), cards: [...document.querySelectorAll('.card')].map((el) => el.querySelector('.card-pick').getAttribute('aria-label') + [...el.querySelectorAll('output')].map((o) => o.textContent).join('/')).join(' '), sub: document.getElementById('sub3').textContent }; });
  const B = (await open({ viewport: { width: 1440, height: 1500 } }, addr)).page;
  await rest(B); await waitFrames(B, 2); await waitFrames(A, 2);
  const a1 = await shot(A), b1 = await shot(B), sB = await state(B);
  const far3 = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  const off = Math.max(...a1.pts.map((u) => Math.min(...b1.pts.map((v) => far3(u, v)))));
  let dpx = 0; for (let i = 0; i < a1.px.length; i++) if (Math.abs(a1.px[i] - b1.px[i]) > 40) dpx++;
  ok(sB.address === addr && sB.sel.length === 2 && a1.chips === b1.chips && a1.cards === b1.cards && a1.sub === b1.sub, 'a page opened on that address shows the same cards, the same chips and the same two chosen', sB.address === addr ? '' : `(${sB.address})`);
  // (Two things are chosen, so each page draws the cut round them, dashed: at whichever of that cut's copies it
  // worked out when they were chosen. A page opened on the address may draw another copy of it than the page that
  // was led there by hand: two thin arcs, 0.3 to 0.5 % of the pixels, or none (seen as 0, 0.341, 0.363, 0.372, 0.391
  // and 0.470 in seven runs; the print itself came out the same to the pixel every time). A print that stood
  // anywhere else differs along every outline it has: several per cent.)
  ok(a1.px.length === b1.px.length && dpx / a1.px.length < 0.008, 'the same pattern, where it stood', `(${((100 * dpx) / a1.px.length).toFixed(3)} % of its pixels differ)`);
  ok(a1.pts.length === b1.pts.length && off < 4e-3 && Math.hypot(...turnBy(a1.eye, b1.eye)) < 3e-3 && Math.abs(a1.eye[4] - b1.eye[4]) < 2e-3, 'and the same figure, standing as it stood and seen from where he looked', `(the tip or rim farthest from its place: ${off.toFixed(5)})`);
  // his ask, Sun 29 Nov 2026: "for the twist controls, allow two fingered drag on trackpad to adjust them"
  {
    // (seven cards in one column beside the picture: the last lies below the fold, and is scrolled to as a hand would)
    const sel = `#tw${c7}`;
    await A.locator(sel).scrollIntoViewIfNeeded(); await waitFrames(A, 2);
    const bx = await A.locator(sel).boundingBox(), v0 = Number(await A.inputValue(sel));
    await A.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
    for (let i = 0; i < 8; i++) { await A.mouse.wheel(-6, 0); await A.waitForTimeout(16); }
    const v1 = Number(await A.inputValue(sel)), want = v0 + 48 / bx.width;
    ok(Math.abs(v1 - want) < 0.004 && Math.abs((await state(A)).cuts[6].tw - v1) < 1e-9 && (await A.locator(`.card[data-cut="${c7}"] output`).nth(1).textContent()) === v1.toFixed(3), 'two fingers dragged to the right on a Twist move it as far as the fingers went, and the shape with it', `(${v0.toFixed(3)} to ${v1.toFixed(3)}, a knob's travel of 48 px)`);
    await A.waitForTimeout(450);
    ok(new RegExp(`3\\.6_${String(Math.round(v1 * 1e5) / 1e5).replace('.', '\\.')}_7`).test(await A.evaluate(() => decodeURIComponent(location.hash))), 'when the fingers rest the address has the new Twist');
    const y0 = await A.evaluate(() => window.scrollY);
    for (let i = 0; i < 6; i++) { await A.mouse.wheel(0, 30); await A.waitForTimeout(16); }
    await A.waitForTimeout(260);
    const canScroll = await A.evaluate(() => document.documentElement.scrollHeight > window.innerHeight + 60);
    ok(Number(await A.inputValue(sel)) === v1 && (!canScroll || (await A.evaluate(() => window.scrollY)) > y0), 'two fingers dragged up or down there scroll the page and leave the Twist alone', canScroll ? '' : '(the page is too short to scroll here)');
    // on the label or the number of the row it works as well; and two fingers over a Length move it as they move a Twist
    const lab = await A.locator(`.card[data-cut="${c7}"] label[for="tw${c7}"]`).boundingBox();
    await A.mouse.move(lab.x + lab.width / 2, lab.y + lab.height / 2);
    for (let i = 0; i < 5; i++) { await A.mouse.wheel(8, 0); await A.waitForTimeout(16); }
    const v2 = Number(await A.inputValue(sel));
    const lb = await A.locator(`#len${c7}`).boundingBox(), l0 = await A.inputValue(`#len${c7}`);
    await A.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2);
    for (let i = 0; i < 5; i++) { await A.mouse.wheel(-8, 0); await A.waitForTimeout(16); }
    await A.waitForTimeout(260);
    const l1 = Number(await A.inputValue(`#len${c7}`)), lr = await A.evaluate((q) => { const el = document.querySelector(q); return Number(el.max) - Number(el.min); }, `#len${c7}`);
    ok(Math.abs(v2 - (v1 - 40 / bx.width)) < 0.004 && Math.abs((l1 - Number(l0)) - (40 * lr) / lb.width) < 0.02 * lr, 'the same from anywhere on the Twist row (to the left: back); and a Length is moved the same way (since Fri 4 Dec 2026: "the control should be uniform")', `(the Length went ${(l1 - Number(l0)).toFixed(3)}, a knob's travel of 40 px)`);
    await A.waitForTimeout(300);
  }
  // without letting go of a slider the address follows, a little behind
  await drag(1, 'tw', 0.31, { release: false }); await A.waitForTimeout(600);
  ok(/c=2_0\.31_1_o0\//.test(await A.evaluate(() => decodeURIComponent(location.hash))), 'while a slider is still held, the address already has its value');
  await B.context().close(); await ctx.close();
  // an address from before today (commas between the cuts, no view) still opens
  const O = (await open({ viewport: { width: 1280, height: 800 } }, 'k=o33&p=aAb.01b&c=2_0.3_1_o0,3.6_0.1_2')).page;
  const sO = await state(O);
  ok(sO.sig === 'o33' && sO.cuts.length === 2 && Math.abs(sO.cuts[0].tw - 0.3) < 1e-4 && Math.abs(sO.cuts[1].tw - 0.1) < 1e-4, 'an address written before today (commas between the cuts) still opens');
  await O.context().close();
}, 18);
