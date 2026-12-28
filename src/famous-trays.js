// famous-trays.js — how the catalogue is laid out: how wide a symbol is, how many show on a closed bag, and the trays
// of an open one. Numbers alone.

// --------------------------------------------------------------------------------------------- measures of a symbol
/**
 * How wide a symbol is, in digits: ∞ and ○ are wide, a comma, a bar and a rosette's dot narrow. (A key is a square, and its symbol
 * is set as large as its width lets it be: widthClass says how.)
 */
export function sigWidth(sig) {
  let w = 0;
  for (const ch of String(sig)) w += ch === '∞' ? 1.55 : ch === '○' ? 1.4 : ch === ',' || ch === '|' ? 0.5 : ch === '•' ? 0.6 : ch === '∗' || ch === '*' ? 0.9 : ch === 'c' ? 0.85 : ch === 'f' ? 0.7 : 1;
  return Math.round(w * 100) / 100;
}
/** The class of a symbol's width, 3 (three digits or fewer: the largest letters) to 8 (the smallest). */
export const widthClass = (sig) => Math.max(3, Math.min(8, Math.ceil(sigWidth(sig) - 0.05)));

/** A bag shows a symbol no wider than this while it has narrower ones to show. */
export const PEEK_WIDE = 5.6;
/**
 * The few groups a bag shows of its kind (`cat`, a kind of the tree): at most `max`, as evenly from its families
 * as they come, each family's first ones, in the list's order; a wide symbol is left for the narrower ones. Each
 * is { entry, k }: k is its family's place among the kind's families.
 */
/**
 * A group that takes another's place among the few a bag shows, by their ids: the one left out, and the one shown
 * where it stood. His note of Sat 5 Dec 2026: "in the catalog, top-level selector, O ... should be one of the eight
 * groups that I can choose from ... the star six three two, replace that with O". The one left out is in the bag as
 * before: the bag's sign opens it.
 */
export const PEEK_SWAP = { 'wp-star-632': 'wp-o' };
/** What a bag shows by the rule alone, before any group takes another's place (peekOf). */
export function peekPlain(cat, max = 8) {
  const fams = cat.subs.map((s, k) => ({ k, fit: s.entries.filter((e) => sigWidth(e.sig) <= PEEK_WIDE), rest: s.entries.filter((e) => sigWidth(e.sig) > PEEK_WIDE), take: 0 }));
  const share = Math.ceil(max / Math.max(1, fams.length));
  let left = max;
  for (const f of fams) { f.take = Math.min(share, f.fit.length, left); left -= f.take; }
  // (a family that had fewer than its share leaves room: the others fill it, in order; then the wide ones)
  for (const f of fams) { const more = Math.min(left, f.fit.length - f.take); f.take += more; left -= more; }
  const out = fams.flatMap((f) => f.fit.slice(0, f.take).map((entry) => ({ entry, k: f.k })));
  for (const f of fams) { for (const entry of f.rest) { if (left <= 0) break; out.push({ entry, k: f.k }); left--; } }
  return out;
}
/** The few groups a bag shows: the rule's (peekPlain), with the groups of PEEK_SWAP in the places of those they stand for. */
export function peekOf(cat, max = 8) {
  const out = peekPlain(cat, max);
  for (const [gone, shown] of Object.entries(PEEK_SWAP)) {
    const at = out.findIndex((o) => o.entry.id === gone);
    if (at < 0 || out.some((o) => o.entry.id === shown)) continue;
    cat.subs.some((s, k) => { const entry = s.entries.find((e) => e.id === shown); if (entry) out[at] = { entry, k }; return !!entry; });
  }
  return out;
}
/** Whether a bag has more groups than it shows: only then does its sign open it. */
export const hasMore = (cat, max = 8) => cat.n > peekOf(cat, max).length;

/**
 * Where a bag's symbols stand: the bag is three by three, its sign in the middle (cell 4), and n symbols take these
 * of the eight cells round it, so that what is left empty is left evenly.
 */
export const CELLS = {
  0: [], 1: [1], 2: [3, 5], 3: [1, 6, 8], 4: [0, 2, 6, 8], 5: [0, 1, 2, 6, 8], 6: [0, 1, 2, 6, 7, 8], 7: [0, 1, 2, 3, 5, 6, 8], 8: [0, 1, 2, 3, 5, 6, 7, 8],
};

