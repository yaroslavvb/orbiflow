// the-ball-on-lees-triangle-and-mercators-strip.mjs — the ball's two flat maps beside Peirce's square: the map itself, every
// print on it, the hand and Play, the marks at rest and in motion, and Time + Color's generator.
import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, browser, errors, ok, waitFrames, openBare, baseFor, rest, pictured, state } from '../harness.mjs';

// His note of Sat 12 Dec 2026, 21:42: "I kind of like the Pierce Quincuncial. Maybe add a couple of other flat
// visualizations which, lay out the three-dimensional ball onto a sphere, onto a plane"; Tue 15 Dec, 14:10, "I still don't
// have a mercator view for spherical orbifolds"; Sat 19 Dec, 22:52, "also add some extra ones, like the Mercator projection".
// Built on Sun 13 Dec 2026 on a branch and laid on the page as it is on Tue 22 Dec (src/sphere-sheet.js).
/** How a link says the ball whose axis is upright: of 532 that of its fives, and of a ball with one axis that one. */
const UPRIGHT = { 532: '-0.2201396_0.0299124_-0.2221015_0.949376', axial: '-0.5_-0.5_-0.5_0.5' };
const BALLMAPS = {
  charts: ['lee', 'mercator'],
  screens: () => pickDevices('laptop,ipad-chrome,pixel-10'),
  /** The page shows this address, at rest, and has drawn it. */
  show: async (P, hash) => {
    await P.evaluate((h) => { location.hash = h; }, hash);
    const q = new URLSearchParams(hash);
    await P.waitForFunction(([chart, print]) => { const s = window.orbiflow.state(); return s.kind === 'S' && s.chart === chart && s.print === print && !s.moving && !s.settling; }, [q.get('chart') || 'globe', q.get('print')], { timeout: 20000 });
    await pictured(P);
    if (q.get('print') === 'fluid' || q.get('print') === 'jets' || q.get('print') === 'waves') await P.evaluate(() => window.orbiflow.jetsStep && window.orbiflow.jetsStep(90));
    await waitFrames(P, 4);
  },
  /** How much of the picture has ink on it and in how many colours, told over a grid of it. */
  ink: (P) => P.evaluate(() => {
    const sh = window.orbiflow.shot(), w = sh.w, d = sh.data, h = d.length / 4 / w, seen = new Map();
    let n = 0;
    for (let y = 3; y < h; y += 7) for (let x = 3; x < w; x += 7) { const i = 4 * (y * w + x), k = `${d[i] >> 4},${d[i + 1] >> 4},${d[i + 2] >> 4}`; seen.set(k, (seen.get(k) || 0) + 1); n++; }
    const top = [...seen.values()].sort((a, b) => b - a);
    return { colours: top.filter((c) => c > 2).length, ground: top[0] / n };
  }),
  /** The marks in the middle of the screen's picture, which are its only grays: how many points of it, and how light they are on the average. */
  grays: async (P) => {
    const b = await BALLMAPS.pane(P), w = Math.min(440, b.w), h = Math.min(500, b.h), png = await P.screenshot({ clip: { x: b.x + 0.45 * b.w - w / 2, y: b.y + (b.h - h) / 2, width: w, height: h } });
    return P.evaluate(async (s) => {
      const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode();
      const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let n = 0, sum = 0;
      for (let k = 0; k < d.length; k += 4) { const low = Math.min(d[k], d[k + 1], d[k + 2]); if (low > 60 && Math.max(d[k], d[k + 1], d[k + 2]) - low < 16) { n++; sum += low; } }
      return { n, light: sum / Math.max(1, n) };
    }, png.toString('base64'));
  },
  /** Where the picture's middle is on the screen, and its size. */
  pane: (P) => P.evaluate(() => { const r = document.getElementById('c2').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }),
};

