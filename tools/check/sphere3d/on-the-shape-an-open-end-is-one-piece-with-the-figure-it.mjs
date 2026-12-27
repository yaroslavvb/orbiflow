import path from 'node:path';
import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { here, section, errors, ok, open, state } from '../harness.mjs';
import { toFigure } from '../helpers/to-figure.mjs';

// ---- an open end and the figure it runs out of are one sheet. (The second look at his note of Fri 11 Dec 2026, 20:43: at
// the iPad's size the ground showed through as a dark dashed line across the mouths of ∗∞∞∞, and the end on the cup of 22∗∞
// was lighter than the cup, an edge across its neck.)
section('on the shape an open end is one piece with the figure it runs out of: no line across its mouth, neither of the ground nor of the light, on a plate, a cup, a tube and a band', async () => {
  const err0 = errors.length, src = (f) => import(path.join(here, '..', 'src', f));
  const { build } = await src('figure-layout.js'), { pose } = await src('figure.js'), { makeModel, cutsOf, piecesOf } = await src('model.js'), { plateSheet, HORN_LEN } = await src('open-end.js'), { bandPoint, bandRim, cupOf, tubePlace, tubeRims } = await src('rim.js');
  // For every end of a figure the lines along its sheet, in the world: from 0.1 before the mouth to where it begins to fade,
  // in its middle and a fifth of the way to either mirror (nearer to one, at the phone's size, its edge is in the pixel too).
  // out: the way out of the sheet there, for an end of a tube. (Since Thu 24 Dec 2026 the corners of a tube's lower mirror begin half-way round from those of the upper one: rim.js, tubeRims. So the
  // lower end of ∗∞∗∞ stands behind the tube, and its mouth is seen from the other side)
  const linesOf = (sig) => {
    const m = makeModel(sig), v = { orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) }, out = [];
    const line = (f, way = null) => { for (const x of [-0.2, 0, 0.2]) out.push({ at: Array.from({ length: 141 }, (_, k) => f(-0.1 + ((0.1 + 0.3 * HORN_LEN) * k) / 140, x)), out: way }); };
    for (const p of pose(build(v), v).pieces) {
      const add = (q) => q.map((x, k) => x + p.c[k]);
      if (p.plate) { const sheet = plateSheet(p.plate); for (const h of p.plate.horns) line((z, x) => { const u = h.mouth[0] + h.dir[0] * z + h.side[0] * h.half * x, w = h.mouth[1] + h.dir[1] * z + h.side[1] * h.half * x; return add([-u, sheet(u, w), w]); }); }
      else if (p.tube && p.tube.variant === 'mobius') { const rim = bandRim(p.tube), P = bandPoint(p.tube); rim.far.forEach((far, i) => { if (far) line((z, x) => add(P(2 * (rim.mid(i) + x * rim.wide[i]), 1 + (rim.high + z) / p.tube.halfH))); }); }
      else if (p.tube) { const { put } = tubePlace(p), R = p.tube.waistR; for (const { rim, way, foot } of tubeRims(p.tube)) rim.far.forEach((far, i) => { if (far) line((z, x) => { const a = rim.mid(i) + x * rim.wide[i]; return put([R * Math.cos(a), R * Math.sin(a), way * (foot + rim.high + z)]); }, put([Math.cos(rim.mid(i)), Math.sin(rim.mid(i)), 0]).map((v, k) => v - put([0, 0, 0])[k])); }); }
      else for (const e of p.ends) { if (e.kind !== 'crown') continue; const cup = cupOf(p, e), top = cup.body + cup.rim.high; cup.rim.far.forEach((far, i) => { if (far) line((z, x) => (z < 0 ? cup.at(1 + z / top, cup.rim.mid(i) + x * cup.rim.wide[i]) : cup.past(i, z, x * cup.rim.half[i]))); }); }
    }
    return out;
  };
  // In the page: the colours along a line, one for each pixel it goes through. One that is turned away from the eye is read with the figure turned half round
  const read = (P, lines) => P.evaluate((lines) => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true }), home = { ...S.view }, eye = S.eye();
    const behind = lines.map((l) => !!l.out && l.out.reduce((s, v, i) => s + v * eye[i], 0) < 0), all = [];
    o.width = c.width; o.height = c.height;
    for (const side of [false, true]) {
      if (!behind.includes(side)) continue;
      S.expose(side ? { ...home, az: home.az + Math.PI } : home);
      g.clearRect(0, 0, o.width, o.height); g.drawImage(c, 0, 0);
      const k = c.width / c.getBoundingClientRect().width, d = g.getImageData(0, 0, o.width, o.height).data;
      lines.forEach((l, n) => { if (behind[n] !== side) return; const out = (all[n] = []); let was = -1; for (const w of l.at) { const q = S.project(w), i = 4 * (Math.floor(q.y * k) * o.width + Math.floor(q.x * k)); if (i === was) continue; was = i; out.push([d[i], d[i + 1], d[i + 2], d[i + 3]]); } });
    }
    S.expose(home);
    return all;
  }, lines);
  const off = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]), mean = (l) => [0, 1, 2].map((k) => l.reduce((t, q) => t + q[k], 0) / l.length);
  const LIST = ['*iii', '*iiii', '*iiiii', '*23i', '*2ii', '*i', '3*i', '2*ii', '*i|*|*', '22*i', '333*i', 'o*i', '*i*i', 'f*2i', '*ix'], bad = [], say = { line: 0, step: 0, n: 0 };
  // (how much of the figure there is in a frame of a fast turn, beside sharp ones of the same turn: what it covers, and its light;
  // `moments`: how many the shutter added up. Two do not show the fault: the sum went wrong at the third. So the turn is one that takes several, which since Sat 26 Dec 2026 is no slow one)
  const turned = (P) => P.evaluate(() => {
    const S = window.orbiflow.stage, c = S.canvas, o = document.createElement('canvas'), g = o.getContext('2d', { willReadFrequently: true }), home = { ...S.view };
    const ink = () => { o.width = c.width; o.height = c.height; g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, o.width, o.height).data; let a = 0, l = 0; for (let i = 0; i < d.length; i += 4) { a += d[i + 3]; l += (d[i] + d[i + 1] + d[i + 2]) * d[i + 3]; } return { a, l }; };
    const from = { ...home }, still = { a: 0, l: 0 };
    do { from.az -= 0.06; S.expose(home, from); } while (S.blurInfo().moments < 3 && home.az - from.az < 0.9);
    const fast = ink(), { moments } = S.blurInfo();
    for (let k = 0; k < 6; k++) { S.expose(S.viewBetween(from, home, (k + 0.5) / 6)); const i = ink(); still.a += i.a / 6; still.l += i.l / 6; }
    S.expose(home);
    return { moments, cover: fast.a / still.a, light: fast.l / still.l };
  });
  const dim = [], most = { least: 1, moments: 99 };
  for (const device of pickDevices('ipad-chrome,laptop,pixel-10')) for (const colorScheme of ['light', 'dark']) {
    const { ctx: xc, page: P } = await open({ ...contextOf(device), colorScheme }, 'k=532&tab=surface&coat=plane&print=commas&theme=' + colorScheme, true, true);
    if ((await state(P)).dark !== (colorScheme === 'dark')) bad.push(`${device.name}: the page is not in its ${colorScheme} look`);
    for (const sig of LIST) {
      // (dec=0: ∗∞∗∞ opens with the scissors on, and stands there as the shape that they cut, body-figure.js, and not as the figure whose lines these are)
      await toFigure(P, sig, '&coat=plane&dec=0');
      const t = await turned(P);
      most.least = Math.min(most.least, t.cover, t.light); most.moments = Math.min(most.moments, t.moments);
      if (t.moments < 3 || Math.min(t.cover, t.light) < 0.9 || Math.max(t.cover, t.light) > 1.1) dim.push(`${device.name}, ${colorScheme}: ${sig}: ${(100 * t.cover).toFixed(0)} % of it, ${(100 * t.light).toFixed(0)} % of its light, in ${t.moments} moments`);
      for (const px of await read(P, linesOf(sig))) {
        say.n++;
        // (a line of the ground: a pixel unlike the ones two before it and two after it. A line of the light: four pixels
        // unlike the four after them by more than the sheet is shaded there)
        let line = 0, step = 0;
        for (let i = 2; i + 2 < px.length; i++) line = Math.max(line, px[i][3] < 250 ? 765 : off(px[i], mean([px[i - 2], px[i + 2]])));
        for (let i = 4; i + 5 < px.length; i++) step = Math.max(step, off(mean(px.slice(i - 4, i)), mean(px.slice(i + 1, i + 5))));
        if (line > 40 || step > 24 || px.length < 12) bad.push(`${device.name}, ${colorScheme}: ${sig}: ${px.length < 12 ? px.length + ' pixels read' : line > 40 ? `a line across an end, ${line.toFixed(0)} of 765 off its sheet` : `a step of ${step.toFixed(0)} in its light`}`);
        say.line = Math.max(say.line, line); say.step = Math.max(say.step, step);
      }
    }
    await xc.close();
  }
  ok(bad.length === 0 && say.n > 400, `from the figure through the mouth to where the end fades its sheet is whole and shaded as one, at the iPad's size, the laptop's and the Pixel 10's, by day and by night, on ${LIST.length} surfaces, each kind of figure`, bad.length ? `${bad.length} of ${say.n} lines: ${[...new Set(bad)].slice(0, 6).join('; ')}` : `(${say.n} lines along an end read; a pixel at most ${say.line.toFixed(0)} of 765 off the ones beside it, the light by ${say.step.toFixed(0)} over eight)`);
  ok(dim.length === 0 && most.moments >= 3, 'and while it is turned fast, a frame the sum of several moments, the figure is as full and as bright as at rest', dim.length ? `${dim.length} wrong: ${dim.slice(0, 6).join('; ')}` : `(at least ${(100 * most.least).toFixed(0)} % of it, over ${most.moments} moments or more)`);
  ok(errors.length === err0, 'no error on the page through all of it', errors.slice(err0, err0 + 4).join(' | '));
}, 10);
