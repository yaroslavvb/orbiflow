import * as FRAMES from '../../lib/frames.mjs';
import { section, errors, ok } from '../harness.mjs';
import { stepped } from '../helpers/stepped.mjs';

// Hub #324 (n-1213-113603) & Hub #325 (n-1213-160748):
// - 2222 Kagome plane & peer Euclidean/spherical Kagome views (442, 332, 632) drag without mid-motion programs,
//   pops, or excessive script stalls.
// - *2222 Clocks Riemann (14559), 442 Clocks Riemann, and x Clocks projdisc (14568) stay pre-warmed (0 programs on
//   first turn/drag), engage the shutter smoothly, and allocate 0 textures mid-gesture.
// - *732 Poincaré disc gradual zoom (1 -> 16+) caches Clocks copy walks & keeps domain-gl crisp without cache thrashing.
section('his notes of Sun 13 Dec 2026 (n-1213-113603, n-1213-160748): 2222 Kagome, *2222/442/x Clocks, and *732 disc zoom run warm with bounded allocations and zero pops', async () => {
  const err0 = errors.length;

  // 1) Kagome plane (2222) and spherical/Euclidean peer views (442, 332, 632) at iPad Chrome size
  {
    const { ctx, page } = await stepped('k=2222&e=01.32_2_0_0&print=kagome&marks=0&v=-7.5396684_-3.1754312_0', 'ipad-chrome');
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    const bad = [];
    const notes = [];
    try {
      for (const [label, hash] of [
        ['2222 plane', 'k=2222&e=01.32_2_0_0&print=kagome&marks=0&v=-7.5396684_-3.1754312_0'],
        ['442 riemann', 'k=442&chart=riemann&print=kagome&marks=0'],
        ['332 riemann', 'k=332&chart=riemann&print=kagome&marks=0'],
        ['632 riemann', 'k=632&chart=riemann&print=kagome&marks=0'],
      ]) {
        await page.evaluate(async (h) => {
          location.hash = h;
          await window.__step.breathe();
          await window.__step.frames(24);
          await window.__step.made();      // (its programs, which are made between the pictures)
          window.orbiflow.fidelity.reset();
          window.__made.take();
        }, hash);
        const turn = await FRAMES.turnRead(page, cdp);
        // (a look at a picture that moves is judged with the looks after it, or 400 ms later)
        const fid = await page.evaluate(async () => { await window.__step.frames(26); return window.orbiflow.fidelity.get(); });
        notes.push(`${label}: top=${Math.max(...turn.ms).toFixed(1)}ms prog=${turn.programs} tex=${turn.textures} pops=${fid.pops}`);
        if (turn.programs !== 0 || turn.textures !== 0 || (fid.pops || 0) !== 0) {
          bad.push(`${label}: prog=${turn.programs} tex=${turn.textures} pops=${fid.pops}`);
        }
      }
      ok(bad.length === 0, '2222 Kagome plane and peer Kagome views (442, 332, 632) turn warm with 0 programs, 0 textures, and 0 pops',
        bad.join('; ') || notes.join(' | '));
    } finally {
      await ctx.close();
    }
  }

  // 2) *2222 Clocks Riemann (14559), 442 Clocks Riemann (M5 laptop), and x Clocks projdisc (14568)
  {
    const cases = [
      ['*2222 riemann', 'ipad-chrome', 'k=*2222&e=1.41421&chart=riemann&print=clocks&marks=0&tc=c4.0.0.0.2_t2.0.0.0.1&v=-24.6415046_-9.4159957_-0.0121723&ball=0.9993759_-0.02646_-0.0231773_0.0032358&z=1.281&eye=0.007_0.179_0.864_-1.59&dec=0', true],
      ['442 riemann', 'laptop', 'k=442&chart=riemann&print=clocks&marks=0', true],
      ['x projdisc', 'ipad-chrome', 'k=x&chart=projdisc&print=clocks&marks=0&v=-0.2557706_-0.099679_-0.1145569_0.9547367&eye=0.686_1.41_0.864_-0.572', false],
    ];
    const bad = [];
    const notes = [];
    for (const [label, dev, hash, isBall] of cases) {
      const { ctx, page } = await stepped(hash, dev);
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
      try {
        await page.evaluate(async () => {
          await window.__step.frames(20);
          window.orbiflow.fidelity.reset();
          window.__made.take();
        });
        const turn = await FRAMES.turnRead(page, cdp);
        const res = await page.evaluate(async () => {
          const cl = window.orbiflow.clocks();
          await window.__step.frames(26);
          const fid = window.orbiflow.fidelity.get();
          return { ball: !!cl.ball, drawn: cl.drawn, pops: fid.pops || 0, lost: cl.lost || 0 };
        });
        notes.push(`${label}: prog=${turn.programs} tex=${turn.textures} ball=${res.ball} drawn=${res.drawn} pops=${res.pops}`);
        if (turn.programs !== 0 || turn.textures !== 0 || res.ball !== isBall || res.drawn <= 0 || res.pops !== 0 || res.lost !== 0) {
          bad.push(`${label}: ${JSON.stringify({ prog: turn.programs, tex: turn.textures, ...res })}`);
        }
      } finally {
        await ctx.close();
      }
    }
    ok(bad.length === 0, '*2222/442 Clocks Riemann and x Clocks projdisc turn warm with 0 programs, 0 textures, and 0 pops/lost',
      bad.join('; ') || notes.join(' | '));
  }

  // 3) *732 Poincaré disc gradual zoom (1 -> 16+) at laptop size across clocks, chain, and kagome
  {
    const bad = [];
    const notes = [];
    for (const print of ['clocks', 'chain', 'kagome']) {
      const { ctx, page } = await stepped(`k=*732&chart=disc&print=${print}&marks=0`, 'laptop');
      try {
        const res = await page.evaluate(async (p) => {
          const S = window.__step, fn = window.orbiflow;
          fn.fidelity.reset();
          window.__made.take();
          const pv = fn.paintView();
          const cx = pv ? pv.cx : document.getElementById('c2').getBoundingClientRect().left + document.getElementById('c2').getBoundingClientRect().width * 0.5;
          const cy = pv ? pv.cy : document.getElementById('c2').getBoundingClientRect().top + document.getElementById('c2').getBoundingClientRect().height * 0.5;
          let textures = 0, programs = 0, walkSamples = 0, lastCopies = -1;
          for (let i = 0; i < 95; i++) {
            await S.frame(() => {
              const c = document.getElementById('c2'), r = c.getBoundingClientRect();
              c.dispatchEvent(new WheelEvent('wheel', {
                bubbles: true, cancelable: true, deltaY: -3, deltaMode: 0, ctrlKey: true,
                clientX: r.left + cx, clientY: r.top + cy,
              }));
            });
            const m = window.__made.take();
            textures += m.textures || 0;
            programs += m.programs || 0;
            if (p === 'clocks') {
              const cl = fn.clocks();
              if (cl.copies !== lastCopies) { walkSamples++; lastCopies = cl.copies; }
            }
          }
          await S.frames(6);
          const fid = fn.fidelity.get(), cl = fn.clocks(), dom = fn.domainGL?.();
          return {
            z: +fn.state().zoom.toFixed(2),
            pops: cl.pops || 0,
            fidPops: fid.pops || 0,
            textures,
            programs,
            walkSamples,
            lost: cl.lost || 0,
            domHits: dom?.hits || 0,
            domMisses: dom?.misses || 0,
          };
        }, print);
        notes.push(`${print}: z=${res.z} prog=${res.programs} tex=${res.textures} walks=${res.walkSamples} dom=${res.domHits}/${res.domMisses} clPops=${res.pops} fidPops=${res.fidPops}`);
        // (from ten times on, and at rest from three, the one pass is asked for by which a picture past 16 times is exposed: src/disc.js, prepareDeepShutter. It has a program and its first draws into two small pictures, once in
        //  a visit, since Mon 28 Dec 2026. Until then every picture there stood sharp)
        if (!(res.z >= 10) || res.pops !== 0 || res.textures > 2 || res.programs > 1 || res.lost !== 0) {
          bad.push(`${print}: ${JSON.stringify(res)}`);
        }
        if (print === 'clocks' && res.walkSamples > 15) bad.push(`clocks walkSamples=${res.walkSamples} > 15`);
        if (print === 'chain' && !(res.domHits > 20 && res.domMisses <= 2)) bad.push(`chain domainGL hits=${res.domHits} misses=${res.domMisses}`);
      } finally {
        await ctx.close();
      }
    }
    ok(bad.length === 0, '*732 disc gradual zoom across clocks, chain, and kagome makes nothing but the one pass that a picture past 16 times is exposed by, and keeps cached walks, crisp domainGL, and 0 pops',
      bad.join('; ') || notes.join(' | '));
  }

  ok(errors.length === err0, 'no page or console errors during smooth clocks, kagome, and disc-zoom checks', errors.slice(err0, err0 + 3).join(' | '));
}, 40);
