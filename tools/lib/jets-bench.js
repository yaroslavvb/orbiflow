// The Jets by themselves: the fluid's engine with the print's own jets on it, in a page of its own, and nothing else of the
// app. It runs in the browser (tools/check.mjs serves it beside src/ and calls it from the page) and answers the two
// questions behind his note of Sun 13 Dec 2026, 08:16 ("I just loaded it on my phone and I can see ghosting"):
//
//   movingAgainstSharp   is a moving picture the mean, as light, of the sharp ones that go by while its shutter is open, and
//                        is that as long, and as soft at its ends, as the rule asks (src/exposure.js)?
//   copiesAlike          at rest on the sphere, is every copy of a jet like the next?
//
// and one of Fri 25 Dec 2026 (the pass over the full app for faults, Hub #570):
//
//   lightUnderWindow     are the jets of a zoomed ball as bright under its window of finer ink as they are without it?
//
// In the first two the ink is held still while the pictures are taken, so that they differ by the view alone. The glow is left out: it
// is laid over the picture after the shutter, by a pass of its own (src/fluid-bloom-gl.js).
import { createFluidGL } from '/src/fluid-gl.js';
import { buildFluidDomain, tcSigOf } from '/src/fluid-domain.js';
import { tcClear, tcParse, tcSet } from '/src/tc-store.js';
import { makeModel, parseSignature } from '/src/model.js';
import { buildJets, jetPackets, setJetLook, JET_ENGINE } from '/src/jets.js';
import { defaultRiemannView, euclidChartGeom, FLAT_BALL } from '/src/euclid-chart.js';
import { sphereChartGeom, sphereScaleAt, unprojectSphere } from '/src/sphere-chart.js';
import { isSphereDiscChart } from '/src/chart-kinds.js';
import { softEnd, radialTravelPx, zoomPivotHolds } from '/src/exposure.js';
import { psuMaxTravel } from '/src/vendor/motion/motion-60hz.js';
import { setFlags } from '/src/flags.js';
import { theLine } from '/src/card-line.js';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const byte = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const mul = (A, B) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j]); return o; };
const turnY = (a) => [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)];
const turnZ = (a) => [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1];
const slide = (r) => [Math.cosh(r), 0, Math.sinh(r), 0, 1, 0, Math.sinh(r), 0, Math.cosh(r)];
// (the page's loop tells the line to the card when a picture is given and when the next begins, and by that the first draws of what a view wants more, the ball's window among them, take their turn: src/card-line.js. Here nobody else does)
const beat = () => { theLine.pictureEnds(); return new Promise((r) => requestAnimationFrame(() => { theLine.pictureBegins(); r(); })); };
// how far two pictures are apart, in parts of white. Two sharp ones a step apart that are no further than BARE show nothing
const apart = (a, b) => { let q = 0; for (let i = 0; i < a.length; i++) q += (a[i] - b[i]) ** 2; return Math.sqrt(q / a.length); }, BARE = 0.005;
// (a view of the sphere that looks neither down an axis nor along a mirror)
const ASLANT = [1, 0, 0, 0, 0.8, -0.6, 0, 0.6, 0.8];

