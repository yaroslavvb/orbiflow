// fluid-light.mjs: how bright the fluid's own picture is, read off its canvas, on a page of helpers/stepped.mjs, which keeps the picture there. page.evaluate(fluidLight), and then in the page
//   __fluid.light()       the mean light of the picture as it stands, linear, 0 to 1
//   __fluid.stars()       the light of the sparks and the specks in it: this moment drawn with them and without, { map: how much brighter each pixel is for them, mean: of all, less where one lies over a brighter ink }
//   __fluid.turn(way)     a wheel's step over the middle of the picture, for a zoom (way > 0: out)
//   __fluid.hand(type, x, y)   a mouse over the pattern, px of the window
//   __fluid.go(address)   another view on the same page, with its print running for a second and more
export const fluidLight = () => {
  const S = window.__step, LIN = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const lum = (px, i) => 0.2126 * LIN[px[i]] + 0.7152 * LIN[px[i + 1]] + 0.0722 * LIN[px[i + 2]], pattern = document.getElementById('c2');
  let px = null;
  const light = () => {
    const gl = S.gls.find((g) => g.canvas.classList.contains('fluid-gl')), { width: w, height: h } = gl.canvas, [read, pack] = [gl.READ_FRAMEBUFFER_BINDING, gl.PIXEL_PACK_BUFFER_BINDING].map((k) => gl.getParameter(k));
    if (px?.length !== 4 * w * h) px = new Uint8Array(4 * w * h);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    let sum = 0; for (let i = 0; i < px.length; i += 4) sum += lum(px, i); return sum / (w * h);
  };
  const stars = () => {
    const o = window.orbiflow, a = o.shot().data; o.jetsTune({ sparks: { show: 0 } }); const b = o.shot().data, map = new Float32Array(a.length / 4); o.jetsTune({ sparks: { show: 1 } });
    let sum = 0; for (let i = 0; i < map.length; i++) { const by = lum(a, 4 * i) - lum(b, 4 * i); sum += by; map[i] = Math.max(0, by); } return { map, mean: sum / map.length };
  };
  const turn = (way) => { const b = pattern.getBoundingClientRect(); pattern.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: way, deltaMode: 0, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 })); };
  const hand = (type, x, y) => pattern.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
  const go = async (address) => { window.orbiflow.setPrintPaused(false); window.location.hash = address; await S.breathe(); await S.frames(80); await S.pictured(); await S.frames(10); };
  window.__fluid = { light, stars, turn, hand, go };
};

/** Given to the page before its own scripts: while window.__bare is on, the programs are told that the finer window of a flat surface has no share, so that a moment under it can be drawn without it. */
export const bareSwitch = () => {
  const P = WebGL2RenderingContext.prototype, find = P.getUniformLocation, put = P.uniform4f, names = new WeakMap();
  P.getUniformLocation = function (program, name) { const at = find.call(this, program, name); if (at) names.set(at, name); return at; };
  P.uniform4f = function (at, x, y, z, w) { return put.call(this, at, x, y, z, window.__bare && at && names.get(at) === 'uChildRect' ? 0 : w); };
};
