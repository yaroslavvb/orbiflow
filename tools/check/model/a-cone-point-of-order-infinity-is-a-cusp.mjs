import {
  section, ok, waitFrames, settled, open, state, pickPrint, pick, snap, diff, inked, named, setRange,
} from '../harness.mjs';
import { endAt } from '../helpers/end-at.mjs';

section('∞ (his ask, Tue 1 Dec 2026: "implement the "infinity" symbol (maybe with an easier way to enter it)"): a cone point of order infinity is a cusp', async () => {
  const { page: C } = await open({ viewport: { width: 1280, height: 860 } }, 'k=23i', true);
  let cs = await state(C);
  ok(cs.sig === '23∞' && cs.print === 'chain' && !cs.pane && (await inked(C, 'c2')) > 12 && /a cusp/.test(await C.textContent('#status')) && (await C.inputValue('#custom-in')) === '23∞' && (await C.getAttribute('#custom-in', 'data-on')) === '1', 'the address k=23i opens 23∞: a cusp, drawn in the chainmail, and the field says it');
  ok((await named(C)) === 'P2 Q3 R∞' && (await C.evaluate(() => window.orbiflow.stage.pose.pieces[0].ends.filter((e) => e.cusp).length)) === 1, 'on the surface the cusp is a horn, named R∞');
  // typed: the letter i turns into ∞ in the field; the address writes it as i
  await C.fill('#custom-in', ''); await C.type('#custom-in', '33ii'); await C.waitForFunction(() => window.orbiflow.state().sig === '33∞∞'); await waitFrames(C, 2);
  cs = await state(C);
  ok((await C.inputValue('#custom-in')) === '33∞∞' && cs.sig === '33∞∞' && /^k=33ii&/.test(cs.address) && !/∞/.test(cs.address), 'typing 33ii gives 33∞∞, and an address with no ∞ in it', cs.address.slice(0, 40));
  await C.fill('#custom-in', '2'); await C.type('#custom-in', 'ii'); await C.waitForFunction(() => window.orbiflow.state().sig === '2∞∞'); await waitFrames(C, 2);
  cs = await state(C);
  ok((await C.inputValue('#custom-in')) === '2∞∞' && cs.sig === '2∞∞' && (await C.evaluate(() => document.activeElement === document.getElementById('custom-in') && !document.getElementById('inf-key'))), 'the field has no ∞ key: after a 2, the letter i typed twice gives 2∞∞');
  await C.fill('#custom-in', '37'); await C.press('#custom-in', 'Home'); await C.press('#custom-in', 'ArrowRight'); await C.type('#custom-in', 'i'); await C.waitForFunction(() => document.getElementById('custom-in').value === '3∞7'); await waitFrames(C, 2);
  ok((await C.inputValue('#custom-in')) === '3∞7' && (await C.evaluate(() => document.getElementById('custom-in').selectionStart)) === 2 && [...(await state(C)).sig].sort().join('') === '37∞', 'an i typed between two digits turns into ∞ there, and the caret stands after it: 3∞7');
  await C.fill('#custom-in', '2'); await C.type('#custom-in', 'ii'); await C.waitForFunction(() => window.orbiflow.state().sig === '2∞∞'); await waitFrames(C, 2);
  await C.fill('#custom-in', '22i'); await C.waitForFunction(() => window.orbiflow.state().sig === '22∞'); await waitFrames(C, 2);
  ok((await state(C)).sig === '22∞' && (await state(C)).kind === 'E' && (await inked(C, 'c2')) > 4, '22∞ opens directly as a Euclidean frieze');
  await C.fill('#custom-in', '3*i'); await C.waitForFunction(() => window.orbiflow.state().sig === '3*∞'); await waitFrames(C, 2);
  ok((await state(C)).sig === '3*∞' && (await state(C)).kind === 'H' && (await inked(C, 'c2')) > 4, '3∗∞ opens directly as a hyperbolic cone-plus-ideal-corner orbifold');
  // (his notes of the evening of Thu 3 Dec 2026: "I should be able to use S instead of a star. So if I type S, it
  // automatically convert it into asterisk, just like I converts to infinity"; and, of the examples that stand in gray
  // in the empty field: "One of the examples highlighted in gray should be something using letter I. So people try it
  // and they see that I, when you type I, it turns, it becomes infinity")
  await C.fill('#custom-in', ''); await C.type('#custom-in', '333s'); await C.waitForFunction(() => window.orbiflow.state().sig === '333*'); await waitFrames(C, 2);
  cs = await state(C);
  ok((await C.inputValue('#custom-in')) === '333∗' && cs.sig === '333*' && /^k=333\*&/.test(cs.address), 'the letter s typed turns into ∗ in the field, as i turns into ∞: 333s gives 333∗', cs.address.slice(0, 40));
  await C.fill('#custom-in', ''); await C.type('#custom-in', '22S22'); await C.waitForFunction(() => window.orbiflow.state().sig === '22*22'); await waitFrames(C, 2);
  ok((await C.inputValue('#custom-in')) === '22∗22' && (await state(C)).sig === '22*22', 'a capital S does the same: 22S22 gives 22∗22');
  await C.fill('#custom-in', '37'); await C.press('#custom-in', 'Home'); await C.press('#custom-in', 'ArrowRight'); await C.type('#custom-in', 's'); await C.waitForFunction(() => document.getElementById('custom-in').value === '3∗7'); await waitFrames(C, 2);
  ok((await C.evaluate(() => document.getElementById('custom-in').selectionStart)) === 2, 'an s typed between two digits turns into ∗ there, and the caret stands after it: 3∗7');
  { const hint = await C.getAttribute('#custom-in', 'placeholder'), list = /^(\d.+)$/.exec(hint || ''), tried = [];
    for (const ex of list ? list[1].split(', ') : []) {
      const want = ex.replace(/i/g, '∞').replace(/s/g, '*').replace(/\.$/, '•');   // (a rosette's dot is written as a bullet)
      await C.fill('#custom-in', ''); await C.type('#custom-in', ex);
      const got = await C.waitForFunction((w) => window.orbiflow.state().sig === w, want, { timeout: 4000 }).then(() => true, () => false);
      await waitFrames(C, 2);
      tried.push(`${ex} ${got ? 'opens ' + (await C.inputValue('#custom-in')) : 'opens nothing'}`);
    }
    // (since his note of Sun 13 Dec 2026, 11:59, n-1213-115904, typing '.' for a rosette turns it into '•' in #custom-in too)
    ok(!!list && /\b\d+i\b/.test(list[1]) && /\b\d+s\b/.test(list[1]) && tried.length >= 3 && tried.every((t) => / opens [^n]/.test(t)) && tried.some((t) => /∞$/.test(t)) && tried.some((t) => /∗$/.test(t)) && tried.some((t) => /^5\. opens 5•$/.test(t)), 'the gray examples of an emptied field: one is written with the letter i, one with the letter s and one with a dot at its end, and each, typed as it stands there, opens the surface it names (the i an ∞, the s a ∗, the dot a rosette)', `("${hint}": ${tried.join('; ')})`);
  }
  // four cusps: choose one in the pattern (a tap inside its horocycle), one on the surface (its horn), and cut
  await pick(C, '∞∞∞∞'); await C.waitForFunction(() => window.orbiflow.state().sig === '∞∞∞∞'); await settled(C);
  const inHoro = (f) => C.evaluate((f) => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect(), R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2), sc = window.orbiflow.scene();
    const b = sc.ideal.filter((q) => q.f === f).sort((u, v) => u.X[2] - v.X[2])[0], z = b.X[2], r0 = (z - 1) / (z + 1), rc = (1 + r0) / 2, dl = Math.hypot(b.X[0], b.X[1]);
    return [r.left + r.width / 2 + (R * rc * b.X[0]) / dl, r.top + r.height / 2 - (R * rc * b.X[1]) / dl];
  }, f);
  await snap(C, 'cusp0');
  let at = await inHoro(0);
  await C.mouse.click(at[0], at[1]); await waitFrames(C, 2);
  ok((await state(C)).sel.join() === 'f0', 'a tap inside a cusp\'s horocycle chooses the cusp');
  // (the horns are those of the shape that the scissors cut; until Thu 24 Dec 2026 they were spikes on a ball)
  for (const f of [3, 1]) {
    if (!(await state(C)).sel.includes('f0')) { at = await inHoro(0); await C.mouse.click(at[0], at[1]); await waitFrames(C, 2); }
    const sp = await endAt(C, 'f' + f);
    if (!sp) continue;
    await C.mouse.click(sp[0], sp[1]); await waitFrames(C, 2);
    if ((await state(C)).sel.length === 2) break;
  }
  cs = await state(C);
  ok(cs.sel.length === 2 && cs.canCut && /the cut round them is \d/.test(await C.textContent('#sub3')), 'a tap on a horn chooses another: the cut round the two is offered', cs.sel.join('+'));
  await C.click('#cut'); await settled(C);
  cs = await state(C);
  await C.evaluate(() => window.orbiflow.choose(null)); await waitFrames(C, 2);
  await snap(C, 'cusp1');
  const movedK = await diff(C, 'cusp0', 'cusp1');
  ok(cs.cuts.length === 1 && Math.abs(cs.cuts[0].len - 2 * Math.acosh(3)) < 2e-3, 'Cut: the cut round two neighbouring cusps of ∞∞∞∞ is 2 acosh 3 = 3.525 long', cs.cuts.map((c) => c.len.toFixed(4)).join());
  ok(movedK < 0.004, 'the cut leaves the chainmail where it was', '(' + (100 * movedK).toFixed(3) + ' % of its pixels differ)');
  await setRange(C, 1, 0.21); await waitFrames(C, 2);
  await snap(C, 'cusp2');
  ok((await diff(C, 'cusp1', 'cusp2')) > 0.02 && Math.abs((await state(C)).cuts[0].tw - 0.21) < 1e-9, 'its Twist moves the pattern');
  // the commas of a cusp, drawn by the page itself
  await pickPrint(C, 'commas'); await C.waitForFunction(() => window.orbiflow.state().print === 'commas'); await waitFrames(C, 2);
  cs = await state(C);
  ok(cs.print === 'commas' && !cs.pane && (await inked(C, 'c2')) > 4, 'the commas of four cusps are drawn by the page itself');
  await pickPrint(C, 'chain'); await C.waitForFunction(() => window.orbiflow.state().print === 'chain'); await waitFrames(C, 2);
  // swiped into a cusp, again and again: the picture stops a little way in, and stays a picture.
  await C.click('#reset2'); await settled(C);
  const deep = () => C.evaluate(() => { const sc = window.orbiflow.scene(), m = window.orbiflow.model(); let b = null; for (const q of sc.ideal) if (!b || q.X[2] < b.X[2]) b = q; return { depth: -Math.log(b.X[2]), dir: [b.X[0] / b.X[2], b.X[1] / b.X[2]], ang: (Math.atan2(b.X[1], b.X[0]) * 180) / Math.PI, ok: m.st.view.every(Number.isFinite) }; });
  let angMid = 0;
  for (let k = 0; k < 4; k++) {
    const d = await deep();
    if (k === 2) angMid = d.ang;
    await C.evaluate(async ([dx, dy]) => { const c = document.getElementById('c2'), r = c.getBoundingClientRect(), frame = () => new Promise((res) => requestAnimationFrame(() => res())); for (let i = 0; i < 10; i++) { c.dispatchEvent(new WheelEvent('wheel', { deltaX: dx, deltaY: dy, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true })); await frame(); } for (let i = 0; i < 30; i++) await frame(); }, [60 * d.dir[0], -60 * d.dir[1]]);
  }
  await settled(C);
  const dd = await deep();
  ok(dd.ok && dd.depth > 1.9 && dd.depth < 2.001 && (await inked(C, 'c2')) > 4, 'swiped into a cusp four times: the middle stands 2 inside its horocycle and no deeper, the picture whole', 'depth ' + dd.depth.toFixed(3));
  { const turn = Math.abs(((dd.ang - angMid + 540) % 360) - 180); ok(turn < 2, 'held against the cusp for two swipes more, the picture stands still', `(the cusp is seen ${turn.toFixed(2)} degrees from where it was)`); }
  await C.click('#reset2'); await waitFrames(C, 2);
  ok((await deep()).depth < 0, 'Centre brings the picture back out');
  // the address brings it all back
  const addr = (await state(C)).address;
  const { page: C2 } = await open({ viewport: { width: 1280, height: 860 } }, addr, true);
  const c2 = await state(C2);
  ok(c2.sig === '∞∞∞∞' && c2.cuts.length === 1 && Math.abs(c2.cuts[0].tw - 0.21) < 1e-4 && Math.abs(c2.cuts[0].len - 2 * Math.acosh(3)) < 2e-3, 'the address brings the cut surface back');
  await C2.context().close();
  // a torus with one cusp: its waist is the one curve, with the one Length and Twist
  await C.fill('#custom-in', ''); await C.type('#custom-in', 'oi'); await C.waitForFunction(() => window.orbiflow.state().sig === 'o∞'); await waitFrames(C, 2);
  cs = await state(C);
  await snap(C, 'oi0');
  await setRange(C, 1, 0.3); await waitFrames(C, 2);
  await snap(C, 'oi1');
  ok(cs.sig === 'o∞' && cs.cuts.length === 1 && cs.cuts[0].o === 0 && (await diff(C, 'oi0', 'oi1')) > 0.02, 'o∞, a torus with one cusp: one card, the waist, whose Twist moves the pattern');
  await C.context().close();
  const { page: Cp } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=iiii', true);
  ok(await Cp.evaluate(() => { const k = document.getElementById('famous-key').getBoundingClientRect(), f = document.getElementById('custom-in').getBoundingClientRect(); return document.documentElement.scrollWidth <= window.innerWidth && k.width >= 30 && k.height >= 28 && k.right <= f.right + 1 && k.left > f.left && !document.getElementById('inf-key'); }) && (await inked(Cp, 'c2')) > 4, 'a phone: ∞∞∞∞ is drawn, nothing sticks out sideways, and the book of the famous ones sits in the field, where the ∞ key was');
  await Cp.context().close();
}, 14);