/** A surface's jets on a fluid of their own, as the page runs them, drawn at `size` css px; `flags` are set first (a path to compare). `sig`: its name, and after a | an assignment as an address says it: oo|c2.1.0.0.0. */
function jetsOn(sig, chart, zoom, { size: [W, H], dpr, dark, gpu, flags = null }) {
  const over = document.getElementById('over'), host = over.parentElement, ground = dark ? [19, 19, 23] : [243, 250, 248];
  host.style.width = W + 'px'; host.style.height = H + 'px'; document.body.style.background = `rgb(${ground})`;
  setFlags({ ...flags, 'fluid.bloom': false }); setJetLook('glow');
  const [name, law] = sig.split('|'), model = makeModel(parseSignature(name));
  tcClear(); if (law) tcSet({ ...tcParse(law), sig: tcSigOf(model) });
  const domain = buildFluidDomain(model), set = buildJets(model, domain), fluid = createFluidGL(over, { gpuClass: gpu });
  fluid.setVisible(true);
  fluid.setDomain(domain, { preserve: false, burst: false, chart });
  fluid.setTuning({ ...JET_ENGINE, multiscale: false, dyeOnly: false, seep: domain.rosette || domain.hasFunnel ? 0 : JET_ENGINE.seep });
  const subtype = /•/.test(sig) ? 'rosette' : /∞/.test(sig) ? 'frieze' : 'wallpaper', flat = domain.kind === 'E';
  const scaleE = flat ? euclidChartGeom(chart, W, H, { subtype, zoom }).scaleE || 0.2 * Math.min(W, H) * zoom : 0;
  let t = 0;
  const flow = (how = null) => { t += 1 / 60; for (const p of jetPackets(set, t, 1 / 60)) fluid.queueSplat(p); fluid.step(1 / 60, how); };
  const draw = (pose, more = null) => fluid.render({ W, H, dpr, dark, chart, subtype, zoom, scaleE, uhpAngle: 0, before: null, open: 0, exposed: 0, taps: 0, shutter: 0, movingTouch: false, motionAlpha: 0, ...pose, ...more });
  // the middle of the picture as it stands, over the page's ground where it is clear: its light, 0 to 1, three numbers a pixel.
  // `spot` moves the square off the middle, by so many of the chart's radii across and up (the rim of a sphere is at 1); it has `most` px a side at the most
  const gl = () => { const c = [...document.querySelectorAll('canvas')].filter((x) => x !== over && x.width > 8).find((x) => x.getContext('webgl2')); return c && c.getContext('webgl2'); };
  const read = (spot = null, maxCss = Infinity, most = 640) => {
    const g = gl(), FW = g.drawingBufferWidth, FH = g.drawingBufferHeight;
    const M = Math.floor(Math.min(most, 0.8 * Math.min(FW, FH), maxCss * Math.min(FW / W, FH / H))), px = new Uint8Array(4 * M * M), o = new Float32Array(3 * M * M);
    const far = spot ? 0.47 * Math.min(W, H) * zoom : 0, at = (n, k) => Math.max(0, Math.min(n - M, ((n - M) >> 1) + Math.round(spot ? spot[k] * far * (n / (k ? H : W)) : 0)));
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(at(FW, 0), at(FH, 1), M, M, g.RGBA, g.UNSIGNED_BYTE, px);
    for (let i = 0, j = 0; i < px.length; i += 4) { const a = 1 - px[i + 3] / 255; for (let c = 0; c < 3; c++) o[j++] = LIN[Math.min(255, Math.round(px[i + c] + a * ground[c]))]; }
    return o;
  };
  const close = () => { fluid.destroy?.(); for (const c of document.querySelectorAll('canvas')) if (c !== over) c.remove(); };
  return { fluid, domain, scaleE, subtype, flow, draw, read, gl, close };
}

/**
 * `views`: [signature, chart, 'drag' or 'turn', [css px a frame, …], zoom, spot]. For 'zoom' on the Riemann sphere or either
 * hyperbolic disc use signed percentages per frame instead (+15 moves from zoom / 1.15 to zoom). An optional seventh item
 * adds a horizontal slide in hyperbolic units per zoom step; on Riemann's sphere and the inverted plane, which it turns, in the picture's
 * radii (0.47 of the pane's shorter side at a zoom of 1). The eighth item sets the pivot relative to the final centre,
 * in final disc radii, Y down. A ninth, [x, y] in CSS px, Y down, is how far that pivot came in each step, as the point
 * between two fingers does: the step that ends u steps back was made about the pivot less u times that, and the sharp
 * pictures follow each step about its own. One row for each pace gives the passes the shutter took, its length
 * in steps beside the rule's, how much more light than the mean of 72 sharp pictures or more, and how far from that mean it is,
 * beside how far one sharp picture is (as parts of white, and as bytes as they are shown). A row whose sharp pictures are bare
 * ground has nothing to be measured against, and says so. `spot` reads a square off the middle (jetsOn, read): [1, 0] is a sphere's rim.
 * `o.beside`, a patch of flags, draws each of those frames a second way on the same fluid: the row then says, as `beside`, what
 * that one is against the same sharp pictures. (Two calls would grow two fluids, and compare the ways with the fluids' difference.)
 */
