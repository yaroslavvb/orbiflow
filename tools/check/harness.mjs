// harness.mjs — what every section of the browser checks stands on: the list of sections and section(), ok() and
// emit() with the run's counts, the browser and the page's address, and the helpers that open and read the page
// (open, rest, state ...). tools/check.mjs loads it; each file of sections imports from it. Made by tools/check-split.mjs
// from the head of tools/check.mjs, its statements moved whole and exported; what the entry sets goes through the
// setters at the foot (an imported name cannot be assigned). It imports no module of src/: what is made from one
// stands in tools/check/helpers/.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHOLE, sectionIdOf, keyOf, fingerprintError } from '../lib/ratchet.mjs';

/** tools/, as `here` was in tools/check.mjs: a path a section makes from it is the path it made. */
export const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export let base;
export const SECTIONS = [];
export const section = (name, fn, weight = 10, opts = {}) => SECTIONS.push({ id: opts.id ?? sectionIdOf(name), name, fn, weight, solo: !!opts.solo });   // (opts.id: a section renamed, or merged into another, keeps the id it had)
export let browser = null;
export let failed = 0, count = 0, unjudged = 0;   // (unjudged: checks this machine cannot make, by their own word: the sync mark's frame timing where the browser's frame clock is late)
export let currentSection = null;
export let currentPhase = 'global';
export let checkRecords = [];
export let sectionCheckSeen = new Map();
export let errorRecords = [];
export const globalErrorRecords = [];
export const recentPageErrMeta = [];
export function notePageErrMeta(meta) {
  recentPageErrMeta.push(meta);
  if (recentPageErrMeta.length > 40) recentPageErrMeta.shift();
}
export function makeRecordFromRaw(raw) {
  const msg = String(raw ?? '');
  let matched = null;
  for (let i = recentPageErrMeta.length - 1; i >= 0; i--) {
    const m = recentPageErrMeta[i];
    if (m.message === msg || (msg.endsWith(m.message) && m.message.length > 0)) {
      matched = m;
      break;
    }
  }
  const sec = currentSection || WHOLE;
  const phase = currentSection ? (currentPhase || 'run') : 'global';
  const kind = matched ? matched.kind : (/\n\s+at\s+/.test(msg) ? 'section.throw' : 'logged');
  const stack = matched ? matched.stack : (/\n\s+at\s+/.test(msg) ? msg : '');
  const location = matched ? matched.location : null;
  return {
    ...fingerprintError({ kind, message: msg, stack, location, section: sec, phase }),
    rawMessage: msg,
    rawStack: stack,
    sample: msg.split('\n')[0].slice(0, 300),
  };
}
export class TrackedErrors extends Array {
  push(...items) {
    for (const item of items) {
      super.push(item);
      if (!this._suppressSync) {
        const rec = makeRecordFromRaw(item);
        if (currentSection) errorRecords.push(rec);
        else globalErrorRecords.push(rec);
      }
    }
    return this.length;
  }
  splice(start, deleteCount, ...items) {
    const removed = super.splice(start, deleteCount, ...items);
    if (!this._suppressSync) {
      const added = items.map((item) => makeRecordFromRaw(item));
      errorRecords.splice(start, deleteCount, ...added);
    }
    return removed;
  }
}
export let errors = new TrackedErrors();
export function recordError({ kind, message, stack = '', location = null, section: secOverride = undefined, phase: phaseOverride = undefined }) {
  const msg = String(message ?? '');
  const sec = secOverride !== undefined ? (secOverride || WHOLE) : (currentSection || WHOLE);
  const phase = phaseOverride !== undefined ? phaseOverride : (sec !== WHOLE ? (currentPhase || 'run') : 'global');
  const rec = {
    ...fingerprintError({ kind, message: msg, stack, location, section: sec, phase }),
    rawMessage: msg,
    rawStack: String(stack || ''),
    sample: msg.split('\n')[0].slice(0, 300),
  };
  if (sec === WHOLE && phase === 'global') {
    globalErrorRecords.push(rec);
    return rec;
  }
  errorRecords.push(rec);
  errors._suppressSync = true;
  try { errors.push(msg); } finally { errors._suppressSync = false; }
  return rec;
}
export function resetSectionState(secName, buffered) {
  currentSection = secName;
  currentPhase = 'run';
  lineBuf = buffered ? [] : null;
  checkRecords = [];
  sectionCheckSeen = new Map();
  count = 0;
  failed = 0;
  unjudged = 0;
  errors = new TrackedErrors();
  errorRecords = [];
}
export let lineBuf = null;
export const emit = (line) => {
  if (typeof line === 'string' && line.startsWith('n/a  ')) {
    unjudged++;
    const body = line.slice(5);
    const cut = body.indexOf('  ');
    const what = (cut < 0 ? body : body.slice(0, cut)).trim();
    const more = cut < 0 ? '' : body.slice(cut + 2).trim();
    const sec = currentSection || WHOLE;
    const baseKey = keyOf(sec, what);
    const nth = sectionCheckSeen.get(baseKey) || 0;
    sectionCheckSeen.set(baseKey, nth + 1);
    const mReason = /\(not judged:\s*([^)]+)\)\s*$/i.exec(body);
    checkRecords.push({
      section: sec,
      sectionId: sec !== WHOLE ? sectionIdOf(sec) : null,
      what,
      more,
      status: 'n/a',
      nth: nth + 1,
      key: keyOf(sec, what, nth),
      reason: mReason ? mReason[1].trim() : (more || 'not judged'),
    });
  }
  if (lineBuf) lineBuf.push(line);
  else console.log(line);
};
export const ok = (cond, what, more = '', meta = null) => {
  count++;
  if (!cond) failed++;
  const sec = meta?.section || currentSection || WHOLE;
  const recWhat = meta?.recordWhat || what;
  const baseKey = keyOf(sec, recWhat, 0, meta && (meta.id || meta.params !== undefined) ? { id: meta.id, params: meta.params } : null);
  const nth = sectionCheckSeen.get(baseKey) || 0;
  sectionCheckSeen.set(baseKey, nth + 1);
  const key = meta && (meta.id || meta.params !== undefined)
    ? keyOf(sec, recWhat, 0, { id: meta.id, params: meta.params })
    : keyOf(sec, recWhat, nth);
  const rec = {
    section: sec,
    sectionId: sec !== WHOLE ? sectionIdOf(sec) : null,
    what: recWhat,
    more: more || '',
    status: cond ? 'ok' : 'FAIL',
    nth: nth + 1,
    key,
    ...(meta?.id ? { id: meta.id } : {}),
    ...(meta?.params !== undefined && meta?.params !== null ? { params: meta.params } : {}),
    ...(meta?.fingerprint ? { fingerprint: meta.fingerprint } : {}),
    ...(meta?.errorFingerprint ? { errorFingerprint: meta.errorFingerprint } : {}),
  };
  if (sec !== WHOLE || !meta?.skipRecord) checkRecords.push(rec);
  emit(`${cond ? 'ok  ' : 'FAIL'} ${what}${more ? '  ' + more : ''}`);
};
export const waitFrames = (page, n = 2) => page.evaluate((k) => new Promise((r) => {
  const step = () => (--k <= 0 ? r() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}), n);
// (the ⓘ's card comes up from the foot in a quarter of a second: where it stands is read once it has come to rest)
export const aboutRest = (page) => page.evaluate(() => { const d = document.getElementById('about'); return d ? Promise.all(d.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => null))).then(() => true) : true; });
/**
 * The picture in front is the one asked for. The Surface, where it is in sight, has its figure, and the Jets, the Fluid or the
 * Ripples have their picture. Since Wed 23 Dec 2026 the page does not wait for the programs that draw them (gl3.js, dressed;
 * src/first-draw.js, src/fluid-loop.js, arrive): what stood there stands until they are made, a fifth of a second, and seconds
 * where the card is software.
 */
