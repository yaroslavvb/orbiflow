import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { ballAt } from '../helpers/ball-at.mjs';
import { section, errors, ok, openBare, rest, waitFrames } from '../harness.mjs';
import { markMost } from '../../../src/marks.js';

// His notes of Sat 19 Dec 2026, 12:59 ("If I do shift-drag, it should rotate the circle, and it should snap to points of interest. So if there are points of symmetry, it should automatically snap to them"), and Tue 22 Dec, 17:24 ("maybe a
// command drag will rotate around a center. and also add snapping"). Until Sun 27 Dec the stops stood at 45, 60, 90 … degrees from where the hand began, whatever the pattern was, and Cmd slid the picture. Here a mouse turns eight pictures; which
// thing of each is to stand upright, and whether it does, is read off the page's own scene. test/turn-stops.test.js has every surface and chart, test/turn-hand.test.js how the picture goes there, test/turn-sign.test.js the sign.

/**
 * What the page's scene says of a thing near the middle of the picture: `row`, the two points of symmetry nearest to it; `mirror`, the nearest one; `far`, infinity on Riemann's sphere; `head`, the point nearest to the head of a ring.
 * → { a, r, at }: how many degrees it is askew, from level or upright by itself, or from straight above the middle, below it or beside it; how far it is, px; and where in the window its points are.
 */
const seenFrom = (P, what) => P.evaluate((what) => {
  const o = window.orbiflow, D = o.disc, H = o.state().kind === 'H', b = document.getElementById('c2').getBoundingClientRect(), mid = [D.cx(), D.cy()], deg = (y, x) => (Math.atan2(y, x) * 180) / Math.PI;
  const on = ([x, y]) => [b.left + x, b.top + y], off = ([x, y]) => Math.hypot(x - mid[0], y - mid[1]), cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], (H ? -1 : 1) * (p[0] * q[1] - p[1] * q[0])];
  if (what === 'far') { const r = D.euclidGeom().riemannView, x = -D.Rpx() * r[2], y = D.Rpx() * r[5]; return { a: deg(-y, x), r: Math.hypot(x, y), at: [on([mid[0] + x, mid[1] + y])] }; }
  o.shot(); const sc = o.scene();
  if (what === 'mirror') { const [n, d] = (sc.segs?.length ? sc.segs.map(([p, q]) => cross(p, q)) : sc.mirrors.map((l) => l.n)).map((n) => [n, Math.abs(n[2]) / Math.hypot(n[0], n[1])]).sort((m, n) => m[1] - n[1])[0]; return { a: deg(n[1], n[0]), r: d * 200, at: [] }; }
  const all = sc.cones.filter((c) => !c.port).map((c) => ({ p: c.p, s: D.toScreen(c.p) })).filter((c) => c.s).sort((c, d) => off(c.s) - off(d.s)), above = (s) => deg(mid[1] - s[1], s[0] - mid[0]);
  if (what === 'head') { const [c] = all.sort((c, d) => Math.abs(above(c.s) - 90) - Math.abs(above(d.s) - 90)); return { a: above(c.s), r: off(c.s), at: [on(c.s)] }; }
  const [c, d] = all, n = cross(c.p, d.p); return { a: deg(n[1], n[0]), r: off(c.s), at: [on(c.s), on(d.s)] };
}, what);
/** How many degrees off from upright or level that is. */
const askew = (a) => Math.abs(a - 90 * Math.round(a / 90));
/** How many pixels of the sign's yellow stand on the canvas over the picture, and how many of them at the ring round each of these places. */
const yellow = async (P, at) => P.evaluate(([at, R]) => {
  const c = document.getElementById('tc-over'), ring = at.map(() => 0); if (c.hidden || !c.width) return { all: 0, ring };
  const b = c.getBoundingClientRect(), k = c.width / b.width, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let all = 0;
  for (let j = 0, i = 0; j < c.height; j++) for (let l = 0; l < c.width; l++, i += 4) if (d[i + 3] > 60 && d[i] > 180 && d[i + 1] > 140 && d[i + 2] < 120) { all++; at.forEach(([x, y], q) => { const r = Math.hypot(l / k - x + b.left, j / k - y + b.top); if (Math.abs(r - R) < 3) ring[q]++; }); }
  return { all, ring };
  // (a ring goes round the mark there, 2.4 times as large as the picture's largest one: src/turn-sign.js. That size is asked of the page's own rule, for it has changed twice, on 28 and on 29 Dec 2026)
}, [at, 2.4 * markMost(...await P.evaluate(() => { const c = document.getElementById('tc-over'); return [c.clientWidth, c.clientHeight]; }))]);

