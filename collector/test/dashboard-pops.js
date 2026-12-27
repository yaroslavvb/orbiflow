import assert from 'node:assert/strict';
import path from 'node:path';

// Four rules count pops, and the first many times as many. In a window that holds more than one, the tile shows the newest count alone, each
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
    Object.assign(json.kpis, mixed ? { popRule: 'mixed', totalPops: 6400, popRules: { 1: { pops: 6310 }, 3: { pops: 40, firstTs: since - 3600_000 }, 4: { pops: 50, firstTs: since } } }
      : { popRule: 1, totalPops: 6310, popRules: { 1: { pops: 6310 } } });
    Object.assign(old, { popRule: 1, pops: 6310 });
    for (const b of rest) Object.assign(b, { popRule: 4, pops: 50 });
    for (const c of json.byCombo) Object.assign(c, { popRule: mixed ? 'mixed' : 1, pops: 7 });
    await route.fulfill({ json });
  });
  await page.route('**/api/swipes?**', async route => {
    const json = await (await route.fetch()).json();
    json.swipes.forEach((s, i) => Object.assign(s, { popRule: [1, 3, 4][i % 3], pops: 4 - i }));
    await route.fulfill({ json });
  });
  const text = async sel => (await page.textContent(sel)).replace(/\s+/g, ' ');
  try {
    await page.setViewportSize(laptop.viewport);
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    assert.equal((await text('#kpi-pops')).trim(), '50');
    assert.match(await text('#kpi-pops-sub'), /By rule 4, since .+\. Rule 3 had 40\. The old count had 6,310\. Do not compare them\. All counts · /);
    assert.match(await text('#kpi-ops-sub'), /pop, both counts/);
    const note = /Pops are counted by another rule since .+\. Compare only numbers of one rule\./;
    assert.match(await text('#timeline-pops'), note);
    await page.click('[data-tab="hotspots"]');
    assert.match(await text('#tab-panel-hotspots'), note);
    assert.match(await text('#tab-panel-hotspots tbody'), /7 ?.*by more than one rule/);
    await page.click('[data-tab="swipes"]');
    await page.waitForSelector('#tab-panel-swipes [data-inspect-id]');
    assert.match(await text('#tab-panel-swipes'), /4 pop ?old count.+3 pop ?by rule 3/);
    await page.click('[data-tab="breakdowns"]');
    const builds = page.locator('.breakdown-box').filter({ has: page.locator('h3', { hasText: 'By Build SHA' }) });
    assert.match((await builds.textContent()).replace(/\s+/g, ' '), note);
    assert.match(await builds.locator('tbody tr').first().textContent(), /6,310[^]*old count/);
    assert.match(await builds.locator('tbody tr').nth(1).textContent(), /50[^]*by rule 4/);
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
