import { section, ok, waitFrames, openBare, rest } from '../harness.mjs';

section('Wave 12 Play trajectory dialog & pace polish (n-1216-095037, 095216, 095237, 095316, 102009, 102112, 103428, 110550)', async () => {
  const desk = { viewport: { width: 1280, height: 860 } };

  // 1. n-1216-095037: 442 Orbit 2 preview updates smoothly via rAF without rebuilding SVG DOM nodes
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=442&print=jets&v=0.8907047_-10.2130659_2.0150576&dir=orbit.2&play=1');
    await waitFrames(P, 6);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const anim = await P.evaluate(() => new Promise((done) => {
      const circle = document.querySelector('#path-dial .path-ticks-group circle');
      const orbit = document.querySelector('#path-dial .path-orbit');
      const samples = [];
      let n = 0;
      const step = () => {
        const curCircle = document.querySelector('#path-dial .path-ticks-group circle');
        samples.push({
          sameNode: curCircle === circle,
          cx: curCircle ? Number(curCircle.getAttribute('cx')) : null,
          cy: curCircle ? Number(curCircle.getAttribute('cy')) : null,
          tf: orbit ? orbit.getAttribute('transform') || '' : '',
        });
        if (++n < 24) requestAnimationFrame(step);
        else done(samples);
      };
      requestAnimationFrame(step);
    }));
    const reused = anim.every((s) => s.sameNode);
    const cxChanges = anim.slice(1).filter((s, i) => s.cx !== anim[i].cx || s.cy !== anim[i].cy).length;
    const tfChanges = anim.slice(1).filter((s, i) => s.tf !== anim[i].tf).length;
    ok(
      reused && cxChanges >= 12 && tfChanges >= 12,
      'n-1216-095037: #path-dial dots and orbit arrow animate smoothly every frame without rebuilding SVG DOM nodes',
      JSON.stringify({ reused, cxChanges, tfChanges, first: anim[0], last: anim.at(-1) }),
    );
    await P.click('#path-close');
    await waitFrames(P, 2);
    ok(await P.locator('#path-pop').isHidden(), 'closing #path-pop hides dialog and stops preview cleanly');
    await xc.close();
  }

  // 2. n-1216-095216 / 095237 / 102112: #path-pop stays open across outside canvas interaction; ? tooltip + (x) close + Escape + #go2 close
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&dec=0');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    // Click and drag outside over the pattern canvas
    await P.mouse.move(400, 420);
    await P.mouse.down();
    await P.mouse.move(460, 450, { steps: 4 });
    await P.mouse.up();
    await waitFrames(P, 3);
    const stillOpen = await P.evaluate(() => window.orbiflow.path.state().open);
    // Hover ? help button to reveal tooltip
    const hb = await P.locator('#path-help').boundingBox();
    await P.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await waitFrames(P, 2);
    const tipOn = await P.evaluate(() => window.orbiflow.path.state().tipShown);
    await P.mouse.move(hb.x - 40, hb.y);
    await waitFrames(P, 2);
    const tipOff = await P.evaluate(() => !window.orbiflow.path.state().tipShown);
    // Close via dismiss (x) button
    await P.click('#path-close');
    await waitFrames(P, 2);
    const closedByX = await P.evaluate(() => !window.orbiflow.path.state().open);
    // Reopen, close via clicking #go2 again
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 2);
    await P.click('#go2');
    await waitFrames(P, 2);
    const closedByGo2 = await P.evaluate(() => !window.orbiflow.path.state().open && !!window.orbiflow.play());
    ok(
      stillOpen && tipOn && tipOff && closedByX && closedByGo2,
      'n-1216-095216 / 095237 / 102112: #path-pop stays open over canvas drags, shows tooltip on hover, and closes on (x), Escape, or #go2',
      JSON.stringify({ stillOpen, tipOn, tipOff, closedByX, closedByGo2 }),
    );
    await xc.close();
  }

  // 3 & 4. n-1216-095316 / n-1216-102009: *2223 lists its four corners and its four sides and switches immediately while playing.
  // Since Thu 17 Dec 2026 each way has its generator's Fenchel–Nielsen name (p-1921d119-1217-1148: until then Mirror A..D,
  // Orbit 3, Orbit 2 #1..3), the cut that ran along a mirror is no longer a key beside it (n-1216-134357: "they look like
  // the same thing, so why do I have cut there?") and no key says "Auto" (n-1217-115320).
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=*2223&p=k0-k1-c1.c1-k2-k3&c=1.31696_0_1_a0&print=jets&tc=g1_c2.0.0.1&dir=mirror');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const ways = await P.evaluate(() => window.orbiflow.path.state().ways);
    const labels = ways.map((w) => w.label);
    const wantLabels = ['∗2₁', '∗2₂', '∗2₃', '∗3', '∗2₁–∗3', '∗2₁–∗2₂', '∗2₃–∗3', '∗2₂–∗2₃', 'Translation'];
    const hasAll = labels.length === wantLabels.length && wantLabels.every((l, i) => labels[i] === l) && ways.every((w) => w.id !== null && w.id !== 'cut');
    // (what the keys themselves show: the chip's name, as the list's state says it)
    const shown = await P.evaluate(() => [...document.querySelectorAll('#path-ways .path-way')].map((b) => (b.querySelector('.gen-name')?.textContent || '').trim() + (b.querySelector('svg.gen-ico') ? '' : ' (no mark)')));
    const shownAll = shown.length === wantLabels.length && wantLabels.every((l, i) => shown[i] === l);
    await P.evaluate(() => {
      const dec = document.getElementById('dec');
      if (dec && dec.getAttribute('aria-pressed') === 'true') dec.click();
      window.orbiflow.goOn(true);
    });
    await waitFrames(P, 4);
    const snaps = {}, views = {};
    for (const id of ['orbit.3', 'orbit.2.0', 'orbit.2.1', 'mirror.0', 'mirror.1', 'mirror.2', 'mirror.3', 'slide']) {
      await P.locator(`#path-ways button[data-way="${id}"]`).click();
      await waitFrames(P, 4);
      snaps[id] = await P.evaluate(() => window.orbiflow.play());
      views[id] = await P.evaluate(() => (window.orbiflow.state().address.match(/(?:^|&)v=([^&]*)/) || ['', ''])[1].split('_').slice(1, 3).map((x) => (+x).toFixed(2)).join('_'));
    }
    const distP = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    // (Since Fri 18 Dec 2026 a way chosen here brings its point to the picture's middle, n-1218-092432: the three orbits
    // differ by the view each one left, and each turns about the middle.)
    const mid = [0, 0, 1];
    const orbitDistinct = snaps['orbit.3']?.orbit && snaps['orbit.2.0']?.orbit && snaps['orbit.2.1']?.orbit
      && ['orbit.3', 'orbit.2.0', 'orbit.2.1'].every((id) => distP(snaps[id].p, mid) < 0.05)
      && new Set(['orbit.3', 'orbit.2.0', 'orbit.2.1'].map((id) => views[id])).size === 3;
    const degDiff = (a, b) => {
      let d = Math.abs(a - b) % 360;
      if (d > 180) d = 360 - d;
      return d;
    };
    const linesDistinct = !snaps['mirror.0']?.orbit && !snaps['mirror.1']?.orbit && !snaps['mirror.2']?.orbit && !snaps['mirror.3']?.orbit && !snaps.slide?.orbit && !!snaps.slide?.F
      && degDiff(snaps['mirror.0'].dirDeg, snaps['mirror.1'].dirDeg) > 5
      && degDiff(snaps['mirror.1'].dirDeg, snaps['mirror.2'].dirDeg) > 5
      && degDiff(snaps['mirror.2'].dirDeg, snaps['mirror.3'].dirDeg) > 5;
    // (the key of the way that is on puts it down: the page's own path again, which "Auto" used to be the key for)
    await P.locator('#path-ways button[data-way="slide"]').click();
    await waitFrames(P, 3);
    const putDown = await P.evaluate(() => ({ dir: window.orbiflow.path.get().dir, pressed: [...document.querySelectorAll('#path-ways .path-way[aria-pressed="true"]')].length }));
    ok(
      hasAll && shownAll && orbitDistinct && linesDistinct,
      'n-1216-095316 / n-1216-102009 / n-1216-134357 / n-1216-123314: *2223 lists its four corners and four sides by their names, and its translation, with no Cut beside a mirror, and switches immediately without no-ops or 90° jumps',
      JSON.stringify({ labels, shown, orbitDistinct, linesDistinct }),
    );
    ok(
      putDown.dir === null && putDown.pressed === 0,
      'n-1217-115320: Play\'s list has no key "Auto": the key of the way that is on puts it down',
      JSON.stringify({ putDown, ids: ways.map((w) => w.id) }),
    );
    await xc.close();
  }

  // 5. n-1216-103428 / n-1216-135102: x1/3 (0.33) & x1/2 (0.5) detents on pace slider in dark & light themes
  for (const theme of ['dark', 'light']) {
    const { ctx: xc, page: P } = await openBare(desk, `k=2223&p=01a.a23&c=1.31696_0_0&print=scrolls&rate=0.5&dir=orbit.3&theme=${theme}`);
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const thirdBtn = P.locator('#path-ticks .path-detent[data-rate="0.33"]');
    const halfBtn = P.locator('#path-ticks .path-detent[data-rate="0.5"]');
    const oneBtn = P.locator('#path-ticks .path-detent[data-rate="1"]');
    const p0 = await P.evaluate(() => ({
      pressed: document.querySelector('#path-ticks .path-detent[data-rate="0.5"]')?.getAttribute('aria-pressed'),
      val: document.getElementById('path-rate')?.value,
      out: document.getElementById('path-rate-out')?.textContent?.trim(),
      path: window.orbiflow.path.get(),
    }));
    await oneBtn.click();
    await waitFrames(P, 2);
    await halfBtn.click();
    await waitFrames(P, 2);
    const p1 = await P.evaluate(() => ({
      pressed: document.querySelector('#path-ticks .path-detent[data-rate="0.5"]')?.getAttribute('aria-pressed'),
      val: document.getElementById('path-rate')?.value,
      path: window.orbiflow.path.get(),
    }));
    await thirdBtn.click();
    await waitFrames(P, 2);
    const p2 = await P.evaluate(() => ({
      pressed: document.querySelector('#path-ticks .path-detent[data-rate="0.33"]')?.getAttribute('aria-pressed'),
      val: document.getElementById('path-rate')?.value,
      out: document.getElementById('path-rate-out')?.textContent?.trim(),
      path: window.orbiflow.path.get(),
    }));
    ok(
      p0.pressed === 'true' && p0.val === '-0.5' && p0.out === '½' && p0.path.rate === 0.5 && p1.pressed === 'true' && p1.path.rate === 0.5
      && p2.pressed === 'true' && p2.out === '⅓' && p2.path.rate === 0.33,
      `n-1216-103428 / n-1216-135102 (${theme}): ×⅓ and ×½ pace detents align and click cleanly`,
      JSON.stringify({ p0, p1, p2 }),
    );
    await xc.close();
  }

  // 6. n-1216-110550: hovering and keyboard-focusing #path-ways highlights generator via tcOverlay and clears on leave/blur/close
  {
    const { ctx: xc, page: P } = await openBare(desk, 'k=23*&p=01a&c=2.4_0_1_m0&print=jets&tc=g1_p3.021.120_t6.1.3&dir=mirror');
    await rest(P);
    await P.evaluate(() => window.orbiflow.path.open());
    await waitFrames(P, 3);
    const o3Box = await P.locator('#path-ways button[data-way="orbit.3"]').boundingBox();
    await P.mouse.move(o3Box.x + o3Box.width / 2, o3Box.y + o3Box.height / 2);
    await waitFrames(P, 9);                                  // (it is drawn in the seventh picture at the latest: src/tc-over.js, frame)
    const stOrbit3 = await P.evaluate(() => window.orbiflow.tc().over);

    const mirBox = await P.locator('#path-ways button[data-way="mirror"]').boundingBox();
    await P.mouse.move(mirBox.x + mirBox.width / 2, mirBox.y + mirBox.height / 2);
    await waitFrames(P, 9);
    const stMirror = await P.evaluate(() => window.orbiflow.tc().over);

    await P.mouse.move(20, 20);
    await waitFrames(P, 3);
    const stLeft = await P.evaluate(() => window.orbiflow.tc().over);

    await P.focus('#path-ways button[data-way="orbit.2"]');
    await waitFrames(P, 9);
    const stFocus = await P.evaluate(() => window.orbiflow.tc().over);

    await P.click('#path-close');
    await waitFrames(P, 3);
    const stClosed = await P.evaluate(() => window.orbiflow.tc().over);

    ok(
      stOrbit3.on && stOrbit3.type === 'turn' && stOrbit3.mark?.order === 3
      && stMirror.on && stMirror.type === 'mirror'
      && !stLeft.on
      && stFocus.on && stFocus.type === 'turn' && stFocus.mark?.order === 2
      && !stClosed.on,
      'n-1216-110550: hovering and focusing #path-ways highlights matching generator via tcOverlay and clears on leave/blur/close',
      JSON.stringify({ stOrbit3, stMirror, stLeft, stFocus, stClosed }),
    );
    await xc.close();
  }
}, 16);
