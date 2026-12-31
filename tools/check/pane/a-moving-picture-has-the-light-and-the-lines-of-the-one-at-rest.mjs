import { section, errors, ok } from '../harness.mjs';
import { standAt } from '../helpers/stand-at.mjs';
import { stepped } from '../helpers/stepped.mjs';

// ---- his rule of Mon 7 Dec 2026, "I don't want to have these sharp transitions between qualities while I'm looking at the picture", and his
// note of Tue 8 Dec, 12:40, "When it stops scrolling … the thickness jumps". A picture's blur begins at some motion and ends with it, and each
// painter had a form for the one and a form for the other. A sweep of Thu 24 Dec 2026 over every painter and chart found where the two were not one
// picture: the projective chart's disc went 4 % darker in motion, the Ripples' black ground up to 49 % lighter, the marks on the sphere's flat
// charts thinner, the Jets lost a part of their glow, Draw on the stereographic chart 7 % of its light, the plane's prints on the phone 11 %; the
// Clocks, the Scrolls and Draw stood soft for a picture or two before their blur began; the marks of a ball under them went out while a hand turned
// it; a slow turn about a point was soft from end to end; and a pinch up to 1.05 times had a blur in every second picture.
// One finger moves a view by one step between two rests: the picture of the step has the light of the two it stands between and lies midway between
// them, and nothing changes as the finger is lifted. Then a slow finger and a slow turn, through the length at which the blur begins, and a pinch.
/** In the page: one finger, and the pane it moves, read at the screen's own pixels in cells of 8. */
function oneFinger() {
  const S = window.__step, O = window.orbiflow, K = window.__ink, M = (window.__finger = {}), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  /** The mean light of each cell, the light of the whole, and how sharp it is across a hand that goes from left to right. */
  const read = () => {
    const { w, h, o } = K.grab(window.devicePixelRatio), gw = Math.ceil(w / 8), c = new Float32Array(3 * gw * Math.ceil(h / 8)), above = new Float32Array(w); let light = 0, across = 0;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 3) {
      const g = 3 * ((y >> 3) * gw + (x >> 3)), l = 0.2126 * o[i] + 0.7152 * o[i + 1] + 0.0722 * o[i + 2];
      for (let k = 0; k < 3; k++) c[g + k] += o[i + k] / 64;
      light += l; if (y) across += (l - above[x]) ** 2; above[x] = l;
    }
    return { c, light: light / (w * h), across: Math.sqrt(across / (w * h)) };
  };
  const lab = (c, i) => { const X = f((0.4124 * c[i] + 0.3576 * c[i + 1] + 0.1805 * c[i + 2]) / 0.9505), Y = f(0.2126 * c[i] + 0.7152 * c[i + 1] + 0.0722 * c[i + 2]), Z = f((0.0193 * c[i] + 0.1192 * c[i + 1] + 0.9505 * c[i + 2]) / 1.089); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const apart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 3) { const p = lab(a, i), q = lab(b, i); s += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } return 3 * s / a.length; };
  const fluid = () => /^(jets|fields|waves)$/.test(O.state().print);
  /** Was the last picture that `go` made a blurred one? (The Jets, the Waves and the Ripples count theirs.) */
  const blurs = async (go) => { const was = O.fluidShutter().shut; await go(); return fluid() ? O.fluidShutter().shut > was : !!O.motion.blurInfo().blurActive; };
  let on = null, x = 0, y = 0;
  /** An event has the stepped clock's time: by the machine's own, a finger that had stood for sixteen pictures was let go at a run. */
  const timed = (e) => Object.defineProperty(e, 'timeStamp', { value: performance.now() });
  const send = (type, down) => (on || (on = document.elementFromPoint(x, y))).dispatchEvent(timed(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: down, pressure: down / 2 })));
  const by = (px) => S.frame(() => { x += px; send('pointermove', 1); });
  // (past what a tap allows, and then it stands)
  const down = async () => { const r = document.getElementById('c2').getBoundingClientRect(), v = O.paintView(); on = null; x = r.left + v.cx - 46; y = r.top + v.cy + (O.state().chart === 'ring' ? 0.3 * Math.min(r.width, r.height) : 0); await S.frame(() => send('pointerdown', 1)); for (let i = 0; i < 6; i++) await by(4); await S.frames(16); };
  const up = async () => { await S.frame(() => send('pointerup', 0)); await S.frames(30); };
  /** The view at one level, its own time held: what changes is the hand's. */
  M.hold = async (tier) => {
    const print = O.state().print; if (print === 'clocks' || print === 'scrolls') O.clocks(1.5); if (print === 'draw') { O.draw(1.5); O.drawDo('tool', 'hand'); }
    if (fluid()) { O.setPrintPaused(false); await S.pictured(); await S.frames(110); O.setPrintPaused(true); }
    O.perf.tier(tier); await S.frames(30); const s = O.state(); return `${s.sig} ${s.chart} ${print}${s.marksOn ? ' with its marks' : ''}`;
  };
  /** One step of `px` between two rests. */
  M.step = async (px) => {
    await down(); const a = read(), blur = await blurs(() => by(px)), b = read(); await S.frames(15); const still = !(await blurs(() => S.frames(1))), c = read(); await up(); const d = read(), went = apart(a.c, c.c);
    let gone = 0; for (let i = 0; i < b.c.length; i += 3) if (Math.min(lab(a.c, i)[0], lab(c.c, i)[0]) - lab(b.c, i)[0] > 5) gone++;
    return { blur, still, went, light: 100 * (2 * b.light / (a.light + c.light) - 1), off: apart(b.c, a.c.map((v, i) => (v + c.c[i]) / 2)) / went, lifted: apart(c.c, d.c), lost: 100 * (d.light / c.light - 1), gone };
  };
  const wheel = (turns, px) => S.frame(() => { const r = document.getElementById('c2').getBoundingClientRect(), v = O.paintView(), at = { clientX: r.left + v.cx, clientY: r.top + v.cy }; document.elementFromPoint(at.clientX, at.clientY).dispatchEvent(timed(new WheelEvent('wheel', { bubbles: true, cancelable: true, composed: true, deltaX: turns ? px : 0, deltaY: turns ? 0 : px, deltaMode: 0, ctrlKey: !turns, shiftKey: turns, ...at }))); });
  /** A hand that goes a little faster at every picture, through the length at which the blur begins: the least that a picture with no blur is as sharp as the one at rest, and the most that the sharpness goes up or down from one picture to the next. */
  const faster = async (go, from, to, by) => {
    const rest = read().across, all = [1]; let least = 1, sharp = 0, blur = 0;
    for (let v = from; v < to; v *= by) { const is = await blurs(() => go(v)); all.push(read().across / rest); if (is) blur++; else { sharp++; least = Math.min(least, all[all.length - 1]); } }
    return { least, sharp, blur, step: Math.max(...all.slice(1).map((v, i) => Math.abs(v - all[i]))) };
  };
  M.turn = async () => { await S.frames(16); const r = await faster((v) => wheel(true, v), 0.12, 1, 1.05); await S.frames(40); return r; };
  M.creep = async () => { await down(); const r = await faster(by, 0.5, 2.1, 1.06); await up(); return r; };
  /** A pinch as a trackpad gives it, out from the whole disc and back in past it: the pictures of its even part that have no blur. */
  M.pinch = async () => {
    let n = 0; const dry = [], zoom = []; await S.frames(16);
    for (const [px, pictures] of [[3, 16], [-3, 30], [3, 16]]) for (let i = 0; i < pictures; i++) { const blur = await blurs(() => wheel(false, px)); if (i < 8) continue; n++; const z = O.state().zoom; zoom.push(z); if (!blur) dry.push(z.toFixed(2)); }
    await S.frames(40); return { n, dry, from: Math.min(...zoom), to: Math.max(...zoom) };
  };
}