export async function movingAgainstSharp(o) {
  const { size: [W, H], touch } = o, R = 0.47 * Math.min(W, H), out = [], kept = [];
  for (const [sig, chart, way, paces, zoom = 1, spot = null, pan = 0, pivot = null, drift = null] of o.views) {
    const J = jetsOn(sig, chart, zoom, o), K = J.domain.kind, ball = chart === 'riemann' || chart === 'inverted', flat = K === 'E' && !ball, V0 = ball ? defaultRiemannView(J.subtype, chart) : null;
    // (the finer window of a hyperbolic picture is left out: it leaves in a fast drag, by a fade, and each sharp picture would have it laid anew at its own place, 150 times with no step of the flow between. Its ink lost 8 parts in a hundred of
    //  its light so by the reading of Thu 31 Dec 2026, which sharpens nothing, and gained 6 by the one before, which sharpened it every time. In the page a step comes between, and under a slow hand it keeps its light: Sat 2 Jan 2027)
    if (K === 'H') setFlags({ 'fluid.hypZoom': false });
    // (the inverted plane is what lies round infinity on a ball so many times as large)
    const wide = chart === 'inverted' ? FLAT_BALL : 1;
    const zooming = way === 'zoom', warmPace = zooming ? paces[0] : 60;
    // At ±20% a step the smallest radius through two steps is R·zoom / 1.2². With the spot at most
    // 0.35 radii off axis the whole half-radius square stays inside it, clear of the moving rim.
    const read = () => J.read(spot, zooming ? 0.5 * R * zoom : Infinity);
    // The pivot of the step that ends k steps back, and the picture's centre u steps back: about a pivot that stands,
    // P + (C - P) x the factor; about one that came `drift` a step, each step about its own, from where the last left it.
    const pivotOf = (k) => [W / 2 + pivot[0] * R * zoom - (drift ? k * drift[0] : 0), H / 2 + pivot[1] * R * zoom - (drift ? k * drift[1] : 0)];
    const centreOf = (u, px) => {
      const z = Math.log1p(px / 100);
      let c = [W / 2, H / 2];
      for (let k = 0; k < u; k++) { const f = Math.exp(-Math.min(1, u - k) * z), P = pivotOf(k); c = [P[0] + (c[0] - P[0]) * f, P[1] + (c[1] - P[1]) * f]; }
      return c;
    };
    // The view u steps back from now. Each sharp frame is drawn at its own radius.
    const pose = (u, px) => {
      if (zooming && K === 'H') {
        const factor = Math.exp(-u * Math.log1p(px / 100));
        // Independently position each sharp disc about the fixed pointer.
        return {
          picToDom: { kind: 'H', M: slide(u * pan), flip: false },
          zooming: true, zoom: zoom * factor,
          ...(pivot && { cx: centreOf(u, px)[0], cy: centreOf(u, px)[1] }),
        };
      }
      if (zooming && K === 'S') {
        const factor = Math.exp(-u * Math.log1p(px / 100));
        const ang = u * pan;
        return {
          picToDom: { kind: 'S', view: mul(turnY(ang), ASLANT), peircePan: [chart === 'peirce' ? u * pan * 0.4 : 0, 0] },
          zooming: true, zoom: zoom * factor,
        };
      }
      if (K === 'H') return { picToDom: { kind: 'H', M: way === 'turn' ? turnZ((u * px) / (0.7 * R * zoom)) : slide(u * (chart === 'uhp' ? px / (0.5 * Math.min(W, H) * zoom) : 2 * Math.atanh(px / (R * zoom)))), flip: false } };
      if (K === 'S') return { picToDom: { kind: 'S', view: mul(turnY((-u * px) / (R * zoom)), ASLANT), peircePan: [0, 0] } };
      const mid = J.domain.rosette ? J.domain.rosette.cell / 2 : 0;
      if (zooming) {
        const factor = Math.exp(-u * Math.log1p(px / 100));
        return {
          picToDom: { kind: 'E', Vi: [1, 0, mid, 0, 1, mid] },
          riemannView: pan ? mul(turnY((u * pan) / wide), V0) : V0,
          zooming: true, zoom: zoom * factor, scaleE: J.scaleE * factor,
          ...(pivot && { cx: centreOf(u, px)[0], cy: centreOf(u, px)[1] }),
        };
      }
      if (!flat) return { picToDom: { kind: 'E', Vi: [1, 0, mid, 0, 1, mid] }, riemannView: mul(turnY((-u * px) / (R * zoom * wide)), V0) };
      const a = way === 'turn' ? (u * px) / (0.35 * Math.min(W, H)) : 0;
      return { picToDom: { kind: 'E', Vi: [Math.cos(a), Math.sin(a), mid + (way === 'turn' ? 0 : (u * px) / J.scaleE), -Math.sin(a), Math.cos(a), mid] } };
    };
    const moving = (u, px) => {
      const now = pose(u, px), was = pose(u + 1, px);
      const before = { ...was.picToDom, riemannView: was.riemannView, travel: 0.05 };
      if (zooming) before.zoomLogDelta = Math.log(now.zoom / was.zoom);
      if (pivot && (K === 'H' || K === 'E')) {
        const P = pivotOf(u);
        before.zoomOffsetX = now.cx - P[0];
        before.zoomOffsetY = now.cy - P[1];
      }
      return J.draw(now, { before, zooming, open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: touch, motionAlpha: 1 });
    };
    // the jets run for a second and more, and the shutter's programs are linked over as many frames as that takes
    for (let i = 0; i < 80; i++) { J.flow(); J.draw(pose(0, 30), zooming ? { zooming: false } : null); if (i % 4 === 3) await beat(); }
    let st = null;
    for (let i = 0; i < 300; i++) { moving(0, warmPace); st = J.fluid.stats().flowTaps; if (i > 12 && st && (st.passes >= 2 || st.n1 > 8 || (zooming && i > 40))) break; await beat(); }
    for (const px of paces) {
      const name = `${sig} ${chart}${zoom === 1 ? '' : ' at ' + zoom}${spot ? ' off the middle by ' + spot.join(' ') : ''}, ${way} ${px}${zooming ? '%' : ' px'}${pan ? ' with slide ' + pan : ''}${pivot ? ' about ' + pivot.join(' ') : ''}${drift ? ', the pivot coming ' + drift.join(' ') + ' px a step' : ''}`;
      if (!st) { out.push({ name, why: 'no shutter' }); continue; }
      // (on a busy machine the first sharp picture can be late: a card that is still making its program draws none. And where no jet has come to the place yet they run on, until there is twice as much to see as a row may be judged by: by 0.6 of the
      //  radius on ∗× a step moved just over that much, and against the mean of the whole way it was just under, so the row was called bare every time)
      for (let i = 0; i < 300; i++) { J.draw(pose(0, px)); const here = read(); J.draw(pose(1, px)); if (apart(here, read()) > 2 * BARE) break; if (i > 60) J.flow(); await beat(); }
      moving(2, px); moving(1, px); moving(0, px); st = J.fluid.stats().flowTaps;
      if (!st) { out.push({ name, why: 'no shutter' }); continue; }
      // (72 sharp pictures, and in a faster stroke as many as leave two px between them: the mean is to have no copies of its own)
      const got = read(), soft = Math.max(0, (st.steps || 1) - 1), N = zooming || px <= 100 ? 72 : Math.ceil(px * (1 + soft) / 2), sum = new Float32Array(got.length);
      // (the sphere's fine window leaves in a fast drag, by a fade: the sharp pictures are taken without it too)
      const still = K === 'S' ? { motionAlpha: 1 } : null; let all = 0;
      for (let i = 0; i < N; i++) {
        const u = ((i + 0.5) / N) * (1 + soft), w = soft > 0 ? Math.max(0, Math.min(1, u / soft, (1 + soft - u) / soft)) : 1;
        J.draw(pose(u, px), still); const l = read(); all += w; for (let j = 0; j < sum.length; j++) sum[j] += w * l[j];
      }
      J.draw(pose(0, px), still); const sharp = read(); let a = 0, t = 0, e = 0, e0 = 0, s = 0, s0 = 0;
      for (let j = 0; j < sum.length; j++) {
        const want = sum[j] / all, v = byte(want); a += got[j]; t += want; e += (got[j] - want) ** 2; e0 += (sharp[j] - want) ** 2; s += (byte(got[j]) - v) ** 2; s0 += (byte(sharp[j]) - v) ** 2;
      }
      const n = sum.length, err = J.gl().getError(), bare = !(Math.sqrt(e0 / n) > BARE);
      // Equal zoom ratios can cover different distances in successive frames. The soft end is limited by the last step.
      const panTravel = pan ? (chart === 'klein' ? 2 : 1) * psuMaxTravel({ k: 0, br: pan / 2, bi: 0 }, 1) : 0;
      const zoomStep = (u) => {
        const radius = R * pose(u, px).zoom;
        if (K === 'S') {
          const Gs = sphereChartGeom(chart, W, H, pose(u, px).picToDom.peircePan, pose(u, px).zoom);
          const spScale = Gs.chartId === 0 ? radius : (Gs.chartId === 3 || Gs.chartId === 4 ? (Gs.originScale || 0.5 * radius) : Gs.S);
          const panPx = Gs.chartId === 2 ? Math.abs(pan * 0.4) * Gs.S : 0;
          return radialTravelPx(Math.log1p(px / 100), isSphereDiscChart(chart) ? radius : Infinity, W / 2, H / 2, W, H) + Math.abs(pan) * (Gs.originScale || spScale) + panPx;
        }
        const [x, y] = pivot || [0, 0];
        const corner = Math.hypot(W / 2 + Math.abs(x) * R * zoom, H / 2 + Math.abs(y) * R * zoom);
        const panPx = K === 'H' ? panTravel * radius : Math.abs(pan) * radius;
        return Math.abs(Math.log1p(px / 100)) * Math.min(radius * (wide + Math.hypot(x, y)), corner) + panPx;
      };
      const stepPx = zooming ? zoomStep(0) : st.stepPx || st.tentTravel || px;
      const row = { name, plan: [st.n0, st.n1, st.n2].filter((x) => x > 1).join(' x '), moments: st.total || 0, reads: st.reads || st.total || 0, passes: st.passes || 1, sheet: st.sheet || 0, steps: st.steps || 1, rule: drift && !zoomPivotHolds(drift[0], drift[1], Math.log1p(px / 100)) ? 1 : 1 + softEnd(stepPx, 2, zooming ? zoomStep(1) : Infinity, Math.min(W, H)),
        light: a / t - 1, off: Math.sqrt(e / n), sharp: Math.sqrt(e0 / n), seen: Math.sqrt(s / n), seenSharp: Math.sqrt(s0 / n), ...(err ? { why: 'WebGL error ' + err } : bare ? { why: 'the sharp pictures came out bare' } : null) };
      out.push(row); if (o.beside && !row.why) kept.push({ row, px, sum, all });
    }
    if (kept.length) {
      setFlags(o.beside);
      // (the other way's programs are made over as many frames as that takes)
      for (let i = 0; i < 24; i++) { moving(0, warmPace); await beat(); }
      for (const { row, px, sum, all } of kept) {
        moving(2, px); moving(1, px); moving(0, px);
        const sb = J.fluid.stats().flowTaps || {}, gb = read(); let a = 0, t = 0, e = 0;
        for (let j = 0; j < sum.length; j++) { const want = sum[j] / all; a += gb[j]; t += want; e += (gb[j] - want) ** 2; }
        row.beside = { moments: sb.total || 0, reads: sb.reads || sb.total || 0, passes: sb.passes || 1, sheet: sb.sheet || 0, steps: sb.steps || 1, light: a / t - 1, off: Math.sqrt(e / sum.length) };
      }
      kept.length = 0;
    }
    J.close();
  }
  return out;
}

