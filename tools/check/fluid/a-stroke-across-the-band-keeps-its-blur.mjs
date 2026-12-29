import { pick as pickDevices } from '../../lib/devices.mjs';
import { pictureOf, picturesApart } from '../../lib/stepped-page.mjs';
import { errors, ok, section } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// His typed ask of Wed 23 Dec 2026, 12:40: "Look at the fn-telemetry to see problems with rendering speed, drops in frames,
// hitches, fix the most impactful problems". What his iPad lost fastest it lost here, the Jets in the band under a flick
// across the strip (177 pictures drawn and 124 lost in five seconds, 3333, Sat 19 Dec): the far end of the picture goes 900 px
// in a frame, so every pixel asks for some 35 moments, and each moment's place in the band is a logarithm and an arc tangent.
// The passes before the last now place four moments of a stretch exactly and take the others from the cubic through those
// (bandOnCubics in src/fluid-shaders-flow-h.js).
//
// Read by the picture: two pages under the same hand on the same clock, one as it is and one whose every draw is told to
// place each moment exactly, as the page did. The band lying, on a tablet, and upright, on a phone. (One finger on the Fluid
// draws and moves no picture; what moves it goes by the same lines.)
const VIEWS = [['ipad-chrome', 'k=3333&chart=band&print=jets', 28], ['pixel-10', 'k=*642&chart=band&print=jets', 12]];   // (and the moments a pixel asks for at the least)

/** In the page: every draw whose moments stand on cubics is counted, and with `exact` it is told to place each by itself. (On the contexts themselves: the page's meter has a drawArrays of its own there.) */
const watch = (exact) => {
  const S = window.__step, at = new Map();
  S.cubics = 0;
  for (const gl of S.gls) {
    const draw = gl.drawArrays;
    gl.drawArrays = function (...a) {
      const p = this.getParameter(this.CURRENT_PROGRAM);
      if (!at.has(p)) at.set(p, this.getUniformLocation(p, 'uBandCubics'));
      const l = at.get(p);
      if (l && this.getUniform(p, l) > 0) { S.cubics++; if (exact) this.uniform1i(l, 0); }
      return draw.apply(this, a);
    };
  }
};
/** A flick: five frames aslant across the strip from near its right end, and let go. */
const flick = () => {
  const S = window.__step, put = (type, u) => S.pointer(type, 0.82 - 0.16 * u, 0.46 + 0.16 * u);
  let i = 0;
  S.hand = () => { const j = i++; if (j <= 5) put(j ? 'pointermove' : 'pointerdown', j / 5); else if (j === 6) put('pointerup', 1); };
};

section('his ask of Wed 23 Dec 2026 ("problems with rendering speed, drops in frames, hitches"): under a flick across the band most moments of the blur are taken from cubics, and the picture is the one with each placed exactly', async () => {
  const err0 = errors.length, bad = [], said = [];
  for (const [id, hash, least] of VIEWS) {
    const device = pickDevices(id)[0], pages = [await steppedAt(device, hash, 'tier=1'), await steppedAt(device, hash, 'tier=1')], shots = [];
    for (const [i, { page }] of pages.entries()) {
      await page.evaluate(watch, i === 1);
      await page.evaluate(async () => { const S = window.__step; await S.frames(60); await S.made(); });
      await page.evaluate(flick);
      const frames = [];
      // (the flick, the letting go and the first of the glide)
      for (let k = 0; k < 12; k++) { const g = await pictureOf(page, { hand: true }), t = await page.evaluate(() => (window.orbiflow.fluid().flowTaps || {}).total || 0); frames.push({ ...g, taps: t }); }
      shots.push({ frames, cubics: await page.evaluate(() => window.__step.cubics) });
    }
    for (const { ctx } of pages) await ctx.close();
    const [now, exact] = shots, off = now.frames.map((g, k) => picturesApart(g, exact.frames[k])), mean = Math.max(...off.map((o) => o.mean)), far = Math.max(...off.map((o) => o.far));
    const moved = picturesApart(now.frames[3], now.frames[4]).mean, taps = Math.max(...now.frames.map((g) => g.taps)), name = `${hash.replace('&chart=band&print=', ', ')} on ${id}`;
    said.push(`${name}: ${mean.toFixed(3)} levels apart at the most, up to ${taps} moments, ${now.cubics} passes by cubics (a frame of the flick changes ${moved.toFixed(1)})`);
    if (!(now.cubics >= 4 && taps >= least && mean <= 0.05 && far === 0 && moved > 1)) bad.push(`${name}: ${mean.toFixed(3)} levels apart, ${(1e6 * far).toFixed(0)} pixels of a million by more than 24, ${taps} moments, ${now.cubics} passes by cubics, a frame changes ${moved.toFixed(2)}`);
  }
  ok(bad.length === 0 && said.length === VIEWS.length, 'over twelve frames of a flick and its glide the two pictures are within a twentieth of a level of 255 on the mean, lying and upright', bad.length ? bad.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 6);