export const pictured = async (page) => {
  const made = () => !window.orbiflow.fluid().awaited && !window.orbiflow.state().figureWaits;
  if (await page.evaluate(made)) return;
  await page.waitForFunction(made, null, { timeout: 30000 }).catch(() => null);
  await waitFrames(page, 2);
};
export const settled = async (page) => {
  await page.waitForFunction(() => window.orbiflow && window.orbiflow.state && !window.orbiflow.state().moving, null, { timeout: 15000 });
  await waitFrames(page, 2);
  await pictured(page);
};
/**
 * A page on an address. The chainmail is what an address with no print in it shows (his ask, Mon 30 Nov 2026); most of
 * these checks were written for the other print, the commas, and go on in it: unless `asIs`, or the address names a
 * print, the commas are chosen once the page is up.
 * With no address at all the page opens in the Jets since Sat 5 Dec 2026 (his note of 16:31: "Make the jets the default
 * view, so when I open the app, it opens in jets right away"). A check that is about something else and was written
 * on the page as it opened then, in the chainmail, names an address now ('k=3333': the same surface, in the chainmail).
 * What cuts the surface is behind Decompose since Thu 3 Dec 2026 (his ask: "clicking "Decompose" allows me to select
 * the features and then activates the extra controls"). These checks were written with all of it on the page, and
 * go on so: Decompose is pressed once the page is up, unless `plain` (the page as a visitor first sees it).
 * An address that names no print shows the print its reader wants since Sat 5 Dec 2026 (his note of 17:25: "when I
 * switch the orbifold, it reuses the same pattern type for the next one"): on a page opened anew, the Jets. Until then
 * it showed the chainmail, and of a frieze the commas, and the checks that open such an address `asIs` were written on
 * that print: they go on in it, named (namedAsThen). A rosette's is left as it is (it opens in the Jets, or where no
 * fluid can run in the commas, as it did). The check of the note itself opens its addresses by `openBare`.
 * A frieze opens in its ring since Sun 6 Dec 2026 (his note of 19:38: "make this original circular one the default,
 * and the strip should be the second view"). The checks that open a frieze by `open` were written on its flat
 * strip, and go on in it: an address of a frieze that names no chart is given chart=plane (stripAsThen). The checks
 * of the charts themselves, and of that note, open theirs by `openBare`.
 */
