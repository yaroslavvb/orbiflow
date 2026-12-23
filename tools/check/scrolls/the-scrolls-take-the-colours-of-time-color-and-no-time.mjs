import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

section('his note of Sat 12 Dec 2026, 22:00 ("the scrolls view should have the color offset editor, just like I have in Clockwork ... a single scroll, without animation, and it should support the color rings"): the Scrolls take the colours of Time + Color, and no time', async () => {
  const err0 = errors.length, bad = [], said = [];
  const desk = { ...contextOf(pickDevices('laptop')[0]), deviceScaleFactor: 1 };
  for (const [sig, chart] of [['442', ''], ['*632', ''], ['332', 'lambert'], ['*532', ''], ['3333', ''], ['*23i', ''], ['*3.', ''], ['*8.', ''], ['ii', ''], ['2*i', 'ring']]) {
    const { ctx, page: P } = await openBare(desk, `k=${sig}&print=scrolls&marks=0${chart ? '&chart=' + chart : ''}`);
    await rest(P);
    await P.evaluate(() => window.orbiflow.waitShaders()); await waitFrames(P, 3);      // (a hyperbolic surface's own painter is there by then: clocks-fold-gl.js)
    const say = () => P.evaluate(() => { const c = window.orbiflow.clocks(), t = window.orbiflow.tc(), s = window.orbiflow.state(); return { print: s.print, drawn: c.drawn, at: c.at.map((q) => [q.x, q.y, q.px]), inks: new Set(c.classes.map((k) => k.colour)).size, full: c.classes.every((k) => k.phase === 0.5), text: t.text, problem: t.info.problem || '', tabs: [...document.querySelectorAll('#tc-pop [role="tab"]')].map((b) => b.textContent.trim()).join(' '), name: document.getElementById('print-tc').getAttribute('aria-label'), link: (s.address.match(/tc=([^&]*)/) || [])[1] || '' }; });
    const a = await say();
    await P.click('#print-tc'); await waitFrames(P, 6);
    const b = await say();
    const key = await P.evaluate(() => { const b = [...document.querySelectorAll('#tc-pop [data-act="col"]')].find((b) => !b.disabled && b.dataset.val === '1'); return b ? `#tc-pop [data-act="col"][data-gen="${b.dataset.gen}"][data-val="1"]` : null; });
    if (key) await P.click(key);
    await waitFrames(P, 8);
    const c = await say();
    await P.mouse.move(3, 3); await P.evaluate(() => document.activeElement && document.activeElement.blur()); await waitFrames(P, 4);
    await still(P, 'a'); await P.waitForTimeout(500); await still(P, 'b');
    const drift = await stillsApart(P, 'a', 'b'), stayed = a.at.filter((q) => q[2] > 6).every((q) => c.at.some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.5)), n = Number((/^c(\d+)/.exec(c.text) || [])[1] || 0), line = `${sig}${chart ? ' ' + chart : ''}: ${c.text}, ${c.inks} inks on ${c.drawn} scrolls`;
    said.push(line);
    if (!(b.tabs === 'Color' && a.inks === 1 && a.name === 'Color' && n >= 2 && c.inks === n && c.full && stayed && c.drawn === a.drawn && !c.problem && c.link === c.text && c.name === `Color: ${n} colors` && drift === 0)) bad.push(`${line}; tabs "${b.tabs}", named "${c.name}", full ${c.full}, where they were ${stayed}, address "${c.link}", "${c.problem}", drift ${(100 * drift).toFixed(2)}`);
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === 10, 'under the Scrolls the card has the one tab Color; +1 for a generator colours the scrolls, each still full and where it stood, with nothing moving, on the plane, the sphere, the hyperbolic plane (a cusp too), two rosettes and two friezes; the address says the colouring', bad.length ? bad.slice(0, 4).join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 8);
