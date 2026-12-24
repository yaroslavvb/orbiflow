import { section, ok, open, rest } from '../harness.mjs';

// ---- lines stay round while the picture moves (his note, Thu 3 Dec 2026, late, with the address of oo∗∗ in the
// chainmail: "when scrolling, my lines are kind of broken ... Find a way to keep lines looking smooth and round
// without sacrificing speed performance"). Three things had broken them, all of that evening's level of detail for
// a moving picture: a fast frame was drawn so small (0.55 pixels to the CSS pixel on the iPad, and on a plain screen)
// that a ribbon's outline fell between the pixels and came out as dashes; a mirror was laid as 6 straight pieces
// while the picture moved (40 at rest), so a short arc near the rim was half a hexagon and a long one had a corner
// in it; and a fast frame's blur, one pass of 8 moments at the same 8 places for every pixel, showed each edge as 8
// copies. Now a moving picture is never drawn under one pixel to the CSS pixel (chain-gl-geom.js, tierScaleOf), a line
// is laid as the arc it is (arcs.js), the same at every level, and the one pass takes each pixel's moments at
// places of its own (motion-60hz.js, 4).
section('lines stay round while the picture moves', async () => {
  const HIS = 'k=oo**&p=ecd.ABf.feg.gab&c=2_0.005_1_o0/2_-0.008_2_o1/2.4_0_3_m0/2.52_0_4_m1/3.6_0.428_6/8.59193_-0.189_5/8.59193_0.19713_0&a=-0.571_0.1591_0.1591_-0.571_0_0&v=3_-3.0267821167_1.2312738523_1.3835432262_f&eye=0.129_0.128_1_-1.8&g=abfe-x-q3lauer5b978fx8rbvoi9otxqhcdym0tjr00.fAB-0-zzzi00r008asfehvqm8as3wen26.ecd-0-zzzi00r007cz1gsr8q78rjgqqke_asl3bsl3c000d000eunpf73h';
  // The layer the lines are drawn on (#c2, over the chainmail's own canvas), drawn standing still at several levels
  // of the motion's detail (fn.lodStill) and read back: how many of its pixels differ from one level to another, and
  // by how much at most. (A browser may draw a canvas another way once it has been read a few times, with other
  // edges: it is read three times before anything is held against anything, and the first level is drawn once more
  // at the end, which must give the first picture again.)
  const levels = (page, list) => page.evaluate((list) => {
    const c = document.getElementById('c2'), g = c.getContext('2d');
    const grab = ([lod, tier]) => (window.orbiflow.lodStill(lod, tier) ? g.getImageData(0, 0, c.width, c.height).data.slice() : null);
    for (let k = 0; k < 3; k++) if (!grab(list[0])) return null;
    const first = grab(list[0]), out = { differ: [], worst: 0, ink: 0, again: 0 };
    const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) { const e = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]), Math.abs(a[i + 3] - b[i + 3])); if (e) { n++; if (e > out.worst) out.worst = e; } } return n; };
    for (let i = 3; i < first.length; i += 4) if (first[i] > 24) out.ink++;
    for (const l of list.slice(1)) out.differ.push(differ(first, grab(l)));
    out.again = differ(first, grab(list[0]));
    const sc = window.orbiflow.scene(), st = window.orbiflow.state();
    return { ...out, sig: st.sig, chart: st.chart, print: st.print, mirrors: (sc.lines || []).filter((l) => l.mirror).length, stretches: (sc.segs || []).length };
  }, list);
  // his surface, as a fresh page shows it and as his address has it (on a screen of the iPad's size): the mirrors.
  // At rest, where the picture counts as moving fast (0.25), at the fastest with the picture drawn at three quarters
  // and at 55% of its size: the layer of lines is the same picture, pixel for pixel.
  for (const [what, view, hash] of [['oo∗∗ on a fresh page', { viewport: { width: 1440, height: 900 } }, 'k=oo**'], ['oo∗∗ at his address, on the iPad\'s screen', { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }, HIS]]) {
    const { ctx: lc, page: Lp } = await open(view, hash, true, true);
    await rest(Lp);
    const g = await levels(Lp, [[0, 0], [0.25, 0], [0.6, 1], [1, 2]]);
    ok(g && g.sig === 'oo**' && g.print === 'chain' && g.mirrors > 20 && g.ink > 2000 && g.again === 0 && g.differ.every((n) => n === 0), `${what}: the mirrors are the same lines at rest and at every level of a moving picture's detail, pixel for pixel`, g ? `(${g.mirrors} mirrors in the scene, ${g.ink} px of line; pixels that differ from the picture at rest: ${g.differ.join(', ')}, and ${g.again} when it is drawn at rest again)` : '(no still picture)');
    // -- how small a moving frame is drawn. The frame is shown through a short slide (four pixels: enough for the
    // shutter to open), at rest's level and at the two faster tiers, and the frame of a picture that moves
    // without blur beside them: how many pixels to the CSS pixel each was drawn at, and how far the fastest is from
    // the slowest, pixel by pixel. The fresh page stands on a plain screen here (one pixel to the CSS pixel), his
    // address on the iPad's (two). (Until Sat 12 Dec 2026 this asked for one pixel to the CSS pixel at every tier of a
    // blurred frame, as it was on Thu 3 Dec: since chain-gl-geom.js, tier0BlurCapOf, the slowest has the screen's own,
    // so that a line is as thick and as bright in motion as at rest. And until Thu 24 Dec 2026 a frame without blur was as small
    // as a blurred one of its tier: darker and thinner than the picture at rest for as long as a finger stood on it. The slide
    // here was a quarter of a pixel, which no shutter opens for since it opens at a length: all of these were sharp frames.)
    const tiers = await Lp.evaluate(() => {
      const gl = document.querySelector('canvas.chain-gl');
      if (!gl) return null;
      const o = document.createElement('canvas'); o.width = gl.width; o.height = gl.height;
      const g = o.getContext('2d', { willReadFrequently: true }), W = o.width, H = o.height;
      const lum = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(gl, 0, 0); const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H); for (let i = 0, k = 0; i < d.length; i += 4, k++) L[k] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return L; };
      const dist = (A, B) => { let s = 0; for (let i = 0; i < A.length; i++) s += Math.abs(A[i] - B[i]); return s / A.length; };
      const mo = (more) => ({ kind: 'H', X: { k: 0, br: 0.6, bi: 0.2 }, open: 1 / 30, frameT: 1 / 60, taps: 8, ...more });
      const px = () => +(window.orbiflow.motion.blurInfo().pxPerCss || 0).toFixed(3);
      const out = { px: {} };
      window.orbiflow.lodStill(0, 0, null); const rest = lum(); out.px.rest = px();
      window.orbiflow.lodStill(0, 0, mo({ taps: 12 })); const b0 = lum(); out.px.blur0 = px();
      window.orbiflow.lodStill(0.4, 1, mo({ passes: 1 })); out.px.blur1 = px();
      window.orbiflow.lodStill(1, 2, mo({ passes: 1 })); const b2 = lum(); out.px.blur2 = px();
      window.orbiflow.lodStill(0.4, 1, null); out.px.sharp1 = px();
      window.orbiflow.lodStill(1, 2, null); const s2 = lum(); out.px.sharp2 = px();
      out.blurFar = dist(b2, b0); out.sharpFar = dist(s2, rest);
      return out;
    });
    const plain = hash === 'k=oo**', near = (a, b) => Math.abs(a - b) < 0.02;
    ok(tiers && (plain
      ? Object.values(tiers.px).every((v) => near(v, 1)) && tiers.blurFar < 0.5 && tiers.sharpFar < 0.1
      : near(tiers.px.rest, 2) && near(tiers.px.blur0, 2) && [tiers.px.blur1, tiers.px.blur2].every((v) => v >= 1 && v <= 1.5) && near(tiers.px.sharp1, 2) && near(tiers.px.sharp2, 2) && tiers.blurFar < 2 /* (1.42 on Thu 24 Dec; painted in the larger pixels it was 2.7) */ && tiers.sharpFar < 0.1),
    plain ? `${what} (a plain screen): a moving frame is drawn at the picture's own size at every tier, blurred or not, and the fastest is the picture the slowest is` : `${what}: a blurred frame is drawn at all of the screen's pixels at the slowest and never under one to the CSS pixel (it was 0.75 and 0.55), and the fastest is near the slowest; one that is not blurred is the picture at rest at every tier`,
    tiers ? `(pixels to the CSS pixel: ${Object.entries(tiers.px).map(([k, v]) => k + ' ' + v).join(', ')}; the fastest blurred frame ${tiers.blurFar.toFixed(3)} from the slowest, the fastest sharp one ${tiers.sharpFar.toFixed(3)} from the picture at rest)` : '');
    if (hash === 'k=oo**') {
      // -- the blur of a fast frame. One frame is asked for with the shutter open along a fast slide (2100 px a second
      // at the middle: a strong flick), three ways: the two passes of a slower frame (144 moments), the one pass as
      // it is now, and the one pass with every pixel's moments at the same places, as it was. Each is held against
      // the two passes, pixel by pixel after the mean over each pixel's 3 by 3 neighbours is taken (the eye does as
      // much, and so does the next frame, whose places are others). And once more at twice the speed: since Sat 12 Dec
      // 2026 a frame is exposed for one step and no longer for two (exposure.js), so the eight copies stand half as
      // far apart as when this was written, and at twice the speed as far as then.
      const blurs = (times) => Lp.evaluate((times) => {
        const gl = document.querySelector('canvas.chain-gl');
        if (!gl) return null;
        const o = document.createElement('canvas'); o.width = gl.width; o.height = gl.height;
        const g = o.getContext('2d', { willReadFrequently: true }), W = o.width, H = o.height;
        const lum = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(gl, 0, 0); const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H); for (let i = 0, k = 0; i < d.length; i += 4, k++) L[k] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; return L; };
        const box = (L) => { const out = new Float32Array(L.length); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += L[(y + j) * W + x + i]; out[y * W + x] = s / 9; } return out; };
        const dist = (A, B) => { let s = 0, n = 0; for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) { s += Math.abs(A[y * W + x] - B[y * W + x]); n++; } return s / n; };
        const mo = (more) => ({ kind: 'H', X: { k: 0, br: 5 * times, bi: 2 * times }, open: 1 / 30, frameT: 1 / 60, taps: 8, ...more });
        const info = () => { const b = window.orbiflow.motion.blurInfo(); return [b.blurActive, b.blurPasses, b.blurTaps, !!b.blurJitter]; };
        window.orbiflow.lodStill(1, 2, null); const sharp = lum(), i0 = info();
        window.orbiflow.lodStill(1, 2, mo({ taps: 12 })); const two = lum(), i2 = info();
        window.orbiflow.lodStill(1, 2, mo({ passes: 1 })); const own = lum(), i1 = info();
        window.orbiflow.lodStill(1, 2, mo({ passes: 1 })); const ownNext = lum();
        window.orbiflow.lodStill(1, 2, mo({ passes: 1, jitter: false })); const comb = lum(), ic = info();
        const T = box(two);
        return { own: dist(box(own), T), comb: dist(box(comb), T), smear: dist(sharp, two), next: dist(own, ownNext), i0, i2, i1, ic };
      }, times);
      const sm = await blurs(1), far = await blurs(2);
      ok(sm && sm.i0[0] === false && sm.i2.join() === 'true,2,12,false' && sm.i1.join() === 'true,1,8,true' && sm.ic.join() === 'true,1,8,false', 'a frame with the shutter open along a fast slide: two passes of 12 moments when it is asked so, one pass of 8 with each pixel\'s own places when it is asked for one, and with the same places for all only when that is asked for', sm ? `(sharp ${sm.i0}; two passes ${sm.i2}; one pass ${sm.i1}; the same places ${sm.ic})` : '');
      ok(sm && far && sm.smear > 4 && sm.own < 0.6 * sm.comb && far.own < 0.5 * far.comb /* (the black ground of Fri 18 Dec 2026, n-1218-145816: 0.851 of 1.863 where it was 0.495 of 1.337; the limit was 0.45) */ && sm.next > 0.5, 'the one pass with each pixel\'s own places is far nearer to the two passes than eight copies of the picture were (over 3 by 3 pixels: under half as far where the smear is as long as it was then), and its grain is another one the next frame', sm && far ? `(from the two passes: ${sm.own.toFixed(3)} with its own places, ${sm.comb.toFixed(3)} with the same places, and at twice the speed ${far.own.toFixed(3)} and ${far.comb.toFixed(3)}; the smear itself ${sm.smear.toFixed(1)} from the sharp picture; two frames running ${sm.next.toFixed(2)} apart)` : '');
      // -- and scrolled as a hand scrolls it, slowly (150 px a second) and fast (1500): scrolled fast the blur is the one
      // pass, and every one-pass frame has its own places; a frame of two passes never has. (Which of the two a slow
      // frame gets is the page's choice by what a frame costs on this machine: it is not asked here.)
      const scroll = (speed) => Lp.evaluate((speed) => new Promise((done) => {
        const c = document.getElementById('c2'), r = c.getBoundingClientRect(), t0 = performance.now();
        let last = t0; const seen = { frames: 0, one: 0, oneOwn: 0, two: 0, twoOwn: 0 };
        const step = (t) => {
          const d = (speed * Math.min(50, t - last)) / 1000; last = t;
          c.dispatchEvent(new WheelEvent('wheel', { deltaX: -0.8 * d, deltaY: -0.6 * d, deltaMode: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true }));
          const b = window.orbiflow.motion.blurInfo();
          seen.frames++; if (b.blurActive) { if (b.blurPasses === 1) { seen.one++; if (b.blurJitter) seen.oneOwn++; } else { seen.two++; if (b.blurJitter) seen.twoOwn++; } }
          if (t - t0 < 1200) requestAnimationFrame(step); else done(seen);
        };
        requestAnimationFrame(step);
      }), speed);
      const slow = await scroll(150); await rest(Lp);
      const fast = await scroll(1500); await rest(Lp);
      ok(slow.one + slow.two >= 5 && slow.oneOwn === slow.one && slow.twoOwn === 0 && fast.one + fast.two >= 5 && fast.oneOwn === fast.one && fast.twoOwn === 0, 'scrolled slowly or fast, every one-pass blur uses per-pixel jitter while two-pass coprime tent blur runs clean without jitter', `(slow: ${slow.two} frames of two passes, ${slow.one} of one, ${slow.oneOwn} of those with their own places; fast: ${fast.two} of two passes, ${fast.one} of one, ${fast.oneOwn} with their own places)`);
    }
    await lc.close();
  }
  // a crown: its mirror's stretches from corner to corner, each with its fade. On either side of the level at which
  // the picture counts as moving fast (0.25: there a stretch went from pieces 8 px long to pieces 16 px long, and a
  // short one to two pieces with a corner between them) the layer is the same picture, in the disc and in the
  // half-plane. (Further apart the levels differ by the smallest dots of the cone points, which a fast picture leaves
  // out: not by a line.)
  for (const [what, hash] of [['22∗3 in the disc', 'k=22*3'], ['22∗3 in the half-plane', 'k=22*3&chart=uhp']]) {
    const { ctx: lc, page: Lp } = await open({ viewport: { width: 1440, height: 900 } }, hash, true, true);
    await rest(Lp);
    const g = await levels(Lp, [[0.2499, 0], [0.25, 0], [0.25, 1]]);
    // (the floor under the layer's ink says only that there is a picture to compare. Since `d57441e1`, of Fri 4 Dec
    // 2026, this 2D layer holds less of the lines: 5237 px in the disc and 2173 in the half-plane, where it held
    // 20328 and 10960. In the half-plane the mirrors are on the screen as before and not on this layer, so another
    // layer draws them there, and this check no longer sees them. The floor was 4000. What is left on it there is the
    // rim's own line, two rows of the picture's width, and one since the rim stands at the picture's foot: his note
    // of Fri 11 Dec 2026, 16:40.)
    ok(g && g.sig === '22*3' && g.stretches > 100 && g.ink > (/uhp/.test(hash) ? 700 : 1500) && g.again === 0 && g.differ.every((n) => n === 0), `${what}: a crown's stretches are the same lines on either side of the level at which the picture counts as moving fast`, g ? `(${g.stretches} stretches in the scene, ${g.ink} px on the layer; pixels that differ: ${g.differ.join(', ')}, and ${g.again} when the first is drawn again)` : '(no still picture)');
    await lc.close();
  }
}, 14);