export const FRIEZE_SIGS = new Set(['ii', 'ix', 'i*', '*ii', '22i', '2*i', '*22i']);
export const namedAsThen = (hash, asIs) => {
  if (!asIs || !hash || /(^|&)print=/.test(hash)) return hash;
  const k = /(?:^|&)k=([^&]*)/.exec(hash);
  if (!k) return hash;
  let sig = k[1];
  try { sig = decodeURIComponent(sig); } catch { /* as it is */ }
  sig = sig.replace(/∞/g, 'i').replace(/×/g, 'x').replace(/∗/g, '*').replace(/•/g, '.');
  if (/\.$/.test(sig)) return hash;
  return hash + '&print=' + (FRIEZE_SIGS.has(sig) ? 'commas' : 'chain');
};
export const stripAsThen = (hash) => {
  if (!hash || /(^|&)chart=/.test(hash)) return hash;
  const k = /(?:^|&)k=([^&]*)/.exec(hash);
  if (!k) return hash;
  let sig = k[1];
  try { sig = decodeURIComponent(sig); } catch { /* as it is */ }
  sig = sig.replace(/∞/g, 'i').replace(/×/g, 'x').replace(/∗/g, '*');
  return FRIEZE_SIGS.has(sig) ? hash + '&chart=plane' : hash;
};
export const openBare = (ctxOpts, hash, plain = true, o = {}) => open(ctxOpts, hash, true, plain, true, o);
// (Unfold, as these sections were written for it: it stops at its tile, and the key is pressed once more for the
// pattern. Since Fri 11 Dec 2026 one press goes all the way, with a rest at the tile (his note of Thu 10 Dec, 17:29);
// the flag that turns that off rides in the address's query, which the page keeps when it rewrites its hash, and a
// section that wants the page as it ships asks for it with { shipped: true }. Zip it up's key likewise: it zipped one
// step a press when these sections were written, and since Mon 14 Dec 2026 one press plays all the steps that are
// left, with a rest after each (his notes of that day, 10:00 and 15:12); `zip.through:0` keeps it to a step.)
export const STEPWISE = 'opt=unfold.through:0,zip.through:0';
export const baseFor = (o = {}) => (o && o.shipped ? base : base + (base.includes('?') ? '&' : '?') + STEPWISE);
export async function open(ctxOpts, hash = '', asIs = false, plain = false, bare = false, o = {}) {
  if (!bare) hash = stripAsThen(namedAsThen(hash, asIs));
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  page.__orbiflowOpenAttached = true;
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon/.test(m.text())) {
      recordError({ kind: 'console.error', message: m.text(), location: typeof m.location === 'function' ? m.location() : null });
    }
  });
  page.on('pageerror', (e) => {
    recordError({ kind: 'pageerror', message: e.message, stack: e.stack || '' });
  });
  await page.goto(baseFor(o) + (hash ? '#' + hash : ''), { waitUntil: 'load' });
  await page.waitForFunction(() => window.orbiflow && window.orbiflow.state);
  if (!plain) await page.evaluate(() => window.orbiflow.setDecompose(true));
  if (!asIs && !/print=/.test(hash)) {
    // (the list of prints is on the page only while the pattern is: with the Surface in front, on a narrow screen,
    // the print is set as an address that names it sets it)
    if (await page.locator('#print-pick').isVisible()) await pickPrint(page, 'commas');
    else await page.evaluate(() => window.orbiflow.setPrint('commas'));
    await page.waitForFunction(() => window.orbiflow.state().print === 'commas');
    // (the page opens in the Jets, bare, and the key stays as it is through every print since his note of Sat 5 Dec
    // 2026, 23:18: these sections were written for the commas with their marks, so the key is pressed for them)
    await page.evaluate(() => window.orbiflow.setMarks(true));
  }
  await waitFrames(page, 2);
  await pictured(page);
  return { ctx, page };
}
export const state = (page) => page.evaluate(() => window.orbiflow.state());
/**
 * Choose a print: from the popover menu where it stands there, else as an address that names it does (Rings and Ripples left the list on Thu 3 Dec 2026).
 * The Weave and the Kagome weave are under one entry of the list, "Weave", since Sun 6 Dec 2026 (his note of Sat 5 Dec,
 * 22:22: "merge the weave and Kagome ... together. When Kagome is available, just use that. Just call it weave"), and
 * the entry shows whichever of the two the surface takes. A check that wants one of the two by its name asks for it
 * as an address does; `pickWeave` presses the entry, as a reader does.
 */
