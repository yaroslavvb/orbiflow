import { section, ok } from '../harness.mjs';
import { steppedByHand } from '../helpers/stepped.mjs';
import { turnBy } from '../helpers/turn-by.mjs';

// His note of Mon 14 Dec 2026, 14:18 (n-1214-141808):
// "On the M5 Safari, the two-fingered rotation works, but there is no inertia. So update the Safari two-finger
// rotation on the trackpad so it has inertia, and in general the two-fingered functionality matches the iPad as
// close as possible."
// The page's clock stands until the check turns it, a sixtieth of a second a frame (tools/lib/frames.mjs). Until Sun 27 Dec 2026 the fingers went by the
// machine's: on a busy one the first picture after a release came 196 ms late, and what was to be caught 140 ms on had made two pictures of its way.
section('his note of Mon 14 Dec 2026, 14:18 (n-1214-141808): Safari two-finger trackpad twist and pinch release with iPad-matched inertia across Pattern and Surface', async () => {
  const DEG = Math.PI / 180, END = 0.02;                                    // (release.js: RUN_END, px a ms)
  /** What a turn, or a zoom in logarithm, that is let go at the rate v comes to: it falls to 1/e in `tau` ms, until no place of the picture, `reach` px about the fingers, goes faster than RUN_END. */
  const due = (v, tau, reach) => Math.sign(v) * tau * (Math.abs(v) - END / reach), TURN = 500, ZOOM = 250;   // (RUN_TAU, ZOOM_RUN_TAU)
  const near = (got, want, by = 0.02) => Math.abs(got / want - 1) < by;

  /**
   * Safari's gesturestart/gesturechange/gestureend over Pattern (`#c2`), a move a frame, at offset `(x, y)` px from the picture's own
   * middle (beside the controls on a wide window, since his notes of Sun 13 to Tue 15 Dec 2026). `w`: CW+ rad/ms; `z`: log-scale/ms;
   * `ms`: duration; `restMs`: hold before gestureend; `catchMs`: send a catching `gesturestart` this many ms after release.
   */
  const runPatternGesture = (pg, o = {}) => pg.evaluate(async (o) => {
    const S = window.__step, c = document.getElementById('c2'), r = c.getBoundingClientRect(), pv = window.orbiflow.paintView(), mx = pv.cx + (o.x || 0), my = pv.cy + (o.y || 0);
    const px = r.left + mx, py = r.top + my, reach = Math.max(...[[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => Math.hypot(i * r.width - mx, j * r.height - my)));
    const el = document.elementFromPoint(px, py) || c, fr = () => S.frame(), wait = async (ms) => { const t = S.now(); while (S.now() - t < ms) await S.frame(); };
    const st0 = window.orbiflow.state(), kind = st0.kind;
    const pose = () => (kind === 'H' ? window.orbiflow.gone() : window.orbiflow.model().st.view.slice(0, 9));
    const mul3 = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[3 * i + j] = A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]; return C; };
    const inv = (A) => (kind === 'E' ? [A[0], A[3], -(A[0] * A[2] + A[3] * A[5]), A[1], A[4], -(A[1] * A[2] + A[4] * A[5]), 0, 0, 1]
      : kind === 'S' ? [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]]
        : [A[0], A[3], -A[6], A[1], A[4], -A[7], -A[2], -A[5], A[8]]);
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
      const a = [M[0] - 1, M[1], M[2]], b = [M[3], M[4] - 1, M[5]];
      let p = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const n = Math.sqrt(Math.abs(p[2] * p[2] - p[0] * p[0] - p[1] * p[1])) * (p[2] < 0 ? -1 : 1);
      p = p.map((v) => v / n);
      const disc = !st0.chart || st0.chart === 'disc';
      return { ang: sgn * abs, at: disc && Number.isFinite(p[2]) ? [(p[0] / (1 + p[2])) * 2 * pv.originScale, (-p[1] / (1 + p[2])) * 2 * pv.originScale] : null };
    };
    const send = (type, rotation, scale) => {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(ev, { rotation, scale, clientX: px, clientY: py });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    // (how large the pattern is drawn at the place that is under the fingers: in the half-plane the zoom's own number goes by the rim, and is no measure of that)
    const P0 = pose(), by = (A, p) => [0, 3, 6].map((i) => A[i] * p[0] + A[i + 1] * p[1] + A[i + 2] * p[2]), place = kind === 'E' ? null : by(inv(P0), window.orbiflow.disc.toPoint(mx, my).p);
    const sizeNow = () => { const v = window.orbiflow.paintView(); return place ? v.scaleAt(by(pose(), place)) : v.scaleE; }, z0 = sizeNow();
    let taken = send('gesturestart', 0, 1) ? 1 : 0, sent = 1;
    const t0 = performance.now();
    let t = 0, lastRot = 0, lastScale = 1;
    for (;;) {
      await fr();
      t = performance.now() - t0;
      lastRot = ((o.w || 0) * t * 180) / Math.PI;
      lastScale = Math.exp((o.z || 0) * t);
      if (send('gesturechange', lastRot, lastScale)) taken++;
      sent++;
      if (t >= (o.ms || 200)) break;
    }
    if (o.restMs) await wait(o.restMs);
    if (send('gestureend', lastRot, lastScale)) taken++;
    sent++;
    const P1 = pose(), z1 = sizeNow(), tUp = performance.now();
    let caughtAng = null;
    for (let i = 0; i < 600 && (window.orbiflow.state().moving || i < 8); i++) {
      await fr();
      if (o.catchMs && caughtAng === null && performance.now() - tUp >= o.catchMs) {
        caughtAng = motion(P1, pose()).ang;
        send('gesturestart', 0, 1);
        await wait(40);
        send('gestureend', 0, 1);
      }
    }
    const P2 = pose(), z2 = sizeNow();
    return {
      taken, sent, reach,
      under: motion(P0, P1),
      after: motion(P1, P2),
      zUnder: z1 / z0,
      zAfter: z2 / z1,
      caughtAng,
    };
  }, o);

  // 1. His exact view (*732 Jets in Disc, paused): twist CW/CCW, off-center anchor, pinch, simultaneous twist+pinch, rest, catch
  {
    const { ctx, page: P } = await steppedByHand('k=*732&p=k0-k1-k2&c=&print=jets&tc=g1_c2.1.0_t2.1.0&v=0_2.6357349633_0.0929709595_1.9870271893&z=0.894&eye=-0.394_0.354_1_0.151&paused=1', 'laptop');

    const cw = await runPatternGesture(P, { w: 0.0035, ms: 200, x: 75, y: -55 });
    const wantCw = due(-0.0035, TURN, cw.reach);
    const anchorOff = cw.after.at ? Math.hypot(cw.after.at[0] - 75, cw.after.at[1] - (-55)) : 999;
    ok(cw.taken === cw.sent && near(cw.after.ang, wantCw) && anchorOff < 2.0 && Math.abs(cw.zAfter - 1) < 1e-4,
      '*732 Jets (his view): Safari two-finger CW twist releases with iPad-matched spin inertia about the off-center pointer',
      `(under ${cw.under.ang.toFixed(3)} rad, coast ${cw.after.ang.toFixed(3)} rad vs ${wantCw.toFixed(3)}, anchor ${anchorOff.toFixed(2)} px off)`);

    const ccw = await runPatternGesture(P, { w: -0.003, ms: 200 });
    const wantCcw = due(0.003, TURN, ccw.reach);
    ok(near(ccw.after.ang, wantCcw),
      '*732 Jets: CCW twist releases with matching counter-clockwise inertia',
      `(coast ${ccw.after.ang.toFixed(3)} rad vs ${wantCcw.toFixed(3)})`);

    const zm = await runPatternGesture(P, { z: 0.002, ms: 180 });
    const wantZm = due(0.002, ZOOM, zm.reach);
    ok(zm.zUnder > 1.25 && near(Math.log(zm.zAfter), wantZm) && Math.abs(zm.after.ang) < 1e-4,
      '*732 Jets: Safari two-finger pinch releases with iPad-matched zoom inertia (no spurious turn)',
      `(zoom under ${zm.zUnder.toFixed(3)}x, coast ${zm.zAfter.toFixed(3)}x vs ${Math.exp(wantZm).toFixed(3)}, turn ${zm.after.ang.toExponential(1)})`);

    const both = await runPatternGesture(P, { w: 0.0028, z: -0.0018, ms: 190 });
    const wantBoth = [due(-0.0028, TURN, both.reach), due(-0.0018, ZOOM, both.reach)];
    ok(near(both.after.ang, wantBoth[0]) && near(Math.log(both.zAfter), wantBoth[1]),
      '*732 Jets: simultaneous twist and pinch release with both spin and zoom inertia together',
      `(coast turn ${both.after.ang.toFixed(3)} rad vs ${wantBoth[0].toFixed(3)}, zoom ${both.zAfter.toFixed(3)}x vs ${Math.exp(wantBoth[1]).toFixed(3)})`);

    const rested = await runPatternGesture(P, { w: 0.0035, ms: 180, restMs: 120 });
    ok(Math.abs(rested.under.ang) > 0.4 && Math.abs(rested.after.ang) < 1e-4,
      '*732 Jets: resting fingers before gestureend stops cleanly with zero drift',
      `(under ${rested.under.ang.toFixed(3)} rad, after ${rested.after.ang.toExponential(1)} rad)`);

    const caught = await runPatternGesture(P, { w: 0.004, ms: 200, catchMs: 140 });
    ok(caught.caughtAng !== null && Math.abs(caught.caughtAng) > 0.25 && Math.abs(caught.after.ang - caught.caughtAng) < 0.01,
      '*732 Jets: a new gesturestart mid-coast catches and stops the spin immediately',
      `(caught at ${caught.caughtAng?.toFixed(3)} rad, ended at ${caught.after.ang.toFixed(3)} rad)`);

    await ctx.close();
  }

  // 2. Surface (#c3) on the same *732 view (opened with tab=surface so #c3 is active): roll inertia, pinch inertia, rest stop, and catch
  {
    const { ctx, page: P } = await steppedByHand('k=*732&p=k0-k1-k2&c=&print=jets&tc=g1_c2.1.0_t2.1.0&v=0_2.6357349633_0.0929709595_1.9870271893&z=0.894&eye=-0.394_0.354_1_0.151&paused=1&tab=surface', 'laptop');
    const runSurfaceGesture = (o = {}) => P.evaluate(async (o) => {
      const S = window.__step, c = document.getElementById('c3'), box = c.getBoundingClientRect(), reach = Math.hypot(box.width, box.height) / 2;
      const fr = () => S.frame(), wait = async (ms) => { const t = S.now(); while (S.now() - t < ms) await S.frame(); };
      const send = (type, rotation, scale) => {
        const e = new Event(type, { bubbles: true, cancelable: true });
        e.rotation = rotation; e.scale = scale;
        c.dispatchEvent(e);
        return e.defaultPrevented;
      };
      const qOf = () => [...window.orbiflow.stage.q, window.orbiflow.stage.view.zoom];
      const q0 = qOf();
      send('gesturestart', 0, 1);
      const t0 = performance.now();
      let t = 0, lastRot = 0, lastScale = 1;
      for (;;) {
        await fr();
        t = performance.now() - t0;
        lastRot = ((o.w || 0) * t * 180) / Math.PI;
        lastScale = Math.exp((o.z || 0) * t);
        send('gesturechange', lastRot, lastScale);
        if (t >= (o.ms || 200)) break;
      }
      if (o.restMs) await wait(o.restMs);
      send('gestureend', lastRot, lastScale);
      const q1 = qOf(), tUp = performance.now();
      let qCaught = null;
      for (let i = 0; i < 600; i++) {
        await fr();
        if (o.catchMs && !qCaught && performance.now() - tUp >= o.catchMs) {
          qCaught = qOf();
          send('gesturestart', 0, 1);
          await wait(40);
          send('gestureend', 0, 1);
        }
        const st = window.orbiflow.stage.loopState(performance.now());
        if (!st.animating && i > 6) break;
      }
      return { q0, q1, q2: qOf(), qCaught, reach };
    }, o);

    const sTwist = await runSurfaceGesture({ w: 0.0035, ms: 200 });
    const sUnder = -turnBy(sTwist.q0, sTwist.q1)[2], sAfter = -turnBy(sTwist.q1, sTwist.q2)[2];
    const sWant = due(0.0035, TURN, sTwist.reach);
    ok(sUnder > 0.4 && near(sAfter, sWant),
      'Surface (#c3): Safari two-finger twist releases with iPad-matched roll inertia',
      `(under ${(sUnder / DEG).toFixed(1)}°, coast ${(sAfter / DEG).toFixed(1)}° vs ${(sWant / DEG).toFixed(1)}°)`);

    const sPinch = await runSurfaceGesture({ z: 0.002, ms: 180 });
    const sWantZ = due(0.002, ZOOM, sPinch.reach);
    ok(sPinch.q1[4] / sPinch.q0[4] > 1.2 && near(Math.log(sPinch.q2[4] / sPinch.q1[4]), sWantZ),
      'Surface (#c3): Safari two-finger pinch releases with zoom inertia',
      `(zoom ${sPinch.q0[4].toFixed(3)} → ${sPinch.q1[4].toFixed(3)} → ${sPinch.q2[4].toFixed(3)}, where ${(sPinch.q1[4] * Math.exp(sWantZ)).toFixed(3)} is due)`);

    const sRest = await runSurfaceGesture({ w: 0.0035, ms: 180, restMs: 120 });
    const sRestAfter = Math.abs(turnBy(sRest.q1, sRest.q2)[2]);
    ok(sRestAfter < 0.08, 'Surface (#c3): resting before gestureend stops cleanly with no roll coast', `(after ${(sRestAfter / DEG).toFixed(2)}°)`);

    const sCatch = await runSurfaceGesture({ w: 0.004, ms: 200, catchMs: 140 });
    const sAtCatch = -turnBy(sCatch.q1, sCatch.qCaught)[2], sAtEnd = -turnBy(sCatch.q1, sCatch.q2)[2];
    ok(sAtCatch > 0.25 && Math.abs(sAtEnd - sAtCatch) < 0.01,
      'Surface (#c3): gesturestart catches active roll inertia immediately',
      `(caught at ${(sAtCatch / DEG).toFixed(1)}°, ended at ${(sAtEnd / DEG).toFixed(1)}°)`);

    await ctx.close();
  }

  // 3. Pattern chart & geometry sweep: Flat (2222), UHP (3333), Sphere (532), Frieze (*22i zoom-only)
  for (const [label, hash, expectSpin] of [
    ['2222 Plane', 'k=2222&print=chain', true],
    ['3333 UHP', 'k=3333&print=chain&chart=uhp', true],
    ['532 Globe', 'k=532&print=chain', true],
    ['*22i Frieze (zoom only)', 'k=*22i&print=chain&chart=plane', false],
  ]) {
    const { ctx, page: P } = await steppedByHand(hash, 'laptop');
    const res = await runPatternGesture(P, { w: 0.003, z: 0.0018, ms: 190 });
    const wantTurn = due(-0.003, TURN, res.reach), wantZoom = due(0.0018, ZOOM, res.reach);
    if (expectSpin) {
      ok(near(res.after.ang, wantTurn) && near(Math.log(res.zAfter), wantZoom), `${label}: twist and pinch both release with inertia`, `(coast turn ${res.after.ang.toFixed(3)} rad vs ${wantTurn.toFixed(3)}, zoom ${res.zAfter.toFixed(3)}x vs ${Math.exp(wantZoom).toFixed(3)})`);
    } else {
      ok(Math.abs(res.under.ang) < 1e-6 && Math.abs(res.after.ang) < 1e-6 && near(Math.log(res.zAfter), wantZoom),
        `${label}: pinch releases with zoom inertia while frieze stays upright (0 turn)`,
        `(turn ${res.after.ang.toExponential(1)}, zoom coast ${res.zAfter.toFixed(3)}x)`);
    }
    await ctx.close();
  }
}, 14);
