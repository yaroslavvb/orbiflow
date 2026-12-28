import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { still } from '../helpers/still.mjs';
import { stillsApart } from '../helpers/stills-apart.mjs';

section('his note of Sat 12 Dec 2026, 21:53 ("if I change the generator offsets under time and color, it doesn\'t actually update them ... it needs to happen when my animation is stopped"): a stopped picture takes an offset at once and stands still again, in every print that takes one, on every kind of surface', async () => {
  const err0 = errors.length, bad = [], said = [];
  // [his view first; then each print with each half on a surface of each kind]
  const cases = [
    ['k=432&chart=lambert&print=clocks&marks=0', 'time'], ['k=432&chart=lambert&print=clocks&marks=0', 'col'],
    ['k=442&print=jets', 'time'], ['k=*632&print=jets', 'col'], ['k=332&print=jets', 'time'], ['k=x&print=jets', 'col'], ['k=*2223&print=jets', 'col'], ['k=2223&print=jets', 'time'],
    ['k=3333&print=clocks', 'time'], ['k=*3.&print=clocks', 'time'], ['k=*ii&print=clocks', 'col'], ['k=4*2&print=scrolls', 'col'], ['k=332&print=scrolls&chart=lambert', 'col'],
  ];
  // (by the page's own clock, a sixtieth of a second a picture. The picture of a stopped flow is grown a little at each of its
  // pictures, some forty of them, as it opens and again at a press: by the machine's clock a busy one was in the middle of that
  // when 0.9 s and 0.7 s had gone by, and one view or another failed in half of the runs of 26 and 27 Dec 2026)
  for (const [view, act] of cases) {
    const { ctx, page: P } = await stepped(view + '&paused=1', 'ipad-chrome');
    const frames = (n) => P.evaluate((n) => window.__step.frames(n), n);
    // (the browser gives a canvas over when it is asked for a picture, and the first one after pictures that nobody looked at is an older one)
    const seen = async (name) => { await still(P, name); await still(P, name); };
    await P.evaluate(async (act) => {
      const O = window.orbiflow, S = window.__step;
      for (let i = 0; i < 90 && O.tc().info.wait; i++) await S.frames(10);
      await S.frames(60); await S.made();
      O.tcCard(act === 'time' ? 'time' : 'color'); await S.frames(20);
    }, act);
    const off = async () => { await P.mouse.move(3, 3); await P.evaluate(() => { if (document.activeElement) document.activeElement.blur(); }); await frames(4); };   // (no generator is lit over the picture)
    await off(); await seen('a'); await frames(18); await seen('a2');
    const key = await P.evaluate((act) => { const b = [...document.querySelectorAll(`#tc-pop [data-act="${act}"]`)].find((b) => !b.disabled && b.getAttribute('aria-checked') !== 'true' && b.dataset.val !== '0'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, act);
    if (!key) { bad.push(`${view} ${act}: nothing to press`); await ctx.close(); continue; }
    await P.mouse.click(...key); await off(); await frames(56); await seen('b'); await frames(24); await seen('b2');
    const r = { was: await stillsApart(P, 'a', 'a2'), change: await stillsApart(P, 'a', 'b'), then: await stillsApart(P, 'b', 'b2'), ...(await P.evaluate(() => ({ text: window.orbiflow.tc().text, problem: window.orbiflow.tc().info.problem || '', paused: window.orbiflow.state().printPaused, print: window.orbiflow.state().print }))) };
    const line = `${view.replace(/&marks=0/, '')} ${r.text}: ${(100 * r.change).toFixed(1)} in a hundred`;
    said.push(line);
    if (!(r.text !== '' && !r.problem && (r.paused || r.print === 'scrolls') && r.was < 0.002 && r.change > 0.01 && r.then < 0.002)) bad.push(`${line} changed (before the press ${(100 * r.was).toFixed(2)}, after it ${(100 * r.then).toFixed(2)}; stopped ${r.paused}; "${r.problem}")`);
    await ctx.close();
  }
  ok(bad.length === 0 && said.length === cases.length, 'stopped, the Clocks, the Jets and the Scrolls show an offset the moment it is pressed, in time and in colour, on the plane, the sphere, the hyperbolic plane, a rosette and a frieze, and then stand still again', bad.length ? bad.slice(0, 5).join('; ') : `(how much of the picture changed: ${said.join('; ')})`);
  ok(errors.length === err0, 'no error on the page through it', errors.slice(err0, err0 + 3).join(' | '));
}, 10);
