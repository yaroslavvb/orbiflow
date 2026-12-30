import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { section, browser, errors, ok, waitFrames, baseFor, rest } from '../harness.mjs';
import { SPHERE_CHART } from '../helpers/sphere-chart.mjs';

section('his note of Sat 12 Dec 2026, 17:31: dashed mirror and glide lines on the sphere are painted on S² and do not travel', async () => {
  const err0 = errors.length;
  const [ipad] = pickDevices('ipad-chrome');
  const [phone] = pickDevices('pixel-10');

  const installDashSpy = async (ctx) => {
    await ctx.addInitScript(() => {
      const OrigPath2D = window.Path2D;
      class TrackedPath2D extends OrigPath2D {
        constructor(...a) {
          super(...a);
          this.__subs = [];
          this.__cur = null;
        }
        moveTo(x, y) {
          super.moveTo(x, y);
          this.__cur = [[x, y]];
          this.__subs.push(this.__cur);
        }
        lineTo(x, y) {
          super.lineTo(x, y);
          if (!this.__cur) { this.__cur = [[x, y]]; this.__subs.push(this.__cur); }
          else this.__cur.push([x, y]);
        }
        closePath() {
          super.closePath();
          this.__cur = null;
        }
        // (while the picture moves the dashes are traced once, and each copy of the ball takes them by one call: src/sphere-dashes.js)
        addPath(path, m = {}) {
          super.addPath(path, m);
          const { a = 1, b = 0, c = 0, d = 1, e = 0, f = 0 } = m;
          for (const sub of path.__subs || []) this.__subs.push(sub.map(([x, y]) => [a * x + c * y + e, b * x + d * y + f]));
          this.__cur = null;
        }
      }
      window.Path2D = TrackedPath2D;
      window.__dashSpy = { on: false, nonEmptyDashCalls: [], strokes: [] };
      const proto = CanvasRenderingContext2D.prototype;
      const origSetLineDash = proto.setLineDash;
      const origStroke = proto.stroke;
      proto.setLineDash = function setLineDash(arr) {
        if (window.__dashSpy.on && arr && arr.length > 0) {
          const id = this.canvas ? this.canvas.id : '';
          if (!id || id === 'c2') window.__dashSpy.nonEmptyDashCalls.push({ id, dash: Array.from(arr) });
        }
        return origSetLineDash.call(this, arr);
      };
      proto.stroke = function stroke(path) {
        if (window.__dashSpy.on && path && path.__subs && path.__subs.length > 0) {
          const id = this.canvas ? this.canvas.id : '';
          const dash = Array.from(this.getLineDash() || []);
          const want = id === 'c2' || (id === '' && (this.lineCap === 'butt' || dash.length > 0));
          if (want) {
            const c2 = document.getElementById('c2');
            const rect = c2 ? c2.getBoundingClientRect() : null;
            const dpr = (c2 && rect && rect.width > 0) ? (c2.width / rect.width) : (window.devicePixelRatio || 1);
            const m = this.getTransform();
            const subs = path.__subs.map((s) => s.map(([x, y]) => [
              (m.a * x + m.c * y + m.e) / dpr,
              (m.b * x + m.d * y + m.f) / dpr,
            ]));
            const mdl = window.orbiflow && window.orbiflow.model ? window.orbiflow.model() : null;
            const st = window.orbiflow && window.orbiflow.state ? window.orbiflow.state() : null;
            window.__dashSpy.strokes.push({
              id,
              cap: this.lineCap,
              dash,
              subCount: subs.length,
              subs,
              W: rect ? rect.width : 0,
              H: rect ? rect.height : 0,
              zoom: st ? st.zoom : 1,
              chart: st ? st.chart : '',
              view: mdl && mdl.st && mdl.st.view ? mdl.st.view.slice() : null,
              at: window.orbiflow.paintView(),
            });
          }
        }
        return origStroke.apply(this, arguments);
      };
    });
  };

  const resetSpy = (page) => page.evaluate(() => {
    window.__dashSpy.nonEmptyDashCalls = [];
    window.__dashSpy.strokes = [];
    window.__dashSpy.on = true;
  });
  const readSpy = (page) => page.evaluate(() => {
    window.__dashSpy.on = false;
    return {
      nonEmptyDashCalls: window.__dashSpy.nonEmptyDashCalls.slice(),
      strokes: window.__dashSpy.strokes.slice(),
    };
  });

  const median = (arr) => {
    if (!arr.length) return NaN;
    const s = arr.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : 0.5 * (s[m - 1] + s[m]);
  };
  const bodyEndpointsFromGlobeStroke = (rec) => {
    // (where the page says that the ball stands: on a wide window that is beside the card of controls, and not the middle of #c2)
    const G = { ...SPHERE_CHART.sphereChartGeom('globe', rec.W, rec.H, null, rec.zoom || 1), cx: rec.at.cx, cy: rec.at.cy, Rpx: rec.at.Rpx };
    const V = rec.view;
    const Vt = [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];
    const pts = [], lensFront = [], lensLimb = [];
    for (const sub of rec.subs) {
      if (sub.length < 2) continue;
      const a = sub[0], b = sub[sub.length - 1];
      const lenPx = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ua = SPHERE_CHART.unprojectSphere(G, a[0], a[1]);
      const ub = SPHERE_CHART.unprojectSphere(G, b[0], b[1]);
      if (!ua || !ub) continue;
      const midZ = 0.5 * (ua.p[2] + ub.p[2]);
      if (midZ > 0.85) lensFront.push(lenPx);
      else if (midZ > 0.25 && midZ < 0.55) {
        const mx = 0.5 * (a[0] + b[0]) - G.cx, my = 0.5 * (a[1] + b[1]) - G.cy;
        const rl = Math.hypot(mx, my);
        if (rl > 1e-3 && lenPx > 1e-3) {
          const cosRad = Math.abs((b[0] - a[0]) * mx + (b[1] - a[1]) * my) / (lenPx * rl);
          if (cosRad > 0.75) lensLimb.push(lenPx);
        }
      }
      for (const u of [ua, ub]) {
        if (u.p[2] < 0.35) continue; // skip limb-clipped endpoints
        const p = u.p;
        pts.push([
          Vt[0] * p[0] + Vt[1] * p[1] + Vt[2] * p[2],
          Vt[3] * p[0] + Vt[4] * p[1] + Vt[5] * p[2],
          Vt[6] * p[0] + Vt[7] * p[1] + Vt[8] * p[2],
        ]);
      }
    }
    return { pts, lensFront, lensLimb };
  };
  // (of the points that face him in the second picture too: after a long throw most of the first picture's have gone round the limb)
  const medianNearestDrift = (ptsA, ptsB, viewB) => {
    const dists = [];
    for (const a of ptsA) {
      if (viewB[6] * a[0] + viewB[7] * a[1] + viewB[8] * a[2] < 0.4) continue;
      let best = Infinity;
      for (const b of ptsB) {
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        if (d < best) best = d;
      }
      dists.push(best);
    }
    return median(dists);
  };

  // 1. His exact view on iPad Chrome and Pixel 10: *532 Clocks on Globe under Play, plus drag & generator click
  const motionRes = [];
  for (const [label, device] of [['ipad-chrome', ipad], ['pixel-10', phone]]) {
    const ctxSpy = await browser.newContext({ ...contextOf(device), colorScheme: 'dark' });
    await installDashSpy(ctxSpy);
    const P = await ctxSpy.newPage();
    P.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
    P.on('pageerror', (e) => errors.push(e.message));
    await P.goto(baseFor({}) + '#k=*532&print=clocks&v=0.0010762_-0.948915_-0.1691789_0.2663413&eye=0.911_-0.206_1_0.686&play=1', { waitUntil: 'load' });
    await P.waitForFunction(() => window.orbiflow && window.orbiflow.state && window.orbiflow.play());
    await waitFrames(P, 3);
    await resetSpy(P);
    await waitFrames(P, 22);
    const playCap = await readSpy(P);
    await P.evaluate(() => window.orbiflow.goOn(false));
    await rest(P);

    const playStrokes = playCap.strokes.filter((s) => s.id === 'c2' && s.subCount > 20);
    const firstS = playStrokes[0], lastS = playStrokes[playStrokes.length - 1];
    const viewDiff = firstS && lastS
      ? firstS.view.reduce((m, v, i) => Math.max(m, Math.abs(v - lastS.view[i])), 0)
      : 0;
    const bFirst = firstS ? bodyEndpointsFromGlobeStroke(firstS) : null;
    const bLast = lastS ? bodyEndpointsFromGlobeStroke(lastS) : null;
    const playDrift = bFirst && bLast && bFirst.pts.length > 20 ? medianNearestDrift(bFirst.pts, bLast.pts, lastS.view) : 99;
    const frontMed = bFirst ? median(bFirst.lensFront) : NaN;
    const limbMed = bFirst ? median(bFirst.lensLimb) : NaN;
    const foreshortenOk = Number.isFinite(frontMed) && Number.isFinite(limbMed) && limbMed < 0.72 * frontMed;
    motionRes.push({
      label, mode: 'play',
      setLineDash: playCap.nonEmptyDashCalls.length,
      frames: playStrokes.length,
      viewDiff, playDrift, frontMed, limbMed, foreshortenOk,
      subCount: firstS ? firstS.subCount : 0,
    });

    if (device === ipad) {
      // Drag across the globe
      await resetSpy(P);
      const boxC2 = await P.locator('#c2').boundingBox();
      await P.mouse.move(boxC2.x + boxC2.width * 0.5, boxC2.y + boxC2.height * 0.5);
      await P.mouse.down();
      await P.mouse.move(boxC2.x + boxC2.width * 0.68, boxC2.y + boxC2.height * 0.42, { steps: 10 });
      await P.mouse.up();
      await waitFrames(P, 6);
      const dragCap = await readSpy(P);
      await rest(P);
      const dStrokes = dragCap.strokes.filter((s) => s.id === 'c2' && s.subCount > 20);
      const d0 = dStrokes[0], d1 = dStrokes[dStrokes.length - 1];
      const dDiff = d0 && d1 ? d0.view.reduce((m, v, i) => Math.max(m, Math.abs(v - d1.view[i])), 0) : 0;
      const dDrift = d0 && d1 ? medianNearestDrift(bodyEndpointsFromGlobeStroke(d0).pts, bodyEndpointsFromGlobeStroke(d1).pts, d1.view) : 99;
      motionRes.push({
        label, mode: 'drag',
        setLineDash: dragCap.nonEmptyDashCalls.length,
        frames: dStrokes.length,
        viewDiff: dDiff, playDrift: dDrift, foreshortenOk: true,
        subCount: d0 ? d0.subCount : 0,
      });

      // Generator click
      const genPt = await P.evaluate(() => {
        const r = document.getElementById('c2').getBoundingClientRect();
        const mk = window.orbiflow.marks();
        const raw = (mk && mk.big) || {};
        const list = Array.isArray(raw) ? raw : Object.values(raw);
        for (const b of list) {
          if (b && window.orbiflow.playable(b.x, b.y)) return [r.left + b.x, r.top + b.y];
        }
        return null;
      });
      await resetSpy(P);
      if (genPt) await P.mouse.click(genPt[0], genPt[1]);
      await waitFrames(P, 18);
      const genCap = await readSpy(P);
      await rest(P);
      const gStrokes = genCap.strokes.filter((s) => s.id === 'c2' && s.subCount > 20);
      const g0 = gStrokes[0], g1 = gStrokes[gStrokes.length - 1];
      const gDiff = g0 && g1 ? g0.view.reduce((m, v, i) => Math.max(m, Math.abs(v - g1.view[i])), 0) : 0;
      const gDrift = g0 && g1 ? medianNearestDrift(bodyEndpointsFromGlobeStroke(g0).pts, bodyEndpointsFromGlobeStroke(g1).pts, g1.view) : 99;
      motionRes.push({
        label, mode: 'gen-click',
        setLineDash: genCap.nonEmptyDashCalls.length,
        frames: gStrokes.length,
        viewDiff: gDiff, playDrift: gDrift, foreshortenOk: true,
        subCount: g0 ? g0.subCount : 0,
      });
    }
    await ctxSpy.close();
  }
  ok(motionRes.every((r) => r.setLineDash === 0 && r.frames >= 2 && r.viewDiff > 0.05 && r.playDrift < 0.005 && r.foreshortenOk && r.subCount > 100),
    'on *532 globe across Play, drag, and generator click (iPad & Pixel 10), mirror dashes use empty setLineDash, stay fixed in body space, and foreshorten toward the limb',
    `(${motionRes.map((r) => `${r.label}/${r.mode}: dash=${r.setLineDash}, subs=${r.subCount}, dV=${r.viewDiff.toFixed(2)}, drift=${r.playDrift.toFixed(5)}, front=${r.frontMed?.toFixed?.(1) ?? '-'}px, limb=${r.limbMed?.toFixed?.(1) ?? '-'}px`).join('; ')})`);

  // 2. Sweep all 5 spherical charts, prints (clocks & chain), axial meridians (*22), and antipodal glides (x)
  const ctxAll = await browser.newContext({ ...contextOf(ipad), colorScheme: 'dark' });
  await installDashSpy(ctxAll);
  const A = await ctxAll.newPage();
  A.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) errors.push(m.text()); });
  A.on('pageerror', (e) => errors.push(e.message));
  const sweepCases = [
    ['*532/globe/clocks', 'k=*532&chart=globe&print=clocks&play=1'],
    ['*532/stereo/clocks', 'k=*532&chart=stereo&print=clocks&play=1'],
    ['*532/peirce/clocks', 'k=*532&chart=peirce&print=clocks&play=1'],
    ['*532/projdisc/clocks', 'k=*532&chart=projdisc&print=clocks&play=1'],
    ['*223/lambert/clocks', 'k=*223&chart=lambert&print=clocks&play=1'],
    ['*22/globe/clocks', 'k=*22&chart=globe&print=clocks&play=1'],
    ['*22/stereo/clocks', 'k=*22&chart=stereo&print=clocks&play=1'],
    ['x/globe/clocks', 'k=x&chart=globe&print=clocks&play=1'],
    ['x/peirce/clocks', 'k=x&chart=peirce&print=clocks&play=1'],
    ['x/projdisc/clocks', 'k=x&chart=projdisc&print=clocks&play=1'],
    ['*532/globe/chain', 'k=*532&chart=globe&print=chain'],
    ['*532/peirce/chain', 'k=*532&chart=peirce&print=chain'],
  ];
  const sweepRes = [];
  for (const [label, hash] of sweepCases) {
    await A.goto(baseFor({}) + '#' + hash, { waitUntil: 'load' });
    await A.waitForFunction(() => window.orbiflow && window.orbiflow.state);
    await waitFrames(A, 3);
    await resetSpy(A);
    if (/peirce/.test(hash)) {
      // Force overlay tile rebuild (oKey includes S) while spy is active
      await A.evaluate(() => window.orbiflow.setZoom(1.15));
      await waitFrames(A, 3);
      await A.evaluate(() => window.orbiflow.setZoom(1));
      await waitFrames(A, 3);
    } else if (!/chain/.test(hash)) {
      await waitFrames(A, 12);
    } else {
      await A.evaluate(() => window.orbiflow.setMarks(false));
      await waitFrames(A, 2);
      await A.evaluate(() => window.orbiflow.setMarks(true));
      await waitFrames(A, 3);
    }
    const cap = await readSpy(A);
    const maxSubs = cap.strokes.reduce((m, s) => Math.max(m, s.subCount), 0);
    const hasButt = cap.strokes.some((s) => s.subCount > 20 && s.cap === 'butt');
    sweepRes.push({ label, dashCalls: cap.nonEmptyDashCalls.length, maxSubs, hasButt });
  }
  // Verify marks=0 draws zero mirror/glide dashes, and marks=1 restores them
  await A.goto(baseFor({}) + '#k=*532&chart=globe&print=clocks&marks=0', { waitUntil: 'load' });
  await A.waitForFunction(() => window.orbiflow && window.orbiflow.state);
  await waitFrames(A, 3);
  await resetSpy(A);
  await A.evaluate(() => window.orbiflow.setZoom(1.05));
  await waitFrames(A, 3);
  const offCap = await readSpy(A);
  const offSubs = offCap.strokes.filter((s) => s.id === 'c2').reduce((m, s) => Math.max(m, s.subCount), 0);
  await A.evaluate(() => window.orbiflow.setMarks(true));
  await resetSpy(A);
  await A.evaluate(() => window.orbiflow.setZoom(1));
  await waitFrames(A, 3);
  const onCap = await readSpy(A);
  const onSubs = onCap.strokes.filter((s) => s.id === 'c2').reduce((m, s) => Math.max(m, s.subCount), 0);
  await ctxAll.close();

  ok(sweepRes.every((r) => r.dashCalls === 0 && r.maxSubs > 20 && r.hasButt) && offSubs === 0 && onSubs > 100 && onCap.nonEmptyDashCalls.length === 0,
    'all 5 spherical charts, prints (Clocks & Voronoi), axial meridians, and antipodal glides stroke butt-capped dashes with empty setLineDash, none when marks=0',
    `(${sweepRes.map((r) => `${r.label}:dash=${r.dashCalls},subs=${r.maxSubs}`).join('; ')}; offSubs=${offSubs}, onSubs=${onSubs})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 8);