// (the list of prints, opened: by a press the short one, the four prints he uses most and the one in front; `all`, by the right
// button, as by a hold, every print and the settings under them, a print's sliders among them (his notes of Sun 20 Dec 2026,
// 11:41, and Tue 22 Dec, 11:56). Whether it is open its key says: on a phone the list is a drawer since Sat 12 Dec 2026, and is
// in sight for a sixth of a second while it slides shut. A press meant for a row of it then found no row)
export const openPrints = async (page, all = false) => {
  if (all) {
    await page.click('#print-pick', { button: 'right' });
  } else if ((await page.getAttribute('#print-pick', 'aria-expanded')) !== 'true') {
    await page.click('#print-pick');
  }
};
export const pickPrint = async (page, k) => {
  const opt = page.locator(`#print-menu .print-opt[data-print="${k}"]`);
  if (k !== 'weave' && k !== 'kagome' && (await opt.count()) && (await page.locator('#print-pick').isVisible())) {
    const more = (await opt.getAttribute('data-more')) === '1' && (await opt.getAttribute('aria-checked')) !== 'true';
    await openPrints(page, more);
    await opt.click();
  } else {
    await page.evaluate((k) => window.orbiflow.setPrint(k), k);
  }
  await pictured(page);
};
/**
 * The pencil on the picture, in Fluid and in the Jets (his notes of Fri 4 Dec 2026, 20:17 and 22:37: "a single small
 * icon with a pencil, and when I select it, it lets me draw"). Lit, a drag paints ('draw'); not lit, it slides the
 * picture ('pan'). This presses it until a drag does `mode`. (Over the Clocks the fluid begins with the pencil: a stroke
 * laid before its programs are made is seen once they are.)
 */
