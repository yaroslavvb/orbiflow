// The painter takes its fluid, its surfaces and its card from Mini, so a change there can break it. On Mini's stand-in
// for a card no name may be missing from a shader, and every uniform needs a value.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surface } from '../../mini/surface.js';
import { screen } from '../../mini/test/webgl.js';
import { assign } from '../../mini/time-color.js';
import { aim } from '../aim.js';
import { motion, steady } from '../motion.js';
import { painter } from '../picture.js';
import { surfaces } from '../settings.js';
import { plain } from '../shutter.js';

test('every shader has its names and its values, on each surface', () => {
  const { canvas, drawn } = screen();
  const paint = painter(canvas);
  const size = [300, 200];
  for (const { sig, tc } of surfaces) {
    const [scene, paths] = [surface(sig), motion(1)];
    const colors = assign(scene, tc);
    paint.show(scene, colors);
    paint.resize(size, 1);
    paths.stand(scene, colors, scene.opening);
    const k = scene.G.curvature;
    const look = { k, size, dpr: 1, rim: 94, lens: [150, 100, 94], unit: k ? 94 : 188, pose: paths.pose() };
    const now = steady({ kind: 'slide', speed: 60, angle: 20 }, look);
    paint.flow(1 / 60, look);
    for (const blur of [0, 2])
      for (const crisp of [0, 1])
        for (const lines of [false, true]) {
          const how = aim({ ...plain, blur, crisp }, { now, dot: [0, 0], moves: true }, look);
          const before = drawn();
          paint.sharp(look, lines, [how]);
          paint.expose(look, how, { seam: [0, 0, 0, 0] });
          paint.present(look, []);
          assert.ok(drawn() - before >= 3);
        }
  }
});