section('his note of Sat 12 Dec 2026, 21:42 ("I kind of like the Pierce Quincuncial. Maybe add a couple of other flat visualizations which, lay out the three-dimensional ball ... onto a plane"): Lee\'s triangle and Mercator\'s strip, the same map in the shader as under the hand, with the surface\'s own symmetry in the picture', async () => {
  const err0 = errors.length, SHEET = await import(path.join(here, '..', 'src', 'sphere-chart.js'));
  // ---- the shader's map and the page's, a hundredth of a pixel apart at the most, at the largest the sheets are drawn
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=532&chart=lee&print=chain');
    await rest(P);
    const N = 96;
    const read = await P.evaluate(({ N, glsl }) => {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2');
      if (!gl || !gl.getExtension('EXT_color_buffer_float')) return null;
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0, 0.0, 1.0); }'));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nprecision highp int;\nuniform int uC;\nuniform vec2 uSpan;\nout vec4 o;\n${glsl}\nvoid main() { vec2 Z = (gl_FragCoord.xy / ${N}.0 - 0.5) * uSpan; vec3 p = uC == 2 ? peirceToS2(Z) : sheetToS2(uC, Z); o = vec4(p, uC == 2 ? 1.0 : sheetReach(uC, p)); }`));
      gl.linkProgram(p); gl.useProgram(p);
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, N, 0, gl.RGBA, gl.FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer()); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.bindVertexArray(gl.createVertexArray()); gl.viewport(0, 0, N, N);
      const out = {};
      for (const [id, span] of [[2, [16, 11]], [5, [16, 11]], [6, [10, 6]]]) {
        gl.uniform1i(gl.getUniformLocation(p, 'uC'), id); gl.uniform2f(gl.getUniformLocation(p, 'uSpan'), ...span); gl.drawArrays(gl.TRIANGLES, 0, 3);
        const d = new Float32Array(4 * N * N); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, d); out[id] = { span, d: [...d] };
      }
      return { out, err: gl.getError() };
    }, { N, glsl: SHEET.PEIRCE_GLSL + SHEET.SHEET_GLSL });
    const said = [];
    for (const [id, { span, d }] of Object.entries(read ? read.out : {})) {
      const T = SHEET.sheetOf(+id), S = SHEET.sphereChartGeom(+id, 1705, 1082, [0, 0], 1).S;
      let off = 0, reach = 0, bad = 0;
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const k = 4 * (j * N + i), u = ((i + 0.5) / N - 0.5) * span[0], v = ((j + 0.5) / N - 0.5) * span[1], p = T.toBall(u, v), s = T.scaleAt(p);
        if (![d[k], d[k + 1], d[k + 2], d[k + 3]].every(Number.isFinite)) { bad++; continue; }
        off = Math.max(off, S * s * Math.hypot(d[k] - p[0], d[k + 1] - p[1], d[k + 2] - p[2]));
        if (+id !== 2 && s < 8) reach = Math.max(reach, Math.abs(d[k + 3] * s - 1));
      }
      said.push({ name: T.name, off, reach, bad });
    }
    // (Peirce's square is read beside them: its shader's series is shorter than the page's, by a twentieth of a pixel)
    ok(read && read.err === 0 && said.length === 3 && said.every((x) => x.off < (x.name === 'peirce' ? 0.1 : 0.01) && x.reach < 1e-3 && x.bad === 0),
      'the shader puts a pixel of each sheet where the page has it under a finger, to a hundredth of a pixel on the laptop\'s whole window, and no pixel is nowhere',
      said.map((x) => `${x.name}: ${x.off.toFixed(5)} px${x.reach ? `, its scale to ${x.reach.toExponential(0)}` : ''}${x.bad ? `, ${x.bad} NOT A NUMBER` : ''}`).join('; '));
    await ctx.close();
  }
  // ---- the surface's motions are the sheet's: slid by one of them the picture is the same picture, turned by one it is
  // the same picture turned
  {
    const { ctx, page: P } = await openBare({ viewport: { width: 1100, height: 800 } }, 'k=532&chart=lee&print=pebbles&marks=0');
    await rest(P);
    const SIDE = 6.869261369, ROW = SIDE * Math.sqrt(3) / 2, rows = [];
    const CASES = [
      // [surface, sheet, slides that are its own, one that is not, the turn (degrees) and the point it goes about, the print]
      // (on Mercator's strip the ball stands as on the globe since Wed 30 Dec 2026, his word; with its axis upright it is a frieze there, as the links say that were made while the strip opened so)
      // (Draw held still: a wheel that stood on the edge of the first copy of the ball had three spokes of five, and the one a
      //  slide away all of them: Tue 22 Dec 2026. Torn so, 0.24 to 0.31% of the picture differs, and none of it now)
      ['532', 'lee', [[SIDE / 2, 0], [SIDE / 4, ROW / 2], [SIDE, 0]], [0.9, 0.4], [60, [SIDE / 4, 0]]],
      ['*432', 'lee', [[SIDE / 2, 0], [-SIDE / 4, ROW / 2]], [0.9, 0.4], [120, [0, -ROW / 6]]],
      ['532', `mercator&v=${UPRIGHT['532']}`, [[2 * Math.PI / 5, 0], [4 * Math.PI / 5, 0]], [0.5, 0], [180, [0, 0]]],
      ['22(7)', `mercator&v=${UPRIGHT.axial}`, [[2 * Math.PI / 7, 0]], [0.5, 0], [180, [0, 0]]],
      ['532', `mercator&v=${UPRIGHT['532']}`, [[2 * Math.PI / 5, 0], [4 * Math.PI / 5, 0]], [0.5, 0], [180, [0, 0]], 'draw&paused=1'],
      ['532', 'lee', [[SIDE / 2, 0], [SIDE / 4, ROW / 2]], [0.9, 0.4], [60, [SIDE / 4, 0]], 'draw&paused=1'],
    ];
    for (const [sig, chart, own, not, [deg, about], print = 'pebbles'] of CASES) {
      // (how far off a turned sample may find its like, px: Draw's lines are 2 px of ink with a soft edge, and of the samples on them
      //  2% have none within one)
      const near = print === 'pebbles' ? 1 : 3;
      await BALLMAPS.show(P, `k=${sig}&chart=${chart}&print=${print}&marks=0`);
      // (by one painter: until the card's programs are there the canvas draws the ball, half a second long, with bands a little wider, and no such picture is held beside one of the card's)
      if (print === 'pebbles') await P.waitForFunction(() => window.orbiflow.disc.renderPath() === 'sphere-gl', null, { timeout: 15000 });
      const got = await P.evaluate(async ({ own, not, deg, about, near }) => {
        const o = window.orbiflow, fr = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const slideTo = async (pan) => { o.model().st.peircePan = pan.slice(); o.disc.setPeircePan(pan); o.setZoom(1.0001); o.setZoom(1); await fr(); const s = o.shot(); return { w: s.w, d: s.data.slice() }; };
        const base = [0.31, 0.17], A = await slideTo(base), G = o.disc.sphereGeom(), k = A.w / document.getElementById('c2').clientWidth, h = A.d.length / 4 / A.w;
        const apart = (B) => { let n = 0, m = 0; for (let i = 0; i < A.d.length; i += 4 * 13) { m++; if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) > 60) n++; } return n / m; };
        const same = []; for (const s of own) same.push(apart(await slideTo([base[0] + s[0], base[1] + s[1]])));
        const other = apart(await slideTo([base[0] + not[0], base[1] + not[1]]));
        // (turned: each sample of the picture beside the sample at its turned place)
        const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180), ax = k * (G.cx + G.S * (about[0] + base[0])), ay = k * (G.cy - G.S * (about[1] + base[1]));
        let off = 0, n = 0;
        for (let y = 5; y < h; y += 9) for (let x = 5; x < A.w; x += 9) {
          const X = Math.round(ax + c * (x - ax) + s * (y - ay)), Y = Math.round(ay - s * (x - ax) + c * (y - ay));
          if (X < near + 1 || Y < near + 1 || X > A.w - near - 2 || Y > h - near - 2) continue;
          const i = 4 * (y * A.w + x); let least = 999;
          for (let dy = -near; dy <= near; dy++) for (let dx = -near; dx <= near; dx++) { const j = 4 * ((Y + dy) * A.w + X + dx); least = Math.min(least, Math.abs(A.d[i] - A.d[j]) + Math.abs(A.d[i + 1] - A.d[j + 1]) + Math.abs(A.d[i + 2] - A.d[j + 2])); }
          n++; if (least > 60) off++;
        }
        return { same, other, turned: off / n, n };
      }, { own, not, deg, about, near });
      rows.push({ what: `${sig} on ${chart.split('&')[0]}`, ok: got.same.every((x) => x < 0.001) && got.other > 0.1 && got.turned < 0.01 && got.n > 800, said: `${sig}, ${chart.split('&')[0]}, ${print}: slid by its own ${got.same.map((x) => (100 * x).toFixed(2) + '%').join(', ')} of the picture differs, by another ${(100 * got.other).toFixed(0)}%, turned by ${deg}° ${(100 * got.turned).toFixed(2)}%` });
    }
    ok(rows.every((r) => r.ok) && rows.length === CASES.length, 'the surface\'s motions are the sheet\'s: the picture of 532 and of ∗432 on Lee\'s triangle comes back when it is slid half a side and when it is turned by 60 and by 120 degrees, and on Mercator\'s strip, its axis upright, that of 532 five times to a turn and of 22(7) seven times; slid by anything else it does not', rows.map((r) => r.said).join('; '));
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 20);

