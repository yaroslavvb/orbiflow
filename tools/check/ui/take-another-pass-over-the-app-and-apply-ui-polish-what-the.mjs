import { section, ok, waitFrames, openBare, state, rest } from '../harness.mjs';

section('his ask of Mon 7 Dec 2026, 20:54: "take another pass over the app and apply UI polish": what the pass found is mended and stays so (the bar of a phone on its side, the line under the field, a slider\'s ring, the sheet\'s grip and facts, the line on the small figure)', async () => {
  const CUT = 'k=22222&p=01a.a2b.b34&c=2.12255_0_1/2.12255_0_0&print=jets';
  const told = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 10) / 10) : String(v));
  const phone = (w, h, more = {}) => ({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...more });

  // -- 1. a touch screen on its side: the bar of the column holds every key, the scissors on or off
  {
    const bar = (pg) => pg.evaluate(() => {
      const r = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, w: b.width }; };
      const el = document.querySelector('.win-bar'), cs = getComputedStyle(el);
      const keys = [...el.querySelectorAll('.btn-icon')].filter((b) => { const s = getComputedStyle(b); return s.display !== 'none' && s.visibility !== 'hidden'; });
      const box = r(el.querySelector('.tabs'));
      return { bar: r(el), pad: parseFloat(cs.paddingRight) || 0, tabs: box, tab: [...el.querySelectorAll('.tab')].map((t) => r(t).w), tabIn: [...el.querySelectorAll('.tab')].every((t) => r(t).l >= box.l - 0.6 && r(t).r <= box.r + 0.6), keys: keys.map((b) => ({ id: b.id, ...r(b) })), over: el.scrollWidth - el.clientWidth, side: getComputedStyle(document.querySelector('main.app')).display === 'grid' || getComputedStyle(document.getElementById('slot-main')).position === 'fixed', dec: window.orbiflow.state().dec };
    });
    const fits = (g) => g.keys.every((k) => k.r <= g.bar.r - g.pad + 0.6 && k.l >= g.tabs.r - 0.6) && g.over <= 0 && g.tabs.l >= g.bar.l + g.pad - 0.6;
    const says = (g) => `the bar ${told(g.bar.w)} px, the tabs ${told(g.tabs.w)}, ${g.keys.length} keys of ${g.keys.map((k) => told(k.w)).join(', ')} px, the last ends ${told(g.bar.r - (g.keys.length ? g.keys[g.keys.length - 1].r : 0))} px before the bar does`;
    // (Wed 9 Dec 2026: the marks' key is gone, the letter G shows and hides them. The bar held four keys with the
    //  scissors on and three with them off, and four had room in the column's 300 px, where five were 34 px short. Sat
    //  12 Dec 2026, 21:31: "another button ... to the left of the layer": Time + Color has a key of its own under the
    //  Jets, the Clocks and the Scrolls, and there are five again. The tabs and the five give way together, and the tabs
    //  are as wide beside three keys as beside five, so that they stay where they are from pane to pane and from print to
    //  print. With the scissors off the four that were left widened to 38 px, and each came to stand elsewhere, until his
    //  note of Thu 24 Dec 2026, 11:03: "I need a better location for the cut button, so I can always activate it". Since
    //  then a key that is not offered leaves its place empty, and the others stand where they stood and as wide.)
    const tabsAs = (g, q) => Math.abs(g.tabs.w - q.tabs.w) < 0.6 && Math.abs(g.tabs.l - q.tabs.l) < 0.6 && g.tab.every((t) => t >= 34 - 0.6);
    const asIn = (g, q) => g.keys.every((k) => { const was = q.keys.find((x) => x.id === k.id); return !!was && Math.abs(k.l - was.l) < 0.6 && Math.abs(k.w - was.w) < 0.6; });
    for (const [w, h] of [[880, 448], [667, 375]]) {
      const { ctx, page } = await openBare(phone(w, h), CUT);
      await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page);
      const on = await bar(page);
      ok(on.side && on.dec && on.keys.length === 5 && fits(on) && on.tabIn && on.tab.every((t) => t >= 34 - 0.6) && on.keys.every((k) => k.w >= 35 - 0.6), `a phone on its side, ${w} by ${h}, the scissors on: the bar of the column holds its two tabs and all five keys, Time + Color's and the ⓘ too (the ⓘ was cut off at the screen's edge when there were five before), no key narrower than 35 px and no tab than 34`, `(${says(on)}${on.tabIn ? '' : '; A TAB LEAVES THE TABS\' BOX'})`);
      // (the rule by which they give way, where there is still less room. No screen has such a column now, so it is
      //  tried on one made narrower by hand)
      await page.evaluate(() => document.querySelector('main.app').style.setProperty('--side-w', '258px')); await rest(page);
      const tight = await bar(page);
      ok(tight.side && tight.dec && tight.keys.length === 5 && fits(tight) && tight.tabIn && tight.keys.every((k) => k.w >= 30 - 0.6 && k.w < 38 - 0.6) && tight.tab.every((t) => t >= 34 - 0.6) && tight.tabs.w < 94 - 1.1, `the column made 258 px wide by hand, less than the bar asks: the tabs, the keys and the gaps give way together, no key narrower than 30 px and no tab than 34, the tabs in their box and no key cut off`, `(${says(tight)}${tight.tabIn ? '' : '; A TAB LEAVES THE TABS\' BOX'})`);
      await page.evaluate(() => document.querySelector('main.app').style.removeProperty('--side-w')); await rest(page);
      await page.evaluate(() => window.orbiflow.setDecompose(false)); await rest(page);
      const off = await bar(page);
      ok(off.side && !off.dec && off.keys.length === 4 && fits(off) && off.tabIn && asIn(off, on) && tabsAs(off, on), `${w} by ${h}, the scissors off: the four keys stand where they stood and as wide, and so do the tabs`, `(${says(off)})`);
      // (a print that takes no Time + Color has a key less, and the tabs and the other keys stand still)
      await page.evaluate(() => window.orbiflow.setPrint('chain')); await rest(page);
      await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page);
      const bare = await bar(page);
      ok(bare.side && bare.dec && bare.keys.length === 4 && fits(bare) && bare.tabIn && asIn(bare, on) && tabsAs(bare, on), `${w} by ${h}, under the Chains, which have no Time + Color, the scissors on: the other four keys, the ⓘ too, stand where they stand under the Jets and as wide, and so do the tabs`, `(${says(bare)})`);
      await ctx.close();
    }
    {
      const { ctx, page } = await openBare(phone(1180, 820), CUT);
      await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page);
      const on = await bar(page);
      ok(on.side && on.dec && on.keys.length === 5 && fits(on) && on.tab.every((t) => t >= 34 - 0.6) && on.keys.every((k) => k.w >= 35 - 0.6), 'a tablet on its side, 1180 by 820, the scissors on: the two tabs and all five keys have room, no key narrower than 35 px', `(${says(on)})`);
      await page.evaluate(() => window.orbiflow.setDecompose(false)); await rest(page);
      const off = await bar(page);
      ok(off.side && !off.dec && off.keys.length === 4 && fits(off) && asIn(off, on) && tabsAs(off, on), 'and with the scissors off its four keys and the tabs stand where they were, as wide', `(${says(off)})`);
      await ctx.close();
    }
  }

  // -- 2. the line under the field comes up over the page and pushes nothing
  {
    const tops = (pg) => pg.evaluate(() => { const t = (e) => (e ? e.getBoundingClientRect().top : null); return { c2: t(document.getElementById('c2')), c3: t(document.getElementById('c3')), foot: t(document.querySelector('.win-foot')), y: window.scrollY }; });
    const line = (pg) => pg.evaluate(() => {
      const p = document.getElementById('custom-pop'), f = document.querySelector('.custom-field'), b = document.getElementById('ctrl-bar'), pad = document.getElementById('sig-pad'), foot = document.querySelector('.win-foot');
      const r = p.getBoundingClientRect(), fr = f.getBoundingClientRect(), br = b.getBoundingClientRect();
      // (a press goes through the word to what lies under it, since Wed 30 Dec 2026: it is asked what is seen there)
      p.style.pointerEvents = 'auto';
      const at = document.elementFromPoint(r.left + Math.min(40, r.width / 2), r.top + r.height / 2);
      p.style.pointerEvents = '';
      // (the figure's round arrow: in the field's row since his note of Fri 11 Dec 2026, 16:40, and not on the picture)
      const arrow = document.getElementById('reset2'), ar = arrow.getBoundingClientRect();
      const under = ar.width > 0 ? document.elementFromPoint(ar.left + ar.width / 2, ar.top + ar.height / 2) : null;
      const padIn = pad && !pad.hidden && getComputedStyle(pad).position !== 'fixed' && pad.getBoundingClientRect().height > 4;
      return { shown: !p.hidden && r.height > 4, pos: getComputedStyle(p).position, top: r.top, left: r.left, right: r.right, bottom: r.bottom, lines: Math.round(r.height), fieldBottom: fr.bottom, barTop: br.top, barLeft: br.left, barRight: br.right, onTop: at === p, arrowShown: ar.width > 0, arrowFree: !!under && (under === arrow || arrow.contains(under)), next: padIn ? pad.getBoundingClientRect().top : foot.getBoundingClientRect().top };
    });
    const refuse = async (pg) => { await pg.fill('#custom-in', '23*f'); await pg.waitForFunction(() => { const e = document.getElementById('custom-pop'); return !!e && !e.hidden && e.textContent.trim().length > 0; }); await waitFrames(pg, 3); };
    {
      const { ctx, page } = await openBare({ viewport: { width: 1280, height: 800 } }, 'k=2345&print=chain');
      await rest(page);
      const a = await tops(page); await refuse(page); const b = await tops(page), l = await line(page), sig = (await state(page)).sig;
      // (beside the field since Sat 12 Dec 2026, when the bar of keys came right under it: his notes of Fri 11 Dec, 16:38
      // and 18:24)
      const beside = l.shown && l.pos === 'absolute' && l.left >= 8 && l.right <= l.barLeft - 8 && l.right >= l.barLeft - 24 && Math.abs(l.top - l.barTop) < 1.1 && l.onTop;
      ok(beside && Math.abs(b.c2 - a.c2) < 0.6 && Math.abs(b.foot - a.foot) < 0.6 && b.y === a.y && sig === '2345', 'a desk: 23*f is typed and refused, and the line that says why comes up beside the field, over the picture: the picture and the bar of keys stay where they were (the line stood in the page\'s flow, and the picture went down by its height)', `(the pattern ${told(b.c2 - a.c2)} px lower, the bar ${told(b.foot - a.foot)}; the line ${l.lines} px tall, ending ${told(l.barLeft - l.right)} px before the field begins; the surface is still ${sig})`);
      await ctx.close();
    }
    {
      // (a tablet on its side, the signs to tap up under the field: the line came up over them and pushed them down, under
      // the finger that was typing)
      const { ctx, page } = await openBare(phone(1194, 834), 'k=2345&print=chain');
      await rest(page);
      await page.tap('#custom-in'); await page.waitForFunction(() => !document.getElementById('sig-pad').hidden); await waitFrames(page, 3);
      const signs = () => page.evaluate(() => [...document.querySelectorAll('#sig-pad .sig-key'), document.querySelector('.win-foot')].map((e) => e.getBoundingClientRect().top));
      const a = await signs();
      for (const k of ['2', '3', '*', 'f']) { await page.keyboard.press(k); await waitFrames(page, 2); }
      await page.waitForFunction(() => !document.getElementById('custom-pop').hidden); await waitFrames(page, 2);
      const b = await signs(), l = await line(page);
      ok(a.length > 20 && a.length === b.length && a.every((t, i) => Math.abs(t - b[i]) < 0.6) && l.shown && l.pos === 'absolute' && l.right <= l.barLeft - 8 && l.left >= 8 && Math.abs(l.top - l.barTop) < 1.1, 'a tablet on its side (1194 by 834), the signs to tap up: the same, and no sign moves under the finger', `(${a.length} keys, the most moved ${told(Math.max(...a.map((t, i) => Math.abs(t - b[i]))))} px; the line ${l.lines} px tall, ending ${told(l.barLeft - l.right)} px before the field begins)`);
      await ctx.close();
    }
    {
      const { ctx, page } = await openBare(phone(448, 880), 'k=2345&print=chain');
      await page.click('#tab-surface'); await page.waitForFunction(() => window.orbiflow.state().main === 'surface'); await rest(page);
      const a = await tops(page); await refuse(page); const b = await tops(page), l = await line(page);
      ok(l.shown && l.pos === 'absolute' && Math.abs(b.c3 - a.c3) < 0.6 && Math.abs(b.foot - a.foot) < 0.6 && l.right <= l.barRight - 51 && l.onTop && l.arrowShown && l.arrowFree, 'a phone, the Surface in front: the line pushes nothing there either, and it ends before the picture\'s top right corner; the Surface\'s round arrow, in the row over it, stays in reach', `(the surface ${told(b.c3 - a.c3)} px lower, the bar ${told(b.foot - a.foot)}; the line ${l.lines} px tall, ending ${told(l.barRight - l.right)} px before the row does; the arrow ${l.arrowFree ? 'free' : 'UNDER THE LINE'})`);
      await ctx.close();
    }
    {
      // (it stood in the column until Wed 30 Dec 2026, over the bar of tabs and the pad of signs, which went down under the finger that typed: on-a-phone-what-is-read-is-whole-and-what-is-typed-stays-under-the-finger.mjs)
      const { ctx, page } = await openBare(phone(880, 448), 'k=2345&print=chain');
      await rest(page);
      const a = await tops(page); await refuse(page); const b = await tops(page), l = await line(page);
      ok(l.shown && l.pos === 'absolute' && Math.abs(b.c2 - a.c2) < 0.6 && Math.abs(b.foot - a.foot) < 0.6 && l.right <= l.barLeft - 8 && l.left >= 8 && Math.abs(l.top - l.barTop) < 1.1 && l.onTop, 'a phone on its side: the picture is beside the column and the bar of tabs is under the field, so the line stands beside the field there as on a desk, and the picture and the bar stay where they were', `(the pattern ${told(b.c2 - a.c2)} px lower, the bar ${told(b.foot - a.foot)}; the line ends ${told(l.barLeft - l.right)} px before the field begins)`);
      await ctx.close();
    }
  }

  // -- 3. a slider under the keyboard: a ring round at the ends, within the slider's own box
  {
    const { ctx, page } = await openBare({ viewport: { width: 1280, height: 800 } }, CUT);
    await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page);
    const ring = async (sel, rowSel) => {
      await page.focus(sel); await page.keyboard.press('ArrowRight'); await waitFrames(page, 2);
      return page.evaluate(([q, rq]) => {
        const e = document.querySelector(q), cs = getComputedStyle(e), r = e.getBoundingClientRect(), row = e.closest(rq).getBoundingClientRect();
        const off = parseFloat(cs.outlineOffset), w = parseFloat(cs.outlineWidth);
        return { seen: e.matches(':focus-visible'), style: cs.outlineStyle, w, off, round: parseFloat(cs.borderTopLeftRadius), h: r.height, out: off + w, inRow: r.top - off - w >= row.top - 0.6 && r.bottom + off + w <= row.bottom + 0.6 };
      }, [sel, rowSel]);
    };
    const a = await ring('.cards input[type="range"]', '.row');
    ok(a.seen && a.style === 'solid' && a.w >= 2 && a.out <= 0.01 && a.round >= a.h / 2 - 0.6 && a.inRow, 'a cut\'s slider under the keyboard: its ring is round at the ends and lies within the slider\'s own box (it was a square box 2 px outside it, touching the next row\'s)', `(${told(a.w)} px wide, ${told(a.off)} px from the box, corners of ${told(a.round)} px on a box ${told(a.h)} px tall${a.inRow ? '' : '; IT LEAVES ITS ROW'})`);
    await page.evaluate(() => window.orbiflow.path.open()); await page.waitForFunction(() => !document.getElementById('path-pop').hidden); await waitFrames(page, 2);
    const b = await ring('#path-rate', '.path-row');
    ok(b.seen && b.style === 'solid' && b.w >= 2 && b.out <= 0.01 && b.round >= b.h / 2 - 0.6 && b.inRow, 'and so is the ring of the pace in Play\'s card', `(${told(b.w)} px wide, ${told(b.off)} px from the box, corners of ${told(b.round)} px on a box ${told(b.h)} px tall${b.inRow ? '' : '; IT LEAVES ITS ROW'})`);
    await ctx.close();
  }

  // (a picture has the keyboard too. Where its own canvas is clear, the Commas' and the stage's over the Pattern at the end of Unfold, the ring was as clear as that is: it stands over the picture, and since Wed 30 Dec 2026 round what is in the
  // middle of it, no longer along the window's edge. When it comes and when it goes: after-a-click-the-keyboard-goes-on.mjs)
  for (const [what, hash, id] of [['the Commas', 'k=3333&print=commas', 'p2'], ['the half-plane that a figure has opened into', 'k=3333&print=quotient&chart=uhp&tab=surface&unf=1', 'c3']]) {
    const { ctx, page } = await openBare({ viewport: { width: 1280, height: 800 } }, hash);
    await rest(page);
    for (let i = 0; i < 40 && !(await page.evaluate((q) => document.activeElement.id === q, id)); i++) await page.keyboard.press('Tab');
    // (the figure's last picture takes half a second to go from over the Pattern)
    await page.waitForFunction((q) => Number(getComputedStyle(document.getElementById(q)).opacity) === 0, id, { timeout: 4000 }).catch(() => {});
    const g = await page.evaluate((q) => {
      const e = document.getElementById(q), cs = getComputedStyle(e.closest('.stage'), '::after'), b = e.closest('.stage').getBoundingClientRect();
      return { on: document.activeElement === e, own: Number(getComputedStyle(e).opacity), drawn: cs.content !== 'none', ring: `${cs.borderTopWidth} ${cs.borderTopStyle}`, w: parseFloat(cs.width), h: parseFloat(cs.height), room: [b.width, b.height] };
    }, id);
    ok(g.on && g.own === 0 && g.drawn && g.ring === '2px solid' && Math.abs(g.w - g.h) < 1 && g.h > 0.6 * g.room[1] && g.h < g.room[1] && g.w < g.room[0], `the Tab key goes to ${what}, whose canvas is clear, and a ring round the middle of the picture says so`, `(${JSON.stringify(g)})`);
    await ctx.close();
  }

  // -- 4. the sheet of people and years: its grip in its own colour, its facts told from it, and no lit key under it
  for (const scheme of ['light', 'dark']) {
    // (the page is dark whatever the device asks for, and light where its address says so: his notes of Fri 4 Dec 2026,
    //  20:13, and Mon 7 Dec, 21:16, and his words of Fri 11 Dec, 14:26, "it's showing us a white background, which is wrong")
    const { ctx, page } = await openBare(phone(448, 880, { colorScheme: scheme }), 'k=3333' + (scheme === 'light' ? '&theme=light' : ''));
    await rest(page);
    let lit = null;
    if (scheme === 'light') {
      await page.click('#views-key'); await page.waitForFunction(() => document.getElementById('views-key').getAttribute('aria-expanded') === 'true'); await waitFrames(page, 2);
      lit = await page.evaluate(() => getComputedStyle(document.getElementById('views-key')).boxShadow !== 'none');
      await page.click('#views-key'); await waitFrames(page, 2);
    }
    await page.click('#info-btn'); await page.waitForFunction(() => document.getElementById('about').open && !!document.querySelector('.ab-pill:not(.ab-pill-btn)')); await waitFrames(page, 3);
    const g = await page.evaluate(() => {
      const about = document.getElementById('about');
      const probe = (host, bg) => { const e = document.createElement('i'); e.style.cssText = 'position:absolute;width:1px;height:1px;background:' + bg; host.appendChild(e); const c = getComputedStyle(e).backgroundColor; e.remove(); return c; };
      const light = (c) => { const v = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return v.length === 3 ? (Math.max(...v) + Math.min(...v)) / 510 : null; };
      const pill = document.querySelector('.ab-pill:not(.ab-pill-btn)'), key = document.getElementById('info-btn'), kc = getComputedStyle(key), grip = document.querySelector('.about-grip');
      const pc = getComputedStyle(pill).backgroundColor, soft = probe(pill.parentElement, 'var(--a-soft)');
      return { grip: getComputedStyle(grip).backgroundColor, gripSeen: getComputedStyle(grip).visibility !== 'hidden' && grip.getBoundingClientRect().width > 4, line: probe(grip.parentElement, 'var(--a-line)'), hair: probe(grip.parentElement, 'var(--hairline)'), pill: pc, pillL: light(pc), soft, softL: light(soft), open: key.getAttribute('aria-expanded'), keyShadow: kc.boxShadow, keyBg: kc.backgroundColor };
    });
    ok(g.gripSeen && g.grip === g.line && g.grip !== g.hair, `the sheet, ${scheme}: its grip is in the sheet's own line colour (the page's hairline gray stood out from the tinted head as a dull bar)`, `(${g.grip}; the sheet's line ${g.line}, the page's hairline ${g.hair})`);
    ok(g.open === 'true' && g.keyShadow === 'none' && /^rgba\(0, 0, 0, 0\)$|^transparent$/.test(g.keyBg), `${scheme}: the ⓘ is not lit while its sheet is up (the sheet lets the picture through, and the lit key showed under its words)`, `(its ring: ${g.keyShadow}; its ground: ${g.keyBg})`);
    if (scheme === 'light') {
      ok(g.pillL !== null && g.softL !== null && g.pillL < g.softL - 0.02 && g.pillL > 0.85, 'light: a fact in the sheet\'s head is a pill that can be told from the sheet, a shade under the sheet\'s soft tint', `(lightness ${told(g.pillL * 100)}%; the soft tint ${told(g.softL * 100)}%)`);
      ok(lit === true, 'and the key of the views is lit while its note is up, as before: only the ⓘ, whose sheet lies over it, is not', `(${lit})`);
    } else ok(g.pill === g.soft, 'dark: a fact\'s pill is the sheet\'s soft tint, as it was', `(${g.pill}; the soft tint ${g.soft})`);
    await ctx.close();
  }

  // -- 5. nothing is written over the figure, small or large: what to tap is said by the features, once (the line stood
  // in the small pane's corner, for at the middle of its foot it lay over the name of the figure's lowest point)
  {
    const { ctx, page } = await openBare({ viewport: { width: 1280, height: 800 } }, CUT);
    await page.evaluate(() => window.orbiflow.setDecompose(true)); await rest(page);
    // (the words that stand in the figure's box, apart from the names of its points and Cut)
    const over = () => page.evaluate(() => {
      const s = document.getElementById('stage3'), b = s.getBoundingClientRect(), sub = document.getElementById('sub3').getBoundingClientRect(), chips = [...document.querySelectorAll('#feats .feat, #feats #cut2')].map((e) => e.getBoundingClientRect());
      const words = [...s.querySelectorAll('*')].filter((e) => !e.closest('#labels3, #cut, svg') && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length > 0 && getComputedStyle(e).visibility === 'visible').map((e) => e.textContent.trim());
      return { slot: s.parentElement.id, w: b.width, words, line: document.getElementById('sub3').textContent.trim(), off: Math.min(...chips.map((c) => Math.hypot(Math.max(0, sub.left - c.right, c.left - sub.right), Math.max(0, sub.top - c.bottom, c.top - sub.bottom)))) };
    });
    const small = await over();
    ok(small.slot === 'slot-small' && small.words.length === 0 && /^Tap two features$/.test(small.line) && small.off < 24, 'the scissors on, the surface in the small pane: nothing is written over the figure, and the line that asks for a tap stands by the features', `(over the figure: "${small.words.join('", "')}"; "${small.line}" ${told(small.off)} px from the nearest feature's button; a pane ${told(small.w)} px wide)`);
    await page.click('#tab-surface'); await page.waitForFunction(() => window.orbiflow.state().main === 'surface'); await rest(page);
    const main = await over();
    ok(main.slot === 'slot-main' && main.words.length === 0 && /^Tap two features$/.test(main.line) && main.off < 24, 'with the Surface in front nothing is written over it either: the line is still by the features', `(over the figure: "${main.words.join('", "')}"; "${main.line}" ${told(main.off)} px from the nearest)`);
    await ctx.close();
  }

  // -- 6. the list of prints and the views' note end where the bar's keys do, and the pencil does not show beside them
  // (Since Sat 12 Dec 2026 both open under the bar, over no part of the pencil: on a wide window the bar is at the top
  // right and the pencil at the picture's foot, his notes of Fri 11 Dec, 16:38 and 18:24; on a phone the prints' list
  // opens where the views' does, the survey of that morning, 5.)
  {
    const over = (pg, id) => pg.evaluate((q) => {
      const r = (e) => e.getBoundingClientRect(), m = r(document.getElementById(q)), pen = r(document.getElementById('draw-btn')), info = r(document.getElementById('info-btn')), bar = r(document.querySelector('.win-bar'));
      const meet = Math.max(0, Math.min(m.right, pen.right) - Math.max(m.left, pen.left)) * Math.max(0, Math.min(m.bottom, pen.bottom) - Math.max(m.top, pen.top));
      // (how much of the pencil is left to see: its box less what the popover lies over)
      const out = { right: Math.max(0, pen.right - m.right), left: Math.max(0, m.left - pen.left), foot: Math.max(0, pen.bottom - m.bottom), top: Math.max(0, m.top - pen.top) };
      return { pen: pen.width > 4 && pen.height > 4, meet, whole: meet > 0 && out.right < 0.6 && out.left < 0.6 && out.foot < 0.6 && out.top < 0.6, none: meet === 0, out, toKey: m.right - info.right, toBar: bar.right - m.right, toCard: document.documentElement.clientWidth - 8 - m.right, under: m.top - bar.bottom, w: m.width };
    }, id);
    const says = (g) => `(the popover ${told(g.w)} px wide, ending ${told(g.toBar)} px before the bar does and ${told(g.toKey)} px past the ⓘ; of the pencil ${told(g.out.right)} px show on its right, ${told(g.out.foot)} under it, ${told(g.out.left)} on its left, ${told(g.out.top)} over it)`;
    for (const [what, opts] of [['a desk', { viewport: { width: 1280, height: 800 } }], ['a phone', phone(448, 880)]]) {
      const { ctx, page } = await openBare(opts, 'k=3333');
      await rest(page);
      await page.click('#print-pick'); await page.waitForFunction(() => !document.getElementById('print-menu').hidden); await waitFrames(page, 2);
      const g = await over(page, 'print-menu');
      if (what === 'a desk') ok(g.pen && g.none && g.under >= 0 && Math.abs(g.toCard) < 0.6, 'a desk: the list of prints opens under the bar, ends where the card of the keys does, and the pencil is clear of it (it ended 2 px short of the last key, and the pencil\'s edge showed beside it as a sliver)', says(g));
      else ok(g.pen && g.none && g.under >= -0.6 && Math.abs(g.toBar) < 0.6, 'a phone: the list of prints opens under the bar too, as wide as the bar is, and the pencil is clear of it', says(g));
      await page.keyboard.press('Escape'); await waitFrames(page, 2);
      if (what === 'a desk') {
        await page.click('#views-key'); await page.waitForFunction(() => !document.getElementById('views-note').hidden); await waitFrames(page, 2);
        const v = await over(page, 'views-note');
        ok(v.pen && v.none && v.under >= 0 && Math.abs(v.toCard) < 0.6, 'a desk: and so does the note of the views', says(v));
      } else {
        await page.click('#views-key'); await page.waitForFunction(() => !document.getElementById('views-note').hidden); await waitFrames(page, 2);
        const v = await over(page, 'views-note');
        ok(v.pen && v.none, 'a phone: the note of the views opens under the bar there, and the pencil is clear of it, as before', says(v));
      }
      await ctx.close();
    }
  }
});