export const inkTo = async (page, mode) => {
  if ((await page.evaluate(() => document.getElementById('stage2').dataset.fluidMode)) !== mode) await page.click('#draw-btn');
  await page.waitForFunction((m) => document.getElementById('stage2').dataset.fluidMode === m, mode);
  await pictured(page);
};
/** The list's entry "Weave", pressed: the page is then in the Kagome weave where it can be drawn, else in the Weave. */
export const pickWeave = async (page) => {
  await openPrints(page);
  await page.click('#print-menu .print-opt[data-print="weave"]');
  await page.waitForFunction(() => { const s = window.orbiflow.state(); return (s.print === 'weave' || s.print === 'kagome') && !s.moving; });
};
/** The entry of the list a print is under: the Kagome weave is under the Weave's, and the old commas (which left the
 * list on Sun 6 Dec 2026 and are set by name or by an address) under the entry of the commas that took their place. */
export const entryOf = (k) => (k === 'kagome' ? 'weave' : k === 'commas' ? 'drops' : k);
/**
 * The key of the views, in the bar under the picture: the view in front (as the page's store of the drawings has it), the
 * drawings in the key that are in sight, each by the name it has in that store, the key's name for a reader, its title
 * and its text. (It took the place of the key at the top, whose drawings these are: his notes of Mon 7 Dec 2026, 11:29
 * and 16:54. Until Sat 12 Dec 2026 the sections on the charts read that store, which nobody sees, and not the key.)
 */
export const viewsKeyOf = (page) => page.evaluate(() => {
  const k = document.getElementById('views-key'), store = document.getElementById('chart-btn');
  const of = (el) => { const c = [...store.querySelectorAll('.ic-chart')].find((x) => x.innerHTML === el.innerHTML); return c ? [...c.classList].find((x) => x !== 'ic-chart') : 'another drawing'; };
  return { chart: store.dataset.chart, shown: [...k.querySelectorAll('svg')].filter((el) => el.getClientRects().length > 0).map(of).join(' '), label: k.getAttribute('aria-label'), title: k.title, text: k.textContent.trim(), ready: !k.disabled };
});
export const checkedPrint = (page) => page.evaluate(() => {
  const b = document.querySelector('#print-menu .print-opt[aria-checked="true"]');
  if (b) return b.dataset.print;
  const s = document.getElementById('print');
  return s ? s.value : null;
});
/** The main picture: 'pattern' or 'surface' (the tabs at its head; on a narrow screen only the main one is shown). */
export const mainTab = async (page, tab) => { await page.evaluate((tab) => window.orbiflow.setMain(tab), tab); await waitFrames(page, 2); await pictured(page); };
/**
 * The scissors, pressed where they always stand: in the bar while the Surface tab is up (his ask, Fri 4 Dec 2026:
 * "the "cut" button should be hidden and only appear when the "Surface" tab is active"; since his note of 14:18 that
 * day they are in the pattern's bar too, but only while the cutting is on). A check that stands on the pattern goes
 * to the Surface tab for the press and comes back to the pattern; the cutting stays as it was pressed.
 * how: 'click' or 'tap'.
 */
