import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { watchFirstDraws } from '../../lib/first-draws.mjs';
import { steppedInit } from '../../lib/stepped-page.mjs';
import { DOWNSAMPLE_FS, REDUCE_FS, STATS_FS, CADENCE_FS, TC_INK_FS } from '../../../src/fidelity-math.js';
import * as sim from '../../../src/fluid-shaders-sim.js';
import * as display from '../../../src/fluid-shaders-display.js';
import * as bent from '../../../src/fluid-shaders-chart-shut.js';
import * as ball from '../../../src/fluid-sphere-shaders.js';
import { base, browser, section, errors, ok } from '../harness.mjs';

/** In the page, before its own scripts: the fluid's context is watched from its beginning. Each first draw, and each program begun, with the number of the picture before it; and a program with the browser's frame too, for a step may begin one, and the picture before a step is the last frame's. */
const watchFluid = () => {
  const context = HTMLCanvasElement.prototype.getContext, at = () => window.orbiflow?.fluid?.().frames || 0;
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    const gl = context.call(this, kind, ...a);
    if (gl && this.className === 'fluid-gl' && !window.__fluid) {
      const link = gl.linkProgram, begun = [];
      window.__fluid = { begun, ...window.__watchFirstDraws(gl, at) };
      gl.linkProgram = (prog) => { begun.push({ prog, at: at(), frame: window.__step.nth }); link.call(gl, prog); };
    }
    return gl;
  };
};

/** An iPad's page on an address, its clock stepped a frame at a time. khr: whether the browser says when a program is linked. */
const opened = async (hash, khr) => {
  const ctx = await browser.newContext({ ...contextOf(pickDevices('ipad-chrome')[0]), serviceWorkers: 'block' });
  await ctx.addInitScript(steppedInit, { card: 'Apple GPU', ipad: true, alike: !khr });
  await ctx.addInitScript({ content: `window.__watchFirstDraws = ${watchFirstDraws};` });
  await ctx.addInitScript(watchFluid);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}${base.includes('?') ? '&' : '?'}tier=0#${hash}`, { waitUntil: 'load' });
  return { ctx, page };
};

