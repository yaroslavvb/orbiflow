import { section, errors, ok } from '../harness.mjs';
import { steppedByHand } from '../helpers/stepped.mjs';

// His note of Sun 27 Dec 2026, 20:31, was of ∗332 half open. Since that night such a ball goes all the way round under a hand, and what was hidden is seen, from within, through where no copy has come yet. The shutter smeared it by the way
// that the near half would have gone there. A frame of a drag at the ball's rim, where a hand turns it and rolls it at once, is laid beside the light of thirty sharp pictures along its way, and what each pixel shows of it is told by where the
// copies lie. And where the one half gives way to the other in that time, or to bare ground: there the borders are. Until the second reader of this looked there (Mon 28 Dec 2026) what is soft of a line in front went as what lies within does, and
// the half of the tile's own border that lies beside its sheet: by the rim of × pale rectangles stood in its smear. (The class, every ball at places all over the globe, is in test/slide-within.test.js, by the shader's own lines.) And a turn with Shift that comes to rest is lit there too: src/open-upright.js, test/open-upright.test.js.
const BALLS = [
  ['his ∗332', 'k=*332&print=scrolls&marks=1&v=-0.5361237_0.2963859_0.0497253_0.7888309', 0.849672299431459, '-0.9966861_0_0.069093_0.0429302', [0, -40], [0.6, 0.55]],
  ['∗532 in the Commas', 'k=*532&print=commas', 0.8, '0.97214_0.194428_0_0.130526', [0, -36], [0.65, 0.45]],
  ['∗432 in the Weave', 'k=*432&print=weave', 0.75, '0.896845_0.358738_0_0.258819', [0, -40], [0.6, 0.5]],
  ['× as its copy sets out, in several moments', 'k=x&print=pebbles', 0.52, '0.0864072_0.288024_0_0.953717', [-30, 39], [0.5, -0.2], 'front'],
];
/** In the page: the ball opened there, with every picture of it told. */
const opened = async (page, j) => page.evaluate(async (j) => {
  const S = window.__step, O = window.orbiflow, st = O.stage, own = (window.__own = st.setTorusUnfold); st.setTorusUnfold = (f, quiet) => { window.__told = f; return own(f, quiet); };
  for (let k = 0; k < 60; k++) { await S.frames(10); const u = O.unfold.state(); if (u.open && u.drawn && !u.playing && Math.abs(u.j - j) < 1e-9) break; }
  await S.frames(60); await S.breathe(); await S.made(); await S.frames(30);
}, j);