/** The gap between two bags, px (page.css has the same number). */
export const GAP = { bag: 12 };
/**
 * How n bags stand in rows of `cols` at most: as few rows as hold them, as even as they can be, a longer one first.
 * Eight in rows of four are 4 and 4 (the spheres and the three flat kinds over the four hyperbolic ones); seven
 * were 4 and 3, and in rows of two, 2, 2, 2 and 1.
 */
export function rowsOf(n, cols) {
  if (!(n > 0) || !(cols > 0)) return [];
  const rows = Math.ceil(n / cols), base = Math.floor(n / rows), extra = n % rows;
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0));
}
/**
 * The measures of the bags' board in a room of w by h px: { cols, rows, lines, bagW, bagH, mini }. Two bags a row on
 * a phone held upright, four where the room is wide, each row in the middle of the board (lines: how many bags a
 * row has); a bag is as tall as the room lets it be, between BAG_MIN and BAG_MAX px. A symbol in a bag is a key of
 * its own, a third of what the bag's edge and gaps leave: 30 px tall in the lowest bag, 47 in the tallest. (A room
 * too low for bags of BAG_MIN scrolls.)
 */
export const BAG_MIN = 118, BAG_MAX = 168;
export function bagLayout(w, h, n = 8) {
  const cols = w >= 540 ? 4 : 2;
  const lines = rowsOf(n, cols), rows = Math.max(1, lines.length);
  const bagW = Math.floor((w - GAP.bag * (cols - 1)) / cols);
  const bagH = Math.max(BAG_MIN, Math.min(BAG_MAX, Math.floor((h - GAP.bag * (rows - 1)) / rows)));
  return { cols, rows, lines, bagW, bagH, mini: Math.round(Math.max(10.5, Math.min(15, bagW * 0.078)) * 10) / 10 };
}

// ------------------------------------------------------------------------------------------- the trays of an open bag
/**
 * How an open bag sorts its groups: for a kind, its trays in order, each { id, sign, says, lines, at }.
 *   sign   the tray's own picture (SIGNS);   says  its name, for a screen reader only;
 *   lines  one line of keys or two, each a list of entry ids, null where a place is left empty so that a key
 *          stands over the one it belongs with. In a tray of two lines the upper one holds the groups with a
 *          mirror, the lower one those without, and a group stands over its own subgroup where the list has both
 *          (∗532 over 532; 3∗4 over 433; ∗|∗|∗ over fff, which is two of it);
 *   at     for a tray of one line: 'top' where its groups have mirrors, 'bottom' where they have none. Beside a
 *          tray of two lines it keeps its own height, and stands level with that one's upper line or its lower.
 *
 * The spheres are sorted by their solid: the icosahedron's, the cube's, the tetrahedron's three (3∗2, the
 * pyritohedral one, has the tetrahedron's rotations), the prisms' and antiprisms' (∗22N, 2∗N, 22N), and the three
 * that need no solid (one mirror, the antipodal map, nothing).
 * The rosettes by their turn, from none to a sixth: on each tray the one with mirrors over the one without.
 * The friezes by their turn as well: the four with none (∗∞∞ over ∞∞, ∞∗ over ∞×), the three with a half turn
 * (∗22∞ over 22∞, and 2∗∞), under the marks the rosettes and the wallpapers have for those turns, the comma and
 * the lens. Their bag shows all seven and opens all the same, since his note of Sun 6 Dec 2026, 06:56; until his
 * note of 22:03 that day ("the two groups, they have the same icon. Maybe create better icons") its two trays were
 * made up from the list's families by traysOf, and both stood under the plain sign of dots. (Tried and left: the
 * friezes' two rails with the mark between them. The mark is then seven tenths as large and the rails are ink that
 * both signs share: of the ink of the two signs 17 % was on one alone, where it is 30 % for the plain comma and
 * lens, and at a tray's size the two were slow to tell apart.)
 * The wallpapers by their highest turn, a sixth, a quarter, a third, a half, none: the crystallographers' marks.
 * The hyperbolic triangles by the tiling by regular polygons they belong to: ∗237 and its rotations ({7,3});
 * ∗238, with 3∗4 in it at index 2, and their rotations 238 and 433 ({8,3}); ∗239, 2 3 13, 2 3 30, each alone; ∗245
 * (written twice in the list), its rotations, and ∗552 in it at index 2 ({5,4}); ∗642 with 4∗3 and 2∗32 in it at
 * index 2 and ∗3333 at index 8 ({6,4}). (n∗m is in ∗n(2m)2 at index 2: the mirror through its cone point and its
 * corner halves it.) Two trays have a guest of another tiling, ∗335 with its rotations and 337, and are called by
 * the turns that all of theirs have.
 * The cusped ones: one cusp and two cone points (the Hecke groups 2 q ∞, with ∗23∞ over 23∞); more cusps (∗∞∞∞
 * over ∞∞∞); and the roomier ones, a pillow or a handle with a cusp, each under its own crown.
 * The funnels by what else the surface has: nothing, or mirrors (∗|∗|∗ over fff), cusps, cone points, handles.
 * The closed surfaces: handles alone; pillows (∗22222 over 22222); a handle with cone points, and over it the torus with
 * two mirrors and, beside it, the Klein bottle with two (∗∗××); and those with a mirror or a crosscap (333∗ over 333×).
 * A kind this table does not know, and any group it leaves out, is handled by traysOf.
 */
