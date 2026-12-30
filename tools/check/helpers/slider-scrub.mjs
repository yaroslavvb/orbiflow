// slider-scrub.mjs — each slider in sight pulled slowly over a stopped print, and what each picture of it changes on the fluid's own canvas (tools/check/fluid/slider-follows-*.mjs).

/**
 * 36 pictures of a stroke, a hundredth of the slider in four of them, on a print that is stopped, so that nothing but the slider changes it: each picture of the fluid's canvas is compared with the one before. `once`: the first Length and the first Twist alone.
 * `warm`: pictures that the print has run before. → for each slider { id, kind, print, row: '1' for a picture that changed, changed: how many did, mid, most: the middle one of the changes and the greatest, in levels of 255 (the mean change of a channel of a
 * pixel), stood: the greatest while nothing was touched, after: the greatest once the slider was let go of, pieces: how often the fluid went over to a new piece in the stroke }.
 */
export const scrubSliders = (page, { once = false, warm = 120 } = {}) => page.evaluate(async ({ once, warm }) => {
  const f = window.orbiflow, S = window.__step;
  await S.frames(warm);
  f.setPrintPaused(true); await S.frames(warm ? 20 : 8);
  const fl = document.querySelector('#stage2 canvas.fluid-gl');
  if (!fl) return [{ why: 'no canvas of the fluid' }];
  const probe = document.createElement('canvas'); probe.width = 320; probe.height = 240;
  const px = probe.getContext('2d', { willReadFrequently: true });
  const read = () => { px.clearRect(0, 0, 320, 240); px.drawImage(fl, 0, 0, 320, 240); return Uint8ClampedArray.from(px.getImageData(0, 0, 320, 240).data); };
  // (how far two pictures are apart: the mean change of a channel of a pixel, of 255)
  const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); return s / (a.length / 4) / 3; };
  let sliders = [...document.querySelectorAll('input[type=range]')].filter((el) => (el.offsetWidth || el.offsetHeight) && /^(len|tw)\d+$/.test(el.id));
  if (once) sliders = ['len', 'tw'].map((what) => sliders.find((el) => el.id.startsWith(what))).filter(Boolean);
  const out = [];
  for (const el of sliders) {
    const lo = Number(el.min), hi = Number(el.max), v0 = Number(el.value), step = ((hi - lo) / 400) * (v0 > (lo + hi) / 2 ? -1 : 1), had = f.fluid().slackCommits;
    await S.frames(12);
    let prev = read(), v = v0, stood = 0, after = 0;
    // (at rest the stopped print's picture stands)
    for (let i = 0; i < 3; i++) { await S.frame(); const cur = read(); stood = Math.max(stood, apart(prev, cur)); prev = cur; }
    const sizes = []; let row = '';
    for (let i = 0; i < 36; i++) {
      v += step;
      await S.frame(() => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); });
      const cur = read(), d = apart(prev, cur); row += d > 0.02 ? '1' : '0'; if (d > 0.02) sizes.push(d); prev = cur;
    }
    const pieces = f.fluid().slackCommits - had;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    for (let i = 0; i < 26; i++) { await S.frame(); const cur = read(); after = Math.max(after, apart(prev, cur)); prev = cur; }
    const sorted = sizes.slice().sort((a, b) => a - b), mid = sorted.length ? sorted[sorted.length >> 1] : 0;
    out.push({ id: el.id, kind: f.state().kind, print: f.state().print, row, changed: sizes.length, mid: +mid.toFixed(2), most: +(sorted[sorted.length - 1] || 0).toFixed(2), stood: +stood.toFixed(3), after: +after.toFixed(3), pieces, wait: f.fluid().sliderWait });
    el.value = String(v0); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await S.frames(26);
  }
  return out.length ? out : [{ why: 'no slider in sight' }];
}, { once, warm });
