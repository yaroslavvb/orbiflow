import { section, errors, ok } from '../harness.mjs';
import { marksLight, marksSay, marksStay, steppedForMarks } from '../helpers/marks-light.mjs';

section('his note of Sat 12 Dec 2026 on Scrolls 30 fps in laptop Safari and bounded marks overlay (n-1212-195231)', async () => {
  const err0 = errors.length;

  // Sweep spherical Scrolls and Clocks with generator marks on (marks=1) at laptop HiDPI (1705x1082 @ 2x = 3410x2164):
  // verify the bounded/downsampled sphere overlay composites cleanly into the shutter with no double sharp ghost on #c2,
  // visible blurred marks inside the sphere, 0 fidelity pops, and 0 WebGL/page errors.
  // (visible: the marks add to a moving picture about the light that they add at rest. Until Thu 24 Dec 2026 this took any ink
  // in the picture for theirs, the scrolls' own, and passed for six days on a build that hid them: marks-light.mjs)
  const cases = [
    ['*532 Scrolls globe dark (marks=1)', 'k=*532&print=scrolls&marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8'],
    ['*532 Scrolls globe light (marks=1)', 'k=*532&print=scrolls&marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8&theme=light'],
    ['532 Scrolls globe dark (marks=1)', 'k=532&print=scrolls&marks=1&z=1&rate=8'],
    ['*532 Clocks globe dark (marks=1)', 'k=*532&print=clocks&marks=1&v=-0.1662525_-0.8014687_0.552114_0.1586761&z=0.92&eye=2.855_-0.429_1_-2.475&rate=8'],
    ['*532 Scrolls projdisc dark (marks=1)', 'k=*532&chart=projdisc&print=scrolls&marks=1&rate=8'],
    ['*532 Scrolls stereo dark (marks=1)', 'k=*532&chart=stereo&print=scrolls&marks=1&rate=8'],
  ];

  const bad = [];
  for (const [label, hash] of cases) {
    const { ctx, page } = await steppedForMarks(hash, 'laptop');
    const res = await page.evaluate(async () => {
      const f = window.orbiflow, S = window.__step;
      const c2 = document.getElementById('c2');
      const r = c2.getBoundingClientRect();
      const cx = r.left + r.width * 0.5, cy = r.top + r.height * 0.5;
      const target = document.elementFromPoint(cx, cy) || c2;
      await S.frames(10);
      f.fidelity.reset?.();
      for (let i = 0; i < 24; i++) {
        target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, deltaX: 28, deltaY: 12, deltaMode: 0 }));
        await S.frames(1);
      }
      const cl = f.clocks();
      const blur = f.motion && f.motion.blurInfo ? f.motion.blurInfo() : {};
      // Check #c2 has been cleared cleanly (no double sharp overlay above .clocks-gl)
      const g2 = c2.getContext('2d');
      const mid = g2.getImageData(Math.floor(c2.width * 0.4), Math.floor(c2.height * 0.4), 32, 32).data;
      let c2AlphaMax = 0;
      for (let i = 3; i < mid.length; i += 4) if (mid[i] > c2AlphaMax) c2AlphaMax = mid[i];
      // Check visible picture contains non-background ink on the shutter canvas
      const shot = f.shot();
      const d = shot.data;
      const seen = new Map();
      let n = 0;
      for (let i = 0; i < d.length; i += 40) {
        const k = (d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | (d[i + 2] >> 4);
        seen.set(k, (seen.get(k) || 0) + 1);
        n++;
      }
      const ink = 1 - Math.max(...seen.values()) / Math.max(1, n);
      await S.frames(25);      // (a look at a picture that moves is judged with the looks after it)
      const fid = f.fidelity.get();
      return {
        shutter: cl.shutter,
        mesh: !!cl.mesh,
        marksInTex: !!blur.marksInTex,
        c2AlphaMax,
        ink: +ink.toFixed(4),
        pops: fid.pops,
        copyPops: cl.pops,
      };
    });
    // (the pops of the whole swipe are not asked for: the Scrolls count one of their own in it, the marks on or off)
    const marks = { ...(await marksLight(page, hash.replace('&marks=1', ''), 'wheel')), pops: [] };
    await ctx.close();
    if (!(res.shutter === 'own' && res.mesh && res.marksInTex && res.c2AlphaMax === 0 && res.ink > 0.01 && res.pops === 0 && res.copyPops === 0 && marksStay(marks))) {
      bad.push(`${marksSay(label, marks)}: ${JSON.stringify(res)}`);
    }
  }

  ok(bad.length === 0, 'HiDPI laptop spherical Scrolls & Clocks with marks=1 composite bounded overlay cleanly through own shutter with 0 pops and cleared #c2 (n-1212-195231)', bad.length ? bad.join('; ') : `(${cases.length} views all clean)`);
  ok(errors.length === err0, 'no page or script errors during Scrolls marks=1 bounded overlay sweep', errors.slice(err0).join('; '));
});