/**
 * `views`: as movingAgainstSharp's. One row for each pace: what a moving frame costs the card, in ms, with its moments. A frame is
 * ended by reading one pixel back (Chrome's gl.finish() does not wait for the card), and the least and the middle of `frames` are given:
 * other work on the machine only ever makes a frame longer. The fluid stands still, so the frame is the picture's passes alone.
 */
export async function movingCost(o) {
  const { size: [W, H], touch, frames = 60 } = o, R = 0.47 * Math.min(W, H), out = [], one = new Uint8Array(4);
  for (const [sig, chart, , paces, zoom = 1] of o.views) {
    const J = jetsOn(sig, chart, zoom, o), V0 = defaultRiemannView(J.subtype), mid = J.domain.rosette ? J.domain.rosette.cell / 2 : 0;
    const pose = (u, px) => ({ picToDom: { kind: 'E', Vi: [1, 0, mid, 0, 1, mid] }, riemannView: mul(turnY((-u * px) / (R * zoom)), V0) });
    const moving = (u, px) => { const was = pose(u + 1, px); return J.draw(pose(u, px), px > 0 ? { before: { ...was.picToDom, riemannView: was.riemannView, travel: 0.05 }, open: 2, exposed: 1, taps: 8, shutter: 2, movingTouch: touch, motionAlpha: 1 } : null); };
    for (let i = 0; i < 80; i++) { J.flow(); J.draw(pose(0, 30)); if (i % 4 === 3) await beat(); }
    for (let i = 0; i < 300; i++) { moving(0, 60); const st = J.fluid.stats().flowTaps; if (i > 12 && st && (st.passes >= 2 || st.n1 > 8)) break; await beat(); }
    const g = J.gl(), dbg = g.getExtension('WEBGL_debug_renderer_info'), card = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?';
    const end = () => { g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, one); };
    for (const px of paces) {
      const ts = [];
      for (let i = 0; i < 8; i++) { moving(i % 5, px); end(); }
      for (let i = 0; i < frames; i++) { const t0 = performance.now(); moving(i % 5, px); end(); ts.push(performance.now() - t0); if (i % 10 === 9) await beat(); }
      ts.sort((a, b) => a - b); const st = (px > 0 && J.fluid.stats().flowTaps) || {};
      out.push({ px, ms: ts[0], mid: ts[ts.length >> 1], moments: st.total || 0, reads: st.reads || st.total || 0, plan: st.n2 > 1 ? `${st.n1} x ${st.n2}` : '', sheet: st.sheet || 0, w: g.drawingBufferWidth, h: g.drawingBufferHeight, card });
    }
    J.close();
  }
  return out;
}

