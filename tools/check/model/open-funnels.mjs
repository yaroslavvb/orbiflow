import {
  section, errors, ok, waitFrames, settled, open, state, pickPrint, rest, pick, snap, diff, inked, setRange, addressBar,
} from '../harness.mjs';
import { stands, mouthOf, nearestEye, onScreen } from '../helpers/cut-shape.mjs';

section('open funnels', async () => {
  const { ctx: fc, page: F } = await open({ viewport: { width: 1280, height: 900 } }, 'k=3333', true);
  const place = () => F.evaluate(() => { const sc = window.orbiflow.scene(); let d = 0; for (const l of sc.funnels || []) if (l.n[2] > 0) d = Math.max(d, Math.asinh(l.n[2])); return { depth: d, finite: window.orbiflow.model().st.view.every(Number.isFinite), cones: sc.cones.length, funnels: (sc.funnels || []).length }; });
  const funnelAt = (deep) => F.evaluate((deep) => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect(), R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2), sc = window.orbiflow.scene();
    const l = (sc.funnels || []).filter((q) => q.n[2] < 0).sort((a, b) => b.n[2] - a.n[2])[0];
    if (!l) return null;
    const n = l.n, s = Math.sqrt(1 + n[2] * n[2]), foot = [(n[2] * n[0]) / s, (n[2] * n[1]) / s, s], q = foot.map((v, k) => v * Math.cosh(deep) - n[k] * Math.sinh(deep));
    return { x: r.left + r.width / 2 + (R * q[0]) / (1 + q[2]), y: r.top + r.height / 2 - (R * q[1]) / (1 + q[2]), c: l.c, f: l.f };
  }, deep);
  const pixel = (pt) => F.evaluate(([x, y]) => { const c = document.getElementById('c2'), r = c.getBoundingClientRect(), sh = window.orbiflow.shot(), k = sh.w / r.width, i = 4 * (Math.round((y - r.top) * k) * sh.w + Math.round((x - r.left) * k)); return [sh.data[i], sh.data[i + 1], sh.data[i + 2]]; }, pt);
  const dragBy = async (dx, dy) => { const b = await F.locator('#c2').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await F.mouse.move(x, y); await F.mouse.down(); for (let i = 1; i <= 10; i++) { await F.mouse.move(x + (dx * i) / 10, y + (dy * i) / 10); await F.waitForTimeout(16); } await F.waitForTimeout(140); await F.mouse.up(); await rest(F); };
  // (the way into the funnel from the middle of the picture, as a drag of the picture on the screen: the funnel the
  // middle stands in, or with none the funnel of the tile the page stands on, whose cuff a slider holds in its place
  // (tree.js, setLength); turned by `skew`. The picture goes the other way from the eye. In strokes of 40 px, the way
  // asked anew for each: a surface with a funnel is aimed (funnel-aim.js, AIM), and a stroke across the way to the end it
  // keeps swings the picture as it goes, so a long stroke ends somewhere else than where it set out for. A px here is
  // one of a disc 580 px across, as this window had it when the strokes were measured: what a stroke does goes by the
  // disc, and a wide window's picture is larger since Sat 12 Dec 2026.)
  const dragInto = async (len, skew = 0) => {
    const unit = await F.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return (0.94 * Math.min(r.width, r.height)) / 580; });
    for (let left = len; left > 0.5; left -= 40) {
      const e = await F.evaluate((skew) => {
        const all = (window.orbiflow.scene().funnels || []).slice().sort((a, b) => b.n[2] - a.n[2]);
        let l = all[0];
        if (l && !(l.n[2] > 0)) {
          const mm = window.orbiflow.model(), M = mm.geo.M[mm.st.root], c = mm.geo.hex[mm.st.root].centre;
          const at = [0, 1, 2].map((r) => M[3 * r] * c[0] + M[3 * r + 1] * c[1] + M[3 * r + 2] * c[2]);
          const off = (q) => Math.abs(at[0] * q.n[0] + at[1] * q.n[1] - at[2] * q.n[2]);
          l = all.slice().sort((a, b) => off(a) - off(b))[0];
        }
        if (!l) return null;
        const h = Math.hypot(l.n[0], l.n[1]) || 1, x = -l.n[0] / h, y = -l.n[1] / h, c = Math.cos(skew), sn = Math.sin(skew);
        return [c * x - sn * y, sn * x + c * y];
      }, skew);
      if (!e) return false;
      const step = Math.min(40, left) * unit;
      await dragBy(-e[0] * step, e[1] * step);
    }
    return true;
  };
  await F.fill('#custom-in', '23f'); await F.waitForFunction(() => window.orbiflow.state().sig === '23f' && !window.orbiflow.state().moving); await waitFrames(F, 2);
  let fs1 = await state(F);
  ok(fs1.sig === '23f' && fs1.feats.join() === 'f0,f1,c1' && fs1.cuts.length === 1 && fs1.cuts[0].open === 1 && fs1.cuts[0].mir === 0, 'typing 23f opens it: two cone points and an open funnel, which is a feature', `(${fs1.sig}: ${fs1.feats.join()})`);
  ok((await F.locator('.feat').allTextContents()).join(' ') === 'P2 Q3 f' && (await F.locator('.card input[type=range]').count()) === 1 && (await F.locator('.card .join').count()) === 0 && /funnel/.test(await F.getAttribute('.card .card-pick', 'aria-label')), 'the funnel has a chip, f, and a card with a Length and nothing else (what the card is called says that it is the funnel\'s)');
  ok(/nothing to cut/.test(await F.textContent('#sub3')) && (await F.locator('.feat[data-inside="1"]').count()) === 3, 'three features are one pair of pants, with nothing to cut: every chip is gray');
  // (with the scissors on, the surface is the shape that they cut since Thu 24 Dec 2026, body-figure.js: the neck and the bell are read off that. The bell was told by its number until then, 1.77 times its neck; so wide it is still)
  await rest(F);
  let bellOf = mouthOf(await stands(F), 'c1');
  ok(await F.evaluate(() => { const sc = window.orbiflow.scene(); return sc.funnels.length >= 2 && sc.funnels.every((l) => l.f === 2) && !sc.lines.some((l) => l.mirror); }) && bellOf && bellOf.lip > 1.5 * bellOf.neck, 'its cuffs are in the pattern, each with the funnel beyond it, and nothing is reflected in them; on the surface it is a neck that flares into a bell', bellOf ? `(its lip is ${(bellOf.lip / bellOf.neck).toFixed(2)} times as wide as its neck)` : '(no open end)');
  ok(!fs1.pane && fs1.print === 'chain' && (await inked(F, 'c2')) > 12, 'the chainmail of a surface with a funnel is drawn by the page itself, over the tint of the funnel', `(by its WebGL2 layer: ${!!fs1.chainGL})`);
  {
    // (how much of the funnel's green lies over the ground at a place of it, and how far its colour is from being just that: by night, as the page opens since Fri 11 Dec 2026, on black, and by day. Until Sun 27 Dec this asked for the light ground's numbers alone)
    const tintAt = async (at) => {
      const px = await pixel([at.x, at.y]), ground = await F.evaluate(() => (document.documentElement.dataset.theme === 'light' ? [243, 250, 248] : [0, 0, 0]));
      const way = [0, 158, 115].map((v, k) => v - ground[k]), much = px.reduce((t, v, k) => t + (v - ground[k]) * way[k], 0) / way.reduce((t, v) => t + v * v, 0);
      return { px, much, off: Math.max(...px.map((v, k) => Math.abs(v - ground[k] - much * way[k]))) };
    };
    const seen = [];
    for (const theme of ['light', 'dark']) {
      await F.evaluate((t) => window.orbiflow.setTheme(t), theme); await rest(F);
      const at = await funnelAt(1.3), bare = await tintAt(at);
      await F.mouse.click(at.x, at.y); await F.waitForFunction(() => window.orbiflow.state().sel.join() === 'c1', null, { timeout: 5000 }).catch(() => null); await waitFrames(F, 2);
      seen.push({ theme, f: at.f, bare, lit: await tintAt(at), sel: (await state(F)).sel.join(), pressed: await F.locator('.feat[data-key="c1"]').getAttribute('aria-pressed') });
      if (theme === 'light') { await F.evaluate(() => window.orbiflow.choose(null)); await waitFrames(F, 2); await F.waitForTimeout(600); }       // (two clicks on one place within half a second are a zoom: src/two-taps.js)
    }
    const said = (what) => `(${seen.map((q) => `${q.theme}: rgb ${q[what].px.join(' ')}, ${(100 * q[what].much).toFixed(0)} % of the colour`).join('; ')})`;
    ok(seen.every(({ f, bare }) => f === 2 && bare.much > 0.06 && bare.much < 0.25 && bare.off < 4), 'beyond the cuff the disc is tinted in the funnel\'s colour, and the pattern does not go there', said('bare'));
    ok(seen.every(({ sel, pressed, bare, lit }) => sel === 'c1' && pressed === 'true' && lit.much > 1.4 * bare.much && lit.off < 4), 'a tap in the funnel chooses it: its chip is pressed and its tint deepens', said('lit'));
    await F.evaluate(() => window.orbiflow.choose(null)); await waitFrames(F, 2);
    bellOf = mouthOf(await stands(F), 'c1');
    const bell = bellOf && bellOf.on.length ? await onScreen(F, await nearestEye(F, bellOf.on)) : null;
    if (bell) { await F.mouse.click(bell[0], bell[1]); await waitFrames(F, 2); }
    ok(bell && (await state(F)).sel.join() === 'c1', 'a tap on the bell on the surface chooses the funnel too');
    await F.evaluate(() => window.orbiflow.choose(null)); await waitFrames(F, 2);
  }
  {
    const at0 = await place();
    let worst = 0, last = at0, okAll = at0.depth === 0 && at0.finite;
    for (let i = 0; i < 7; i++) { await dragInto(150); last = await place(); worst = Math.max(worst, last.depth); okAll = okAll && last.finite && last.funnels > 0 && (await inked(F, 'c2')) > 6; }
    ok(okAll && worst > 1.3 && worst <= 1.5 + 1e-6 && Math.abs(last.depth - worst) < 1e-6, 'the pattern can be dragged until the middle of the picture stands in the funnel: 1.5 deep at most, where it stops; the picture never goes blank', `(${worst.toFixed(4)} deep; ${last.cones} cone points in sight)`);
    const v0 = await F.evaluate(() => window.orbiflow.model().st.view.slice());
    // Start nearly along the cuff. The aim can turn as the picture moves,
    // so dragInto finds the way into the funnel again for each stroke.
    for (let i = 0; i < 3; i++) await dragInto(60, 1.4);
    const at1 = await place(), moved = await F.evaluate((v0) => { const v = window.orbiflow.model().st.view; let d = 0; for (let k = 0; k < 9; k++) d = Math.max(d, Math.abs(v[k] - v0[k])); return d; }, v0);
    ok(at1.finite && at1.depth <= 1.5 + 1e-6 && at1.depth > 1.2 && moved > 0.2, 'dragged aslant there, it slides on along the cuff and goes no deeper', `(${at1.depth.toFixed(4)} deep)`);
    const hash = await addressBar(F);
    const { ctx: rc, page: Rp } = await open({ viewport: { width: 1280, height: 900 } }, hash.slice(1), true);
    const back = await Rp.evaluate(() => { const sc = window.orbiflow.scene(); let d = 0; for (const l of sc.funnels || []) if (l.n[2] > 0) d = Math.max(d, Math.asinh(l.n[2])); return { depth: d, sig: window.orbiflow.state().sig, hash: location.hash }; });
    ok(/[&#]v=/.test(hash) && back.sig === '23f' && Math.abs(back.depth - at1.depth) < 1e-4, 'the address keeps the place: opened afresh, the picture stands as deep in the funnel', `(${back.depth.toFixed(4)} against ${at1.depth.toFixed(4)})`);
    await rc.close();
    const sweep = await F.evaluate(async () => {
      const el = document.querySelector('.card input[type=range]'), lo = Number(el.min), hi = Number(el.max), was = el.value;
      const depthOf = () => { let d = 0; for (const l of window.orbiflow.scene().funnels || []) if (l.n[2] > 0) d = Math.max(d, Math.asinh(l.n[2])); return d; };
      const coneOf = () => { let z = Infinity; for (const c of window.orbiflow.scene().cones) z = Math.min(z, c.p[2]); return Math.acosh(Math.max(1, z)); };
      let prev = null, prevC = null, worst = 0, worstC = 0, bad = 0, loC = Infinity, hiC = -Infinity;
      for (let i = 0; i <= 80; i++) {
        el.value = String(lo + ((hi - lo) * i) / 80); el.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const d = depthOf(), c = coneOf();
        if (!window.orbiflow.model().st.view.every(Number.isFinite) || !(window.orbiflow.scene().funnels || []).length || !Number.isFinite(c)) bad++;
        if (prev !== null) { worst = Math.max(worst, Math.abs(d - prev)); worstC = Math.max(worstC, Math.abs(c - prevC)); }
        prev = d; prevC = c; loC = Math.min(loC, c); hiC = Math.max(hiC, c);
      }
      el.value = was; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return { worst, worstC, bad, run: hiC - loC };
    });
    ok(sweep.bad === 0 && sweep.worst < 0.25 && sweep.worstC < 0.35 && sweep.run > 0.3, 'the cuff\'s Length moved from one end of its slider to the other while the middle stands in the funnel: the pattern changes by small steps, the place stays, and nothing goes to nothing', `(the nearest cone point moves ${sweep.run.toFixed(2)} in all, ${sweep.worstC.toFixed(3)} at most in an 80th of the run; the depth ${sweep.worst.toFixed(3)})`);
    // The wheel on ff kept stopping against this boundary (8 Dec, 12:52).
    // Even a stroke pointed mostly outwards should keep its sideways component.
    const before = await F.evaluate(() => window.orbiflow.model().st.view.slice());
    await dragInto(40, 0.75);
    const edge = await place();
    const change = await F.evaluate(v => Math.max(...window.orbiflow.model().st.view.map((x, i) => Math.abs(x - v[i]))), before);
    ok(edge.finite && Math.abs(edge.depth - 1.5) < 1e-5 && change > 0.03, 'a mostly outward drag keeps sliding along the cuff at the depth limit', `(change ${change.toFixed(3)}, depth ${edge.depth.toFixed(4)})`);
    await F.click('#reset2'); await rest(F);
    { const pc = await place(); ok(pc.depth === 0 && pc.cones > 2, 'Centre brings the pattern back under the middle', `(${pc.depth.toFixed(4)} deep; ${pc.cones} cone points in sight)`); }
  }
  {
    let bad = '';
    for (const sig of ['22f', 'of', '222f']) {
      await pick(F, sig);
      await F.waitForFunction((sig) => window.orbiflow.state().sig === sig && !window.orbiflow.state().moving, sig);
      await waitFrames(F, 2);
      const s = await state(F);
      if (s.sig !== sig || !s.feats.some((k) => k[0] === 'c') || errors.length) bad += ` ${sig}: ${s.sig} ${errors[0] || ''}`;
      for (const k of ['commas', 'weave', 'pebbles', 'rings', 'ripples', 'chain']) {
        await pickPrint(F, k);
        await F.waitForFunction((k) => window.orbiflow.state().print === k && !window.orbiflow.state().moving && (k !== 'weave' || !!window.orbiflow.weave()), k);
        await waitFrames(F, 2);
        const t = await state(F);
        if (t.print !== k || t.pane || (await inked(F, 'c2')) < 4 || errors.length) bad += ` ${sig} in ${k}${errors.length ? ': ' + errors[0] : ''}`;
      }
    }
    ok(!bad, 'the funnel surfaces among the chips (22f, of, 222f) open, and each is drawn in every print, by the page itself (using WebGL2 where available)', bad);
  }
  {
    await pick(F, '22f'); await F.waitForFunction(() => window.orbiflow.state().sig === '22f' && !window.orbiflow.state().moving); await waitFrames(F, 2);
    const g = await F.evaluate(() => { const sc = window.orbiflow.scene(), ls = sc.funnels, on = sc.cones.every((c) => Math.abs(c.p[0] * ls[0].n[0] + c.p[1] * ls[0].n[1] - c.p[2] * ls[0].n[2]) < 1e-6 * c.p[2]); return { n: ls.length, opposite: ls.length === 2 && Math.hypot(ls[0].n[0] + ls[1].n[0], ls[0].n[1] + ls[1].n[1], ls[0].n[2] + ls[1].n[2]) < 1e-9, on, cones: sc.cones.length }; });
    ok(g.n === 2 && g.opposite && g.on && g.cones >= 4 && /nothing to cut/.test(await F.textContent('#sub3')), '22f: the two cone points stand along one line, the cuff, and the funnel lies on both sides of it', `(${g.cones} cone points in sight)`);
  }
  {
    await pick(F, '222f'); await F.waitForFunction(() => window.orbiflow.state().sig === '222f' && !window.orbiflow.state().moving); await waitFrames(F, 2);
    for (let i = 0; i < 3; i++) { await snap(F, 'warm'); await waitFrames(F, 2); }
    await snap(F, 'f0');
    await F.click('.feat[data-key="c1"]'); await F.click('.feat[data-key="f2"]'); await waitFrames(F, 2);
    let s = await state(F);
    ok(s.sel.join() === 'c1,f2' && s.canCut && /f \+ R2/.test(await F.textContent('#sub3')) && /An open funnel/.test(await F.locator('.feat[data-key="c1"]').getAttribute('title')), '222f: the funnel\'s chip says what it is, and the funnel and a cone point can be cut off together');
    await F.click('#cut'); await rest(F);
    s = await state(F);
    ok(s.cuts.length === 2 && s.pieces.length === 2 && s.cuts[1].sides.map((x) => x.join()).sort().join('|') === 'f0,f1|f2,c1' && /^Cut 2: (P2 Q2 \| R2 f|R2 f \| P2 Q2)$/.test(await F.locator('#cards .card-pick').nth(1).getAttribute('aria-label')), 'the cut parts R and the funnel from P and Q (so its card is called; the page says nothing of a cut it has made, since Sun 6 Dec 2026)', `(${await F.locator('#cards .card-pick').nth(1).getAttribute('aria-label')})`);
    await F.evaluate(() => window.orbiflow.choose(null)); await waitFrames(F, 2);
    await snap(F, 'f1');
    ok((await diff(F, 'f0', 'f1')) < 0.002, 'and has not moved the pattern', `(${((await diff(F, 'f0', 'f1')) * 100).toFixed(3)} %)`);
    ok((await F.locator('.card').count()) === 2 && (await F.locator('.card .join').count()) === 1 && (await F.locator('.card input[type=range]').count()) === 3, 'the funnel\'s card has its Length; the cut\'s has a Length, a Twist and a Join');
    await setRange(F, 0, 3.6); await settled(F); await waitFrames(F, 2);
    await snap(F, 'f2');
    ok(Math.abs((await state(F)).cuts[0].len - 3.6) < 1e-9 && (await diff(F, 'f1', 'f2')) > 0.01, 'the cuff\'s Length changes the pattern');
  }
  {
    await F.fill('#custom-in', 'fff'); await F.waitForFunction(() => window.orbiflow.state().sig === 'fff' && !window.orbiflow.state().moving);
    await pickPrint(F, 'weave'); await F.waitForFunction(() => window.orbiflow.state().print === 'weave' && !!window.orbiflow.weave() && !window.orbiflow.state().moving); await waitFrames(F, 2);
    const w = await F.evaluate(() => { const w = window.orbiflow.weave(), cols = window.orbiflow.scene().funnels.map((l) => l.f); return w ? { cuffs: w.classes.filter((c) => c.cut !== undefined).map((c) => c.color), across: w.classes.filter((c) => c.cut === undefined && c.half > 0).map((c) => c.color), feats: [...new Set(cols)].length } : null; });
    // (three bands that never meet were all of it until Tue 29 Dec 2026: src/weave-across.js)
    ok(w && w.cuffs.length === 3 && new Set(w.cuffs).size === 3 && w.cuffs.every(Boolean) && w.across.length === 3 && w.across.every(Boolean) && w.feats === 3 && (await state(F)).feats.join() === 'c1,c2,c3' && (await F.locator('.feat').allTextContents()).join(' ') === 'f₁ f₂ f₃', 'fff, a pair of pants with three funnels: named f₁ f₂ f₃, and in the weave each cuff is a band in its funnel\'s colour, and three more run across between them', w ? `(${w.cuffs.join(' ')}; across: ${w.across.join(' ')})` : '');
    await pickPrint(F, 'chain'); await F.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving);
  }
  {
    await F.fill('#custom-in', 'ff'); await F.waitForFunction(() => window.orbiflow.state().sig === 'ff'); await waitFrames(F, 2);
    const a = (await state(F)).sig === 'ff' && (await state(F)).kind === 'H' && (await inked(F, 'c2')) > 4;
    await F.fill('#custom-in', '23*f'); await F.waitForFunction(() => /before the first/.test(document.getElementById('custom-pop')?.textContent || ''));
    const b = /before the first/.test(await F.textContent('#custom-pop')) && (await state(F)).sig === 'ff';
    await F.fill('#custom-in', '2 inf 3'); await F.waitForFunction(() => window.orbiflow.state().sig === '2∞3');
    const c = (await state(F)).sig === '2∞3';
    ok(a && b && c, 'ff opens as a hyperbolic cylinder; 23*f (an f after a ∗) is refused with its reason; "inf" is still ∞, not a funnel');
  }
  await fc.close();
  {
    const { ctx: pc, page: Ph } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, 'k=222f', true);
    const wide = await Ph.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), s = await state(Ph);
    ok(wide && s.sig === '222f' && (await inked(Ph, 'c2')) > 12 && (await Ph.inputValue('#custom-in')) === '222f', 'at a phone\'s width a surface with a funnel opens and paints, the field says it, and the page does not scroll sideways');
    await pc.close();
  }
  {
    const { ctx: ac, page: A } = await open({ viewport: { width: 1000, height: 800 } }, 'k=222f&p=01b.b2a&c=2.4_0_1_m0/3.6_0_2', true);
    const s = await state(A);
    ok(s.sig === '222f' && s.cuts.length === 2 && s.cuts[0].open === 1 && !s.cuts[1].open && s.pieces.length === 2 && /k=222f/.test(s.address), 'an address with a funnel and a cut opens as it was: the cuff, the cut, two pairs of pants', `(${s.address})`);
    await ac.close();
  }
}, 16);
