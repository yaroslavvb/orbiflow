// gl3-names.js — the names and marks of the figure (gl3.js): elements of the page over the canvas, one for each feature
// that has one and is seen, set down once a frame. No WebGL here.
//
//   const names = createFigureNames(layer, fov);
//                             layer: the element they stand in (none: nothing is written); fov: the eye's angle, up and down
//   names.look(cam, width, height, opening, sheet, sheetWas)
//                             the eye they are seen from, the canvas's size in css px, and the projection of the picture as
//                             the shutter opened (null: a sharp frame); sheet: the figure opens (Unfold), and its marks go with the
//                             points they mark (gl3-printed.js, sheetOnScreen; null: it is shut); sheetWas: that one as the shutter opened
//   names.place(pose, deco, radius, shade, keepHidden)
//                             every name and mark where it is seen now; radius: the figure's; shade: its sheets (gl3-mesh.js,
//                             shadeOf); keepHidden: one that is seen no more is hidden, and not taken out of the page
//   names.boxes(getRect)      where the names stand that a press may mean (gl3-pick.js, pickFeature)
//   names.corners(pose, deco) the corners of the mirrors, piece by piece: where each stands, and what the page knows of it
//   names.info()              for the checks: how many marks the latest frame smeared, and the longest way

import { marked, markPath } from './marks.js';
import { chosen, CORNER_BEAD, BEAD_SEEN } from './gl3-mesh.js';
import { add3 as add, scale3 as scale, dot3 as dot, norm3 as norm, smooth, smoothstep } from './gl-math.js';
import { conesOf, cornerFeats, cornerSpots, funnelSpots } from './rim.js';
import { hiddenBehind } from './vendor/zipper/render3d-mesh.js';

/** The marks' smear: the shortest way that is smeared, css px; a mark's own size along
 * its way; and the faintest a smeared mark is drawn (it is not let vanish on the fastest turn). */
const MARK_SMEAR_MIN = 1.5, MARK_SIZE = 13, MARK_FAINTEST = 0.16;
/** A mark's radius in its box (of 18 to MARK_SIZE px). Of marks of 16 px in the ink's full strength he said, Thu 3 Dec 2026:
 *  "crystallographic generator symbols right now are too prominent, maybe make them a little smaller or faded". They have
 *  been of 13 px since, in a gray of half strength, and since Sat 12 Dec in their features' colours (page.css, .fig-mark),
 *  which stand out from the ground about as much as that gray did: 2.3 to 7.8 to 1 by day, where it had 3.3, and 2.4 to
 *  8.3 by night, where it had 4.7 (the first eight colours; a ninth feature's, an indigo, has 1.5 by night). */
const MARK_R = 6;
/** A mark or a name whose place is so near the edge of the picture that the edge would cut it off stands further in, by
 *  so many css px at the most (at the phone's size the name past the upper end of ∗∞∞∞∞∞∞ was cut off by the top of its
 *  box). One whose place is further out than that goes out with it, as ever. */
const MARK_NUDGE = 14;
/** On a sheet that opens a mark comes to stand so many css px from its point, outward from the sheet's middle, when so much of the way is made; and one that stood behind the figure is seen from here to there. */
const SHEET_OFF = 12, SHEET_WAY = 0.35, SHEET_SEEN = [0.3, 0.6];
/** How far that is: for a place `x` of a thing `half` to either side of it, in a picture `size` wide. */
export const nudgeIn = (x, half, size) => Math.max(-MARK_NUDGE, Math.min(MARK_NUDGE, x < half + 1 ? half + 1 - x : x > size - half - 1 ? size - half - 1 - x : 0));

/**
 * Does a part of the figure stand between the eye (ex, ey, ez) and the point (px, py, pz)? A ball of another piece;
 * the point's own piece's ball, when the point is on the far side of it (on the near side a neck's label may stand
 * inside the ball's sphere, where the neck has opened it); or a handle's tube, taken as thick as its waist all
 * along. self: the id of the point's piece (-1: none); selfTube: the index of a tube that does not count.
 */
