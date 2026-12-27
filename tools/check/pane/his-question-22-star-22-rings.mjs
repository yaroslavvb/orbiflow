import { section, ok, waitFrames, settled, open, state, pickPrint, rest, setRange } from '../harness.mjs';

// ---- his question (22∗22 rings)
section('his question (22*22 rings)', async () => {
  const HIS = 'k=22*22&p=01a.zyb.aAb&c=2.4_0_1_c0/2.4_0.25_0_a0&v=2_1.9263936323_0.8781385766_-2.2503148128&eye=-0.388_0.034_0.971';
  const { page: Q } = await open({ viewport: { width: 1280, height: 900 } }, HIS, true);
  await rest(Q);
  const OWN = ['#0072B2', '#D55E00', '#009E73'];
  const inks = (pg, of = OWN) => pg.evaluate((of) => { const d = window.orbiflow.shot().data, cols = of.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]), n = cols.map(() => 0); for (let i = 0; i < d.length; i += 4) cols.forEach((c, k) => { if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) < 36) n[k]++; }); return n.map((x) => x / (d.length / 4)); }, of);
  const pct = (a) => `(${a.map((x) => (100 * x).toFixed(2)).join(' ')} % of the pane blue, orange, green)`;
  const rimsOf = (pg) => pg.evaluate(() => { window.orbiflow.shot(); return (window.orbiflow.collar() || []).map((c) => (c ? { open: !!c.open, reach: c.reach } : null)); });
  const qs = await state(Q), r0 = await rimsOf(Q), i0 = await inks(Q);
  ok(qs.sig === '22*22' && qs.print === 'chain' && qs.feats.length === 3 && !qs.canCut, 'his address opens 22∗22 in the chainmail: two cone points and a crown, nothing to cut');
  ok(r0.length === 3 && !r0[0].open && !r0[1].open && r0[2].open && r0[0].reach > 0.4 && Math.abs(r0[0].reach - r0[1].reach) < 1e-6 && r0[2].reach > 0.1 && r0[2].reach < r0[0].reach, 'each cone point has a ring, the two alike, and the crown its rim beside the neck', `(reaching ${r0.map((r) => r.reach.toFixed(3)).join(' ')})`);
  ok(i0.every((x) => x > 0.006), 'three colours: the cone points\' rings in blue and orange, the crown\'s ribbon in green', pct(i0));
  const ringed = (pg) => pg.evaluate(() => {
    const c = document.getElementById('c2'), r = c.getBoundingClientRect(), sh = window.orbiflow.shot(), k = sh.w / r.width, R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2), sc = window.orbiflow.scene(), d = sh.data, h = d.length / 4 / sh.w;
    const cols = [[0, 114, 178], [213, 94, 0]], reach = (window.orbiflow.collar() || []).map((q) => (q ? q.reach : 0));
    let all = 0, good = 0, least = 99;
    for (const f of [0, 1]) for (const q of sc.cones.filter((x) => x.f === f && !x.port).sort((u, v) => u.p[2] - v.p[2]).slice(0, 4)) {
      const x = r.width / 2 + (R * q.p[0]) / (1 + q.p[2]), y = r.height / 2 - (R * q.p[1]) / (1 + q.p[2]);
      const far = 1.5 * reach[f] * R / (1 + q.p[2]) + 8;
      let dirs = 0;
      for (let j = 0; j < 24; j++) {
        let hit = false;
        for (let s = 3; s <= far && !hit; s += 0.5) { const X = Math.round((x + s * Math.cos((j * Math.PI) / 12)) * k), Y = Math.round((y - s * Math.sin((j * Math.PI) / 12)) * k); if (X < 0 || Y < 0 || X >= sh.w || Y >= h) continue; const i = 4 * (Y * sh.w + X); if (Math.abs(d[i] - cols[f][0]) + Math.abs(d[i + 1] - cols[f][1]) + Math.abs(d[i + 2] - cols[f][2]) < 36) hit = true; }
        if (hit) dirs++;
      }
      all++; if (dirs >= 18) good++; least = Math.min(least, dirs);
    }
    return { all, good, least };
  });
  const rg = await ringed(Q);
  ok(rg.all === 8 && rg.good === 8, 'every copy of the two cone points near the middle has a ring in its colour round it', `(${rg.good} of ${rg.all}; the least has its colour in ${rg.least} of 24 directions)`);
  // (no two stones of the Pebbles that touch have one colour, since Tue 15 Dec 2026, his "use the coloring where no two adjacent pebbles share a color when possible" (Sun 13 Dec, 11:53): Q's touch their mirror images, and the crown's its own, so
  // each has a second colour there; and since Fri 25 Dec, when the crown's went on to its mirrors, each of its two corners has a stone and a colour of its own. Until then there were the three, and here they were asked for alone)
  const STONES = [...OWN, '#CC79A7', '#882E72', '#E69F00', '#56B4E9'], shares = {};
  for (const [k, of] of [['pebbles', STONES], ['rings', OWN], ['ripples', OWN]]) { await pickPrint(Q, k); await Q.waitForFunction((k) => window.orbiflow.state().print === k && !window.orbiflow.state().moving, k); await waitFrames(Q, 2); shares[k] = await inks(Q, of); }
  ok(shares.pebbles.every((x) => x > 0.01) && shares.rings.every((x) => x > 0.01) && shares.ripples.every((x) => x > 0.001), 'Rings and Ripples: three colours too; and the Pebbles have them, a second one for Q\'s stones and for the crown\'s, which touch their mirror images, and one for each of its corners', `(pebbles ${shares.pebbles.map((x) => (100 * x).toFixed(1)).join(' ')}, rings ${shares.rings.map((x) => (100 * x).toFixed(1)).join(' ')}, ripples ${shares.ripples.map((x) => (100 * x).toFixed(2)).join(' ')} %)`);
  await pickPrint(Q, 'chain'); await Q.waitForFunction(() => window.orbiflow.state().print === 'chain' && !window.orbiflow.state().moving); await waitFrames(Q, 2);
  const sweep = (row, from, to, n) => Q.evaluate(([row, from, to, n]) => {
    const el = document.querySelectorAll('.card')[0].querySelectorAll('input[type=range]')[row], out = [], rings = [];
    const put = (v) => { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); const d = window.orbiflow.shot().data; const c = window.orbiflow.collar(); rings.push([c[0].reach, c[1].reach, c[2].reach]); return d; };
    let prev = put(from).slice();
    for (let i = 1; i <= n; i++) { const d = put(from + ((to - from) * i) / n); let c = 0; for (let j = 0; j < d.length; j += 4) if (Math.abs(prev[j] - d[j]) + Math.abs(prev[j + 1] - d[j + 1]) + Math.abs(prev[j + 2] - d[j + 2]) > 40) c++; out.push(c / (d.length / 4)); prev = d.slice(); }
    const again = put(to); let c = 0; for (let j = 0; j < again.length; j += 4) if (Math.abs(prev[j] - again[j]) + Math.abs(prev[j + 1] - again[j + 1]) + Math.abs(prev[j + 2] - again[j + 2]) > 40) c++;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { out, still: c, rings, min: Number(el.min), max: Number(el.max) };
  }, [row, from, to, n]);
  const judge = (r) => { const s = r.out.slice().sort((a, b) => a - b), med = s[Math.floor(s.length / 2)], top = s[s.length - 1], gap = Math.max(...r.rings.map((q) => Math.abs(q[0] - q[1]))), least = Math.min(...r.rings.map((q) => Math.min(q[0], q[1]))), hop = Math.max(...r.rings.slice(1).map((q, i) => Math.max(Math.abs(q[0] - r.rings[i][0]), Math.abs(q[2] - r.rings[i][2])))); return { okay: r.still === 0 && med > 0 && top < 2.2 * med + 0.004 && gap < 1e-6 && least > 0.02 && hop < 0.06, say: `(a step changes ${(100 * med).toFixed(2)} % of the pane, ${(100 * top).toFixed(2)} % at most; the two rings differ by ${gap.toExponential(1)} at most, the smallest reaches ${least.toFixed(3)}, and a reach moves ${hop.toFixed(3)} at most in a step)` }; };
  const lenRun = await sweep(0, 0.6, 7, 128), jl = judge(lenRun);
  ok(lenRun.min <= 0.6 && lenRun.max >= 7 && jl.okay, 'the neck\'s Length from 0.6 to 7 in 128 steps: both cone points keep their rings, alike, and nothing leaps', jl.say);
  await setRange(Q, 0, 2.4); await settled(Q); await waitFrames(Q, 2);
  const twRun = await sweep(1, -0.5, 0.5, 60), jt = judge(twRun);
  ok(jt.okay, 'the neck\'s Twist from end to end in 60 steps: the same', jt.say);
  await Q.context().close();
  for (const [addr, name] of [['k=22*3', '22∗3'], ['k=22*i', '22∗∞']]) {
    const { page: Q3 } = await open({ viewport: { width: 1280, height: 860 } }, addr, true);
    await rest(Q3);
    const g = await ringed(Q3), i3 = await inks(Q3);
    ok(g.all === 8 && g.good === 8 && i3.every((x) => x > 0.006), name + ' in the chainmail: every copy of its two cone points has a ring in its colour, and the crown its green', `(${g.good} of ${g.all} ${pct(i3)})`);
    await Q3.context().close();
  }
  const { page: Qo } = await open({ viewport: { width: 1280, height: 860 } }, 'k=33*23', true);
  await rest(Qo);
  const ro = await rimsOf(Qo);
  ok(ro.length === 3 && Math.abs(ro[0].reach - 0.694) < 2e-3 && Math.abs(ro[1].reach - 0.694) < 2e-3 && Math.abs(ro[2].reach - 0.614) < 2e-3, '33∗23, whose crown hangs clear of the cone points, is measured as before', `(reaching ${ro.map((r) => r.reach.toFixed(3)).join(' ')}; before: 0.694 0.694 0.614)`);
  await Qo.context().close();
  const { page: Qp } = await open({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, HIS, true);
  await rest(Qp);
  const ip = await inks(Qp);
  ok(await Qp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth) && ip.every((x) => x > 0.006), 'a phone: his address in three colours, and nothing sticks out sideways', pct(ip));
  await Qp.context().close();
}, 16);
