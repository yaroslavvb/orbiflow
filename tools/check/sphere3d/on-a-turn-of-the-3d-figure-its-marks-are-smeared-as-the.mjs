import { section, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';
import { movedPatch, movedSurface, offTheLight } from '../helpers/light-of-way.mjs';

// ---- the marks on the 3D figure have the figure's shutter (his note of Sun 6 Dec 2026, 07:03)
// Until Sun 27 Dec 2026 each was an element of the page stretched along its way, with hard ends, too long and a third as strong as it
// ought to be; on a figure that stood half open it was sharp, and this section asked whether it was stretched. Now it asks what is seen: the page
// beside the light of twenty sharp ones along the same way, at the places that the marks went over (at the phone's size, which is soon read). A mark that is an element at rest is in the
// stage's picture while that moves (src/signs-gl.js), and back at its place in the next still.
section('his note of Sun 6 Dec 2026, 07:03: on a turn of the 3D figure its marks are smeared as the figure is, not set down as sharp copies', async () => {
  const seen = (P, all) => P.evaluate((all) => [...document.querySelectorAll(all)].filter((e) => getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, +getComputedStyle(e).opacity].map((v) => Math.round(100 * v) / 100).join(' '); }).sort().join('; '), all);
  for (const [name, hash, px] of [['237', 'k=237&print=pebbles', 16], ['∗642', 'k=*642&print=pebbles&theme=light', 6], ['o3× half open', 'k=o3x&print=quotient&unf=0.25', 16], ['3333 with its names on, the scissors out', 'k=3333&print=pebbles&dec=1', 8], ['3333 with two of its names chosen', 'k=3333&print=pebbles&dec=1&s=f0,f1', 16], ['532 in Zip it up', 'k=532&print=pebbles&zip=99', 16]]) {
    const { ctx, page: P } = await stepped(`${hash}&tab=surface`, 'pixel-10'), patch = /zip=/.test(hash), marks = patch ? '.zip-marks > *' : '#labels3 .fig-label';
    const rest = await seen(P, marks), m = patch ? await movedPatch(P, px) : await movedSurface(P, 'drag', px), away = await seen(P, marks), r = await offTheLight(P, m);
    await m.home();
    const back = await seen(P, marks), says = `(${JSON.stringify(r)}; ${m.said.at(-1)})`;
    ok(m.on && r.signs < 0.3 * r.sharpSigns && r.signs < 5, `${name}, ${px} px a frame: where the marks went the page is as the light of twenty sharp ones has it, to a few levels of 255`, says);
    ok(rest && !away && back === rest, `${name}: meanwhile they are in the picture, and no element is over it; at rest they are elements again, where they stood`, `(${rest} | ${away} | ${back})`);
    await ctx.close();
  }
}, 8);
