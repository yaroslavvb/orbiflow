import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Mon 28 Dec 2026, 18:27, spoken from the Pixel with the card open: "I want to have the third tab, which allows me to do [coupled] specifications. For instance, an example could
// be: advancing by half a period, also rotates the colors. Restrict attention to cyclic color permutations only, so [design] an appropriate interface and add it." (n-1228-182757)
// What the tab offers and what a press puts on is held in Node over the catalogue (test/tc-coupled-card.test.js). Here is what only a browser knows: a hand on it, and how it stands at each
// of his screens. The class: every screen, a phone of 360 px beside them, dark and light; surfaces with few generators and with many, with long names and with long words; every count of colors,
// and a generator that has what is no pair, whose row then has a chip more.

const SMALL = { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark' };

section('his note of Mon 28 Dec 2026, 18:27 ("I want to have the third tab … advancing by half a period, also rotates the colors"): the tab Coupled, and his example in one press on it; what does not go together is gray and says why; the keys go through it', async () => {
  const err0 = errors.length, { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=*442&print=jets');
  await rest(P);
  const say = () => P.evaluate(() => {
    const pop = document.getElementById('tc-pop'), t = window.orbiflow.tc(), at = document.activeElement, mid = (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    return {
      text: t.text, sig: window.orbiflow.state().sig, step: t.card.step, line: t.card.note, hover: t.card.hover, key: document.getElementById('print-tc').title, open: !pop.hidden, focus: at?.dataset.act ? [at.dataset.act, at.dataset.gen, at.dataset.val ?? at.dataset.tab].filter((x) => x !== undefined).join(' ') : at?.id || '',
      wheel: [...pop.querySelectorAll('.tc-adv .tc-wheel path[fill^="rgb"]')].map((p) => p.getAttribute('fill')),
      chips: [...pop.querySelectorAll('.tc-chip')].map((b) => ({ ...mid(b), act: b.dataset.act, gen: b.dataset.gen, val: b.dataset.val, says: b.textContent, lit: b.getAttribute('aria-checked') === 'true', gray: b.getAttribute('aria-disabled') === 'true', dot: b.querySelector('.tc-sw')?.style.background, seen: document.elementFromPoint(mid(b).x, mid(b).y)?.closest('.tc-chip') === b })),
      advance: mid(pop.querySelector('.tc-adv b') || pop), names: [...pop.querySelectorAll('.tc-gen .tc-name')].map(mid),
    };
  });
  const find = (s, act, val, gen) => s.chips.find((c) => c.act === act && c.val === String(val) && c.gen === (gen === undefined ? undefined : String(gen)));
  const press = async (act, val, gen) => { const c = find(await say(), act, val, gen); await P.mouse.click(c.x, c.y); await waitFrames(P, 4); return say(); };
  await P.evaluate(() => { window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ' ' + e.detail.reason)); });
  await P.click('#print-tc'); await P.click('#tc-tab-coupled'); await waitFrames(P, 4);
  const a = await say(), half = find(a, 'step', 1);
  ok(a.step === 0 && a.text === '' && half?.says === '½+1' && half.seen && !half.gray && a.wheel.length === 0 && a.chips.filter((c) => c.act === 'n').every((c) => !c.gray), 'on ∗442 with nothing on, the tab has Advance with "½ +1", a key that a pointer reaches, a clock in front of it, and every count of colors open', JSON.stringify(a.chips.slice(0, 11)));
  const b = await press('step', 1);
  await P.waitForFunction(() => /tc=g0\.1_c2(&|$)/.test(location.hash), null, { timeout: 8000 }).catch(() => null);
  const kept = await P.evaluate(() => location.hash);
  ok(b.text === 'g0.1_c2' && b.step === 1 && find(b, 'step', 1).lit && b.wheel.join() === [find(b, 'step', 0).dot, find(b, 'step', 1).dot].map((c) => c.replace(/ /g, '')).join() && b.key === 'Time + Color: 2 colors · ½ period +1' && /tc=g0\.1_c2(&|$)/.test(kept),
    'one press on it is his example: half a period later every color is one on. The wheel has the two colors, the key in the bar says it, and so does the address', JSON.stringify([b.text, b.wheel, b.key, kept]));
  // ---- a generator's row: with Advance on, half a period and one color on a mirror is what a beat does already
  const c = await press('pair', 1, 0), noops = await P.evaluate(() => window.__noops.splice(0).join(', '));
  ok(find(b, 'pair', 1, 0).gray && c.text === 'g0.1_c2' && c.line === 'The same as 0 under Advance.' && noops === 'tc-pair none', 'what Advance does already is gray in a mirror\'s row, and a press on it says so on the card\'s line and goes into the page\'s record', JSON.stringify([c.text, c.line, noops]));
  await press('step', 0);
  const d = await press('pair', 1, 0);
  ok(d.text === 'c2.1.0.0_t2.1.0.0' && find(d, 'pair', 1, 0).lit, 'and with Advance at 0 one press gives the mirror both halves, half a period and one color', d.text);
  // ---- the pointer over a row
  await P.mouse.move(d.names[1].x, d.names[1].y); await waitFrames(P, 3);
  const over = (await say()).hover;
  await P.mouse.move(d.advance.x, d.advance.y); await waitFrames(P, 3);
  const none = (await say()).hover;
  ok(over === 1 && none === -1, 'a pointer over a generator\'s row lights it over the picture, and over Advance nothing is lit, for no generator is in it', `${over}, ${none}`);
  // ---- the keyboard: each row is one stop of the Tab key, the arrows choose in it, and go along the three tabs
  await P.evaluate(() => document.getElementById('tc-tab-coupled').focus());
  const keys = [];
  for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Tab', 'Tab', 'Tab', 'ArrowRight', 'ArrowRight', 'Tab', 'ArrowLeft']) { await P.keyboard.press(k); await waitFrames(P, 2); const q = await say(); keys.push(`${q.focus || '-'}${q.sig === a.sig ? '' : ' ON ' + q.sig} ${q.text}`); }
  const LAW = 'c2.1.0.0_t2.1.0.0';
  ok(keys.join('; ') === [`tab color ${LAW}`, `tab time ${LAW}`, `tab color ${LAW}`, `tab coupled ${LAW}`, `close ${LAW}`, `n 2 ${LAW}`, `step 0 ${LAW}`, `step 1 g0.1_${LAW}`, `step 0 ${LAW}`, `pair 0 1 ${LAW}`, 'pair 0 0 '].join('; '),
    'by the keys: the arrows go along the three tabs; Tab stops once at the counts, at Advance and at each generator, and the arrows choose there and stay; and none of them walks to the next surface', keys.join('; '));
  await P.keyboard.press('Escape'); await waitFrames(P, 2);
  const shut = await say();
  ok(!shut.open && shut.focus === 'print-tc', 'Escape shuts the card, and the keyboard is on its key', shut.focus);
  await ctx.close();
  // ---- and by a finger, on his phone and his iPad
  for (const device of pickDevices('pixel-10,ipad-chrome')) {
    const { ctx: ctx2, page: T } = await openBare(contextOf(device), 'k=*642&print=clocks&tc=c2.0.0.1_t2.0.0.1');
    await rest(T);
    const seen = [], now = () => T.evaluate(() => { const { text, card } = window.orbiflow.tc(); return [text, card.note, card.hover]; });
    /** A finger on the middle of a key, whether that is gray or not. */
    const tap = async (sel) => {
      const at = await T.evaluate((sel) => { const b = document.querySelector(sel); b.scrollIntoView({ block: 'nearest' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
      await T.touchscreen.tap(at.x, at.y); await waitFrames(T, 4); seen.push(await now());
    };
    await tap('#print-tc'); await tap('#tc-tab-coupled');
    for (const [act, val, gen] of [['step', 1], ['pair', 1, 0], ['step', 0], ['pair', 1, 0], ['none']]) await tap(`#tc-pop [data-act="${act}"]${val === undefined ? '' : `[data-val="${val}"]`}${gen === undefined ? '' : `[data-gen="${gen}"]`}`);
    ok(JSON.stringify(seen.slice(2)) === JSON.stringify([['g0.1_c2.0.0.1_t2.0.0.1', '', -1], ['g0.1_c2.0.0.1_t2.0.0.1', 'The same as 0 under Advance.', 0], ['c2.0.0.1_t2.0.0.1', '', -1], ['c2.1.0.1_t2.1.0.1', '', 0], ['', '', -1]]),
      `${device.name}, by a finger, on the view that the page opens in: Advance, a pair that it does already, Advance at 0 again and what was on is there, a pair, and Clear; and the generator whose chip was tapped is lit for a moment, as in the other tabs`, JSON.stringify(seen));
    await ctx2.close();
  }
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 20);

/** In the page, `window.__coupled`: the card on a surface, stood in each state that is asked for, at each of its tabs, and judged by the boxes in it. */
const COUPLED = () => {
  const O = window.orbiflow, el = (id) => document.getElementById(id), frame = () => new Promise((r) => requestAnimationFrame(r)), pop = el('tc-pop'), coarse = matchMedia('(pointer: coarse)').matches;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const over = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
  /** What is wrong with the card as it stands, in words. */
  function faults() {
    const out = [], P = box(pop);
    if (pop.scrollWidth > pop.clientWidth + 1) out.push(`the card holds ${pop.scrollWidth} px in ${pop.clientWidth}`);
    if (P.l < -0.5 || P.t < -0.5 || P.r > innerWidth + 0.5 || P.b > innerHeight + 0.5) out.push('the card stands out of the window');
    for (const tab of pop.querySelectorAll('.tc-tab')) { const text = document.createRange(); text.selectNodeContents(tab); const w = text.getBoundingClientRect(), b = box(tab); if (w.left < b.l + 2 || w.right > b.r - 2) out.push(`the word ${tab.textContent} is cut in its tab`); }
    for (const row of pop.querySelectorAll('.tc-row, .tc-adv, .tc-gen')) {
      const who = `"${row.textContent.slice(0, 24)}"`, word = row.querySelector('.tc-what'), chips = [...row.querySelectorAll('.tc-chip')], things = [...row.querySelectorAll('.tc-lab, .tc-name, .tc-chip')].map(box);
      if (word) {
        const text = document.createRange(); text.selectNodeContents(word);
        const lines = [...text.getClientRects()].filter((r) => r.width > 0), all = { l: Math.min(...lines.map((r) => r.left)), t: Math.min(...lines.map((r) => r.top)), r: Math.max(...lines.map((r) => r.right)), b: Math.max(...lines.map((r) => r.bottom)) };
        if (all.r > box(word).r + 1 || all.b - all.t > 45) out.push(`${who}: its word is cut, or on three lines`);
        things.push(all);
      }
      if (things.some((a, i) => things.some((b, j) => j > i && over(a, b)))) out.push(`${who}: one thing lies over another`);
      if (things.some((a) => a.l < P.l || a.r > P.r)) out.push(`${who}: something stands out of the card`);
      for (const c of chips) { const b = box(c); if (b.w < (coarse ? 30.9 : 29.9) || b.h < (coarse ? 39.9 : 29.9) || c.scrollWidth > c.clientWidth + 1) out.push(`${who}: a key of ${b.w.toFixed(1)} by ${b.h.toFixed(1)} px`); }
    }
    return out;
  }
  /** The surface `sig` typed into the field. */
  async function show(sig) {
    if (O.state().sig === sig) return;
    const was = O.state().sig, field = el('custom-in');
    field.value = sig; field.dispatchEvent(new Event('input', { bubbles: true }));
    for (let i = 0; i < 300 && O.state().sig === was; i++) await frame();
    await frame(); await frame();
  }
  window.__coupled = {
    /** `sig` under each of `laws`, at each tab: how many cards, what is wrong with them, and by how much a tab moves as another one is pressed. */
    async sweep(sig, laws) {
      await show(sig);
      const said = { cards: 0, rows: 0, bad: [], moved: 0 };
      for (const law of laws) {
        O.tc(law); O.tcCard('coupled'); await frame();
        if (!O.tc().card.open || O.tc().card.off) { said.bad.push(`${sig} ${law}: no card`); continue; }
        const tops = [];
        for (const tab of ['color', 'time', 'coupled']) {
          el('tc-tab-' + tab).click();
          tops.push(...[...pop.querySelectorAll('.tc-tab')].map((e) => e.getBoundingClientRect().top + pop.scrollTop));
          if (tab === 'coupled') { said.cards++; said.rows += pop.querySelectorAll('.tc-gen').length; said.bad.push(...faults().map((w) => `${sig} ${law || 'with nothing on'}: ${w}`)); }
        }
        said.moved = Math.max(said.moved, Math.max(...tops) - Math.min(...tops));
      }
      O.tc('');
      return said;
    },
    /** From each of these states every open key for an offset or a step pressed, at each of the tabs, the card opened anew for each: how far the key goes from where it was pressed, at the most. */
    async stays(states) {
      const said = { tried: 0, far: 0, at: '' }, keys = () => [...pop.querySelectorAll('[data-act="col"], [data-act="time"], [data-act="pair"], [data-act="step"]')].filter((b) => !b.disabled && b.getAttribute('aria-checked') !== 'true' && b.getAttribute('aria-disabled') !== 'true');
      for (const [sig, law] of states) for (const tab of ['color', 'time', 'coupled']) {
        await show(sig);
        const anew = () => { O.tcCard(false); O.tc(law); O.tcCard(tab); };
        anew();
        for (let i = 0, n = keys().length; i < n; i++) {
          anew();
          const key = keys()[i], { act, gen, val } = key.dataset, mid = () => { const b = box(pop.querySelector(`[data-act="${act}"]${gen === undefined ? '' : `[data-gen="${gen}"]`}[data-val="${val}"]`)); return [b.l + b.w / 2, b.t + b.h / 2]; }, was = mid();
          key.click(); said.tried++;
          const now = mid(), far = Math.hypot(now[0] - was[0], now[1] - was[1]);
          if (far > said.far) { said.far = far; said.at = `, ${act} ${val}${gen === undefined ? '' : ` on ${gen}`} of ${sig} with ${law}`; }
        }
      }
      O.tcCard(false); O.tc('');
      return said;
    },
  };
};

// (∗∞∞∞ has the widest names, ∗23∞ the longest word beside a wide name, 2∗22 a rotation beside the names of two mirrors, o∗∞∞ a translation beside the names of three, ooooooo the most rows, 237 none)
const SWEPT = [
  ['*642', ['', 'c2.0.0.1_t2.0.0.1', 'g0.1_c2', 'g0.1_c3', 'g0.2_c4', 'g0.1_c8', 'c2.1.1.1', 't2.1.1.1', 'c2.1.1.1_t2.r0.r0.r0']], ['*iii', ['', 'c2.1.1.1', 'g0.1_c6']], ['*23i', ['', 'c2.1.1.0', 'g0.3_c6']], ['2*22', ['', 'g0.1_c4', 'c2.1.0.0']],
  ['632', ['c6.1.2', 'c6.1.2_t6.1.2', 'g0.1_c6']], ['442', ['c4.1.1_t4.2.2', 'g0.2_c4.1.1']], ['o*ii', ['', 'g0.1_c8']], ['333', ['', 'c3.1.0', 't6.4.0', 'p3.120.012']], ['237', ['', 'g0.1_c7', 'g0.3_c8']], ['ooooooo', ['', 'g0.1_c4']],
];
// (each with a generator or more whose offsets are no pair: that is one chip more in its row under Coupled, which comes with a press at the other tabs and goes with one there. On a phone the sheet is as tall as that tab wants it, so
//  a press under Color moved the whole card by a line until the tab was reckoned with such a chip in every row)
const PRESSED = [['*642', 'c2.0.0.1'], ['333', 'c3.1.0'], ['333', 't3.1.0'], ['442', 'c4.1.1'], ['442', 'c2.1.0_t2.0.1'], ['632', 't6.1.2'], ['2222', 'c4.1.1.1_t2.1.0.0'], ['3333', 'c3.1.1.0'], ['*333', 'p3.102.021.210']];
section('n-1228-182757: at each of his screens, and on a phone of 360 px, dark and light, the tab Coupled stands with no word cut, no key out of the card and none under a finger\'s size, whatever is on; the three tabs stand still as he goes from one to another, and a key that is pressed stays under the hand', async () => {
  const err0 = errors.length, all = [...pickDevices('all'), { id: 'small', name: 'a phone of 360 px' }];
  // (the card stands four ways: 352 px wide under a mouse and under a finger, and as a sheet as wide as the phone. Each has the whole list once, and the screens that differ from them by their height the surface that the page opens on, and the widest chip there is, four swaps of eight colors beside four pairs)
  const WHOLE = ['laptop', 'ipad-chrome', 'pixel-10', 'small'];
  for (const [i, device] of all.entries()) {
    const light = i % 2 ? '&theme=light' : '', { ctx, page: P } = await openBare(device.viewport ? contextOf(device) : SMALL, `k=632&marks=0&print=clocks${light}`);
    await rest(P);
    await P.evaluate(COUPLED);
    const s = { cards: 0, rows: 0, bad: [], moved: 0 }, swept = [...(WHOLE.includes(device.id) ? SWEPT : SWEPT.slice(0, 1)), ['442', ['p8.10325476.10325476']]];
    for (const [sig, laws] of swept) {
      const one = await P.evaluate(([sig, laws]) => window.__coupled.sweep(sig, laws), [sig, laws]);
      s.cards += one.cards; s.rows += one.rows; s.bad.push(...one.bad); s.moved = Math.max(s.moved, one.moved);
    }
    ok(s.bad.length === 0 && s.cards === swept.flatMap(([, laws]) => laws).length && s.rows >= 27 && s.moved < 0.6, `${device.name}${light ? ', light' : ''}: nothing cut and nothing over another thing in ${s.cards} cards, and the tabs stand still`, `${s.bad.length} faults${s.bad.length ? ': ' + s.bad.slice(0, 6).join(' | ') : ''}; ${s.cards} cards, ${s.rows} rows; the tabs moved ${s.moved.toFixed(2)} px`);
    if (WHOLE.includes(device.id)) {
      const p = await P.evaluate((states) => window.__coupled.stays(states), PRESSED);
      ok(p.tried >= 120 && p.far < 3, `${device.name}: a key for an offset or a step stays under the hand that presses it at each of the three tabs, also where a chip for what is no pair comes or goes with the press`, `${p.tried} presses, ${p.far.toFixed(1)} px at the most${p.at}`);
    }
    await ctx.close();
  }
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
