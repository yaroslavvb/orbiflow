import { contextOf, pick } from '../../lib/devices.mjs';
import { section, errors, ok, openBare, waitFrames } from '../harness.mjs';
import { fingerOn } from '../helpers/finger.mjs';

// What a second pass over the page with a finger found on his phone besides (Wed 30 Dec 2026): a finger on the long list of prints did not move the page, as it does on every other part of it; with the phone on its side fff, typed fast on the
// pad of signs, was 33f, for the word on a wrong name came between the field and the pad and pushed the pad down; and three things that are read were cut: the list of prints under the scissors, which ended evenly between two rows with four more
// below, the page's line, in the middle of a sentence on every second surface, and the words on the bar of a first visit, as soon as the seconds came beside them.
const [TEN, FRAME, IPAD] = ['pixel-10', 'pixel-10-frame', 'ipad-chrome'].map((id) => pick(id)[0]), ON_SIDE = { id: 'the phone on its side', viewport: { width: 940, height: 360 }, dpr: 2.44, touch: true };
const at = (device) => ({ ...contextOf(device), isMobile: true, deviceScaleFactor: 1 });
const goTo = async (page, hash, ms = 260) => { await page.evaluate((h) => { document.activeElement?.blur?.(); location.hash = h; scrollTo(0, 0); }, hash); await page.waitForTimeout(ms); await waitFrames(page, 2); };