/**
 * `views`: [signature, chart, zoom, how many px a side of the picture's middle are read (640)]. At rest the sphere's fine window lies over the whole sphere's picture, and a fast drag takes it
 * off. The same ink is drawn both ways, and the picture is shared out among the copies, each point to the copy of one fixed point that
 * it is nearest to. One row a view: how many copies it shows more than half of, and how much light the window gives each of them against
 * the whole sphere's picture: the least and the most, as parts of the middle one.
 */
export async function copiesAlike(o) {
  const { size: [W, H] } = o, out = [], STEP = 2, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (const [sig, chart, zoom = 1, most] of o.views) {
    const J = jetsOn(sig, chart, zoom, o), pose = { picToDom: { kind: 'S', view: ASLANT, peircePan: [0, 0] } };
    for (let i = 0; i < 100; i++) { J.flow(); J.draw(pose); if (i % 4 === 3) await beat(); }
    J.draw(pose); const fine = !!J.fluid.stats().sphereZoomActive, over = J.read(null, Infinity, most);
    J.draw(pose, { motionAlpha: 1 }); const under = J.read(null, Infinity, most);
    const g = J.gl(), FW = g.drawingBufferWidth, FH = g.drawingBufferHeight, M = Math.round(Math.sqrt(over.length / 3)), G = sphereChartGeom(chart, W, H, [0, 0], zoom);
    const row = (m, k) => [m[3 * k], m[3 * k + 1], m[3 * k + 2]], col = (m, k) => [m[k], m[3 + k], m[6 + k]], lum = (l, i) => 0.2126 * l[i] + 0.7152 * l[i + 1] + 0.0722 * l[i + 2];
    const mine = [0.31, 0.47, 0.8264], copies = J.domain.group.map((e) => ({ at: [0, 1, 2].map((k) => dot(row(e, k), mine)), over: 0, under: 0, area: 0 }));
    for (let j = 0; j < M; j += STEP) for (let i = 0; i < M; i += STEP) {
      const spot = unprojectSphere(G, ((((FW - M) >> 1) + i + 0.5) * W) / FW, H - ((((FH - M) >> 1) + j + 0.5) * H) / FH); if (!spot) continue;
      const p = spot.p, q = [0, 1, 2].map((k) => dot(col(ASLANT, k), p)), n = 3 * (j * M + i); let best = copies[0], near = -2;
      for (const c of copies) { const d = dot(c.at, q); if (d > near) { near = d; best = c; } }
      // (what part of the sphere a pixel is: the globe is seen straight on, and the other charts open by one scale both ways)
      best.area += ((STEP * W) / FW) ** 2 / (chart === 'globe' ? G.Rpx ** 2 * Math.max(0.02, p[2]) : sphereScaleAt(G, p) ** 2);
      best.over += lum(over, n); best.under += lum(under, n);
    }
    const seen = copies.filter((c) => c.area > (2 * Math.PI) / copies.length), gives = seen.map((c) => c.over / c.under).sort((a, b) => a - b), mid = gives[gives.length >> 1];
    out.push({ name: `${sig} ${chart}${zoom === 1 ? '' : ' at ' + zoom}`, fine, copies: copies.length, seen: seen.length, least: gives[0] / mid, most: gives[gives.length - 1] / mid, mid, err: g.getError() });
    J.close();
  }
  return out;
}

