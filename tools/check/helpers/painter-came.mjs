// painter-came.mjs — a print has been pressed: did the card come to draw it, and for how many pictures had the 2D canvas it until then?

/**
 * On until nothing is on its way that the picture at hand is drawn with (disc.js, awaitsPainter), for `most` pictures of the browser at the most.
 *   -> { isOnCard    does the card draw it in the end? (The Clocks, the Scrolls and Draw are not the card's on every surface)
 *        pictures    how many the 2D canvas had of one that is
 *        isThere     false: the wait came to its end first }
 */
export const painterCame = (page, most = 240) => page.evaluate(async (most) => {
  const { state, disc } = window.orbiflow;
  let pictures = 0;
  for (let i = 0; i < most && (i < 2 || disc.awaitsPainter()); i++) {
    await new Promise(requestAnimationFrame);
    if (!state().chainGL) pictures++;
  }
  const isOnCard = state().chainGL;
  return { isOnCard, pictures: isOnCard ? pictures : 0, isThere: !disc.awaitsPainter() };
}, most);
