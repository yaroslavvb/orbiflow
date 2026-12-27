import { section, errors, ok, waitFrames, settled, open, openPrints } from '../harness.mjs';

// ---- his note of Tue 8 Dec 2026, typed with the page open: "I want to redo how turbulence is simulated to make it more
// visually pleasing. Currently it's multiscale, I want to move, get a checkbox next "viscosity setting" that's enabled
// by default. But also figure out a nice setting for a single scale, which is visually pleasing. Basically, when I
// uncheck the checkbox it uses a single scale, and when I zoom in, instead of adding more turbulence, I just get nice
// flowing lines." The box stood above the Viscosity line of the list of prints until Thu 10 Dec 2026, when he asked
// for "Time + Color" in its place ("replace multiscale checkbox (shoudl be fixed to off by default)"): the page is at
// one scale, no address says or sets the scales, and the fluid can still be told otherwise through the page's API.
// At one scale the windows that follow a zoom run no flow of their own (fluid-quality.js, ONE_SCALE): the fluid says
// so, and draws fewer passes.
section('his note of Tue 8 Dec 2026 ("when I uncheck the checkbox it uses a single scale, and when I zoom in, instead of adding more turbulence, I just get nice flowing lines") and of Thu 10 Dec ("replace multiscale checkbox (shoudl be fixed to off by default)"): the Jets are at one scale, with no box', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'dark' };
  const JETS = 'k=442&print=jets&tier=0';                  // (the level is held: on a slow card the page would give the window up)
  const look = (pg) => pg.evaluate(() => {
    const s = window.orbiflow.state(), f = window.orbiflow.fluid(), menu = document.getElementById('print-menu');
    return { print: s.print, multi: s.jetsMultiscale, api: window.orbiflow.fluid.multiscale(), engine: f.multiscale, address: s.address, open: !!menu && !menu.hidden,
      box: !!document.getElementById('print-multi') || !!document.getElementById('multi-check') || /Multiscale/.test(menu ? menu.textContent : ''),
      window: !!(f.zoomActive || f.hypZoomActive || f.sphereZoomActive), zoom: s.zoom };
  });
  const silent = (L) => !/(^|&)multi=/.test(L.address);
  // (how many passes the fluid draws a frame, by the page's own count: the middle one of the last twelve frames, read
  // more than a second after the mode was set, so that every one of them is of that mode on a busy machine too)
  const passes = async (pg) => { await pg.waitForTimeout(1300); return pg.evaluate(() => { const c = window.orbiflow.perf.summary(12).counts.fboPasses; return c ? c.p50 : NaN; }); };

  const { ctx, page: D } = await open(desk, JETS, true, true);
  await settled(D);
  await openPrints(D, true); await waitFrames(D, 3);
  const a = await look(D);
  ok(a.open && !a.box && a.multi === false && a.api === false && a.engine === false && silent(a),
    'the list of prints of the Jets has no Multiscale box; the Jets are at one scale, the fluid says so, and the address says nothing of it',
    `(a box on the page: ${a.box}; the page ${a.multi}, the fluid ${a.engine}; ${a.address})`);
  await D.keyboard.press('Escape'); await waitFrames(D, 2);

  // -- zoomed in eight times, a window follows the zoom in both modes; at one scale it draws fewer passes
  // (eight: once a zoom of four has come to rest the piece's own ink is as fine as a window's, but on a strong desk, and none is made)
  // (its programs are made one a frame, each drawn with once before the window is shown, and at one scale those of eddies of
  // its own are not made at all: after a change of the scales it comes anew, since Wed 23 Dec 2026)
  const follows = async () => { await D.waitForFunction(() => window.orbiflow.fluid().zoomActive, null, { timeout: 30000 }).catch(() => null); await waitFrames(D, 3); };
  await D.evaluate(async () => { for (let i = 1; i <= 6; i++) { window.orbiflow.setZoom(Math.exp((Math.log(8) * i) / 6)); await new Promise((r) => setTimeout(r, 140)); } });
  await follows();
  await D.evaluate(() => window.orbiflow.jetsStep(60));
  const one = await look(D), pOne = await passes(D);
  await D.evaluate(() => window.orbiflow.fluid.multiscale(true)); await follows();
  await D.evaluate(() => window.orbiflow.jetsStep(60));
  const many = await look(D), pMany = await passes(D);
  await D.evaluate(() => window.orbiflow.fluid.multiscale(false)); await follows();
  const pOne2 = await passes(D);
  ok(one.window && many.window && one.engine === false && many.engine === true && many.api === true && silent(many) && Math.abs(one.zoom - 8) < 0.02 && pOne > 0 && pMany >= pOne + 6 && Math.abs(pOne2 - pOne) < 1.5,
    'zoomed in eight times on 442 a window follows the zoom; told through the API to be multiscale (fn.fluid.multiscale(true)), the fluid draws at least six passes a frame more, those of the window\'s own flow, and the address still says nothing of it; told to be at one scale again, it draws as few as before',
    `(zoom ${one.zoom}; a window in use: ${one.window} at one scale, ${many.window} multiscale; passes a frame: ${pOne.toFixed(1)} at one scale, ${pMany.toFixed(1)} multiscale, ${pOne2.toFixed(1)} at one scale again; ${many.address})`);
  const shot1 = await D.evaluate(() => { const s = window.orbiflow.shot(); let lit = 0; for (let i = 0; i < s.data.length; i += 16) if (s.data[i] + s.data[i + 1] + s.data[i + 2] > 60) lit++; return lit / (s.data.length / 16); });
  // (54 in a hundred with the added swirl of before Sat 26 Dec 2026, and 48 of plain Navier and Stokes, whose plumes are shorter)
  ok(shot1 > 0.4, 'and the picture at one scale is a picture: more than two fifths of it are lit', `(${Math.round(100 * shot1)} in a hundred of it lit)`);

  // -- an address of Tue 8 or Wed 9 Dec 2026 that says multi=1 or multi=0 opens at one scale, as every address does
  await D.goto(D.url().split('#')[0] + '#k=442&print=jets&multi=1'); await D.reload(); await settled(D);
  const e = await look(D);
  await D.goto(D.url().split('#')[0] + '#k=442&print=jets&multi=0'); await D.reload(); await settled(D);
  const e3 = await look(D);
  ok(e.multi === false && e.engine === false && e3.multi === false && e3.engine === false,
    'a page opened on an address of those days that says multi=1, or multi=0, is at one scale',
    `(multi=1: the page ${e.multi}, the fluid ${e.engine}; multi=0: the page ${e3.multi}, the fluid ${e3.engine})`);
  await ctx.close();
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
