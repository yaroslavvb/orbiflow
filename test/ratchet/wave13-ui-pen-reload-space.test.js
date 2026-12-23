// Wave 13 browser ratchets:
//   1. n-1216-093511: Unified Scrolls|Clocks segmented card & simplified mobile #print-menu layout
//   2. n-1216-101756: Fast GPU-composited .pen-ring hover tracking with zero layout thrash
//   3. n-1216-102217: Long-press / right-click on Reload (#reset2) special-points menu (#centre-pop)
//   4. n-1216-110419: Canvas click + Space unfolds on x and unfoldable/zippable surfaces
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, resolveChromeBin } from '../../tools/lib/playwright.mjs';
import { contextOf, pick } from '../../tools/lib/devices.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const chromeBin = resolveChromeBin();

let tmpDir = '';
let server = null;
let baseUrl = '';
let browser = null;

before(async () => {
  if (!chromeBin) return;
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbiflow-wave13-ratchet-'));
  const htmlPath = path.join(tmpDir, 'index.html');
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  execFileSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--app', '--skip-gen', '--out', htmlPath], { cwd: REPO, env, stdio: 'pipe' });
  const html = fs.readFileSync(htmlPath);
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({
    executablePath: chromeBin,
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
  });
});

after(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function openView(deviceId, hash, theme = 'dark') {
  const dev = pick(deviceId)[0];
  const ctx = await browser.newContext({ ...contextOf(dev, { colorScheme: theme }), serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const fullHash = theme === 'light' ? `${hash}${hash ? '&' : ''}theme=light` : hash;
  await page.goto(`${baseUrl}/index.html#${fullHash}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!window.orbiflow?.state?.()?.sig, undefined, { timeout: 20000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return { ctx, page, errors };
}

// (in the long list, where both stand: a press opens the short one since his note of Tue 22 Dec 2026, 11:56, "just jets,
// clocks, weave, and fan", and there the Clocks are a line of their own)
test('n-1216-093511: Scrolls+Clocks form one unified segmented card in #print-menu across Pixel 10, iPad, Laptop in dark & light', { skip: !chromeBin }, async () => {
  const hash = 'k=*642&p=k0-k1-k2&c=&print=jets&tc=c2.0.0.1_t2.0.0.1';
  for (const deviceId of ['pixel-10', 'ipad-chrome', 'laptop']) {
    for (const theme of ['dark', 'light']) {
      const { ctx, page, errors } = await openView(deviceId, hash, theme);
      try {
        await page.click('#print-pick', { button: 'right' });
        await page.waitForFunction(() => !document.getElementById('print-menu').hidden);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const info = await page.evaluate(() => {
          const menu = document.getElementById('print-menu');
          const pair = menu.querySelector('.print-pair');
          const sc = pair.querySelector('[data-print="scrolls"]');
          const cl = pair.querySelector('[data-print="clocks"]');
          const pr = pair.getBoundingClientRect();
          const sr = sc.getBoundingClientRect();
          const cr = cl.getBoundingClientRect();
          const opts = [...menu.querySelectorAll('.print-opt')].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect());
          return {
            overflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
            pairW: pr.width,
            sumW: sr.width + cr.width,
            gap: Math.abs(cr.left - sr.right),
            sameTop: Math.abs(sr.top - cr.top),
            sameBottom: Math.abs(sr.bottom - cr.bottom),
            clBorderLeft: parseFloat(getComputedStyle(cl).borderLeftWidth) || 0,
            minH: Math.min(...opts.map((r) => r.height)),
            menuInside: menu.getBoundingClientRect().right <= window.innerWidth + 0.5,
          };
        });
        assert.deepEqual(errors, [], `${deviceId}/${theme}: no page errors`);
        assert.ok(info.overflow <= 1, `${deviceId}/${theme}: no horizontal overflow (${info.overflow})`);
        assert.ok(info.menuInside, `${deviceId}/${theme}: print-menu fits viewport`);
        assert.ok(info.gap < 0.5, `${deviceId}/${theme}: Scrolls & Clocks adjoin with zero gap (${info.gap})`);
        assert.ok(Math.abs(info.pairW - info.sumW) < 1, `${deviceId}/${theme}: Scrolls+Clocks fill unified .print-pair`);
        assert.ok(info.sameTop < 0.5 && info.sameBottom < 0.5, `${deviceId}/${theme}: aligned heights`);
        assert.ok(info.clBorderLeft >= 0.5, `${deviceId}/${theme}: vertical divider separates Scrolls and Clocks`);
        if (deviceId === 'pixel-10') {
          assert.ok(info.minH >= 40, `pixel-10/${theme}: mobile print-menu targets >= 40px (${info.minH})`);
        }
      } finally {
        await ctx.close();
      }
    }
  }
});

test('n-1216-101756: Pencil hover .pen-ring tracks via translate3d with zero layout thrash across data-act states', { skip: !chromeBin }, async () => {
  const { ctx, page, errors } = await openView('ipad-chrome', 'k=3333&print=jets', 'dark');
  const cdp = await ctx.newCDPSession(page);
  try {
    const box = await page.locator('#c2').boundingBox();
    const x0 = box.x + box.width * 0.45;
    const y0 = box.y + box.height * 0.45;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0, y: y0, pointerType: 'pen', button: 'none', buttons: 0 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

    const rPan = await page.evaluate(() => {
      const r = document.querySelector('.pen-ring');
      const q = r.getBoundingClientRect();
      return {
        hidden: r.hidden,
        act: r.dataset.act,
        transform: r.style.transform,
        offsetW: r.offsetWidth,
        offsetH: r.offsetHeight,
        rectW: q.width,
        cx: q.left + q.width / 2,
        cy: q.top + q.height / 2,
        contain: getComputedStyle(r).contain,
      };
    });
    assert.equal(rPan.hidden, false);
    assert.equal(rPan.act, '');
    assert.match(rPan.transform, /translate3d\(/);
    assert.equal(rPan.offsetW, 14, 'layout width stays fixed at 14px');
    assert.equal(rPan.offsetH, 14, 'layout height stays fixed at 14px');
    assert.ok(Math.abs(rPan.rectW - 14) < 0.5, `pan mode visual width ~14px (${rPan.rectW})`);
    assert.ok(Math.abs(rPan.cx - x0) < 1 && Math.abs(rPan.cy - y0) < 1, 'ring centered on pen tip');
    assert.ok(rPan.contain.includes('layout') && rPan.contain.includes('size'), 'contain isolates layout/size');

    // Toggle Draw on (#draw-btn) and verify offsetWidth/offsetHeight stay fixed while visual dot scales down
    await page.click('#draw-btn');
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + 35, y: y0 - 20, pointerType: 'pen', button: 'none', buttons: 0 });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const rDraw = await page.evaluate(() => {
      const r = document.querySelector('.pen-ring');
      const q = r.getBoundingClientRect();
      return { act: r.dataset.act, offsetW: r.offsetWidth, offsetH: r.offsetHeight, rectW: q.width, cx: q.left + q.width / 2, cy: q.top + q.height / 2 };
    });
    assert.equal(rDraw.act, 'draw');
    assert.equal(rDraw.offsetW, 14);
    assert.equal(rDraw.offsetH, 14);
    assert.ok(rDraw.rectW < 12, `draw mode scales visual dot down (${rDraw.rectW})`);
    assert.ok(Math.abs(rDraw.cx - (x0 + 35)) < 1 && Math.abs(rDraw.cy - (y0 - 20)) < 1, 'ring tracks updated pen position');

    // Also test data-act="tap" when hovering a generator mark on 23i (P2 sits at disc centre)
    const tapTest = await openView('ipad-chrome', 'k=23i&print=jets&marks=1', 'dark');
    const tapCdp = await tapTest.ctx.newCDPSession(tapTest.page);
    try {
      const tBox = await tapTest.page.locator('#c2').boundingBox();
      const tx = tBox.x + tBox.width * 0.5, ty = tBox.y + tBox.height * 0.5;
      await tapCdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: tx, y: ty, pointerType: 'pen', button: 'none', buttons: 0 });
      await tapTest.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const rTap = await tapTest.page.evaluate(() => {
        const r = document.querySelector('.pen-ring');
        const q = r.getBoundingClientRect();
        return { act: r.dataset.act, offsetW: r.offsetWidth, offsetH: r.offsetHeight, rectW: q.width };
      });
      assert.equal(rTap.act, 'tap');
      assert.equal(rTap.offsetW, 14);
      assert.equal(rTap.offsetH, 14);
      assert.ok(rTap.rectW > 20, `tap mode scales visual ring up (${rTap.rectW})`);
      assert.deepEqual(tapTest.errors, []);
    } finally {
      await tapTest.ctx.close();
    }
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test('n-1216-102217: long-press & right-click on Reload (#reset2) opens #centre-pop and centres on special points across H/E/S', { skip: !chromeBin }, async () => {
  // 1. Hyperbolic 3333 repro: long-press + right-click, touch targets >= 40px, select Q3, Escape, outside dismiss.
  // Since Thu 17 Dec 2026 the list has no "Origin" (n-1217-115320: a press on Reload is the way home), each place is
  // its generator's chip (p-1921d119-1217-1148), and with a generator chosen in Play a press on Reload centres on it
  // (n-1216-130334: this address asks for dir=orbit.3, the turn about P3).
  {
    const { ctx, page, errors } = await openView('laptop', 'k=3333&p=01a.a23&c=2.63392_0_0&print=jets&dir=orbit.3', 'dark');
    try {
      // Right-click opens menu
      await page.click('#reset2', { button: 'right' });
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden);
      const menuInfo = await page.evaluate(() => {
        const pop = document.getElementById('centre-pop');
        const opts = [...pop.querySelectorAll('.centre-opt')];
        return {
          labels: opts.map((b) => b.querySelector('.gen-name').textContent.trim()),
          marks: opts.filter((b) => b.querySelector('.gen-chip svg.gen-ico')).length,
          origin: !!pop.querySelector('[data-centre-id="origin"]'),
          minH: Math.min(...opts.map((b) => b.getBoundingClientRect().height)),
          inside: pop.getBoundingClientRect().right <= window.innerWidth + 0.5 && pop.getBoundingClientRect().bottom <= window.innerHeight + 0.5,
        };
      });
      assert.deepEqual(menuInfo.labels, ['P3', 'Q3', 'R3', 'S3']);
      assert.equal(menuInfo.marks, 4, 'each place is drawn with the mark of its generator');
      assert.equal(menuInfo.origin, false, 'no "Origin" in the list');
      assert.ok(menuInfo.minH >= 40, `touch target height >= 40px (${menuInfo.minH})`);
      assert.ok(menuInfo.inside, 'centre-pop fits within viewport');

      // Escape dismisses and returns focus to #reset2
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'reset2');

      // Pointer long-press opens menu without triggering click reset
      const box = await page.locator('#reset2').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden, undefined, { timeout: 3000 });
      await page.mouse.up();
      await page.waitForTimeout(80);
      assert.equal(await page.evaluate(() => document.getElementById('centre-pop').hidden), false, 'menu stays open after long-press release');

      // Select Q3 and verify pattern address changed to a centered Q3 view; then a press on Reload itself, which with
      // Play's path on the turn about P3 (dir=orbit.3) brings P3 to the middle, as choosing P3 from the list does
      const viewOf = (addr) => (addr.match(/(?:^|&)v=([^&]*)/) || [])[1] || '';
      await page.click('#centre-pop .centre-opt[data-centre-id="f1"]');
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      const addrQ3 = await page.evaluate(() => window.orbiflow.state().address);
      assert.match(addrQ3, /v=/, 'centering on Q3 updates view address');
      await page.click('#reset2');
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const addrPress = await page.evaluate(() => window.orbiflow.state().address);
      assert.equal(await page.evaluate(() => document.getElementById('centre-pop').hidden), true, 'a press opens no list');
      // (since Fri 18 Dec 2026, n-1218-093718, the place chosen from the list is kept: the press comes back to Q3, the
      //  later choice of the two; Q3's own key puts it down, and Reload then goes to Play's generator, P3)
      assert.equal(viewOf(addrPress), viewOf(addrQ3), 'the press comes back to Q3, the place kept');
      assert.match(addrPress, /(?:^|&)at=f1(?:&|$)/, 'the kept place is in the address');
      await page.click('#reset2', { button: 'right' });
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden);
      assert.equal(await page.getAttribute('#centre-pop .centre-opt[data-centre-id="f1"]', 'aria-checked'), 'true', 'Q3 is lit in the list');
      await page.click('#centre-pop .centre-opt[data-centre-id="f1"]');
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const addrDown = await page.evaluate(() => window.orbiflow.state().address);
      assert.doesNotMatch(addrDown, /(?:^|&)at=/, 'Q3 put down by its own key');
      assert.notEqual(viewOf(addrDown), viewOf(addrQ3), 'putting Q3 down moved the picture off it');
      await page.click('#reset2', { button: 'right' });
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden);
      await page.click('#centre-pop .centre-opt[data-centre-id="f0"]');
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      const addrP3 = await page.evaluate(() => window.orbiflow.state().address);
      assert.equal(viewOf(addrDown), viewOf(addrP3), 'with dir=orbit.3 chosen and no place kept, Reload centres on P3 as the list\'s P3 does');

      // Outside click dismisses
      await page.click('#reset2', { button: 'right' });
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden);
      await page.mouse.click(20, 200);
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 2. Mobile light theme + cusp/handle/E/S coverage
  for (const [sig, targetId] of [['23i', 'f2'], ['o33', 'c1-'], ['*632', 'k0'], ['*532', 'k0']]) {
    const { ctx, page, errors } = await openView('pixel-10', `k=${sig}&print=chain`, 'light');
    try {
      await page.click('#reset2', { button: 'right' });
      await page.waitForFunction(() => !document.getElementById('centre-pop').hidden);
      const minH = await page.evaluate(() => Math.min(...[...document.querySelectorAll('#centre-pop .centre-opt')].map((b) => b.getBoundingClientRect().height)));
      assert.ok(minH >= 40, `${sig} mobile light theme >= 40px (${minH})`);
      await page.click(`#centre-pop .centre-opt[data-centre-id="${targetId}"]`);
      await page.waitForFunction(() => document.getElementById('centre-pop').hidden);
      assert.deepEqual(errors, [], `${sig}: no errors`);
    } finally {
      await ctx.close();
    }
  }
});

test('n-1216-110419: clicking main Surface panel then pressing Space unfolds x and unfoldable/zippable surfaces', { skip: !chromeBin }, async () => {
  // 1. Exact repro: #k=x&print=jets&tab=surface&unf=0 (already open at 0), click #c3, press Space -> unfolds & Space toggles pause/play
  {
    const { ctx, page, errors } = await openView('laptop', 'k=x&print=jets&tab=surface&unf=0', 'dark');
    try {
      const box = await page.locator('#stage3').boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      const active = await page.evaluate(() => document.activeElement?.id || '');
      assert.equal(active, 'c3', 'clicking main panel focuses #c3');
      await page.keyboard.press('Space');
      await page.waitForFunction(() => {
        const s = window.orbiflow.unfold?.state?.();
        return !!s && s.open && (s.playing || s.j > 0.02);
      }, undefined, { timeout: 6000 });
      await page.waitForTimeout(250);
      await page.keyboard.press('Space');
      const paused = await page.evaluate(() => window.orbiflow.unfold.state());
      assert.equal(paused.open, true);
      assert.equal(paused.playing, false, 'second Space pauses unfolding');
      await page.keyboard.press('Space');
      await page.waitForFunction(() => window.orbiflow.unfold?.state?.()?.playing === true, undefined, { timeout: 3000 });
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }

  // 2. Closed Unfold on Surface tab: x, *642, 2222 -> click #c3, press Space -> opens & unfolds
  for (const sig of ['x', '*642', '2222']) {
    const { ctx, page, errors } = await openView('laptop', `k=${sig}&print=jets&tab=surface`, 'dark');
    try {
      const box = await page.locator('#stage3').boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.keyboard.press('Space');
      await page.waitForFunction(() => {
        const s = window.orbiflow.unfold?.state?.();
        return !!s && s.open && (s.playing || s.holding || s.j > 0.02);
      }, undefined, { timeout: 8000 });
      assert.deepEqual(errors, [], `${sig}: no errors`);
    } finally {
      await ctx.close();
    }
  }

  // 3. Zippable-only surface (22f) and gk=zip on Surface tab -> click #c3, press Space -> opens Zip and plays
  for (const hash of ['k=22f&print=chain&tab=surface&dec=0', 'k=x&print=jets&tab=surface&gk=zip']) {
    const { ctx, page, errors } = await openView('laptop', hash, 'dark');
    try {
      const box = await page.locator('#stage3').boundingBox();
      await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.5);
      await page.keyboard.press('Space');
      await page.waitForFunction(() => {
        const z = window.orbiflow.zip?.state?.();
        return !!z && z.open && (z.busy || z.auto || z.pos > 0);
      }, undefined, { timeout: 8000 });
      assert.deepEqual(errors, [], `${hash}: no errors`);
    } finally {
      await ctx.close();
    }
  }
});
