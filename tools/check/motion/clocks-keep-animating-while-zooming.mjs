import { section, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { onOwnScreen } from '../helpers/on-own-screen.mjs';

// His note of Sat 12 Dec 2026, 19:59 (n-1212-195919):
// "Keep the Clocks animating while zooming in Safari, with no drop when zooming stops"
// Quote: "when I zoom in on clocks, the animation pauses"
// (On a screen of the check's own, a picture to each of its refreshes. On the machine's a frame that came early had none, by the page's own
// rule of sixty a second, and one that came late was missed: one or two of these nine checks failed in a third of the runs of 26 and 27 Dec.)
section('his note of Sat 12 Dec 2026, 19:59 (n-1212-195919): Clocks and Draw keep animating while zooming in Safari and Chrome with zero dropped frames when zooming stops', async () => {
  const laptop = pick('laptop')[0];

  const runZoomCheck = async (hash, mode, opts = {}) => {
    const { ctx, page } = await onOwnScreen(laptop, hash, { hz: 60 });
    const res = await page.evaluate(async ([mode, opts]) => {
      const S = window.__screen, P = 1000 / 60;
      for (let i = 0; i < 20; i++) await S.refresh(P);
      const c = document.getElementById('c2'), r = c.getBoundingClientRect();
      const px = r.left + r.width / 2 + (opts.dx || 60), py = r.top + r.height / 2 + (opts.dy || -30);
      const el = document.elementFromPoint(px, py) || c;
      // Measure after all that the page does in a frame (clocksView.tick + loop) is done.
      const eof = async () => { await S.refresh(P); return document.timeline.currentTime; };
      // (an event has this screen's time, as one from a hand has the page's)
      const send = (to, ev) => to.dispatchEvent(Object.defineProperty(ev, 'timeStamp', { value: performance.now() }));
      const sendGest = (type, rotation, scale) => send(el, Object.assign(new Event(type, { bubbles: true, cancelable: true }), { rotation, scale, clientX: px, clientY: py }));
      const sendWheelZoom = (dy) => send(el, new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: px, clientY: py, deltaY: dy, deltaMode: 0, ctrlKey: true }));
      const isDraw = !!opts.draw;
      const log = [];
      const rec = (tag, ts) => {
        const obj = isDraw ? window.orbiflow.draw() : window.orbiflow.clocks();
        const st = window.orbiflow.state();
        log.push({ tag, ts, ct: obj ? (obj.t || 0) : 0, z: st.zoom, mv: !!st.moving });
      };

      for (let i = 0; i < 4; i++) rec('pre', await eof());

      if (mode === 'safari-in' || mode === 'safari-out' || mode === 'safari-hold') {
        sendGest('gesturestart', 0, 1);
        let sc = 1;
        const factor = mode === 'safari-out' ? 0.965 : 1.035;
        const n = opts.frames || 24;
        for (let i = 0; i < n; i++) {
          sc *= factor;
          sendGest('gesturechange', 0, sc);
          rec('dur', await eof());
        }
        if (mode === 'safari-hold') {
          for (let i = 0; i < 16; i++) rec('hold', await eof());
        }
        sendGest('gestureend', 0, sc);
      } else if (mode === 'wheel-in') {
        for (let i = 0; i < 24; i++) {
          sendWheelZoom(-18);
          rec('dur', await eof());
        }
      } else if (mode === 'drag') {
        send(c, new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: px, clientY: py }));
        for (let i = 1; i <= 15; i++) {
          send(c, new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: -1, buttons: 1, clientX: px + i * 5, clientY: py }));
          rec('dur', await eof());
        }
        for (let i = 0; i < 12; i++) rec('hold', await eof());
        send(c, new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 0, clientX: px + 75, clientY: py }));
      }

      for (let i = 0; i < 28; i++) rec('post', await eof());

      const period = isDraw ? 1e9 : 6;
      let durN = 0, durUpdates = 0, durStalls = 0, postStalls = 0, maxFreezeMs = 0, freezeStart = null;
      for (let i = 1; i < log.length; i++) {
        const a = log[i - 1], b = log[i];
        if (b.tag === 'pre') continue;
        let dct = b.ct - a.ct;
        if (dct < -period / 2) dct += period;
        const advanced = Math.abs(dct) > 1e-5;
        if (b.tag === 'dur') { durN++; if (advanced) durUpdates++; else durStalls++; }
        else if (!advanced) postStalls++;
        if (advanced) freezeStart = null;
        else {
          if (freezeStart === null) freezeStart = a.ts;
          maxFreezeMs = Math.max(maxFreezeMs, b.ts - freezeStart);
        }
      }
      return {
        durN, durUpdates, durStalls, postStalls,
        maxFreezeMs: +maxFreezeMs.toFixed(1),
        z0: +log[0].z.toFixed(3), zEnd: +log[log.length - 1].z.toFixed(3),
      };
    }, [mode, opts]);
    await ctx.close();
    return res;
  };

  // 1. His exact view at max zoom (532 Clocks z=8) under Safari pinch
  const z8 = await runZoomCheck('k=532&print=clocks&marks=0&v=-0.1989782_0.1111058_-0.0143335_0.9735799&z=8&eye=0.274_0.287_1_0.229', 'safari-in');
  ok(z8.durStalls === 0 && z8.postStalls === 0 && z8.durUpdates === z8.durN,
    '532 Clocks z=8 (his view): Safari pinch at ceiling keeps Clocks animating every frame with 0 drops on stop',
    `(updates ${z8.durUpdates}/${z8.durN}, durStalls=${z8.durStalls}, postStalls=${z8.postStalls}, maxFreeze=${z8.maxFreezeMs} ms)`);

  // 2. His ep13690 start view (z=6.034 crossing into z=8 ceiling) under Safari pinch
  const cross = await runZoomCheck('k=532&print=clocks&marks=0&v=-0.2332939_0.061827_-0.0280608_0.970033&z=6.034&eye=0.274_0.287_1_0.229', 'safari-in', { frames: 32 });
  ok(cross.durStalls === 0 && cross.postStalls === 0 && cross.zEnd === 8,
    '532 Clocks z=6.034 → 8: crossing into ceiling keeps Clocks animating smoothly with 0 drops',
    `(z ${cross.z0} → ${cross.zEnd}, updates ${cross.durUpdates}/${cross.durN}, durStalls=${cross.durStalls}, postStalls=${cross.postStalls})`);

  // 3. Mid-range pinch → hold → release + NAME_REST (0 dropped frames when zooming stops and across 180 ms rest)
  const hold = await runZoomCheck('k=532&print=clocks&marks=0&v=-0.1989782_0.1111058_-0.0143335_0.9735799&z=1.5&eye=0.274_0.287_1_0.229', 'safari-hold');
  ok(hold.durStalls === 0 && hold.postStalls === 0,
    '532 Clocks z=1.5: pinching, holding, stopping, and NAME_REST drop zero Clocks frames',
    `(z ${hold.z0} → ${hold.zEnd}, durStalls=${hold.durStalls}, postStalls=${hold.postStalls}, maxFreeze=${hold.maxFreezeMs} ms)`);

  // 4. Wheel pinch (ctrl+wheel) at z=8 ceiling and Safari pinch out at z=0.35 floor
  const wheel8 = await runZoomCheck('k=532&print=clocks&marks=0&v=-0.1989782_0.1111058_-0.0143335_0.9735799&z=8&eye=0.274_0.287_1_0.229', 'wheel-in');
  ok(wheel8.durStalls === 0 && wheel8.postStalls === 0,
    '532 Clocks z=8: wheel pinch at ceiling keeps Clocks animating with 0 stalls',
    `(updates ${wheel8.durUpdates}/${wheel8.durN}, durStalls=${wheel8.durStalls}, postStalls=${wheel8.postStalls})`);

  const floor = await runZoomCheck('k=532&print=clocks&marks=0&z=0.35', 'safari-out');
  ok(floor.durStalls === 0 && floor.postStalls === 0,
    '532 Clocks z=0.35: Safari pinch out at minimum zoom keeps Clocks animating with 0 stalls',
    `(updates ${floor.durUpdates}/${floor.durN}, durStalls=${floor.durStalls}, postStalls=${floor.postStalls})`);

  // 5. All geometries sweep: hyperbolic 552 Disc (z=32) & flat 2222 Plane (z=8)
  const hyp = await runZoomCheck('k=552&print=clocks&marks=0&z=32', 'safari-in');
  const flat = await runZoomCheck('k=2222&print=clocks&marks=0&z=8', 'safari-in');
  ok(hyp.durStalls === 0 && hyp.postStalls === 0 && flat.durStalls === 0 && flat.postStalls === 0,
    'Hyperbolic 552 Disc (z=32) and Euclidean 2222 Plane (z=8) Clocks keep animating at ceiling',
    `(552 stalls=${hyp.durStalls}/${hyp.postStalls}, 2222 stalls=${flat.durStalls}/${flat.postStalls})`);

  // 6. Mouse drag + hold + release on 532 Clocks (0 drops when drag stops or on NAME_REST)
  const drag = await runZoomCheck('k=532&print=clocks&marks=0&v=-0.1989782_0.1111058_-0.0143335_0.9735799&z=1.5&eye=0.274_0.287_1_0.229', 'drag');
  ok(drag.durStalls === 0 && drag.postStalls === 0,
    '532 Clocks drag + hold + release drops zero frames during or after drag',
    `(durStalls=${drag.durStalls}, postStalls=${drag.postStalls})`);

  // 7. Draw print (print=draw, z=8) under Safari pinch at ceiling does not freeze
  const draw8 = await runZoomCheck('k=532&print=draw&marks=0&z=8', 'safari-in', { draw: true });
  ok(draw8.durStalls === 0 && draw8.durUpdates === draw8.durN,
    '532 Draw z=8: Safari pinch at ceiling keeps Draw animating every frame',
    `(updates ${draw8.durUpdates}/${draw8.durN}, durStalls=${draw8.durStalls})`);
}, 14);
