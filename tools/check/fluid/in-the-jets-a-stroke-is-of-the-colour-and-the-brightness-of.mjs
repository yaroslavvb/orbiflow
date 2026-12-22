import path from 'node:path';
import { here, section, ok, waitFrames, openBare, state } from '../harness.mjs';

// ---- in the Jets a stroke takes its colour from the picture (his note of Mon 7 Dec 2026, 22:11)
// Until then a stroke's colour came off a wheel of hues, a fifth of a turn on at each stroke, whatever the pencil came
// down on; every fifth stroke was dark; the hue crept on along the stroke; and its sparks were near white.
const PICK_M = await import(path.join(here, '..', 'src', 'paint-pick.js'));
section('his note of Mon 7 Dec 2026, 22:11: in the Jets a stroke is of the colour, and the brightness, of what the pencil came down on, and keeps it to its end ("if I hit black, it should keep painting black, and if I hit ... bright ... blue, it should keep painting bright blue")', async () => {
  const { PICK } = PICK_M;
  // (of a colour that is not there these say none, or not a number: a wrong page fails a check, it does not stop the section)
  const nn = (f, none = null) => (c, ...r) => (c ? f(c, ...r) : none);
  const inkFor = nn(PICK_M.inkFor), shownAs = nn(PICK_M.shownAs), sparkTint = nn(PICK_M.sparkTint);
  const luma = nn(PICK_M.luma, NaN), sparkShare = nn(PICK_M.sparkShare, NaN), isDim = (c) => !!c && PICK_M.isDim(c);
  const desk = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, colorScheme: 'dark' };
  const f3 = (c) => (c ? '[' + Array.from(c).map((v) => v.toFixed(2)).join(', ') + ']' : 'none');
  const off = (a, b) => (a && b ? Math.max(...Array.from(a).map((v, i) => Math.abs(v - b[i]))) : NaN);
  const px = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '?');
  const sat = nn((c) => Math.max(...c) - Math.min(...c), NaN), top = nn((c) => Math.max(...c), NaN);
  const under = (a, b, eps = 0.03) => !!a && !!b && a.every((v, i) => v <= b[i] + eps);      // (no part of a above b's)
  const mid3 = (rows) => [0, 1, 2].map((k) => { const v = rows.map((r) => r[k]).sort((p, q) => p - q); return v[v.length >> 1]; });
  const GROUND = [0.035, 0.055, 0.062];               // (the picture's bare ground on a dark page: fluid-shaders-display.js)
  const wheelSpark = nn((c) => c.map((v) => v + (1 - v) * 0.72));                            // (a wheel stroke's sparks: fluid-paint-light.js, createBrushSparks)
  /** The wheel's ink (hsv, 0.88 full and 0.95 bright), or the dark ink every fifth stroke had. */
  const ofWheel = (c) => !!c && ((Math.abs(Math.max(...c) - 0.95) < 0.01 && Math.abs(Math.min(...c) - 0.114) < 0.01) || off(c, [0.04, 0.05, 0.09]) < 1e-6);
  /** In the page: the picture's colour at a place of the screen (the middle value over a square of `side` px, and how uneven the square is), and the picture's places. */
  const seer = (pg) => pg.evaluate(() => {
    const at = (sh, x, y, side = 4) => {
      const b = document.getElementById('stage2').getBoundingClientRect(), k = sh.w / b.width, h = sh.data.length / 4 / sh.w;
      const cx = Math.round((x - b.left) * k), cy = Math.round((y - b.top) * k), r = Math.max(1, Math.round((side * k) / 2)), ch = [[], [], []];
      for (let j = cy - r; j <= cy + r; j++) for (let i = cx - r; i <= cx + r; i++) { if (i < 0 || j < 0 || i >= sh.w || j >= h) continue; const o = 4 * (j * sh.w + i); for (let c = 0; c < 3; c++) ch[c].push(sh.data[o + c] / 255); }
      if (!ch[0].length) return null;
      const c = ch.map((v) => { v.sort((p, q) => p - q); return v[v.length >> 1]; });
      return { c, range: Math.max(...ch.map((v) => v[v.length - 1] - v[0])) };
    };
    window.__pk = {
      at,
      here: (x, y, side = 4) => at(window.orbiflow.shot(), x, y, side),
      // (the picture at a place as it is before its glow, and as the screen shows it: two looks one after the other,
      //  the first with the engine's glow off. A look draws the fluid as it stands: the two are of one moment.)
      both: (x, y, side = 4) => {
        window.orbiflow.flags.set({ 'fluid.bloom': false }); const scene = at(window.orbiflow.shot(), x, y, side);
        window.orbiflow.flags.set({ 'fluid.bloom': true }); const sh = window.orbiflow.shot();
        return { scene, sh, shown: at(sh, x, y, side) };
      },
      scan: () => {
        const r = document.getElementById('c2').getBoundingClientRect(), sh = window.orbiflow.shot(), out = [];
        for (let y = r.top + 40; y < r.bottom - 40; y += 20) for (let x = r.left + 40; x < r.right - 170; x += 20) { const q = at(sh, x, y, 10); if (q) out.push({ x, y, c: q.c, range: q.range }); }
        return out;
      },
      mid: () => { const r = document.getElementById('c2').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, left: r.left, top: r.top, w: r.width, h: r.height }; },
      gl: () => document.querySelector('#stage2 canvas.fluid-gl').getContext('webgl2'),
    };
  });
  const ready = async (pg, print = 'jets') => {
    await pg.waitForFunction((p) => window.orbiflow.state().print === p && window.orbiflow.fluid().ready && window.orbiflow.fluid().active, print, { timeout: 30000 });
    await pg.evaluate(() => window.orbiflow.setFluidMode('draw'));
    await pg.waitForTimeout(3500);
    await seer(pg);
  };
  const to = async (pg, hash, print = 'jets') => { await pg.evaluate((h) => { location.hash = h; }, hash); await waitFrames(pg, 3); await ready(pg, print); };
  /** The picture's glow (the engine's flag for it), on or off. */
  const glow = async (pg, on) => { await pg.evaluate((v) => window.orbiflow.flags.set({ 'fluid.bloom': v }), on); await waitFrames(pg, 2); };
  /**
   * Two looks at the picture six frames apart. Of its places that are even and stay as they are, the best first:
   * `brights`, the most coloured of the bright ones; `dims`, the most even of the dim ones that begin a run of dim
   * places; `somes`, the most coloured of any brightness (not the white page beyond a round picture), and failing
   * an even one the least uneven. `darks`: the darkest places that stay as they are.
   */
  const places = async (pg) => {
    const a = await pg.evaluate(() => window.__pk.scan()); await waitFrames(pg, 6); const b = await pg.evaluate(() => window.__pk.scan());
    const all = a.map((g, i) => ({ ...g, drift: off(g.c, b[i].c), range2: b[i].range }));
    const even = all.filter((g) => g.range < 0.15 && g.range2 < 0.15 && g.drift < 0.05);
    const page0 = (g) => luma(g.c) > 0.97 && sat(g.c) < 0.03;
    const key = (x, y) => Math.round(x) + ',' + Math.round(y), byXY = new Map(all.map((g) => [key(g.x, g.y), g]));
    const isDimPlace = (g) => top(g.c) > 0.25 && top(g.c) < 0.5 && luma(g.c) > 0.14 && g.range < 0.2;
    const somes = even.filter((g) => !page0(g)).sort((p, q) => sat(q.c) - sat(p.c));
    return {
      n: all.length,
      brights: even.filter((g) => luma(g.c) > 0.3 && sat(g.c) > 0.25 && top(g.c) > 0.9).sort((p, q) => (sat(q.c) + luma(q.c)) - (sat(p.c) + luma(p.c))),
      // (a dim place with dim places for 80 px to its right: a stroke along them stays out of the jets' streams)
      dims: even.filter((g) => isDimPlace(g) && [20, 40, 60, 80].every((d) => { const h = byXY.get(key(g.x + d, g.y)); return !!h && isDimPlace(h) && h.drift < 0.05; }))
        .sort((p, q) => (p.range + p.range2) - (q.range + q.range2)),
      darks: all.filter((g) => g.drift < 0.03 && luma(g.c) < 0.1).sort((p, q) => luma(p.c) - luma(q.c)),
      somes: somes.length ? somes : all.filter((g) => !page0(g) && g.drift < 0.1).sort((p, q) => (p.range + p.range2 + p.drift) - (q.range + q.range2 + q.drift)),
    };
  };
  /** The t-th best of a list of places, going round where the list is shorter. */
  const nth = (list, t = 0) => (list.length ? list[t % Math.min(list.length, 6)] : null);
  const bright = (q, t = 0) => nth(q.brights, t), dim = (q, t = 0) => nth(q.dims, t), some = (q, t = 0) => nth(q.somes, t);
  // (a place with colour to it: a bright one, or failing that one that is not dark)
  const vivid = (q, t = 0) => nth(q.brights.length ? q.brights : q.somes.filter((g) => luma(g.c) > 0.16 && top(g.c) > 0.25), t);
  /** The picture's places, looked for until there is one of the kind wanted (a picture that has just begun has few kinds). */
  const want = async (pg, has, tries = 8) => { let q = null; for (let i = 0; i < tries; i++) { q = await places(pg); if (has(q)) break; await waitFrames(pg, 40); } return q; };
  /**
   * A stroke begun at a place of the kind wanted where the picture stands still enough to compare colours at (two
   * looks two frames apart differ by no more than 0.03 there): such a place is looked for up to `tries` times, the
   * next best of the kind each time. o: the stroke, or what makes it of the place and the picture's places.
   */
  const strokeAt = async (pg, has, o, tries = 6) => {
    let q = null, moved = [];
    for (let i = 0; i < tries; i++) {
      q = await want(pg, (p) => !!has(p, 0));
      const a = has(q, i);
      if (a) { const r = await stroke(pg, { x: a.x, y: a.y, steady: 0.03, ...(typeof o === 'function' ? o(a, q) : o) }); if (!r.moving) return { s: r, pl: q, a, moved }; moved.push(r.moving); }
      await waitFrames(pg, 30);
    }
    return { s: null, pl: q, a: null, moved };
  };
  /** Why no stroke was made: for a check's words. */
  const noPlace = (r, what = 'place') => `(no ${what} that stands still found among ${r.pl ? r.pl.n : '?'}${r.moved && r.moved.length ? `; ${r.moved.length} were changing, by ${r.moved.map((d) => px(d)).join(', ')} in two frames` : ''})`;
  /**
   * A stroke by a mouse made in the page (so that a press and what follows it are one moment): down at (x, y), `first`
   * moves in that same moment, then a move a frame once the stroke's colour has come, `n` moves in all, each (dx, dy)
   * on; or a tap. What the pencil reports at the press, frame by frame, and at the end; `shown`: the screen at the
   * press, and `scene`: the picture there before its glow, both read in the press's own moment (plain: the glow is
   * left as it is, and the two are one look). watch: the picture a move behind the pencil, read as it goes (and
   * before). mute: the drawing never says its answer is there. reads: what was read out of the drawing meanwhile,
   * each [wide, high, into what, was a frame buffer bound to read from]. steady: two looks at the place first, two
   * frames apart; where they differ by more than this the place is changing too fast to compare colours at: nothing
   * is pressed, and { moving } says by how much. Otherwise the press is in the second look's own moment.
   * watch: `before` is the path at the press; `behind[j]` is the picture where the piece from j to j + 1 began, read
   * with that piece laid and the fluid taken one step of a sixtieth of a second on (the page's own step is as long
   * as the machine's frame was: on a busy machine the jets fill a crossed place again within one).
   */
  const stroke = (pg, o) => pg.evaluate((o) => new Promise((done) => {
    const c2 = document.getElementById('c2'), gl = window.__pk.gl(), reads = [];
    let t0 = 0;
    const ev = (type, x, y, buttons) => c2.dispatchEvent(new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons, clientX: x, clientY: y, bubbles: true, cancelable: true }));
    const P = () => window.orbiflow.painted();
    const at = (i) => [o.x + i * (o.dx || 0), o.y + i * (o.dy || 0)];
    const n = o.n || 0, first = o.first || 0;
    const out = { frames: [], steps: [], before: [], behind: [] };
    const begin = () => {
      let sh;
      if (o.plain) { sh = window.orbiflow.shot(); out.shown = window.__pk.at(sh, o.x, o.y, 4); out.scene = out.shown; }
      else { const b = window.__pk.both(o.x, o.y, 4); sh = b.sh; out.shown = b.shown; out.scene = b.scene; }
      if (o.watch) for (let i = 0; i <= n; i++) out.before.push(window.__pk.at(sh, ...at(i), 3));
      const rp = gl.readPixels;
      gl.readPixels = function (x, y, w, h, f, t, dst) { reads.push([w, h, typeof dst, gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) !== null]); return rp.apply(this, arguments); };
      if (o.mute) gl.clientWaitSync = () => gl.TIMEOUT_EXPIRED;
      const end = () => { delete gl.readPixels; delete gl.clientWaitSync; out.end = P(); out.reads = reads; done(out); };
      out.was = P();
      t0 = performance.now();
      ev('pointerdown', o.x, o.y, 1);
      for (let i = 1; i <= first; i++) ev('pointermove', ...at(i), 1);
      if (o.tap) ev('pointerup', o.x, o.y, 0);
      out.press = P();
      let k = 0, i = first;
      const tick = () => {
        const p = P();
        out.frames.push({ waiting: p.waiting, took: p.took, late: p.late, splats: p.splats, last: p.last, t: performance.now() - t0 });
        if (++k > 300) { end(); return; }
        if (p.waiting === 0 && !o.tap && i < n) {
          out.steps.push({ i, last: p.last, spark: p.spark });
          i++; ev('pointermove', ...at(i), 1);
          // (the piece just drawn is laid here and now, and the fluid taken one step of a sixtieth of a second on)
          if (o.watch) { window.orbiflow.jetsStep(0); out.behind[i - 1] = window.__pk.here(...at(i - 1), 3); }
        } else if (p.waiting === 0 && (o.tap || i >= n)) {
          if (!o.tap) ev('pointerup', ...at(i), 0);
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(end)));
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (!o.steady) { begin(); return; }
    const look = () => window.__pk.here(o.x, o.y, 4);
    requestAnimationFrame(() => {
      const a = look();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const b = look(), d = a && b ? Math.max(...a.c.map((v, i) => Math.abs(v - b.c[i]))) : 1;
        if (d > o.steady) { done({ moving: d }); return; }
        begin();
      }));
    });
  }), o);

  // ---- on a desk, a dark page, the rosette ∗5•: a flower of jets on bare ground
  const { ctx, page } = await openBare(desk, 'k=*5.&print=jets');
  await ready(page);
  let st = await state(page);
  let got = await strokeAt(page, bright, { dx: 10, dy: 0, first: 3, n: 11 }), s = got.s, pl = got.pl;
  let held = s ? s.frames.filter((f) => f.waiting === 1) : [], came = s ? s.frames.findIndex((f) => f.waiting === 0) : -1;
  ok(!!s && /^[*∗]5[.•]$/.test(st.sig) && st.print === 'jets' && s.press.waiting === 1 && s.press.took === s.was.took && s.press.splats === s.was.splats && held.length >= 1 && held.every((f) => f.splats === s.was.splats && f.took === s.was.took) && came >= 1 && came <= 12 && s.frames[came].took === s.was.took + 1 && s.frames[came].splats > s.was.splats,
    '∗5• in the Jets with the pencil on: a stroke begun on a bright place waits for its colour, a frame or a few, and what it draws meanwhile is kept and laid in the frame the colour comes',
    s ? `(waiting at the press: ${s.press.waiting}; ${held.length} frames with nothing laid; the colour after ${came} frames, ${px(came >= 0 ? s.frames[came].t : NaN, 0)} ms, and ${came >= 0 ? s.frames[came].splats - s.was.splats : '?'} splats laid with it)` : noPlace(got, 'bright place'));
  ok(!!s && s.end.took === s.was.took + 1 && off(s.end.seen, s.scene.c) < 0.12 && under(s.end.seen, s.shown.c, 0.08) && top(s.end.seen) > 0.5 && sat(s.end.seen) > 0.2,
    'the colour it takes is the picture\'s where the pencil came down, as the picture is before its glow: the ink that lies there, no brighter than the screen shows it ("the paint should take the color ... and intensity of the thing I initially hit")',
    s ? `(the screen there ${f3(s.shown.c)}; before its glow ${f3(s.scene.c)}; taken ${f3(s.end.seen)}: ${px(off(s.end.seen, s.scene.c))} apart)` : '');
  ok(!!s && off(s.end.ink, inkFor(s.end.seen, true)) < 1e-9 && !isDim(s.end.ink) && off(shownAs(s.end.ink, true), s.end.seen) < 0.01 && s.end.ink.every((v, i) => v <= s.end.seen[i] + 1e-9),
    'the stroke\'s ink is the one that shows as that colour: the picture lifts a bright ink a little, so the ink is a little under what was seen',
    s ? `(ink ${f3(s.end.ink)}, which shows as ${f3(shownAs(s.end.ink, true))})` : '');
  ok(!!s && s.steps.length === 8 && s.steps.every((q) => off(q.last, s.end.ink) === 0) && off(s.end.last, s.end.ink) === 0 && s.end.splats - s.was.splats > 8 && s.end.strokes === s.was.strokes + 1 && s.end.waiting === 0,
    'and it keeps that ink to its end: every piece of the stroke is of it ("it should keep painting bright blue"; a stroke\'s hue crept on as it went)',
    s ? `(${s.steps.length} pieces looked at, ${s.end.splats - s.was.splats} splats; ${s.steps.filter((q) => off(q.last, s.end.ink) !== 0).length} of another ink)` : '');
  let mine = s ? s.reads.filter((r) => r[0] === PICK.box && r[1] === PICK.box) : [];
  ok(!!s && mine.length === 1 && mine[0][2] === 'number' && mine[0][3] === true && s.reads.every((r) => r[2] === 'number' || r[0] * r[1] <= 1),
    'the picture is read without holding a frame up: one square of 7 px a side for the stroke, out of the frame the engine keeps from before the glow, asked into a buffer of the drawing\'s own and fetched in a later frame',
    s ? `(${s.reads.length} reads during the stroke; of 7 by 7: ${mine.length}, into ${mine.map((r) => (r[2] === 'number' ? 'the drawing\'s buffer' : 'the page')).join(', ') || 'nothing'}, from ${mine.map((r) => (r[3] ? 'a kept frame' : 'the drawing itself')).join(', ') || 'nothing'})` : '');
  ok(!!s && !!s.end.spark && off(s.end.spark, sparkTint(s.end.ink, true)) < 1e-9 && sparkShare(s.end.ink) > 0.8 && off(s.end.spark, wheelSpark(s.end.ink)) < 0.1,
    'a bright ink throws the sparks a stroke threw: near white',
    s ? `(sparks ${f3(s.end.spark)}; the ink's brightest part ${px(top(s.end.ink))}: ${px(100 * sparkShare(s.end.ink), 0)} % of a wheel stroke's whitening)` : '');
  // ---- black: from the bare ground into the flower
  await waitFrames(page, 30);
  // (from the darkest place straight through a bright one, and on as far again and more: the fifteenth move stands on the bright place)
  const N = 24;
  got = await strokeAt(page, (q, t = 0) => (q.darks.length && q.brights.length ? nth(q.darks, t) : null), (a, q) => ({ dx: (1.6 * (q.brights[0].x - a.x)) / N, dy: (1.6 * (q.brights[0].y - a.y)) / N, first: 2, n: N, watch: true }));
  ({ s, pl } = got);
  ok(!!s && s.end.took === s.was.took + 1 && off(s.end.seen, GROUND) < 0.04 && off(s.end.seen, s.shown.c) < 0.04 && isDim(s.end.ink) && off(s.end.ink, s.end.seen) < 1e-9,
    'a stroke begun on black has black for its ink: the bare ground\'s own colour ("if I hit black, it should keep painting black")',
    s ? `(the picture there ${f3(s.shown.c)}, taken ${f3(s.end.seen)}, ink ${f3(s.end.ink)})` : noPlace(got, 'dark place with a bright one to draw to'));
  const lit = s ? s.before.map((b, i) => ({ i, was: b ? luma(b.c) : NaN, now: s.behind[i] ? luma(s.behind[i].c) : NaN })).filter((q) => q.was > 0.25 && Number.isFinite(q.now)) : [];
  const litDark = lit.filter((q) => q.now < 0.2);
  // (most of them: a fast jet carries the black off within the step, and a jet's own mouth is filled again in it)
  ok(!!s && lit.length >= 1 && litDark.length >= Math.max(1, 0.5 * lit.length) && s.steps.every((q) => off(q.last, s.end.ink) === 0) && s.steps.every((q) => q.i < 3 || q.spark === null) && s.end.spark === null,
    'and it keeps painting black: drawn on through the flower of jets, every piece is of that ink, the picture is dark where a piece of the stroke began and the flower was bright (at most such places, looked at with the piece laid and the fluid a sixtieth of a second on), and the stroke throws no sparks',
    s ? `(${lit.length} places of the path were bright, ${px(Math.min(...lit.map((q) => q.was)))} to ${px(Math.max(...lit.map((q) => q.was)))}; under the stroke ${litDark.length} of them are dark: ${lit.map((q) => px(q.now)).join(', ')}; sparks: ${s.end.spark ? f3(s.end.spark) : 'none'})` : '');
  // ---- a tap
  await waitFrames(page, 40);
  got = await strokeAt(page, vivid, { tap: true }); ({ s, pl } = got);
  ok(!!s && s.press.waiting === 1 && s.press.splats === s.was.splats && s.end.waiting === 0 && s.end.took === s.was.took + 1 && s.end.splats > s.was.splats && off(s.end.seen, s.scene.c) < 0.12 && under(s.end.seen, s.shown.c, 0.08) && off(s.end.last, inkFor(s.end.seen, true)) < 1e-9 && !isDim(s.end.last),
    'a tap splashes in the colour it came down on: the splash waits for the colour too',
    s ? `(the picture there before its glow ${f3(s.scene.c)}; splashed with ${f3(s.end.last)}, ${s.end.splats - s.was.splats} splats, ${s.frames.findIndex((f) => f.waiting === 0)} frames on)` : noPlace(got));
  // ---- a drawing that does not answer
  await waitFrames(page, 20);
  pl = await want(page, (q) => !!vivid(q));
  let a = vivid(pl);
  s = a ? await stroke(page, { x: a.x, y: a.y, dx: 10, dy: 0, first: 3, n: 6, mute: true }) : null;
  came = s ? s.frames.findIndex((f) => f.waiting === 0) : -1; held = s ? s.frames.filter((f) => f.waiting === 1) : [];
  ok(!!s && came >= 1 && s.frames[came].t >= PICK.wait - 20 && s.frames[came].t < PICK.wait + 250 && held.every((f) => f.splats === s.was.splats) && s.end.late === s.was.late + 1 && s.end.took === s.was.took && s.end.splats > s.was.splats && ofWheel(s.end.last) && s.end.waiting === 0
    && (isDim(s.end.last) ? s.end.spark === null : off(s.end.spark, wheelSpark(s.end.last)) < 1e-9),
    'a stroke is not left waiting: where the drawing has not answered in 150 ms the stroke is drawn as strokes were, in the wheel\'s ink and with a wheel stroke\'s sparks, with all it had kept',
    s ? `(let go after ${px(came >= 0 ? s.frames[came].t : NaN, 0)} ms; ink ${f3(s.end.last)}; sparks ${f3(s.end.spark)}; ${s.end.splats - s.was.splats} splats)` : '');
  // ---- a picture drawn without its glow (the engine's flag; a phone that is hard at work has none): the drawing itself is read
  await glow(page, false);
  await waitFrames(page, 20);
  got = await strokeAt(page, vivid, { dx: 10, dy: 0, first: 2, n: 5, plain: true }); ({ s, pl } = got);
  mine = s ? s.reads.filter((r) => r[0] === PICK.box && r[1] === PICK.box) : [];
  ok(!!s && s.end.took === s.was.took + 1 && mine.length === 1 && mine[0][2] === 'number' && mine[0][3] === false && off(s.end.seen, s.shown.c) < 0.12,
    'where the picture is drawn without a glow the drawing itself is read, and the colour taken is the screen\'s',
    s ? `(the screen there ${f3(s.shown.c)}, taken ${f3(s.end.seen)}; read from ${mine.map((r) => (r[3] ? 'a kept frame' : 'the drawing itself')).join(', ') || 'nothing'})` : noPlace(got));
  await glow(page, true);
  // ---- the hyperbolic disc: the same place of the picture, and beyond the picture's rim
  await to(page, 'k=*732&print=jets');
  st = await state(page);
  got = await strokeAt(page, some, { dx: 8, dy: 0, first: 2, n: 5 }); ({ s, pl } = got);
  ok(!!s && /^[*∗]732$/.test(st.sig) && s.end.took === s.was.took + 1 && off(s.end.seen, s.scene.c) < 0.12 && s.end.splats > s.was.splats,
    'in the disc of ∗732 the colour taken is the picture\'s at the press as well',
    s ? `(the picture there before its glow ${f3(s.scene.c)}, taken ${f3(s.end.seen)}; the screen ${f3(s.shown.c)})` : noPlace(got));
  const rim = await page.evaluate(() => window.__pk.mid());
  s = await stroke(page, { x: rim.left + 5, y: rim.top + 5, dx: 3, dy: 3, first: 2, n: 4 });
  ok(off(s.shown.c, [1, 1, 1]) < 0.02 && s.end.took === s.was.took && s.end.late === s.was.late + 1 && s.end.splats === s.was.splats && s.end.waiting === 0,
    'a press beyond the picture\'s rim has no colour to take, and lays nothing, as before',
    `(took ${s.end.took - s.was.took}, none ${s.end.late - s.was.late}, splats ${s.end.splats - s.was.splats})`);
  // ---- the sphere
  await to(page, 'k=*532&print=jets');
  st = await state(page);
  got = await strokeAt(page, some, { dx: 8, dy: 0, first: 2, n: 5 }); ({ s, pl } = got);
  ok(!!s && /^[*∗]532$/.test(st.sig) && s.end.took === s.was.took + 1 && off(s.end.seen, s.scene.c) < 0.12 && s.end.splats > s.was.splats,
    'and on the sphere of ∗532',
    s ? `(the picture there before its glow ${f3(s.scene.c)}, taken ${f3(s.end.seen)}; the screen ${f3(s.shown.c)})` : noPlace(got));
  // ---- a dim place of ∗×: the stroke is dim along its length
  await to(page, 'k=*x&print=jets');
  got = await strokeAt(page, dim, { dx: 10, dy: 0, first: 2, n: 8, watch: true }, 12); ({ s, pl } = got);
  const trail = s ? s.behind.filter(Boolean).map((b) => b.c) : [], seenTrail = trail.length ? mid3(trail) : null;
  ok(!!s && s.end.took === s.was.took + 1 && !isDim(s.end.ink) && top(s.end.ink) < 0.5 && !!s.end.spark && off(s.end.spark, sparkTint(s.end.ink, true)) < 1e-9 && off(s.end.spark, s.end.ink) < 0.2 && luma(s.end.spark) < 0.7 * luma(wheelSpark(s.end.ink))
    && trail.length >= 5 && off(seenTrail, s.shown.c) < 0.25,
    'a stroke begun on a dim place is dim along its length: its sparks are flecks of its own ink, not the string of white lights a stroke threw, and the picture under the stroke is of the colour that was hit',
    s ? `(hit ${f3(s.shown.c)}; ink ${f3(s.end.ink)}; sparks ${f3(s.end.spark)}, where a wheel stroke's would be ${f3(wheelSpark(s.end.ink))}; under the stroke, the middle of ${trail.length} places: ${f3(seenTrail)}, ${px(off(seenTrail, s.shown.c))} from the colour hit)` : noPlace(got, 'run of dim places'));
  // ---- the Fluid print keeps its wheel: there the pencil is the only source of colour
  await to(page, 'k=*5.&print=fluid', 'fluid');
  const m2 = await page.evaluate(() => window.__pk.mid());
  s = await stroke(page, { x: m2.x - 60, y: m2.y + 20, dx: 10, dy: 0, first: 3, n: 11, plain: true });
  const inks = s.steps.map((q) => (q.last ? q.last.map((v) => v.toFixed(4)).join() : ''));
  ok(s.press.waiting === 0 && s.end.took === s.was.took && s.end.late === s.was.late && s.reads.filter((r) => r[0] === PICK.box).length === 0 && s.end.splats > s.was.splats && ofWheel(s.end.last) && (new Set(inks).size > 1 || off(s.end.last, [0.04, 0.05, 0.09]) < 1e-6)
    && (isDim(s.end.last) ? s.end.spark === null : off(s.end.spark, wheelSpark(s.end.last)) < 1e-9),
    'in the Fluid print a stroke is as it was: of the wheel\'s ink, at once, its hue creeping on, its sparks near white (there the pencil is the only source of colour, and a canvas that begins black would stay black)',
    `(waiting at the press: ${s.press.waiting}; ${new Set(inks).size} inks along the stroke, the last ${f3(s.end.last)}; sparks ${f3(s.end.spark)})`);
  await ctx.close();

  // ---- a finger, on a phone
  {
    const phone = { viewport: { width: 448, height: 880 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' };
    const { ctx: pc, page: F } = await openBare(phone, 'k=*x&print=jets');
    await ready(F);
    const cdp = await pc.newCDPSession(F);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    let r = null, fp = null;
    const fmoved = [];
    for (let i = 0; i < 6 && !r; i++) {
      fp = await want(F, (q) => !!vivid(q));
      const fa = vivid(fp, i);
      if (fa) {
        const was0 = await F.evaluate(() => window.orbiflow.painted());
        // (two looks at the screen, two frames apart, the second with a look before the glow: a place that changes between them is left)
        const look = await F.evaluate(([x, y]) => new Promise((res) => {
          const a0 = window.__pk.here(x, y, 4);
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => { const b = window.__pk.both(x, y, 4); res({ first: a0 && a0.c, scene: b.scene && b.scene.c, shown: b.shown }); })));
        }), [fa.x, fa.y]);
        const d = off(look.first, look.shown && look.shown.c);
        if (!(d <= 0.03)) fmoved.push(d);
        else {
          await touch('touchStart', [{ x: fa.x, y: fa.y, id: 1 }]); await waitFrames(F, 3);
          for (let k = 1; k <= 8; k++) { await touch('touchMove', [{ x: fa.x + 8 * k, y: fa.y + 3 * k, id: 1 }]); await waitFrames(F, 1); }
          await touch('touchEnd', []); await waitFrames(F, 4);
          r = { was: was0, scene: look.scene, shown: look.shown, end: await F.evaluate(() => window.orbiflow.painted()) };
        }
      }
      if (!r) await waitFrames(F, 30);
    }
    ok(!!r && r.end.took === r.was.took + 1 && off(r.end.seen, r.scene) < 0.12 && r.end.splats - r.was.splats > 4 && off(r.end.last, r.end.ink) === 0 && r.end.waiting === 0,
      'under a finger on a phone, on ∗×, the same: the stroke is of the colour the finger came down on',
      r ? `(the picture there before its glow ${f3(r.scene)}, taken ${f3(r.end.seen)}; the screen ${f3(r.shown && r.shown.c)}; ${r.end.splats - r.was.splats} splats, the last of ink ${f3(r.end.last)})` : noPlace({ pl: fp, moved: fmoved }));
    await pc.close();
  }
  // ---- by day
  {
    const { ctx: lc, page: L } = await openBare({ ...desk, colorScheme: 'light' }, 'k=*x&print=jets&theme=light');
    await ready(L);
    const lgot = await strokeAt(L, vivid, { dx: 8, dy: 0, first: 2, n: 5 }), q = lgot.s;
    const scene = q ? q.scene.c : null;
    const cap = q && q.end.seen ? q.end.seen.map((v) => Math.min(v, 0.9)) : null;
    ok(!!q && q.end.took === q.was.took + 1 && off(q.end.seen, scene) < 0.12 && off(q.end.ink, inkFor(q.end.seen, false)) < 1e-9 && off(shownAs(q.end.ink, false), cap) < 0.01 && q.end.ink.every((v, i) => v >= q.end.seen[i] - 1e-9)
      && !!q.end.spark && off(q.end.spark, q.end.ink.map((v) => 0.75 * v)) < 1e-9,
      'on a light page the ink is the one that shows as the colour taken there: brighter than it, since by day the picture shows an ink deeper than it is; and its sparks are flecks of it, deeper, as they were',
      q ? `(the picture there before its glow ${f3(scene)}, taken ${f3(q.end.seen)}, ink ${f3(q.end.ink)}, which shows as ${f3(shownAs(q.end.ink, false))}; sparks ${f3(q.end.spark)})` : noPlace(lgot));
    await lc.close();
  }
}, 12);
