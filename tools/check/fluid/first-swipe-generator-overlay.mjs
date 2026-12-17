import { pick } from '../../lib/devices.mjs';
import { section, errors, ok } from '../harness.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// Hub #356. A resize or a surface switch can repair the stale 2×2 target.
// Give each case a fresh page and exercise the first swipe at full quality.
section('the first swipe keeps Jets visible under generator marks on iPad', async () => {
  const err0 = errors.length, [ipad] = pick('ipad-safari');
  for (const [sig, hash] of [
    ['222∞', 'k=222i&p=01a.a23&c=1.76275_0_0&v=1_-3.0759253525_0.2764607866_3.089217581'],
    ['3333', 'k=3333'],
  ]) {
    const { ctx, page } = await steppedAt(ipad, hash + '&print=jets&marks=1', 'tier=0');
    try {
      const result = await page.evaluate(async () => {
        const S = window.__step, app = window.orbiflow;
        for (let i = 0, quiet = 0; i < 300 && quiet < 20; i++) {
          quiet = (await S.frame()).programs ? 0 : quiet + 1;
        }
        // Read the marks themselves before the browser clears the backbuffer.
        // Their alpha catches a white or tinted veil even on a dark fluid frame.
        const side = 256, pixels = new Uint8Array(side * side * 4);
        let coverage = null;
        S.onDraw = (gl, args) => {
          S.rawDraw.apply(gl, args);
          if (!gl.canvas.matches('.chain-gl') || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return;
          gl.readPixels((gl.drawingBufferWidth - side) >> 1, (gl.drawingBufferHeight - side) >> 1,
            side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
          let alpha = 0;
          for (let i = 3; i < pixels.length; i += 4) alpha += pixels[i];
          coverage = alpha / (255 * side * side);
        };
        const len = 14, swipe = S.strokes({ len }), frames = [];
        try {
          for (let i = 0; i <= len; i++) {
            coverage = null;
            await S.frame(swipe);
            const b = app.motion.blurInfo();
            if (b.blurActive && b.drewOverlay) frames.push({ px: b.pxPerCss, coverage });
          }
        } finally { S.onDraw = null; }
        const { sig, print } = app.state();
        return {
          sig, print, frames: frames.length,
          minPxPerCss: frames.length ? Math.min(...frames.map(f => f.px)) : 0,
          missing: frames.filter(f => f.coverage === null).length,
          maxCoverage: Math.max(0, ...frames.map(f => f.coverage)),
        };
      });
      const detail = JSON.stringify(result);
      ok(result.sig === sig && result.print === 'jets' && result.frames >= 2 && result.minPxPerCss >= ipad.dpr,
        sig + ' draws moving marks at screen resolution', detail);
      // Some frames contain no central marks. Across the swipe we need real
      // ink, well below a wash (under 1% normally, over 80% on the bad build).
      ok(!result.missing && result.maxCoverage > 0 && result.maxCoverage < 0.25,
        sig + ' shows marks without obscuring the moving Jets', detail);
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'no page errors during the first swipe', errors.slice(err0).join('; '));
});

// Hub #371. As the trackpad speeds up, the same mirrors pass from the
// sharp canvas to the transparent WebGL shutter above the paused dye.
section('paused Jets keep generator line brightness during a trackpad pan', async () => {
  const err0 = errors.length, [laptop] = pick('laptop');
  const hash = 'k=*642&p=k0-k1-k2&c=&print=jets&marks=1&v=0_0.3278807433_0.216647374_-1.1859439676&z=13.913&pan=0.4449776_-1.920818&rate=4&dir=mirror.0&paused=1';
  const { ctx, page } = await steppedAt(laptop, hash, 'debug=1&tier=0');
  try {
    const result = await page.evaluate(async () => {
      const S = window.__step, app = window.orbiflow;
      await S.frames(98);
      const c = document.querySelector('#c2'), r = c.getBoundingClientRect();
      const pan = d => c.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, cancelable: true, clientX: r.left + r.width * 0.48, clientY: r.top + r.height * 0.51,
        deltaX: d, deltaY: d * 0.2, deltaMode: 0,
      }));
      // The shutter spreads ink over more pixels. Compare total opacity in
      // the same central patch so a softer line alone cannot fail the check.
      const w = 768, h = 512, pixels = new Uint8Array(w * h * 4);
      function ink(bytes) {
        let sum = 0;
        for (let i = 3; i < bytes.length; i += 4) sum += bytes[i];
        return Math.round(sum / 255);
      }
      let exposed = null;
      S.onDraw = (gl, args) => {
        S.rawDraw.apply(gl, args);
        if (!gl.canvas.matches('.chain-gl') || gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)) return;
        gl.readPixels((gl.drawingBufferWidth - w) >> 1, (gl.drawingBufferHeight - h) >> 1,
          w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        exposed = ink(pixels);
      };
      const sharp = [], moving = [];
      try {
        for (const d of [0, 1, 3, 5, 9]) {
          exposed = null;
          await S.frame(d ? () => pan(d) : null);
          const b = app.motion.blurInfo();
          if (b?.blurActive && b.drewOverlay) moving.push(exposed);
          else sharp.push(ink(c.getContext('2d').getImageData((c.width - w) >> 1, (c.height - h) >> 1, w, h).data));
        }
      } finally { S.onDraw = null; }
      const { sig, print, printPaused, marksOn } = app.state();
      const pops = app.fidelity.get().events.filter(e => e.kind === 'generator-brightness-pop').length;
      return { sig, print, printPaused, marksOn, sharp, moving, pops };
    });
    const { sig, print, printPaused, marksOn, sharp, moving, pops } = result, detail = JSON.stringify(result);
    ok(sig === '*642' && print === 'jets' && printPaused && marksOn && sharp[0] > 100 && moving.length >= 2,
      'the paused mirrors pass from sharp to exposed during the pan', detail);
    ok([...sharp, ...moving].every(v => v > 0 && Math.abs(v / sharp[0] - 1) <= 0.15),
      'the moving lines keep their ink within 15% of rest', detail);
    ok(pops === 0, 'steady line brightness registers no generator pop', detail);
  } finally { await ctx.close(); }
  ok(errors.length === err0, 'no page errors during the generator pan', errors.slice(err0).join('; '));
});
