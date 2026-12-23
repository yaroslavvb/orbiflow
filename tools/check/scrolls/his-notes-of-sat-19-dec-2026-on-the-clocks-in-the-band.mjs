import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// His notes of Sat 19 Dec 2026 (Hub #532): 13:05, *238 on the band, on the laptop, "rotating. I see significant skips when I'm rotating
// in the band view"; 14:42, 3333 there, on the iPad, "scrolling in the band mode is extremely slow". And of Mon 14 Dec, 16:45 (Hub #533),
// `of` on the iPad: "scrolling in Chrome, and it's quite laggy".
//
// The copies of a hyperbolic surface, and its mirrors, are worked out at every pixel (src/clocks-fold-gl.js). So what a frame is given to
// draw is the same however many copies there are, none of them comes or goes as they pass a limit, and the picture that moves is the one
// that stands: at the band's two rims, where the mirrors crowd, it turned from the gray of a line to nearly white as a hand moved it.
section('his notes of Sat 19 Dec 2026 (Hub #532, #533): the Clocks on the band, and over an open funnel, are turned by the card and not copy by copy', async () => {
  const err0 = errors.length, HIS = 'k=*238&p=k0-k1-k2&c=&chart=band&print=clocks&tc=g1_c2.0.1_t2.1.1&v=0_-1.8045517746_0.7895243802_-1.294108693';
  const VIEWS = [
    ['his *238 on the band', HIS, 'laptop', { rim: true, tiles: 12000 }],
    ['*237 on the band, the most copies of any', 'k=*237&print=clocks&chart=band', 'laptop', { rim: true, tiles: 12000 }],
    ['his 3333 on the band', 'k=3333&p=01a.a23&c=2.63392_0_0&chart=band&print=clocks', 'ipad-chrome', { tiles: 2000 }],
    ['*642 in Klein\'s disc', 'k=*642&print=clocks&chart=klein', 'laptop', { tiles: 6000 }],
    ['his of, with an open funnel', 'k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0&print=clocks&marks=0', 'ipad-chrome', { tiles: 2000 }],
    ['of with its marks', 'k=of&p=aAb&c=2_0_1_o0/2.4_0_2_m0&print=clocks', 'ipad-chrome', { tiles: 2000 }],
    ['*238 on the band in Draw', 'k=*238&print=draw&chart=band', 'laptop', { rim: true, tiles: 12000, draw: true }],
  ];
  // (the card's programs are made behind the page's back, and until they are there the older painter draws. `__sent`: the bytes given to the card's buffers)
  const READY = () => {
    window.__ready = async () => { const S = window.__step, fn = window.orbiflow; for (let i = 0; i < 400 && fn.shaders().active; i++) { await S.breathe(4); await S.frame(); } await S.frames(4); };
    window.__sent = 0;
    for (const [name, at] of [['bufferData', 1], ['bufferSubData', 2]]) { const P = WebGL2RenderingContext.prototype, was = P[name]; P[name] = function (...a) { window.__sent += (a[at] && a[at].byteLength) || 0; return was.apply(this, a); }; }
  };
  const bad = { work: [], pops: [], card: [], rim: [] }, notes = { work: [], pops: [], card: [], rim: [] };
  for (const [name, hash, device, want] of VIEWS) {
    const { ctx, page } = await stepped(hash, device);
    try {
      await page.evaluate(READY);
      const got = await page.evaluate(async ({ draw }) => {
        const S = window.__step, fn = window.orbiflow, K = window.__ink, c2 = document.getElementById('c2'), box = c2.getBoundingClientRect();
        // (the light of the picture's top edge, 5 px of it, over the middle of its width)
        const edge = () => { const { w, o } = K.grab(1); let s = 0, n = 0; for (let y = 1; y < 6; y++) for (let x = Math.round(0.2 * w); x < 0.6 * w; x++, n++) s += o[3 * (y * w + x) + 1]; return s / n; };
        const at = (u, v) => ({ bubbles: true, cancelable: true, clientX: box.left + u * box.width, clientY: box.top + v * box.height });
        const touch = (type, u, v) => c2.dispatchEvent(new PointerEvent(type, { ...at(u, v), pointerId: 7, pointerType: 'touch', isPrimary: true, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
        // (a swipe across the picture and one back, as he scrolls; in Draw, where a finger draws, the wheel)
        const hand = (i) => {
          if (draw) { c2.dispatchEvent(new WheelEvent('wheel', { ...at(0.5, 0.5), deltaX: 46 * Math.cos((Math.PI * i) / 18), deltaY: 8, deltaMode: 0 })); return; }
          const j = i % 18, u = Math.min(1, j / 13), x = 0.5 + (i < 18 ? 0.42 : -0.42) * (u - 0.5);
          if (j <= 14) touch(j === 0 ? 'pointerdown' : j < 14 ? 'pointermove' : 'pointerup', x, 0.55 + 0.06 * Math.sin(3.1 * u));
        };
        await window.__ready();
        await S.frames(40);
        const rest = edge(), tiles = fn.scene()?.tiles?.length || 0, came = fn.clocks().pops || 0;
        fn.fidelity.reset();
        let moving = rest, most = 0, onCard = 0, moved = 0;
        for (let i = 0; i < 36; i++) {
          window.__sent = 0;
          await S.frame(() => hand(i));
          most = Math.max(most, window.__sent / 1024);
          if (i === 8) moving = edge();
          if (i % 18 > 3 && i % 18 < 13) { moved++; onCard += (draw ? fn.draw().mesh.on : fn.clocks().mesh) ? 1 : 0; }
        }
        return { rest, moving, tiles, most, onCard, moved, came: (fn.clocks().pops || 0) - came, ghosts: fn.fidelity.get().ghostFrames || 0 };
      }, { draw: !!want.draw });
      const work = `${name}: ${got.most.toFixed(0)} KB a frame at most, a scene of ${got.tiles} tiles`;
      notes.work.push(work); if (!(got.most < (want.draw ? 1500 : 300) && got.tiles < want.tiles)) bad.work.push(work);
      const pops = `${name}: ${got.came} times, ${got.ghosts} ghosts`;
      notes.pops.push(pops); if (got.came || got.ghosts) bad.pops.push(pops);
      const card = `${name}: ${got.onCard} of ${got.moved}`;
      notes.card.push(card); if (got.onCard !== got.moved) bad.card.push(card);
      if (want.rim) {
        const rim = `${name}: ${got.rest.toFixed(3)} at rest, ${got.moving.toFixed(3)} as it moves`;
        notes.rim.push(rim); if (!(Math.abs(got.rest - got.moving) < 0.04)) bad.rim.push(rim);
      }
    } finally { await ctx.close(); }
  }
  const say = (k) => bad[k].join('; ') || notes[k].join(' | ');
  ok(bad.work.length === 0, 'a frame that turns gives the card little, however many copies there are', say('work'));
  ok(bad.pops.length === 0, 'no copies come or go at once as the pattern turns', say('pops'));
  ok(bad.card.length === 0, 'every frame that moves is painted by the card, with no canvas sent up to it', say('card'));
  ok(bad.rim.length === 0, 'the band\'s rim is the same gray in the picture that moves and in the one that stands', say('rim'));

  // -- what is drawn is what the walk over the copies says: small copies stand as dots of their kind's ink, just where they are
  {
    const { ctx, page } = await stepped('k=3333&print=scrolls&marks=0&tc=c3.0.1.1', 'laptop');
    try {
      await page.evaluate(READY);
      const got = await page.evaluate(async () => {
        const S = window.__step, fn = window.orbiflow;
        await window.__ready();
        await S.frames(20);
        const c = fn.clocks(), { w, h, o } = window.__ink.grab(1), srgb = (x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
        let n = 0, off = 0, worst = 0; const inks = new Set();
        // (the Scrolls, full always: a copy of 3 to 4.2 px of reach is a dot of its own ink, two px across and more)
        for (const p of c.at) {
          if (!(p.px > 3 && p.px < 4.2) || p.x < 4 || p.x > 0.7 * w || p.y < 4 || p.y > h - 4) continue;
          const i = 3 * (Math.round(p.y - 0.5) * w + Math.round(p.x - 0.5)), ink = c.classes[p.vi].ink, d = Math.max(...[0, 1, 2].map((k) => Math.abs(255 * srgb(o[i + k]) - ink[k])));
          n++; inks.add(ink.join()); worst = Math.max(worst, d); if (d > 60) off++;
        }
        return { n, off, inks: inks.size, worst: Math.round(worst), copies: c.copies, fold: !!c.fold };
      });
      ok(got.fold && got.n > 20 && got.inks > 1 && got.off === 0, 'the small copies stand as dots of their own colours where the copies are', JSON.stringify(got));
    } finally { await ctx.close(); }
  }
  ok(errors.length === err0, 'no error on the page meanwhile', errors.slice(err0, err0 + 3).join(' | '));
}, 60);
