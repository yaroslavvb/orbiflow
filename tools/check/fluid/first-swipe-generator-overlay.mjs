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
