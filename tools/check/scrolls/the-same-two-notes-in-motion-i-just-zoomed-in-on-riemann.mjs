import path from 'node:path';
import { here, section, browser, errors, ok } from '../harness.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { ballLight } from '../helpers/ball-light.mjs';
import { HIS_BALL } from '../helpers/his-ball.mjs';
import { pct } from '../helpers/pct.mjs';
import { stepped } from '../helpers/stepped.mjs';

section('the same two notes, in motion ("I just zoomed in on Riemann sphere"; "zooming out, it just disappears sometimes"): the moving picture of the ball is the mean of its sharp pictures, as light, at any pace; nothing comes or goes by a step as it is zoomed; every stop and every leap ends in the sharp picture; and a stroke makes nothing on the card and leaves no ghost', async () => {
  const err0 = errors.length;
  // -- the painter by itself, its modules on a page of their own: a picture in the middle of a stroke against the exact mean of 64 sharp ones along the same way
  {
    const ctx = await browser.newContext({ viewport: { width: 700, height: 700 }, deviceScaleFactor: 2 }), page = await ctx.newPage(), at = 'http://ball.test/';
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(at + '**', (route) => { const f = new URL(route.request().url()).pathname; return f === '/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;background:#131317"><div style="position:relative;width:640px;height:640px"><canvas id="under"></canvas></div>' }) : route.fulfill({ contentType: 'text/javascript; charset=utf-8', path: path.join(here, '..', path.normalize(f)) }); });
    await page.goto(at);
    const rows = await page.evaluate(async () => {
      const [CL, BALL, TK, FD, MO, EC] = await Promise.all(['clocks', 'clocks-ball-gl', 'tc-kernel', 'fluid-domain', 'model', 'euclid-chart'].map((f) => import(`/src/${f}.js`)));
      const LIN = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }), W = 640, H = 640, N = 64, out = [], R0 = 0.47 * W;
      const turn = ([x, y, z], a) => { const c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [c + x * x * t, x * y * t - z * s, x * z * t + y * s, y * x * t + z * s, c + y * y * t, y * z * t - x * s, z * x * t - y * s, z * y * t + x * s, c + z * z * t]; };
      const mul = (A, M) => { const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[3 * i + j] = A[3 * i] * M[j] + A[3 * i + 1] * M[3 + j] + A[3 * i + 2] * M[6 + j]; return o; };
      for (const c of [{ k: 'k=*2222', z: 1, off: 0.4, far: 4 }, { k: 'k=*2222', z: 1, off: 0.4, far: 10 }, { k: 'k=*2222', z: 1, off: 0.4, far: 16 }, { k: 'k=*2222', z: 3, off: 2.2, far: 24 }, { k: 'k=632', z: 1, off: 1.4, far: 30 }, { k: 'k=*2222', z: 1, off: 0.4, ratio: 1.04 }, { k: 'k=*2222', z: 1, off: 0.4, ratio: 0.97 },
        // (n-1218-100234: a thousand times in the ball's own middle is far outside the picture, and a hand zooms and turns it about the place `pin`, near infinity)
        { k: 'k=*2222', z: 60, off: 0.4, ratio: 1.03, pin: [360, 183] }, { k: 'k=*2222', z: 600, off: 0.4, ratio: 0.97, pin: [332, 196] }, { k: 'k=632', z: 60, off: 0.4, twist: 0.03, pin: [360, 183] }]) {
        const m = MO.decode(c.k), b = FD.baseFluidDomain(m), set = CL.buildClocks(TK.tcGroup(b), null, { e1: b.e1, e2: b.e2, inv: b.inv, frieze: false, stripHalf: 0 }, false), V = Array.from(m.st.view), kinds = Array.from({ length: set.N }, () => ({ ink: [1, 0.55, 0.2], ph: 0.5 })), P = BALL.createBallPainter(document.getElementById('under'));
        // (the picture u steps back from now: the hand goes `far` px a step over the ball, or the zoom by a ratio)
        const [px, py] = c.pin ? [c.pin[0] - W / 2, c.pin[1] - H / 2] : [0, 0], axis = c.pin ? [px / R0, -py / R0, Math.sqrt(1 - (px * px + py * py) / (R0 * R0))] : [0.6, 0.8, 0];
        const at = (u) => ({ z: c.z * Math.pow(c.ratio || 1, -u), R: mul(turn(axis, c.twist ? -u * c.twist : c.ratio ? 0 : (-u * c.far) / (R0 * c.z)), turn([1, 0, 0], Math.PI - c.off)) });
        const draw = (p, shutter, t) => P.draw({ set, W, H, dpr: 2, G: EC.euclidChartGeom('riemann', W, H, { subtype: 'wallpaper', zoom: p.z, riemannView: p.R, panX: px * (1 - p.z), panY: py * (1 - p.z) }), V, kinds, still: true, dark: true, ground: [19, 19, 23], shutter, at: t });
        const read = () => { const g = document.querySelector('.clocks-ball').getContext('webgl2'), d = new Uint8Array(16 * W * H), o = new Float32Array(12 * W * H); g.readPixels(0, 0, 2 * W, 2 * H, g.RGBA, g.UNSIGNED_BYTE, d); for (let i = 0, j = 0; i < d.length; i += 4, j += 3) { o[j] = LIN[d[i]]; o[j + 1] = LIN[d[i + 1]]; o[j + 2] = LIN[d[i + 2]]; } return o; };
        for (let i = 0; i < 500 && !P.prepare(); i++) await new Promise((f) => setTimeout(f, 10));     // (its programs are made between the pictures)
        if (!draw(at(2), 2, 0)) return [{ why: 'no picture' }];
        draw(at(1), 2, 16.7); draw(at(0), 2, 33.4);
        const got = read(), n = P.stats().moments, scale = P.stats().scale, soft = Math.max(0, P.steps() - 1), sum = new Float64Array(got.length); let all = 0;
        for (let i = 0; i < N; i++) { const u = ((i + 0.5) / N) * (1 + soft), w = soft > 0 ? Math.max(0, Math.min(1, u / soft, (1 + soft - u) / soft)) : 1, l = (P.forget(), draw(at(u), 0, 1000 + i), read()); all += w; for (let j = 0; j < sum.length; j++) sum[j] += w * l[j]; }
        P.forget(); draw(at(0), 0, 5000); const sharp = read(); let a = 0, t = 0, d = 0, e = 0;
        for (let j = 0; j < sum.length; j++) { const want = sum[j] / all; a += got[j]; t += want; d += (got[j] - want) ** 2; e += (sharp[j] - want) ** 2; }
        out.push({ name: `${c.k.slice(2)} at ${c.z}, ${c.far ? c.far + ' px a step' : c.twist ? 'turned by ' + c.twist : 'zoomed by ' + c.ratio}${c.pin ? ' about ' + c.pin : ''}`, n, scale, soft, light: a / t - 1, off: Math.sqrt(d / sum.length), sharp: Math.sqrt(e / sum.length) });
        P.hide(); document.querySelectorAll('.clocks-ball').forEach((el) => el.remove());
      }
      return out;
    });
    await ctx.close();
    const line = (r) => r.why || `${r.name}, ${r.n} moment${r.n > 1 ? 's' : ''}${r.scale < 1 ? `, ${r.scale.toFixed(2)} of the size` : ''}: ${(100 * r.light).toFixed(1)}% of its light, ${pct(r.off)} apart (the sharp picture ${pct(r.sharp)})`;
    const bad = rows.filter((r) => !(Math.abs(r.light) < 0.025 && r.off < 0.018 && r.off < 0.3 * r.sharp && r.n <= 7));
    ok(bad.length === 0 && rows.length === 10 && rows.some((r) => r.soft > 0.9) && rows.some((r) => r.soft === 0), 'turned by 4 to 30 px a step and zoomed by 3 and 4 in a hundred, and 60 and 600 times in about a place far from its middle, the picture is the mean of 64 sharp ones along its way, as light: to 2.5% of its light, and to 1.8% of white by pixels, in seven moments at most', (bad.length ? bad : rows).map(line).join('; '));
  }

  // -- zoomed by hundredths, and by three at a time; the hand that stops; a leap
  {
    const rows = [], said = [], ends = [];
    for (const [print, off] of [['clocks', 0.5], ['clocks', 2.4], ['scrolls', 0.5]]) {
      const { ctx, page } = await stepped(`${HIS_BALL.replace('print=clocks', 'print=' + print)}&ball=${ballAt(off)}`, 'ipad-chrome');
      const r = await page.evaluate(async () => {
        const f = window.orbiflow, S = window.__step, K = window.__ink, D = window.__drive, stops = [], leaps = [];
        for (const pace of [2, 9, 30]) stops.push({ pace, ...(await D.stop(pace)) });
        for (const [a, b] of [[1, 1.02], [1.02, 1.3], [1.3, 0.8]]) { f.setZoom(a, true); await S.frames(30); f.setZoom(b, true); await S.frames(40); const A = K.grab(); f.setZoom(5, true); await S.frames(40); f.setZoom(b, true); await S.frames(60); leaps.push({ a, b, ...K.apart(A, K.grab()) }); }
        // (last: a pinch coasts on for a while after it)
        const zoom = [await D.zoom(0.5, 2, 24, 5), await D.zoom(2, 0.5, 24, 5)];
        return { stops, zoom, leaps };
      });
      await ctx.close();
      const name = `${print}, the far point ${off} from the middle`;
      said.push(`${name} ${pct(r.zoom[0].max)}/${pct(r.zoom[1].max)}`);
      r.zoom.forEach((w, i) => { if (!(w.max <= 0.05 && w.frames > 100)) rows.push(`${name}, zooming ${i ? 'out' : 'in'}: ${pct(w.max)} of white in the cell at (${w.x}, ${w.y}) as the zoom came to ${w.at}, ${w.over} cells above 5% in ${w.frames} frames`); });
      for (const w of r.stops) if (!(w.max <= 0.01 && w.eye.max <= 1 && w.frames === 40)) ends.push(`${name}, after ${w.pace} px a frame: ${pct(w.max)} of white at (${w.x}, ${w.y}), ${w.eye.max.toFixed(1)} apart to an eye, ${w.at} frames after the hand stopped`);
      for (const w of r.leaps) if (!(w.max <= 1)) ends.push(`${name}, from zoom ${w.a} to ${w.b} at once: ${w.max.toFixed(1)} apart at (${w.x}, ${w.y}) from the picture that stands at ${w.b}`);
    }
    ok(rows.length === 0 && said.length === 3, 'zoomed from 0.5 to 2 by hundredths and back, no cell of 8 px changes its light by more than 5% of white beyond the zoom itself, once the shutter is on', rows.length ? rows.join('; ') : `(the worst cell, in/out: ${said.join('; ')})`);
    ok(ends.length === 0, 'a hand that stops after 2, 9 and 30 px a frame, and a zoom that leaps, leave the sharp picture', ends.join('; '));
  }

  // -- his way: two fingers zoom out and in again while the Clocks play. Nothing goes dark at any step, and nothing by a step
  {
    const bad = [], said = [];
    for (const sig of ['*2222', '632', 'o']) {
      const { ctx, page } = await stepped(`k=${sig}&chart=riemann&print=clocks&marks=0&dec=0&ball=${ballAt(0.03)}`, 'ipad-chrome');
      await page.evaluate(async () => { window.orbiflow.clocks(null); await window.__step.frames(30); });
      const seen = []; for (let i = 0; i < 90; i++) { await page.evaluate(async (way) => { const c = document.getElementById('c2'), r = c.getBoundingClientRect(), v = window.orbiflow.paintView(); await window.__step.frame(() => c.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 5 * way, deltaMode: 0, ctrlKey: true, clientX: r.left + v.cx, clientY: r.top + v.cy }))); }, i < 30 ? 1 : -1); seen.push(await ballLight(page, 0.25)); }
      await ctx.close();
      const zooms = seen.map((l) => l.zoom), light = seen.map((l) => l.all), step = Math.max(...light.slice(1).map((v, i) => Math.abs(Math.log(v / light[i])))), least = Math.min(...seen.flatMap((l) => [l.all, ...l.rings.filter((v) => v !== null)]));
      const line = `${sig}: zoom ${Math.min(...zooms).toFixed(2)} to ${Math.max(...zooms).toFixed(1)}, never under ${(100 * least).toFixed(1)}% of white over the ground, no step of more than ${(100 * (Math.exp(step) - 1)).toFixed(0)}%`;
      said.push(line); if (!(Math.min(...zooms) < 0.5 && Math.max(...zooms) > 3 && least > 0.004 && step < Math.log(1.2))) bad.push(line);
    }
    ok(bad.length === 0 && said.length === 3, 'zoomed out and in again by two fingers while they play, the Clocks are never dark, anywhere round the far point, and their light goes by no step', (bad.length ? bad : said).join('; '));
  }

  // -- a stroke: what it makes on the card, how many moments, and the page's own count of ghosts. (The hand rests before it
  // lifts: the stepped clock tells a flick's pace wrongly, and the glide after one goes at up to 170 px a frame)
  // (`moved`: the frames that the meter looked at for a ghost. Its own count of moving frames begins at 3 px a frame, and behind
  // a finger at 3 the picture goes 2.4 to 2.98 since Wed 16 Dec 2026: one frame of that stroke was counted, and all 17 are looked at)
  {
    const { ctx, page } = await stepped(`${HIS_BALL}&ball=${ballAt(0.5)}`, 'ipad-chrome'), said = [], bad = [];
    for (const pace of [3, 8, 14, 30, 60]) {
      const r = await page.evaluate(async (pace) => {
        const f = window.orbiflow, S = window.__step, M = window.__made, c = document.getElementById('c2'), b = c.getBoundingClientRect(), seen = [];
        const hand = (type, x, down) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: b.top + b.height / 2, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: down, pressure: down ? 0.5 : 0 }));
        await S.frames(60); f.fidelity.reset(); M.take(); let x = b.left + b.width * 0.35; const g0 = f.fidelity.get().ghost.ghostFrames;
        await S.frame(() => hand('pointerdown', x, 1));
        for (let i = 0; i < 14; i++) { x += pace * Math.min(1, (i + 1) / 4); await S.frame(() => hand('pointermove', x, 1)); const k = f.clocks(); seen.push([k.ball ? k.moments : 0, k.scale]); }
        for (let i = 0; i < 12; i++) await S.frame(() => hand('pointermove', x, 1));
        await S.frame(() => hand('pointerup', x, 0)); await S.frames(40); const made = M.take(), q = f.fidelity.get(), k = f.clocks();
        return { made, most: Math.max(...seen.map((v) => v[0])), least: Math.min(...seen.map((v) => v[0])), scale: Math.min(...seen.map((v) => v[1])), still: k.scale, ghosts: q.ghost.ghostFrames - g0, moved: q.ghost.samples, pops: q.events.map((e) => e.kind) };
      }, pace);
      const line = `${pace} px a frame: ${r.most} moment${r.most > 1 ? 's' : ''}, ${r.scale.toFixed(2)} of the size, ${r.ghosts} ghosts in ${r.moved} frames, ${r.made.textures} textures, ${r.made.programs} programs, ${r.pops.length} pops ${r.pops.join(' ')}`;
      said.push(line); if (!(r.made.textures === 0 && r.made.programs === 0 && r.least >= 1 && r.most <= 7 && r.scale >= 0.5 && r.still === 1 && r.ghosts === 0 && r.moved >= 8 && r.pops.length === 0)) bad.push(line);
    }
    await ctx.close();
    ok(bad.length === 0 && said.length === 5, 'a stroke over the ball at the iPad\'s size, at 3 to 60 px a frame, makes no texture and no program, has seven moments a picture at most, never under a pixel to the css pixel, and the page counts no ghost and no pop in it', (bad.length ? bad : said).join('; '));
  }
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
