#!/usr/bin/env node
// build-play-cache.mjs — precomputes default opening Play geodesics/axes for every famous orbifold
// so clicking Play starts with zero geodesic/weave search stall on the main thread. A half-plane without
// its line here has no way to be zoomed for ever (src/uhp-axis.js), so what a link alone opens has one too.
//   node tools/build-play-cache.mjs            write src/play-cache-data.js
//   node tools/build-play-cache.mjs --check    exit 1 if src/play-cache-data.js is out of date

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BY_LINK, precoded } from './jets-list.mjs';
import { parseSignature } from '../src/signature.js';
import { makeModel, encode, decode } from '../src/model.js';
import { standsMid, lineUnder, closedLines, alongFunnel } from '../src/tree.js';
import { defaultUhpAngle } from '../src/chart.js';
import { scene } from '../src/pattern.js';
import { weave, bandOf, linesOf } from '../src/weave.js';
import { leadUpright } from '../src/play.js';
import { uprightLine, frameOn, leastLead, returnsAfterPeriod } from '../src/play-line.js';
import { rosetteOfKey } from '../src/euclid-rosette.js';
import { PEIRCE_PERIOD } from '../src/sphere-chart.js';
import { marked } from '../src/marks.js';
import { ORIGIN, inv, mul, frameAt, footOn, mcross } from '../src/hyp.js';

const isRosette = (model) => !!model && model.kind === 'E' && !!model.st && !!model.st.rosette;

const here = path.dirname(fileURLToPath(import.meta.url));
export const TARGET = path.join(here, '..', 'src', 'play-cache-data.js');

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url) && !process.env.NODE_TEST_CONTEXT,
);
if (!fs.existsSync(TARGET)) {
  if (isMain && process.argv.includes('--check')) {
    console.error('src/play-cache-data.js is missing: run node tools/build-play-cache.mjs');
    process.exit(1);
  }
  // Bootstrap stub so ../src/play-own-line.js can resolve ./play-cache-data.js on a clean checkout.
  fs.writeFileSync(TARGET, 'export const PLAY_CACHE = {};\n');
}
const { verticalPeriodAtOrigin } = await import('../src/play-own-line.js');

const WEAVE_OPTS = { W0: 0.055 };
const WEAVE_LOOSE = { simple: false, CUT: 1.4, FADE0: 1.15 };
const LOOSE_WIDE = { simple: false, CUT: 2.2, FADE0: 2.1 };
const LOOSE_NEXT = { CUT: 1.12, FADE0: 1.02 };
const LOOSE_SEEN = 0.25;

const roundVec = (arr, dp = 12) => {
  const s = 10 ** dp;
  return arr.map((v) => {
    const r = Math.round(v * s) / s;
    return r === 0 ? 0 : r;
  });
};
const roundNum = (v, dp = 12) => {
  const s = 10 ** dp;
  const r = Math.round(v * s) / s;
  return r === 0 ? 0 : r;
};

export function viewSignature(m) {
  if (!m || !m.st || !Array.isArray(m.st.view)) return '';
  const root = Number.isFinite(m.st.root) ? m.st.root : 0;
  return `${root}:${m.st.view.map((v) => roundNum(v, 9)).join(',')}`;
}

function computeLooseWeave(m) {
  const all = weave(m, null, { ...WEAVE_OPTS, ...WEAVE_LOOSE });
  if (!(all.lmin > 0) || m.kind !== 'H' || Object.keys(m.st.cuts || {}).length) return all;
  const longer = (c, W) => c.len / W.lmin > 1 + 1e-6;
  if (all.classes.some((c, k) => longer(c, all) && bandOf(all, k).half >= LOOSE_SEEN * (all.W0 || WEAVE_OPTS.W0))) {
    return all;
  }
  const wide = weave(m, null, { ...WEAVE_OPTS, ...LOOSE_WIDE });
  let x2 = Infinity;
  if (wide.lmin > 0) {
    for (const c of wide.classes) {
      if (longer(c, wide) && c.len / wide.lmin < x2) x2 = c.len / wide.lmin;
    }
  }
  if (!(x2 <= LOOSE_WIDE.FADE0)) return all;
  const next = weave(m, null, { ...WEAVE_OPTS, simple: false, CUT: x2 * LOOSE_NEXT.CUT, FADE0: x2 * LOOSE_NEXT.FADE0 });
  return next.lmin > 0 ? next : all;
}

