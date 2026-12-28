#!/usr/bin/env node
// Known inputs for the visual meters (skips-ghosts-refactors, r5).
// Run one case: node tools/meter-canaries.mjs --cell 442-plane-chain-play16
// --list shows IDs, --devices all includes framed sizes, --engine both adds the
// Mac's WebKit. One guarded local page at a time. Six views: tools/meter-net.mjs
// reads the meters in every view of the page.
// The clock models a 60 Hz display. This is a sensor check, never a benchmark.
// --exposure --devices pixel-10-frame compares Play x16 to captured pixels.
// --render-scale verifies real resolution transitions on running Jets and Fluid.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { ownScreen } from './check/helpers/own-screen.mjs';
import { canaryCells } from './lib/canary-cells.mjs';
import { qualityProbe } from './lib/canary-quality.mjs';
import { judgeScale, renderScaleProbe } from './lib/canary-render-scale.mjs';
import { pick, contextOf } from './lib/devices.mjs';
import { loadPlaywright, resolveChromeBin } from './lib/playwright.mjs';
import { servePage } from './lib/serve.mjs';
import { openWebKit } from './lib/webkit.mjs';

// Self-contained for both browser bridges. Start from a fresh page for each
// case. Keep the local log active, with its network transport disabled.
async function start(cell) {
  const s = window.__screen, P = 1000 / 60;
  for (let i = 0; i < 900; i++) {
    await s.refresh(P);
    if (i * P >= 700 && window.orbiflow?.state?.().sig) break;
  }
  const o = window.orbiflow;
  if (!o?.state?.().sig) throw new Error('No surface after 900 refreshes');
  if (o.skipLog.getEndpoint() !== '') throw new Error('Telemetry transport enabled');
  // (a print's programs come in the card's time and not by this clock: its Jets are there before anything of them is counted)
  await s.made(P);
  const { sig, print, chart, main } = o.state();
  if (sig !== cell.displaySig || print !== cell.print || chart !== cell.chart || main !== cell.pane) {
    throw new Error('Unexpected view ' + JSON.stringify({ sig, print, chart, main }));
  }
  if (cell.ambient && print === 'draw') {
    o.drawDo('clear');
    o.drawDo('tool', 'wheel');
    s.down('c2');
    await s.go({ P, ms: 100 });
    s.up();
    if (!o.drawDo('items').some(x => x.type === 'wheel')) throw new Error('Draw has no moving wheel');
  }
  if (cell.motion === 'drag') s.down(cell.target);
  if (cell.motion.startsWith('play')) document.getElementById('go2').click();
  const warm = await s.go({ P, ms: 800 });
  if (warm.errs.length) throw new Error(warm.errs[0]);
  if (cell.motion.startsWith('play')) {
    if (o.play()?.kind !== 'go') throw new Error('Play did not start');
    const rate = o.path.get().rate;
    if (rate !== (cell.motion === 'play16' ? 16 : 1)) throw new Error('Unexpected Play rate ' + rate);
  }
  return window.__ORBIFLOW_BUILD__;
}

// A stall beginning immediately after a refresh loses one picture for each
// complete period it spans. Check the actual gap in canvas draws separately
// from both the meter and the episode. Never increment a counter by hand.
async function measure({ ms, held, shutterOff }) {
  const s = window.__screen, o = window.orbiflow, P = 1000 / 60;
  if (shutterOff) {
    o.motion.set({ shutter: 0 });
    const warm = await s.go({ P, ms: 250 });
    if (warm.errs.length) throw new Error(warm.errs[0]);
  }
  const snap = () => {
    const f = o.fidelity.get(), m = o.motion.get();
    return { skips: o.sync.get().skips, pops: f.pops, ghosts: f.ghost?.ghostFrames ?? 0,
      blurred: m.blurredDraws, shutter: m.shutter, step: f.ghost?.stepPx };
  };
  // A detected pop can close a burst before this interval ends. Read every
  // episode after the opening marker. Array lengths can stay fixed at the cap.
  const marker = o.skipLog.flush('marker');
  const a = snap();
  const seen = await s.go({ P, ms, stay: held ? { 10: held } : {} });
  if (seen.errs.length) throw new Error(seen.errs[0]);
  const b = snap();
  o.skipLog.flush('marker');
  const history = o.skipLog.list(), index = history.lastIndexOf(marker);
  if (index < 0) throw new Error('Missing interval marker in the local log');
  const episodes = history.slice(index + 1);
  const total = key => episodes.reduce((n, e) => n + e[key], 0);
  const events = episodes.flatMap(e => (e.popEvents || []).map(({ kind, score, thresh, dL, dHF, dFine }) =>
    ({ kind, score, thresh, dL, dHF, dFine })));
  const suppressed = episodes.flatMap(e => (e.nearMissPops || []).filter(x => x.suppressed)
    .map(({ kind, reason }) => ({ kind, reason })));
  return { draws: seen.pictures, lost: seen.lost, gap: Math.round((seen.at[10] - seen.at[9]) / P),
    skips: b.skips - a.skips, pops: b.pops - a.pops, ghosts: b.ghosts - a.ghosts,
    blurred: b.blurred - a.blurred, shutter: b.shutter, step: b.step,
    reported: { episodes: episodes.length, skips: total('skips'), pops: total('pops'), ghosts: total('ghostFrames'),
      frames: total('frames'), events, suppressed } };
}

