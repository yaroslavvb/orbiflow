import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His note of Wed 23 Dec 2026, 17:29 (n-1223-172907), of 3333 in the Quotient on the disc, Play at ×8 about a generator, on the
// iPad: "I can see clear ghosting as it's moving … it's always orienting in the same place. The orientation should be relative to
// the surface … the motion blur is not quite correct." So whatever is lit over the picture turns with the surface, is of the
// same picture as the pattern, and goes through the shutter that the pattern goes through. The rule and its arithmetic are in
// test/lit-exposure.test.js; here is the page itself, a picture at a time.
const VIEWS = [
  ['3333 at his address', 'k=3333&p=01a.a23&c=2.63392_0_0&print=quotient&marks=0&v=0_3.1349913601_0.8813744456_3.1415926536', 'orbit.3.1'],
  ['442 in the Jets', 'k=442&print=jets&marks=1', 'orbit'],
  ['∗642, a mirror', 'k=*642&print=chain&marks=1', 'mirror'],
  ['237 in the band', 'k=237&chart=band&print=quotient&marks=1', 'orbit'],
  ['532 on the globe', 'k=532&print=chain&marks=1', 'orbit'],
];
section('his note of Wed 23 Dec 2026, 17:29 ("I can see clear ghosting … The orientation should be relative to the surface"): a generator lit from Play\'s list turns with the surface, goes through the shutter with the pattern under it, and stands sharp when it stops', async () => {
  const err0 = errors.length;
  for (const [name, hash, way] of VIEWS) {
    const { ctx, page } = await stepped(hash, 'ipad-chrome');
    const got = await page.evaluate(async (way) => {
      const S = window.__step, fn = window.orbiflow;
      fn.path.open(); await S.frames(4);
      const row = [...document.querySelectorAll('#path-ways .path-way')].find((b) => b.dataset.way.startsWith(way));
      if (!row) return { ways: [...document.querySelectorAll('#path-ways .path-way')].map((b) => b.dataset.way) };
      const r = row.getBoundingClientRect(), at = { bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'pen', isPrimary: true, clientX: r.left + 8, clientY: r.top + 8 };
      for (const type of ['pointerover', 'pointerenter', 'pointermove']) row.dispatchEvent(new PointerEvent(type, at));
      await S.frames(4);
      if (!fn.tc().over.on) { row.focus(); await S.frames(4); }        // (the keyboard lights one too)
      /** The yellow light of what is lit, px². */
      const light = () => { const c = document.getElementById('tc-over'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let y = 0; for (let i = 0; i < d.length; i += 4) y += d[i + 3] * d[i]; return Math.round(y / 65025 / (c.width / c.clientWidth) ** 2); };
      const over = () => { const o = fn.tc().over; return { on: o.on, steps: o.steps, turn: o.mark ? o.mark.turn : null, copies: o.copies }; };
      fn.path.set({ dir: row.dataset.way, rate: 8 }); fn.goOn(true); await S.frames(20);
      fn.skipLog.flush('manual');
      const go = [];
      for (let i = 0; i < 24; i++) { await S.frame(); if (i % 3 === 0) go.push({ ...over(), light: light() }); }
      const log = fn.skipLog.flush('manual');
      fn.goOn(false); await S.frames(60);
      return { way: row.dataset.way, go, rest: { ...over(), light: light() }, marks: log && log.generatorMarks };
    }, way);
    await ctx.close();
    const { go = [], rest = {}, marks } = got;
    ok(go.length === 8 && go.every((g) => g.on && g.steps >= 1) && rest.on && rest.steps === 0, `${name}: exposed in every picture of Play, and sharp when it is over`, JSON.stringify(got).slice(0, 400));
    const light = go.map((g) => g.light / rest.light), mean = light.reduce((a, b) => a + b, 0) / light.length;
    // (over a dark ground a smear is laid stronger, since a canvas averages the stored values and not the light: up to twice and more of them for a thin line)
    ok(mean > 0.8 && mean < 2.5, `${name}: as much light in motion as at rest`, JSON.stringify(light.map((x) => +x.toFixed(2))));
    ok(!marks || (marks.sharp === 0 && marks.ghostFrames === 0), `${name}: and the page counts no mark drawn sharp over a moving picture`, JSON.stringify(marks));
    if (go[0] && go[0].turn !== null) {
      const turns = new Set(go.map((g) => Math.round((g.turn * 180) / Math.PI)));
      ok(turns.size >= 7, `${name}: its mark turns with the surface`, [...turns].join(' '));
    }
  }
  ok(errors.length === err0, 'and the page says no error', errors.slice(err0).join(' | ').slice(0, 300));
});