export const BOARDS = {
  spherical: [
    { id: 'icosahedron', sign: 'icosa', says: 'The icosahedron and the dodecahedron', lines: [['star-532'], ['532']] },
    { id: 'cube', sign: 'cube', says: 'The cube and the octahedron', lines: [['star-432'], ['432']] },
    { id: 'tetrahedron', sign: 'tetra', says: 'The tetrahedron', lines: [['star-332', '3-star-2'], ['332', null]] },
    { id: 'prisms', sign: 'prism', says: 'Prisms', lines: [['star-222', 'star-223', 'star-226'], ['222', '223', '226']] },
    { id: 'antiprisms', sign: 'antiprism', says: 'Antiprisms and rotoreflections', lines: [['2-star-2', '2-star-3'], ['2x', '3x']] },
    { id: 'pentagonal', sign: 'prism5', says: 'The pentagonal prism', lines: [['star-225'], ['225']] },
    { id: 'plain', sign: 'ball', says: 'One axis or none', lines: [['star-hemi', '2-star', 'star-22', 'star-33'], ['cross-rp2', 'trivial-1', '22', '33']] },
  ],
  rosettes: [
    { id: 'one', sign: 'turn1', says: 'No turn', lines: [['rosette-star-1'], ['rosette-1']] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['rosette-star-2'], ['rosette-2']] },
    { id: 'third', sign: 'turn3', says: 'A third of a turn', lines: [['rosette-star-3'], ['rosette-3']] },
    { id: 'quarter', sign: 'turn4', says: 'A quarter turn', lines: [['rosette-star-4'], ['rosette-4']] },
    { id: 'fifth', sign: 'turn5', says: 'A fifth of a turn', lines: [['rosette-star-5'], ['rosette-5']] },
    { id: 'sixth', sign: 'turn6', says: 'A sixth of a turn', lines: [['rosette-star-6'], ['rosette-6']] },
    { id: 'seventh', sign: 'turn7', says: 'A seventh of a turn', lines: [['rosette-star-7'], ['rosette-7']] },
    { id: 'eighth', sign: 'turn8', says: 'An eighth of a turn', lines: [['rosette-star-8'], ['rosette-8']] },
  ],
  friezes: [
    { id: 'none', sign: 'turn1', says: 'No turn', lines: [['frieze-star-ii', 'frieze-istar'], ['frieze-ii', 'frieze-ix']] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['frieze-star-22i', 'frieze-2stari'], ['frieze-22i', null]] },
  ],
  wallpapers: [
    { id: 'sixth', sign: 'turn6', says: 'A sixth of a turn', lines: [['wp-star-632'], ['wp-632']] },
    { id: 'quarter', sign: 'turn4', says: 'A quarter turn', lines: [['wp-star-442', 'wp-4star2'], ['wp-442', null]] },
    { id: 'third', sign: 'turn3', says: 'A third of a turn', lines: [['wp-star-333', 'wp-3star3'], ['wp-333', null]] },
    { id: 'half', sign: 'turn2', says: 'A half turn', lines: [['wp-star-2222', 'wp-2star22', 'wp-22star'], ['wp-2222', 'wp-22x', null]] },
    { id: 'none', sign: 'turn1', says: 'No turn', lines: [['wp-star-star', 'wp-star-cross'], ['wp-o', 'wp-xx']] },
  ],
  'hyperbolic-triangles': [
    { id: 'hexagons', sign: 'gon6x', says: 'Hexagons, four at a corner', lines: [['star-642', '4-star-3', '2-star-32', 'star-3333'], ['642', null, null, null]] },
    { id: 'heptagons', sign: 'gon7', says: 'Heptagons, three at a corner', lines: [['star-237'], ['237']] },
    { id: 'octagons', sign: 'gon8', says: 'Octagons, three at a corner', lines: [['star-238', 'star-238c', 'star-248', 'star-288'], ['238', null, '248', '288']] },
    { id: 'thirty', sign: 'gon30', says: 'Polygons of 30 sides, three at a corner', lines: [['2-3-30']], at: 'bottom' },
    { id: 'pentagons', sign: 'gon5x', says: 'A fifth of a turn', lines: [['star-245', 'star-335', 'star-552'], ['245', '335', '552']] },
    { id: 'quartets', sign: 'gon43', says: 'A third of a turn, with a quarter or a seventh', lines: [['star-433', '3-star-4'], ['433', '337']] },
  ],
  'modular-cusped': [
    { id: 'hecke', sign: 'modular', says: 'Two turns and a cusp', lines: [['star-23i', null, null, null], ['23i', '24i', '25i', '26i']] },
    { id: 'cusps', sign: 'ideal', says: 'Cusps and mirrors', lines: [['star-iii', null], ['iii', 'iiii']] },
    { id: 'congruence', sign: 'triangle', says: 'Modular subgroups with cone points', lines: [['33i', '2ii', '3ii']], at: 'bottom' },
    { id: 'roomy', sign: 'pillow', says: 'A pillow with cusps, or with a crown that reaches infinity', lines: [['22stari', '333stari'], ['222i', '22ii']] },
    { id: 'handles', sign: 'horn', says: 'A handle with cusps, or with a crown that reaches infinity', lines: [['ostari', null, null], ['oi', 'oii', 'oiii']] },
  ],
  'funnels-schottky': [
    { id: 'funnels', sign: 'flare', says: 'Funnels and mirrors', lines: [['star-star-star', 'star-bar-3', null], ['ff', 'fff', 'ffff']] },
    { id: 'cusps', sign: 'flarecusp', says: 'Funnels and cusps', lines: [['ffi', 'fii']], at: 'bottom' },
    { id: 'cones', sign: 'flarecone', says: 'Cone points and a funnel', lines: [['2fstar', null, null], ['22f', '23f', '222f']] },
    { id: 'handles', sign: 'flarehandle', says: 'Handles and a funnel', lines: [['of', 'off', 'oof']], at: 'bottom' },
  ],
  'surfaces-moduli': [
    { id: 'handles', sign: 'torus2', says: 'Handles and nothing else', lines: [['oo', 'ooo', 'oooo', 'ooooooo']], at: 'bottom' },
    { id: 'pillow3', sign: 'pillow', says: 'Four cones of order 3 on a sphere', lines: [['3333']], at: 'bottom' },
    { id: 'quads', sign: 'quad', says: 'Quadrilaterals and four-cone pillows', lines: [['star-2223', 'star-2225', 'star-2233'], ['2223', '2225', '2233']] },
    { id: 'polygons', sign: 'poly6', says: 'Five or six corners', lines: [['star-22222', 'star-222222'], ['22222', '222222']] },
    { id: 'coned', sign: 'toruscone', says: 'Two mirrors, or a handle with cone points', lines: [['o-star-star', 'star-star-xx', null], ['o2', 'o22', 'o33']] },
    { id: 'crossed', sign: 'crosscap', says: 'Mirrors and crosscaps', lines: [['star-22-star', '23-star'], ['23x', 'xxx']] },
  ],
};
/** A line of keys in a tray that traysOf makes up by itself is no longer than this. */
export const TRAY_WIDE = 4;
/**
 * The trays of a kind of the tree: BOARDS', each with its keys as entries ({ ...tray, lines: [[entry|null]], cols,
 * n }), a place left empty where the list has no such group any more. Whatever the table leaves out (the list has
 * grown, or the kind is new) follows on trays of its own, a family of the list on each, under the plain sign.
 */