export function labelCovered(ex, ey, ez, px, py, pz, pieces, tubes, self = -1, selfTube = -1) {
  const vx = px - ex, vy = py - ey, vz = pz - ez, far = Math.hypot(vx, vy, vz);
  if (!(far > 1e-9)) return false;
  const dx = vx / far, dy = vy / far, dz = vz / far, reach = far - 0.05;
  for (let i = 0; i < (pieces ? pieces.length : 0); i++) {
    const q = pieces[i];
    if (q.shape && q.shape !== 'ball') continue;
    const ocx = ex - q.c[0], ocy = ey - q.c[1], ocz = ez - q.c[2];
    // (its own ball: only a point on the half of the ball turned from the eye)
    if (q.id === self && (px - q.c[0]) * ocx + (py - q.c[1]) * ocy + (pz - q.c[2]) * ocz >= 0) continue;
    const b = ocx * dx + ocy * dy + ocz * dz;
    const disc = b * b - (ocx * ocx + ocy * ocy + ocz * ocz - q.R * q.R);
    if (disc > 0) {
      const hit = -b - Math.sqrt(disc);
      if (hit > 0 && hit < reach) return true;
    }
  }
  for (let ti = 0; ti < (tubes ? tubes.length : 0); ti++) {
    const t = tubes[ti], path = t && t.path;
    if (ti === selfTube || !path || path.length < 2 || !(t.rho > 0)) continue;
    const r2 = (0.9 * t.rho) ** 2;
    for (let k = 0; k + 1 < path.length; k++) {
      // the nearest that the line of sight, as far as `reach`, comes to this piece of the tube's middle line
      const a = path[k], c = path[k + 1], ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
      const wx = ex - a[0], wy = ey - a[1], wz = ez - a[2];
      const uu = ux * ux + uy * uy + uz * uz, ud = ux * dx + uy * dy + uz * dz, uw = ux * wx + uy * wy + uz * wz, dw = dx * wx + dy * wy + dz * wz;
      const den = uu - ud * ud;
      let s = den > 1e-12 ? (ud * uw - uu * dw) / den : 0;
      s = s < 0 ? 0 : s > reach ? reach : s;
      let tt = uu > 1e-12 ? (uw + s * ud) / uu : 0;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      // (the line's nearest point to that point of the piece, once more: the first was for the whole line)
      s = (a[0] + tt * ux - ex) * dx + (a[1] + tt * uy - ey) * dy + (a[2] + tt * uz - ez) * dz;
      s = s < 0 ? 0 : s > reach ? reach : s;
      const gx = ex + s * dx - a[0] - tt * ux, gy = ey + s * dy - a[1] - tt * uy, gz = ez + s * dz - a[2] - tt * uz;
      if (gx * gx + gy * gy + gz * gz < r2) return true;
    }
  }
  return false;
}

/** The class of a label: whether its feature is chosen. */
const onCls = (deco, key) => (chosen(deco, key) ? 'is-on' : '');
const LABEL_BLACK = [0, 0, 0];

