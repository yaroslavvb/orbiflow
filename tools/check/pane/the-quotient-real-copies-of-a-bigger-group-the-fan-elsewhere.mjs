import { section, errors, ok, waitFrames, open, openBare, rest, settled, state, snap, diff, setRange } from '../harness.mjs';

// His pick of Sun 20 Dec 2026, of the six steps on the page "A pattern for famous orbifolds: your choices":
// "Implement fixes for quotient. … Choice 2, use hues for different pants. Choice 3. mirror can give different shade",
// and his word while it was made: "Some of these look quite bad, so make sure the ones which have holes in them. I
// think the whole quotient can basically be redone." The layer was redone (src/subtiling.js, src/kaleido.js): real
// copies of a bigger group wherever there is one, the fan elsewhere, and his two checks: "no ground showing through a
// fill, and a mirrored still equals itself". Here they are asked of the pixels; of the strands, on every surface of the
// catalogue, in test/subtiling.test.js. (The fan's line in the list was named Fan until his note of Tue 22 Dec 2026,
// 12:14: "rename the fan to Quotient." The layer is Quotient on every surface since, and its state's label says what
// the pieces are there.)
section('his pick of Sun 20 Dec 2026 ("Implement fixes for quotient … use hues for different pants … mirror can give different shade"; "make sure the ones which have holes in them"): the Quotient draws whole copies of a bigger group\'s piece wherever there is one, and the fan elsewhere, under one name in the list; no ground shows through a fill, on the hyperbolic plane, the flat one or the sphere; a mirrored still equals itself, the two shades changing places; each pair of pants has its hue, and the cuts are in ink', async () => {
  const err0 = errors.length;
  const desk = { viewport: { width: 1280, height: 800 }, colorScheme: 'light' };
  /**
   * What the still is made of, within the picture (the disc of the hyperbolic plane and of the sphere, short of its
   * rim; the whole pane of the flat plane): the share of each hue's light and deep, of the ink, of lines, and of
   * GROUND (the pale of the light theme); `band`: the ground in two rows a little above and below the middle; the
   * still against its mirror image in the upright line through its middle (lr) and in the level one (ud), as far
   * as `reach` of the picture: of the pairs of points that are both fills, how many show the two shades of one hue;
   * (with a `line` of the hyperbolic plane: the same against the still's image in that line, `inLine`, and
   * `inLineShade`, which asks the shades alone: an image may lie in another pair of pants, of another hue);
   * and how wide the lines are, in pixels of the still: `thin` between two fills of one hue, `cut` between two hues
   * (the middle one of all the crossings of a row or a column, and how many there were).
   */
  const look = (pg, reach = 0.95, line = null) => pg.evaluate(([reach, line]) => {
    const PAL = [[[0x4A, 0x89, 0xB8], [0x1F, 0x55, 0x80]], [[0x44, 0xA0, 0x8C], [0x1D, 0x6B, 0x5B]], [[0xD9, 0x94, 0x45], [0xA3, 0x5E, 0x18]], [[0xC4, 0x6B, 0x6B], [0x87, 0x3A, 0x3A]], [[0x88, 0x69, 0xB0], [0x54, 0x3A, 0x78]], [[0x7A, 0xA3, 0x6B], [0x48, 0x6C, 0x3B]]], INK = [0x17, 0x21, 0x2b];
    const sh = window.orbiflow.shot(), d = sh.data, w = sh.w, h = d.length / 4 / w, pv = window.orbiflow.paintView(), k = w / pv.W;
    const round = pv.kind !== 'E', cx = Math.round(pv.cx * k), cy = Math.round(pv.cy * k), R = round ? 0.95 * pv.Rpx * k : Infinity;
    const l1 = (i, c) => Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]);
    // (2 * hue + deep for a fill, 20 ink, 21 a line or the edge between two fills, 22 ground, -1 outside the picture)
    const kind = (x, y) => {
      if (x < 0 || y < 0 || x >= w || y >= h || (round && Math.hypot(x - cx, y - cy) > R)) return -1;
      const i = 4 * (y * w + x);
      if (d[i + 3] < 200) return -1;
      for (let q = 0; q < PAL.length; q++) { if (l1(i, PAL[q][0]) < 30) return 2 * q; if (l1(i, PAL[q][1]) < 30) return 2 * q + 1; }
      if (l1(i, INK) < 36) return 20;
      return 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2] > 200 ? 22 : 21;
    };
    const n = {};
    let all = 0;
    const span = round ? Math.floor(R) : Math.min(cx, w - 1 - cx, cy, h - 1 - cy) - 2, near = Math.floor(span * (round ? reach / 0.95 : 1));
    for (let y = -span; y <= span; y += 3) for (let x = -span; x <= span; x += 3) { const q = kind(cx + x, cy + y); if (q >= 0) { n[q] = (n[q] || 0) + 1; all++; } }
    const mirror = (lr) => {
      let both = 0, swap = 0;
      for (let y = -near; y <= near; y += 3) for (let x = 2; x <= near; x += 3) {
        if (round && Math.hypot(x, y) > near) continue;
        const a = lr ? kind(cx + x, cy + y) : kind(cx + y, cy + x), b = lr ? kind(cx - x, cy + y) : kind(cx + y, cy - x);
        if (a < 0 || a >= 20 || b < 0 || b >= 20) continue;
        both++;
        if ((a >> 1) === (b >> 1) && a !== b) swap++;
      }
      return both > 400 ? swap / both : -1;
    };
    // (a line as a row or a column crosses it: from one fill to another with nothing but line between, 14 px at most)
    const widths = { thin: [], cut: [] };
    for (const rows of [true, false]) for (let a = -near; a <= near; a += 7) {
      let last = -1, run = 0;
      for (let b = -near; b <= near; b++) {
        const q = rows ? kind(cx + b, cy + a) : kind(cx + a, cy + b);
        if (q >= 0 && q < 20) { if (last >= 0 && run > 0 && run <= 14 && q !== last) widths[(q >> 1) === (last >> 1) ? 'thin' : 'cut'].push(run); last = q; run = 0; } else if (q === 20 || q === 21) run++; else { last = -1; run = 0; }
      }
    }
    const mid = (list) => (list.length ? list.slice().sort((u, v) => u - v)[list.length >> 1] : 0);
    // the still against its image in a line of the hyperbolic plane (line: its normal n, <x, n> = 0 on it), in Poincare's disc
    const inner = (x, y) => { const q = kind(x, y); return q >= 0 && q < 20 && kind(x - 3, y) === q && kind(x + 3, y) === q && kind(x, y - 3) === q && kind(x, y + 3) === q ? q : -1; };
    let inLine = -1, inLineShade = -1;
    if (line && round) {
      const Rp = pv.Rpx * k;
      let both = 0, swap = 0, shade = 0;
      for (let y = -near; y <= near; y += 3) for (let x = -near; x <= near; x += 3) {
        if (Math.hypot(x, y) > near) continue;
        const u = x / Rp, v = -y / Rp, r2 = u * u + v * v, X = [2 * u / (1 - r2), 2 * v / (1 - r2), (1 + r2) / (1 - r2)];
        const side = X[0] * line[0] + X[1] * line[1] - X[2] * line[2];
        if (side <= 0) continue;                                           // (each pair once)
        const Y = [X[0] - 2 * side * line[0], X[1] - 2 * side * line[1], X[2] - 2 * side * line[2]], x2 = Math.round((Y[0] / (1 + Y[2])) * Rp), y2 = Math.round((-Y[1] / (1 + Y[2])) * Rp);
        if (Math.hypot(x2, y2) > near) continue;
        // (points well inside a piece, both of them: the image of a pixel is a pixel only to the nearest one, and
        // within two of a piece's side that says nothing)
        const a = inner(cx + x, cy + y), b = inner(cx + x2, cy + y2);
        if (a < 0 || a >= 20 || b < 0 || b >= 20) continue;
        both++;
        if ((a >> 1) === (b >> 1) && a !== b) swap++;
        if ((a & 1) !== (b & 1)) shade++;
      }
      inLine = both > 400 ? swap / both : -1;
      inLineShade = both > 400 ? shade / both : -1;
    }
    let bandAll = 0, bandGround = 0;
    for (const y of [-24, 24]) for (let x = -Math.round(0.35 * Math.min(span, 900)); x <= 0.35 * Math.min(span, 900); x += 2) { const q = kind(cx + x, cy + y); if (q < 0) continue; bandAll++; if (q === 22) bandGround++; }
    const share = (q) => (n[q] || 0) / Math.max(1, all), hues = [];
    for (let q = 0; q < 6; q++) if (share(2 * q) + share(2 * q + 1) > 0.004) hues.push({ hue: q, light: share(2 * q), deep: share(2 * q + 1) });
    return { hues, ink: share(20), line: share(21), ground: share(22), fills: hues.reduce((a, x) => a + x.light + x.deep, 0), lr: mirror(true), ud: mirror(false), inLine, inLineShade, band: bandAll ? bandGround / bandAll : -1, thin: mid(widths.thin), thins: widths.thin.length, cut: mid(widths.cut), cuts: widths.cut.length };
  }, [reach, line]);
  /**
   * A line of the layer on the hyperbolic plane, as the picture has it: of the lines of the tile nearest the middle
   * (the sides of a rigid surface's triangle, the lines across it, the sides of a famous shape's triangles), the one
   * that passes nearest the middle of the picture, by its normal in the picture's frame.
   */
  const lineOfLayer = (pg) => pg.evaluate(() => {
    const m = window.orbiflow.model(), sc = window.orbiflow.scene(), col = window.orbiflow.collar();
    if (!col || !col.byTile || !sc || !sc.tiles) return null;
    const mul = (A, B) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => A[3 * i] * B[j] + A[3 * i + 1] * B[3 + j] + A[3 * i + 2] * B[6 + j])), at = (T, q) => [T[0] * q[0] + T[1] * q[1] + T[2] * q[2], T[3] * q[0] + T[4] * q[1] + T[5] * q[2], T[6] * q[0] + T[7] * q[1] + T[8] * q[2]];
    let best = null;
    for (const t of sc.tiles) { if (!t || t.y < 0 || !m.geo.C[t.y]) continue; const T = t.Mc || mul(t.M, m.geo.C[t.y]); if (!best || T[8] < best.T[8]) best = { T, k: col.byPar && t.par ? t.y + col.byPar : t.y }; }
    let got = null;
    for (const ln of best && col[best.k] ? [...col[best.k]].filter((x) => x.look !== 'fill') : []) {
      const a = at(best.T, ln[0]), b = at(best.T, ln[ln.length - 1]), n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], -(a[0] * b[1] - a[1] * b[0])], len = Math.sqrt(n[0] * n[0] + n[1] * n[1] - n[2] * n[2]);
      if (len > 1e-9 && (!got || Math.abs(n[2] / len) < Math.abs(got[2]))) got = n.map((v) => v / len);
    }
    return got;
  });
  const lineName = (pg) => pg.evaluate(() => { const b = [...document.querySelectorAll('#print-menu .print-opt')].find((x) => x.dataset.print === 'quotient'); return b ? b.querySelector('.print-name').textContent.trim() + (b.hidden ? ' (hidden)' : '') : '(no line)'; });
  const go = async (pg, sig, more = '') => {
    await pg.evaluate((h) => { location.hash = h; }, `k=${sig}&print=quotient${more}`);
    await pg.waitForFunction((sig) => { const s = window.orbiflow.state(); return s.sig.replace(/∞/g, 'i').replace(/∗/g, '*').replace(/×/g, 'x') === sig && s.print === 'quotient' && !s.moving; }, sig, { timeout: 15000 }).catch(() => null);
    await rest(pg); await waitFrames(pg, 8);
    return state(pg);
  };
  // (the ground is told from the layer by being pale: the light theme, whatever the machine's own is. The tubes
  // below are the proof that it is seen: most of their picture is bare.)
  const light = async (pg) => { await pg.evaluate(() => window.orbiflow.theme('light')); await rest(pg); await waitFrames(pg, 8); return pg.evaluate(() => window.orbiflow.theme()); };
  const pct = (x) => (100 * x).toFixed(1) + ' %';
  const said = (s) => (s.subtiling ? `${s.subtiling.name}${s.subtiling.quotient ? ' of ' + s.subtiling.quotient : ''}, ${s.subtiling.tilesPerDomain} to a copy` : 'nothing');

  // ---- 632, the surface of his note ("the 632 view: I have holes"): the triangles of ∗632, and no ground
  const { ctx, page: P } = await openBare(desk, 'k=632&print=quotient');
  await rest(P); await waitFrames(P, 8);
  const theme0 = await light(P);
  const s0 = await state(P), k0 = await look(P), n0 = await lineName(P);
  ok(theme0 === 'light' && s0.print === 'quotient' && s0.subtiling && s0.subtiling.name === 'Quotient' && s0.subtiling.quotient === '∗632' && s0.subtiling.tilesPerDomain === 2 && s0.subtiling.exact && n0 === 'Quotient'
    && k0.ground < 0.004 && k0.hues.length === 1 && k0.hues[0].light > 0.4 && k0.hues[0].deep > 0.4 && k0.cuts === 0 && /(^|&)print=quotient(&|$)/.test(s0.address),
    '632, where he had holes ("the 632 view: I have holes"): the Quotient is the triangles of ∗632, two to a copy of the surface, in the light and the deep of one hue, and no ground shows anywhere in the picture',
    `(${said(s0)}; the line is named "${n0}"; ${k0.hues.length} hue: light ${pct(k0.hues[0] ? k0.hues[0].light : 0)}, deep ${pct(k0.hues[0] ? k0.hues[0].deep : 0)}, lines ${pct(k0.line + k0.ink)}, ground ${pct(k0.ground)}; ${s0.address})`);

  // ---- no ground through a fill: rigid surfaces, the fan, a cusp, flat ones, round ones
  // (with the marks put away, here and on the phone below: by day the line round a mark is as pale as the ground, since Mon 28 Dec 2026, and was read for a hole, 1.3 % of 237 in Klein's disc)
  {
    const rows = [], bad = [];
    // (group: '' where it is the fan, whose pieces are the flags of the hexagons and no group's)
    for (const [sig, group] of [['237', '∗237'], ['*237', '∗237'], ['23i', '∗23∞'], ['444', '∗238'], ['3333', ''], ['oooo', ''], ['2345', ''], ['oii', ''],
      ['*632', '∗632'], ['333', '∗632'], ['442', '∗442'], ['2222', '∗442'], ['*2222', '∗442'], ['o', '∗442'], ['xx', '∗442'],
      ['532', '∗532'], ['*432', '∗432'], ['332', '∗432'], ['22', '∗222'], ['222', '∗432'], ['1', '∗432']]) {
      const s = await go(P, sig, '&marks=0'), k = await look(P), nm = await lineName(P);
      const fine = s.subtiling && s.subtiling.name === 'Quotient' && s.subtiling.quotient === group && /the flags of/.test(s.subtiling.label) === !group && nm === 'Quotient' && k.ground < 0.004 && k.fills > 0.6 && k.hues.every((x) => x.light > 0.2 * (x.light + x.deep) && x.deep > 0.2 * (x.light + x.deep));
      rows.push(`${sig}: ${said(s)}, ground ${pct(k.ground)}`);
      if (!fine) bad.push(`${sig}: ${said(s)}, the line "${nm}", fills ${pct(k.fills)}, ground ${pct(k.ground)}`);
    }
    ok(!bad.length, 'no ground through a fill: on rigid surfaces (237, ∗237, 23∞, 444), on the fan (3333, oooo, 2345, a handle with two cusps), on flat surfaces and on round ones the picture is fills and the lines between them, each hue in its light and its deep; the list\'s line is named Quotient on all of them ("rename the fan to Quotient"), and the state\'s label says what the pieces are',
      bad.length ? bad.join(' | ') : `(${rows.join('; ')})`);
  }

  // ---- a tube and a frieze: the band along the line is whole (the plane beyond it is the surface's open end, bare)
  {
    const rows = [], bad = [];
    for (const [sig, n] of [['ff', 4], ['f*', 2], ['fx', 4], ['22f', 2], ['22i', 4], ['ii', 8]]) {
      const s = await go(P, sig), k = await look(P), nm = await lineName(P);
      const fine = s.subtiling && s.subtiling.name === 'Quotient' && s.subtiling.tilesPerDomain === n && nm === 'Quotient' && k.band >= 0 && k.band < 0.004 && k.ground > 0.3 && k.hues.length === 1 && k.hues[0].light > 0.03 && k.hues[0].deep > 0.03 && Math.abs(k.hues[0].light - k.hues[0].deep) < 0.25 * (k.hues[0].light + k.hues[0].deep);
      rows.push(`${sig}: ${said(s)}, ground in the band ${pct(Math.max(0, k.band))}, beyond it ${pct(k.ground)} of the picture`);
      if (!fine) bad.push(`${sig}: ${said(s)}, the line "${nm}", light ${pct(k.hues[0] ? k.hues[0].light : 0)}, deep ${pct(k.hues[0] ? k.hues[0].deep : 0)}, ground in the band ${pct(k.band)}, beyond it ${pct(k.ground)}`);
    }
    ok(!bad.length, 'a tube (ff, f∗, f×), the plane folded along one line (22f) and a frieze: half-strips between the mirror along the line and the mirrors across it, light and deep in equal parts, and no ground in the band they make (before, a strip of triangles with slivers of ground at each point of 22f); beyond the band is the surface\'s open end, bare, and seen as ground',
      bad.length ? bad.join(' | ') : `(${rows.join('; ')})`);
  }

  // ---- a mirrored still equals itself, the two shades changing places
  {
    const rows = [], bad = [];
    // (surfaces whose opening picture has a mirror of the layer upright or level through its middle; the fan of
    // 3333 too, whose two pairs of pants are each other's image there. On the hyperbolic plane as far as six
    // tenths of the disc: beyond, a piece is a few pixels, and a pixel's worth of the middle's place shows.)
    for (const [sig, axis] of [['2222', 'lr'], ['*2222', 'lr'], ['o', 'lr'], ['o', 'ud'], ['22i', 'lr'], ['22i', 'ud'], ['ff', 'ud'], ['f*', 'ud'], ['f*', 'lr'], ['fx', 'ud'], ['fx', 'lr'], ['22f', 'ud']]) {
      await go(P, sig);
      const k = await look(P, 0.6), got = k[axis];
      rows.push(`${sig} ${axis === 'lr' ? 'left to right' : 'upside down'}: ${pct(Math.max(0, got))}`);
      if (!(got > 0.97)) bad.push(`${sig} ${axis === 'lr' ? 'left to right' : 'upside down'}: ${got < 0 ? 'too few fills to say' : pct(got)}`);
    }
    // (a rigid surface of the hyperbolic plane opens with no mirror through the middle of its picture: there the
    // still is set against its image in a line of the layer itself, a side of its triangle or a line across it)
    for (const sig of ['237', '*237', '334', '444', '23i', '4*3']) {
      await go(P, sig);
      const line = await lineOfLayer(P), k = line ? await look(P, 0.6, line) : { inLine: -1 };
      rows.push(`${sig} in a line of its own: ${pct(Math.max(0, k.inLine))}`);
      if (!(k.inLine > 0.97)) bad.push(`${sig} in a line of its own: ${!line ? 'no line of the layer found' : k.inLine < 0 ? 'too few fills to say' : pct(k.inLine)}`);
    }
    ok(!bad.length, 'a mirrored still equals itself, the two shades changing places ("mirror can give different shade"): of the points that are fills in the still and in its mirror image, nearly all show the light where the image shows the deep of the same hue',
      bad.length ? bad.join(' | ') : `(${rows.join('; ')})`);
  }

  // ---- hues are the pairs of pants, the cuts are in ink; a rigid surface has one hue and no ink
  {
    await go(P, 'oooo');
    const a = await look(P);
    await go(P, '2222');
    const b = await look(P);
    await go(P, '237');
    const c = await look(P);
    // (a cut is the line between two hues, and bolder than the line between two pieces of one hue: 4 px to 1.6 at most)
    ok(a.hues.length >= 3 && a.cuts > 30 && a.cut >= a.thin + 1 && b.hues.length === 2 && Math.abs((b.hues[0].light + b.hues[0].deep) - (b.hues[1].light + b.hues[1].deep)) < 0.06 && b.cuts > 30 && b.cut >= b.thin + 1 && c.hues.length === 1 && c.cuts === 0,
      'a hue for each pair of pants ("use hues for different pants"), and the cuts between them in ink: oooo shows several hues and 2222 its two pairs of pants in equal parts, the line between two hues bolder than the line between two pieces of one; 237, which is one pair of pants with no cut, has one hue and no such line',
      `(oooo: ${a.hues.length} hues in the picture, a cut ${a.cut} px wide (${a.cuts} crossings), a line inside a pair of pants ${a.thin} px (${a.thins}); 2222: ${b.hues.map((x) => pct(x.light + x.deep)).join(' and ')}, a cut ${b.cut} px (${b.cuts}), a line ${b.thin} px (${b.thins}); 237: ${c.hues.length} hue, ${c.cuts} crossings from one hue to another)`);
  }

  // ---- a drag: one painter draws the layer moving and at rest, and letting go changes nothing
  {
    const rows = [], bad = [];
    for (const sig of ['632', '2222', '3333', '532']) {
      await go(P, sig);
      const box = await P.locator('#c2').boundingBox(), x0 = box.x + box.width * 0.4, y0 = box.y + box.height * 0.5, going = [];
      await P.mouse.move(x0, y0); await P.mouse.down();
      for (let i = 1; i <= 10; i++) { await P.mouse.move(x0 + 13 * i, y0 + 6 * i); await P.waitForTimeout(30); if (i % 3 === 0) going.push(await P.evaluate(() => { const s = window.orbiflow.state(); return { moving: s.moving, pane: s.pane }; })); }
      await P.waitForTimeout(300); await waitFrames(P, 3);
      await snap(P, 'held');
      const held = await look(P);
      await P.mouse.up(); await rest(P); await waitFrames(P, 6);
      await snap(P, 'let');
      const change = await diff(P, 'held', 'let'), s = await state(P);
      rows.push(`${sig}: ${going.filter((g) => g.moving).length} of ${going.length} looks caught it moving, the folding painter in ${going.filter((g) => g.pane).length}; ${pct(change)} of the pixels differ once let go; ground while held ${pct(held.ground)}`);
      if (!(going.some((g) => g.moving) && going.every((g) => !g.pane) && !s.pane && change < 0.003 && held.ground < 0.004)) bad.push(rows[rows.length - 1]);
    }
    ok(!bad.length, 'a drag of the picture: the painter of the still draws the layer on its way too, on the flat plane as on the hyperbolic one and the sphere (the folding painter would draw its lines as wide as they are in the cell\'s own picture), no ground shows while the hand is down, and letting go changes nothing',
      bad.length ? bad.join(' | ') : `(${rows.join('; ')})`);
  }
  // ---- the fifth step: at a famous shape the surface is made of a mirror group's own triangles
  {
    const rows = [], bad = [];
    const BOLZA = 'k=oo&p=aAc.cbB&c=3.057141838962_0_1_o0/3.057141838962_0_2_o1/4.896904895356_0_0', KLEIN = 'k=ooo&p=adC.beA.cfB.def&c=3.93594624883_0.375_1_o0/3.93594624883_0.375_2_o1/3.93594624883_0.375_3_o2/3.93594624883_0.375_0/3.93594624883_0.375_0/3.93594624883_0.375_0';
    const at = async (hash, sig) => {
      await P.evaluate((h) => { location.hash = h + '&print=quotient'; }, hash);
      await P.waitForFunction(([sig, len]) => { const st = window.orbiflow.state(); return st.sig === sig && st.print === 'quotient' && !st.moving && st.cuts.length > 0 && Math.abs(window.orbiflow.model().st.cuts[1].len - len) < 1e-4; }, [sig, Number(/c=([0-9.]+)_/.exec(hash)[1])], { timeout: 15000 }).catch(() => null);
      await rest(P); await waitFrames(P, 8);
      return state(P);
    };
    const written = {};
    for (const [name, sig, hash, sign, n] of [['Bolza’s surface', 'oo', BOLZA, '∗238', 96], ['Klein’s surface', 'ooo', KLEIN, '∗237', 336]]) {
      const s1 = await at(hash, sig), k = await look(P), nm = await lineName(P), line = await lineOfLayer(P), mir = line ? await look(P, 0.6, line) : { inLineShade: -1 };
      written[sig] = s1.address;
      const fine = s1.subtiling && s1.subtiling.name === 'Quotient' && s1.subtiling.quotient === sign && s1.subtiling.tilesPerDomain === n && s1.subtiling.label === `Quotient: ${n} triangles of ${sign}, at ${name}` && nm === 'Quotient'
        && k.ground < 0.004 && k.fills > 0.6 && k.hues.length >= 2 && k.cuts > 20 && mir.inLineShade > 0.97;
      rows.push(`${sig}: ${s1.subtiling ? s1.subtiling.label : 'nothing'}; ${k.hues.length} hues, ground ${pct(k.ground)}; mirrored in a line of its own ${pct(Math.max(0, mir.inLineShade))} change shade`);
      if (!fine) bad.push(`${sig} at ${hash}: ${s1.subtiling ? s1.subtiling.label : 'nothing'}, the line "${nm}", fills ${pct(k.fills)}, ${k.hues.length} hues, ground ${pct(k.ground)}, ${k.cuts} crossings of a cut, mirrored ${pct(mir.inLineShade)}`);
    }
    // (off the shape: one Length a little longer, and the surface is cut into the fan again; and the address the
    // page wrote for Bolza's surface, with its lengths to five places, opens the triangles again)
    const off = await at(BOLZA.replace('c=3.057141838962', 'c=3.2'), 'oo'), offName = await lineName(P), offLook = await look(P);
    const back = await at(written.oo.replace(/&print=quotient.*$/, ''), 'oo');
    ok(!bad.length && off.subtiling && !off.subtiling.quotient && !off.subtiling.exact && offName === 'Quotient' && offLook.ground < 0.004 && back.subtiling && back.subtiling.quotient === '∗238' && /c=3\.05714_0_1_o0\/3\.05714_0_2_o1\/4\.8969_0_0/.test(written.oo),
      'at a famous shape the surface is made of a mirror group\'s own triangles ("Famous shapes become places a surface can go to"): oo at Bolza\'s surface shows 96 triangles of ∗238 and ooo at Klein\'s 336 of ∗237, in the hues of their pairs of pants with the cuts in ink, no ground, and each still its own image in a line of the triangles with the shades changed; with one Length a little longer it is the fan again, and the address the page writes for the shape opens the triangles again',
      bad.length ? bad.join(' | ') : `(${rows.join('; ')}; off the shape: ${said(off)}, the line "${offName}", ground ${pct(offLook.ground)}; the page wrote ${written.oo}, which opens ${said(back)})`);
  }
  await ctx.close();

  // ---- a slider: the pieces stay whole; a flat surface's triangles are carried along and are then no group's
  {
    // (a slider is in the card of a cut: one is made first, round two points; then each slider is set to a share of its own run)
    const cutRound = async (pg, a, b) => { await pg.evaluate(([a, b]) => { window.orbiflow.choose({ f: a }); window.orbiflow.choose({ f: b }); window.orbiflow.cut(); }, [a, b]); await rest(pg); await pg.evaluate(() => window.orbiflow.choose(null)); await waitFrames(pg, 3); };
    const slide = async (pg, i, share) => { const v = await pg.evaluate(([i, share]) => { const el = document.querySelectorAll('.card input[type=range]')[i]; return Number(el.min) + share * (Number(el.max) - Number(el.min)); }, [i, share]); await setRange(pg, i, v); await settled(pg); await waitFrames(pg, 4); return v; };
    const { ctx: sc, page: S } = await open(desk, 'k=2345&print=quotient', true);
    await rest(S); await waitFrames(S, 6);
    await light(S);
    await cutRound(S, 0, 3);
    await slide(S, 0, 0.7); await slide(S, 1, 0.8);
    const s1 = await state(S), k1 = await look(S);
    await S.evaluate(() => { location.hash = 'k=2222&print=quotient'; }); await S.waitForFunction(() => window.orbiflow.state().sig === '2222' && !window.orbiflow.state().moving, null, { timeout: 15000 }).catch(() => null); await rest(S); await waitFrames(S, 6);
    const s2 = await state(S);
    await cutRound(S, 0, 1);
    await slide(S, 0, 0.75);
    const s3 = await state(S), k3 = await look(S), n3 = await lineName(S);
    ok(s1.subtiling && !s1.subtiling.quotient && !s1.subtiling.exact && k1.ground < 0.004 && k1.hues.length === 2 && s2.subtiling && s2.subtiling.exact && s3.subtiling && s3.subtiling.name === 'Quotient' && !s3.subtiling.exact && /stretched/.test(s3.subtiling.label) && s3.subtiling.tilesPerDomain === s2.subtiling.tilesPerDomain && n3 === 'Quotient' && k3.ground < 0.004 && k3.hues.length === 2,
      'under a slider no ground comes through: the fan of 2345 with a longer and a twisted cut; and 2222 at another Length keeps its sixteen triangles, carried along with the surface, which the page\'s state then calls stretched and no longer a group\'s',
      `(2345, its cut at ${s1.cuts[0] ? s1.cuts[0].len + ', twisted ' + s1.cuts[0].tw : 'no cut'}: ${said(s1)}, ${k1.hues.length} hues, ground ${pct(k1.ground)}; 2222 as it opens: ${said(s2)}; at the Length ${s3.cuts[0] ? s3.cuts[0].len : '?'}: ${s3.subtiling ? s3.subtiling.label : 'nothing'}, the line "${n3}", ${k3.hues.length} hues, ground ${pct(k3.ground)})`);
    await sc.close();
  }

  // ---- a phone, and Klein's disc: the same picture of the same pieces
  {
    const { ctx: pc, page: F } = await openBare({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light' }, 'k=632&print=quotient&marks=0');
    await rest(F); await waitFrames(F, 8);
    await light(F);
    const f0 = await look(F), fn0 = await lineName(F);
    await go(F, '3333', '&marks=0');
    const f1 = await look(F), fn1 = await lineName(F);
    await go(F, '237', '&chart=klein&marks=0');
    const f2 = await look(F, 0.9), fs2 = await state(F);
    ok(f0.ground < 0.004 && f0.fills > 0.85 && fn0 === 'Quotient' && f1.ground < 0.004 && f1.hues.length === 2 && fn1 === 'Quotient' && fs2.chart === 'klein' && f2.ground < 0.004 && f2.fills > 0.6,
      'on a phone the same: 632 with no ground, 3333 the fan in two hues, both under the name Quotient; and in Klein\'s disc, where the triangles of 237 have straight sides, no ground either',
      `(632: fills ${pct(f0.fills)}, ground ${pct(f0.ground)}, "${fn0}"; 3333: ${f1.hues.length} hues, ground ${pct(f1.ground)}, "${fn1}"; 237 in ${fs2.chart}: fills ${pct(f2.fills)}, ground ${pct(f2.ground)})`);
    await pc.close();
  }
  ok(errors.length === err0, 'the page logged no error through any of it', errors.slice(err0, err0 + 3).join(' | '));
});
