import { section, errors, ok, openBare, rest, waitFrames, baseFor } from '../harness.mjs';

// His typed answer of Wed 23 Dec 2026, "answer is yes for all", to three questions: does a cut-open 2222 unfold toward the front (his note of Sun 20 Dec, 20:16:
// "make sure the things unfold from the front so it's easier to see this way"); do the surfaces that open with the scissors on wear their print too; and does
// Plain go on to the next surface as the other prints do. (The first is a matter of the mesh: test/printed-unfold.test.js.)
/** Every kind of surface that opens with the scissors on and has a tile to wear. */
const OPENS = ['xx', '2*22', '22x', '*2222', 'xxx', 'xxxx', '*3333', '2*33', '*22222', '*4242'];
const VIEW = { viewport: { width: 560, height: 640 }, colorScheme: 'dark' };
const up = (page) => page.evaluate(() => {
  const s = window.orbiflow.state();
  return { sig: s.sig, print: s.print, dec: s.dec, address: s.address, sel: s.sel.length, coat: document.querySelector('[data-torus]')?.dataset.torus || '', painted: !!window.orbiflow.stage.pose?.named,
    names: [...document.querySelectorAll('#labels3 .fig-label')].filter((e) => e.style.visibility !== 'hidden' && /[^\s]/.test(e.textContent)).length };
});
const type = async (page, sig) => { await page.fill('#custom-in', sig); await page.press('#custom-in', 'Enter'); await rest(page); await waitFrames(page, 4); };
/** A surface as a link opens it. */
const link = async (page, sig) => { await page.goto('about:blank'); await page.goto(`${baseFor()}#k=${sig}&tab=surface`); await page.waitForFunction(() => window.orbiflow && window.orbiflow.state); await rest(page); await waitFrames(page, 4); };
/** A place of the figure's canvas where a tap falls on each end, one place to an end. */
const ends = (page) => page.evaluate(() => {
  const box = document.getElementById('c3').getBoundingClientRect(), found = new Map();
  for (let y = 4; y < box.height; y += 5) for (let x = 4; x < box.width; x += 5) {
    const p = window.orbiflow.stage.pick(x, y); if (!p) continue;
    const k = p.key, a = found.get(k) || { n: 0, x: 0, y: 0, all: [] }; a.n++; a.x += x; a.y += y; a.all.push([x, y]); found.set(k, a);
  }
  return [...found.values()].map((a) => { const mx = a.x / a.n, my = a.y / a.n; const [x, y] = a.all.sort((p, q) => Math.hypot(p[0] - mx, p[1] - my) - Math.hypot(q[0] - mx, q[1] - my))[0]; return [box.left + x, box.top + y]; });
});

section('his yes of Wed 23 Dec 2026: a surface that opens with the scissors on wears its print, and is cut on it', async () => {
  const err0 = errors.length, { ctx, page } = await openBare(VIEW, 'k=xx&tab=surface'), wrong = [];
  for (const sig of OPENS) {
    await link(page, sig);
    const s = await up(page);
    if (!(s.dec && s.painted && s.names >= 1)) wrong.push(`${sig}: ${s.dec ? '' : 'no scissors, '}${s.painted ? s.print : 'bare'}, ${s.names} names`);
  }
  ok(!wrong.length, `the ${OPENS.length} surfaces that open with the scissors on have their print, and the names of their ends`, wrong.join(' | '));

  // (xxxx: a tap on the painted figure chooses an end; with two chosen the loop about them is drawn on it, and it keeps its print, for it is the shape that is cut: "Ideally, use the same shape, and the cut functionality works with it", his ask of the same day; the cut, and healed again)
  await link(page, 'xxxx');
  // (the cards below change with each tap, and the figure's box with them: a place is asked for anew)
  const tap = async (i) => { const at = await ends(page); await page.mouse.click(...at[i]); await rest(page); await waitFrames(page, 4); return at; };
  const at = await tap(0);
  const one = await up(page);
  await tap(1);
  const two = await up(page);
  ok(at.length >= 3 && one.sel === 1 && one.painted && two.sel === 2 && two.painted, 'a tap on the painted figure chooses an end; with two chosen it keeps its print, under the loop of the cut', `(${at.length} ends to tap; ${one.sel} chosen, ${one.painted ? 'painted' : 'bare'}; ${two.sel}, ${two.painted ? 'painted' : 'bare'})`);
  await page.evaluate(() => window.orbiflow.choose(null)); await rest(page); await waitFrames(page, 4);
  const none = await up(page);
  ok(none.painted && none.sel === 0, 'with nothing chosen it wears the print again');
  await tap(0); await tap(1);
  const was = await page.evaluate(() => window.orbiflow.state().cuts.map((c) => c.id));
  await page.evaluate(() => window.orbiflow.cut()); await rest(page); await waitFrames(page, 4);
  const cut = await up(page), made = (await page.evaluate(() => window.orbiflow.state().cuts.map((c) => c.id))).filter((x) => !was.includes(x));
  await page.evaluate((id) => window.orbiflow.join(id), made[0]); await rest(page); await waitFrames(page, 4);
  const healed = await up(page);
  ok(made.length === 1 && cut.painted && healed.painted, 'cut in two it keeps its print, with its cuffs, and healed it wears it still', `(${made.length} cut, ${cut.painted ? 'painted' : 'bare'}, then ${healed.painted ? 'painted' : 'bare'})`);
  ok(errors.length === err0, 'nothing is thrown', errors.slice(err0).join(' | ').slice(0, 300));
  await ctx.close();
});

section('his yes of Wed 23 Dec 2026: Plain goes on to the next surface', async () => {
  const { ctx, page } = await openBare(VIEW, 'k=o2223&tab=surface'), lost = [];
  await page.evaluate(() => window.orbiflow.setPrint('plane')); await rest(page);
  for (const sig of ['*532', 'ooo', '22f', '2222']) { await type(page, sig); const s = await up(page); if (sig !== '22f' && (s.coat !== 'plane' || !/&coat=plane/.test(s.address))) lost.push(`${sig}: ${s.coat || 'none'}, ${s.address}`); }
  ok(!lost.length, 'Plain stays through the painted figures, the drawings, and past a strip that wears nothing; the address says it', lost.join(' | '));
  await page.evaluate(() => window.orbiflow.setPrint('pebbles')); await type(page, 'o2223');
  const s = await up(page);
  ok(s.print === 'pebbles' && s.coat === 'paint', 'a print chosen after it goes on in its place', `(${s.print}, ${s.coat})`);
  await ctx.close();
});
