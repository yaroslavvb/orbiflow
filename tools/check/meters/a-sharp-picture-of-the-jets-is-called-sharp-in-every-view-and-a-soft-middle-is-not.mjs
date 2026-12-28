import { contextOf, pick } from '../../lib/devices.mjs';
import * as FRAMES from '../../lib/frames.mjs';
import { baseFor, browser, errors, ok, section } from '../harness.mjs';

// His note of Mon 7 Dec 2026, 14:28: "it's actually saying it's blurry … But sometimes it's saying it's sharp, but it's actually showing up as blurry … The measurement of blurriness may need to be updated."
//
// The top line's word is the page's px to a texel of ink, lowered by what the meter sees of the picture. What it saw it judged by one rule for Poincaré's disc and by another for every other view, which a sharp picture
// broke: a flow of 9.5 px to a cell and more was "blurry" whatever the ink, and so was a middle with fewer fine steps than its sides, which the band has at its head and its foot by its own drawing. In the week of 20 to 26
// Dec 2026 it called 115 of his visits so that had 1.0 to 1.7 px to a texel. test/sharp-by-chart.test.js has the rule, over eight charts, the plane and a strip.
//
// Here it is the page itself, in the laptop's window, frame by frame: the picture as it is, and the same with the middle of the pane made soft on purpose, by the painter's own shader told to read its ink over forty texels there.
// The px to a texel say "sharp" of both.
const VIEWS = [['3333 on the band', 'k=3333&chart=band&print=jets'], ['3333 in the log-radial disc', 'k=3333&chart=log&print=jets'], ['22∞', 'k=22i&print=jets'], ['∗22∞ in the plane', 'k=*22i&print=jets'], ['∗442 in the plane', 'k=*442&print=jets']];

/** The painters read the ink softly in the middle of the pane. */
const soften = () => {
  const P = WebGL2RenderingContext.prototype, was = P.shaderSource, over = (tex, uv, size, to) => `vec4 soft = vec4(0.0); for (int i = -4; i <= 4; i++) for (int j = -4; j <= 4; j++) soft += textureLod(${tex}, ${uv} + 5.0 * vec2(float(i), float(j)) / ${size}, 0.0); ${to} soft / 81.0;`;
  window.__softened = 0;
  P.shaderSource = function (shader, text) {
    const own = text.replace('vec4 childCol = sampleDyeClamped(uHypChildDye, cUv, cSize, uFilter, cMag, cPpt, uSimTime);', (line) => `${line} if (all(lessThan(abs(pos / uSize - 0.5), vec2(0.25)))) { ${over('uHypChildDye', 'cUv', 'cSize', 'childCol =')} }`)
      .replace(/vec4 sampleDyeClampedLod\([^)]*\)\s*\{/, (head) => `${head} if (all(lessThan(abs(gl_FragCoord.xy / (uSize * uDpr) - 0.5), vec2(0.25)))) { ${over('tex', 'uv', 'res', 'return')} }`)
      .replace(/vec4 sampleDyeE\([^)]*\)\s*\{/, (head) => `${head} if (all(lessThan(abs(screenPosE() / uSize - 0.5), vec2(0.25)))) { ${over('tex', 'uv', 'res', 'return')} }`);
    if (own !== text) window.__softened++;
    return was.call(this, shader, own);
  };
};

const wordOf = async (hash, soft) => {
  const ctx = await browser.newContext(contextOf(pick('laptop')[0]));
  try {
    for (const f of [FRAMES.steppedClock, FRAMES.frameInk, FRAMES.cardLog, ...(soft ? [soften] : [])]) await ctx.addInitScript(f);
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(baseFor({ shipped: true }) + '#' + hash, { waitUntil: 'load' }); await page.evaluate(FRAMES.frameDrives);
    return await page.evaluate(async () => {
      const S = window.__step, f = window.orbiflow, words = {};
      await S.frames(150); await S.breathe(6); await S.made(); await S.frames(60); f.fidelity.reset();
      for (let i = 0; i < 20; i++) { await S.frames(10); await S.breathe(); const { grade } = f.fidelity.get(); words[grade] = (words[grade] || 0) + 1; }
      const { ppt, regionPpt, simPpt } = f.fidelity.get();
      return { words, px: +Math.max(ppt || 0, ...Object.values(regionPpt || {})).toFixed(2), flow: +(simPpt || 0).toFixed(1), softened: window.__softened || 0 };
    });
  } finally { await ctx.close(); }
};

section('his note of Mon 7 Dec 2026, 14:28 ("The measurement of blurriness may need to be updated"): the top line calls the resting Jets sharp in the views of his short list and on the friezes, and not where their middle is soft', async () => {
  const err0 = errors.length, plain = [], softened = [];
  for (const [name, hash] of VIEWS) { plain.push({ name, ...await wordOf(hash, false) }); softened.push({ name, ...await wordOf(hash, true) }); }
  const say = (r) => `${r.name}: ${Object.entries(r.words).map(([w, n]) => `${w} ${n}`).join(', ')} at ${r.px} px, ${r.flow} to a cell of the flow`;
  // (before: blurry on the band, at 5.2 px to a texel, and in the log-radial disc, at 1.8)
  ok(plain.every((r) => r.px <= 1.65 && (r.words.sharp || 0) >= 18), 'as they are drawn each is called sharp', plain.map(say).join(' | '));
  // (before: the two friezes and ∗442 were sharp so in every one of the twenty looks)
  ok(softened.every((r) => r.softened > 0 && r.px <= 1.65 && (r.words.sharp || 0) <= 8), 'with the middle of the pane drawn soft none is, though the px to a texel are the same', softened.map(say).join(' | '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 24);