// The list: a hyperbolic surface in the Poincaré disc (the address he opens, with an offset on two generators), one with a cusp, a
// flat one in the plane, then on Riemann's sphere, then one of another geometry, a ball; and three of them as a browser has them that
// does not say when a program is linked (Firefox), which had it worst. On each: the first frames at rest, a hand, and Play.
section('his ask of Wed 23 Dec 2026, 12:40 ("Look at the fn-telemetry to see problems with rendering speed, drops in frames, hitches"; of the 19 visits since 20 Dec that opened the Jets 9 had one step of 0.2 to 2.5 s in their first seconds, and all seven in Firefox stopped for 0.7 to 2.6 s): from their first picture on, no frame of the Jets begins two of their programs, or draws with one for the first time in the picture', async () => {
  const err0 = errors.length, rows = [], said = [];
  const names = Object.entries({ ...sim, ...display, ...bent, ...ball }).filter(([, source]) => typeof source === 'string');
  for (const [name, hash, then, khr] of [
    ['*642 with an offset', 'k=*642&tc=c2.0.0.1_t2.0.0.1', [], true], ['*23∞', 'k=*23i', [], true], ['532', 'k=532', [], true],
    ['632', 'k=632', [['on Riemann\'s sphere', 'k=632&chart=riemann', false], ['then 3333', 'k=3333', true]], true],
    ['3333', 'k=3333', [], false], ['*442 on Riemann\'s sphere', 'k=*442&chart=riemann', [], false], ['*532', 'k=*532', [], false],
  ]) {
    const { ctx, page } = await opened(`${hash}&print=jets`, khr);
    const got = await page.evaluate(async ({ then, meters, names }) => {
      const S = window.__step, f = window.orbiflow, step = S.frame.bind(S), drawn = () => f.fluid().frames || 0, source = ({ prog }) => S.sources.get(prog)?.[1];
      S.nth = 0; S.frame = (...a) => { S.nth++; return step(...a); };
      const nameOf = (one) => (names.find(([, s]) => s === source(one)) || ['a program of ' + (source(one) || '').length + ' characters'])[0];
      /** Until a picture is drawn (`held`: until the one before has stood still, too). false where none comes. */
      const picture = async (held) => {
        for (let i = 0, was = drawn(); i < 6000; i++, was = drawn()) {
          await S.frame();
          if (drawn() === was) held = false; else if (!held) return was;
        }
        return -1;
      };
      const seen = async (what, held) => {
        const from = await picture(held), frames = async (n, hand) => { for (let i = 0; i < n; i++) await S.frame(hand); };
        await frames(7);
        await frames(10, S.sway());
        S.pointer('pointerup', 0.5, 0.55);
        document.getElementById('go2').click();
        await frames(10);
        const played = !!f.play();
        document.getElementById('go2').click();
        await frames(4);
        // (the meters lay programs of their own over the picture: they are not the fluid's. What was drawn with in a corner of a small
        //  picture before the first of this surface was drawn with ahead)
        const own = (one) => !meters.includes(source(one)), W = window.__fluid, by = {};
        const first = W.take().filter(own).filter(({ at, clipped }) => at > from || (at === from && !clipped));
        const inOne = {}; for (const one of W.begun.splice(0).filter(own)) if (one.at > from) { const it = (by[one.at] ||= { begun: 0, first: [] }); it.begun = Math.max(it.begun, inOne[one.frame] = (inOne[one.frame] || 0) + 1); }
        for (const one of first) (by[one.at] ||= { begun: 0, first: [] }).first.push(nameOf(one) + (one.clipped ? '' : ' in the picture'));
        const wrong = Object.entries(by).filter(([, { begun, first }]) => begun > 1 || first.length > 1 || first.some((n) => n.endsWith('in the picture')));
        return {
          what, played, pictures: from < 0 ? 0 : drawn() - from, firsts: Math.max(0, ...Object.values(by).map((b) => b.first.length)), begun: Math.max(0, ...Object.values(by).map((b) => b.begun)),
          wrong: wrong.slice(0, 4).map(([at, { begun, first }]) => `picture ${at - from}: ${begun} begun, ${first.length} drawn with first${first.length ? ' (' + first.slice(0, 5).join(', ') + ')' : ''}`),
        };
      };
      const all = [await seen('', false)];
      for (const [what, hash, held] of then) { location.hash = `#${hash}&print=jets`; all.push(await seen(what, held)); }
      return all;
    }, { then, meters: [DOWNSAMPLE_FS, REDUCE_FS, STATS_FS, CADENCE_FS, TC_INK_FS], names });
    await ctx.close();
    for (const { what, played, pictures, wrong, firsts, begun } of got) {
      const which = [name, what, khr ? '' : 'as in Firefox'].filter(Boolean).join(', ');
      if (pictures < 20 || !played) rows.push(`${which}: ${pictures} pictures were drawn${played ? '' : ', and Play did not run'}`);
      else if (wrong.length) rows.push(`${which}: ${wrong.join('; ')}`);
      said.push(`${which} ${begun}, ${firsts}`);
    }
  }
  ok(rows.length === 0 && said.length === 9, 'in the plane, on Riemann\'s sphere, on the disc, with a cusp and on the ball, at rest, under a hand and under Play, a frame begins at most one of the Jets\' programs, and one that none has drawn with is drawn with in a corner of a small picture first, alone',
    rows.length ? rows.join(' | ') : `(the most that a frame began, and drew with first: ${said.join('; ')})`);
  // (another surface and the Jets put on at once, where the Weave of the first one stands: as many frames as their programs take an
  //  empty picture would stand in its place, a flash)
  const { ctx, page } = await opened('k=2345&print=weave', true);
  const put = await page.evaluate(async () => {
    const S = window.__step, f = window.orbiflow, stage = document.getElementById('stage2'), c2 = document.getElementById('c2'), chain = stage.querySelector('.chain-gl');
    const small = document.createElement('canvas'), g = small.getContext('2d', { willReadFrequently: true });
    small.width = small.height = 64;
    const stands = () => { g.clearRect(0, 0, 64, 64); g.drawImage(c2, 0, 0, 64, 64); return [stage.dataset.print, chain && getComputedStyle(chain).visibility, g.getImageData(0, 0, 64, 64).data.join()].join(); };
    for (let i = 0; i < 40; i++) await S.frame();
    const was = stands(), out = { waited: 0, gone: 0, then: '' };
    location.hash = '#k=2222&print=jets';
    for (let i = 0; i < 6000 && !out.then; i++) {
      await S.frame();
      if (f.fluid().frames) out.then = stage.dataset.print;
      else if (f.state().print === 'jets') { out.waited++; if (stands() !== was) out.gone++; }
    }
    return out;
  });
  await ctx.close();
  ok(put.waited > 0 && put.gone === 0 && put.then === 'jets', 'what stood before stands, as it was, until the Jets that are put on in its place have their first picture',
    `(they were waited for through ${put.waited} frames, of which ${put.gone} did not show the Weave as it stood; then ${put.then || 'no picture'})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
