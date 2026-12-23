import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, open } from '../harness.mjs';

section('his notes of Fri 11 Dec 2026, 20:54 ("The transition is clunky. I need smooth transitions for all examples"), and 20:35 ("When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there"): no unfolding begins with a fade of two shapes, the sheet comes up on the page\'s own figure and covers it, over the whole catalogue and what is typed of its kinds; and the ball that the sheet is then is as even as the page\'s own, whichever way it is turned', async () => {
  const err0 = errors.length;
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS, MODEL = await import(path.join(here, '..', 'src', 'model.js')), FIGURE = await import(path.join(here, '..', 'src', 'figure.js')), LAYOUT = await import(path.join(here, '..', 'src', 'figure-layout.js'));
  const poseOf = (sig) => { const m = MODEL.makeModel(MODEL.parseSignature(sig)), view = { orders: m.st.orders, pieces: MODEL.piecesOf(m), cuts: MODEL.cutsOf(m) }; return FIGURE.pose(LAYOUT.build(view), view); };
  // The two pictures, the page's figure (c3) and the sheet (unfc), are read from their canvases in the task that draws
  // them, so that no still is taken: a canvas of WebGL is clear where nothing is drawn, and its alpha is the ink.
  const reader = (P) => P.evaluate(() => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    const read = (id, W) => { const c = document.getElementById(id), w = W || c.width, h = Math.round((w * c.height) / c.width); cv.width = w; cv.height = h; g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data }; };
    const ink = ({ d }) => { const m = new Uint8Array(d.length / 4); for (let i = 0; i < m.length; i++) m[i] = d[4 * i + 3] > 127 ? 1 : 0; return m; };
    window.__starts = {
      read,
      figure: (W) => { window.orbiflow.unfold.to(0); window.orbiflow.stage.render(performance.now()); return read('c3', W); },
      sheet: (j, W) => { window.orbiflow.unfold.to(j); return read('unfc', W); },
      // what the first leg is, and what the two ink between them as the sheet comes up (a quarter of the way through
      // the leg it is all there, and has not begun to move: unfold-first-leg.js, leadLook). An open end of the figure fades as it
      // runs out: the sheet there is beyond the figure only where nothing at all of the end is left
      start(steps, W = 420) {
        const U = window.orbiflow.unfold, s = U.state(), end = s.a * s.lam, F = this.figure(W), A = ink(F), whole = U.state(), B = ink(this.sheet(0.25 * end, W)), up = U.state();
        let both = 0, bare = 0, rail = 0, beyond = 0, bad = whole.nonFinite + up.nonFinite, most = 0, was = B;
        for (let i = 0; i < A.length; i++) {
          if (A[i] && B[i]) both++;
          else if (A[i]) { bare++; if (F.d[4 * i] - Math.max(F.d[4 * i + 1], F.d[4 * i + 2]) > 40) rail++; }
          else if (B[i] && F.d[4 * i + 3] < 12) beyond++;
        }
        for (let k = 1; k <= steps; k++) {
          const M = ink(this.sheet(end * (0.25 + (0.75 * k) / steps), W));
          let one = 0, all = 0;
          for (let i = 0; i < M.length; i++) { if (M[i] || was[i]) { all++; if (M[i] !== was[i]) one++; } }
          most = Math.max(most, one / Math.max(1, all)); bad += U.state().nonFinite; was = M;
        }
        const last = U.state();
        U.to(0);
        const fig = both + bare;
        return { lead: s.lead, exact: !!s.leadExact, foldType: s.foldType, secs: s.leadSeconds, a: s.a, lam: s.lam, skipped: s.lead === 'plate' && !s.leadExact && s.foldType === 'disc' && s.leadSeconds === 0 && s.a === 0 && s.lam === 0, fig, shared: both / Math.max(1, fig + beyond), bare: bare / Math.max(1, fig), rail: rail / Math.max(1, fig), beyond: beyond / Math.max(1, both + beyond), most, bad, at0: whole.page === 1 && whole.guest === 0, at0Skipped: whole.page === 0 && whole.guest === 1, up: up.guest, at1: last.page === 0 && last.guest === 1 };
      },
    };
  });
  // (an entry is put up as an address that is typed puts it up, with no reload: the key of its unfolding says which it is)
  const putUp = async (P, sig, o = '', shape = 'k=' + encodeURIComponent(sig)) => {
    await P.evaluate((h) => { window.location.hash = h; }, '#' + shape + '&tab=surface&coat=plane&unf=0&print=shapes' + (['o', '**', '2222', '333', '442', '632'].includes(sig) ? '&sv=figure' : '') + o); await waitFrames(P, 2);
    const key = await P.waitForFunction((want) => { const s = window.orbiflow.state(); return !s.moving && s.sig === want ? { unfold: s.unfold || '' } : null; }, MODEL.sigText(MODEL.makeModel(MODEL.parseSignature(sig))), { timeout: 12000 }).then((h) => h.jsonValue(), () => null);
    if (!key) return 'the page did not put it up';
    if (!key.unfold) return '';
    return P.waitForFunction((k) => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && u.id === k; }, key.unfold, { timeout: 12000 }).then(() => key.unfold, () => 'the view did not open');
  };
  const pc = (x) => (100 * x).toFixed(1);
  // What a start has to be. `bare`: of the figure, what the sheet leaves uncovered. A plate's and a tube's mirror is a
  // thick red rail on the page and a line on the sheet, and the outer half of the rail stands beyond any sheet: 13 %
  // of the thinnest plate there is (∗288), and it is told apart by its red. Measured on the mini, Sat 12 Dec 2026,
  // over the catalogue and what is typed here: the rest of the figure is covered to 98.2 % or more, under 2 % of the
  // sheet is beyond it, and from one of twenty-four steps to the next under a fifth of the outline changes. On the
  // code before, the eight that faded had 36 to 81 % in common with their sheet, and ∗∞∞∞ and ∗23∞, which began with
  // a motion by its name, 46 and 56 %.
  const faults = (sig, r) => {
    const out = [];
    // (a still kaleidoscope plate skips the leftover plain first shape and opens straight on its painted tile, page === 0: n-1219-130019)
    if (r.skipped) {
      if (!(r.lead === 'plate' && !r.exact && r.foldType === 'disc' && r.secs === 0 && r.a === 0 && r.lam === 0)) out.push(`unexpected skipped lead (${r.lead}, ${r.foldType}, ${r.secs} s, a=${r.a}, lam=${r.lam})`);
      if (!(r.bad === 0 && r.at0Skipped && r.up === 1 && r.at1)) out.push(`${r.bad} bad points; skipped lead straight on painted tile: ${r.at0Skipped}, the sheet ${r.up.toFixed(2)} in, alone at the end: ${r.at1}`);
      return out.map((x) => `${sig}: ${x}`);
    }
    if (r.exact ? !(r.lead === 'fade') : !(r.lead !== 'none' && Math.abs(r.secs - 2.4) < 1e-9)) out.push(`begins with a fade of two shapes (${r.lead}, ${r.secs} s)`);
    if (!(r.fig > 1500)) out.push(`no figure: ${r.fig} px`);
    if (!(r.bare - r.rail < 0.03 && r.rail < 0.15 && r.beyond < 0.03)) out.push(`the sheet comes up beside the figure: ${pc(r.bare)} % of it bare (${pc(r.rail)} % its rail), ${pc(r.beyond)} % of the sheet beyond it`);
    // (a plate with a cone point turns through a right angle as it closes, so at the middle of its way it stands edge on)
    if (!(r.most < (r.lead === 'cone-plate' ? 0.42 : 0.25))) out.push(`${pc(r.most)} % of its outline changes at a step`);
    // (a sheet that is the figure itself comes up more slowly, and changes nothing as it does: leadLook)
    if (!(r.bad === 0 && r.at0 && r.up > (r.exact ? 0.2 : 0.9) && r.at1)) out.push(`${r.bad} bad points; the page's figure whole at the start: ${r.at0}, the sheet ${r.up.toFixed(2)} in, alone at the end: ${r.at1}`);
    return out.map((x) => `${sig}: ${x}`);
  };
  // -- the whole catalogue, and what is typed of each kind that faded or stood beside its figure: a ball with two
  // spikes, a plate with one cone point, a ball with a crown, a tube whose mirrors have corners, a plate with half
  // funnels, a plate with a cone point or a cusp and a corner at infinity, a plate of mirrors with such a corner
  // (the unit tests have more of them: test/unfold-starts.test.js)
  const TYPED = ['44', '3*', '22*2', '22*2i', '2i*i', '*2*2', '*i*', '*2i*', '*|*|*|*', '3*i', '2*ii', '2*2i', 'i*i', '*2ii', '*iiii', '*222i'];
  const { ctx: xc, page: P } = await open({ ...contextOf(pickDevices('ipad-chrome')[0]), deviceScaleFactor: 1 }, 'k=22&tab=surface&coat=plane&unf=0&print=shapes', true, true);
  await reader(P);
  const bad = [], said = { none: 0, exact: 0 }, least = [];
  const entries = [...new Set([...FAM.entries.map((e) => e.ascii), ...TYPED])];
  for (const sig of entries) {
    const up = await putUp(P, sig);
    if (up === '') { said.none++; if (TYPED.includes(sig)) bad.push(`${sig}: no unfolding`); continue; }
    if (/ /.test(up)) { bad.push(`${sig}: ${up}`); continue; }
    const r = await P.evaluate((n) => window.__starts.start(n), 24);
    if (r.exact) said.exact++; else said[r.lead] = (said[r.lead] || 0) + 1;
    bad.push(...faults(sig, r)); least.push([r.bare - r.rail, sig, r]);
  }
  // (and with the Twist of a cut moved, which turns one end of a tube, or a crown, up to half a turn)
  const TWISTED = [['*2*2', 0.37], ['*2*2', 0.5], ['*i*i', -0.25], ['22*2', -0.25], ['22*i', -0.25]];
  for (const [sig, twist] of TWISTED) {
    const m = MODEL.makeModel(MODEL.parseSignature(sig)), name = `${sig} at the Twist ${twist}`;
    for (const c of MODEL.cutsOf(m)) MODEL.setTw(m, c.id, twist, true);
    const up = await putUp(P, sig, '', MODEL.encode(m));
    if (up === '' || / /.test(up)) { bad.push(`${name}: ${up || 'no unfolding'}`); continue; }
    const r = await P.evaluate((n) => window.__starts.start(n), 24);
    bad.push(...faults(name, r)); least.push([r.bare - r.rail, name, r]);
  }
  least.sort((a, b) => b[0] - a[0]);
  const worst = (f) => { const m = least.reduce((a, b) => (f(b[2]) > f(a[2]) ? b : a)); return `${m[1]} ${pc(f(m[2]))} %`; };
  ok(bad.length === 0 && least.length >= 145, `no unfolding begins with a fade of two shapes: each entry of the catalogue that has one, and ${TYPED.length} typed ones, and five with the Twist of a cut moved, begins as the figure itself or with a motion of 2.4 s. The sheet comes up on the page's figure: it covers all of it but the outer half of its red rail and 3 %, under 3 % of the sheet is beyond it, no step of the leg changes a quarter of its outline, and no point is bad`, bad.length ? `(${bad.length}: ${bad.slice(0, 12).join('; ')})` : `(${least.length} unfoldings: ${Object.entries(said).map(([k, n]) => `${k} ${n}`).join(', ')}; bare at most ${worst((r) => r.bare - r.rail)}, a rail ${worst((r) => r.rail)}, beyond ${worst((r) => r.beyond)}, a step ${worst((r) => r.most)})`);

  // -- the ball itself, turned. A place of a round ball is seen in one light however the ball is turned, off its
  // spikes: the light is the eye's. So at each place of its round (by the eye's axes, about its own middle) the
  // colour of twelve turns is set against the middle one of them, first on the page's own ball and then on the sheet
  // that stands on it. On 532 and 432 (532 is the note's; the two balls he had up then are in the next section), and on a ball with four cone points, with cusps and
  // with two spikes (every ball there is, by its points: test/unfold-ball.test.js). Of 255 steps of light, on the
  // mini: the page's ball is within 0.8 of its middle value at 95 places of a hundred, the sheet within 1.3, and off
  // by over 2 at 1.8 to 3 in a hundred (its seams are lines drawn on it); on the code before, within 5.5 on 532 and
  // off by over 2 at 17 in a hundred, 2.9 and 8 on 432, 21 and 50 on 2∞∞.
  const uneven = [], evenSaid = [];
  for (const sig of ['532', '432', '2222', '2ii', '22']) {
    const ball = poseOf(sig).pieces.find((p) => !p.shape && p.R), up = await putUp(P, sig);
    if (/ /.test(up) || !up) { uneven.push(`${sig}: ${up || 'no unfolding'}`); continue; }
    const r = await P.evaluate(async (ball) => {
      const O = window.orbiflow, S = window.__starts, s = O.unfold.state(), at = 0.25 * s.a * s.lam, G = 50, N = 12, home = O.stage.view;
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const round = ({ w, h, d }, eye) => {
        const out = new Float32Array((2 * G + 1) ** 2).fill(-1), scale = Math.min(w, h) / 2 / (eye.far * Math.tan(eye.half));
        const light = (x, y) => { const i = Math.floor(x - 0.5), j = Math.floor(y - 0.5), fx = x - 0.5 - i, fy = y - 0.5 - j; let v = 0; for (const [a, b, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const q = 4 * ((j + b) * w + i + a); if (!(d[q + 3] > 250)) return -1; v += k * (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]); } return v; };
        for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) {
          const u = i / G, v = j / G, rr = u * u + v * v; if (rr > 0.9) continue;
          const n = [0, 1, 2].map((k) => u * eye.R[k] + v * eye.U[k] + Math.sqrt(1 - rr) * eye.E[k]);
          if (ball.ends.some((e) => dot(n, e.dir) > Math.cos(e.foot))) continue;
          const p = [0, 1, 2].map((k) => ball.c[k] + ball.R * n[k] - eye.target[k]), near = eye.far / (eye.far - dot(p, eye.E));
          out[(i + G) * (2 * G + 1) + j + G] = light(w / 2 + scale * near * dot(p, eye.R), h / 2 - scale * near * dot(p, eye.U));
        }
        return out;
      };
      const page = [], sheet = [];
      for (let k = 0; k < N; k++) {
        const az = -0.32 + (2 * Math.PI * k) / N, el = 0.2 + 0.5 * Math.sin(1.7 * k), ce = Math.cos(el);
        O.stage.view = { az, el };
        await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
        const fig = S.figure(), c = O.stage.camera(), E = [-Math.sin(az) * ce, Math.cos(az) * ce, Math.sin(el)], R = [-Math.cos(az), -Math.sin(az), 0];
        const eye = { E, R, U: cross(E, R), target: c.target, half: c.fov / 2, far: (c.radius * c.margin) / Math.sin(c.fov / 2) / c.zoom };
        page.push(round(fig, eye)); sheet.push(round(S.sheet(at), eye));
      }
      O.unfold.to(0); O.stage.view = home;
      const tell = (P) => {
        const off = [];
        for (let i = 0; i < P[0].length; i++) { const v = P.map((L) => L[i]).filter((x) => x >= 0).sort((a, b) => a - b); if (v.length >= 4) { const m = (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; for (const x of v) off.push(Math.abs(x - m)); } }
        off.sort((a, b) => a - b);
        return { n: off.length, most95: off[Math.floor(0.95 * off.length)], over2: off.filter((x) => x > 2).length / Math.max(1, off.length) };
      };
      return { page: tell(page), sheet: tell(sheet) };
    }, { c: ball.c, R: ball.R, ends: ball.ends.map((e) => ({ dir: e.dir, foot: 1.15 * (e.kind === 'spike' ? e.th0 : e.thB) })) });
    evenSaid.push(`${sig}: the page's ${r.page.most95.toFixed(1)}, ${pc(r.page.over2)} %; the sheet ${r.sheet.most95.toFixed(1)}, ${pc(r.sheet.over2)} %`);
    if (!(r.page.n > 20000 && r.sheet.n > 0.95 * r.page.n && r.page.most95 < 1.2 && r.page.over2 < 0.01 && r.sheet.most95 < 2 && r.sheet.over2 < 0.045)) uneven.push(`${sig}: of ${r.page.n} and ${r.sheet.n} places, the page's ball is within ${r.page.most95.toFixed(1)} of 255 at 95 in a hundred and off by over 2 at ${pc(r.page.over2)} %, the sheet within ${r.sheet.most95.toFixed(1)} and off at ${pc(r.sheet.over2)} %`);
  }
  ok(uneven.length === 0 && evenSaid.length === 5, 'the ball that the sheet is at the start is as even as the page\'s own: turned twelve ways, the light at a place of its round stays within 2 of 255 at 95 places of a hundred, and it is off by more at under 4.5 in a hundred, its seams\' lines among them (532, the surface of his note, 432, and a ball with four cone points, with cusps and with two spikes)', uneven.length ? uneven.join('; ') : `(within, and off by over 2: ${evenSaid.join('; ')})`);
  await xc.close();

  // -- and the kinds that were mended that day at the size of the phone he spoke from and at the laptop's, by day
  const sizes = [], sizeSaid = [];
  for (const device of pickDevices('pixel-10,laptop')) {
    const { ctx: yc, page: Q } = await open({ ...contextOf(device, { colorScheme: 'light' }), deviceScaleFactor: 1 }, 'k=22&tab=surface&coat=plane&unf=0&print=shapes&theme=light', true, true);
    await reader(Q);
    let n = 0;
    for (const sig of ['22', '33', '2*', 'xx', '22*i', '333*i', '*|*|*', '*22*', '*iii', '*23i', '3*i', '2*ii', '*642']) {
      const up = await putUp(Q, sig, '&theme=light');
      if (/ /.test(up) || !up) { sizes.push(`${device.id}, ${sig}: ${up || 'no unfolding'}`); continue; }
      n++;
      sizes.push(...faults(`${device.id}, ${sig}`, await Q.evaluate(() => window.__starts.start(12))));
    }
    sizeSaid.push(`${device.id} ${n}`);
    await yc.close();
  }
  ok(sizes.length === 0, 'and so it is by day at the size of the Pixel 10, where he spoke, and of the laptop: the eight that faded, the two plates of mirrors that stood beside their figure, two typed plates with a corner at infinity, and ∗642', sizes.length ? sizes.join('; ') : `(${sizeSaid.join(', ')})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 60);
