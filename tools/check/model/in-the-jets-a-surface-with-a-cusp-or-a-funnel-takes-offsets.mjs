import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('his note of Fri 11 Dec 2026, 22:46, from the iPad ("I\'m trying to do the time plus color modifications for the two three infinity, and it says not yet implemented. implement this functionality"): in the Jets a surface with a cusp or a funnel takes offsets in time and of the colours from the card as any other does, its film has the law of the assignment, its address opens on it, and an assignment too large for the fluid is refused by itself', async () => {
  const err0 = errors.length;
  const ipad = { ...contextOf(pickDevices('ipad-chrome')[0]), colorScheme: 'dark' };
  const T = 6, PER = 12;                                  // (the period, s; pictures read in one)
  const ready = (pg) => pg.waitForFunction(() => { const fl = window.orbiflow.fluid(), j = window.orbiflow.jets(); return fl && fl.ready && j && j.on; }, null, { timeout: 20000 }).catch(() => null);
  const say = (pg) => pg.evaluate(() => {
    const t = window.orbiflow.tc(), card = document.getElementById('tc-pop');
    return { text: t.text, index: t.index, problem: t.info.problem, address: window.orbiflow.state().address, jets: window.orbiflow.jets().jets.length, words: card && !card.hidden ? card.textContent.replace(/\s+/g, ' ') : '',
      offers: [...document.querySelectorAll('#tc-pop .tc-gen .tc-chip')].filter((b) => !b.disabled && b.getAttribute('aria-disabled') !== 'true' && b.dataset.val !== '0').length, look: card && !card.hidden };
  });
  // (a key that is grey, or not there, is left: what should have come of it is then missing below)
  const press = async (pg, act, gen, val) => {
    const key = pg.locator(`#tc-pop [data-act="${act}"]${gen === null ? '' : `[data-gen="${gen}"]`}[data-val="${val}"]`);
    if ((await key.count()) === 1 && await key.isEnabled()) { await key.tap(); await waitFrames(pg, 8); }
  };
  // The film, read off the screen every twelfth of a period for a period and as much more as the generator costs, the
  // Jets' clock stepped from one to the next: at some thousand places within `reach` of the middle of the picture, and
  // where the generator carries each of them (window.orbiflow.tcCarry, the page's own map). `law`: how far the picture
  // at the carried place is from the picture at the place, `cost` of a period earlier (0..255); `moments`: how far the
  // picture at the same places is from itself that much earlier. For a generator that costs no time but moves the colours:
  // `law` is taken at one moment by the strongest of the three channels, which an ink of another hue has as strong, and
  // `moments` is how far the places are from one another.
  const film = async (pg, gen, cost, reach) => {
    await pg.evaluate(() => { for (let i = 0; i < 7; i++) window.orbiflow.jetsStep(120); });
    // (the card draws a generator for a mouse that has moved since the last tap, tc-hover.js, and it writes itself
    // anew a moment after a press and whenever the fluid has something new to say: on a busy machine the drawing had gone
    // again by the time its map was asked for. So the map is asked for until it is there)
    let at = null;
    for (let i = 0; i < 40 && !at; i++) {
      await pg.mouse.move(6, 6 + 4 * (i % 2)); await pg.mouse.move(14, 14);
      await pg.hover(`.tc-gen[data-gen="${gen}"] .tc-name`, { timeout: 5000 }).catch(() => null); await waitFrames(pg, 3);
      at = await pg.evaluate((reach) => {
        const box = document.getElementById('stage2').getBoundingClientRect(), pts = [];
        for (let y = 8; y < box.height - 8; y += 12) for (let x = 8; x < box.width - 8; x += 12) pts.push([x, y]);
        const to = window.orbiflow.tcCarry(pts, reach);
        return to ? pts.map((p, k) => [p, to[k]]).filter((x) => x[1]) : null;
      }, reach);
    }
    if (!at) return { law: 999, moments: 1, places: 0 };
    return pg.evaluate(async ({ at, cost, T, PER }) => {
      const O = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), shift = Math.round(cost * PER), frames = [];
      const t0 = O.jets().clock, raf = () => new Promise((r) => requestAnimationFrame(r));
      const read = () => {
        const s = O.shot(), w = s.w, h = s.data.length / 4 / w, kx = w / box.width, ky = h / box.height, r = Math.max(2, Math.round(4 * kx));
        const mean = ([x, y]) => {
          const cx = Math.round(x * kx), cy = Math.round(y * ky), c = [0, 0, 0]; let n = 0;
          for (let v = Math.max(0, cy - r); v <= Math.min(h - 1, cy + r); v += 2) for (let u = Math.max(0, cx - r); u <= Math.min(w - 1, cx + r); u += 2) { const i = 4 * (v * w + u); c[0] += s.data[i]; c[1] += s.data[i + 1]; c[2] += s.data[i + 2]; n++; }
          return [c[0] / n, c[1] / n, c[2] / n];
        };
        return { from: at.map((a) => mean(a[0])), to: at.map((a) => mean(a[1])) };
      };
      for (let j = 0; j < PER + shift; j++) {
        const need = Math.round(60 * (t0 + (j * T) / PER - O.jets().clock));
        if (need > 0) O.jetsStep(need);
        await raf(); await raf();
        frames.push(read());
      }
      const far = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += (Math.abs(A[i][0] - B[i][0]) + Math.abs(A[i][1] - B[i][1]) + Math.abs(A[i][2] - B[i][2])) / 3; return s / A.length; };
      const strong = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += Math.abs(Math.max(...A[i]) - Math.max(...B[i])); return s / A.length; };
      let law = 0, moments = 0, n = 0;
      for (let j = 0; j < PER; j++, n++) {
        const now = frames[j + shift], was = frames[j];
        if (shift) { law += far(now.to, was.from); moments += far(now.from, was.from); } else { law += strong(now.to, now.from); moments += strong(now.from, now.from.map((_, i) => now.from[(i + 137) % now.from.length])); }
      }
      return { law: law / n, moments: moments / n, places: at.length };
    }, { at, cost, T, PER });
  };

  // ---- the card, from his own view of 23∞ to a surface with three funnels: the keys pressed, and what must come of them.
  // [name, address, count of parts and its number, generator and part pressed, the text, copies, the generator's cost in periods, reach]
  const HIS = 'k=23i&p=012&c=&print=jets&eye=0.08_-0.357_1_-2.993', off = [], laws = [], rounds = [], said = [];
  const cases = [
    ['23∞, his view, half a period on the half turn', HIS, ['m', 2], [1, 1], 't2.0.1', 2, 1 / 2, 1.6],
    ['23∞, a third of a period on the turn of three', HIS, ['m', 3], [0, 1], 't3.1.0', 3, 1 / 3, 1.6],
    ['23∞ in three colours', HIS, ['n', 3], [0, 1], 'c3.1.0', 3, 0, 1.6],
    ['∗23∞, half a period on a mirror', 'k=*23i&print=jets', ['m', 2], [0, 1], 't2.1.0.0', 2, 1 / 2, 1.6],
    ['23 with a funnel, half a period on the half turn', 'k=23f&print=jets', ['m', 2], [1, 1], 't2.0.1', 2, 1 / 2, 1.6],
    ['three funnels, half a period on the slide along one', 'k=fff&print=jets', ['m', 2], [0, 1], 't2.1.0', 2, 1 / 2, 2.6],
  ];
  for (const [name, hash, [count, parts], [gen, val], text, copies, cost, reach] of cases) {
    const { ctx, page } = await openBare(ipad, hash);
    await ready(page); await rest(page);
    await page.evaluate((tab) => window.orbiflow.tcCard(tab), count === 'n' ? 'color' : 'time'); await waitFrames(page, 8);
    const before = await say(page);
    await press(page, count, null, parts);
    await press(page, count === 'n' ? 'col' : 'time', gen, val);
    await page.waitForFunction((n) => window.orbiflow.tc().index === n, copies, { timeout: 6000 }).catch(() => null);
    await waitFrames(page, 6);
    const now = await say(page);
    if (!(before.look && before.offers > 0 && !/Not yet/.test(before.words) && now.text === text && now.index === copies && !now.problem && now.jets % copies === 0 && now.jets >= 2 * copies && new RegExp('(^|&)tc=' + text.replace(/\./g, '\\.') + '(&|$)').test(now.address))) {
      off.push(`${name}: the card ${before.look ? 'open' : 'shut'}, ${before.offers} keys to press${/Not yet[^.]*\./.test(before.words) ? ', "' + before.words.match(/Not yet[^.]*\./)[0] + '"' : ''}; then "${now.text}", ${now.index} copies of ${copies}, ${now.jets} jets, "${now.problem}", ${now.address}`);
    }
    const f = now.index === copies ? await film(page, gen, cost, reach) : { law: 999, moments: 1, places: 0 };
    said.push(`${name}: ${f.law.toFixed(1)} against ${f.moments.toFixed(1)} at ${f.places} places`);
    if (!(f.places >= 150 && f.moments > 4 && f.law < 0.4 * f.moments)) laws.push(said[said.length - 1]);
    await ctx.close();
    // the address it wrote, opened anew
    const { ctx: c2, page: again } = await openBare(ipad, now.address.replace(/^.*#/, ''));
    await ready(again);
    const back = await say(again);
    if (!(back.text === text && back.index === copies && !back.problem)) rounds.push(`${name}: ${now.address} opened on "${back.text}", ${back.index} copies, "${back.problem}"`);
    await c2.close();
  }
  ok(!off.length, `the card offers its keys on ${cases.length} surfaces and settings of the class, his own view of 23∞ first, and a press on one lays the copies and writes the address: ${cases.map((c) => c[4]).join(', ')}`, off.join(' || ') || `(${cases.length} of ${cases.length})`);
  ok(!laws.length, 'the film has the assignment\'s law: the picture where the generator carries a place is the picture at that place as much of the period earlier as the generator costs, or at once in another ink as strong, to less than four tenths of what lies between two such moments, or places', `(${said.join('; ')})`);
  ok(!rounds.length, 'each address it wrote opens on the same assignment', rounds.join(' || ') || `(${cases.length} of ${cases.length})`);

  // ---- an assignment whose piece the fluid's grid cannot hold is refused, and says so for itself alone
  {
    const { ctx, page } = await openBare(ipad, 'k=fff&print=jets&tc=t3.1.0');
    await ready(page); await rest(page);
    const no = await say(page);
    await page.evaluate(() => window.orbiflow.tcCard('time')); await waitFrames(page, 8);
    const open = await say(page);
    // (a third is no number of halves. Until Sat 19 Dec 2026 another count threw such an offset away; at his word of that day, "losing time offsets and
    //  constraints being silently ignored", it stays, the card says so, and Clear is what puts it down)
    await press(page, 'm', null, 2);
    const kept = await say(page);
    await page.tap('#tc-pop [data-act="none"]'); await waitFrames(page, 8);
    await press(page, 'm', null, 2);
    await press(page, 'time', 0, 1);
    await page.waitForFunction(() => window.orbiflow.tc().index === 2, null, { timeout: 6000 }).catch(() => null);
    const yes = await say(page);
    ok(no.index === 1 && no.problem === 'The piece of surface that 3 copies make is too large for the fluid.' && open.words.includes(no.problem) && open.offers > 0 && kept.text === 't3.1.0' && /No solution with these delays in 2 parts\. Clear Time first/.test(kept.words) && yes.index === 2 && yes.text === 't2.1.0' && !yes.problem,
      'three funnels with a third of a period on a slide: the card says that this piece of three copies is too large for the fluid, and half a period on the same surface is taken', `("${no.problem}", ${no.index} copy; ${open.offers} keys; two parts pressed on it, ${kept.text}, "${(/No solution[^.]*\.[^.]*\./.exec(kept.words) || ['nothing said'])[0]}"; cleared, then ${yes.text}, ${yes.index} copies "${yes.problem}")`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 5);
