// webkit.mjs — a page in this Mac's own WebKit (tools/webkit/view.swift), with the few calls a still or a check needs.
//
// Why: his iPad draws the page with WebKit, in Safari and in Chrome alike, and until Sat 12 Dec 2026 nothing here could
// open it there without an iPad: every report ended with "not tried: WebKit". The Mac's WebKit has the same style
// engine, the same WebGL over Metal and the same JavaScript as the iPad's. It is still not his iPad: no finger, no
// 120 Hz screen, this machine's graphics chip.
//
//   const page = await openWebKit({ device });      // a profile of tools/lib/devices.mjs
//   await page.goto(url); await page.evaluate(() => …, arg); await page.screenshot({ path }); page.said(); await page.close();
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { COLLECTOR_HOSTS, isCollectorHost } from './playwright.mjs';

const SOURCE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'webkit', 'view.swift');
/** Chrome's own words on his iPad, so that the page takes the paths it takes there (its classes of devices). */
export const IPAD_AGENT = 'Mozilla/5.0 (iPad; CPU OS 27_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/159.0.0.0 Mobile/15E148 Safari/604.1';

// The default sweep follows the menu. An explicit replay can also name
// prints still understood by saved links but absent from that menu.
export function sweepPrints(listed, supported, only) {
  return only ? [...new Set(only)].filter(id => supported.includes(id)) : listed;
}

/** Why there is no WebKit to be had here, or '' where there is. */
export const whyNoWebKit = () => (process.platform !== 'darwin' ? 'only on a Mac' : spawnSync('/usr/bin/which', ['swiftc']).status !== 0 ? 'no Swift compiler (xcode-select --install)' : '');

/** The view, compiled once for this source and kept outside the tree. */
export function webkitBinary(cache = path.join(os.homedir(), '.cache', 'orbiflow-webkit')) {
  const no = whyNoWebKit();
  if (no) throw new Error(`no WebKit here: ${no}`);
  const src = fs.readFileSync(SOURCE), out = path.join(cache, `view-${crypto.createHash('sha256').update(src).digest('hex').slice(0, 12)}`);
  if (fs.existsSync(out)) return out;
  fs.mkdirSync(cache, { recursive: true });
  const part = `${out}.${process.pid}`, r = spawnSync('swiftc', ['-O', SOURCE, '-o', part], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`the WebKit view does not compile: ${String(r.stderr).split('\n').filter((l) => /error/.test(l)).slice(0, 3).join(' | ')}`);
  fs.renameSync(part, out);
  return out;
}

/**
 * The first of `hosts` through which the view would let a page reach the collector, or ''. The view lets a page reach
 * every address that begins with http(s)://<host> (tools/webkit/view.swift), and it splits the list on commas, so a host
 * is refused, part by part of what the view will read, when it names the collector (a port or a path after the name
 * changes nothing) and when the collector's name begins with it (`fn-telemetry`).
 */
export function collectorInReach(hosts) {
  for (const h of [].concat(hosts).join(',').split(',').filter((x) => x !== '')) {
    const x = h.trim().toLowerCase();
    if (isCollectorHost(x.split(/[/:?#]/)[0]) || COLLECTOR_HOSTS.some((c) => !c.includes('*') && c.startsWith(x))) return h;
  }
  return '';
}

/**
 * A page of its own at a device's size. `hosts`: what it may ask of the network (a local server by default); the rest
 * is blocked, and the page is told that it is driven, so it reports nothing. The collector is never in its reach (his
 * word of Sun 13 Dec 2026, 16:05: its database is for what people did; tools/lib/playwright.mjs).
 */
export async function openWebKit({ device = null, width = device ? device.viewport.width : 1376, height = device ? device.viewport.height : 894, dpr = device ? device.dpr : 1, agent = device && device.engine === 'webkit' ? IPAD_AGENT : '', touch = !!(device && device.touch), hosts = ['127.0.0.1'], patience = 120000, checkDisplay = false } = {}) {
  const collector = collectorInReach(hosts);
  if (collector) throw new Error(`the WebKit view may not be given ${collector}: a page could reach the collector through it (tools/lib/playwright.mjs)`);
  const child = spawn(webkitBinary(), [String(width), String(height), String(dpr), agent, touch ? '1' : '0', hosts.join(','), checkDisplay ? 'strip' : ''], { stdio: ['pipe', 'pipe', 'ignore'] });
  const waiting = new Map(), events = [];
  let n = 0, ready, notReady, gone = false;
  const isReady = new Promise((res, rej) => { ready = res; notReady = rej; });
  const end = (why) => { gone = true; for (const [, w] of waiting) { clearTimeout(w.t); w.rej(new Error(why)); } waiting.clear(); notReady(new Error(why)); };
  readline.createInterface({ input: child.stdout }).on('line', (line) => {
    let o; try { o = JSON.parse(line); } catch { return; }
    if (o.event === 'ready') return void ready(o.window);
    if (o.event === 'failed') return void notReady(new Error(o.why));
    if (o.event) return void events.push(o);
    const w = waiting.get(o.id); if (!w) return;
    waiting.delete(o.id); clearTimeout(w.t);
    if (o.ok) w.res(JSON.parse(o.json ?? 'null')); else w.rej(new Error(o.error));
  });
  child.on('error', (e) => end(String(e.message)));
  child.on('exit', () => end('the WebKit view has gone'));
  const ask = (what, more, ms = patience) => new Promise((res, rej) => {
    if (gone) return void rej(new Error('the WebKit view has gone'));
    const id = ++n;
    waiting.set(id, { res, rej, t: setTimeout(() => { waiting.delete(id); rej(new Error(`${what}: no answer in ${ms / 1000} s`)); }, ms) });
    child.stdin.write(JSON.stringify({ id, do: what, ...more }) + '\n');
  });
  const windowNumber = await isReady;
  let load = 0;
  const page = {
    windowNumber,
    /** A new address loads the page anew, though only what stands after the # is another. */
    goto: (url) => { const u = new URL(url); if (/^https?:$/.test(u.protocol)) u.searchParams.set('load', String(++load)); return ask('open', { url: u.href }); },
    /** A function of one argument, or the text of one's body, in the page; its answer by way of JSON. */
    evaluate: (f, arg = null) => ask('eval', typeof f === 'function' ? { body: `return await (${f.toString()})(arg);`, args: { arg } } : { body: String(f), args: { arg } }),
    waitForFunction: async (f, arg = null, { timeout = 90000 } = {}) => {
      const until = Date.now() + timeout;
      for (;;) { if (await page.evaluate(f, arg)) return true; if (Date.now() > until) throw new Error(`waited ${timeout / 1000} s for ${String(f).slice(0, 80)}`); await new Promise((r) => setTimeout(r, 100)); }
    },
    waitForTimeout: (ms) => new Promise((r) => setTimeout(r, ms)),
    screenshot: ({ path: file }) => ask('still', { path: path.resolve(file) }),
    /** What the page has logged as errors since it was opened. */
    said: () => page.evaluate(() => window.__said || []),
    /** What the view itself had to say: a switch this WebKit lacks, the page's process ended. */
    events: () => events.slice(),
    close: () => new Promise((res) => { if (gone) return void res(); child.on('exit', () => res()); child.stdin.write(JSON.stringify({ id: ++n, do: 'quit' }) + '\n'); setTimeout(() => { child.kill('SIGKILL'); res(); }, 3000).unref(); }),
  };
  return page;
}
