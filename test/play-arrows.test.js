// The arrows of Play's list. A way that only slides the picture along its strip, or turns it, has an arrow for its mark, and that goes as the picture does (src/play-ways.js, move; src/gen-chip.js).
//
// QUEUE.md, item 72, until Thu 31 Dec 2026: in the list of every strip Left had the arrow of Right, and CCW that of CW, on a rosette and on a ring; and Spin on a ball, which goes against the clock, had it too. The class, out of the page's own lists (principle 0): every strip, rosette and ball
// of the catalogue and every tube's ring, in every chart that they have. Where the picture goes is read off the page's own camera, with Play going (_pattern-hand.js), and not off what Play says of itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { patternUnder } from './_pattern-hand.js';
import { euclidChartsFor, euclidSubtype } from '../src/euclid-chart.js';
import { FAMOUS } from '../src/famous-data.js';
import { genChipEl, genIconHtml } from '../src/gen-chip.js';
import { makeModel, parseSignature } from '../src/model.js';
import { sphereChartsFor, sphereSubtype } from '../src/sphere-chart.js';

const W = 1200, H = 800, BACK = 'transform="scale(-1 1)"';
/** The surfaces whose list has such ways, and the charts of each: of the balls one of each kind of group. */
const views = [...new Set(FAMOUS.entries.map((e) => e.ascii)), '*(12).', '(13).'].flatMap((sig) => {
  const m = makeModel(parseSignature(sig)), flat = m.kind === 'E' ? euclidSubtype(m) : '';
  if (flat) return euclidChartsFor(flat).filter((chart) => flat !== 'wallpaper' || ((chart === 'riemann' || chart === 'inverted') && ['442', '*632', 'xx'].includes(sig))).map((chart) => [sig, chart]);
  return m.kind === 'S' && ['532', '*432', '3*2', '33', '*', 'x', '1'].includes(sig) ? sphereChartsFor(sphereSubtype(m)).map((chart) => [sig, chart]) : [];
}).concat(['ff', '22f', 'fx', 'f*'].map((sig) => [sig, 'ring']));

test('an arrow to the left goes with a way to the left, and one against the clock with a way against the clock: Left and Right of every strip, CW and CCW of every rosette and ring, Spin of the balls', () => {
  const seen = { slide: 0, turn: 0, back: 0 }, names = new Set();
  for (const [sig, chart] of views) {
    const make = () => patternUnder(sig, { chart, size: [W, H], plays: true, slides: true }), moves = make().parts.play.pathWays().filter(({ id }) => /^(c?cw|spin)$/.test(id));
    for (const { id, label, name: { icon } } of moves) {
      const S = make(), { play } = S.parts, r = 0.25 * H; play.setPath({ rate: 1, dir: id }, true); assert.equal(play.goOn(true), true); S.frames(30);
      const spots = [[0, -r], [r, 0], [0, r], [-r, 0]], hold = (x, y) => { try { return S.hold([W / 2 + x, H / 2 + y]); } catch { return null; } }, at = spots.map(([x, y]) => hold(x, y)); S.frames(2);
      const went = at.map((now, i) => { const p = now?.(); return p ? [p[0] - W / 2 - spots[i][0], p[1] - H / 2 - spots[i][1]] : null; }), what = `${sig} ${chart}, ${label}`;
      // (a place that goes to the left; and one that goes round the middle against the clock, from the right over the top. The plane under a ball goes round a point of the ball that may stand aside of the middle)
      const left = went.reduce((s, v) => s - (v ? v[0] : 0), 0), round = went.reduce((s, v, i) => s + (v ? spots[i][1] * v[0] - spots[i][0] * v[1] : 0), 0), isBack = icon.shape === 'slide' ? left > 0 : round > 0;
      assert.ok(Math.abs(icon.shape === 'slide' ? left : round) > 1, `${what}: the picture goes, ${JSON.stringify(went)}`);
      assert.equal(genIconHtml(icon).includes(BACK), isBack, `${what}: the picture goes ${icon.shape === 'slide' ? (isBack ? 'to the left' : 'to the right') : isBack ? 'against the clock' : 'as a clock does'}, and its arrow is ${genIconHtml(icon)}`);
      seen[icon.shape]++; if (isBack) seen.back++; names.add(label);
    }
    // (the two that undo each other are told apart)
    const marks = moves.map(({ name }) => genIconHtml(name.icon)); assert.equal(new Set(marks).size, marks.length, `${sig} ${chart}: ${moves.map(({ label }) => label)} have an arrow each`);
  }
  assert.deepEqual([...names].sort(), ['CCW', 'CW', 'Left', 'Right', 'Spin']); assert.ok(seen.slide >= 14 && seen.turn > 60 && seen.back > 40, JSON.stringify(seen));
});

test('both makers of a chip draw it so: the arrow of a way that goes back is the other one in a mirror, and no other mark is touched', () => {
  const make = (tag) => ({ tag, attrs: {}, children: [], style: {}, setAttribute(k, v) { this.attrs[k] = v; }, appendChild(c) { this.children.push(c); return c; }, append(...l) { this.children.push(...l); } }), doc = { createElement: make, createElementNS: (_, tag) => make(tag), createTextNode: (data) => ({ data }) };
  const paths = (el) => (el.tag === 'path' ? [el] : (el.children || []).flatMap(paths)), textOf = (icon) => genIconHtml(icon).match(/<path[^>]*>/g) ?? [];
  for (const shape of ['slide', 'turn', 'glide', 'mirror', 'cut', 'ideal', 'spot']) for (const isBack of [false, true]) {
    const icon = { shape, colors: [], isBack }, turned = isBack && (shape === 'slide' || shape === 'turn'), els = paths(genChipEl(doc, { label: 'x', parts: [{ text: 'x', color: null }], icon })), text = textOf(icon);
    assert.equal(els.length, text.length, shape); assert.ok(els.every((el, i) => text[i].includes(` d="${el.attrs.d}"`)), `${shape}: one drawing`);
    assert.ok(els.every((el) => (el.attrs.transform === 'scale(-1 1)') === turned) && text.every((t) => t.includes(BACK) === turned), `${shape}, ${isBack ? 'back' : 'forth'}: ${text}`);
  }
});
