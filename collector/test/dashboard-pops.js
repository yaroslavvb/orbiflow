import assert from 'node:assert/strict';
import path from 'node:path';

// Two rules count pops, and the old one many times as many. In a window that holds both, the tile shows the new count alone, each
// number says which count it is, and one sentence stands by the timeline and by each table. A window with one count is as it was.
export async function checkPopCounts({ context, baseUrl, phone, laptop, screenshotDir }) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const since = Date.now() - 3600_000;
  let mixed = true;
  await page.route('**/api/summary?**', async route => {
    const json = await (await route.fetch()).json();
    const [old, ...rest] = json.byBuildId;
    Object.assign(json.kpis, mixed ? { popRule: 'mixed', totalPops: 6360, popRules: { 1: { pops: 6310 }, 2: { pops: 50, firstTs: since } } }
      : { popRule: 1, totalPops: 6310, popRules: { 1: { pops: 6310 } } });
    Object.assign(old, { popRule: 1, pops: 6310 });
    for (const b of rest) Object.assign(b, { popRule: 2, pops: 50 });
    for (const c of json.byCombo) Object.assign(c, { popRule: mixed ? 'mixed' : 1, pops: 7 });
    await route.fulfill({ json });
  });
  await page.route('**/api/swipes?**', async route => {
    const json = await (await route.fetch()).json();
    json.swipes.forEach((s, i) => Object.assign(s, { popRule: i + 1, pops: 4 - i }));
    await route.fulfill({ json });
  });
  const text = async sel => (await page.textContent(sel)).replace(/\s+/g, ' ');
  try {
    await page.setViewportSize(laptop.viewport);
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    assert.equal((await text('#kpi-pops')).trim(), '50');
    assert.match(await text('#kpi-pops-sub'), /New count, since .+\. The old count was 6,310\. Do not compare them\. Both counts · /);
    assert.match(await text('#kpi-ops-sub'), /pop, both counts/);
    const note = /Pops are counted a new way since .+ do not compare the old count with the new one\./;
    assert.match(await text('#timeline-pops'), note);
    await page.click('[data-tab="hotspots"]');
    assert.match(await text('#tab-panel-hotspots'), note);
    assert.match(await text('#tab-panel-hotspots tbody'), /7 ?.*old \+ new count/);
    await page.click('[data-tab="swipes"]');
    await page.waitForSelector('#tab-panel-swipes [data-inspect-id]');
    assert.match(await text('#tab-panel-swipes'), /4 pop ?old count.+3 pop ?new count/);
    await page.click('[data-tab="breakdowns"]');
    const builds = page.locator('.breakdown-box').filter({ has: page.locator('h3', { hasText: 'By Build SHA' }) });
    assert.match((await builds.textContent()).replace(/\s+/g, ' '), note);
    assert.match(await builds.locator('tbody tr').first().textContent(), /6,310[^]*old count/);
    assert.match(await builds.locator('tbody tr').nth(1).textContent(), /50[^]*new count/);
    for (const profile of [phone, laptop]) {
      await page.setViewportSize(profile.viewport);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), profile.id);
      await page.locator('.kpi-card').filter({ has: page.locator('#kpi-pops') })
        .screenshot({ path: path.join(screenshotDir, `dashboard-pop-counts-${profile.id}.png`) });
      await page.locator('#timeline-panel').screenshot({ path: path.join(screenshotDir, `dashboard-pop-timeline-${profile.id}.png`) });
      await builds.screenshot({ path: path.join(screenshotDir, `dashboard-pop-builds-${profile.id}.png`) });
    }
    mixed = false;
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    assert.equal((await text('#kpi-pops')).trim(), '6,310');
    assert.match(await text('#kpi-pops-sub'), /episodes?, old count/);
    assert.equal(await text('#timeline-pops'), '');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
