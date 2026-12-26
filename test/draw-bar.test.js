// Draw's bar has two forms: all of it open in a large window, two rows with sheets behind two keys in a small one. The style sheet lays the small one out (src/page.css) and the script says which inks have a row in it
// (src/draw-bar.js, fit), so both have to mean the same windows by it. (That every key of it is in the window and under the hand at each of his screens, a browser looks at: tools/check/draw/at-each-of-his-screens-draws-bar-is-under-the-hand-and.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEVICES } from '../tools/lib/devices.mjs';

const read = (name) => fs.readFileSync(new URL(`../src/${name}`, import.meta.url), 'utf8');
/** Is one of the conditions met by a window so wide and so high, under a finger or a mouse? */
const met = (media, { width, height, touch }) => media.split(',').some((all) => all.split(' and ').every((one) => {
  const [, what, of] = /^\((max-width|max-height|pointer): (\w+)\)$/.exec(one.trim());
  return what === 'pointer' ? (of === 'coarse') === touch : (what === 'max-width' ? width : height) <= parseInt(of, 10);
}));

test('the small form of Draw\'s bar is for his phones, upright and on their side, and for no iPad and no laptop: by one condition in the style sheet and in the script', () => {
  const [, sheet] = /@media ([^{]+) \{\s*\.draw-bar \{ position: relative; \}/.exec(read('page.css')), [, script] = /const narrow = .*matchMedia\('([^']+)'\)/.exec(read('draw-bar.js'));
  assert.equal(script, sheet);
  for (const { name, touch, viewport: { width, height } } of DEVICES) {
    const isPhone = width < 600;
    assert.equal(met(sheet, { width, height, touch }), isPhone, name);
    // (turned, its window is as low as it was wide, less a line of the browser's or of the frame round it)
    if (isPhone) for (const line of [0, 50]) assert.ok(met(sheet, { width: height, height: width - line, touch }), `${name}, on its side`);
  }
});
