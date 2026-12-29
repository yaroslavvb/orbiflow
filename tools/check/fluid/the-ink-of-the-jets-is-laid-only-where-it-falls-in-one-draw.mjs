import { pick as pickDevices } from '../../lib/devices.mjs';
import { pictureOf, picturesApart } from '../../lib/stepped-page.mjs';
import { section, errors, ok } from '../harness.mjs';
import { HIS_3333 } from '../helpers/his-3333.mjs';
import { HIS_632 } from '../helpers/his-632.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

const JETS_VIEWS = [
  ['3333 in the half-plane, a third of a period (his view)', HIS_3333 + '&tc=t3.1.0.0'], ['632, a sixth and two sixths (his view)', HIS_632 + '&tc=t6.1.2'],
  ['3333 in the half-plane', HIS_3333], ['3333 on the disc, a third', 'k=3333&chart=disc&print=jets&tc=t3.1.0.0'], ['33333 in Klein\'s disc, a third', 'k=33333&chart=klein&print=jets&tc=t6.2.2.0.0'],
  ['23∞ in the half-plane', 'k=23i&chart=uhp&print=jets'], ['∗238 in its three colours', 'k=*238c&print=jets'], ['2222, two colours', 'k=2222&print=jets&tc=c2.1.0.0'],
  ['22∗, half a period', 'k=22*&print=jets&tc=t6.3.0.0'], ['6•', 'k=6.&print=jets'], ['4∗2 close up', 'k=4*2&print=jets&z=3.5'],
];
section('his notes of Sat 12 Dec 2026, 08:30, and Fri 11 Dec, 10:23, from the iPad ("I\'m scrolling on 33333 and it\'s actually quite slow right now. It\'s jerky"; "a lot of skips when I\'m scrolling, this was the 632 jets animation, with the time offset"): the ink of the Jets is laid only where it falls, in one draw, and the picture is the one that passes over the whole piece lay', async () => {
  const err0 = errors.length, ipad = pickDevices('ipad-chrome')[0], rows = [], said = [], passes = [];
  for (const [name, hash] of JETS_VIEWS) {
    const a = await steppedAt(ipad, hash, 'tier=0&opt=fluid.inkTiles:0'), b = await steppedAt(ipad, hash, 'tier=0');
    const shots = [];
    for (const { page } of [a, b]) {
      const most = await page.evaluate(async () => {
        const S = window.__step, tiles = [];
        await S.frames(60); await S.made();
        S.hand = S.sway();
        // (a draw over tiles is known by its program, which lays their corners. By the number of its corners, six to each tile of a square, it was until
        // Sat 26 Dec 2026: the stars are drawn as squares of six since, and now and then as many as such a square has tiles)
        for (const gl of S.gls) {
          const draw = gl.drawArrays;
          gl.drawArrays = function (...a) { if ((S.sources.get(this.getParameter(this.CURRENT_PROGRAM)) || []).some((s) => s.includes('tileTexels('))) tiles[tiles.length - 1]++; return draw.apply(this, a); };
        }
        const f = await S.frames(14, () => { tiles.push(0); S.hand(); });
        return { passes: Math.max(...f.map((x) => x.draws)), tiles: Math.max(...tiles), ink: (window.orbiflow.fluid().ink || {}) };
      });
      const before = await pictureOf(page, { hand: true });
      shots.push({ most, before, now: await pictureOf(page, { hand: true }) });
    }
    await a.ctx.close(); await b.ctx.close();
    const [A, B] = shots, off = picturesApart(A.now, B.now), moved = picturesApart(B.before, B.now);
    said.push(`${name} ${off.mean.toFixed(3)} (${moved.mean.toFixed(1)})`);
    passes.push(`${name} ${A.most.passes} → ${B.most.passes}`);
    // (the piece's picture, and the closer one of a zoom)
    if (!(B.most.ink.tiles && !B.most.ink.failed && !A.most.tiles && B.most.tiles >= 1 && B.most.tiles <= 2 && B.most.passes <= A.most.passes)) rows.push(`${name}: ${B.most.tiles} draws over tiles in a frame and ${B.most.passes} passes, where the passes alone take ${A.most.passes}`);
    if (!(off.mean <= 0.2 && off.far <= 2e-4 && moved.mean > 20 * off.mean && moved.mean > 1)) rows.push(`${name}: the two pictures are ${off.mean.toFixed(3)} levels apart, ${(100 * off.far).toFixed(3)} % of the pixels by more than 24, and a frame of the drag changes ${moved.mean.toFixed(2)}`);
  }
  ok(rows.length === 0 && said.length === JETS_VIEWS.length, 'at the iPad\'s size, after a second at rest and a quarter of a second in the hand, the ink laid over the tiles that it falls on makes the picture that the passes over the whole piece make (within 0.2 of 255 levels on the mean), in one draw for the piece and one for its close-up, over the charts, the plane, a strip, a rosette and a cusp, with offsets and colours and without',
    rows.length ? rows.join('; ') : `(levels apart, and in brackets what one frame of the drag changes: ${said.join('; ')}. The most draws in a frame, by passes → by tiles: ${passes.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 12);
