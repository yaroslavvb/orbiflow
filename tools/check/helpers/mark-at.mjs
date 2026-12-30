// mark-at.mjs — where the points of the group stand in the picture, by the page's own word (disc.toScreen). A check that
// reckons it from the window is right only where the picture's middle is the window's: a round picture stands in the room
// beside the panel on a wide window (Wed 16 Dec 2026), and the painter that folds the picture lists no mark that it lays.

/** The points in sight, the nearest to the picture's middle first: { f: the feature, x, y: px of the window }. */
export const marksAt = (page) => page.evaluate(() => {
  const fn = window.orbiflow, r = document.getElementById('c2').getBoundingClientRect(), mid = fn.disc.paneMiddle(), out = [];
  for (const q of fn.scene().cones) {
    const s = q.port && !q.corner ? null : fn.disc.toScreen(q.p);
    if (s && s[0] > 0 && s[1] > 0 && s[0] < r.width && s[1] < r.height) out.push({ f: q.f, x: r.left + s[0], y: r.top + s[1], far: Math.hypot(s[0] - mid[0], s[1] - mid[1]) });
  }
  return out.sort((a, b) => a.far - b.far);
});
/** [x, y] of the copy of the feature `f` nearest the picture's middle. */
export const markAt = async (page, f) => { const q = (await marksAt(page)).find((m) => m.f === f); return q ? [q.x, q.y] : null; };

/**
 * Where two stills of the picture (harness.mjs, snap) differ: at how many of the points in sight (within `near` px of one), and how many pixels
 * of it differ that stand by no point. With the marks and without them the first is the marks that are drawn, whoever draws them.
 * (12.5 px: a lens reaches 10 from its point on a phone, with the line round it. It was 9 until Mon 28 Dec 2026, while a mark was two thirds as large, and 16 for the day after)
 */
export const markedIn = async (page, a, b, near = 12.5) => {
  const at = await marksAt(page);
  return page.evaluate(([a, b, at, near]) => {
    const A = window['__' + a], B = window['__' + b], r = document.getElementById('c2').getBoundingClientRect(), W = window.__sw, k = W / r.width, seen = new Set();
    let other = 0;
    for (let i = 0; i < A.length; i += 4) {
      if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) <= 24) continue;
      const x = r.left + ((i / 4) % W + 0.5) / k, y = r.top + (Math.floor(i / 4 / W) + 0.5) / k, n = at.findIndex((q) => Math.hypot(q.x - x, q.y - y) < near);
      if (n < 0) other++; else seen.add(n);
    }
    return { points: seen.size, of: at.length, other };
  }, [a, b, at, near]);
};