/**
 * `views`: [signature, chart, zoom, the class of the card]. The jets run on two fluids for as many frames each, one with the ball's window and one without: its ink
 * is the window's own there, and goes by the ball's flow. One row a view: the light of both (0 to 255, as it is shown), the mean of `moments` of
 * the jets' round from the frame `warm` on, and how much of the finest steps of light the window's picture has beside the other's.
 */
export async function lightUnderWindow(o) {
  const { warm = 300, moments = 12, gap = 24 } = o, out = [];
  for (const [sig, chart, zoom, gpu = o.gpu] of o.views) {
    const seen = {};
    for (const on of [true, false]) {
      // (a small picture is enough for the light, and is drawn in every third frame: what takes the time is the fluid. `seeding`: many steps are made at a
      //  time here, and a card that is late with them is none that is late on the page, where a zoomed ball is given less then)
      const J = jetsOn(sig, chart, zoom, { ...o, size: [900, 620], dpr: 1, gpu, flags: { ...o.flags, 'fluid.sphereZoom': on } }), pose = { picToDom: { kind: 'S', view: ASLANT, peircePan: [0, 0] } };
      let light = 0, step = 0, n = 0, open = 0;
      for (let i = 0; i < warm + moments * gap; i++) {
        J.flow({ seeding: true }); if (i % 3 === 0) J.draw(pose);
        if (i >= warm && (i - warm) % gap === 0) {
          const l = J.read(), M = Math.round(Math.sqrt(l.length / 3)), at = (k) => 0.2126 * byte(l[3 * k]) + 0.7152 * byte(l[3 * k + 1]) + 0.0722 * byte(l[3 * k + 2]);
          for (let y = 0; y < M; y += 2) for (let x = 0, was = at(y * M); x + 1 < M; x++) { const now = at(y * M + x + 1); light += now; step += Math.abs(now - was); n++; was = now; }
          open += J.fluid.stats().sphereZoomActive ? 1 : 0;
        }
        if (i % 4 === 3) await beat();
      }
      seen[on ? 'under' : 'without'] = { light: light / n, step: step / n, open: open / moments, err: J.gl().getError() };
      J.close();
    }
    const { under, without } = seen;
    out.push({ name: `${sig} ${chart} at ${zoom}, ${gpu}`, light: under.light, without: without.light, fine: under.step / without.step, open: [under.open, without.open], err: under.err || without.err });
  }
  return out;
}
