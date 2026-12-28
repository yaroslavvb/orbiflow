// ---- Edges that neither ink has ("Time + Color" with a time reversal, the Jets), read off the Jets' own picture.
//
// His report of Sun 27 Dec 2026, on a strip whose two mirrors turn time round: "I can clearly see the boundary between forward and backward flows, it looks unnatural". Nothing had seen it. The
// check of cuts (turn-seam.mjs) looks along the walls, and this boundary stood wherever the neighbourhoods of the two inks were alike: there one plume ended and another began, along a line that neither of them had.
//
// So here a picture is set beside the two that it is made of, the same moment with the one ink alone and with the other alone. Where it changes more from a place to the next than either of these does
// anywhere near, it has an edge of its own.

/** A step is told over so many of the picture's pixels, and looked for so far round about in the other two. */
const OVER = 2, ROUND = 3;
/** A step that nobody overlooks, of 255. */
const SEEN = 15;

/**
 * How much of the edges of the picture `both` is an edge of neither `own` nor `film`: each w by h pixels of three numbers, 0 to 255.
 *   seen    of ten thousand places, on how many the picture has a step of its own that nobody overlooks
 *   part    the steps of its own, as a part of all its steps
 *   meet    the part of the picture that has both inks
 *   worst   where the longest stretch of such places is: [x, y], in pixels of the picture
 */
export function ownEdges(both, own, film, w, h) {
  const step = (A, x, y) => { const o = 3 * (y * w + x), r = o + 3 * OVER, d = o + 3 * w * OVER; let most = 0; for (let c = 0; c < 3; c++) most = Math.max(most, Math.hypot(A[r + c] - A[o + c], A[d + c] - A[o + c])); return most; };
  const light = (A, x, y) => { const o = 3 * (y * w + x); return Math.max(A[o], A[o + 1], A[o + 2]); }, edge = ROUND + OVER + 1, tiles = new Map();
  let all = 0, mine = 0, seen = 0, places = 0, two = 0;
  for (let y = edge; y < h - edge; y += 2) for (let x = edge; x < w - edge; x += 2) {
    const here = step(both, x, y); let there = 0;
    if (here > 0) for (let j = -ROUND; j <= ROUND; j += ROUND) for (let i = -ROUND; i <= ROUND; i += ROUND) there = Math.max(there, step(own, x + i, y + j), step(film, x + i, y + j));
    const more = Math.max(0, here - there);
    all += here; mine += more; places++;
    if (Math.min(light(own, x, y), light(film, x, y)) > 24) two++;
    if (more > SEEN) { seen++; const key = `${Math.floor(x / 40)} ${Math.floor(y / 40)}`; tiles.set(key, (tiles.get(key) || 0) + 1); }
  }
  const [worst] = [...tiles].sort((a, b) => b[1] - a[1]);
  return { seen: (1e4 * seen) / places, part: mine / Math.max(1, all), meet: two / places, worst: worst ? worst[0].split(' ').map((k) => 40 * k + 20) : null };
}

/** The same of the stopped Jets on a page, at `moments` a second of the fluid apart, in the mean; null where the page has no film. `by`: how many CSS px of the pane are one of the picture's that is read. */
export async function edgesOfItsOwn(page, { moments = 6, by = 1 } = {}) {
  const read = await page.evaluate(async ({ moments, by }) => {
    const f = window.orbiflow, box = document.getElementById('stage2').getBoundingClientRect(), out = [];
    if (!f.jetsTurn().ready) return null;
    let w = 0, h = 0;
    function look(band) {
      f.jetsTurn({ band });
      const { w: wide, data: d } = f.shot(), q = Math.max(1, Math.round((by * wide) / box.width)), high = d.length / 4 / wide;
      w = Math.floor(wide / q); h = Math.floor(high / q);
      const small = new Uint8Array(3 * w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) s += d[4 * ((y * q + j) * wide + x * q + i) + c]; small[3 * (y * w + x) + c] = Math.round(s / (q * q)); }
      let text = ''; for (let i = 0; i < small.length; i += 8192) text += String.fromCharCode(...small.subarray(i, i + 8192));
      return btoa(text);
    }
    for (let k = 0; k < moments; k++) {
      f.jetsStep(60);
      out.push([look({ ink: 1, own: 1 }), look({ ink: 0, own: 1 }), look({ ink: 1, own: 0 })]);
      await new Promise((r) => setTimeout(r, 0));                             // (the page's own turn)
    }
    f.jetsTurn({ band: { ink: 1, own: 1 } });
    return { w, h, out };
  }, { moments, by });
  if (!read) return null;
  const all = read.out.map((three) => ownEdges(...three.map((text) => new Uint8Array(Buffer.from(text, 'base64'))), read.w, read.h)), mean = (k) => all.reduce((s, r) => s + r[k], 0) / all.length, most = all.reduce((a, b) => (b.seen > a.seen ? b : a));
  return { seen: mean('seen'), part: mean('part'), meet: mean('meet'), most: most.seen, worst: most.worst };
}
