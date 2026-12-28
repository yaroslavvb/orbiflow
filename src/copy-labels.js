// copy-labels.js — which copy of a feature bears its name: the one nearest the middle, kept while the picture moves and
// handed on with a fade; and the pill a name is written in, exposed as the picture under it is.

import { nowMs, density } from './browser.js';
import { shutterOn, rehearseOn } from './pane-shutter.js';

export const TAG_IN = 200, TAG_OUT = 140, TAG_NEAR_H = Math.cosh(0.3), TAG_NEAR_E = 0.3;
const COPY_TAG_IN = 180, COPY_TAG_OUT = 90;

/** The copy with the best score of those that overlap no other name (or of `any`): of two as good, the one further left, then the one further up. */
function bestCopy(cands, any) {
  let best = null;
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (c.overlap && !any) continue;
    if (!best || c.score > best.score + 1e-9 || (Math.abs(c.score - best.score) <= 1e-9 && (c.px < best.px || (c.px === best.px && c.py < best.py)))) best = c;
  }
  return best;
}

export function createCopyLabelChooser() {
  const entries = new Map();
  let sessionKey = '', frame = 0, lastAt = 0, stepMs = 0, lastCalm = false, lastView = null, lastMoved = false;
  const take = (entry, c, a) => {
    entry.cur = { obj: c.obj || null, p: c.p || null, px: c.px, py: c.py, a, goal: 1 };
    return { cand: c, alpha: a };
  };
  const letGo = (entry) => { entry.cur = null; entry.retiredFrame = frame; };

  function clear() {
    entries.clear();
    sessionKey = '';
    lastView = null;
    lastMoved = false;
  }

  function beginFrame(key, viewNums = null, calm = false) {
    const nowT = nowMs();
    lastCalm = !!calm;
    if (key !== sessionKey) {
      entries.clear();
      sessionKey = key;
      frame = 1;
      lastAt = nowT;
      stepMs = 0;
      lastMoved = false;
      lastView = viewNums ? viewNums.slice() : null;
      return;
    }
    let moved = false;
    if (viewNums) {
      if (!lastView || lastView.length !== viewNums.length) moved = true;
      else {
        for (let i = 0; i < viewNums.length; i++) {
          if (Math.abs(viewNums[i] - lastView[i]) > 1e-9) { moved = true; break; }
        }
      }
      if (!lastView || lastView.length !== viewNums.length) lastView = viewNums.slice();
      else for (let i = 0; i < viewNums.length; i++) lastView[i] = viewNums[i];
    }
    frame++;
    const rawDt = lastAt ? Math.max(0, nowT - lastAt) : 0;
    // In synchronous frame-stepped tests, consecutive draws take <1 ms; advance one 60 Hz step when the view moved.
    stepMs = rawDt >= 1 ? Math.min(250, rawDt) : (moved ? 16.67 : 0);
    lastMoved = moved;
    lastAt = nowT;
  }

  function pick(f, cands, { maxMatchPx = 72, rest = true, calm = lastCalm, allowOverlap = true, matchPoint = false } = {}) {
    let entry = entries.get(f);
    if (!entry) { entry = { cur: null, retiredFrame: -999 }; entries.set(f, entry); }
    if (!cands || cands.length === 0) {
      if (entry.cur) letGo(entry);
      return null;
    }
    const best = bestCopy(cands, false) || (allowOverlap ? bestCopy(cands, true) : null);

    const cur = entry.cur;
    let matched = null;
    if (cur) {
      let bestD2 = Infinity;
      const maxD2 = maxMatchPx > 0 ? maxMatchPx * maxMatchPx : Infinity;
      if (cur.obj) {
        for (let i = 0; i < cands.length; i++) {
          const c = cands[i];
          if (!c.obj) continue;
          const dot = c.obj[0] * cur.obj[0] + c.obj[1] * cur.obj[1] + c.obj[2] * cur.obj[2];
          if (dot <= 0.985) continue;
          const dx = c.px - cur.px, dy = c.py - cur.py, d2 = dx * dx + dy * dy;
          if (d2 <= maxD2 && d2 < bestD2) { bestD2 = d2; matched = c; }
        }
      } else {
        if (matchPoint && cur.p) {
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            if (!c.p) continue;
            if (Math.abs(c.p[0] - cur.p[0]) < 1e-4 && Math.abs(c.p[1] - cur.p[1]) < 1e-4) { matched = c; break; }
          }
        }
        if (!matched) {
          for (let i = 0; i < cands.length; i++) {
            const c = cands[i];
            const dx = c.px - cur.px, dy = c.py - cur.py, d2 = dx * dx + dy * dy;
            if (d2 <= maxD2 && d2 < bestD2) { bestD2 = d2; matched = c; }
          }
        }
      }
    }

    const restSettle = rest && !lastMoved;
    if (!cur) {
      if (!best) return null;
      const recentHandoff = (frame - entry.retiredFrame) <= 2;
      return take(entry, best, (!recentHandoff || calm || restSettle) ? 1 : Math.min(1, Math.max(0.08, stepMs / COPY_TAG_IN)));
    }

    if (!matched) {
      letGo(entry);
      return (calm || restSettle) && best ? take(entry, best, 1) : null;
    }

    cur.obj = matched.obj || null;
    cur.p = matched.p || null;
    cur.px = matched.px;
    cur.py = matched.py;

    const better = best && best !== matched && best.score > matched.score;
    const leavingEdge = better && matched.health < 0.72 && best.health > matched.health + 0.18;
    if (cur.goal === 0) {
      if (matched.health >= 0.80) cur.goal = 1;
    } else if (leavingEdge) {
      cur.goal = 0;
    }

    if (calm || restSettle) cur.a = cur.goal;
    else if (cur.goal === 1) cur.a = Math.min(1, cur.a + stepMs / COPY_TAG_IN);
    else cur.a = Math.max(0, cur.a - stepMs / COPY_TAG_OUT);

    const edgeCap = (cur.goal === 0 && matched.health < 0.35) ? Math.max(0, matched.health / 0.35) : 1;
    const alpha = Math.min(cur.a, edgeCap);
    if (cur.goal === 0 && alpha <= 0.004) {
      letGo(entry);
      return restSettle && best ? take(entry, best, 1) : null;
    }
    return { cand: matched, alpha };
  }

  return { clear, beginFrame, pick };
}

