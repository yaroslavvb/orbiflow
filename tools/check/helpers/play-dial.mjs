// play-dial.mjs — the dial of the card under the Play key, as it is drawn: its dots, and where a press on one goes

/** The dots of the dial as they are drawn: where each stands, whether it is a larger one, and whether it is lit. */
export const dialOf = (P) => P.evaluate(() => [...document.querySelectorAll('#path-dial .path-tick')].filter((c) => c.style.display !== 'none').map((c) => ({ deg: Number(c.dataset.deg), at: ((Math.atan2(-Number(c.getAttribute('cy')), Number(c.getAttribute('cx'))) * 180) / Math.PI + 360) % 360, line: c.classList.contains('line'), on: c.classList.contains('on') })));
/** The place on the page of the dial's angle `at`. */
export const spotOf = async (P, at) => { const b = await P.locator('#path-dial').boundingBox(), r = (40 / 112) * b.width, a = (at * Math.PI) / 180; return [b.x + b.width / 2 + r * Math.cos(a), b.y + b.height / 2 - r * Math.sin(a)]; };
export const apart = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
