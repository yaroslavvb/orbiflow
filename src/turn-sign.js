// turn-sign.js — what stands upright where a turn of the picture comes to rest (turn-hand.js, turn-stops.js), shown for as long as the hand is down: a ring round the point, or one round each of the two that stand level, and a mirror or another
// line lit from end to end. It is in the yellow of what is lit over the pattern, on the same canvas and through the same shutter (tc-over.js, lit-exposure.js). Where a generator is lit there, that has the canvas to itself. Under a hand on what
// Unfold has laid open the stage shows it, in its own picture (open-upright.js), and none is drawn here: where the Pattern stands beside that, it was turned about another place of its pane.

import { density } from './browser.js';
import { markMost } from './marks.js';
import { openShutter } from './lit-exposure.js';
import { groundUnder } from './plan-pane.js';

/**
 * In parts of the picture's largest mark (marks.js, markMost): how large a ring is, clear of every mark that it goes round, one with its number in a ring of its own too; and how wide its line and a lit one, wider than the mirror under it.
 * Then the dark round them, both sides together, px; how strong they are at the most; and by how many places a ring goes round. (Until Mon 28 Dec 2026 a ring was 13 px and its line 1.8. The marks grew that day, and in a large picture it lay inside of them)
 */
const RING = 2.4, LINE = 0.3, EDGE_PX = 2, STRENGTH = 0.85, ROUND = 48;
/** A step before the last counts for the soft end of this one where the picture between them is no older than this, ms (tc-over.js has the same). */
const RECENT_MS = 60;
const GEOM = { H: 'hypGeom', S: 'sphereGeom', E: 'euclidGeom' };

export function createTurnSign({ page, parts, dom: { $ } }) {
  const canvas = $('tc-over'), ctx = canvas?.getContext?.('2d') ?? null;
  let on = false, last = { G: null, t: -Infinity, stepPx: 0, laid: false }, drawn = '';
  /** The canvas is given back as it was. (A generator that is lit in the meantime has cleared it already) */
  function put(away) {
    if (!on) return;
    on = false; drawn = ''; last = { G: null, t: -Infinity, stepPx: 0, laid: false };
    if (away) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); canvas.hidden = true; }
  }
  /** The page has drawn a picture of the pattern, of the time t, that came by `motion` (page-motion.js; null: it stood, or has no shutter). → did anything of the sign go through the shutter? Then a sharp picture has to follow. */
  function frame(t, motion = null) {
    const { disc } = parts, m = page.view.m, sign = ctx && m && disc.turnSign?.(), isLit = !!parts.timeColor?.tcOverlay?.isOn();
    if (!sign || sign.elsewhere || isLit) { put(!isLit); return false; }
    on = true; canvas.hidden = false;
    const W = canvas.clientWidth, H = canvas.clientHeight, most = markMost(W, H), dpr = density(), G = disc[GEOM[m.kind]](), key = [sign.by, sign.glow, W, H, dpr].join(' ');
    if (key === drawn && !last.laid) return false;
    drawn = key;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const held = t - last.t <= RECENT_MS, shut = motion ? openShutter({
      kind: m.kind, G, was: last.G ?? G, motion, pointAt: (x, y) => disc.toPoint(x, y)?.p, before: held ? last.stepPx : 0, held: held && last.laid, ground: groundUnder(page.print.kind, parts.theme.isDark()), dpr,
    }) : null;
    const { rings, rows } = parts.pick.turnSign(sign.of, sign.by, ...sign.middle) ?? { rings: [], rows: [] };
    // (a ring keeps its shape and goes as its middle does)
    const round = rings.map((at) => {
      const back = shut?.oneBack(at) ?? [0, 0];
      return Array.from({ length: ROUND + 1 }, (_, i) => { const a = (2 * Math.PI * i) / ROUND; return Object.assign([at[0] + RING * most * Math.cos(a), at[1] + RING * most * Math.sin(a)], { back }); });
    });
    lay([...rows, ...round], shut, STRENGTH * sign.glow, LINE * most);
    last = { G, t, stepPx: shut?.stepPx ?? 0, laid: !!shut?.laid() };
    return last.laid;
  }
  function lay(rows, shut, k, width) {
    if (!rows.length) return;
    const core = `rgba(255,214,64,${k.toFixed(3)})`, halo = `rgba(0,0,0,${(0.6 * k).toFixed(3)})`;
    ctx.lineJoin = ctx.lineCap = 'round'; ctx.setLineDash([]);
    if (shut) { shut.stroke(ctx, rows, { width, edge: EDGE_PX, core, halo }); return; }
    for (const [ink, wide] of [[halo, width + EDGE_PX], [core, width]]) {
      ctx.strokeStyle = ink; ctx.lineWidth = wide; ctx.beginPath();
      for (const row of rows) row.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
    }
  }
  return { frame, /** For the checks: is the sign on the canvas, and how strong? */ state: () => ({ on, glow: on ? parts.disc.turnSign?.()?.glow ?? 0 : 0, exposed: last.laid }) };
}
