import { DEVICES, contextOf } from '../../lib/devices.mjs';
import { section, errors, ok, waitFrames, openBare, rest } from '../harness.mjs';

// His note of Mon 14 Dec 2026, 21:22 (n-1214-212253): "when I click on the zip it—uh, the zip proof—on the black background, it should, it should say something. It should just give a short phrase explaining what this is.
// Maybe in the background it'll stylishly say that it's Conway's zip proof, whereas unfolding doesn't need to say anything."
// The class: his screens, the two themes, the page and the picture alone on the whole screen, and all that moves in that picture: a step that plays, a hand that turns the patch, that brings it nearer.
section('his note of Mon 14 Dec 2026, 21:22: Zip it up says on its ground that it is Conway\'s zip proof, behind the patch and in no hand\'s way, and Unfold says nothing', async () => {
  const err0 = errors.length, bad = { stands: [], reads: [], moves: [], hands: [], alone: [], elsewhere: [] }, sizes = [], ratios = [];
  /** The name as it stands: its box in the picture's, what it lies on (of the page's keys, or of what is there with the picture alone), what a press in the middle of each line meets, and how its ink stands out from the ground. */
  const look = (P, what = 'button, input, a[href], .jrail') => P.evaluate((what) => {
    const el = document.querySelector('.zip-name'), lines = [...el.querySelectorAll('span')], c = document.getElementById('zipc'), at = c.getBoundingClientRect(), b = el.getBoundingClientRect(), of = lines.map((l) => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect(); });
    const seen = (e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 3, over = (r) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
    const app = document.querySelector('main.app').getBoundingClientRect(), card = getComputedStyle(document.querySelector('main.app'), '::after').content !== 'none' ? app.left : Infinity;
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const light = (color) => { g.fillStyle = color; g.fillRect(0, 0, 1, 1); const [r, gr, bl] = [...g.getImageData(0, 0, 1, 1).data].map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * bl; };
    const ink = light(getComputedStyle(el).color), ground = light(getComputedStyle(document.documentElement).backgroundColor);
    return {
      seen: seen(el), says: el.getAttribute('aria-label'), text: el.textContent, font: parseFloat(getComputedStyle(el).fontSize), box: [b.left - at.left, b.top - at.top, b.width, b.height].map((v) => Math.round(v)),
      inside: b.left >= at.left && b.top >= at.top && b.right <= Math.min(at.right, card) && b.bottom <= at.bottom, keys: [...document.querySelectorAll(what)].filter((k) => seen(k) && over(k.getBoundingClientRect())).map((k) => k.id || k.className),
      hits: of.map((r) => document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id), first: of[0].left + of[0].width / 2, mid: of[0].top + of[0].height / 2, ratio: (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05),
    };
  }, what);
  const up = (P) => P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity; }, null, { timeout: 20000 });
  /** While `act` goes on the page looks at the name in every frame: how many places, sizes, inks and strengths it had. */
  const kept = async (P, act) => {
    await P.evaluate(() => { const had = window.__name = new Set(), el = document.querySelector('.zip-name'); (function look() { if (window.__name !== had) return; const b = el.getBoundingClientRect(), c = getComputedStyle(el); had.add([b.left, b.top, b.width, b.height, c.color, c.opacity, getComputedStyle(el.parentElement).opacity].join()); requestAnimationFrame(look); })(); });
    await act(); await waitFrames(P, 3);
    return P.evaluate(() => { const n = window.__name.size; window.__name = null; return n; });
  };
  for (const device of DEVICES) for (const theme of ['dark', 'light']) {
    const at = `${device.id}, ${theme}`, { page: P } = await openBare({ ...contextOf(device), colorScheme: 'dark' }, `k=532&print=quotient&tab=surface&gk=zip&theme=${theme}`);
    const press = (sel) => (device.touch ? P.tap(sel) : P.click(sel));
    await rest(P);
    const before = await look(P);
    await press('#unf-open'); await up(P); await waitFrames(P, 2);
    const a = await look(P);
    sizes.push(`${device.id} ${a.font.toFixed(0)}`); ratios.push(a.ratio);
    if (!(!before.seen && a.seen && a.says === 'Conway’s ZIP proof' && a.text === 'Conway’sZIP proof' && a.inside && !a.keys.length && a.hits.every((h) => h === 'zipc'))) bad.stands.push(`${at}: ${a.box.join()}${a.inside ? '' : ', out of the picture'}${a.keys.length ? `, on ${a.keys.join(' ')}` : ''}; a press there meets ${a.hits.join()}`);
    if (!(a.ratio >= 4.5 && a.font >= 20)) bad.reads.push(`${at}: ${a.ratio.toFixed(1)} to 1, ${a.font} px`);
    if (theme === 'dark') {
      const turned = () => P.evaluate(() => { const z = window.orbiflow.zip.state(); return JSON.stringify([z.q, z.zoom, z.put]); }), t0 = await turned();
      const step = await kept(P, async () => { await press('#zip-next'); await P.waitForFunction(() => window.orbiflow.zip.state().pos >= 1, null, { timeout: 15000 }); }), t1 = await turned();
      // (a hand that comes down on the name has the patch)
      const drag = await kept(P, async () => { await P.mouse.move(a.first, a.mid); await P.mouse.down(); await P.mouse.move(a.first + 90, a.mid + 40, { steps: 8 }); await P.mouse.up(); }), t2 = await turned();
      const nearer = await kept(P, async () => { await P.mouse.move(a.first + 60, a.mid + 90); await P.mouse.wheel(0, -300); await P.waitForTimeout(250); }), t3 = await turned();
      if (step !== 1 || drag !== 1 || nearer !== 1) bad.moves.push(`${at}: in a step it was ${step} things, under a drag ${drag}, under a wheel ${nearer}`);
      if (!(t0 === t1 && t1 !== t2 && t2 !== t3)) bad.hands.push(`${at}: the patch ${t1 === t2 ? 'did not turn' : 'turned'}, and ${t2 === t3 ? 'came no nearer' : 'came nearer'}`);
      // (the line of the meter comes up there with a hand, and stands in the same corner)
      await press('#full-btn'); await waitFrames(P, 3); await P.mouse.move(a.first + 200, a.mid + 200, { steps: 3 }); await P.waitForFunction(() => document.documentElement.dataset.fullSeen === '1', null, { timeout: 5000 }); await P.waitForTimeout(400);
      const f = await look(P, '.slot-main button, .slot-main .jrail, .fps-meter');
      if (!(f.seen && f.inside && !f.keys.length && f.hits.every((h) => h === 'zipc'))) bad.alone.push(`${at}: ${f.box.join()}${f.inside ? '' : ', out of the picture'}${f.keys.length ? `, on ${f.keys.join(' ')}` : ''}; a press there meets ${f.hits.join()}`);
      await P.evaluate(() => document.getElementById('full-exit').click()); await waitFrames(P, 3);
    }
    await press('#zip-kind'); await P.waitForFunction(() => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn; }, null, { timeout: 20000 }); await waitFrames(P, 3);
    // (the patch takes a sixth of a second to go, and its name goes with it: until Wed 30 Dec 2026 both went at a stroke)
    await P.waitForFunction(() => !document.querySelector('.zip-name').checkVisibility(), null, { timeout: 2000 }).catch(() => {});
    const u = await P.evaluate(() => ({ name: document.querySelector('.zip-name').checkVisibility(), marks: document.querySelectorAll('.jask, .jpop, #unf-help').length, words: [...document.querySelectorAll('#unfview *')].filter((e) => !e.children.length && e.textContent.trim() && e.checkVisibility() && e.getBoundingClientRect().width > 2 && !e.closest('.labels')).map((e) => e.textContent.trim()) }));
    if (u.name || u.marks || u.words.length) bad.elsewhere.push(`${at}: ${u.name ? 'the name is there; ' : ''}${u.marks} question marks; ${u.words.join(' ')}`);
    await P.context().close();
  }
  const n = 2 * DEVICES.length, told = (list, else_) => (list.length ? `${list.length} of ${n}: ${list.slice(0, 5).join('; ')}` : else_);
  ok(!bad.stands.length, 'pressed, Zip it up has "Conway\'s ZIP proof" on its ground, at each of his screens in both themes: whole in the picture, clear of the card and of every key, and behind the patch\'s canvas, which has every press', told(bad.stands, `(letters of ${[...new Set(sizes)].join(', ')} px)`));
  ok(!bad.reads.length, 'its ink stands out from the ground as text is to, 4.5 to 1 or more, and its letters are 20 px or more', told(bad.reads, `(${Math.min(...ratios).toFixed(1)} to 1 and more)`));
  ok(!bad.moves.length, 'it stands: in every frame of a step that plays, of a drag and of a wheel it has one place, one size, one ink and one strength', told(bad.moves));
  ok(!bad.hands.length, 'and it is in no hand\'s way: a drag that begins on it turns the patch', told(bad.hands));
  ok(!bad.alone.length, 'with the picture alone on the whole screen it stands so too, clear of the key back and of the meter\'s line', told(bad.alone));
  ok(!bad.elsewhere.length, 'Unfold, the other view of the strip, says nothing: no name, no question mark, no word', told(bad.elsewhere));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
