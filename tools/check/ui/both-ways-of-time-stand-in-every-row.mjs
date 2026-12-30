import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Sat 26 Dec 2026, 11:08, at ∞∞ in the Jets on the laptop: "The 'infinity infinity' is not allowing me the time
// backward flow. That should be fixed." (n-1226-110858) It did allow it. The row of its translation had one key, a switch
// that drew the way that was on: a lone ▶ beside the offsets, which reads as "play". ◀ was in sight only after a press.
// The class: every surface of the catalogue whose card has a Time tab, each set of its generators, with two offsets in a row,
// three, four and twelve, and all of it at each of his screens. Both ways stand in every row before anything is pressed;
// nothing in a row is cut or lies over another thing, no key is smaller than a finger's where a finger presses it, and a way
// that is pressed is still under the hand.

/** In the page, `window.__times`: the card's Time tab on a surface, stood in each state that is asked for and judged by the boxes in it. */
const TIMES = () => {
  const O = window.orbiflow, el = (id) => document.getElementById(id), frame = () => new Promise((r) => requestAnimationFrame(r));
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const over = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
  const within = (a, b) => a.l > b.l - 0.5 && a.r < b.r + 0.5 && a.t > b.t - 0.5 && a.b < b.b + 0.5;
  const grey = (b) => b.disabled || b.getAttribute('aria-disabled') === 'true', lit = (b) => b.getAttribute('aria-checked') === 'true';
  const pop = el('tc-pop'), least = matchMedia('(pointer: coarse)').matches ? [34, 40] : [30, 30];
  const key = (sel) => { const b = pop.querySelector(sel); return b && !grey(b) ? b : null; }, press = (sel) => { const b = key(sel); if (b) b.click(); return !!b; };
  const back = (gen) => `.tc-dir[data-gen="${gen}"][data-val="1"]`;

  /** What is wrong with the card as it stands, in words. */
  function faults() {
    const out = [], P = box(pop), columns = new Set(), room = { l: 0, t: 0, r: innerWidth, b: innerHeight };
    if (pop.scrollWidth > pop.clientWidth + 1) out.push(`the card holds ${pop.scrollWidth} px in ${pop.clientWidth}`);
    if (!within(P, room)) out.push('the card stands out of the window');
    for (const row of pop.querySelectorAll('.tc-gen-time')) {
      const word = row.querySelector('.tc-what'), name = row.querySelector('.tc-name'), who = `"${[name.textContent, word.textContent].filter(Boolean).join(' ')}"`, text = document.createRange();
      text.selectNodeContents(word);
      const lines = [...text.getClientRects()].map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }));
      const ways = [...row.querySelectorAll('.tc-dir')], offsets = [...row.querySelectorAll('.tc-chips .tc-chip')], W = ways.map(box), C = offsets.map(box);
      if (ways.map((b) => b.dataset.val).join() !== '0,1' || new Set(ways.map((b) => b.innerHTML)).size !== 2) { out.push(`${who} has ${ways.length} of the two ways in sight`); continue; }
      if (ways.filter(lit).length !== 1 || grey(ways.find(lit))) out.push(`${who}: ${ways.filter(lit).length} ways are lit`);
      if (ways.some((b) => grey(b) && !/^No time reversal for .+ on this surface$/.test(b.title))) out.push(`${who}: a gray way does not say why`);
      if (Math.abs(W[0].t - W[1].t) > 0.5 || W[1].l < W[0].r || W[1].l > W[0].r + 6) out.push(`${who}: the ways are not side by side`);
      for (const b of [...W, ...C]) if (b.w < least[0] - 0.01 || b.h < least[1] - 0.01) out.push(`${who}: a key of ${b.w.toFixed(1)} by ${b.h.toFixed(1)} px`);
      const things = [box(name), ...lines, ...W, ...C];
      if (things.some((a, i) => things.some((b, j) => j > i && over(a, b)))) out.push(`${who}: one thing lies over another`);
      if (things.some((a) => !within(a, box(row)))) out.push(`${who}: something stands out of its row`);
      // (a browser that writes dots writes them for a third of a pixel: "mirr…")
      const lacks = Math.max(...lines.map((l) => l.w)) - word.getBoundingClientRect().width;
      if (lacks > (getComputedStyle(word).textOverflow === 'clip' ? 1 : 0.02) || lines.length > 2) out.push(`${who} lacks ${lacks.toFixed(1)} px, on ${lines.length} lines`);
      columns.add(Math.round(W[0].l));
    }
    if (columns.size > 1) out.push(`the ways stand at ${[...columns].join(', ')}`);
    return out;
  }

  /** The surface `sig` typed into the field, with nothing on, and the card at its Time tab. Whether that has rows. */
  async function show(sig) {
    if (O.state().sig !== sig) {
      const was = O.state().sig, field = el('custom-in');
      field.value = sig; field.dispatchEvent(new Event('input', { bubbles: true }));
      for (let i = 0; i < 300 && O.state().sig === was; i++) await frame();
      await frame(); await frame();
    }
    O.tc(''); O.tcCard('time'); await frame();
    return O.tc().card.open && !!pop.querySelector('.tc-gen-time');
  }

  window.__times = {
    /** Each set of `sig`'s generators at each of the periods `parts`, with no time turned round and with all that turns: { cards, rows, bad }. */
    async sweep(sig, parts) {
      const said = { cards: 0, rows: 0, bad: [], none: !(await show(sig)) };
      if (said.none || O.tc().card.off) return said;
      const sets = O.tc().card.sets.length;
      for (let set = 0; set < sets; set++) for (const m of parts) for (const turned of [false, true]) {
        O.tc('');
        if (set) press(`[data-act="set"][data-val="${set}"]`);
        if (turned) O.tc().card.gens.forEach((g, i) => { if (!O.tc().card.gens[i].back) press(back(i)); });
        if (O.tc().card.m !== m && !press(`[data-act="m"][data-val="${m}"]`)) continue;
        said.cards++; said.rows += pop.querySelectorAll('.tc-gen-time').length;
        said.bad.push(...faults().map((w) => `${sig}, set ${set}, ÷${m}${turned ? ', turned' : ''}: ${w}`));
      }
      O.tc('');
      return said;
    },
    /** How far the way back of the generator `gen` goes from under the hand that presses it, on `sig` at the period `m`: [across, down] in px. */
    async moves(sig, m, gen) {
      await show(sig); press(`[data-act="m"][data-val="${m}"]`);
      const a = box(key(back(gen))); press(back(gen));
      const b = box(key(back(gen)));
      return [b.l - a.l, b.t - a.t].map((x) => Math.round(10 * x) / 10);
    },
    /** And how far a count goes as it is pressed, of the period or of the colors, the card opened anew on `sig` for each: the farthest, and which. */
    async counts(sig) {
      const far = { d: 0, at: '' };
      await show(sig);
      for (const [tab, act] of [['time', 'm'], ['color', 'n'], ['coupled', 'n']]) {
        O.tcCard(false); O.tcCard(tab);
        for (const val of [...pop.querySelectorAll(`[data-act="${act}"]`)].filter((b) => !grey(b) && !lit(b)).map((b) => b.dataset.val)) {
          O.tcCard(false); O.tc(''); O.tcCard(tab);
          const sel = `[data-act="${act}"][data-val="${val}"]`, a = box(key(sel)); press(sel);
          const b = box(key(sel)), d = Math.hypot(b.l - a.l, b.t - a.t);
          if (d > far.d) Object.assign(far, { d, at: `${sig}, ${tab} ${val}: ${Math.round(b.t - a.t)} px down` });
        }
      }
      return far;
    },
  };
};
const swept = async (P, sigs, parts) => {
  const all = { surfaces: 0, cards: 0, rows: 0, bad: [], none: [] };
  for (const sig of sigs) {
    const s = await P.evaluate(([sig, parts]) => window.__times.sweep(sig, parts), [sig, parts]);
    if (s.none) { all.none.push(sig); continue; }
    all.surfaces++; all.cards += s.cards; all.rows += s.rows; all.bad.push(...s.bad);
  }
  return all;
};
const told = (s) => (s.bad.length ? `${s.bad.length} faults: ${s.bad.slice(0, 5).join(' | ')}` : `(${s.surfaces} surfaces, ${s.cards} cards, ${s.rows} rows${s.none.length ? `; no Time tab: ${s.none.join(', ')}` : ''})`);

