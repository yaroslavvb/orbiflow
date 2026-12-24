import path from 'node:path';
import { here, section, errors, ok } from '../harness.mjs';
import { marksLight, marksSay, marksStay, steppedForMarks } from '../helpers/marks-light.mjs';

const { PRINTS, usesScrollLayout } = await import(path.join(here, '..', 'src', 'print-kinds.js'));
const { sphereChartsFor, sphereSubtype } = await import(path.join(here, '..', 'src', 'sphere-chart.js'));
const { makeModel, parseSignature } = await import(path.join(here, '..', 'src', 'model.js'));

// Where he saw it: ∗332 in the Clocks on the globe, in Chrome on the M5. The class: every print that lays its own copies on a ball,
// from the page's list, in every chart a ball has. They have a canvas and a shutter of their own, and from 17 to 23 Dec 2026 the
// marks of a ball that turned lay on another canvas, under theirs (src/disc.js, rowSphere2D).
section('his note of Wed 23 Dec 2026, 12:51 ("the generators disappear while I\'m turning and then reappear. This shouldn\'t happen"): the marks stay through every turn of a ball, in the Clocks, the Scrolls and Draw, in every chart of it, and no pop is counted', async () => {
  const err0 = errors.length, his = 'k=*332&print=clocks&v=-0.4147086_0.318221_0.0602822_0.8503636&eye=1.174_0.998_0.961_2.259';
  const prints = PRINTS.filter(usesScrollLayout), chartsOf = (sig) => sphereChartsFor(sphereSubtype(makeModel(parseSignature(sig))));
  const other = chartsOf('*532').filter((c) => !chartsOf('*332').includes(c));      // (the disc of a ball that is its own mirror image through its middle)
  const at = (sig, chart, print) => `k=${sig}&chart=${chart}&print=${print}`, handOf = (print) => (print === 'draw' ? 'wheel' : 'turn');   // (a drag draws there)
  for (const [device, what, cases] of [
    ['laptop', 'his own view at the laptop\'s size, thrown, under two fingers and under Play', ['turn', 'wheel', 'play'].map((hand) => [`his view, ${hand}`, his + (hand === 'play' ? '&rate=4' : ''), hand])],
    ['ipad-chrome', 'each of the prints in each chart, thrown or by the wheel, at the iPad\'s size', prints.flatMap((print) => [...chartsOf('*332').map((c) => ['*332', c]), ...other.map((c) => ['*532', c])].map(([sig, c]) => [`${sig} ${c} ${print}`, at(sig, c, print), handOf(print)]))],
    // (a picture under a megapixel is painted on a canvas and handed to the shutter whole: clocks-view.js)
    ['pixel-10', 'and on a phone, whose picture goes to the shutter another way', prints.map((print) => [`*332 globe ${print}`, at('*332', 'globe', print), handOf(print)])],
  ]) {
    const { ctx, page } = await steppedForMarks(cases[0][1], device), rows = [];
    for (const [name, hash, hand] of cases) rows.push({ name, ...(await marksLight(page, hash, hand)) });
    await ctx.close();
    const bad = rows.filter((r) => !marksStay(r));
    ok(bad.length === 0, `${what}: the marks add to a moving picture six to fourteen tenths of the light that they add at rest, and nothing is counted as a pop or as gone`, (bad.length ? bad : rows).map((r) => marksSay(r.name, r)).join('; '));
  }
  ok(errors.length === err0, 'and no page logged an error', errors.slice(err0).join('; '));
}, 60);