export function createFigureNames(layer, fov) {
  let cam = null, width = 2, height = 2, sheet = null, sheetWas = null;
  const labels = new Map();
  const wantLabels = new Set();
  const _projScratch = { x: 0, y: 0, w: 0 };
  // The marks' own shutter (his note of Sun 6 Dec 2026, 07:03: "I'm seeing ghosting for the generator symbols ...
  // It's missing motion blur"). A mark is an element of the page, set down once a frame: sharp, while the figure
  // beside it is the picture of a shutter held open, so that on a fast turn the eye saw a row of sharp copies of each
  // mark. Now, in a frame that is smeared, a mark is drawn over the way it went while the shutter was open (from
  // where the eye at the shutter's opening saw it to where the eye sees it now): stretched along that way by its
  // length, about the way's middle, and fainter by as much as it is longer, as a thing of its size smeared over that
  // way is. A way shorter than MARK_SMEAR_MIN px is not smeared. smearVP: the eye at the opening, or null.
  let smearVP = null, smearedMarks = 0, longestMark = 0;
  const _projStart = { x: 0, y: 0 };
  function projMat4(m, px, py, pz, out) {
    const x = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const y = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const w = m[3] * px + m[7] * py + m[11] * pz + m[15];
    if (w <= 1e-6) return null;
    out.x = (x / w * 0.5 + 0.5) * width;
    out.y = (1 - (y / w * 0.5 + 0.5)) * height;
    out.w = w;
    return out;
  }
  const projectStart = (px, py, pz, out) => projMat4(smearVP, px, py, pz, out);
  const projectInto = (px, py, pz, out) => projMat4(cam.VP, px, py, pz, out);
  // The corners of the figure's mirrors (rim.js): where each stands, the way out of it, and what the page knows of it;
  // and the open funnels of its tubes and plates
  let spots = [], bells = [], spotsOf = null, spotsBy = null;
  const cornersNow = (pose, deco) => {
    if (spotsOf !== pose || spotsBy !== deco) {
      spotsOf = pose; spotsBy = deco;
      bells = pose.pieces.map(funnelSpots);
      spots = pose.pieces.map((p) => { const list = cornerSpots(p, true), who = cornerFeats(list, deco && deco.port); return list.map((q, i) => ({ ...q, who: who[i], key: q.e ? q.e.key + ':' + q.idx : who[i] ? who[i].key : 'corner' + p.id + ':' + q.idx })); });
    }
    return spots;
  };

  // sym: the order of a cone point, whose mark stands at its tip (marks.js: a lens, a triangle, a square ...),
  // before its name when the page names it (his note, Thu 3 Dec 2026: names only while cutting, and "use
  // crystallographic symbols ... to mark the location of those features")
  // (on: where it stands in the picture, where not at that place of the stage's world; left: how much there is of it)
  function show(key, text, px, py, pz, cls, rgb, away, sym = 0, pickEnd = null, on = null, left = 1, onWas = null) {
    const n = marked(sym) ? sym : 0;
    const q = on ? Object.assign(_projScratch, on) : projectInto(px, py, pz, _projScratch);
    if (!q || left < 0.02) return;
    wantLabels.add(key);
    let el = labels.get(key);
    if (!el) {
      el = document.createElement('span');
      el.className = 'fig-label';
      el._c = { text: undefined, sym: -1, cls: 'fig-label', rgb24: -2, qx: NaN, qy: NaN, rawX: NaN, rawY: NaN, opNum: NaN, vis: true, mode: -1, depth: Infinity, away: false, end: null, estW: 24, estH: 18 };
      layer.appendChild(el);
      labels.set(key, el);
    }
    const c = el._c;
    c.depth = q.w;
    c.away = !!away;
    c.end = pickEnd;
    c.estW = (n ? MARK_SIZE + 3 : 0) + (text ? 8.5 * text.length + 8 : 0);
    c.estH = 18;
    if (c.vis === false) {
      c.vis = true;
      el.style.visibility = '';
    }
    if (c.text !== text || c.sym !== n) {
      c.text = text; c.sym = n;
      el.textContent = text;
      if (n) el.insertAdjacentHTML('afterbegin', `<svg class="fig-mark" viewBox="-9 -9 18 18" width="${MARK_SIZE}" height="${MARK_SIZE}" aria-hidden="true" focusable="false"><path d="${markPath(n, MARK_R)}"/></svg>`);
    }
    const fullCls = cls ? 'fig-label ' + cls : 'fig-label';
    if (c.cls !== fullCls) { c.cls = fullCls; el.className = fullCls; }
    const rgb24 = rgb ? ((Math.round(rgb[0] * 255) << 16) | (Math.round(rgb[1] * 255) << 8) | Math.round(rgb[2] * 255)) : -1;
    if (c.rgb24 !== rgb24) {
      c.rgb24 = rgb24;
      el.style.color = rgb24 < 0 ? '' : `rgb(${(rgb24 >> 16) & 255},${(rgb24 >> 8) & 255},${rgb24 & 255})`;
    }
    const inX = nudgeIn(q.x, c.estW / 2, width), inY = nudgeIn(q.y, c.estH / 2, height);
    q.x += inX; q.y += inY;
    const qx = Math.round(q.x * 4) * 0.25, qy = Math.round(q.y * 4) * 0.25;
    const q0 = on ? onWas : smearVP ? projectStart(px, py, pz, _projStart) : null;
    if (q0) { q0.x += inX; q0.y += inY; }
    const sdx = q0 ? q.x - q0.x : 0, sdy = q0 ? q.y - q0.y : 0, way = q0 ? Math.hypot(sdx, sdy) : 0;
    if (way >= MARK_SMEAR_MIN) {
      // (as wide as the mark, and its name where it has one, is along the way: a mark alone is MARK_SIZE px)
      const size = MARK_SIZE + (text ? 8 * text.length + 3 : 0), k = 1 + way / size;
      const mx = Math.round((q.x - sdx / 2) * 4) * 0.25, my = Math.round((q.y - sdy / 2) * 4) * 0.25, ang = Math.atan2(sdy, sdx);
      if (c.mode !== 2) el.style.transition = 'none';                    // (a smear's faintness is this frame's, not eased into)
      c.mode = 2; c.qx = NaN; c.qy = NaN; c.rawX = qx; c.rawY = qy; c.way = way;
      el.style.transform = `translate(${mx}px, ${my}px) translate(-50%, -50%) rotate(${ang.toFixed(4)}rad) scaleX(${k.toFixed(3)}) rotate(${(-ang).toFixed(4)}rad)`;
      const op = Math.max(MARK_FAINTEST, 1 / k);
      c.opNum = op; el.style.opacity = op.toFixed(3);
      smearedMarks++; if (way > longestMark) longestMark = way;
      return;
    }
    if (c.mode === 2) { el.style.transition = ''; c.way = 0; c.opNum = NaN; }
    if (c.mode !== 1 || c.qx !== qx || c.qy !== qy) {
      c.qx = qx; c.qy = qy; c.rawX = qx; c.rawY = qy; c.mode = 1;
      el.style.transform = `translate3d(${qx}px, ${qy}px, 0) translate(-50%, -50%)`;
    }
    // (a label whose end points away from the eye was faint, 0.28, and was seen through its own ball. Since his
    //  note of Fri 11 Dec 2026, 22:03, what stands behind the figure is not seen at all, `covered` below, and
    //  what is seen is seen whole. `away` still tells a press which of two labels is the nearer one's.)
    const opNum = left;
    if (Number.isNaN(c.opNum) || Math.abs(c.opNum - opNum) >= 0.02) { c.opNum = opNum; el.style.opacity = opNum === 1 ? '1' : String(opNum); }
  }

  // Where the name `text` of an open funnel stands, whose lip is a ring about `at`, `wide` across its middle, opening
  // along `axis`: past the lip, on the side it opens to as the eye sees it, by the same few px however it is turned. A
  // bell that looks straight at the eye has it in the middle of its mouth.
  function pastLip({ at, axis, wide }, text) {
    const or = dot(axis, cam.r), ou = dot(axis, cam.u), ol = Math.hypot(or, ou), on = dot(axis, cam.f), a = ol > 1e-6 ? projectInto(at[0], at[1], at[2], _projStart) : null;
    if (!a) return at;
    // (how far the lip reaches out that way, px: of all its ring the point nearest to the eye reaches furthest, or the
    // one furthest from it. Which of the two, the eye's nearness says as well as the lean)
    const ax = a.x, ay = a.y, aw = a.w, e = norm([cam.f[0] - on * axis[0], cam.f[1] - on * axis[1], cam.f[2] - on * axis[2]]);
    let out = 0;
    for (const t of [-wide, wide]) { const q = projectInto(at[0] + t * e[0], at[1] + t * e[1], at[2] + t * e[2], _projStart); if (q) out = Math.max(out, ((q.x - ax) * or - (q.y - ay) * ou) / ol); }
    const d = (Math.min(1, ol / 0.3) * (out + 4 + (Math.abs(ou) / ol) * 9 + (Math.abs(or) / ol) * (4.5 * text.length + 2)) * ((2 * aw * Math.tan(fov / 2)) / Math.max(1, height))) / ol;
    return [0, 1, 2].map((i) => at[i] + d * (or * cam.r[i] + ou * cam.u[i]));
  }

  function place(pose, looks, radius, shade, keepHidden) {
    if (!layer || !pose) return;
    smearedMarks = 0; longestMark = 0;
    wantLabels.clear();
    const deco = looks || {};
    const ex = cam.eye[0], ey = cam.eye[1], ez = cam.eye[2];
    const pieces = pose.pieces;
    // What stands behind a part of the figure has no label. Behind another piece's ball: it would sit on that ball.
    // And since his note of Fri 11 Dec 2026, 22:03 ("labels like O1, O2 ... they're rendered even though they're
    // behind the handles. I think they should be more physical looking, so if they're behind, I shouldn't be able
    // to see them"): behind its own piece's ball, when it stands on the far side of it, and behind a handle's tube.
    // (selfTube: the tube a label stands in the middle of, a cut's number, which that tube does not hide.)
    // And behind a sheet of the figure that is no ball (a plate, a tube, a crown's cup, a bell: `shade`). A mark is there
    // when the point it marks is seen; a name with no point of its own, when its own place is.
    const tubesNow = pose.tubes || [];
    // (of a sheet that opens every mark is told, with what is behind the figure as it was: that comes into sight)
    let behindIt = false;
    const covered = (px, py, pz, self, selfTube = -1) => { const c = labelCovered(ex, ey, ez, px, py, pz, pieces, tubesNow, self, selfTube); if (!sheet) return c; behindIt = c; return false; };
    const told = [], points = [], unseen = [];
    const tell = (point, ...args) => {
      const hid = behindIt;
      behindIt = false;
      if (!args[1] && !marked(args[8])) return;                            // (no sign, and the page names nothing just now)
      if (sheet && !point) return;
      told.push(args); points.push(point || [args[2], args[3], args[4]]); unseen.push(hid);
    };
    /** Where a mark stands on the sheet as it opens: as far from its point as on the figure, and in a while outward from the sheet's middle. */
    const onSheet = ([, , x, y, z], p, sheet, VP) => {
      const s = sheet.at(p), a = projMat4(VP, x, y, z, {}), b = projMat4(VP, p[0], p[1], p[2], {}), k = smooth(sheet.way / SHEET_WAY), dx = s.x - sheet.mid.x, dy = s.y - sheet.mid.y, l = Math.hypot(dx, dy) || 1;
      return a && b ? { x: s.x + (1 - k) * (a.x - b.x) + (k * SHEET_OFF * dx) / l, y: s.y + (1 - k) * (a.y - b.y) + (k * SHEET_OFF * dy) / l, w: s.w } : null;
    };
    const corners = cornersNow(pose, looks);
    // The sign of every corner of a mirror (his rule for the marks, Thu 3 Dec 2026, "use crystallographic symbols ... to
    // mark the location of those features": the figure had them at its cone points alone, and the three corners of ∗642
    // were three beads alike). It stands clear of the corner's bead, by the same few px at any size of the picture, on
    // the side the corner points to as the eye sees it; and the more the corner points along the line of sight, the more
    // on the side away from the middle of its plate or its rim. A corner at infinity has none: its open end says it, and
    // its name, while the page names things, stands past the end.
    const cornerSigns = (pi0) => {
      for (const q of corners[pi0]) {
        const text = q.e || !q.who ? '' : q.who.name;
        if (q.end && !text) continue;
        const a = projectInto(q.at[0], q.at[1], q.at[2], _projStart);
        if (!a || (q.e && covered(q.at[0], q.at[1], q.at[2], pieces[pi0].id))) continue;
        const key = q.e ? q.e.key : q.key, or = dot(q.out, cam.r), ou = dot(q.out, cam.u), ow = 1 - Math.hypot(or, ou);
        const sr = or + ow * dot(q.from, cam.r), su = ou + ow * dot(q.from, cam.u), sl = Math.hypot(sr, su);
        const d = ((q.end ? 0 : CORNER_BEAD) + ((2 * a.w * Math.tan(fov / 2)) / Math.max(1, height)) * (MARK_SIZE / 2 + 3 + (text && sl > 1e-6 ? (Math.abs(sr) / sl) * (4.5 * text.length + 2) : 0))) / Math.max(0.25, sl);
        tell(q.end ? null : q.at, q.key, text, q.at[0] + d * (sr * cam.r[0] + su * cam.u[0]), q.at[1] + d * (sr * cam.r[1] + su * cam.u[1]), q.at[2] + d * (sr * cam.r[2] + su * cam.u[2]),
          onCls(deco, key), q.who && q.who.color ? q.who.color : null, false, q.order, q.e || (q.who ? { key, k: Number(key.slice(1)), kind: 'corner' } : null));
      }
    };
    // (those of a tube and of a plate: rim.js, funnelSpots)
    const bellNames = (pi0) => {
      for (const f of bells[pi0]) {
        const who = deco.port ? deco.port(f.key) : null;
        if (who && who.name) tell(null, f.key, who.name, ...pastLip(f.name, who.name), onCls(deco, f.key), who.color || LABEL_BLACK, false, 0, f.end);
      }
    };
    for (let pi0 = 0; pi0 < pieces.length; pi0++) {
      const p = pieces[pi0];
      cornerSigns(pi0);
      bellNames(pi0);
      const pieceCones = conesOf(p);
      if (pieceCones) {
        for (let ci = 0; ci < pieceCones.length; ci++) {
          const ic = pieceCones[ci];
          const c = ic.f !== undefined && deco.color ? deco.color(ic.f) : LABEL_BLACK;
          const txt = ic.f !== undefined && deco.name ? deco.name(ic.f) : '';
          tell([p.c[0] + ic.tip[0], p.c[1] + ic.tip[1], p.c[2] + ic.tip[2]], ic.key, txt, p.c[0] + ic.tip[0] + ic.dir[0] * 0.16, p.c[1] + ic.tip[1] + ic.dir[1] * 0.16, p.c[2] + ic.tip[2] + ic.dir[2] * 0.16, onCls(deco, ic.key), c, false, ic.order || (ic.f !== undefined && deco.order ? deco.order(ic.f) : 0), { key: ic.key, f: ic.f, kind: 'spike' });
        }
        continue;
      }
      const pex = ex - p.c[0], pey = ey - p.c[1], pez = ez - p.c[2];
      const pel = Math.hypot(pex, pey, pez) || 1;
      const fnx = pex / pel, fny = pey / pel, fnz = pez / pel;
      const ends = p.ends;
      for (let ei = 0; ei < ends.length; ei++) {
        const e = ends[ei];
        const facing = e.dir[0] * fnx + e.dir[1] * fny + e.dir[2] * fnz;
        if (e.kind === 'spike') {
          if (covered(e.tip[0], e.tip[1], e.tip[2], p.id)) continue;
          const c = deco.color ? deco.color(e.f) : LABEL_BLACK;
          const off = 0.2 * radius * 0.16 + 0.13;
          tell(e.tip, e.key, deco.name ? deco.name(e.f) : '', e.tip[0] + e.dir[0] * off, e.tip[1] + e.dir[1] * off, e.tip[2] + e.dir[2] * off, onCls(deco, e.key), c, facing < -0.25, deco.order ? deco.order(e.f) : 0, e);
        } else if (e.kind === 'cross' || e.kind === 'mirror' || e.kind === 'crown') {
          const who = deco.port ? deco.port(e.key) : null;
          if (!who) continue;
          let ax, ay, az;
          if (e.kind === 'cross') { const src = e.top || e.rimC; ax = src[0] + e.dir[0] * 0.16; ay = src[1] + e.dir[1] * 0.16; az = src[2] + e.dir[2] * 0.16; }
          else if (e.kind === 'crown' && e.top) { ax = e.top[0]; ay = e.top[1]; az = e.top[2]; }
          else if (e.flare && e.bell) [ax, ay, az] = pastLip({ at: add(e.rimC, scale(e.dir, e.bell.len * e.rimR)), axis: e.dir, wide: e.bell.wide * e.rimR }, who.name);
          else { ax = e.rimC[0] + e.dir[0] * 0.2; ay = e.rimC[1] + e.dir[1] * 0.2; az = e.rimC[2] + e.dir[2] * 0.2; }
          if (!covered(ax, ay, az, p.id)) tell(null, e.key, who.name, ax, ay, az, onCls(deco, e.key), who.color || LABEL_BLACK, facing < -0.25, 0, e);
        } else if (e.kind !== 'port' && deco.cutNo && e.open > 0.6 && pose.byId && p.id === (deco.cutSide ? deco.cutSide(e.c) : p.id)) {
          // on the side of the rim that faces the eye (seen from the side, that is the middle of the gap)
          const rx = ex - e.rimC[0], ry = ey - e.rimC[1], rz = ez - e.rimC[2];
          const rl = Math.hypot(rx, ry, rz) || 1;
          const tx = rx / rl, ty = ry / rl, tz = rz / rl;
          const al = tx * e.dir[0] + ty * e.dir[1] + tz * e.dir[2];
          const ox = tx - e.dir[0] * al, oy = ty - e.dir[1] * al, oz = tz - e.dir[2] * al;
          const ol = Math.hypot(ox, oy, oz);
          const sc = ol > 1e-6 ? (0.85 * e.rimR) / ol : 0;
          const ax = e.rimC[0] + e.dir[0] * 0.085 + ox * sc;
          const ay = e.rimC[1] + e.dir[1] * 0.085 + oy * sc;
          const az = e.rimC[2] + e.dir[2] * 0.085 + oz * sc;
          if (covered(ax, ay, az, p.id)) continue;
          tell(null, e.key, deco.cutNo(e.c), ax, ay, az, chosen(deco, e.key) ? 'is-cut is-on' : 'is-cut', null, false, 0, e);
        }
      }
    }
    // (a shape that is cut says itself where its ends and its cuts have their names: page-body.js)
    for (const q of pose.marks?.(cam) ?? []) {
      if (q.number) { tell(q.x, q.key, deco.cutNo ? deco.cutNo(q.c) : '', ...q.at, chosen(deco, 'c' + q.c) ? 'is-cut is-on' : 'is-cut', null, false, 0, q.end); continue; }
      // (the corner of a crown has the sign of its order and no name, in the crown's color: cornerSigns)
      const by = deco.port ? deco.port(q.order ? q.end.key : q.key) : null, who = by && q.order ? { ...by, name: '', order: q.order } : by;
      if (who) tell(q.x, q.key, who.name, ...q.at, onCls(deco, q.end.key), who.color || LABEL_BLACK, false, who.order || 0, q.end);
    }
    const tubes = pose.tubes || [];
    for (let ti = 0; ti < tubes.length; ti++) {
      const t = tubes[ti];
      if (!t.mid) continue;
      for (let side = 0; side < 2; side++) {
        const e = side === 0 ? t.a : t.b, f = side === 0 ? t.nearA : t.nearB;
        const who = deco.port ? deco.port(e.key) : null;
        if (!who || !f) continue;
        const off = t.rho + 0.17;
        const pieceObj = pose.byId && pose.byId[e.piece];
        const portEnd = (pieceObj && pieceObj.ends && pieceObj.ends.find((q) => q.key === e.key)) || e;
        const hx = f.c[0] + f.nv[0] * off, hy = f.c[1] + f.nv[1] * off, hz = f.c[2] + f.nv[2] * off;
        if (covered(hx, hy, hz, -1)) continue;
        tell(null, e.key, who.name, hx, hy, hz, onCls(deco, e.key), who.color || LABEL_BLACK, false, 0, portEnd);
      }
      if (deco.cutNo && !covered(t.mid[0], t.mid[1], t.mid[2], -1, ti)) tell(null, 'w' + t.c, deco.cutNo(t.c), t.mid[0], t.mid[1], t.mid[2], 'is-cut', null, false);
    }
    const behind = shade && told.length ? hiddenBehind(shade.pos, shade.n, shade.tri, shade.m, cam.VP, points, CORNER_BEAD, shade.scratch || (shade.scratch = new Float32Array(3 * shade.n)), [(BEAD_SEEN * cam.P[0]) / cam.dist, (BEAD_SEEN * cam.P[5]) / cam.dist]) : null;
    for (let i = 0; i < told.length; i++) {
      const hid = unseen[i] || !!(behind && behind[i]);
      if (!sheet) { if (!hid) show(...told[i]); continue; }
      const on = onSheet(told[i], points[i], sheet, cam.VP), onWas = on && sheetWas && onSheet(told[i], points[i], sheetWas, smearVP ?? cam.VP);
      if (on) show(...Array.from({ length: 10 }, (_, k) => told[i][k]), on, sheet.left * (hid ? smoothstep(...SHEET_SEEN, sheet.way) : 1), onWas);
    }
    for (const [k, el] of labels) {
      if (!wantLabels.has(k)) {
        if (keepHidden) {
          if (el._c.vis !== false) { el._c.vis = false; el.style.visibility = 'hidden'; }
        } else {
          el.remove();
          labels.delete(k);
        }
      }
    }
  }

  function boxes(getRect) {
    const list = [];
    if (labels.size > 0) {
      const r = getRect();
      for (const [k, el] of labels) {
        const c = el._c;
        if (!wantLabels.has(k) || !c || c.vis === false || !c.end || !Number.isFinite(c.rawX + c.rawY)) continue;
        let left, top, right, bottom;
        const lb = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (lb && lb.width > 0 && lb.height > 0) {
          left = lb.left - r.left; top = lb.top - r.top; right = lb.right - r.left; bottom = lb.bottom - r.top;
        } else {
          const hw = (c.estW || 24) * 0.5, hh = (c.estH || 18) * 0.5;
          left = c.rawX - hw; top = c.rawY - hh; right = c.rawX + hw; bottom = c.rawY + hh;
        }
        list.push({ key: k, end: c.end, left, top, right, bottom, depth: Number.isFinite(c.depth) ? c.depth : 1e6, away: !!c.away });
      }
    }
    return list;
  }

  return {
    place, boxes, corners: cornersNow,
    look(eye, w, h, opening, opens = null, opened = null) { cam = eye; width = w; height = h; smearVP = opening; sheet = opens; sheetWas = opened; },
    info: () => ({ smeared: smearedMarks, longest: longestMark, min: MARK_SMEAR_MIN, size: MARK_SIZE, faintest: MARK_FAINTEST }),
  };
}
