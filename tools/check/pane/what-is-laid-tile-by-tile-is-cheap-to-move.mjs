import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His notes: "I'm looking at Klein Quartic in the quotient view, and it's kind of slow" (Tue 22 Dec 2026, 14:07, the M5);
// "the quotient view looks nice, but it's extremely slow; it's like 29 frames per second on my iPad" (Sat 19 Dec, 15:15,
// ooooooo); "I'm scrolling for star 842 in the quotient visualization and it's quite slow, but it's still showing up as 60
// fps, which is obviously false" (20:08, the iPad). Until then each piece and each line of a tile was a mesh of its own, as
// fine on a copy of two pixels as on one of a thousand: Klein's shape took 1917 draws and 76 million corners a frame, made 432
// buffers anew in each, and left out lines; and on the iPad one picture in three was drawn and two were the last one moved.
// What a tile holds is one mesh now (src/tile-sheet.js, src/chain-gl-sheets.js). Counted here, for his three views and for one of
// each kind of surface, in the disc, the half-plane, Klein's chart and the band; test/chain-gl-sheets.test.js counts more of them.

/** What a frame asks of the card: its draws, their corners, the buffers it makes and the bytes it sends. Given to the page before its own scripts. */
function askedOfCard() {
  const P = WebGL2RenderingContext.prototype, none = () => ({ draws: 0, corners: 0, made: 0, sent: 0 });
  let cur = none();
  const on = (name, see) => { const was = P[name]; P[name] = function (...a) { see(a); return was.apply(this, a); }; };
  on('drawArrays', (a) => { cur.draws++; cur.corners += a[2]; });
  on('drawArraysInstanced', (a) => { cur.draws++; cur.corners += a[2] * a[3]; });
  on('drawElements', (a) => { cur.draws++; cur.corners += a[1]; });
  on('drawElementsInstanced', (a) => { cur.draws++; cur.corners += a[1] * a[4]; });
  on('createBuffer', () => { cur.made++; });
  on('bufferData', (a) => { cur.sent += a[1] && a[1].byteLength ? a[1].byteLength : 0; });
  on('bufferSubData', (a) => { cur.sent += a[2] && a[2].byteLength ? a[2].byteLength : 0; });
  window.__asked = { take: () => { const c = cur; cur = none(); return c; } };
}

const KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93595_0.375_1_o0/3.93595_0.375_2_o1/3.93595_0.375_3_o2/3.93595_0.375_0/3.93595_0.375_0/3.93595_0.375_0&print=quotient&marks=0&v=3_-2.5818493_1.7666896152_1.8944498289';
const SEVEN = 'k=ooooooo&p=aAh.bBi.cCj.dDk.eEl.fFm.gGn.hio.jkp.mnq.lqr.opr&c=2_0_1_o0/2_0_2_o1/2_0_3_o2/2_0_4_o3/2_0_5_o4/2_0_6_o5/2_0_7_o6/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0/3.6_0_0&chart=klein&print=quotient&marks=0&v=1_3.0762492109_0.3854898908_2.07977473';
// (with the most draws, and the most millions of corners, that a frame of a drag may ask for. Before, on the first three: 1917 and 76, 540 and 19, 11 and 7.7.
// And the most copies whose places it sends, where the tiles are kept, src/stars-kept.js: his note of Wed 23 Dec 2026, 17:42, of 642 on the band,
// "it's not meeting the 60 fps. It's jumpy". There they were 11,600 until then, on 237 34,200, on 24∞ 10,500, and in the disc 13,500 and 8,400.
// The next three are of large stars and of cusps, which the first writing of that night laid as one mesh each, as fine as its nearest place: 16 million
// corners for the 7 that 234567 had asked for on the band, 47 for 12 in the log-radial view, and 15 for 9 on 24∞)
const VIEWS = [
  ['his view of Wed 23 Dec, 17:42: 642 on the band', 'ipad-chrome', 'k=642&p=012&c=&chart=band&print=quotient&marks=0&v=0_-1.3407997709_1.0604170791_-1.4863313936', 24, 4, 2300],
  ['237 on the band', 'ipad-chrome', 'k=237&chart=band&print=quotient&marks=0', 24, 4, 2400],
  ['642 in the half-plane', 'ipad-chrome', 'k=642&chart=uhp&print=quotient&marks=0', 24, 3, 1200],
  ['237 in the disc', 'ipad-chrome', 'k=237&print=quotient&marks=0', 24, 4, 2700],
  ['238 in the disc', 'ipad-chrome', 'k=238&print=quotient&marks=0', 24, 4, 2000],
  ['234567 on the band', 'ipad-chrome', 'k=234567&chart=band&print=quotient&marks=0', 90, 7, 3200],
  ['234567 in the log-radial view', 'ipad-chrome', 'k=234567&chart=log&print=quotient&marks=0', 48, 15],
  ['24∞ on the band', 'ipad-chrome', 'k=24i&chart=band&print=quotient&marks=0', 24, 10, 9000],
  ['his view of Tue 22 Dec, 14:07: Klein\'s shape', 'laptop', KLEIN, 170, 14],
  ['his view of Sat 19 Dec, 15:15: ooooooo in Klein\'s chart', 'ipad-chrome', SEVEN, 220, 4],
  ['his view of Sat 19 Dec, 20:08: ∗842', 'ipad-chrome', 'k=*842&p=k0-k1-k2&c=&print=quotient&marks=0&v=0_0.9635894411_0.4897225116_2.466596545', 24, 3],
  ['∗237, the most tiles', 'laptop', 'k=*237&print=quotient&marks=0', 24, 5],
  ['23∞, a tile that runs out to the rim, in the half-plane', 'laptop', 'k=23i&print=quotient&chart=uhp&marks=0', 40, 24],
  ['oooo on the band', 'ipad-chrome', 'k=oooo&print=quotient&chart=band&marks=0', 170, 6],
  ['222f, with an open end', 'pixel-10', 'k=222f&print=quotient&marks=0', 60, 3],
  ['3333 in the Pants', 'pixel-10', 'k=3333&print=pants&marks=0', 90, 3],
];