function getBaseWeave(m) {
  let W = weave(m, null, WEAVE_OPTS);
  if (!(W.lmin > 0)) W = computeLooseWeave(m);
  return W;
}

// A candidate gathered from the lines of a weave can return with a
// different frame on a mirrored surface. Certify a full turn before
// offering it as a two-way zoom route. No search on the opening frame.
function closedRoute(m, pick, ang) {
  const up = [Math.sin(ang), Math.cos(ang), 0];
  function returns(c) {
    if (!c) return false;
    const lead = leadUpright(c.F, up);
    return returnsAfterPeriod(m, { F: lead.F1, len: c.len }, lead.at(1));
  }
  if (returns(pick)) return pick;
  const lines = closedLines(m.geo, 7).filter(l => !alongFunnel(m.geo, l));
  const best = leastLead(lines.map(l => ({ F: frameOn(l.n), len: l.len })), up);
  if (!returns(best)) throw Error('No periodic half-plane route for ' + encode(m));
  return best;
}

export function computeGoLineFor(m, chartKind, uhpAngle = 0) {
  if (!m || m.kind === 'B') return null;
  if (m.kind === 'S') {
    if (chartKind === 'peirce') return { pan: true, t: [-1, 0], len: roundNum(PEIRCE_PERIOD) };
    let top = null;
    for (const c of scene(m, 2).cones) {
      if (c.port && !c.corner) continue;
      const ord = m.st.orders && m.st.orders[c.f];
      const n = ord && typeof ord.n === 'number' ? ord.n : (Number.isFinite(ord) ? ord : 0);
      if (!marked(n)) continue;
      if (!top || n > top.n || (n === top.n && Math.abs(c.p[1]) > Math.abs(top.p[1]) + 1e-9)) {
        top = { n, p: c.p };
      }
    }
    const a = top ? top.p : [0, 1, 0];
    const sg = a[1] > 0 ? -1 : 1;
    return { axis: roundVec([sg * a[0], sg * a[1], sg * a[2]]), len: roundNum((2 * Math.PI) / (top ? top.n : 1)) };
  }
  if (isRosette(m)) {
    const ro = rosetteOfKey(m.st.rosette);
    return { spin: true, len: roundNum((2 * Math.PI) / (ro ? ro.n : 1)) };
  }
  if (m.kind === 'E') {
    const W = getBaseWeave(m);
    if (!W || !W.classes || !W.classes.length) return null;
    let k0 = 0;
    W.classes.forEach((c, k) => { if (c.len < W.classes[k0].len - 1e-9) k0 = k; });
    const l = linesOf(m, W, null, 4).find((q) => q.k === k0);
    if (!l) return null;
    const s = l.t[0] > 1e-9 || (Math.abs(l.t[0]) <= 1e-9 && l.t[1] < 0) ? -1 : 1;
    const h = Math.hypot(l.t[0], l.t[1]) || 1;
    return { t: roundVec([(s * l.t[0]) / h, (s * l.t[1]) / h]), len: roundNum(W.classes[k0].len) };
  }
  if (chartKind === 'uhp') {
    const vLen = verticalPeriodAtOrigin(m, uhpAngle);
    if (vLen > 0) {
      const up = [Math.sin(uhpAngle), Math.cos(uhpAngle), 0];
      const F = frameAt(ORIGIN, up);
      return { F: roundVec(F), len: roundNum(vLen), ang: roundNum(uhpAngle) };
    }
  }
  if (chartKind !== 'uhp' && standsMid(m.st, m.st.home)) {
    const on = lineUnder(m.geo);
    if (on) {
      const foot = footOn(ORIGIN, on.n);
      let T = mcross(foot, on.n);
      if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
      const F = frameAt(foot, T);
      return { F: roundVec(F), len: roundNum(on.len) };
    }
  }
  const W = getBaseWeave(m);
  if (!W || !W.classes || !W.classes.length) return null;
  const tiles = scene(m, 3.6, { cache: false }).tiles || [];
  if (chartKind === 'uhp') {
    const wideCache = new Map();
    const wider = (cut, kept = false) => {
      let w = wideCache.get(cut) || null;
      if (!w && !kept) {
        w = weave(m, null, { ...WEAVE_OPTS, simple: false, CUT: cut, FADE0: cut - 0.1 });
        wideCache.set(cut, w);
      }
      return w;
    };
    const pick = closedRoute(m, uprightLine(m, W, tiles, [Math.sin(uhpAngle), Math.cos(uhpAngle), 0], wider), uhpAngle);
    return pick ? { F: roundVec(pick.F), len: roundNum(pick.len), ang: roundNum(uhpAngle) } : null;
  }
  const lines = linesOf(m, W, tiles, 3.2);
  let best = null;
  for (const l of lines) {
    const c = W.classes[l.k];
    const len = c.glide ? 2 * c.len : c.len;
    const off = Math.abs(l.n[2]);
    if (!best || len < best.len - 1e-6 || (len < best.len + 1e-6 && off < best.off)) {
      best = { len, off, n: l.n };
    }
  }
  if (!best) return null;
  const foot = footOn(ORIGIN, best.n);
  let T = mcross(foot, best.n);
  if (T[0] > 1e-9 || (Math.abs(T[0]) <= 1e-9 && T[1] < 0)) T = [-T[0], -T[1], -T[2]];
  const F = frameAt(foot, T);
  return { F: roundVec(F), len: roundNum(best.len) };
}