export const scissors = async (page, how = 'click') => {
  const was = await page.evaluate(() => window.orbiflow.state().main);
  if (was !== 'surface') await mainTab(page, 'surface');
  await page[how]('#dec');
  if (was !== 'surface') await mainTab(page, was);
};
/** The page is through with the programs it is making, and with their first draws: until then another painter stands in, with other edges. (Ten seconds at most.) */
export const programsMade = (page) => page.evaluate(() => Promise.race([window.orbiflow.waitShaders(), new Promise((r) => { setTimeout(r, 10000); })]).then(() => {}));
// (at rest: nothing moves, and the names, which come up a little after the pattern stops, stand; the Jets have their picture, and the page its programs)
export const rest = async (page) => { await page.waitForFunction(() => { const s = window.orbiflow.state(); return !s.moving && !s.settling; }, null, { timeout: 15000 }); await programsMade(page); await waitFrames(page, 2); await pictured(page); };
/** The address in the bar, once the page has written it: a quarter of a second after the picture came to rest (page-url.js). */
export const addressBar = async (page) => {
  await page.waitForFunction(() => decodeURIComponent(location.hash.slice(1)) === window.orbiflow.state().address, null, { timeout: 5000 }).catch(() => {});
  return page.evaluate(() => location.hash);
};
// (a surface put up as a visitor does since Fri 4 Dec 2026, when the row of presets left the page: typed into the
// field, which is then left, so that the keys pressed next reach the page and not the field)
export const pick = async (page, sig) => { await page.fill('#custom-in', sig); await page.evaluate(() => document.getElementById('custom-in').blur()); };
/** css position of the copy of cone point f nearest the pattern's centre */
export const discAt = (page, f) => page.evaluate((f) => {
  const c = document.getElementById('c2'), r = c.getBoundingClientRect(), sc = window.orbiflow.scene(), kind = window.orbiflow.state().kind;
  const R = Math.max(10, 0.94 * Math.min(r.width, r.height) / 2);
  const best = sc.cones.filter((q) => q.f === f).sort((a, b) => (kind === 'H' ? a.p[2] - b.p[2] : Math.hypot(a.p[0], a.p[1]) - Math.hypot(b.p[0], b.p[1])))[0].p;
  return kind === 'H' ? [r.left + r.width / 2 + (R * best[0]) / (1 + best[2]), r.top + r.height / 2 - (R * best[1]) / (1 + best[2])] : [r.left + r.width / 2 + (R / 2.35) * best[0], r.top + r.height / 2 - (R / 2.35) * best[1]];
}, f);
/** css position of the tip of the spike of cone point f on the surface, or null if it faces away */
export const spikeAt = (page, f) => page.evaluate((f) => {
  const S = window.orbiflow.stage, r = S.canvas.getBoundingClientRect();
  for (const p of S.pose.pieces) for (const e of p.ends) if (e.key === 'f' + f) { const q = S.project([p.c[0] + e.dir[0] * (p.R + e.h * 0.6), p.c[1] + e.dir[1] * (p.R + e.h * 0.6), p.c[2] + e.dir[2] * (p.R + e.h * 0.6)]); return q ? [r.left + q.x, r.top + q.y] : null; }
  return null;
}, f);
// (the Pattern pane as it is seen: the pane of Two features, two handles with this page's own canvas over it)
export const snap = (page, name) => page.evaluate((name) => { const sh = window.orbiflow.shot(); window['__' + name] = sh.data.slice(); window.__sw = sh.w; return window['__' + name].length; }, name);
export const diff = (page, a, b) => page.evaluate(([a, b]) => { const A = window['__' + a], B = window['__' + b]; if (!A || !B || A.length !== B.length) return 1; const w = window.__sw; let n = 0, x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let i = 0; i < A.length; i += 4) if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) { n++; const x = (i / 4) % w, y = Math.floor(i / 4 / w); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } window.__box = n ? [x0, y0, x1, y1, w] : null; return n / (A.length / 4); }, [a, b]);
export const box = (page) => page.evaluate(() => JSON.stringify(window.__box));
export const inked = (page, id) => page.evaluate((id) => { const c = document.getElementById(id); if (id === 'c2') { const d = window.orbiflow.shot().data; const seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return seen.size; } return c.width * c.height > 100 ? 99 : 0; }, id);
/**
 * where every cone point of the bare figure points, by key; and the most any of them has turned between two such readings (degrees). What the scissors cut is no bare figure, and has no such ends: of that
 * turnedApart tells it (helpers/cut-shape.mjs). With nothing to measure turned() throws: until Thu 24 Dec 2026 it gave minus infinity there, which is under any limit
 */
