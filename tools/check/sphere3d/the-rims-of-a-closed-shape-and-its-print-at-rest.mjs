import { section, errors, ok } from '../harness.mjs';
import { pick } from '../../lib/devices.mjs';
import { steppedAt } from '../helpers/stepped-at.mjs';

// ---- What a closed shape shows along its rims, and at rest. Found on Wed 30 Dec 2026 in a pass over all closed shapes (Hub #664), under his ask of Sat 26 Dec, "go through requests and keep improving the main orbiflow app": the ends of a
// tube, a band and a strip had no name on the shape, a press of their keys lit nothing and a tap on them chose nothing (src/end-spots.js); in the Weave the rail of a mirror lay over the only half of its strand that a round kaleidoscope has
// (src/strand-rails.js); and at a Length of 5 one px of the print lay over ten of the screen's (src/flat-coat.js). Which ends, strands and shapes there are is reckoned over all surfaces in test/end-spots.test.js, strand-rails.test.js and
// flat-coat.test.js; here some of each are seen on the page itself.

const go = (page, n) => page.evaluate((n) => window.__step.frames(n).then(() => 0), n);
const settle = async (page) => { for (let k = 0; k < 40; k++) { await go(page, 10); if (await page.evaluate(() => { const o = window.orbiflow; return !!o?.stage && !o.state().figureWaits && !o.state().moving; })) break; } await go(page, 50); };
/** What the stage shows now, by its colours, one px of it for each of the page: how many are the red of a rail, the yellow of a light, a colour of the Weave's; and some places in the middle of a red line, px of the window, that no key lies over. */
const seen = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, box = S.canvas.getBoundingClientRect(), c = document.createElement('canvas'), W = (c.width = Math.round(box.width)), H = (c.height = Math.round(box.height)), g = c.getContext('2d', { willReadFrequently: true });
  S.render(performance.now()); g.drawImage(S.canvas, 0, 0, W, H);
  const { data: d } = g.getImageData(0, 0, W, H), kind = new Uint8Array(W * H), sum = [0, 0, 0, 0], on = [];
  for (let k = 0, i = 0; k < kind.length; k++, i += 4) {
    const [r, gr, b] = [d[i], d[i + 1], d[i + 2]], M = Math.max(r, gr, b), m = Math.min(r, gr, b); if (d[i + 3] < 128 || M - m < 60) continue;
    const hue = 60 * (M === r ? ((gr - b) / (M - m) + 6) % 6 : M === gr ? (b - r) / (M - m) + 2 : (r - gr) / (M - m) + 4);
    sum[(kind[k] = hue > 345 || hue < 12 ? 1 : hue > 40 && hue < 66 ? 2 : 3)]++;
  }
  for (let y = 4; y < H - 4; y += 2) for (let x = 4; x < W - 4; x += 2) { const k = y * W + x; if ([k, k - 1, k + 1, k - W, k + W].every((n) => kind[n] === 1) && document.elementFromPoint(box.left + x + 0.5, box.top + y + 0.5)?.closest('#stage3')) on.push([box.left + x + 0.5, box.top + y + 0.5]); }
  return { red: sum[1], yellow: sum[2], strand: sum[3], places: Array.from({ length: 8 }, (_, j) => on[Math.floor(((j + 0.5) * on.length) / 8)]).filter(Boolean) };
});
/** The keys of the row that name an end, as they are read, and the ones that are pressed; and the names that stand on the shape. */
const rowOf = (page) => page.evaluate(() => { const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden', keys = [...document.querySelectorAll('#feats .feat')]; return { keys: keys.map((e) => e.textContent.trim()), pressed: keys.flatMap((e, i) => (e.getAttribute('aria-pressed') === 'true' ? [i] : [])), names: [...document.querySelectorAll('.fig-label')].filter(shown).map((e) => e.textContent.trim()) }; });
const press = (page, i) => page.evaluate((i) => { document.querySelectorAll('#feats .feat')[i].click(); }, i);
/** Is it an end that has a line on the shape: a mirror, a cross-cap, one that runs on for ever? (A point has its name alone, which is lit) */
const isLine = (key) => /^[∗×∞•]/.test(key);
/** How many px of the stage are clear, with the red of a rail near by on the one side and the shape on the other: ground that one sees between the two. */
const between = (page) => page.evaluate(() => {
  const S = window.orbiflow.stage, c = document.createElement('canvas'), W = (c.width = S.canvas.width), H = (c.height = S.canvas.height), g = c.getContext('2d', { willReadFrequently: true }), FAR = 7;
  S.render(performance.now()); g.drawImage(S.canvas, 0, 0);
  const { data: d } = g.getImageData(0, 0, W, H), kind = new Uint8Array(W * H), at = (i, by) => { for (let j = 1; j <= FAR; j++) { const k = kind[i + j * by]; if (k === 1 || k === 2) return k; } return 0; };
  for (let i = 0; i < kind.length; i++) { const r = d[4 * i], a = d[4 * i + 3]; kind[i] = a < 60 ? 0 : a < 200 ? 3 : r > 120 && d[4 * i + 1] < 0.45 * r && d[4 * i + 2] < 0.45 * r ? 1 : 2; }
  let n = 0; for (let y = 2 * FAR; y < H - 2 * FAR; y++) for (let x = 2 * FAR; x < W - 2 * FAR; x++) { const i = y * W + x; if (!kind[i] && [1, W, W + 1, W - 1, W + 2, 2 * W + 1, W - 2, 2 * W - 1].some((by) => at(i, by) + at(i, -by) === 3 && at(i, by) && at(i, -by))) n++; }
  return n;
});

section('the ends of a tube, a band, a strip and a tent have their names on the shape, are lit there by their keys, and are what a tap on them means (a pass over all closed shapes, Wed 30 Dec 2026)', async () => {
  const err0 = errors.length, nameless = [], dark = [], dead = [], said = [];
  // (22∗, a tent with one rim, had all three before)
  for (const [sig, device] of [['22*', 'laptop'], ['**', 'laptop'], ['*x', 'laptop'], ['2*i', 'laptop'], ['*.', 'laptop'], ['i*', 'pixel-10']]) {
    const screen = pick(device)[0], { ctx, page } = await steppedAt(screen, `k=${sig}&tab=surface&dec=1&print=quotient&marks=0&theme=dark`, 'tier=0');
    try {
      await settle(page);
      const { keys, names } = await rowOf(page), rest = await seen(page), lit = [], chosen = [];
      for (const key of new Set(keys)) if (!names.includes(key)) nameless.push(`${sig}: ${key}`);
      for (let i = 0; i < keys.length; i++) { await press(page, i); await go(page, 20); lit.push((await seen(page)).yellow - rest.yellow); await press(page, i); await go(page, 12); }
      // (a fifth of all the red at the least where it is a mirror: ∗• is in the Jets, whose own yellow comes and goes by a tenth of that)
      lit.forEach((n, i) => { if (isLine(keys[i]) && n < (keys[i].startsWith('∗') ? Math.max(200, 0.2 * rest.red) : 200)) dark.push(`${sig}: ${keys[i]}, ${n} px`); });
      for (const [x, y] of rest.places) {
        if (screen.touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y); await go(page, 20);
        const { pressed: [i = null] } = await rowOf(page); chosen.push(i === null ? '-' : keys[i]); if (i !== null) { await press(page, i); await go(page, 12); }
      }
      // (where a rim runs on for ever with its strip the end is meant as well)
      if (rest.places.length < 8 || !chosen.every(isLine) || keys.some((k) => k.startsWith('∗') && !chosen.includes(k))) dead.push(`${sig}: ${rest.places.length} places, ${chosen.join(' ')}`);
      said.push(`${sig}: ${names.join(' ')}; ${lit.join(', ')} px; ${chosen.join(' ')}`);
    } finally { await ctx.close(); }
  }
  ok(nameless.length === 0, 'each end that has a key in the row has its name on the shape', nameless.length ? nameless.join('; ') : `(${said.join(' | ')})`);
  ok(dark.length === 0, 'a press of its key lights it on the shape', dark.join('; '));
  ok(dead.length === 0, 'and a click or a tap anywhere on a red rim chooses its mirror', dead.join('; '));
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}, 12);

section('in the Weave a mirror that a strand runs along has it beside its rail: on the round kaleidoscopes and as they open (a pass over all closed shapes, Wed 30 Dec 2026)', async () => {
  const err0 = errors.length, bare = [], said = [];
  // (at the least half as many px as there are now. Before there were 0 on ∗332 and 3∗2, and 591 and 855 of the rail's own soft edge on ∗22 and ∗)
  for (const [sig, theme, device, least, unf] of [['*332', 'dark', 'laptop', 9000], ['3*2', 'light', 'laptop', 2600], ['*22', 'light', 'pixel-10', 1300], ['*', 'dark', 'pixel-10', 2100], ['*332', 'dark', 'laptop', 8500, 0.2], ['**', 'dark', 'laptop', 9000, 0.2]]) {
    const { ctx, page } = await steppedAt(pick(device)[0], `k=${sig}&tab=surface&dec=0&print=weave&marks=0&theme=${theme}${unf ? `&unf=${unf}` : ''}`, 'tier=0');
    try {
      await settle(page);
      const { red, strand } = await seen(page), words = `${sig}${unf ? ` open to ${unf}` : ''}, ${theme}: ${strand} px of strands, ${red} of rail`;
      if (!(strand > least && red > 200)) bare.push(words);
      said.push(words);
    } finally { await ctx.close(); }
  }
  ok(bare.length === 0, 'the shape has the colors of its strands beside the red of its rails', bare.length ? bare.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}, 12);

section('in the Weave a rail touches the sheet that it stands beside: no ground is seen between the two at a corner (the second reader of claude/rims, Thu 31 Dec 2026)', async () => {
  const err0 = errors.length, seen = [], said = [];
  // (by day, where one sees it best. There were 271, 194, 131 and 76 px of white between them, in slivers beside the corners: test/strand-rails.test.js looks at all shapes)
  for (const sig of ['*2222', '*223', '*442', '*632']) {
    const { ctx, page } = await steppedAt(pick('laptop')[0], `k=${sig}&tab=surface&dec=0&print=weave&marks=0&theme=light`, 'tier=0');
    try { await settle(page); const n = await between(page); said.push(`${sig} ${n}`); if (n > 25) seen.push(`${sig}: ${n} px`); } finally { await ctx.close(); }
  }
  ok(seen.length === 0, 'between a rail and its sheet there is nothing of the page', seen.length ? seen.join('; ') : `(${said.join(', ')} px)`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}, 8);

section('at rest a long flat shape wears its print as sharp as the screen, and so it stays as it is turned (a pass over all closed shapes, Wed 30 Dec 2026)', async () => {
  const err0 = errors.length, soft = [], said = [];
  for (const [sig, more, device, most] of [['*2222', '&e=5', 'laptop', 1.6], ['*2222', '&e=5&print=weave', 'pixel-10', 1.6], ['*x', '', 'ipad-chrome', 3], ['o', '&e=5', 'laptop', 3.5]]) {
    const { ctx, page } = await steppedAt(pick(device)[0], `k=${sig}&tab=surface&dec=0&marks=0&print=pebbles${more}`, 'tier=0');
    try {
      await settle(page); await go(page, 60);
      const ppt = () => page.evaluate(() => { window.orbiflow.stage.render(performance.now()); return window.orbiflow.fidelity.get().ppt; }), rest = await ppt();
      const box = await page.evaluate(() => { const b = window.orbiflow.stage.canvas.getBoundingClientRect(); return [b.left + 0.5 * b.width, b.top + 0.5 * b.height]; });
      await page.mouse.move(...box); await page.mouse.down(); let turned = 0; for (let i = 1; i <= 6; i++) { await page.mouse.move(box[0] + 6 * i, box[1]); await go(page, 1); turned = Math.max(turned, await ppt()); } await page.mouse.up();
      const words = `${sig}${more} on ${device}: ${rest.toFixed(1)} px of the screen to one of the print, ${turned.toFixed(1)} in a turn`; said.push(words); if (!(rest > 0 && rest < most && turned < 1.35 * most)) soft.push(words);
    } finally { await ctx.close(); }
  }
  ok(soft.length === 0, 'one px of the print lies over no more of the screen than a sharp one does', soft.length ? soft.join('; ') : `(${said.join('; ')})`);
  ok(errors.length === err0, 'no error was logged', errors.slice(err0, err0 + 3).join(' | ').slice(0, 600));
}, 12);