section('on his phone a finger moves the page from the long list of prints as from the list of views, what is typed fast on the pad of signs is what is written, and what is read there is whole: a list says that it goes on, the page\'s line and the bar of a first visit have their words to the end', async () => {
  const err0 = errors.length, still = [], typed = [], ends = [], lines = [], words = [], hides = [], wrong = [];
  let goOn = 0;                                             // (how many of the lists that are read go on below their foot)

  const drags = async () => {
    for (const device of [TEN, FRAME]) {
      const { ctx, page } = await openBare(at(device), 'k=3333&print=jets&dec=0'), finger = await fingerOn(page);
      // (the page has room below it for the drag: what is tried is whether the finger moves it)
      await page.evaluate(() => { document.body.style.paddingBottom = '300px'; });
      for (const [key, held, from] of [['#print-pick', 640, '#print-menu [data-print="chain"]'], ['#print-pick', 640, '#print-menu [data-print="weave"]'], ['#views-key', 50, '#views-note [data-view]']]) {
        await goTo(page, 'k=3333&print=jets&dec=0'); if (held > 400) await finger.hold(key, from); else await finger.tap(key, held); await page.waitForTimeout(600);
        const y = () => page.evaluate(() => Math.round(scrollY)), was = await y();
        await finger.drag(from, 0, -120, 260); await page.waitForTimeout(500);
        const now = await y(), up = await page.evaluate((k) => document.querySelector(k).getAttribute('aria-expanded'), key);
        if (!(now > was + 60) || up !== 'true') still.push(`${device.id}, from ${from}: the page from ${was} to ${now} px${up === 'true' ? '' : ', and the list is shut'}`);
        await page.evaluate((k) => document.querySelector(k).click(), key); await page.waitForTimeout(300);
      }
      await ctx.close();
    }
  };

  // the long list comes, and the page is where it was, or goes up by half of the list's key at the most: all of the picture is in sight, and all of the list
  const comes = async () => {
    for (const device of [TEN, FRAME, pick('pixel-9')[0]]) {
      const { ctx, page } = await openBare(at(device), 'k=3333&print=jets&dec=0'), finger = await fingerOn(page);
      for (const hash of ['k=3333&print=jets', 'k=3333&print=weave', 'k=3333&print=pants', 'k=*442&print=jets', 'k=*442&print=clocks', 'k=5.&print=clocks', 'k=22*&print=jets']) {
        await goTo(page, `${hash}&dec=0`); await finger.hold('#print-pick', '#print-menu[data-all]'); await page.waitForTimeout(500);
        const s = await page.evaluate(() => { const box = (q) => document.querySelector(q).getBoundingClientRect(), m = document.getElementById('print-menu'), list = box('#print-menu'), pic = box('#slot-main'); return { up: Math.round(scrollY), key: Math.round(document.getElementById('print-pick').offsetHeight / 2), foot: Math.round(list.bottom - innerHeight), top: Math.round(pic.top), open: !m.hidden, cut: [...m.querySelectorAll('.print-name')].filter((e) => e.checkVisibility() && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > e.closest('.print-opt').getBoundingClientRect().right)).map((e) => e.textContent) }; });
        if (!s.open || s.up > s.key || s.foot > 2 || s.top < 0 || s.cut.length) hides.push(`${device.id}, ${hash}: ${JSON.stringify(s)}`);
        await page.evaluate(() => document.getElementById('print-pick').click()); await page.waitForTimeout(220);
      }
      await ctx.close();
    }
  };

  // the word on a wrong name, over the Surface: under none of what stands there lies a key; and the top line of a phone that is turned with the scissors on has its own width, and is not squeezed into it
  const says = async () => {
    for (const device of [TEN, FRAME, ON_SIDE, { id: 'the iPad upright', viewport: { width: 1032, height: 1238 }, dpr: 2, touch: true }]) for (const hash of ['k=o&print=quotient&tab=surface&dec=0', 'k=3333&print=quotient&tab=surface&dec=1']) {
      const { ctx, page } = await openBare(at(device), hash);
      const s = await page.evaluate(() => { const f = document.getElementById('custom-in'); f.focus(); f.click(); f.value = '2(('; f.dispatchEvent(new InputEvent('input', { bubbles: true })); const p = document.getElementById('custom-pop'), r = p.getBoundingClientRect(); return { said: p.hidden ? '' : p.textContent, over: [...document.querySelectorAll('button, input, a[href]')].filter((e) => { const b = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && Math.min(b.right, r.right) - Math.max(b.left, r.left) > 1 && Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 1; }).map((e) => e.id || e.className) }; });
      if (!s.said || s.over.length) wrong.push(`${device.id}, ${hash}: "${s.said}" lies over ${s.over.join(', ') || 'nothing'}`);
      if (device === TEN) {
        await page.evaluate(() => document.activeElement.blur()); await page.setViewportSize(ON_SIDE.viewport); await page.waitForTimeout(500);
        const line = await page.evaluate(() => { const c = document.querySelector('.fps-row canvas'); return [c.width / devicePixelRatio, c.clientWidth]; }); if (Math.abs(line[0] - line[1]) > 2) wrong.push(`turned on its side, ${hash}: the top line is drawn ${line[0]} px wide for ${line[1]}`);
      }
      await ctx.close();
    }
  };

  const NAMES = ['fff', '2(12)3', '*|*|*', '23(13)', 'o(10)', '237'];
  const types = async () => {
    for (const device of [ON_SIDE, TEN, IPAD]) {
      const { ctx, page } = await openBare(at(device), 'k=3333&print=quotient&dec=0'), finger = await fingerOn(page);
      for (const name of NAMES) {
        await goTo(page, 'k=3333&print=quotient&dec=0'); await finger.tap('#custom-in'); await page.waitForTimeout(350);
        // (each sign where its key stood as the pad came up: a hand that types fast does not look again)
        const keys = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#sig-pad .sig-key')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.trim().replace('∗', '*'), [r.left + r.width / 2, r.top + r.height / 2]]; })));
        await page.evaluate(() => { const f = document.getElementById('custom-in'); f.setSelectionRange(0, f.value.length); });
        for (const c of name) { if (!keys[c]) { typed.push(`${device.id}: no key ${c}`); break; } await finger.tap(keys[c], 30); await page.waitForTimeout(70); }
        const got = await page.evaluate(() => document.getElementById('custom-in').value.replace(/∗/g, '*'));
        if (got !== name) typed.push(`${device.id}: ${name} is ${got}`);
      }
      await ctx.close();
    }
  };

  const reads = async () => {
    const { ctx, page } = await openBare(at(TEN), 'k=2*22&print=jets&dec=1'), finger = await fingerOn(page);
    // the list under the scissors: all of it is in the window, or its foot fades; and it does not where the last row is in sight
    for (const sig of ['2*22', '3333', 'xxx']) for (const unrolled of [false, true]) {
      await goTo(page, `k=${sig}&print=jets&dec=1`, 500); await finger.hold('#print-pick', '#print-menu[data-all]'); await page.waitForTimeout(400);
      if (unrolled) await page.evaluate(() => { const t = document.getElementById('jet-style-toggle'); if (t.getAttribute('aria-expanded') !== 'true') t.click(); });
      await waitFrames(page, 3);
      const read = () => page.evaluate(() => { const m = document.getElementById('print-menu'); return { hid: m.scrollHeight - m.scrollTop - m.clientHeight, fades: getComputedStyle(m, '::after').content !== 'none' }; });
      // (from its top: a list whose Turbulence is unrolled has gone up to the key that did that, and is at its end)
      await page.evaluate(() => { document.getElementById('print-menu').scrollTop = 0; }); await waitFrames(page, 3);
      const top = await read(); if (top.hid > 10) goOn++;
      await page.evaluate(() => { const m = document.getElementById('print-menu'); m.scrollTop = 9999; }); await waitFrames(page, 3);
      const foot = await read();
      if (top.fades !== top.hid > 10 || foot.fades) ends.push(`${sig}${unrolled ? ', Turbulence unrolled' : ''}: ${JSON.stringify([top, foot])}`);
      await page.evaluate(() => { const t = document.getElementById('jet-style-toggle'); if (t.getAttribute('aria-expanded') === 'true') t.click(); document.getElementById('print-pick').click(); });
    }
    // the page's line, on every tenth surface of the book and on those that have the most to say
    const all = await page.evaluate(() => window.orbiflow.famous.tree().entries.filter((e) => e.live).map((e) => e.ascii)), some = [...new Set(['2*22', '22x', '*2222', 'xxx', '23x', 'o', '*532', '532', '1', '22i', 'oo2i*2', '2*32', ...all.filter((_, i) => i % 10 === 0)])];
    for (const sig of some) {
      await goTo(page, `k=${sig}&print=weave&dec=1`, 120);
      const s = await page.evaluate(() => { const e = document.getElementById('status'); return { h: e.clientHeight, all: e.scrollHeight, text: e.textContent.trim() }; });
      if (s.h < 20 || s.all > s.h + 1 || (s.text && !/([.)]|made|waist|points?|cusps?)$/.test(s.text))) lines.push(`${sig}: ${s.all} px in ${s.h}, "${s.text.slice(-40)}"`);
    }
    await ctx.close();
    return some.length;
  };

  const bars = async () => {
    for (const device of [TEN, ON_SIDE, IPAD, { id: 'a narrow phone', viewport: { width: 360, height: 640 }, dpr: 2, touch: true }]) {
      const { ctx, page } = await openBare(at(device), 'k=532&print=quotient&dec=0');
      const cut = await page.evaluate(() => {
        const bar = document.getElementById('shader-progress'), said = document.getElementById('shader-progress-label'), count = document.getElementById('shader-progress-meta'), was = bar.hidden, out = [];
        bar.hidden = false;
        for (const text of ['Compiling sphere pattern shaders…', 'Compiling sphere fluid shaders…', 'Compiling 3D surface shaders…', 'Compiling ripples motion shader…', 'Solving the time reversal…']) {
          said.textContent = text; count.textContent = '18 / 18 · 99% · 10s';
          for (const e of [said, count]) { const r = document.createRange(); r.selectNodeContents(e); const a = r.getBoundingClientRect(), b = e.getBoundingClientRect(), c = bar.getBoundingClientRect(); if (a.width > b.width + 0.5 || a.right > c.right || a.bottom > c.bottom) out.push(`"${e.textContent}" needs ${Math.round(a.width)} px and has ${Math.round(b.width)}`); }
        }
        bar.hidden = was;
        return out;
      });
      if (cut.length) words.push(`${device.id}: ${cut.join('; ')}`);
      await ctx.close();
    }
  };

  const [, , n] = await Promise.all([drags(), types(), reads(), (async () => { await bars(); await comes(); await says(); })()]);
  ok(still.length === 0, 'the phone, in the frame and out of it: a finger that goes up by 120 px on the long list of prints, or on the list of views, takes the page along, and chooses nothing', still.join(' | '));
  ok(hides.length === 0, 'and that list, on his phones and in the frame, with seven surfaces and prints: the page goes up by no more than half its key, all of the picture and all of the list are in sight, and each name in it is whole', hides.slice(0, 4).join(' | '));
  ok(wrong.length === 0, 'the word on a wrong name lies over no key of the Surface, with the scissors and without them, and the top line of a phone that is turned with them on has its own width', wrong.join(' | '));
  ok(typed.length === 0, `${NAMES.length} names typed on the pad, each sign where its key came up, on the phone both ways and on the iPad: each is written as it was typed`, typed.join(' | '));
  ok(ends.length === 0 && goOn > 0, 'the list of prints under the scissors: its foot fades while there is more below, and only then', `(${goOn} of 6 go on) ${ends.join(' | ')}`);
  ok(lines.length === 0, `the page's line on the phone, on ${n} surfaces: every sentence in it is whole and in sight`, lines.length ? `${lines.length}: ${lines.slice(0, 5).join(' | ')}` : '');
  ok(words.length === 0, 'the bar of a first visit: its words, the count and the seconds are whole on the phone both ways, on the iPad and on a narrow phone', words.join(' | '));
  ok(errors.length === err0, 'no page errors under it', errors.slice(err0, err0 + 4).join(' | '));
}, 40);