export function judge(row, { moving, ms = 1000, held = 0, shutter = null }) {
  const problems = [];
  if (moving && row.draws !== Math.round(ms * 60 / 1000) - held) problems.push('missing motion');
  if (row.reported?.frames !== row.draws) problems.push('frame count');
  if (held && (row.lost !== held || row.gap !== held + 1)) problems.push('hold did not reach the screen');
  if (row.skips !== held || row.reported?.skips !== held) problems.push('skip count');
  if (row.pops !== 0 || row.reported?.pops !== 0) problems.push('unexpected pop');
  if (row.ghosts !== row.reported?.ghosts) problems.push('ghost report');
  if (shutter !== null) {
    if (!(row.step > 0)) problems.push('missing displacement');
    if (shutter ? !(row.shutter > 0) : row.shutter !== 0) problems.push('shutter setting');
    if (shutter ? row.ghosts !== 0 : !(row.ghosts > 0)) problems.push('ghost count');
  }
  return problems;
}

export async function checkCell(page, cell, { renderScale = false } = {}) {
  const build = await page.evaluate(start, cell);
  const moving = cell.motion !== 'rest' || cell.ambient, fast = cell.motion === 'play16';
  const checks = [];
  if (renderScale) {
    for (const changed of [false, true]) {
      const row = await page.evaluate(renderScaleProbe, changed);
      checks.push({ name: changed ? 'half-scale' : 'same-scale', ...row, problems: judgeScale(row, changed) });
    }
    return { build, checks };
  }
  const run = async (name, ms, held = 0, shutter = null) => {
    const row = await page.evaluate(measure, { ms, held, shutterOff: shutter === false });
    checks.push({ name, ...row, problems: judge(row, { moving, ms, held, shutter }) });
  };
  await run('clean', cell.ambient ? 10000 : 1000, 0, fast ? true : null);
  if (moving) {
    for (const ms of [20, 40]) await run('hold-' + ms, 1000, Math.floor(ms * 60 / 1000));
    if (fast) await run('no-shutter', 1000, 0, false);
    for (const changed of [false, true]) {
      const result = await page.evaluate(qualityProbe, changed);
      checks.push({ name: changed ? 'quality-step' : 'same-quality', ...result, problems: result.ok ? [] : ['quality pop'] });
    }
  }
  return { build, checks };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    list: { type: 'boolean' }, cell: { type: 'string' },
    exposure: { type: 'boolean' }, 'render-scale': { type: 'boolean' },
    engine: { type: 'string', default: 'chromium' }, devices: { type: 'string', default: 'pixel-10' },
  } });
  const names = v.cell?.split(',');
  const renderScale = v['render-scale'];
  if (v.exposure && (renderScale || v.engine !== 'chromium')) throw new Error('Run --exposure separately in Chromium');
  // Different solver steps at 60 and 240 Hz would change the scene itself.
  const cells = canaryCells().filter(c => !names || names.includes(c.id))
    .filter(c => !v.exposure || (c.motion === 'play16' && !['jets', 'fluid', 'draw'].includes(c.print)))
    .filter(c => !renderScale || (c.pane === 'pattern' && ['jets', 'fluid'].includes(c.print) && c.motion === 'rest'));
  if (!cells.length || names?.some(name => !cells.some(c => c.id === name))) throw new Error('Unknown cell, see --list');
  if (v.list) { for (const c of cells) console.log(c.id, c.hash); return; }
  if (!['chromium', 'webkit', 'both'].includes(v.engine)) throw new Error('Choose chromium, webkit or both');
  const engines = v.engine === 'both' ? ['chromium', 'webkit'] : [v.engine];
  const devices = pick(v.devices);
  const html = readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  const script = '<script>(' + ownScreen.toString() + ')()</script>';
  const { server, origin } = await servePage(v.exposure ? html : html.replace('<head>', () => '<head>' + script), { at: ['/'] });
  let browser;
  try {
    if (engines.includes('chromium')) {
      const { chromium } = await loadPlaywright();
      browser = await chromium.launch({ executablePath: resolveChromeBin(), headless: true });
    }
    for (const engine of engines) for (const device of devices) for (const c of cells) {
      const id = [engine, device.id, c.id].join('/');
      let page, context;
      try {
        let result;
        if (v.exposure) {
          const { checkExposure } = await import('./lib/canary-exposure.mjs');
          result = await checkExposure(browser, origin, device, c);
        } else {
          if (engine === 'webkit') page = await openWebKit({ device });
          else {
            context = await browser.newContext(contextOf(device));
            page = await context.newPage();
          }
          await page.goto(origin + '/#' + c.hash);
          result = await checkCell(page, c, { renderScale });
        }
        console.log(JSON.stringify({ id, ...result }));
        if (result.checks.some(x => x.problems.length)) process.exitCode = 1;
      } catch (error) {
        console.error(id, error.message);
        process.exitCode = 1;
      } finally {
        if (context) await context.close(); else await page?.close();
      }
    }
  } finally {
    await browser?.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(e => { console.error(e.message); process.exitCode = 2; });
}