export function buildPlayCache() {
  const out = {};
  for (const sig of [...precoded(), ...BY_LINK]) {
    if (!sig) continue;
    const parsed = parseSignature(sig);
    if (!parsed || !parsed.orders) continue;
    const m = makeModel(parsed);
    if (!m || m.kind === 'B') continue;
    const key = encode(m);
    if (out[key]) continue;
    const vSig = viewSignature(m);
    if (m.kind === 'H') {
      const ang = defaultUhpAngle(m);
      const discLine = computeGoLineFor(makeModel(parsed), 'disc', ang);
      const uhpLine = computeGoLineFor(makeModel(parsed), 'uhp', ang);
      out[key] = { v: vSig, disc: discLine, uhp: uhpLine };
      // A shared link rounds cuff lengths. The small difference between
      // that metric and the book's grows exponentially as the eye travels.
      const link = decode(key);
      if (link && Object.keys(m.st.cuts).some(id => {
        const a = m.st.cuts[id], b = link.st.cuts[id];
        return b && (a.len !== b.len || a.tw !== b.tw);
      })) {
        out[key].link = { v: viewSignature(link), uhp: computeGoLineFor(link, 'uhp', ang) };
      }
    } else if (m.kind === 'E') {
      const planeLine = computeGoLineFor(makeModel(parsed), 'plane', 0);
      out[key] = { v: vSig, plane: planeLine };
    } else if (m.kind === 'S') {
      const globeLine = computeGoLineFor(makeModel(parsed), 'globe', 0);
      out[key] = { v: vSig, globe: globeLine };
    }
  }
  return out;
}

export function renderPlayCache(cacheObj) {
  const lines = [];
  lines.push('// play-cache-data.js — GENERATED by tools/build-play-cache.mjs from src/famous-data.js.');
  lines.push('// Precomputes default opening goLine() geodesic frames/axes so clicking Play starts with 0 ms search.');
  lines.push('export const PLAY_CACHE = ' + JSON.stringify(cacheObj) + ';');
  return lines.join('\n') + '\n';
}

if (isMain) {
  const text = renderPlayCache(buildPlayCache());
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(TARGET) ? fs.readFileSync(TARGET, 'utf8') : '';
    if (now !== text) {
      console.error('src/play-cache-data.js is out of date: run node tools/build-play-cache.mjs');
      process.exit(1);
    }
    console.log('src/play-cache-data.js is up to date');
  } else {
    fs.writeFileSync(TARGET, text);
    console.log(`wrote ${path.relative(process.cwd(), TARGET)}: ${Object.keys(JSON.parse(text.match(/= (.*);/)[1])).length} entries, ${Buffer.byteLength(text)} bytes`);
  }
}