export const spikeDirs = (page) => page.evaluate(() => { const o = {}; for (const p of window.orbiflow.stage.pose.pieces) for (const e of p.ends) if (e.kind === 'spike') o[e.key] = e.dir; return o; });
export const turned = (a, b) => { const keys = Object.keys(a).filter((k) => b[k]); if (!keys.length) throw new Error('turned(): the figure has no cone points to measure (helpers/cut-shape.mjs, turnedApart)'); return Math.max(...keys.map((k) => { const u = a[k], v = b[k], c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; return (Math.atan2(Math.hypot(...c), u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) * 180) / Math.PI; })); };
/**
 * The figure's view as its stage holds it: [x, y, z, w, zoom], the unit quaternion that takes the world to the eye and
 * the zoom. And how the figure has turned ON THE SCREEN from one such view to another, as a turn about one line:
 * [about the screen's horizontal (the front goes down), about its upright (the front goes right), about the line
 * of sight (counter-clockwise)], radians. (Since Thu 3 Dec 2026 the view turns freely: a stroke turns the figure
 * about the line across the stroke on the screen, whichever way the figure stands.)
 */
export const viewQ = (page) => page.evaluate(() => [...window.orbiflow.stage.q, window.orbiflow.stage.view.zoom]);
export const near3 = (u, v, eps) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]) < eps;
/** the names of the cone points that have a label on the figure (one hidden behind a ball has none) */
// (the names at the figure's tips. Since Thu 3 Dec 2026 a tip has its mark whether it is named or not: a label without a name is no name)
export const named = (page) => page.evaluate(() => [...document.querySelectorAll('.fig-label:not(.is-cut)')].map((el) => el.textContent).filter(Boolean).sort().join(' '));
export const setRange = (page, sel, v) => page.evaluate(([sel, v]) => { const el = document.querySelectorAll('.card input[type=range]')[sel]; el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return Number(el.value); }, [sel, v]);
export const inPoly = (q, poly) => { let inside = false; for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b]; if ((ya > q[1]) !== (yb > q[1]) && q[0] < ((xb - xa) * (q[1] - ya)) / (yb - ya) + xa) inside = !inside; } return inside; };
export const layOf = (shapes, wh) => {
  const segD = (q, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy, t = L ? Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / L)) : 0; return Math.hypot(q[0] - a[0] - t * vx, q[1] - a[1] - t * vy); };
  const cross = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  const d = (i, j) => { const A = shapes[i], B = shapes[j]; let best = Infinity; for (const [P1, P2] of [[A, B], [B, A]]) for (const q of P1) for (let k = 0; k < P2.length; k++) best = Math.min(best, segD(q, P2[k], P2[(k + 1) % P2.length])); return best; };
  const over = (i, j) => { const A = shapes[i], B = shapes[j]; for (let a = 0; a < A.length; a++) for (let b = 0; b < B.length; b++) if (cross(A[a], A[(a + 1) % A.length], B[b], B[(b + 1) % B.length])) return true; const deep = (P1, P2) => P1.some((q) => inPoly(q, P2) && Math.min(...P2.map((c, k) => segD(q, c, P2[(k + 1) % P2.length]))) > 2); return deep(A, B) || deep(B, A); };
  let overlaps = 0, gap = Infinity;
  for (let i = 0; i < shapes.length; i++) for (let j = i + 1; j < shapes.length; j++) { if (over(i, j)) overlaps++; gap = Math.min(gap, d(i, j)); }
  const inside = shapes.length > 0 && shapes.every((sh) => sh.every((q) => q[0] >= 4 && q[1] >= 4 && q[0] <= wh[0] - 4 && q[1] <= wh[1] - 4));
  return { overlaps, gap, inside, d };
};

// ---- what the entry sets (an imported name cannot be assigned)
export const setBase = (v) => { base = v; };
export const setBrowser = (v) => { browser = v; };
export const setCurrentSection = (v) => { currentSection = v; };
export const setCurrentPhase = (v) => { currentPhase = v; };
