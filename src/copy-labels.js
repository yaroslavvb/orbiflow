// copy-labels.js — which copy of a feature bears its name: the one nearest the middle, kept while the picture moves and
// handed on with a fade; and the pill a name is written in.

import { nowMs } from './browser.js';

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

export function drawNamePill(ctx, text, px, py, plate, color, widthCache, labelTracker, f, alpha = 1) {
  if (!(alpha > 0.004)) return;
  const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;
  if (alpha < 1) ctx.globalAlpha = prevAlpha * alpha;
  let w = widthCache ? widthCache.get(text) : undefined;
  if (w === undefined) {
    w = ctx.measureText(text).width;
    if (widthCache) widthCache.set(text, w);
  }
  const bw = w + 8;
  ctx.fillStyle = plate;
  ctx.beginPath();
  ctx.roundRect(px - bw / 2, py - 9, bw, 18, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, px, py + 0.5);
  if (alpha < 1) ctx.globalAlpha = prevAlpha;
  labelTracker?.place(f, text, px, py);
}
