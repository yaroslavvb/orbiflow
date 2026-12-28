import { section, ok, open, inkTo, rest } from '../harness.mjs';

// ---- his note of Sat 5 Dec 2026, 22:46: a turn that two fingers let go ("Feedback for Fenchel Nielsen. I just tried
// the two-finger, uh, rotation on the pattern view. It worked, but there was no inertia. I don't see inertia", and in
// the other transcript of the same clip: "the same inertia as with the single-fingered scroll"). Until then a turn
// that was let go stayed where it was (the note of 16:45 asked for the slide's run only). Now two fingers that let
// go while they turn leave the picture turning on, about the place their motion left where it was (the point between
// them, or the finger that stayed), as fast as they turned, slowing as a slide's run does (RUN_TAU), and never more
// than a whole turn. The fingers are made in the page, and move in real time.
// And his note of Sun 6 Dec 2026, 16:09: "Right now, the two-fingered rotation now has a nice inertia, but now also
// give a similar kind of nice inertia to zoom and maybe, uh, the zoom plus rotation. I should be able to do this,
// and, um, this kind of movement will have a bit of inertia. So zoom and-- rotate and zoom out. When I release the
// fingers, it'll contain-- continue rotating and zooming out for a bit." Until then a zoom that was let go stayed
// where it was (his word of the day before: "maybe no inertia on the zooming"). Now two fingers that let go while
// they part or close leave the picture growing or shrinking on, about the place between them, at the rate it had
// under them, falling off twice as fast as a slide's run (ZOOM_RUN_TAU) and never by more than twice its size; and
// where they turned as well, the turn goes on with it.
section('his notes of Sat 5 Dec 2026, 22:46, and Sun 6 Dec 2026, 16:09: two fingers that let go while they turn leave the picture turning on, about the place they turned it about, and it slows as a slide\'s run does; two that let go while they part or close leave it growing or shrinking on, and turning too where they turned', async () => {
  const TAU = 500, END = 0.02, W0 = 0.004;                                 // (release.js: RUN_TAU, RUN_END; the hand's turn here, rad a ms: 229 degrees a second)
  const pad = { viewport: { width: 1194, height: 760 }, deviceScaleFactor: 1, hasTouch: true, colorScheme: 'dark' };
  /**
   * In the page: two fingers come down o.r px either side of the place (o.x, o.y) (px from the middle of the picture,
   * y down: on a wide window a disc, a ball and a rosette have theirs beside the controls and not in the middle of the pane, since his notes of
   * Sun 13 to Tue 15 Dec 2026, "I don't want it to be intersecting the dialogue box") and go round it at o.w rad a ms, counter-clockwise as the screen shows it, for o.ms (220) in real time.
   * o.pivot: the first stays at the place and the second goes round it at 2 o.r. o.grow: px a ms more between each
   * and the place; o.vx, o.vy: both slide as well, px a ms. They stand still for o.rest, and lift, the second first,
   * o.gap ms apart. The picture is then followed until it stands. o.then: a finger comes down on it 150 ms after the
   * lift, and goes up again. What comes back: A (how far the fingers turned), under and after (the picture's motion
   * under the hand and after it: ang, its angle counter-clockwise, and at, the place it left where it was, px from the
   * middle of the picture, y down; null where the chart is not read here), early (how fast it turned over the first
   * tenth of a second after the lift, rad a ms), ms, zoom, slid (how far the picture slid after the hand, its own
   * lengths), size (the picture's frame, px), middle (where its middle stands in that), caught (the angle turned when the finger came down), moves and taps
   * (what the drawing took), mid (a rosette's centre, from the middle of the picture, at the end). And of the zoom:
   * T (how long the fingers moved, ms), zoomUp (the zoom as they let go), zEarly (how fast the logarithm of the zoom
   * went on over the first tenth of a second after, a ms), zCaught (the zoom when the finger came down), held (on the
   * flat plane: how far the place of the pattern that was between the fingers as they let go is from there at the
   * end, px). grew: by how much the pattern is drawn larger, in logarithm, at the place of it that was between the fingers as
   * they came down, [under them, after them]: the zoom's own number, but in the half-plane, where a pinch from a catalogue's view goes along a
   * line of the surface and the chart keeps its size (his note of Tue 15 Dec 2026, 17:33).
   */
  const hand = (pg, o = {}) => pg.evaluate(async (o) => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect(), pv = window.orbiflow.paintView(), cx = r.left + pv.cx, cy = r.top + pv.cy;
    const el = document.elementFromPoint(cx, cy), fr = () => new Promise((res) => requestAnimationFrame(() => res(0))), wait = (ms) => new Promise((res) => setTimeout(res, ms));
    const ev = (type, id, q) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 51, clientX: cx + q[0], clientY: cy + q[1], bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
    const at = (t) => {
      const a = o.w * t, rr = o.r + (o.grow || 0) * t, sx = (o.vx || 0) * t, sy = (o.vy || 0) * t, px = (o.x || 0) + sx, py = (o.y || 0) + sy;
      return o.pivot ? [[px, py], [px + 2 * rr * Math.cos(a), py - 2 * rr * Math.sin(a)]] : [[px - rr * Math.cos(a), py + rr * Math.sin(a)], [px + rr * Math.cos(a), py - rr * Math.sin(a)]];
    };
    const st0 = window.orbiflow.state(), kind = st0.kind;
    const pose = () => (kind === 'H' ? window.orbiflow.gone() : window.orbiflow.model().st.view.slice(0, 9));
    const mul3 = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return C; };
    const inv = (A) => (kind === 'E' ? [A[0], A[3], -(A[0] * A[2] + A[3] * A[5]), A[1], A[4], -(A[1] * A[2] + A[4] * A[5]), 0, 0, 1]
      : kind === 'S' ? [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]
        : [A[0], A[3], -A[6], A[1], A[4], -A[7], -A[2], -A[5], A[8]]);
    /** The motion that takes pose A to pose B: its angle, and the place it leaves where it is. */
    const motion = (A, B) => {
      const M = mul3(B, inv(A));
      if (kind === 'E') {
        const ang = Math.atan2(M[3], M[0]), co = M[0], si = M[3], det = 2 * (1 - co);
        if (det < 1e-12) return { ang, at: null };
        const fx = ((1 - co) * M[2] - si * M[5]) / det, fy = (si * M[2] + (1 - co) * M[5]) / det;
        return { ang, at: [fx * pv.scaleE, -fy * pv.scaleE] };
      }
      const cos = Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2)), abs = Math.acos(cos), sgn = M[3] - M[1] < 0 ? -1 : 1;
      if (abs < 1e-9) return { ang: 0, at: null };
      if (kind === 'S') return { ang: sgn * abs, at: null };
      // (the hyperbolic plane: the point the turn is about is the vector the motion leaves where it is; in the disc it is drawn at z = (x, y) / (1 + t))
      const a = [M[0] - 1, M[1], M[2]], b = [M[3], M[4] - 1, M[5]];
      let p = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const n = Math.sqrt(Math.abs(p[2] * p[2] - p[0] * p[0] - p[1] * p[1])) * (p[2] < 0 ? -1 : 1);
      p = p.map((v) => v / n);
      const disc = !st0.chart || st0.chart === 'disc';
      return { ang: sgn * abs, at: disc && Number.isFinite(p[2]) ? [(p[0] / (1 + p[2])) * 2 * pv.originScale, (-p[1] / (1 + p[2])) * 2 * pv.originScale] : null };
    };
    const ink0 = window.orbiflow.disc.painted(), P0 = pose();
    const by = (A, p) => [0, 3, 6].map((i) => A[i] * p[0] + A[i + 1] * p[1] + A[i + 2] * p[2]), place = kind === 'E' ? null : by(inv(P0), window.orbiflow.disc.toPoint(pv.cx + (o.x || 0), pv.cy + (o.y || 0)).p);
    const sizeNow = () => { const v = window.orbiflow.paintView(); return place ? v.scaleAt(by(pose(), place)) : v.scaleE; }, sizes = [sizeNow()];
    ev('pointerdown', 51, at(0)[0]); ev('pointerdown', 52, at(0)[1]);
    const t0 = performance.now();
    let t = 0;
    for (;;) { await fr(); t = performance.now() - t0; const q = at(t); ev('pointermove', 51, q[0]); ev('pointermove', 52, q[1]); if (t >= (o.ms || 220)) break; }
    if (o.rest) await wait(o.rest);
    const q = at(t);
    ev('pointerup', 52, q[1]);
    if (o.gap) await wait(o.gap);
    ev('pointerup', 51, q[0]);
    const P1 = pose(), tripUp = window.orbiflow.trip(), tUp = performance.now(), zoomUp = window.orbiflow.state().zoom;
    sizes.push(sizeNow());
    // (the place of the flat pattern, in its own coordinates, that is under a place of the screen)
    const spot = (x, y) => { if (kind !== 'E') return null; const w = window.orbiflow.disc.toPoint(pv.cx + x, pv.cy + y); if (!w) return null; const I = inv(pose()); return [I[0] * w.z[0] + I[1] * w.z[1] + I[2], I[3] * w.z[0] + I[4] * w.z[1] + I[5]]; };
    const between = [(q[0][0] + q[1][0]) / 2, (q[0][1] + q[1][1]) / 2], spot0 = spot(between[0], between[1]);
    let early = null, caught = null, zEarly = null, zCaught = null;
    for (let i = 0; i < 2400 && (window.orbiflow.state().moving || i < 8); i++) {
      await fr();
      const dt = performance.now() - tUp;
      if (early === null && dt >= 100) early = motion(P1, pose()).ang / dt;
      if (zEarly === null && dt >= 100) zEarly = Math.log(window.orbiflow.state().zoom / zoomUp) / dt;
      if (o.then && caught === null && dt >= 150) {
        caught = motion(P1, pose()).ang; zCaught = window.orbiflow.state().zoom;
        ev('pointerdown', 53, [0, 40]);
        await wait(60);
        ev('pointerup', 53, [0, 40]);
      }
    }
    const P2 = pose(), ink1 = window.orbiflow.disc.painted(), V = window.orbiflow.model().st.view, cc = 3.2;
    const spot1 = spot(between[0], between[1]);
    sizes.push(sizeNow());
    return {
      T: t, zoomUp, zEarly: zEarly || 0, zCaught, held: spot0 && spot1 ? Math.hypot(spot1[0] - spot0[0], spot1[1] - spot0[1]) * window.orbiflow.paintView().scaleE : null,
      A: o.w * t, under: motion(P0, P1), after: motion(P1, P2), early: early || 0, ms: Math.round(performance.now() - tUp), zoom: window.orbiflow.state().zoom, kind,
      slid: window.orbiflow.trip() - tripUp, size: [r.width, r.height], middle: [pv.cx, pv.cy], grew: [Math.log(sizes[1] / sizes[0]), Math.log(sizes[2] / sizes[1])], caught, moves: ink1.moves - ink0.moves, taps: ink1.taps - ink0.taps,
      mid: kind === 'E' && V ? Math.hypot(V[0] * cc + V[1] * cc + V[2], V[3] * cc + V[4] * cc + V[5]) : null,
    };
  }, o);
  /** How far the furthest corner of the frame is from the place (x, y) of the picture, px. */
  const reach = (r, x = 0, y = 0) => { const [W, H] = r.size, px = r.middle[0] + x, py = r.middle[1] + y; return Math.max(Math.hypot(px, py), Math.hypot(W - px, py), Math.hypot(px, H - py), Math.hypot(W - px, H - py)); };
  /** How far a turn that begins at w goes about the place (x, y) of the picture: until no place in the frame moves faster than RUN_END. */
  const due = (r, w = W0, x = 0, y = 0) => TAU * (Math.abs(w) - END / reach(r, x, y));
  const pc = (x) => `${(100 * x).toFixed(1)}%`;
  const off = (r, x = 0, y = 0) => (r.after.at ? Math.hypot(r.after.at[0] - x, r.after.at[1] - y) : NaN);
  const opened = async (hash, ctxOpts = pad) => {
    const { ctx, page } = await open(ctxOpts, hash, true, true);
    await rest(page);
    return { ctx, page };
  };
  const again = async (pg) => { await pg.evaluate(() => document.getElementById('reset2').click()); await rest(pg); };

  // -- the flat plane, where the angle and the place are read off the view
  {
    const { ctx, page: F } = await opened('k=2222&print=jets');
    const a = await hand(F, { r: 70, w: W0 }); await again(F);
    const want = due(a);
    ok(Math.abs(a.under.ang / a.A - 1) < 0.02 && Math.abs(a.after.ang / want - 1) < 0.05 && a.ms > 900 && a.ms < 6000 && a.zoom === 1 && a.taps === 0,
      '2222 in the Jets: two fingers go round the middle of the picture and let go, and the picture turns on, the way they went: as far as a turn of that speed goes while it slows as a slide\'s run does',
      `(the fingers turned ${a.A.toFixed(3)} rad, the picture ${a.under.ang.toFixed(3)} under them and ${a.after.ang.toFixed(3)} after; a turn from ${(1000 * W0).toFixed(1)} rad a second is ${want.toFixed(3)}: ${pc(a.after.ang / want - 1)} off; ${a.ms} ms)`);
    ok(off(a) < 3 && a.slid < 0.02, 'it turns about the point between the fingers: that place of the picture stays where it is, and nothing slides', `(the place the run left where it was: ${off(a).toFixed(2)} px from it; slid ${a.slid.toExponential(1)})`);
    ok(a.early / W0 > 0.5 && a.early / W0 < 1.02, 'it goes on at once, at the speed it had under the hand, and slows from there', `(over the first tenth of a second and more: ${(a.early / W0).toFixed(2)} of the hand's speed)`);
    const b = await hand(F, { r: 70, w: -W0 }); await again(F);
    ok(Math.abs(b.after.ang / -want - 1) < 0.05 && b.under.ang < 0 && off(b) < 3, 'the other way round, the same', `(${b.after.ang.toFixed(3)} after the hand; ${pc(b.after.ang / -want - 1)} off)`);
    const c = await hand(F, { r: 60, w: W0, x: 90, y: -60 }); await again(F);
    const wantC = due(c, W0, 90, -60);
    ok(Math.abs(c.after.ang / wantC - 1) < 0.05 && off(c, 90, -60) < 3 && off(c) > 80, 'fingers that turn about a place off the middle leave the picture turning about that place',
      `(${c.after.ang.toFixed(3)} after the hand, ${pc(c.after.ang / wantC - 1)} off; about a place ${off(c, 90, -60).toFixed(2)} px from the fingers' and ${off(c).toFixed(0)} px from the middle)`);
    const p = await hand(F, { r: 55, w: W0, x: -80, y: 30, pivot: true }); await again(F);
    const wantP = due(p, W0, -80, 30);
    ok(Math.abs(p.after.ang / wantP - 1) < 0.05 && off(p, -80, 30) < 4 && p.slid < 0.05, 'one finger goes round another that stays: the picture turns on about the finger that stayed, where it stood still under the hand, and not about the point between them, 55 px from it',
      `(${p.after.ang.toFixed(3)} after the hand, ${pc(p.after.ang / wantP - 1)} off; about a place ${off(p, -80, 30).toFixed(2)} px from the finger that stayed)`);
    const g1 = await hand(F, { r: 70, w: W0, gap: 30 }); await again(F);
    const g2 = await hand(F, { r: 70, w: W0, gap: 300 }); await again(F);
    const g3 = await hand(F, { r: 70, w: W0, rest: 200 }); await again(F);
    ok(Math.abs(g1.after.ang / want - 1) < 0.05 && Math.abs(g2.after.ang) < 1e-9 && Math.abs(g3.after.ang) < 1e-9 && g2.under.ang > 0.5 && g3.under.ang > 0.5,
      'the two lift one a moment after the other (30 ms): the same turn. One stands still 300 ms after the other has gone, or the two rest 200 ms before they go: nothing turns on',
      `(${g1.after.ang.toFixed(3)}; ${g2.after.ang.toExponential(1)} and ${g3.after.ang.toExponential(1)} after the hand)`);
    // (the least speed is the faster finger's, round the place: 0.08 px a ms. At 70 px, 0.0016 rad a ms is 0.112 and 0.0008 is 0.056)
    const s1 = await hand(F, { r: 70, w: 0.0016 }); await again(F);
    const s2 = await hand(F, { r: 70, w: 0.0008 }); await again(F);
    ok(Math.abs(s1.after.ang / due(s1, 0.0016) - 1) < 0.1 && Math.abs(s2.after.ang) < 1e-9, 'slow fingers: a short turn from fingers that go 0.11 px a ms round the place, none from 0.056 (a run\'s least is 0.08)', `(${s1.after.ang.toFixed(3)}, where ${due(s1, 0.0016).toFixed(3)} is due; ${s2.after.ang.toExponential(1)})`);
    // -- his note of Sun 6 Dec 2026, 16:09: fingers that let go while they part or close
    const ZTAU = 250, ZMAX = Math.LN2 / ZTAU;                               // (release.js: ZOOM_RUN_TAU, ZOOM_RUN_MAX)
    /** The rate the fingers of `hand` part at as they let go: of the logarithm of how far apart they are, over their last 90 ms. */
    const rate = (o, r) => Math.log((o.r + o.grow * r.T) / (o.r + o.grow * (r.T - 90))) / 90;
    /** How far a zoom that begins at the rate z goes on (the logarithm of it) about the place (x, y) of the picture: until no place in the frame moves faster than RUN_END. */
    const dueZ = (r, z, x = 0, y = 0) => Math.sign(z) * ZTAU * (Math.min(Math.abs(z), ZMAX) - END / reach(r, x, y));
    const grew = (r) => Math.log(r.zoom / r.zoomUp);
    const zoomTo = async (pg, z) => { await pg.evaluate((z) => window.orbiflow.setZoom(z), z); await rest(pg); };
    const oOut = { r: 50, w: 0, grow: 0.15 };
    const zo = await hand(F, oOut); await again(F);
    const wantO = dueZ(zo, rate(oOut, zo));
    ok(zo.zoomUp > 1.5 && Math.abs(grew(zo) / wantO - 1) < 0.08 && Math.abs(zo.after.ang) < 1e-9 && zo.ms > 400 && zo.ms < 4000 && zo.taps === 0,
      '2222 in the Jets: two fingers part about the middle of the picture and let go, and the picture goes on growing: as far as a zoom of that rate goes while it falls off by a quarter of a second; nothing turns',
      `(under the fingers the picture grew to ${zo.zoomUp.toFixed(3)} of its size; after them to ${zo.zoom.toFixed(3)}, by ${Math.exp(grew(zo)).toFixed(3)}, where a zoom from ${(1000 * rate(oOut, zo)).toFixed(2)} a second is due ${Math.exp(wantO).toFixed(3)}: ${pc(grew(zo) / wantO - 1)} off in the logarithm; ${zo.ms} ms)`);
    ok(zo.zEarly / rate(oOut, zo) > 0.5 && zo.zEarly / rate(oOut, zo) < 1.02 && zo.held !== null && zo.held < 1.5, 'it goes on at once, at the rate it had under the hand, and slows from there; the place between the fingers stays where it is',
      `(over the first tenth of a second and more: ${(zo.zEarly / rate(oOut, zo)).toFixed(2)} of the hand's rate; the place of the pattern between the fingers ${zo.held === null ? '?' : zo.held.toFixed(2)} px from where it was)`);
    const oOff = { r: 50, w: 0, grow: 0.15, x: 130, y: -80 };
    const zf = await hand(F, oOff); await again(F);
    const wantF = dueZ(zf, rate(oOff, zf), 130, -80);
    ok(Math.abs(grew(zf) / wantF - 1) < 0.08 && zf.held !== null && zf.held < 1.5 && zf.slid > 0.05, 'fingers that part about a place off the middle leave the picture growing about that place: the pattern there stays where it is, and the middle of the picture goes by',
      `(grew by ${Math.exp(grew(zf)).toFixed(3)} after the hand, ${pc(grew(zf) / wantF - 1)} off; the place of the pattern between the fingers ${zf.held === null ? '?' : zf.held.toFixed(2)} px from where it was; the middle slid ${zf.slid.toFixed(3)})`);
    await zoomTo(F, 3);
    const oIn = { r: 120, w: 0, grow: -0.2 };
    const zi = await hand(F, oIn); await again(F);
    const wantI = dueZ(zi, rate(oIn, zi));
    ok(zi.zoomUp < 2.2 && grew(zi) < 0 && Math.abs(grew(zi) / wantI - 1) < 0.08 && Math.abs(zi.after.ang) < 1e-9, 'fingers that close and let go leave it shrinking on, the same',
      `(from 3 the picture shrank to ${zi.zoomUp.toFixed(3)} under the fingers, and to ${zi.zoom.toFixed(3)} after them: by ${Math.exp(grew(zi)).toFixed(3)}, where ${Math.exp(wantI).toFixed(3)} is due)`);
    // (a hard pinch: faster than a run may go, which doubles the picture at the most)
    const oHard = { r: 50, w: 0.0006, grow: 0.3 };
    const z = await hand(F, oHard); await again(F);
    ok(z.zoomUp > 1.3 && rate(oHard, z) > ZMAX && Math.abs(grew(z) / dueZ(z, ZMAX) - 1) < 0.08 && z.zoom < 2 * z.zoomUp && Math.abs(z.after.ang) < 1e-9,
      'a hard pinch with a little turn in it: the picture grows on by less than twice, the most a run makes of it, and does not turn on (the little turn was the hand\'s unsteadiness)', `(zoom ${z.zoomUp.toFixed(2)} under the fingers, ${z.zoom.toFixed(2)} after: by ${Math.exp(grew(z)).toFixed(3)}; the fingers' rate ${(1000 * rate(oHard, z)).toFixed(2)} a second, a run's most ${(1000 * ZMAX).toFixed(2)}; ${z.after.ang.toExponential(1)} rad after the hand)`);
    // (the turn and the zoom together: "rotate and zoom out. When I release the fingers, it'll ... continue rotating and zooming out for a bit")
    await zoomTo(F, 2.5);
    const oBoth = { r: 110, w: 0.0025, grow: -0.15 };
    const zb = await hand(F, oBoth); await again(F);
    const wantBz = dueZ(zb, rate(oBoth, zb)), wantBa = due(zb, 0.0025);
    ok(grew(zb) < 0 && Math.abs(grew(zb) / wantBz - 1) < 0.1 && Math.abs(zb.after.ang / wantBa - 1) < 0.06 && zb.under.ang > 0.4 && zb.zoomUp < 2,
      'fingers that turn and close at once, and let go: the picture goes on turning and shrinking, each as far as it goes by itself',
      `(under the fingers it turned ${zb.under.ang.toFixed(3)} rad and shrank to ${zb.zoomUp.toFixed(3)}; after them it turned ${zb.after.ang.toFixed(3)} more, where ${wantBa.toFixed(3)} is due, and shrank by ${Math.exp(grew(zb)).toFixed(3)}, where ${Math.exp(wantBz).toFixed(3)} is due)`);
    // (a turn with a little zoom in it leaves the turn alone, as before)
    const zt = await hand(F, { r: 70, w: W0, grow: 0.03 }); await again(F);
    ok(Math.abs(zt.after.ang / due(zt) - 1) < 0.06 && Math.abs(grew(zt)) < 1e-9, 'a turn with a little zoom in it leaves the turn, and the picture keeps the size the fingers left it', `(${zt.after.ang.toFixed(3)} rad after the hand; the zoom ${zt.zoomUp.toFixed(4)} as they let go and ${zt.zoom.toFixed(4)} at the end)`);
    // (rest, slowness, a finger that stays)
    const zr = await hand(F, { r: 50, w: 0, grow: 0.15, rest: 200 }); await again(F);
    const zg = await hand(F, { r: 50, w: 0, grow: 0.15, gap: 300 }); await again(F);
    const oSlow = { r: 60, w: 0, grow: 0.05 }, oSome = { r: 60, w: 0, grow: 0.1 };
    const zs = await hand(F, oSlow); await again(F);
    const zm = await hand(F, oSome); await again(F);
    ok(Math.abs(grew(zr)) < 1e-9 && Math.abs(grew(zg)) < 1e-9 && zr.zoomUp > 1.5 && Math.abs(grew(zs)) < 1e-9 && Math.abs(grew(zm) / dueZ(zm, rate(oSome, zm)) - 1) < 0.12,
      'the two rest 200 ms before they go, or one stands still 300 ms after the other has gone: the picture keeps its size. Slow fingers: a short zoom from fingers that part at 0.1 px a ms each, none from 0.05 (a run\'s least is 0.08)',
      `(after a rest: by ${Math.exp(grew(zr)).toFixed(4)}; a finger that stayed: ${Math.exp(grew(zg)).toFixed(4)}; at 0.05: ${Math.exp(grew(zs)).toFixed(4)}; at 0.1: ${Math.exp(grew(zm)).toFixed(4)}, where ${Math.exp(dueZ(zm, rate(oSome, zm))).toFixed(4)} is due)`);
    const zk = await hand(F, { ...oOut, then: true }); await again(F);
    ok(zk.zCaught !== null && zk.zCaught > zk.zoomUp * 1.02 && grew(zk) < 0.8 * wantO && zk.ms < 1200, 'a finger that comes down on the growing picture stops it', zk.zCaught === null ? '(it was not growing)' : `(grown by ${(zk.zCaught / zk.zoomUp).toFixed(3)} when it came down, by ${Math.exp(grew(zk)).toFixed(3)} in all, where ${Math.exp(wantO).toFixed(3)} was due; ${zk.ms} ms)`);
    // (where the picture is as large as it gets the run is over)
    await zoomTo(F, 7.6);
    const zx = await hand(F, oOut); await again(F);
    ok(zx.zoomUp === 8 && zx.zoom === 8 && zx.zEarly === 0 && zx.ms < zo.ms - 200, 'at its largest the picture stays as it is, and nothing runs on: the page is at rest sooner than after a zoom that ran', `(zoom ${zx.zoomUp} as the fingers let go and ${zx.zoom} at the end; at rest after ${zx.ms} ms, where the zoom that ran took ${zo.ms})`);
    const v = await hand(F, { r: 60, w: 0.0005, vx: 0.54 }); await again(F);
    const slideDue = (TAU * (0.54 - END)) / (await F.evaluate(() => window.orbiflow.paintView().scaleE));
    ok(Math.abs(v.slid / slideDue - 1) < 0.05 && Math.abs(v.after.ang) < 1e-9, 'a slide with a little turn in it leaves a slide\'s run, straight on', `(slid ${v.slid.toFixed(3)} after the hand, where ${slideDue.toFixed(3)} is due; turned ${v.after.ang.toExponential(1)})`);
    const k = await hand(F, { r: 70, w: W0, then: true }); await again(F);
    ok(k.caught !== null && k.caught > 0.1 * want && k.after.ang < 0.6 * want && k.ms < 1200, 'a finger that comes down on the turning picture stops it', k.caught === null ? '(it was not turning)' : `(${k.caught.toFixed(3)} rad gone when it came down, ${k.after.ang.toFixed(3)} in all; ${k.ms} ms)`);
    await inkTo(F, 'draw');
    const d = await hand(F, { r: 70, w: W0 }); await again(F);
    await inkTo(F, 'pan');
    ok(Math.abs(d.after.ang / want - 1) < 0.05 && d.moves === 0 && d.taps === 0, 'the drawing on, where two fingers are the hand that moves the picture: the same turn, and nothing is drawn by it', `(${d.after.ang.toFixed(3)} after the hand; ${d.moves} strokes)`);
    await ctx.close();
  }

  // -- the other pictures
  {
    const ZT = 250;                                                         // (ZOOM_RUN_TAU)
    const got = [];
    for (const [what, hash, place] of [
      ['3333 in the disc, the chainmail', 'k=3333&print=chain', true],
      ['3333 in the disc, the commas', 'k=3333&print=commas', true],
      ['3333 in the half-plane', 'k=3333&print=jets&chart=uhp', false],
      ['23∞, a cusp', 'k=23i&print=jets', true],
      ['532, a sphere', 'k=532&print=chain', false],
    ]) {
      const { ctx, page: T } = await opened(hash);
      const r = await hand(T, { r: 70, w: W0 });
      const gap = /print=commas/.test(hash) ? await T.evaluate(() => { const g = window.orbiflow.paneGap(); return g ? g.gap : null; }) : 0;
      got.push({ what, r, want: due(r), place, gap });
      await ctx.close();
    }
    ok(got.every((x) => Math.abs(x.r.under.ang / x.r.A - 1) < 0.03 && Math.abs(x.r.after.ang / x.want - 1) < 0.06 && x.r.ms > 900 && (!x.place || off(x.r) < 4) && x.gap !== null && x.gap < 1e-6),
      'on the hyperbolic plane in the disc and in the half-plane, at a cusp, and on a sphere the picture turns on as far; in the disc it turns about the point between the fingers; the commas the shared pane lays turn with it',
      `(${got.map((x) => `${x.what}: ${x.r.after.ang.toFixed(3)} after the hand, ${pc(x.r.after.ang / x.want - 1)} off${x.place ? `, about a place ${off(x.r).toFixed(2)} px from the fingers'` : ''}`).join('; ')})`);
    // (and the zoom that is let go, on each of them)
    const grown = [], oZ = { r: 50, w: 0, grow: 0.15 };
    for (const [what, hash] of [['3333 in the disc', 'k=3333&print=chain'], ['3333 in the half-plane', 'k=3333&print=jets&chart=uhp'], ['23∞', 'k=23i&print=jets'], ['532, a sphere', 'k=532&print=chain'], ['22∞, a frieze', 'k=22i&print=jets']]) {
      const { ctx, page: T } = await opened(hash);
      const r = await hand(T, oZ);
      grown.push({ what, r, by: r.grew[1], want: ZT * (Math.min(Math.log((oZ.r + oZ.grow * r.T) / (oZ.r + oZ.grow * (r.T - 90))) / 90, Math.LN2 / ZT) - END / reach(r)) });
      await ctx.close();
    }
    ok(grown.every((x) => x.r.grew[0] > Math.log(1.4) && Math.abs(x.by / x.want - 1) < 0.1 && x.r.ms > 300),
      'and a zoom that is let go: on the hyperbolic plane in the disc and in the half-plane, at a cusp, on a sphere and on a frieze the picture grows on as far',
      `(${grown.map((x) => `${x.what}: by ${Math.exp(x.r.grew[0]).toFixed(3)} under the hand and ${Math.exp(x.by).toFixed(3)} after it, where ${Math.exp(x.want).toFixed(3)} is due`).join('; ')})`);
    const { ctx: hc, page: H } = await opened('k=3333&print=chain');
    const p = await hand(H, { r: 45, w: W0, x: -70, y: 30, pivot: true });
    ok(Math.abs(p.after.ang / due(p, W0, -70, 30) - 1) < 0.06 && off(p, -70, 30) < 5, 'in the disc too a finger that goes round another leaves the picture turning about the one that stayed', `(${p.after.ang.toFixed(3)} after the hand; about a place ${off(p, -70, 30).toFixed(2)} px from that finger)`);
    await hc.close();
  }

  // -- a rosette is kept by its point (his note of Sun 6 Dec 2026, 16:00: "still have a rigid locking in the center,
  // but we can rotate around that point still"): two fingers that turn about each other off the middle turn it
  // about its point, by the share of their turn that is a turn about the point (their half-distance squared over
  // that and the squared distance of the place between them from the point: euclid-rosette.js, rosetteShare), and let go
  // it turns on about its point, at that share of the speed. (On the leash of that morning it turned about the
  // place between the fingers, and its centre went round with it; before that it turned about its centre, whole.)
  {
    const { ctx, page: R } = await opened('k=5.&print=jets');
    const share = (60 * 60) / (80 * 80 + 40 * 40 + 60 * 60);
    const r = await hand(R, { r: 60, w: W0, x: 80, y: -40 });
    const wantR = share * due(r, W0, 80, -40);
    ok(Math.abs(r.under.ang / (share * r.A) - 1) < 0.02 && Math.abs(r.after.ang / wantR - 1) < 0.06 && off(r) < 1 && r.mid !== null && r.mid < 1e-9 && r.zoom === 1,
      'a rosette (5•): two fingers that turn about each other off the middle turn it about its point, by the share of their turn that is a turn about that point, and let go it turns on about its point at that share; the point stays in the middle of the picture', `(the fingers turned ${r.A.toFixed(3)} rad, 60 px either side of a place 89 px from the point: a share of ${share.toFixed(3)}; the picture turned ${r.under.ang.toFixed(3)} under them and ${r.after.ang.toFixed(3)} after, where ${wantR.toFixed(3)} is due, about a place ${off(r).toFixed(2)} px from the middle; the point ${r.mid === null ? '?' : r.mid.toExponential(1)} from the middle)`);
    await R.evaluate(() => document.getElementById('reset2').click()); await rest(R);
    // (about the point itself: all of the turn, and the run whole)
    const c = await hand(R, { r: 70, w: W0 });
    ok(Math.abs(c.under.ang / c.A - 1) < 0.02 && Math.abs(c.after.ang / due(c) - 1) < 0.06 && c.mid < 1e-9, 'two fingers that turn about the point itself turn it as far as they turn, and it turns on as every other picture does', `(${c.under.ang.toFixed(3)} rad under fingers that turned ${c.A.toFixed(3)}, ${c.after.ang.toFixed(3)} after, where ${due(c).toFixed(3)} is due)`);
    await R.evaluate(() => document.getElementById('reset2').click()); await rest(R);
    // (a zoom that is let go off the middle: the rosette grows on about its point)
    const oR = { r: 50, w: 0, grow: 0.15, x: 90, y: -50 };
    const g = await hand(R, oR);
    const wantG = 250 * (Math.min(Math.log((oR.r + oR.grow * g.T) / (oR.r + oR.grow * (g.T - 90))) / 90, Math.LN2 / 250) - END / reach(g, 90, -50));
    ok(g.zoomUp > 1.4 && Math.abs(Math.log(g.zoom / g.zoomUp) / wantG - 1) < 0.1 && g.mid < 1e-9 && Math.abs(g.after.ang) < 1e-9,
      'two fingers that part off the middle and let go leave the rosette growing on about its point: the point stays in the middle', `(grew to ${g.zoomUp.toFixed(3)} under the fingers and by ${(g.zoom / g.zoomUp).toFixed(3)} after, where ${Math.exp(wantG).toFixed(3)} is due; the point ${g.mid.toExponential(1)} from the middle)`);
    await ctx.close();
  }

  // -- where motion is to be reduced nothing runs on
  {
    const { ctx, page: Q } = await opened('k=2222&print=jets', { ...pad, reducedMotion: 'reduce' });
    const q = await hand(Q, { r: 70, w: W0 });
    ok(Math.abs(q.under.ang / q.A - 1) < 0.02 && Math.abs(q.after.ang) < 1e-9, 'where motion is to be reduced the picture turns under the fingers and stays when they let go', `(${q.after.ang.toExponential(1)} rad after the hand)`);
    await Q.evaluate(() => document.getElementById('reset2').click()); await rest(Q);
    const qz = await hand(Q, { r: 50, w: 0, grow: 0.15 });
    ok(qz.zoomUp > 1.5 && qz.zoom === qz.zoomUp, 'and it grows under fingers that part, and keeps that size when they let go', `(zoom ${qz.zoomUp.toFixed(3)} as they let go, ${qz.zoom.toFixed(3)} at the end)`);
    await ctx.close();
  }
}, 10);