export function traysOf(cat) {
  const byId = new Map(cat.entries.map((e) => [e.id, e])), used = new Set();
  const made = (BOARDS[cat.id] || []).map((t) => {
    const lines = t.lines.map((l) => l.map((id) => { const e = id && !used.has(id) ? byId.get(id) || null : null; if (e) used.add(id); return e; })).filter((l) => l.some(Boolean));
    return { id: t.id, sign: t.sign, says: t.says, at: t.at || 'bottom', lines };
  }).filter((t) => t.lines.length);
  for (const s of cat.subs) {
    const rest = s.entries.filter((e) => !used.has(e.id));
    if (!rest.length) continue;
    const lines = [];
    for (let i = 0; i < rest.length; i += TRAY_WIDE) lines.push(rest.slice(i, i + TRAY_WIDE));
    made.push({ id: 'more-' + s.id, sign: 'dots', says: s.title, at: 'bottom', lines });
  }
  return made.map((t) => ({ ...t, cols: Math.max(...t.lines.map((l) => l.length)), n: t.lines.flat().filter(Boolean).length }));
}

/** The measures of a tray, px (page.css has the same numbers): the gap between two keys, the tray's own edge at
 * each side and at its foot, the room over its keys (its sign stands there, and `lift` of it above the tray), the
 * gap between two trays, and the smallest and the largest a key is. */
