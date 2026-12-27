import { contextOf } from '../../lib/devices.mjs';
import { browser } from '../harness.mjs';

/**
 * Has this machine the time for a page of `device`'s size? A canvas of the check's own there is filled once a frame with
 * work that takes the mini's card (an M4 with nothing else to do) 9 ms, as long as the costliest picture of ∗532 under Play
 * (measured Sun 27 Dec 2026: 8.5 to 9.2 ms by the least of forty). Given is how many of its pictures the card was through
 * with a third of a picture's time too late, which is what the page itself takes for a skip of the card's (vsync.js,
 * noteGpuOverrun): on a card that has other browsers' work beside it, or is slower, there are some, and what a page counts of
 * the kind is the machine's. And how many frames a second the browser gave: `busy` where that is under 50, or a picture was
 * late. (The page that is asked about has to be shut or at rest meanwhile: it is work of that card's too.)
 */
export async function cardLate(device, { turns = 480, frames = 72 } = {}) {
  const ctx = await browser.newContext(contextOf(device)), page = await ctx.newPage();
  try {
    await page.goto('about:blank');
    return await page.evaluate(async ([turns, frames]) => {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2', { antialias: false });
      if (!gl) return { late: frames, of: frames, fps: 0, busy: true };
      c.width = Math.round(innerWidth * devicePixelRatio); c.height = Math.round(innerHeight * devicePixelRatio);
      c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
      document.body.append(c);
      const p = gl.createProgram();
      for (const [type, src] of [
        [gl.VERTEX_SHADER, 'void main() { gl_Position = vec4(2. * vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) - 1., 0., 1.); }'],
        [gl.FRAGMENT_SHADER, `precision highp float; out vec4 o; void main() { vec2 z = gl_FragCoord.xy * .001; for (int i = 0; i < ${turns}; i++) z = .5 * vec2(z.x * z.x - z.y * z.y, 2. * z.x * z.y) + .3; o = vec4(z, 0., 1.); }`],
      ]) { const s = gl.createShader(type); gl.shaderSource(s, '#version 300 es\n' + src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.linkProgram(p); gl.useProgram(p); gl.viewport(0, 0, c.width, c.height);
      const ch = new MessageChannel(), ms = [];
      let wake = null, from = 0;
      ch.port1.onmessage = () => { const w = wake; wake = null; if (w) w(); };
      for (let i = 0; i < frames + 10; i++) {
        await new Promise(requestAnimationFrame);
        const t0 = performance.now();
        if (i === 10) from = t0;
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        while (gl.clientWaitSync(s, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - t0 < 500) await new Promise((r) => { wake = r; ch.port2.postMessage(0); });
        gl.deleteSync(s);
        if (i >= 10) ms.push(performance.now() - t0);      // (the first ones build the program)
      }
      const late = ms.filter((v) => v > (1.35 * 1000) / 60).length, fps = Math.round((1000 * ms.length) / (performance.now() - from));
      return { late, of: ms.length, fps, busy: late > 0 || fps < 50 };
    }, [turns, frames]);
  } finally {
    await ctx.close();
  }
}