section('his notes of Sat 19 and Tue 22 Dec 2026: Shift and a drag, or Cmd and a drag, turn the Pattern about its middle, and it comes to rest where a mirror or two points of symmetry stand upright or level, or one straight above the middle; what stands so is shown while the hand is down, and it stays as it is let go', async () => {
  const err0 = errors.length, front = ballAt(0.5);
  for (const [sig, more, key, what, says] of [
    ['*642', 'chart=disc', 'Shift', 'mirror', 'its nearest mirror upright'], ['3333', 'chart=disc', 'Meta', 'row', 'the two points nearest to the middle one above the other'], ['237', 'chart=klein', 'Shift', 'row', 'the two points nearest to the middle one above the other'],
    ['642', 'chart=equi', 'Meta', 'row', 'the two points nearest to the middle one above the other'], ['532', 'chart=globe', 'Shift', 'row', 'the two points nearest to the middle one above the other'], ['442', 'chart=plane', 'Meta', 'row', 'its rows upright'],
    ['2222', `chart=riemann&ball=${front}`, 'Shift', 'far', 'the plane\'s infinity straight above the middle'], ['22i', 'chart=ring', 'Meta', 'head', 'a cone point at the head of the ring'],
  ]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `k=${sig}&${more}&print=quotient&marks=1`), name = `${sig}, ${more.split('&')[0]}, ${key === 'Meta' ? 'Cmd' : key}`;
    await rest(P);
    const mid = await P.evaluate(() => { const D = window.orbiflow.disc, b = document.getElementById('c2').getBoundingClientRect(); return [b.left + D.cx(), b.top + D.cy()]; });
    // (slid aside first by a drag with no key, as a picture stands that a hand has been at)
    await P.mouse.move(...mid); await P.mouse.down();
    for (let i = 1; i <= 8; i++) { await P.mouse.move(mid[0] + 9 * i, mid[1] - 5 * i); await waitFrames(P, 1); }
    await P.waitForTimeout(150); await P.mouse.up(); await rest(P);
    // (a row and a mirror are told by their normal, which lies level where they stand upright; the hand goes round by so much that the thing stands so, and 1.3 degrees on)
    const was = await seenFrom(P, what), upright = what === 'row' || what === 'mirror' ? 0 : 90, by = ((upright - was.a - 40 + 720) % (upright ? 360 : 180)) + 40, at = (deg) => { const a = (deg * Math.PI) / 180, r = 240; return [mid[0] + r * Math.cos(a), mid[1] - r * Math.sin(a)]; };
    await P.keyboard.down(key); await P.mouse.move(...at(20)); await P.mouse.down();
    for (let i = 1, n = 30; i <= n; i++) { await P.mouse.move(...at(20 + ((by + 1.3) * i) / n)); await waitFrames(P, 1); }
    await rest(P); await waitFrames(P, 20);
    const stands = await seenFrom(P, what), sign = await yellow(P, stands.at);
    ok(askew(stands.a - upright) < 0.02 && Math.abs(stands.r - was.r) < 1.5, `${name} and a drag: the picture turns about its middle and comes to rest with ${says}, the hand 1.3° past that`, `(${askew(was.a).toFixed(1)}° askew before, and ${askew(stands.a).toFixed(3)}° now)`);
    ok(stands.at.length ? sign.ring.every((n) => n > 60) : sign.all > 600, `${name}: what stands so is ${stands.at.length ? 'ringed' : 'lit'} while the hand is down`, `(${sign.ring.join(' and ')} px of the sign round it, ${sign.all} in all)`);
    await P.mouse.up(); await P.keyboard.up(key); await rest(P); await waitFrames(P, 20);
    const left = await seenFrom(P, what), gone = await yellow(P, left.at);
    ok(Math.abs(left.a - stands.a) < 1e-6 && gone.all === 0, `${name}: it stays as it is let go, and the sign goes`, `(${Math.abs(left.a - stands.a).toFixed(4)}° on, ${gone.all} px of the sign)`);
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing is thrown', errors.slice(err0).join('; ').slice(0, 300));
}, 14);
