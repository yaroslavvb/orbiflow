import { join } from 'node:path';
import { contextOf, pick } from '../../lib/devices.mjs';
import { base, errors, ok, openBare, section, waitFrames } from '../harness.mjs';

// n-1214-203659. Use the original phone view and a floating card on the
// tablet. Orbiflow replaces the buttons when it changes panels, so read
// each one afresh and compare its position to that of the same tab.
function tabs(page) {
  return page.evaluate(() => ({
    selected: document.querySelector('.tc-tab[aria-selected="true"]').dataset.tab,
    top: ['color', 'time', 'coupled'].map(name => document.getElementById('tc-tab-' + name).getBoundingClientRect().top),
  }));
}

// An automatic seal can intervene between the tap and the next marker.
// Read every new local episode, keeping only the evidence for this check.
function seal(page, previous) {
  return page.evaluate(previous => {
    const log = window.orbiflow.skipLog;
    if (log.getEndpoint() !== '') throw new Error('Expected local telemetry only');
    const { sealId } = log.flush('marker');
    if (!previous) return { sealId };
    const list = log.list(), index = list.findIndex(e => e.sealId === previous);
    if (index < 0) throw new Error('Missing starting episode');
    const evidence = list.slice(index + 1).map(e => ({
      tabs: e.diagnostics.tcTabs,
      action: e.actions.includes('tc-tab'),
      jumps: e.anomalies.filter(a => a.kind === 'tc-tab-jump').length,
    })).filter(e => e.tabs || e.action || e.jumps);
    return { sealId, evidence };
  }, previous);
}

section('Time + Color tab telemetry measures the vertical displacement of each button (n-1214-203659)', async () => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Local build required');
  const err0 = errors.length;
  for (const device of pick('pixel-10,ipad-chrome')) {
    const view = device.id === 'pixel-10'
      ? 'k=4*2&print=jets&v=-3.8207204_-1.1878404_0&eye=-0.312_0.174_1_0.151'
      : 'k=*632&print=clocks';
    const { ctx, page } = await openBare(contextOf(device), view, true, { shipped: true });
    try {
      await page.waitForFunction(() => !window.orbiflow.tc().info.wait);
      await page.tap('#print-tc');
      await page.locator('#tc-tab-color[aria-selected="true"]').waitFor();
      await waitFrames(page, 3);
      let marker = await seal(page);
      const shot = async name => {
        const dir = process.env.ORBIFLOW_TC_SHOTS;
        if (dir) await page.screenshot({ path: join(dir, device.id + '-' + name + '.png'), scale: 'css' });
      };
      const press = async (tab, px, label) => {
        const before = await tabs(page);
        await page.tap('#tc-tab-' + tab);
        await waitFrames(page, 2);
        const after = await tabs(page);
        marker = await seal(page, marker.sealId);
        const moved = Math.max(...after.top.map((y, i) => Math.abs(y - before.top[i])));
        const { evidence } = marker, [row] = evidence;
        const repeat = before.selected === tab, jumps = px > 1 ? 1 : 0;
        const matches = repeat ? evidence.length === 0 :
          evidence.length === 1 && row.action && row.tabs?.checked === 1 &&
          row.tabs.jumps === jumps && row.jumps === jumps && Math.abs(row.tabs.maxPx - moved) < 0.1;
        ok(after.selected === tab && repeat === (px === null) && Math.abs(moved - (px ?? 0)) < 0.1 && matches,
          device.id + ' ' + label, JSON.stringify({ before, after, moved, evidence }));
      };
      await shot('color');
      await press('time', 0, 'normal switch to Time reports stable tabs');
      await shot('time');
      await press('color', 0, 'normal switch back to Color stays still');
      // The third tab (his ask of Mon 28 Dec 2026, 18:27), from each of the two others.
      await press('coupled', 0, 'and so does a switch from Color to Coupled');
      await shot('coupled');
      await press('time', 0, 'from Coupled to Time');
      await press('coupled', 0, 'from Time to Coupled');
      await press('color', 0, 'and from Coupled to Color');

      // The constant offset catches comparisons of different tabs. Only
      // the second rule moves either button when the selection changes.
      await page.addStyleTag({ content: `
        #tc-tab-color { transform: translateY(4px); }
        .tc-tabs:has(#tc-tab-time[aria-selected="true"]) { transform: translateY(var(--shift, 1px)); }
      ` });
      await press('time', 1, 'one CSS pixel is measured without a jump');
      await press('color', 1, 'one CSS pixel in reverse stays below the jump threshold');
      await page.locator('#tc-pop').evaluate(pop => pop.style.setProperty('--shift', '16px'));
      await press('time', 16, 'a 16 px shift produces one jump');
      await shot('time-injected');
      await press('time', null, 'pressing the selected tab creates no second reading');
      await press('color', 16, 'a 16 px shift back produces one new jump');
    } finally {
      await ctx.close();
    }
  }
  ok(errors.length === err0, 'Time + Color tab telemetry has no browser errors');
});
