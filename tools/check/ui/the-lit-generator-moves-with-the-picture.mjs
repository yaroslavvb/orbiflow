import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His note of Wed 23 Dec 2026, 17:29 (n-1223-172907), of 3333 in the Quotient on the disc, Play at ×8 about a generator, on the
// iPad: "I can see clear ghosting as it's moving … it's always orienting in the same place. The orientation should be relative to
// the surface … the motion blur is not quite correct." So whatever is lit over the picture turns with the surface, is of the
// same picture as the pattern, and goes through the shutter that the pattern goes through. The rule and its arithmetic are in
// test/lit-exposure.test.js, and what it looks like, held against the average of sharp pictures, in test/lit-smear.test.js; here is the
// page itself, a picture at a time.
const VIEWS = [
  ['3333 at his address', 'k=3333&p=01a.a23&c=2.63392_0_0&print=quotient&marks=0&v=0_3.1349913601_0.8813744456_3.1415926536', 'orbit.3.1'],
  ['442 in the Jets', 'k=442&print=jets&marks=1', 'orbit'],
  ['∗642, a mirror', 'k=*642&print=chain&marks=1', 'mirror'],
  ['237 in the band', 'k=237&chart=band&print=quotient&marks=1', 'orbit'],
  ['532 on the globe', 'k=532&print=chain&marks=1', 'orbit'],
  // (two thousand arrowheads, most of them hard by the rim: laid one by one they took 1.4 s a picture in WebKit, and the rim was white)
  ['o∗∞∞, a slide', 'k=o*ii&print=quotient&marks=1', 'handle'],
  ['o∗∞∞, the turn about a point at infinity', 'k=o*ii&print=quotient&marks=1', 'horo'],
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
      const look = () => {
        const c = document.getElementById('tc-over'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let y = 0, burnt = 0;
        for (let i = 0; i < d.length; i += 4) { y += d[i + 3] * d[i]; if (d[i + 3] > 200 && d[i] > 240 && d[i + 2] > 110) burnt++; }      // (paler than the yellow itself, #ffd640)
        return { light: Math.round(y / 65025 / (c.width / c.clientWidth) ** 2), burnt };
      };
      // (what is asked of the overlay's canvas in a picture: how often it draws, and how many small pictures it lays)
      const P = CanvasRenderingContext2D.prototype, own = {}, asked = { draws: 0, images: 0 };
      for (const k of ['fill', 'stroke', 'drawImage']) { own[k] = P[k]; P[k] = function (...a) { if (this.canvas.id === 'tc-over') { asked.draws++; if (k === 'drawImage') asked.images++; } return own[k].apply(this, a); }; }
      const over = () => { const o = fn.tc().over; return { on: o.on, steps: o.steps, turn: o.mark ? o.mark.turn : null, copies: o.copies }; };
      fn.path.set({ dir: row.dataset.way, rate: 8 }); fn.goOn(true); await S.frames(20);
      fn.skipLog.flush('manual');
      const go = [];
      asked.draws = asked.images = 0;
      for (let i = 0; i < 24; i++) { await S.frame(); if (i % 3 === 0) go.push({ ...over(), ...look() }); }
      const log = fn.skipLog.flush('manual'), each = { draws: Math.round(asked.draws / 24), images: asked.images };
      Object.assign(P, own);
      fn.goOn(false); await S.frames(60);
      return { way: row.dataset.way, go, rest: { ...over(), ...look() }, each, marks: log && log.generatorMarks };
    }, way);
    await ctx.close();
    const { go = [], rest = {}, each = {}, marks } = got;
    ok(go.length === 8 && go.every((g) => g.on && g.steps >= 1) && rest.on && rest.steps === 0, `${name}: exposed in every picture of Play, and sharp when it is over`, JSON.stringify(got).slice(0, 400));
    const light = go.map((g) => g.light / rest.light), mean = light.reduce((a, b) => a + b, 0) / light.length;
    // (over a dark ground a smear is laid stronger, since a canvas averages the stored values and not the light: up to twice as strong and more, for a thin line)
    ok(mean > 0.75 && mean < 2.6, `${name}: as much light in motion as at rest`, JSON.stringify(light.map((x) => +x.toFixed(2))));
    ok(go.every((g) => g.burnt <= rest.burnt + 40), `${name}: and nowhere more than the yellow itself, however many crowd there`, JSON.stringify([rest.burnt, ...go.map((g) => g.burnt)]));
    ok(each.draws > 0 && each.draws < 450 && each.images === 0, `${name}: it asks little of its canvas`, JSON.stringify(each));
    ok(!!marks && marks.sharp === 0 && marks.ghostFrames === 0 && marks.exposed >= 24, `${name}: and the page hears of it, and counts no mark drawn sharp over a moving picture`, JSON.stringify(marks));
    if (go[0] && go[0].turn !== null) {
      const turns = new Set(go.map((g) => Math.round((g.turn * 180) / Math.PI)));
      ok(turns.size >= 7, `${name}: its mark turns with the surface`, [...turns].join(' '));
    }
  }
  ok(errors.length === err0, 'and the page says no error', errors.slice(err0).join(' | ').slice(0, 300));
});

// What a turn brings in is looked for once more when it is over, between two pictures, and one more picture is asked for to show it. Over
// Jets that are held still that is the only one, and in the joined tree of Thu 24 Dec 2026 it was asked for and never drawn: of ∗642 on the
// band 404 copies stood where one that is lit then has 483. (In the plane and the disc nothing was missing: there the list reaches farther than the window.)
section('a generator lit over Jets that are held still has all of its copies when Play has stopped, though nothing else is drawn any more', async () => {
  const err0 = errors.length, { ctx, page } = await stepped('k=*642&chart=band&print=jets&marks=0', 'ipad-chrome');
  const got = await page.evaluate(async () => {
    const S = window.__step, fn = window.orbiflow, copies = () => { const c = fn.tc().over.copies; return c ? c.marks + c.lines : 0; }, out = [];
    const pin = async () => { [...document.querySelectorAll('#tc-pop .tc-gen')].find((g) => /mirror/i.test(g.querySelector('.tc-what').textContent)).querySelector('.tc-name').click(); await S.frames(12); await S.breathe(); };
    fn.tcCard('color'); await S.frames(12); await S.breathe(); await pin(); if (!fn.tc().over.on) await pin();
    fn.setPrintPaused(true); await S.frames(40);
    for (const n of [47, 83]) {
      fn.path.set({ dir: 'orbit.6', rate: 4 }); fn.goOn(true); await S.frames(n); fn.goOn(false); await S.frames(40); await S.breathe(); await S.frames(6);
      const o = { held: fn.state().printPaused, on: fn.tc().over.on, stands: copies() };
      await pin(); await pin(); out.push({ ...o, anew: copies() });
    }
    return out;
  });
  await ctx.close();
  ok(got.every((g) => g.held && g.on && g.anew > 200 && Math.abs(g.stands - g.anew) <= 2), 'as many as one that is lit then', JSON.stringify(got));
  ok(errors.length === err0, 'and the page says no error', errors.slice(err0).join(' | ').slice(0, 300));
});
