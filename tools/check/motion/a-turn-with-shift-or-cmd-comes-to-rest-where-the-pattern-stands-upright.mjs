import { contextOf, pick as pickDevices } from '../../lib/devices.mjs';
import { decodePng } from '../../lib/png.mjs';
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

// His note of Fri 1 Jan 2027, 15:39: "I want full featured controls in the unfolding shape menu. I think I'm missing the rotation around the third axis, like around the axis that's perpendicular to the screen". It is the same hand on what stands in space: the closed figure and one that Unfold
// has part of the way open (src/gl3.js), and the patch of Zip it up (src/zipview-hand.js). What is asked here is the picture itself: is its outline that of before, turned as far as the hand went? test/figure-turn.test.js has every kind of figure, every place of Unfold's way and every pointer.
/** What of the window, `r` px round a place of it, is not the ground: { n, so many of the screen's pixels;  is(u, v), is the one that is so far from their middle among them }. */
const outlineOf = async (P, [x, y], r) => {
  const clip = { x: Math.round(x - r), y: Math.round(y - r), width: 2 * r, height: 2 * r }, { width: w, height: h, rgba: d } = decodePng(await P.screenshot({ clip })), k = w / clip.width, by = new Map(), on = new Uint8Array(w * h);
  for (let i = 0; i < d.length; i += 4 * 7) { const c = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; by.set(c, (by.get(c) || 0) + 1); }
  const ground = [...by].sort((a, b) => b[1] - a[1])[0][0], g = [ground >> 16, (ground >> 8) & 255, ground & 255]; let n = 0, mx = 0, my = 0;
  for (let j = 0, i = 0; j < h; j++) for (let l = 0; l < w; l++, i++) if (Math.hypot(l - w / 2, j - h / 2) < 0.97 * r * k && Math.max(...g.map((v, c) => Math.abs(d[4 * i + c] - v))) > 12) { on[i] = 1; n++; mx += l; my += j; }
  mx = Math.round(mx / n); my = Math.round(my / n); return { n, w, is(u, v) { const x = mx + Math.round(u), y = my + Math.round(v); return x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1; } };
};
/** How far the line between the two halves of oo, the green and the blue, is from level or upright, degrees anticlockwise: by the places about the middle, clear of its colored rims, that have the one some px to one side of them and the other to the other. */
const halvesOf = async (P, [x, y], r) => {
  const clip = { x: Math.round(x - r), y: Math.round(y - r), width: 2 * r, height: 2 * r }, { width: w, height: h, rgba: d } = decodePng(await P.screenshot({ clip })), s = Math.round((6 * w) / clip.width), at = [];
  const half = (i, j) => { const o = 4 * (j * w + i), by = d[o + 2] - d[o + 1]; return by > 25 ? 1 : by < -8 ? -1 : 0; };
  for (let j = s; j < h - s; j += 2) for (let i = s; i < w - s; i += 2) if (Math.hypot(i - w / 2, j - h / 2) < w / 4) if (half(i - s, j) * half(i + s, j) < 0 || half(i, j - s) * half(i, j + s) < 0) at.push([i, j]);
  const [mx, my] = [0, 1].map((k) => at.reduce((sum, p) => sum + p[k] / at.length, 0)); let xx = 0, xy = 0, yy = 0; for (const [i, j] of at) { xx += (i - mx) ** 2; xy += (i - mx) * (my - j); yy += (my - j) ** 2; }
  const a = (Math.atan2(2 * xy, xx - yy) * 90) / Math.PI; return a - 90 * Math.round(a / 90);
};
/** How much of the outline `is` is beside the outline `was` turned by so much anticlockwise about its middle, a part of it. */
const beside = (was, is, by) => { const c = Math.cos(by), s = Math.sin(by), R = Math.ceil(0.75 * is.w); let off = 0; for (let v = -R; v <= R; v += 2) for (let u = -R; u <= R; u += 2) if (is.is(u, v) !== was.is(u * c - v * s, u * s + v * c)) off++; return (4 * off) / is.n; };
section('his note of Fri 1 Jan 2027: Shift and a drag, or Cmd and a drag, turn what stands in space about the line of sight, as they turn the Pattern: the closed figure, one that Unfold has part of the way open, under the scissors, and the patch of Zip it up; it comes to rest upright, and the address has it', async () => {
  const err0 = errors.length, DEG = Math.PI / 180, popped = [];
  for (const [what, hash, key, hand, due] of [
    ['his own view of it', 'k=oo&print=quotient&eye=0.059_0.563_1_1.012&put=-0.041_0.012&sv=double', 'Shift', 75, 75], ['the double torus, part of the way open', 'k=oo&print=quotient&unf=0.45', 'Meta', 75, 75], ['a plate, nearly flat', 'k=*632&print=quotient&unf=0.3', 'Shift', -130, -130],
    ['a mug', 'k=o&sv=coffee_mug&eye=-0.32_0.2_0.75', 'Meta', -91.3, -90], ['a ball under Plain', 'k=23i&coat=plane', 'Shift', 181.3, 180], ['a pillow under the scissors', 'k=3333&print=quotient&dec=1', 'Meta', 91.3, 90], ['the patch of Zip it up', 'k=2223&print=quotient&zip=1', 'Shift', 91.3, 90],
  ]) {
    const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), `${hash}&tab=surface&marks=0`), zip = /zip=/.test(hash);
    await rest(P); if (zip) await P.waitForFunction(() => { const z = window.orbiflow.zip.state(); return z.open && z.drawn && !z.busy && !document.getElementById('zip-stage').style.opacity; }, null, { timeout: 30000 }); await waitFrames(P, 10);
    const { mid, r } = await P.evaluate((zip) => { const { stage } = window.orbiflow, b = document.getElementById(zip ? 'zipc' : 'c3').getBoundingClientRect(), cam = stage.camera(), { x, y } = zip ? { x: (b.height * cam.openAspect) / 2, y: b.height / 2 } : stage.project(cam.target); return { mid: [b.left + x, b.top + y], r: Math.round(0.4 * b.height) }; }, zip);
    const words = () => P.evaluate(() => { const q = new URLSearchParams(location.hash.slice(1)); return { eye: (q.get('eye') || '').split('_').map(Number), patch: q.get('patch'), sel: window.orbiflow.state().sel.length, unf: q.get('unf') }; }), at = (deg) => [mid[0] + 0.8 * r * Math.cos(deg * DEG), mid[1] - 0.8 * r * Math.sin(deg * DEG)];
    const pops = () => P.evaluate(() => window.orbiflow.fidelity.get().events.filter((e) => !(e.dtMs > 1000)).map((e) => e.channel || e.kind)), was = await outlineOf(P, mid, r), said = await words(), had = (await pops()).length;
    await P.keyboard.down(key); await P.mouse.move(...at(20)); await P.mouse.down(); for (let i = 1, n = 36; i <= n; i++) { await P.mouse.move(...at(20 + (hand * i) / n)); await waitFrames(P, 1); }
    await rest(P); await waitFrames(P, 20); await P.mouse.up(); await P.keyboard.up(key); await rest(P); await waitFrames(P, 20); await P.mouse.move(mid[0], mid[1] + 1.2 * r); await P.waitForTimeout(700);
    popped.push(...(await pops()).slice(had).map((e) => `${what}: ${e}`)); const is = await outlineOf(P, mid, r), off = beside(was, is, due * DEG), still = beside(was, is, 0), now = await words(), [, , , roll = 0, rolled = 0] = now.eye, name = `${what}, ${key === 'Meta' ? 'Cmd' : key} and a drag by ${hand}°`;
    ok(off < 0.03 && still > 3 * off, `${name}: the picture is the one of before, turned by ${due}°`, `(${(100 * off).toFixed(1)}% of its outline beside that, and ${(100 * still).toFixed(0)}% beside the one that had not turned)`);
    const turned = ((roll - (said.eye[3] || 0)) / DEG + 540) % 360 - 180, one = Math.abs(((turned - due + 540) % 360) - 180) < 0.1, shut = !/unf=/.test(hash) || Math.abs(((rolled / DEG - due + 540) % 360) - 180) < 0.1;
    ok((zip ? !!now.patch && !said.patch : one && shut) && now.sel === said.sel, `${name}: the address has that, and nothing is chosen`, JSON.stringify(now));
    // (the key that puts the eye home puts it back)
    await P.keyboard.press('0'); await rest(P); await P.waitForTimeout(900); const home = await words();
    ok(zip ? !home.patch : !home.eye[0], `${name}: the key 0 brings it home`, JSON.stringify(home));
    // (and out of a turn that runs on: until Sat 2 Jan 2027 the patch went home and turned on from there)
    await P.mouse.move(...mid); await P.keyboard.down('Shift'); for (let i = 0; i < 3; i++) await P.mouse.wheel(0, 100); await P.keyboard.up('Shift'); await P.keyboard.press('0'); await rest(P); await P.waitForTimeout(900); const again = await words();
    ok(zip ? !again.patch : !again.eye[0], `${name}: and out of three notches of a wheel with Shift`, JSON.stringify(again));
    await ctx.close();
  }
  // (part of the way open it rests as its tile will lie. The line between the two halves of oo, the green and the blue, lay 26 degrees from level where a hand let go of it, until Sat 2 Jan 2027)
  const { ctx, page: P } = await openBare(contextOf(pickDevices('laptop')[0]), 'k=oo&print=quotient&unf=0.35&tab=surface&marks=0'); await rest(P); await waitFrames(P, 10);
  const { mid, r } = await P.evaluate(() => { const { stage } = window.orbiflow, b = document.getElementById('c3').getBoundingClientRect(), { x, y } = stage.project(stage.camera().target); return { mid: [b.left + x, b.top + y], r: Math.round(0.4 * b.height) }; }), at = (deg) => [mid[0] + 0.8 * r * Math.cos(deg * DEG), mid[1] - 0.8 * r * Math.sin(deg * DEG)];
  const was = await halvesOf(P, mid, r), by = -was + 1.4 * Math.sign(-was); await P.mouse.move(...at(20)); await P.keyboard.down('Shift'); await P.mouse.down(); for (let i = 1; i <= 40; i++) { await P.mouse.move(...at(20 + (by * i) / 40)); await waitFrames(P, 1); }
  await rest(P); await waitFrames(P, 30); await P.mouse.up(); await P.keyboard.up('Shift'); await rest(P); await waitFrames(P, 10); const is = await halvesOf(P, mid, r);
  ok(Math.abs(was) > 8 && Math.abs(is) < 1, 'part of the way open the double torus rests as its tile will lie, the line between its two halves level or upright', `(${was.toFixed(1)}° from that as it opens, and ${is.toFixed(1)}° where a hand that is 1.4° past it lets go)`);
  await ctx.close();
  ok(!popped.length, 'and nothing pops, by the page\'s own meter', popped.join('; '));
  ok(errors.length === err0, 'and nothing is thrown', errors.slice(err0).join('; ').slice(0, 300));
}, 12);