section('a moving picture has the light and the lines of the one at rest, as its blur begins and as it ends, on every kind of chart and by every painter ("I don\'t want to have these sharp transitions between qualities while I\'m looking at the picture")', async () => {
  const err0 = errors.length, seen = { light: [], where: [], lifted: [], gone: [], soft: [], dry: [] }, bad = { light: [], where: [], lifted: [], gone: [], soft: [], dry: [] }, n2 = (v) => v.toFixed(2);
  const HYP = 'k=3333&p=01a.a23&c=2.63392_0_0', FLAT = 'k=632', BALL = 'k=532', RING = 'k=*22%E2%88%9E', views = (sig, chart, prints, rest = '&marks=0') => prints.map((p) => `${sig}&chart=${chart}&print=${p}${rest}`);
  const put = (what, good, line) => { seen[what].push(line); if (!good) bad[what].push(line); };
  for (const [device, tier, steps, slow, turned, pinched] of [
    ['ipad-chrome', 0, [
      ...views(HYP, 'disc', ['quotient', 'jets', 'fields', 'waves', 'draw']), ...views(HYP, 'klein', ['chain']), ...views(HYP, 'band', ['weave', 'jets']), ...views(HYP, 'log', ['pebbles']),
      ...views(FLAT, 'plane', ['weave', 'jets', 'fields', 'waves']), ...views(FLAT, 'proj', ['quotient', 'weave', 'commas']), ...views(FLAT, 'riemann', ['rings', 'fields', 'waves']), ...views(RING, 'ring', ['chain']),
      ...views(BALL, 'globe', ['quotient', 'draw']), ...views(BALL, 'stereo', ['fields', 'waves', 'clocks', 'draw']), ...views(BALL, 'lambert', ['draw', 'scrolls']),
      ...views(BALL, 'peirce', ['chain'], '&marks=1'), ...views(BALL, 'globe', ['clocks', 'draw', 'jets'], '&marks=1'), ...views(BALL, 'lambert', ['clocks'], '&marks=1'), ...views('k=*532', 'projdisc', ['scrolls'], '&marks=1'),
    ], [...views(HYP, 'disc', ['draw', 'clocks', 'scrolls']), ...views(HYP, 'klein', ['weave']), ...views(HYP, 'disc', ['draw', 'clocks'], '&marks=0&z=20'), ...views(RING, 'ring', ['clocks'])],
    [...views(HYP, 'disc', ['weave', 'kagome'])], [...views(HYP, 'disc', ['weave', 'quotient']), ...views(HYP, 'klein', ['kagome'])]],
    ['pixel-10', 1, [...views(FLAT, 'plane', ['weave', 'kagome', 'quotient']), ...views(HYP, 'disc', ['quotient', 'kagome']), ...views(BALL, 'globe', ['weave'])], [], [], []],
  ]) {
    const address = (hash) => `${hash}&dec=0&theme=dark`, { ctx, page } = await stepped(address(steps[0]), device), size = device === 'pixel-10' ? ', his phone at level 1' : '';
    // (the canvas painter draws until the card has its programs: that is the page opening, and no motion's end)
    for (let i = 0; i < 200 && !(await page.evaluate(async () => { await window.__step.frames(2); await window.__step.breathe(); return window.orbiflow.disc.hasChainGL(); })); i++) await new Promise((r) => setTimeout(r, 50));
    await page.evaluate(oneFinger);
    const to = async (hash) => { await standAt(page, address(hash), { zoom: Number(/z=(\d+)/.exec(hash)?.[1] ?? 1) }); return (await page.evaluate((t) => window.__finger.hold(t), tier)) + size; };
    for (const hash of steps) {
      const is = await to(hash), r = await page.evaluate(() => window.__finger.step(6)), least = r.blur && r.still && r.went > 0.1;
      // (the Ripples are a dark picture, of which a hundredth is little; the projective disc's marks are dashes a pixel wide; on Peirce's square one size does for all the marks of a ball that turns, within a fifth of what each has at rest, sphere-gl.js, ballInk: 2 % of the light since they are twice
      // as large, Mon 28 Dec 2026; and a lower level draws the moving strands on fewer pixels)
      put('light', least && Math.abs(r.light) < (/waves|projdisc|peirce.*marks/.test(is) || tier ? 3 : 1.5), `${is} ${n2(r.light)} %`);
      put('where', least && r.off < 0.7, `${is} ${n2(r.off)} of ${n2(r.went)}`);
      put('lifted', r.lifted < 0.3 && Math.abs(r.lost) < 0.6, `${is} ${n2(r.lifted)}, ${n2(r.lost)} %`);
      if (/marks/.test(is) && !/chain/.test(is)) put('gone', least && r.gone < (/projdisc/.test(is) ? 900 : 250), `${is} ${r.gone}`);
    }
    // (at 20 times a finger blurs nothing yet at these lengths, and every picture is a sharp one)
    const soft = (is, r, sharp, blur) => put('soft', r.sharp > sharp && r.blur > blur && r.least > 0.9 && r.step < 0.12, `${is} ${n2(r.least)} of ${r.sharp}, then ${r.blur} blurred, by ${n2(r.step)} at most`);
    for (const hash of slow) { const far = /z=20/.test(hash); soft(`${await to(hash)}${far ? ', 20 times' : ''}`, await page.evaluate(() => window.__finger.creep()), 2, far ? -1 : 9); }
    for (const hash of turned) soft(`${await to(hash)}, turned`, await page.evaluate(() => window.__finger.turn()), 6, 9);
    for (const hash of pinched) { const is = await to(hash), r = await page.evaluate(() => window.__finger.pinch()); put('dry', !r.dry.length && r.from < 0.9 && r.to > 1.1, `${is}, ${n2(r.from)} to ${n2(r.to)} times: ${r.dry.length} of ${r.n}${r.dry.length ? ' at ' + r.dry.slice(0, 6).join(' ') : ''}`); }
    await ctx.close();
  }
  // (on the light ground a smear makes more light of the same glow, the more the longer it is: 4 to 10 % of the Jets' under a fast hand, until Thu 24 Dec 2026)
  for (const sig of ['k=*642', FLAT]) {
    const { ctx, page } = await stepped(`${sig}&print=jets&marks=0&dec=0&theme=light`, 'ipad-chrome'); await page.evaluate(oneFinger);
    const is = await page.evaluate(() => window.__finger.hold(0)), day = await page.evaluate(() => !window.orbiflow.state().dark);
    for (const px of [6, 40]) { const r = await page.evaluate((v) => window.__finger.step(v), px); put('light', day && r.blur && r.still && Math.abs(r.light) < 1.5, `${is} on the light ground${day ? '' : ' (it is dark)'} by ${px} px ${n2(r.light)} %`); }
    await ctx.close();
  }
  const say = (what) => (bad[what].length ? bad[what] : seen[what]).join('; ');
  ok(!bad.light.length, 'one step of a finger between two rests: its blurred picture has the light of the two sharp ones, within a hundredth and a half (the Ripples, the projective disc and Peirce\'s square with their marks and his phone at level 1, within three)', `(${say('light')})`);
  ok(!bad.where.length, 'and lies midway between them: it is as far from their middle as seven tenths of the way from one to the other, at most', `(${say('where')})`);
  ok(!bad.lifted.length, 'and as the finger is lifted from a picture that stands, nothing in it changes', `(${say('lifted')})`);
  ok(!bad.gone.length, 'the marks and the line round a ball are there as it turns: few places are darker than before the step and than after it', `(${say('gone')})`);
  ok(!bad.soft.length, 'under a slow finger, and in a slow turn, a picture that is not blurred is as sharp as the one at rest, and as the blur begins the sharpness goes down by little at each picture', `(${say('soft')})`);
  ok(!bad.dry.length, 'in a pinch every picture is blurred by the way it goes, at every size', `(${say('dry')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