section('his note of Sat 26 Dec 2026, 11:08 ("The \'infinity infinity\' is not allowing me the time backward flow"): on every surface each generator has both ways that its time can run in sight, ▶ and ◀, one choice of two; a press on ◀ turns it round, and a press on ▶ turns it back', async () => {
  const err0 = errors.length, desk = contextOf(pickDevices('laptop')[0]);
  const { ctx, page: P } = await openBare(desk, 'k=ii&print=jets&tc=c2.1_t2.1&v=-2.9127726_0_0');
  await rest(P);
  // ---- his view, under a mouse
  const say = () => P.evaluate(() => {
    const pop = document.getElementById('tc-pop'), t = window.orbiflow.tc(), turn = window.orbiflow.jetsTurn(), at = document.activeElement;
    return {
      text: t.text, sig: window.orbiflow.state().sig, address: location.hash, wanted: turn.wanted, left: turn.solve.left, armed: turn.solve.armed, focus: at && at.dataset.act ? `${at.dataset.act} ${at.dataset.val}` : '',
      ways: [...pop.querySelectorAll('.tc-gen .tc-dir')].map((b) => { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return { x, y, lit: b.getAttribute('aria-checked') === 'true', role: b.getAttribute('role'), name: b.getAttribute('aria-label'), title: b.title, seen: document.elementFromPoint(x, y)?.closest('.tc-dir') === b }; }),
    };
  });
  const press = async (way) => { await P.mouse.move(way.x, way.y); await P.mouse.down(); await P.mouse.up(); await waitFrames(P, 6); return say(); };
  await P.evaluate(() => { window.__noops = []; window.addEventListener('orbiflow:ui-noop', (e) => window.__noops.push(e.detail.control + ' ' + e.detail.reason)); });
  await P.click('#print-tc'); await P.click('#tc-tab-time'); await waitFrames(P, 6);
  const a = await say(), [on, back] = a.ways;
  ok(a.ways.length === 2 && a.ways.every((w) => w.seen && w.role === 'radio' && w.title === w.name) && on.lit && !back.lit && /time runs forwards$/.test(on.name) && /time runs backwards$/.test(back.name) && back.x > on.x && a.text === 'c2.1_t2.1',
    'at his ∞∞, before a press, the row of the translation has ▶ and ◀ beside each other, each a key that a pointer reaches, and ▶ is lit', JSON.stringify(a.ways));
  if (a.ways.length === 2) {
    const b = await press(back);
    await P.waitForFunction(() => window.orbiflow.jetsTurn().solve.left > 0 && /tc=c2\.1_t2\.r1/.test(location.hash), null, { timeout: 12000 }).catch(() => null);
    const was = await say();
    ok(b.text === 'c2.1_t2.r1' && b.ways[1].lit && !b.ways[0].lit && was.wanted && /tc=c2\.1_t2\.r1/.test(was.address), 'a press on ◀ turns its time round, with the half and the two colours that were on, and the Jets are solved for it', JSON.stringify([b.text, was.address, was.left]));
    // (what is on already, pressed again: the solve that runs goes on, and none begins anew)
    const c = await press(back), d = await press(await P.evaluate(() => { const r = document.querySelector('#tc-pop [data-act="time"][aria-checked="true"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
    await waitFrames(P, 20);
    const e = await say(), noops = await P.evaluate(() => window.__noops.join(', '));
    ok(was.left > 0 && [c, d, e].every((q) => q.text === b.text && !q.armed && q.left <= was.left) && noops === 'tc-dir on, tc-time on', 'a press on what is on already, the lit ◀ or the lit ½, changes nothing: the solve goes on, and is not begun again; and the page\'s record has the two as presses that changed nothing', JSON.stringify([was, c, d, e].map((q) => [q.text, q.left, q.armed])) + ' ' + noops);
    const f = await press(on);
    ok(f.text === 'c2.1_t2.1' && f.ways[0].lit && !f.ways[1].lit && !f.wanted, 'and a press on ▶ turns it back', JSON.stringify([f.text, f.wanted]));
    // ---- the keyboard: the two are one stop of the Tab key, between the period and the offsets, and the arrows choose
    await P.focus('#tc-pop [data-act="m"][aria-checked="true"]');
    const keys = [];
    for (const k of ['Tab', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'Tab', 'Shift+Tab', 'Shift+Tab']) { await P.keyboard.press(k); await waitFrames(P, 2); const q = await say(); keys.push(`${q.focus} ${q.text}`); if (q.sig !== a.sig) keys.push('went to ' + q.sig); }
    ok(keys.join('; ') === 'dir 0 c2.1_t2.1; dir 1 c2.1_t2.r1; dir 0 c2.1_t2.1; dir 1 c2.1_t2.r1; dir 0 c2.1_t2.1; time 1 c2.1_t2.1; dir 0 c2.1_t2.1; m 2 c2.1_t2.1',
      'by the keys: one stop of Tab between the period and the offsets, where the arrows choose the one or the other and stay on it, and no arrow walks to the next surface', keys.join('; '));
  }
  await ctx.close();

  // ---- every surface of the catalogue
  const { precoded } = await import(path.join(here, 'jets-list.mjs'));
  const { ctx: all, page: Q } = await openBare(desk, 'k=632&marks=0&print=clocks');
  await rest(Q);
  await Q.evaluate(TIMES);
  const s = await swept(Q, precoded(), [2, 3, 12]);
  ok(s.bad.length === 0 && s.surfaces > 145 && s.rows > 2000, 'on every surface of the catalogue, in each set of its generators, both ways stand side by side in each row, one of them lit; the other is a key, or gray and says why; and no word of a row is cut and nothing lies over another thing, with the period in 2, 3 and 12, nothing turned and all that turns', told(s));
  await all.close();
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 30);

// (∗∞∞∞ has the widest names, ∗23∞ the longest word beside a wide name, 2∗22 a rotation beside the names of two mirrors, o∗∞∞ a
//  translation beside the names of three, ooooooo the most rows)
const WIDE = ['ii', '22i', '3*4', '*642', '*iii', '*23i', '2*22', '3333', 'o*ii', 'ooooooo'];
/**
 * The ways back that are pressed: the surface, the period's parts, the generator. With the period in four a press gives its row
 * four offsets where it had two; in six, on ∗333, all three rows get six, and none has any beside its keys then. And ones that
 * turn rows above them along (`QUEUE.md`, item 63): until Tue 29 Dec 2026 the last of ∗333 went 72 px down in four parts, 92 on a
 * touch screen and 180 in twelve, for the two over it got a line more, or two.
 */
const PRESSED = [['ii', 2, 0], ['*642', 2, 1], ['*642', 4, 2], ['*632', 2, 2], ['2222', 4, 0], ['2222', 4, 2], ['*442', 4, 1], ['*333', 6, 0], ['*333', 4, 2], ['*333', 12, 2]];
/** The surfaces whose counts are pressed on a phone: two generators, and three. */
const COUNTED = ['442', '*642'];
section('n-1226-110858: at each of his screens both ways of time stand in the card with nothing cut and no key under a finger\'s size, beside two offsets, three and four and with twelve under them, and a way that is pressed stays under the hand', async () => {
  const err0 = errors.length;
  for (const device of pickDevices('all')) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=632&marks=0&print=clocks');
    await rest(P);
    await P.evaluate(TIMES);
    const s = await swept(P, WIDE, [2, 3, 4, 12]), moved = [];
    for (const at of PRESSED) {
      const by = await P.evaluate((at) => window.__times.moves(...at), at).catch(() => null);
      if (!by || Math.abs(by[0]) > 1 || Math.abs(by[1]) > 1) moved.push(`${at[0]} ÷${at[1]}: ${by ? by.join(', ') + ' px' : 'no such key'}`);
    }
    // (a phone's card stands on the screen's foot. It went up by the lines that the rows got in another count, 43 px at the Pixel 10's size and 91 at the Pixel 9's: `QUEUE.md`, item 72)
    if (device.viewport.width < 700) for (const sig of COUNTED) { const by = await P.evaluate((sig) => window.__times.counts(sig), sig); if (by.d > 1) moved.push(by.at); }
    ok(s.bad.length === 0 && s.surfaces === WIDE.length && s.rows > 200 && !moved.length, `${device.name}: both ways in each row, nothing cut, every key a finger's size where a finger presses it; and the key that is pressed, a way or a count, stands where it stood`, `${told(s)}${moved.length ? '; moved: ' + moved.join('; ') : ''}`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no page error on the way', errors.slice(err0, err0 + 3).join(' | '));
}, 30);