section('his notes of 19 and 22 Dec 2026 ("I\'m looking at Klein Quartic in the quotient view, and it\'s kind of slow"; "the quotient view looks nice, but it\'s extremely slow; it\'s like 29 frames per second on my iPad"): a moving frame of the Quotient, the Fan and the Pants is a few draws of a few million corners, makes nothing on the card and is drawn anew every time; the picture a hand leaves is the picture it had; and no line between two pieces is left out', async () => {
  const err0 = errors.length, rows = [], bad = [], left = [], stops = [];
  let klein = null;
  for (const [name, device, hash, mostDraws, mostCorners, mostCopies = Infinity] of VIEWS) {
    const { ctx, page } = await stepped(hash, device, [askedOfCard]);
    const got = await page.evaluate(async () => {
      const S = window.__step, D = window.__drive, fn = window.orbiflow, frames = [];
      for (let i = 0; i < 28; i++) {
        window.__asked.take(); await D.turn(i);
        const c = window.__asked.take();
        if (i > 2 && i < 17) frames.push({ ...c, by: fn.disc.renderPath() });
      }
      await S.frames(40);
      const top = (k) => Math.max(...frames.map((x) => x[k])), sc = fn.scene();
      return { draws: top('draws'), corners: top('corners') / 1e6, made: top('made'), sent: top('sent') / 1e6, by: [...new Set(frames.map((x) => x.by))], many: frames.length, tiles: sc && sc.tiles ? sc.tiles.length : 0, print: fn.state().print };
    });
    const said = `${name}: ${got.draws} draws, ${got.corners.toFixed(1)} million corners, ${got.made} buffers made, ${got.sent.toFixed(2)} MB sent, by ${got.by.join(' and ')}, ${got.tiles} tiles`;
    rows.push(said);
    // (its tiles' places alone are sent: 36 bytes each)
    if (!(got.draws > 3 && got.draws <= mostDraws && got.corners <= mostCorners && got.made === 0 && got.sent < 1 && got.sent * 1e6 / 36 <= mostCopies + 60 && got.by.length === 1 && got.by[0] === 'chain-gl' && got.many === 14)) bad.push(said);
    // the hand stops, stays and lets go: nothing in the picture changes by itself from there on
    const stop = await page.evaluate(async () => { const s = await window.__drive.stop(), { o } = window.__ink.grab(); let lit = 0; for (let i = 0; i < o.length; i += 300) if (o[i] + o[i + 1] + o[i + 2] > 0.1) lit++; return { ...s, lit: lit / (o.length / 300) }; });
    stops.push(`${name}: ${stop.eye.max.toFixed(1)}`);
    // (and the picture was there to be read)
    if (!(stop.lit > 0.2)) left.push(`${name}: ${(100 * stop.lit).toFixed(0)} % of the pane has a picture`);
    if (!(stop.eye.max <= 4)) left.push(`${name}: the colour of a cell changed by ${stop.eye.max.toFixed(1)} in CIELAB, of ${stop.cells} by more than 4`);
    if (hash === KLEIN) {
      await page.evaluate(async (h) => { location.hash = h; await window.__step.breathe(); await window.__step.frames(60); }, KLEIN);
      // The lines between the pieces: a row or a column crosses from one large piece to the next, its other shade, and between
      // the two something is darker than both.
      klein = await page.evaluate(() => {
        const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w;
        const PAL = [[[0x4A, 0x89, 0xB8], [0x1F, 0x55, 0x80]], [[0x44, 0xA0, 0x8C], [0x1D, 0x6B, 0x5B]], [[0xD9, 0x94, 0x45], [0xA3, 0x5E, 0x18]], [[0xC4, 0x6B, 0x6B], [0x87, 0x3A, 0x3A]], [[0x88, 0x69, 0xB0], [0x54, 0x3A, 0x78]], [[0x7A, 0xA3, 0x6B], [0x48, 0x6C, 0x3B]]];
        const dark = (i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2], kind = (i) => { for (let q = 0; q < PAL.length; q++) for (let s = 0; s < 2; s++) { const c = PAL[q][s]; if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 24) return 2 * q + s; } return -1; };
        let crossed = 0, bare = 0;
        const along = (from, step, n) => {
          let last = -1, long = 0, gap = 0, least = 255, was = -1;                // (the piece before the gap, how long it ran, the gap and its darkest)
          for (let k = 0, run = 0, cur = -1; k < n; k++) {
            const i = 4 * (from + k * step), q = kind(i);
            if (q >= 0 && q === cur) { run++; if (run === 24 && was >= 0) { if (long >= 24 && gap <= 14 && was !== q && (was >> 1) === (q >> 1)) { crossed++; if (least > dark(i) * 0.86 && least > 0.86 * last) bare++; } was = -1; } continue; }
            if (cur >= 0) { was = cur; long = run; last = dark(4 * (from + (k - 1) * step)); gap = 0; least = 255; cur = -1; }
            if (q >= 0) { cur = q; run = 1; } else { gap++; least = Math.min(least, dark(i)); }
          }
        };
        for (let y = 0; y < h; y += 5) along(y * w, 1, w);
        for (let x = 0; x < w; x += 5) along(x, w, h);
        return { crossed, bare };
      });
    }
    await ctx.close();
  }
  // zoomed in past 16 (the deep camera): the picture is pieces and lines there too. (Until then the pieces were taken for lying
  // beyond the scene's end, and it was bare ground with the lines on it)
  const deep = [];
  for (const [name, hash] of [['Klein\'s shape at 40', `${KLEIN}&z=40`], ['∗842 at 40', 'k=*842&print=quotient&marks=0&z=40'], ['23∞ at 30', 'k=23i&print=quotient&marks=0&z=30&v=0_1.2_0.3_0.4'], ['oooo in Klein\'s chart at 24', 'k=oooo&print=quotient&chart=klein&marks=0&z=24']]) {
    const { ctx, page } = await stepped(hash, 'ipad-chrome');
    deep.push([name, ...await page.evaluate(() => {
      // (a shot lays the pane's canvases on white; and the dark theme's own ground)
      const d = window.orbiflow.shot().data;
      let n = 0, bare = 0;
      for (let i = 0; i < d.length; i += 4 * 97) { n++; if ([[255, 255, 255], [19, 19, 23]].some((g) => Math.abs(d[i] - g[0]) + Math.abs(d[i + 1] - g[1]) + Math.abs(d[i + 2] - g[2]) < 14)) bare++; }
      return [bare / n, window.orbiflow.state().zoom];
    })]);
    await ctx.close();
  }
  // a slider that moves something in sight, no mark shown and the scissors off: the target on its cut's card is not lit (it is where
  // nothing in sight has moved: a frame of these prints has the tiles alone, and what stood in them before is asked for)
  const target = [];
  for (const [name, hash] of [['oooo', 'k=oooo&print=quotient&marks=0'], ['o22', 'k=o22&print=quotient&marks=0'], ['2222f in the Pants', 'k=2222f&print=pants&marks=0'], ['oooo in the Voronoi print', 'k=oooo&print=chain&marks=0']]) {
    const { ctx, page } = await stepped(hash, 'laptop');
    target.push([name, ...await page.evaluate(async () => {
      const S = window.__step;
      await S.frames(60);
      const el = document.querySelector('#cards .card input[type=range]');
      if (!el) return [-1, false];
      const was = window.orbiflow.state().address;
      for (let i = 1; i < 6; i++) { el.value = String(+el.value + 0.04 * (el.max - el.min)); el.dispatchEvent(new Event('input', { bubbles: true })); await S.frame(); }
      await S.frames(30);
      return [document.querySelectorAll('#cards .card .show[data-far="1"]').length, window.orbiflow.state().address !== was];
    })]);
    await ctx.close();
  }
  ok(target.every(([, lit, moved]) => !lit && moved), 'a slider of a cut that is in sight lights no target on its card, with no mark shown and the scissors off', `(${target.map(([name, lit, moved]) => `${name}: ${lit} lit${moved ? '' : ', the slider moved nothing'}`).join('; ')})`);
  ok(deep.every(([, bare, zoom]) => bare < 0.02 && zoom > 16), 'zoomed in past 16 the picture is pieces with lines between them, and no bare ground', `(${deep.map(([name, bare, zoom]) => `${name}: ${(100 * bare).toFixed(1)} % ground at ${Math.round(zoom)}`).join('; ')})`);
  ok(!bad.length, `a moving frame of what is laid tile by tile: a few draws, a few million corners, nothing made on the card, the places of the tiles sent and no more, and every picture of the drag drawn anew (${VIEWS.length} views: his four; the most tiles; a cusp in the half-plane; the band and the disc; an open end; the Pants)`, bad.length ? bad.join(' | ') : `(${rows.join('; ')})`);
  ok(!left.length, 'the picture a hand leaves is the picture it had: from the moment it stops no cell of 8 px changes its colour by more than 4 in CIELAB, where 2 is just seen', left.length ? left.join(' | ') : `(the most that a cell changed: ${stops.join('; ')})`);
  ok(klein && klein.crossed > 300 && klein.bare === 0, 'at Klein\'s shape a line runs between every two pieces of one pair of pants: where a row or a column goes from one large piece to the next there is something darker than both between them', klein ? `(${klein.crossed} crossings, ${klein.bare} of them with no line)` : '');
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