section('his note of Sat 12 Dec 2026, 21:42, two more flat maps of the ball: every print draws on them, on the laptop, the iPad and the Pixel 10', async () => {
  const err0 = errors.length, bad = [], said = [], { noPrintOn } = await import(path.join(here, '..', 'src', 'print-on.js')), { makeModel } = await import(path.join(here, '..', 'src', 'model.js'));
  // (the surfaces by turns: the three kinds of ball with more than one axis, one axis, mirrors, a cross-cap, and nothing)
  const SIGS = ['532', '*432', '22(5)', '3*2', '*33', 'x', '2*3', '*', '3x', '332', '*22(4)', '1'];
  let i = 0;
  for (const device of BALLMAPS.screens()) {
    const { ctx, page: P } = await openBare(contextOf(device), 'k=532&chart=lee&print=chain');
    await rest(P);
    // (the Pants layer is of surfaces cut in pairs of pants, and no ball has one)
    const prints = (await state(P)).listed.filter((print) => !noPrintOn(makeModel('532'), print));
    for (const chart of BALLMAPS.charts) for (const print of prints) {
      const sig = SIGS[i++ % SIGS.length], at = `${device.id}, ${sig}, ${chart}, ${print}`;
      try {
        await BALLMAPS.show(P, `k=${sig}&chart=${chart}&print=${print}`);
        if (print === 'clocks') await P.waitForFunction(() => { const c = window.orbiflow.clocks(); return c.on && c.drawn + c.dots > 0; }, null, { timeout: 8000 });
        const k = await BALLMAPS.ink(P), s = await state(P);
        if (s.chart !== chart || !s.address.includes('chart=' + chart) || !(k.colours >= 2) || !(k.ground < 0.998)) bad.push(`${at}: ${k.colours} colours, ${(100 * k.ground).toFixed(1)}% one of them, at ${s.address}`);
      } catch (e) { bad.push(`${at}: ${String(e.message || e).split('\n')[0].slice(0, 90)}`); }
      said.push(at);
    }
    await ctx.close();
  }
  ok(bad.length === 0 && said.length >= 3 * 2 * 8, 'on the laptop, the iPad and the Pixel 10 every print of the list draws on both, over twelve surfaces by turns', bad.length ? `${bad.length} of ${said.length}: ${bad.slice(0, 8).join(' | ')}` : `(${said.length} pictures)`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);

section('his note of Sat 12 Dec 2026, 21:42, two more flat maps of the ball: under a hand and under Play the sheet slides, and what stood under the finger stays there', async () => {
  const err0 = errors.length, PI2 = 2 * Math.PI, SIDE = 6.869261369, rows = [];
  for (const device of BALLMAPS.screens()) {
    for (const chart of BALLMAPS.charts) {
      const { ctx, page: P } = await openBare(contextOf(device), `k=532&chart=${chart}&print=chain&marks=0`);
      await rest(P);
      const why = [], box = await BALLMAPS.pane(P), cx = box.x + 0.36 * box.w, cy = box.y + 0.6 * box.h, d = 0.12 * Math.min(box.w, box.h);
      const cdp = await ctx.newCDPSession(P);
      const under = (x, y) => P.evaluate(([x, y]) => { const r = document.getElementById('c2').getBoundingClientRect(), o = window.orbiflow, at = o.disc.toPoint(x - r.left, y - r.top), u = o.disc.unitAt(at.p), st = o.model().st; return { p: at.p, px: 1 / u, view: st.view.slice(), pan: st.peircePan.slice(), moving: o.state().moving, blur: !!(o.motion.blurInfo() || {}).blurActive }; }, [x, y]);
      const apart = (a, b) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]) * a.px;
      const turned = (a, b) => Math.max(...a.view.map((v, i) => Math.abs(v - b.view[i])));
      const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
      // ---- one finger (the mouse on the laptop), held still at the end: the point under it is the point that was
      const a = await under(cx, cy);
      if (device.touch) {
        await touch('touchStart', [[cx, cy]]);
        for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx + (d * i) / 8, cy - (0.6 * d * i) / 8]]); await waitFrames(P, 2); }
        await P.waitForTimeout(260);
      } else {
        await P.mouse.move(cx, cy); await P.mouse.down();
        for (let i = 1; i <= 8; i++) { await P.mouse.move(cx + (d * i) / 8, cy - (0.6 * d * i) / 8); await waitFrames(P, 2); }
        await P.waitForTimeout(260);
      }
      const b = await under(cx + d, cy - 0.6 * d);
      if (device.touch) await touch('touchEnd', []); else await P.mouse.up();
      await rest(P);
      if (!(apart(a, b) < 2)) why.push(`under one finger the point went ${apart(a, b).toFixed(1)} px off`);
      if (!(turned(a, b) < 1e-9)) why.push('the ball turned under a drag');
      if (!(Math.hypot(b.pan[0] - a.pan[0], b.pan[1] - a.pan[1]) > 0.1)) why.push('the sheet did not slide');
      // ---- two fingers that part: the point between them stays, and the sheet is larger
      if (device.touch) {
        const z0 = (await state(P)).zoom, c = await under(cx, cy);
        await touch('touchStart', [[cx - 30, cy], [cx + 30, cy]]);
        for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - 30 - 4 * i, cy], [cx + 30 + 4 * i, cy]]); await waitFrames(P, 2); }
        await P.waitForTimeout(260);
        const e = await under(cx, cy), z1 = (await state(P)).zoom;
        await touch('touchEnd', []); await rest(P);
        if (!(apart(c, e) < 3 * z1)) why.push(`between two fingers the point went ${apart(c, e).toFixed(1)} px off`);
        if (!(z1 > 1.5 * z0)) why.push(`two fingers made ${z0} into ${z1}`);
        if (!(turned(c, e) < 1e-9)) why.push('the ball turned under two fingers that only part');
      } else {
        await P.mouse.move(cx, cy);
        const c = await under(cx, cy), z0 = (await state(P)).zoom;
        await P.keyboard.down('Control');
        for (let i = 0; i < 6; i++) { await P.mouse.wheel(0, -30); await P.waitForTimeout(60); }
        await P.keyboard.up('Control'); await rest(P);
        const e = await under(cx, cy), z1 = (await state(P)).zoom;
        if (!(z1 > z0 * 1.1) || !(apart(c, e) < 3 * z1)) why.push(`a wheel with Control made ${z0} into ${z1} and moved the point under it ${apart(c, e).toFixed(1)} px`);
      }
      // ---- the round arrow, and Play: a slide of one period, the ball still; blurred as it goes, sharp when it stops
      await P.evaluate(() => document.getElementById('reset2').click()); await rest(P);
      const h = await under(cx, cy), s0 = await state(P);
      if (Math.hypot(...h.pan) > 1e-9 || Math.abs(s0.zoom - 1) > 1e-9 || /(^|&)v=/.test(s0.address)) why.push(`the round arrow left ${s0.address}`);
      const line = await P.evaluate(() => window.orbiflow.goLine());
      if (!(line && line.pan && line.t[0] === -1 && line.t[1] === 0 && Math.abs(line.len - (chart === 'lee' ? SIDE : PI2)) < 1e-6)) why.push(`Play's line is ${JSON.stringify(line)}`);
      await P.evaluate(() => { window.orbiflow.path.set({ rate: 8 }); window.orbiflow.goOn(true); });
      await P.waitForFunction(() => { const q = window.orbiflow.play(); return !!q && q.done > 0.5; }, null, { timeout: 8000 }).catch(() => why.push('Play did not go'));
      const blurs = await P.evaluate(async () => { let n = 0; for (let i = 0; i < 20; i++) { await new Promise((r) => requestAnimationFrame(r)); if ((window.orbiflow.motion.blurInfo() || {}).blurActive) n++; } return n; });
      const g = await under(cx, cy);
      await P.evaluate(() => window.orbiflow.goOn(false)); await rest(P);
      await P.waitForFunction(() => !(window.orbiflow.motion.blurInfo() || {}).blurActive, null, { timeout: 3000 }).catch(() => null);
      const z = await under(cx, cy);
      if (!(turned(h, g) < 1e-9 && Math.abs(g.pan[1]) < 1e-9 && Math.abs(g.pan[0]) > 0.01)) why.push(`Play took the sheet to ${g.pan.map((v) => v.toFixed(2))} and turned the ball by ${turned(h, g).toExponential(0)}`);
      if (!(blurs >= 10) || z.blur) why.push(`blurred in ${blurs} frames of 20 at eight times the pace, and ${z.blur ? 'still' : 'not'} at rest`);
      // ---- up and down: Lee's plane goes on for ever; Mercator's middle line stays in sight
      for (let i = 0; i < 6; i++) { await P.mouse.move(cx, cy); await P.mouse.down(); await P.mouse.move(cx, cy - 0.5 * box.h, { steps: 4 }); await P.waitForTimeout(120); await P.mouse.up(); await rest(P); }
      const far = await under(cx, cy), ink = await BALLMAPS.ink(P);
      if (chart === 'mercator' && !(Math.abs(far.pan[1]) <= 2.2 + 1e-9 && Math.abs(far.pan[1]) > 1)) why.push(`slid up and up, the strip stands at ${far.pan[1].toFixed(2)}`);
      if (!(ink.colours >= 2)) why.push('slid up and up, the picture is empty');
      if (why.length) rows.push(`${device.id}, ${chart}: ${why.join('; ')}`);
      await ctx.close();
    }
  }
  ok(rows.length === 0, 'on the laptop, the iPad and the Pixel 10: a finger, or the mouse, slides the sheet with the point that stood under it and the ball does not turn; two fingers, or the wheel with Control, zoom about the point between them; the round arrow brings it home and the address with it; Play slides it on by its period, blurred as it goes and sharp at rest; and Mercator\'s middle line never leaves the picture', rows.join(' | '));
  // ---- the marks of a moving sheet are as large and as light as those of the one at rest. In the ball's own moving
  // picture a mark has one size, and a sheet's scale goes from one to many times as large
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), 'k=532&chart=lee&print=chain&marks=1'), said = [];
    let good = true;
    for (const chart of BALLMAPS.charts) {
      await BALLMAPS.show(P, `k=532&chart=${chart}&print=chain&marks=1`); await P.waitForTimeout(300);
      const a = await BALLMAPS.grays(P);
      await P.evaluate(() => { window.orbiflow.path.set({ rate: 1 }); window.orbiflow.goOn(true); }); await waitFrames(P, 40);
      const blur = await P.evaluate(() => !!(window.orbiflow.motion.blurInfo() || {}).blurActive), b = await BALLMAPS.grays(P);
      await P.evaluate(() => window.orbiflow.goOn(false)); await rest(P);
      good = good && blur && a.n > 800 && Math.abs(b.n / a.n - 1) < 0.3 && Math.abs(b.light - a.light) < 20;
      said.push(`${chart}: ${a.n} points of ${a.light.toFixed(0)} at rest, ${b.n} of ${b.light.toFixed(0)} as it slides${blur ? '' : ', with no blur'}`);
    }
    ok(good, 'the marks of 532 are as large and as light while the sheet slides as at rest', `(${said.join('; ')})`);
    // ---- a press on a mark turns the ball about it, on the sheet: the picture that ends the turn is the one that began
    // it, and the marks go no farther in a frame than the picture does (a sheet shows a point over and over, and the copy
    // the point came from is the nearest one: by any other the marks are smeared right across the picture)
    const turns = [];
    good = true;
    for (const chart of BALLMAPS.charts) {
      await BALLMAPS.show(P, `k=532&chart=${chart}&print=chain&marks=1`); await P.waitForTimeout(200);
      const at = await P.evaluate(() => {
        const o = window.orbiflow, b = document.getElementById('c2').getBoundingClientRect(); let best = null;
        for (let y = 0.3 * b.height; y < 0.7 * b.height; y += 4) for (let x = 0.2 * b.width; x < 0.6 * b.width; x += 4) { const h = o.playable(x, y); if (h && (!best || h.d < best.d)) best = { x: b.left + x, y: b.top + y, d: h.d }; }
        return best;
      });
      const grid = () => P.evaluate(() => { const s = window.orbiflow.shot(), g = []; for (let i = 0; i < s.data.length; i += 4 * 37) g.push(s.data[i] + s.data[i + 1] + s.data[i + 2]); return g; });
      const a = await grid(), v = await P.evaluate(() => window.orbiflow.model().st.view.slice());
      await P.mouse.click(at.x, at.y);
      const mid = await P.evaluate(async (v) => {
        let moved = 0, reach = 0, go = 0;
        for (let i = 0; i < 24; i++) {
          await new Promise((r) => requestAnimationFrame(r));
          const o = window.orbiflow, laid = o.disc.marksExposed && o.disc.marksExposed();   // (the marks' own exposure, on a page that has one)
          if (o.state().moving) go++;
          moved = Math.max(moved, ...o.model().st.view.map((x, k) => Math.abs(x - v[k])));
          if (laid) reach = Math.max(reach, laid.reach);
        }
        return { moved, reach, go };
      }, v);
      await rest(P); await P.waitForTimeout(300);
      const b = await grid(), off = a.reduce((n, x, i) => n + (Math.abs(x - b[i]) > 60 ? 1 : 0), 0) / a.length;
      good = good && mid.go > 5 && mid.moved > 0.2 && mid.reach < 200 && off < 0.005;
      turns.push(`${chart}: the ball turned by ${mid.moved.toFixed(2)}, ${(100 * off).toFixed(2)}% of the picture is another at the end${mid.reach ? `, the marks' longest way ${mid.reach.toFixed(0)} px` : ''}`);
    }
    ok(good, 'a press on a mark turns the ball on the sheet and brings the picture back', `(${turns.join('; ')})`);
    await ctx.close();
  }
  // ---- each has a stand of its own, and an address brings it back
  {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), 'k=432&print=chain&marks=0');
    await rest(P);
    const st = () => P.evaluate(() => { const s = window.orbiflow.model().st; return { view: s.view.map((v) => +v.toFixed(6)).join(), pan: s.peircePan.map((v) => +v.toFixed(5)).join(), chart: window.orbiflow.state().chart, address: window.orbiflow.state().address }; });
    const to = async (c) => { await P.evaluate((c) => window.orbiflow.setChart(c), c); await rest(P); };
    const slide = async (dx, dy) => { const b = await BALLMAPS.pane(P), x = b.x + b.w / 2, y = b.y + b.h / 2; await P.mouse.move(x, y); await P.mouse.down(); await P.mouse.move(x + dx, y + dy, { steps: 5 }); await P.waitForTimeout(200); await P.mouse.up(); await rest(P); };
    // (Mercator's strip has the ball as the globe has it since Wed 30 Dec 2026, "I like the mini choice, make it backport the Mini choice back to full": only the slide is its own)
    await to('mercator'); const bare = await st(); await to('globe');
    await slide(90, 40); const globe = await st();
    await to('lee'); const lee0 = await st(); await slide(70, -50); const lee = await st();
    await to('mercator'); const merc0 = await st(); await slide(-120, 30); const merc = await st();
    await to('globe'); const globe2 = await st(); await to('lee'); const lee2 = await st(); await to('mercator'); const merc2 = await st();
    const back = {};
    for (const [k, a] of [['lee', lee.address], ['mercator', merc.address]]) { const { ctx: cx, page: Q } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), a); await rest(Q); back[k] = await Q.evaluate(() => { const s = window.orbiflow.model().st; return { view: s.view.map((v) => +v.toFixed(6)).join(), pan: s.peircePan.map((v) => +v.toFixed(5)).join(), address: window.orbiflow.state().address }; }); await cx.close(); }
    const close = (a, b) => a.split(',').every((v, i) => Math.abs(v - b.split(',')[i]) < 2e-5);
    ok(!/(^|&)v=/.test(lee0.address) && !/(^|&)v=/.test(bare.address) && lee0.pan === '0,0' && merc0.pan === '0,0' && lee.pan !== '0,0' && merc.pan !== '0,0'
      && merc0.view === globe.view && merc.view === globe.view && globe.view !== bare.view && lee.view !== globe.view && globe2.view === globe.view && lee2.view === lee.view && lee2.pan === lee.pan && merc2.view === merc.view && merc2.pan === merc.pan
      && close(back.lee.view, lee.view) && close(back.lee.pan, lee.pan) && back.lee.address === lee.address && close(back.mercator.view, merc.view) && close(back.mercator.pan, merc.pan) && back.mercator.address === merc.address,
      'the globe turned by a hand, then the one sheet and the other, each slid: Lee\'s opens as it stands by itself and Mercator\'s has the ball as the globe has it, and as they open an address says nothing of it; each is as it was left when it comes back, the globe too; and an address opens the sheet where it stood', `(${lee.address}; ${merc.address}; the globe ${globe2.view === globe.view ? 'as it was' : 'MOVED'}; Lee's ${lee2.pan === lee.pan ? 'as it was' : `at ${lee2.pan} for ${lee.pan}`}; Mercator's ${merc2.pan === merc.pan ? 'as it was' : `at ${merc2.pan} for ${merc.pan}`}; opened: ${back.lee.pan}; ${back.mercator.pan})`);
    await ctx.close();
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);