export const TRAY = { gap: 6, pad: 9, head: 28, lift: 18, foot: 9, between: 10, min: 44, max: 68 };
const TRAY_SIGNED = TRAY;
/** A tray of the short book has no sign of its own (his word, Mon 21 Dec 2026: "Just grouping into colored groups is
 *  enough, don't need an icon in the title for each subgroup"): nothing over its keys but its own edge. */
export const TRAY_PLAIN = { ...TRAY, head: TRAY.pad, lift: 0 };
/**
 * How the trays of an open bag are laid in a room of w by h px: { key, rows: [{ trays: [index], lines }], fits }.
 * The trays keep their order and are cut into rows; of all the ways to cut them, the one that lets a key be largest
 * (TRAY.max at most) is taken, of two as good the one whose rows are nearer one width, then the one of fewer rows.
 * A row is as many lines of keys tall as its tallest tray. Where no way lets a key be TRAY.min, the keys are that,
 * the rows are the fewest that the width takes at that size, and the board scrolls (fits: false).
 */
export function trayLayout(w, h, trays, TRAY = TRAY_SIGNED) {
  const n = trays.length;
  if (!n) return { key: TRAY.max, rows: [], fits: true };
  const wideOf = (row, key) => row.reduce((a, i) => a + trays[i].cols * key + (trays[i].cols - 1) * TRAY.gap + 2 * TRAY.pad, 0) + TRAY.between * (row.length - 1);
  let best = null;
  for (let cut = 0; cut < 1 << (n - 1); cut++) {
    const rows = [[0]];
    for (let i = 1; i < n; i++) { if (cut & (1 << (i - 1))) rows.push([i]); else rows[rows.length - 1].push(i); }
    const lines = rows.map((row) => Math.max(...row.map((i) => trays[i].lines.length)));
    const byW = Math.min(...rows.map((row) => (w - wideOf(row, 0)) / row.reduce((a, i) => a + trays[i].cols, 0)));
    const fixedH = rows.reduce((a, _, r) => a + TRAY.lift + TRAY.head + (lines[r] - 1) * TRAY.gap + TRAY.foot, 0) + TRAY.between * (rows.length - 1);
    const byH = (h - fixedH) / lines.reduce((a, l) => a + l, 0);
    const key = Math.floor(Math.min(byW, byH, TRAY.max));
    const widths = rows.map((row) => wideOf(row, Math.max(TRAY.min, key)));
    const cand = { key, wide: byW >= TRAY.min, rows: rows.map((row, r) => ({ trays: row, lines: lines[r] })), ragged: Math.max(...widths) - Math.min(...widths), n: rows.length };
    const better = (a, b) => (a.key !== b.key ? a.key > b.key : a.ragged !== b.ragged ? a.ragged < b.ragged : a.n < b.n);
    const betterW = (a, b) => (a.wide !== b.wide ? a.wide : a.n !== b.n ? a.n < b.n : a.ragged < b.ragged);
    if (!best) best = { fit: cand, wide: cand };
    else { if (better(cand, best.fit)) best.fit = cand; if (betterW(cand, best.wide)) best.wide = cand; }
  }
  if (best.fit.key >= TRAY.min) return { key: best.fit.key, rows: best.fit.rows, fits: true };
  return { key: TRAY.min, rows: best.wide.rows, fits: false };
}
