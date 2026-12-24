import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, waitFrames, open } from '../harness.mjs';

// (Until Thu 24 Dec 2026 a sheet of paper came up over the page's figure, and this section measured how well the one covered the other. The page's own figure opens now. So what is asked is that
// nothing in the picture changes at the press, on any surface there is; that it is solid all the way, with nothing that shows through anything; and that it goes by small steps, as many as a play has)
section('his notes of Fri 11 Dec 2026, 20:54 ("The transition is clunky. I need smooth transitions for all examples"), and 20:35 ("When I spin the sphere, I see the unevenness, so I need a better rendering of the sphere there"): no unfolding begins with a fade of two shapes, the page\'s own figure is what opens, over the whole catalogue and what is typed of its kinds; and the ball is as even with Unfold open as without, whichever way it is turned', async () => {
  const err0 = errors.length;
  const FAM = (await import(path.join(here, '..', 'src', 'famous-data.js'))).FAMOUS, MODEL = await import(path.join(here, '..', 'src', 'model.js')), FIGURE = await import(path.join(here, '..', 'src', 'figure.js')), LAYOUT = await import(path.join(here, '..', 'src', 'figure-layout.js'));
  const poseOf = (sig) => { const m = MODEL.makeModel(MODEL.parseSignature(sig)), view = { orders: m.st.orders, pieces: MODEL.piecesOf(m), cuts: MODEL.cutsOf(m) }; return FIGURE.pose(LAYOUT.build(view), view); };
  // The figure (c3) is read from its canvas in the task that draws it, so that no still is taken: a canvas of WebGL is clear where nothing is drawn, and its alpha is the ink.
  const reader = (P) => P.evaluate(() => {
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
    // (without the last picture of before, which goes over the first ones for a third of a second, and would hide a jump: helpers/opens.mjs, bare)
    const now = (W) => { window.orbiflow.stage.dropLast?.(); window.orbiflow.stage.render(performance.now()); const c = document.getElementById('c3'), w = W || c.width, h = Math.round((w * c.height) / c.width); cv.width = w; cv.height = h; g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0, w, h); return { w, h, d: g.getImageData(0, 0, w, h).data }; };
    /** Of what there is of the figure, the part that the ground shows through; not an edge's own pixels, which are half clear on any figure, and more of them on a narrow one: those have a clear one beside them.
     *  inner: of what lies nearer its middle than half its size. (Where a surface runs on without end, at a cusp, past
     *  the waist of a funnel, along a strip, it pales toward that end, shut and open) */
    const thin = ({ w, d }, inner) => {
      let n = 0, sx = 0, sy = 0, far = 0, all = 0, half = 0; const on = [], inside = (i) => [4, 4 * w - 4, 4 * w, 4 * w + 4].every((k) => d[i + k] > 25 && d[i - k] > 25);
      for (let i = 3; i < d.length; i += 4) if (d[i] > 25) { const q = (i - 3) / 4, x = q % w, y = (q - x) / w; on.push([x, y, d[i] < 230 && inside(i)]); n++; sx += x; sy += y; }
      for (const p of on) far = Math.max(far, (p[3] = Math.hypot(p[0] - sx / n, p[1] - sy / n)));
      for (const p of on) if (!inner || 2 * p[3] < far) { all++; if (p[2]) half++; }
      return half / Math.max(1, all);
    };
    /** How much of the ink there is in either of two pictures comes or goes from the one to the other. (An end that pales does so all along itself: asked where its ink is over a half, it goes at a stroke)
     *  far: how far its outline goes for that, on the average along itself, as a share of half of what the figure measures: a plate with thin arms that turns a little is nearly all of it somewhere else */
    const change = (A, B) => {
      let off = 0, of = 0, rim = 0, x0 = A.w, x1 = 0, y0 = A.h, y1 = 0; const on = (i) => B.d[i] > 127;
      for (let i = 3; i < A.d.length; i += 4) {
        off += Math.abs(A.d[i] - B.d[i]); of += Math.max(A.d[i], B.d[i]);
        if (on(i)) { const q = (i - 3) / 4, x = q % A.w, y = (q - x) / A.w; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!on(i + 4)) rim++; if (!on(i - 4)) rim++; if (!on(i + 4 * A.w)) rim++; if (!on(i - 4 * A.w)) rim++; }
      }
      return { ink: off / Math.max(1, of), far: off / 255 / Math.max(1, rim * 0.8) / Math.max(1, Math.max(x1 - x0, y1 - y0) / 2) };
    };
    /** How far apart two pictures are: `mean` of 255, and `off`, how many in a thousand of the figure's places differ by more than 24. */
    const apart = (A, B) => { let of = 0, sum = 0, off = 0; for (let i = 0; i < A.d.length; i += 4) { if (A.d[i + 3] < 26 && B.d[i + 3] < 26) continue; of++; const d = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(A.d[i + k] - B.d[i + k]))); sum += d; if (d > 24) off++; } return { mean: sum / Math.max(1, of), off: (1000 * off) / Math.max(1, of) }; };
    window.__starts = {
      now, apart,
      // The figure with Unfold shut, at the first moment of its way, and at `steps` places through the first half of its opening; at each third of them, the next picture of a play too, a sixtieth of a second on
      start(steps, W = 420) {
        const U = window.orbiflow.unfold, v = document.getElementById('unfview').dataset, ends = v.open === '1' || v.far === '1';
        U.close(); const shut = now(W); let fig = 0; for (let i = 3; i < shut.d.length; i += 4) if (shut.d[i] > 127) fig++;
        U.open(0); U.to(1e-5); const first = now(W), s = U.state(), on = 1 / (60 * s.seconds);
        let was = first, most = 0, mostFar = 0, next = 0, nextFar = 0, bad = s.nonFinite, thinnest = thin(first, ends);
        for (let k = 1; k <= steps; k++) {
          const j = (0.25 * k) / steps; U.to(j);
          const P = now(W), c = change(was, P); most = Math.max(most, c.ink); mostFar = Math.max(mostFar, c.far); bad += U.state().nonFinite; thinnest = Math.max(thinnest, thin(P, ends)); was = P;
          if (k % 3 === 0) { U.to(j + on); const c = change(P, now(W)); next = Math.max(next, c.ink); nextFar = Math.max(nextFar, c.far); }
        }
        U.to(0); const back = now(W);
        return { own: s.own, lead: s.lead, page: s.page, guest: s.guest, a: s.a, fig, press: apart(shut, first), back: apart(shut, back), most, mostFar, next, nextFar, bad, ends, thinShut: thin(shut, ends), thinnest };
      },
    };
  });
  // (an entry is put up as an address that is typed puts it up, with no reload: the key of its unfolding says which it is)
  const putUp = async (P, sig, o = '', shape = 'k=' + encodeURIComponent(sig)) => {
    await P.evaluate((h) => { window.location.hash = h; }, '#' + shape + '&tab=surface&coat=plane&unf=0&print=shapes' + o); await waitFrames(P, 2);
    const key = await P.waitForFunction((want) => { const s = window.orbiflow.state(); return !s.moving && s.sig === want ? { unfold: s.unfold || '' } : null; }, MODEL.sigText(MODEL.makeModel(MODEL.parseSignature(sig))), { timeout: 20000 }).then((h) => h.jsonValue(), () => null);
    if (!key) return 'the page did not put it up';
    if (!key.unfold) return '';
    return P.waitForFunction((k) => { const u = window.orbiflow.unfold.state(); return u.open && u.drawn && !u.holding && u.id === k; }, key.unfold, { timeout: 20000 }).then(() => key.unfold, () => 'the view did not open');
  };
  const pc = (x) => (100 * x).toFixed(1);
  // What a start has to be. (o and ∗∗ go by ways of their own, live-donut.mjs, and theirs is a tube that rolls flat)
  const faults = (sig, r) => {
    const out = [], same = (d) => d.mean < 0.5 && d.off < 4, told = (d) => `${d.mean.toFixed(2)} of 255, ${d.off.toFixed(1)} in a thousand places`;
    if (!(r.page === 1 && r.guest === 0 && (r.own || ['o', '**'].includes(sig)))) out.push(`something else than the page's own figure is there (${r.lead}, own ${r.own}, the page's at ${r.page}, a guest at ${r.guest})`);
    if (!(r.fig > 1500)) out.push(`no figure: ${r.fig} px`);
    if (!same(r.press)) out.push(`the picture changes at the press: ${told(r.press)}`);
    if (!same(r.back)) out.push(`and it is another one back at the figure: ${told(r.back)}`);
    // (a plate with thin arms, ∗∞∞∞ and its kind: its outline goes no farther than another's, though a third of its ink is somewhere else then. How far that may be: a figure that turns by 120° in the
    // picture as it opens, as ∗∞∞∞ does, the most of them all, has the tips of its arms go a fifteenth of its size at a place of the way. The donut's ends swing out from each other to the length of a tube, by
    // the way that he knows, and go farther than that)
    // (0.015 until Thu 24 Dec 2026, 14:00: as it opens the tile rises clear of the strip of keys as well, three thousandths of a small plate in a picture)
    const [farAt, farNext] = sig === 'o' ? [0.09, 0.02] : [0.066, 0.018];
    if (!(r.most < 0.25 || r.mostFar < farAt)) out.push(`${pc(r.most)} % of it changes from one place to the next, and its outline goes ${pc(r.mostFar)} % of its size`);
    if (!(r.next < 0.05 || r.nextFar < farNext)) out.push(`${pc(r.next)} % of it changes from one picture of a play to the next, and its outline goes ${pc(r.nextFar)} % of its size`);
    if (!(r.thinnest < r.thinShut + 0.04)) out.push(`the ground shows through ${pc(r.thinnest)} % of ${r.ends ? 'its middle' : 'it'} on the way, ${pc(r.thinShut)} % of the closed figure's`);
    if (r.bad) out.push(`${r.bad} bad points`);
    return out.map((x) => `${sig}: ${x}`);
  };
  // -- the whole catalogue, and what is typed of each kind that faded or stood beside its figure until then: a ball with two
  // spikes, a plate with one cone point, a ball with a crown, a tube whose mirrors have corners, a plate with half
  // funnels, a plate with a cone point or a cusp and a corner at infinity, a plate of mirrors with such a corner
  // (the unit tests have more of them: test/opens-all.test.js)
  const TYPED = ['44', '3*', '22*2', '22*2i', '2i*i', '*2*2', '*i*', '*2i*', '*|*|*|*', '3*i', '2*ii', '2*2i', 'i*i', '*2ii', '*iiii', '*222i'];
  const { ctx: xc, page: P } = await open({ ...contextOf(pickDevices('ipad-chrome')[0]), deviceScaleFactor: 1 }, 'k=22&tab=surface&coat=plane&unf=0&print=shapes', true, true);
  await reader(P);
  const bad = [], none = [], seen = [];
  const entries = [...new Set([...FAM.entries.map((e) => e.ascii), ...TYPED])];
  for (const sig of entries) {
    const up = await putUp(P, sig);
    if (up === '') { none.push(sig); if (TYPED.includes(sig)) bad.push(`${sig}: no unfolding`); continue; }
    if (/ /.test(up)) { bad.push(`${sig}: ${up}`); continue; }
    const r = await P.evaluate((n) => window.__starts.start(n), 24);
    bad.push(...faults(sig, r)); seen.push([sig, r]);
  }
  // (and with the Twist of a cut moved, which turns one end of a tube, or a crown, up to half a turn)
  const TWISTED = [['*2*2', 0.37], ['*2*2', 0.5], ['*i*i', -0.25], ['22*2', -0.25], ['22*i', -0.25]];
  for (const [sig, twist] of TWISTED) {
    const m = MODEL.makeModel(MODEL.parseSignature(sig)), name = `${sig} at the Twist ${twist}`;
    for (const c of MODEL.cutsOf(m)) MODEL.setTw(m, c.id, twist, true);
    const up = await putUp(P, sig, '', MODEL.encode(m));
    if (up === '' || / /.test(up)) { bad.push(`${name}: ${up || 'no unfolding'}`); continue; }
    const r = await P.evaluate((n) => window.__starts.start(n), 24);
    bad.push(...faults(name, r)); seen.push([name, r]);
  }
  const worst = (f, say) => { const m = seen.reduce((a, b) => (f(b[1]) > f(a[1]) ? b : a), seen[0]); return m ? `${m[0]} ${say(f(m[1]))}` : ''; };
  // (what has no unfolding of all that the catalogue has: the sphere and the plane with no symmetry, and two that are all funnel, with no tile to lay out)
  ok(bad.length === 0 && seen.length >= 165 && none.every((sig) => ['1', '.', 'ff', '22f'].includes(sig)), `no unfolding begins with a fade of two shapes: on each entry of the catalogue that has one, on ${TYPED.length} typed ones, and on five with the Twist of a cut moved, it is the page's own figure that opens. The picture is the same just before the press and just after it, nothing shows through anything on the way, no more than a twentieth of it changes from one picture of a play to the next (or, where its arms are thin, its outline goes no farther than a sixtieth of its size), and no point is bad`, bad.length ? `(${bad.length}: ${bad.slice(0, 16).join('; ')})` : `(${seen.length} unfoldings, none for ${none.join(' ') || 'nothing'}; at the press at most ${worst((r) => r.press.mean, (v) => v.toFixed(2) + ' of 255')}, ${worst((r) => r.press.off, (v) => v.toFixed(1) + ' in a thousand places')}; from a picture to the next ${worst((r) => r.next, (v) => pc(v) + ' %')}, its outline ${worst((r) => r.nextFar, (v) => pc(v) + ' % of its size')}, a hundredth of the way ${worst((r) => r.most, (v) => pc(v) + ' %')} and ${worst((r) => r.mostFar, (v) => pc(v) + ' %')}; seen through ${worst((r) => r.thinnest - r.thinShut, (v) => pc(v) + ' % more')})`);

  // -- the ball itself, turned. A place of a round ball is seen in one light however the ball is turned, off its spikes: the light is the eye's. So at each place of its round (by the eye's axes, about
  // its own middle) the colour of twelve turns is set against the middle one of them, first with Unfold shut and then with it open on the figure. On 532 and 432 (532 is the note's; the two balls he had
  // up then are in the-closed-ball-of-zip-it-up-and-the-globe-of-copies-near.mjs), and on a ball with four cone points, with cusps and with two spikes.
  const uneven = [], evenSaid = [];
  for (const sig of ['532', '432', '2222', '2ii', '22']) {
    const ball = poseOf(sig).pieces.find((p) => !p.shape && p.R), up = await putUp(P, sig, sig === '2222' ? '&sv=figure' : '');
    if (/ /.test(up) || !up) { uneven.push(`${sig}: ${up || 'no unfolding'}`); continue; }
    const r = await P.evaluate(async (ball) => {
      const O = window.orbiflow, S = window.__starts, U = O.unfold, G = 50, N = 12, home = O.stage.view;
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      // (where a place of the ball stands is the stage's own to say. Reckoned here from the middle of the canvas it was 110 to 140 px beside the ball on a wide window, whose figure stands in what the card
      // of the title leaves free: the light of one place was set against that of another, and an even ball was "within 9.8 of 255": until Thu 24 Dec 2026)
      const round = ({ w, d }, eye) => {
        const out = new Float32Array((2 * G + 1) ** 2).fill(-1), px = w / document.getElementById('c3').getBoundingClientRect().width;
        const light = (x, y) => { const i = Math.floor(x - 0.5), j = Math.floor(y - 0.5), fx = x - 0.5 - i, fy = y - 0.5 - j; let v = 0; for (const [a, b, k] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const q = 4 * ((j + b) * w + i + a); if (!(d[q + 3] > 250)) return -1; v += k * (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]); } return v; };
        for (let i = -G; i <= G; i++) for (let j = -G; j <= G; j++) {
          const u = i / G, v = j / G, rr = u * u + v * v; if (rr > 0.9) continue;
          const n = [0, 1, 2].map((k) => u * eye.R[k] + v * eye.U[k] + Math.sqrt(1 - rr) * eye.E[k]);
          if (ball.ends.some((e) => dot(n, e.dir) > Math.cos(e.foot))) continue;
          const at = O.stage.project([0, 1, 2].map((k) => ball.c[k] + ball.R * n[k]));
          if (at) out[(i + G) * (2 * G + 1) + j + G] = light(at.x * px, at.y * px);
        }
        return out;
      };
      const shut = [], open = [], apart = [];
      for (let k = 0; k < N; k++) {
        const az = -0.32 + (2 * Math.PI * k) / N, el = 0.2 + 0.5 * Math.sin(1.7 * k), ce = Math.cos(el);
        U.close(); O.stage.view = { az, el };
        await new Promise((go) => requestAnimationFrame(() => requestAnimationFrame(go)));
        const fig = S.now(), E = [-Math.sin(az) * ce, Math.cos(az) * ce, Math.sin(el)], R = [-Math.cos(az), -Math.sin(az), 0];
        const eye = { E, R, U: cross(E, R) };
        U.open(0); U.to(1e-5);
        const with_ = S.now();
        shut.push(round(fig, eye)); open.push(round(with_, eye)); apart.push(S.apart(fig, with_));
      }
      U.to(0); O.stage.view = home;
      const tell = (P) => {
        const off = [];
        for (let i = 0; i < P[0].length; i++) { const v = P.map((L) => L[i]).filter((x) => x >= 0).sort((a, b) => a - b); if (v.length >= 4) { const m = (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; for (const x of v) off.push(Math.abs(x - m)); } }
        off.sort((a, b) => a - b);
        return { n: off.length, most95: off[Math.floor(0.95 * off.length)], over2: off.filter((x) => x > 2).length / Math.max(1, off.length) };
      };
      return { shut: tell(shut), open: tell(open), mean: Math.max(...apart.map((d) => d.mean)), off: Math.max(...apart.map((d) => d.off)) };
    }, { c: ball.c, R: ball.R, ends: ball.ends.map((e) => ({ dir: e.dir, foot: 1.15 * (e.kind === 'spike' ? e.th0 : e.thB) })) });
    evenSaid.push(`${sig}: shut ${r.shut.most95.toFixed(1)}, ${pc(r.shut.over2)} %; open ${r.open.most95.toFixed(1)}, ${pc(r.open.over2)} %; ${r.mean.toFixed(2)} of 255 from one to the other`);
    if (!(r.shut.n > 20000 && r.open.n > 0.95 * r.shut.n && r.shut.most95 < 1.2 && r.shut.over2 < 0.01 && r.open.most95 < 1.2 && r.open.over2 < 0.01 && r.mean < 0.5 && r.off < 4)) uneven.push(`${sig}: of ${r.shut.n} and ${r.open.n} places, shut it is within ${r.shut.most95.toFixed(1)} of 255 at 95 in a hundred and off by over 2 at ${pc(r.shut.over2)} %, open within ${r.open.most95.toFixed(1)} and off at ${pc(r.open.over2)} %; from the one to the other ${r.mean.toFixed(2)} of 255, ${r.off.toFixed(1)} in a thousand places`);
  }
  ok(uneven.length === 0 && evenSaid.length === 5, 'the ball is as even with Unfold open on it as without: turned twelve ways, the light at a place of its round stays within 1.2 of 255 at 95 places of a hundred, it is off by more than 2 at under one in a hundred, and the two pictures are one (532, the surface of his note, 432, and a ball with four cone points, with cusps and with two spikes)', uneven.length ? uneven.join('; ') : `(within, and off by over 2: ${evenSaid.join('; ')})`);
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
      sizes.push(...faults(sig, await Q.evaluate(() => window.__starts.start(12))).map((x) => `${device.id}, ${x}`));
    }
    sizeSaid.push(`${device.id} ${n}`);
    await yc.close();
  }
  ok(sizes.length === 0, 'and so it is by day at the size of the Pixel 10, where he spoke, and of the laptop: the eight that faded, the two plates of mirrors that stood beside their figure, two typed plates with a corner at infinity, and ∗642', sizes.length ? sizes.join('; ') : `(${sizeSaid.join(', ')})`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 120);