section('his note of Sun 27 Dec 2026, 20:31, of a half open ball: what is seen of it from within goes through the shutter along its own way, and a turn that comes to rest there is lit by what stands upright', async () => {
  const err0 = errors.length, off = []; let refused = 0;
  for (const [name, hash, j, hand, drag, at, what = 'within'] of BALLS) {
    const { ctx, page } = await steppedByHand(`${hash}&tab=surface&unf=${j}&hand=${hand}`, 'laptop'); await opened(page, j);
    const got = await page.evaluate(async ([drag, at]) => {
      const S = window.__step, st = window.orbiflow.stage, c3 = document.getElementById('c3'), s = st.sheetSeen(), x = s.left + s.x + at[0] * s.r, y = s.top + s.y + at[1] * s.r, el = document.elementFromPoint(x, y), lays = [];
      const send = (type, X, Y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: X, clientY: Y, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      const W = c3.width, H = c3.height, cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), cx = cv.getContext('2d', { willReadFrequently: true }), bg = getComputedStyle(document.body).backgroundColor;
      const grab = () => { cx.fillStyle = bg; cx.fillRect(0, 0, W, H); cx.drawImage(c3, 0, 0); return cx.getImageData(0, 0, W, H).data; };
      await S.frame(() => send('pointerdown', x, y)); let made = null;
      for (let i = 1; i <= 8; i++) { await S.frame(() => send('pointermove', x + i * drag[0], y + i * drag[1])); lays.push(window.__told.hand.by.slice()); if (i === 8) made = new Uint8ClampedArray(grab()); }
      // (the ball x of the last step ago: turned back about the axis of that step)
      const { steps, moments } = st.blurInfo(), told = window.__told, [A, B] = lays.slice(-2), mul = (P, Q) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((k) => P[3 * i] * Q[k] + P[3 * i + 1] * Q[3 + k] + P[3 * i + 2] * Q[6 + k])), turnedBack = (M) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((k) => M[3 * k + i]));
      const M = mul(B, turnedBack(A)), angle = Math.acos(Math.max(-1, Math.min(1, (M[0] + M[4] + M[8] - 1) / 2))), l = 2 * Math.sin(angle), n = [(M[7] - M[5]) / l, (M[2] - M[6]) / l, (M[3] - M[1]) / l];
      const by = (x) => { const c = Math.cos(-x * angle), s = Math.sin(-x * angle), k = 1 - c, [u, v, w] = n; return mul([c + k * u * u, k * u * v - s * w, k * u * w + s * v, k * u * v + s * w, c + k * v * v, k * v * w - s * u, k * u * w - s * v, k * v * w + s * u, c + k * w * w], B); };
      // the light of the sharp pictures, each by what the page's exposure gives it (exposure.js, exposureShare)
      const N = 30, e = Math.max(0, steps - 1), share = (x) => (x >= 1 + e ? 1 : x < e ? (x * x) / (2 * e) : x <= 1 ? x - e / 2 : 1 - (1 + e - x) ** 2 / (2 * e)), sum = new Float32Array(3 * W * H), lin = Float32Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      st.setMotion({ shutter: 0 }); for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N) * (1 + e), w = share(((i + 1) / N) * (1 + e)) - share((i / N) * (1 + e)); window.__own({ ...told, hand: { ...told.hand, by: by(a) } }); st.render(performance.now()); const d = grab(); for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) sum[3 * p + c] += w * lin[d[4 * p + c]]; }
      st.setMotion({ shutter: 2 }); window.__own(told); await S.frame(() => send('pointerup', x + 8 * drag[0], y + 8 * drag[1])); await S.frames(20);
      // which half a pixel shows: is there a copy over it on the near one, or on the far one? By the lines between the tile's corners, seen from the ball's middle (of a tile that is half of the ball, ×, as far as ten degrees from its edge). The camera is asked of the page: where it has three places of the tile
      const at3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], camera = (q) => { window.__own({ ...told, hand: { ...told.hand, by: q } }); const seen = st.lyingAt(), of = st.sheetSeen(), col = at3.map((p) => { const a = seen(p), b = a ?? seen(p.map((v) => -v)), s = a ? 1 : -1, u = (s * (b[0] - of.x)) / of.r, v = (s * (of.y - b[1])) / of.r; return [u, v, s * Math.sqrt(Math.max(0, 1 - u * u - v * v))]; }); return [0, 1, 2].flatMap((i) => col.map((c) => c[i])); };
      const cam = [0, 0.5, 1].map((s) => camera(by(s * (1 + e)))); window.__own(told); const of = st.sheetSeen(), { shape, tile } = told, { copies, flat: { uv } } = shape, ring = (copies.ring ?? Array.from({ length: uv.length / 2 }, (_, i) => { const r = uv[2 * i] ** 2 + uv[2 * i + 1] ** 2; return [(2 * uv[2 * i]) / (1 + r), (2 * uv[2 * i + 1]) / (1 + r), (1 - r) / (1 + r)]; })).map(([a, b, c]) => { const m = 1 / Math.max(c, Math.hypot(a, b) / 6); return [a * m, b * m]; }).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const half = (list) => { const o = []; for (const p of list) { while (o.length > 1) { const [a, b] = o.slice(-2); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; o.pop(); } o.push(p); } return o.slice(0, -1); }, round = [...half(ring), ...half([...ring].reverse())], lines = round.map((p, i) => { const q = round[(i + 1) % round.length], a = q[1] - p[1], b = p[0] - q[0]; return [a, b, a * p[0] + b * p[1]]; });
      const out = copies.landed(Math.min(1, tile)), apply = (P, v) => [0, 1, 2].map((i) => P[3 * i] * v[0] + P[3 * i + 1] * v[1] + P[3 * i + 2] * v[2]), backs = cam.map((C) => Array.from({ length: out }, (_, i) => turnedBack(mul(C, copies.at(i, 1)))));
      const shows = (k, u, v) => { const z = Math.sqrt(1 - u * u - v * v), isOpen = (p) => backs[k].some((P) => { const q = apply(P, p); return q[2] > 0 && lines.every(([a, b, c]) => a * q[0] + b * q[1] <= c * q[2]); }); return isOpen([u, v, z]) ? 'front' : isOpen([u, v, -z]) ? 'within' : 'bare'; };
      const told3 = { front: [0, 0], within: [0, 0], bare: [0, 0], passes: [0, 0] }, px = W / s.width;
      for (let b = 1; b < H; b += 3) for (let a = 1; a < W; a += 3) { const u = ((a + 0.5) / px - of.x) / of.r, v = (of.y - (b + 0.5) / px) / of.r; if (u * u + v * v > 0.98) continue; const now = shows(1, u, v), k = shows(0, u, v) === now && shows(2, u, v) === now ? now : 'passes', p = b * W + a; let d = 0; for (let c = 0; c < 3; c++) { const g = sum[3 * p + c]; d += Math.abs(made[4 * p + c] - 255 * (g <= 0.0031308 ? 12.92 * g : 1.055 * g ** (1 / 2.4) - 0.055)); } told3[k][0] += d / 3; told3[k][1]++; }
      return { steps, moments, refused: document.getElementById('c3').getContext('webgl2').getError(), angle: (angle * 180) / Math.PI, ...Object.fromEntries(Object.entries(told3).map(([k, [d, n]]) => [k, { off: n ? d / n : 0, n }])) };
    }, [drag, at]);
    off.push(`${name}: ${got.within.off.toFixed(1)} within (${got.within.n}), ${got.front.off.toFixed(1)} in front, ${got.bare.off.toFixed(1)} on bare ground, ${got.passes.off.toFixed(1)} where one passes over the other (${got.passes.n}); ${got.moments} moments`);
    ok(got.steps > 1 && got.angle > 1.5 && got[what].n > 1500 && got[what].off < 2 && got.bare.off < 1.5 && got.passes.off < 4 && (what === 'within' || got.moments > 1), `${name}, dragged at its rim: ${what === 'within' ? 'what is seen from within' : 'what goes by its edge'} is the light of the pictures along its own way`, off.at(-1));
    refused ||= got.refused; await ctx.close();
  }
  // (of the shutter's first draws two were refused, and what they were to have built ahead came under the first quick hand: the second reader, Mon 28 Dec 2026)
  ok(!refused, 'and the card has refused nothing of it, from the first draws on', `error ${refused}`);
  // ---- and a turn with Shift that rests at a stop: a ring, or a line, in yellow, where the stage has what stands upright
  for (const [name, hash, j] of [['the tile of ∗642', 'k=*642&print=pebbles', 0.5], ['the tile of 442', 'k=442&print=pebbles', 0.5], ['∗332 among its copies', 'k=*332&print=scrolls', 0.72], ['532 among its copies', 'k=532&print=pebbles', 0.55]]) for (const theme of ['dark', 'light']) {
    const { ctx, page } = await steppedByHand(`${hash}&tab=surface&unf=${j}&theme=${theme}`, 'laptop'); await opened(page, j);
    const got = await page.evaluate(async () => {
      const S = window.__step, O = window.orbiflow, st = O.stage, s = st.sheetSeen(), R = Math.min(200, 0.6 * (s.r || 300)), at = (a) => [s.left + s.x + R * Math.cos(a), s.top + s.y - R * Math.sin(a)], el = document.elementFromPoint(...at(0.3));
      const send = (type, [X, Y]) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: X, clientY: Y, pointerId: 1, pointerType: 'mouse', isPrimary: true, shiftKey: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
      await S.frame(() => send('pointerdown', at(0.3))); const { stops } = O.disc.turnHand(), to = stops.filter((v) => v > 0.12).sort((a, b) => a - b)[0]; let a = 0.3;
      for (let i = 1; i <= 30; i++) { a = 0.3 + (to * i) / 30; await S.frame(() => send('pointermove', at(a))); } await S.frames(40);
      const c3 = document.getElementById('c3'), k = c3.width / s.width, look = () => { const cv = Object.assign(document.createElement('canvas'), { width: c3.width, height: c3.height }), cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(c3, 0, 0); return cx.getImageData(0, 0, c3.width, c3.height); };
      const lit = st.upright(), seen = st.lyingAt(), spots = [...lit.rings.flatMap((p) => Array.from({ length: 16 }, (_, i) => { const [x, y] = seen(p), t = (2 * Math.PI * (i + 0.5)) / 16; return [x + 13 * Math.cos(t), y + 13 * Math.sin(t)]; })), ...lit.rows.flat().map(seen).filter(Boolean)].filter(([x, y]) => x > 4 && y > 4 && x < s.width - 4 && y < s.height - 4);
      const yellow = ({ data, width }) => spots.filter(([x, y]) => { for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) { const p = 4 * (Math.round(y * k + dy) * width + Math.round(x * k + dx)); if (data[p] > 170 && data[p + 1] > 140 && data[p + 2] < 140 && data[p] - data[p + 2] > 70) return true; } return false; }).length;
      const on = yellow(look()); await S.frame(() => send('pointerup', at(a))); await S.frames(40); return { rings: lit.rings.length, rows: lit.rows.length, of: spots.length, on, after: yellow(look()), gone: st.upright() === null, rests: !O.disc.moving?.() };
    });
    ok(got.of > 12 && got.on > 0.9 * got.of && got.after < 0.15 * got.of && got.gone, `${name}, by ${theme === 'dark' ? 'night' : 'day'}: turned to a stop, what stands upright is lit where it is, and goes with the hand`, JSON.stringify(got));
    await ctx.close();
  }
  ok(errors.length === err0, 'and nothing throws', errors.slice(err0, err0 + 2).join(' | '));
});