/** A pill: how high it is and how round, px, and how much wider than its word. */
const PILL_HIGH = 18, PILL_ROUND = 5, PILL_PAD = 8;
/** Its outline about (x, y), `wide` px wide, as a row of points: four to a corner, a sixth of a px inside of the round at the most. */
function pillAt(x, y, wide) {
  const w = wide / 2 - PILL_ROUND, h = PILL_HIGH / 2 - PILL_ROUND, out = [];
  for (let i = 0; i < 16; i++) { const k = i >> 2, a = ((i - k) * Math.PI) / 6; out.push([x + (k === 0 || k === 3 ? w : -w) + PILL_ROUND * Math.cos(a), y + (k < 2 ? h : -h) + PILL_ROUND * Math.sin(a)]); }
  return out;
}
function wideOf(ctx, text, widthCache) {
  let w = widthCache ? widthCache.get(text) : undefined;
  if (w === undefined) {
    w = ctx.measureText(text).width;
    if (widthCache) widthCache.set(text, w);
  }
  return w;
}
/**
 * The names of a picture, in the font that is set: [{ f, text, x, y, color, alpha, v }…], x and y the middle of the pill, `v` the vertex (lit-exposure.js) that it goes with, its feature's.
 * Over a picture that went through a shutter they go through it too: until Sat 26 Dec 2026 they stood sharp over a blurred one.
 */
export function drawNames(ctx, names, plate, widthCache, tracker = null) {
  const seen = names.filter((t) => t.alpha > 0.004), shut = seen.length ? shutterOn(ctx) : null, things = shut ? seen.map((t) => {
    const wide = wideOf(ctx, t.text, widthCache);
    return { t, v: t.v, alpha: t.alpha, polys: () => [pillAt(t.x, t.y, wide + PILL_PAD)], word: { text: t.text, x: t.x, y: t.y + 0.5, wide, color: t.color, font: ctx.font } };
  }) : null, still = things ? new Set(shut.shapes(ctx, things, { edge: 0, core: plate, halo: plate, ground: 0.4 }).map((k) => k.t)) : null;
  if (!shut) for (const t of seen) lookAhead(t, plate, ctx.font);
  for (const t of seen) if (!still || still.has(t)) drawNamePill(ctx, t.text, t.x, t.y, plate, t.color, widthCache, tracker, t.f, t.alpha); else tracker?.place(t.f, t.text, t.x, t.y);
}

// What a motion asks for a name is made before it, a little between two pictures (page-copies.js, lookAhead): its letters, read as they stand at each quarter of a pixel (smear.js). Read in the first picture of a scroll, with none of
// it ever run before, they took 19 to 37 ms of that picture on a fresh page and some 5 of each of the next five, where sharp names had taken 4 and 1 (found before the release of Sun 27 Dec 2026). It is the page's own work and no
// question to the card, and waits for no rest: under the Jets and the Clocks none comes.
const toCome = [], knownNames = new Set();
function lookAhead({ text, color }, plate, font) {
  const key = `${text}|${color}|${plate}|${font}|${density()}`;
  if (knownNames.has(key)) return;
  if (knownNames.size > 100) knownNames.clear();                    // (no more are kept for long there either)
  knownNames.add(key); toCome.push({ text, color, plate, font, quarter: 0 });
}
/** Is a name up that no motion has been made ready for? */
export const hasNamesToCome = () => toCome.length > 0;
let unseen = null;
/** One of them is laid as in motion, where nobody sees it, at the next quarter of a pixel. True while there may be more. */
export function nameAhead() {
  const [next] = toCome;
  if (!next) return false;
  const { text, color, plate, font } = next, dpr = density(), i = next.quarter++, x = 64 + i / (4 * dpr);
  if (next.quarter === 4) toCome.shift();
  if (!unseen) { unseen = document.createElement('canvas').getContext('2d'); unseen.canvas.width = 128; unseen.canvas.height = 64; }
  rehearseOn(unseen, dpr); unseen.font = font;
  drawNames(unseen, [{ f: 0, text, x, y: 32, color, alpha: 1, v: Object.assign([x, 32], { back: [-9, 2 * i] }) }], plate);
  return true;
}

export function drawNamePill(ctx, text, px, py, plate, color, widthCache, labelTracker, f, alpha = 1) {
  if (!(alpha > 0.004)) return;
  const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  if (alpha < 1) ctx.globalAlpha = prevAlpha * alpha;
  const bw = wideOf(ctx, text, widthCache) + PILL_PAD;
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.roundRect(px - bw / 2, py - PILL_HIGH / 2, bw, PILL_HIGH, PILL_ROUND);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, px, py + 0.5);
  if (alpha < 1) ctx.globalAlpha = prevAlpha;
  labelTracker?.place(f, text, px, py);
}