section('his note of Sat 12 Dec 2026, 21:42, two more flat maps of the ball: under Time + Color a generator that turns the ball about the axis of Mercator\'s strip is shown on it, by the step it takes', async () => {
  // (332 beside them has a generator whose centre is on the strip; 532 has no offsets, and so no row to point at.
  // Its centre is an end of the strip, which is nowhere: on 22, 55 and 3x, whose one generator it is, the picture lit nothing.
  // So it is where the ball has its axis upright, as the strip had it until Wed 30 Dec 2026, and as a hand can turn it)
  const err0 = errors.length, got = [];
  for (const sig of ['22', '55', '3x', '332']) {
    const { ctx, page: P } = await openBare({ viewport: { width: 1280, height: 860 } }, `k=${sig}&chart=mercator&print=jets${sig === '332' ? '' : `&v=${UPRIGHT.axial}`}`);
    await rest(P);
    await P.evaluate(() => window.orbiflow.tcCard('color')); await waitFrames(P, 8);
    await P.hover('#tc-pop .tc-gen[data-gen="0"] .tc-what'); await waitFrames(P, 5);
    got.push({ sig, ...(await P.evaluate(() => { const o = window.orbiflow.tc().over; return { on: o.on, long: Math.round(o.long || 0), arrows: o.arrows || 0, mark: !!o.mark }; })) });
    await ctx.close();
  }
  const of = (sig) => got.find((g) => g.sig === sig);
  ok(got.every((g) => g.on && (g.mark || g.long > 60)) && !of('22').mark && of('22').arrows === 0 && of('55').arrows > 0 && of('3x').arrows > 0 && of('332').mark,
    'the step along the strip is drawn, with an arrow the way it goes where it goes one way (five to a turn and six) and none for a half turn; a centre that is on the strip has its mark there', got.map((g) => `${g.sig}: ${g.mark ? 'a mark' : `${g.long} px, ${g.arrows} arrows`}`).join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 12);

section('his note of Sat 12 Dec 2026, 21:42, two more flat maps of the ball: the first press on one after a load is the card\'s picture from its first frame, and a fling up the strip is over where the strip stands', async () => {
  const err0 = errors.length, first = [];
  // ---- the programs come later than the page's first rest, as on a slow start: what a ball's other views need was asked
  // for once, too early, and the first press on any sheet showed the canvas's picture, with bands of other widths
  for (const chart of ['peirce', 'mercator', 'lee']) {
    const ctx = await browser.newContext(contextOf(pickDevices('laptop')[0]));
    await ctx.addInitScript(() => {
      window.__held = true;
      const P = WebGL2RenderingContext.prototype, was = P.getProgramParameter;
      P.getProgramParameter = function (p, name) { return name === 0x91b1 && window.__held ? false : was.call(this, p, name); };   // (COMPLETION_STATUS_KHR)
    });
    const P = await ctx.newPage(); P.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); });
    await P.goto(baseFor() + '#k=532&print=chain&marks=1', { waitUntil: 'load' });
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving);
    await P.waitForTimeout(900);
    const before = await P.evaluate(() => { window.__held = false; return window.orbiflow.disc.renderPath(); });
    for (let i = 0; i < 12; i++) { await P.evaluate(() => window.orbiflow.waitShaders()); await P.waitForTimeout(60); }
    const paths = await P.evaluate(async (chart) => { const o = window.orbiflow, seen = [], frame = () => new Promise((r) => requestAnimationFrame(r)); o.setChart(chart); for (let i = 0; i < 30; i++) { await frame(); const now = o.disc.renderPath(); if (seen[seen.length - 1] !== now) seen.push(now); } return seen; }, chart);
    first.push({ chart, before, paths });
    await ctx.close();
  }
  ok(first.every((f) => f.before === '2d' && f.paths.join() === 'sphere-gl'), 'with the programs an age in coming, Peirce\'s square, Mercator\'s strip and Lee\'s triangle are each drawn by the card from the first frame after the press', first.map((f) => `${f.chart}: ${f.before} at rest, then ${f.paths.join(' > ')}`).join('; '));
  // ---- the strip goes up only while its middle line is in sight; the page is at rest as soon as it stands there, and a tap is a tap
  const { ctx, page: P } = await openBare(contextOf(pickDevices('ipad-chrome')[0]), 'k=432&chart=mercator&print=chain&marks=1');
  await rest(P);
  const box = await BALLMAPS.pane(P), cdp = await ctx.newCDPSession(P), x = box.x + 0.4 * box.w;
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [[x, box.y + 0.85 * box.h]]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x, box.y + (0.85 - 0.07 * i) * box.h]]); await P.waitForTimeout(12); }
  await touch('touchEnd', []);
  await P.waitForTimeout(700);
  const at = await P.evaluate(() => { const o = window.orbiflow; return { y: o.model().st.peircePan[1], moving: o.state().moving }; });
  ok(Math.abs(at.y - 2.2) < 1e-9 && !at.moving, 'flung up, Mercator\'s strip stands at its end and the page is at rest two thirds of a second later (it called itself moving for three more)', `(at ${at.y.toFixed(2)}${at.moving ? ', still moving' : ''})`);
  await ctx.close();
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 14);
