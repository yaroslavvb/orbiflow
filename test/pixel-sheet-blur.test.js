// The shutter of the prints that are worked out at every pixel (src/pixel-print.js), on the sheets that lay the ball flat: Peirce's square, Lee's triangle and Mercator's strip. Until Thu 31 Dec 2026 it reckoned where a point had been by how the
// sheet lies at the pixel. About a knot, where the four sides of a square meet, that has no digits, and all stood sharp there: a seventh of the picture as Play turned 532 on Peirce's square.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPHERE_CHARTS, isSheetChart, sheetOf, sheetScreen } from '../src/sphere-chart.js';
import { ballMotion, pixelPane, takeSteps } from './_pixel-pane.js';

test('on the sheets a ball that turns is exposed up to the knots, at every speed', () => {
  for (const chart of SPHERE_CHARTS.filter(isSheetChart)) for (const px of [3, 44]) {
    const motion = ballMotion(chart, { ball: [0.5, 0.8, 0.33].map((v) => (v * px) / 300) }), places = sheetOf(chart).knots.map((k) => sheetScreen(motion.G, k)).filter((q) => q && q[0] > 60 && q[1] > 60 && q[0] < 840 && q[1] < 580);
    assert.ok(chart === 'mercator' || places.length, `${chart}: a knot is in sight`);
    const p = pixelPane({ W: 900, H: 640, light: (x, y) => ((Math.round(x / 9) + Math.round(y / 9)) % 2 ? 0.7 : 0.1) });
    try {
      takeSteps(p, motion); let still = 0, n = 0;
      for (const [cx, cy] of places) for (let a = 0; a < 6; a++) { const l = p.light(cx + 14 * Math.cos(a), cy + 14 * Math.sin(a)); n++; if (Math.min(Math.abs(l - 0.7), Math.abs(l - 0.1)) < 0.004) still++; }
      assert.ok(still <= 0.2 * n, `${chart}, ${px} px a picture: ${still} of ${n} places 14 px from a knot are as sharp as at rest`);
    } finally { p.restore(); }
  }
});
