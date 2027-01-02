

// ---- his notes of the evening of Sat 12 Dec 2026, 19:50 and 21:31 to 22:00, from the iPad and the laptop: Time + Color
// (its key, its card, what it highlights, a stopped picture, the Scrolls, a stroke under colours alone) and the sliders
// (two fingers over any of them; the way of a zip). Each is checked over the list its case belongs to.

/**
 * The picture as it is on the screen, kept in the page under `name`; and the share of it in which two such stills differ. Without the bar that tells of the programs: it lies over the foot of the picture whenever some are made, also when nothing on the picture waits for them, and a still that had it was
 * 1.22 in a hundred of the picture away from one that had not (now and then on an M5, in the section on a ball's address, until Thu 31 Dec 2026).
 */
export const still = async (page, name, sel = '#stage2') => {
  const b64 = (await page.locator(sel).screenshot({ style: '#shader-progress { visibility: hidden !important }' })).toString('base64');
  await page.evaluate(async ([b64, name]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = 300; c.height = Math.max(1, Math.round((300 * img.height) / img.width));
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    (window.__stills = window.__stills || {})[name] = g.getImageData(0, 0, c.width, c.height).data;
  }, [b64, name]);
};
