// Isolated unit tests for Wave 4 UI/TC/keypad/Play-slider requests on branch agy/ui-wave4:
//   n-1213-091312 (+ n-1214-143304, n-1214-211150): drop Group/Subgroup selector and Index footer text from Time + Color
//   n-1214-203659: keep Color/Time tabs vertically still when switching tabs on phone and iPad
//   n-1214-211751: grey out #print-tc when nothing can be set (237, 532, 1, •, colorSym, still-only) and explain why on press
//   n-1214-205507: #sig-pad shows only while #custom-in has focus; outside press/drag/wheel blurs and dismisses it
//   n-1214-210106 (+ n-1214-210127): orbifold keypad top row in real keyboard order 1 2 3 4 5 6 7 8 9 0
//   n-1214-215905: Play pace slider snaps at ×1, ×4, ×8 with clickable ticks below
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tcKeyOff } from '../src/tc-ui.js';
import { PAD_ROWS } from '../src/sig-pad.js';
import { PATH, RATE_SLIDER, RATE_DETENTS, rateOfSlider, sliderOfRate } from '../src/play-path.js';
import { makeModel } from '../src/model.js';
import { baseFluidDomain, scrollLayoutDomain, tcSigOf } from '../src/fluid-domain.js';
import { tcClear } from '../src/tc-store.js';
import { precoded } from '../tools/jets-list.mjs';
import { uiSrc, tcSrc } from './support/page-src.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('n-1213-091312 / n-1214-143304 / n-1214-211150: Time + Color drops Group/Subgroup UI, Index footer line, and filler text', () => {
  const src = tcSrc().replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const css = read('src/page.css');
  assert.doesNotMatch(src, /tc-subgroups\.js|subgroupHtml|findSubgroups|chooseSubgroup|tc-find|tc-subgroup|tc-coloring/);
  assert.doesNotMatch(src, /Subgroups of/);
  assert.doesNotMatch(src, /Index \$\{info\.index\}/);
  assert.doesNotMatch(src, /A generator can move every color by an offset/);
  assert.doesNotMatch(css, /\.tc-find|\.tc-choice|\.tc-limit|\.tc-swatches/);
});

test('n-1214-203659: Time + Color locks bottom-sheet height across Color/Time on narrow screens and resets scrollTop on tab switch', () => {
  const src = tcSrc();
  const css = read('src/page.css');
  assert.match(src, /function lockSheetHeight\(/);
  assert.match(src, /function panelHtml\(/);
  assert.match(src, /if \(actName === 'tab'\) \{[^}]*pop\.scrollTop = 0;/);
  assert.match(css, /@media \(max-width: 700px\) \{ \.tc-pop \{ display: flex; flex-direction: column;/);
  assert.match(css, /\.tc-foot \{ min-height: 40px; \}/);
});

test('n-1214-211751: tcKeyOff sweeps every catalogue surface + custom rigid/rosette cases and allows clearing an active URL assignment', () => {
  tcClear();
  const disabledBoth = [];
  const ownColor = [];
  const enabled = [];
  // (∗238c is in no list since Mon 28 Dec 2026, and a link still opens it)
  for (const sig of [...precoded(), '*238c']) {
    const m = makeModel(sig);
    if (m.kind === 'B') continue;
    const base = baseFluidDomain(m) || scrollLayoutDomain(m);
    const offBoth = tcKeyOff(m, base, { still: false });
    const offStill = tcKeyOff(m, base, { still: true });
    if (m.st && m.st.colorSym) {
      assert.equal(offBoth, 'This surface has a coloring of its own', sig);
      assert.equal(offStill, 'This surface has a coloring of its own', sig);
      ownColor.push(sig);
    } else if (offBoth) {
      assert.equal(offBoth, 'No offsets here', sig);
      assert.equal(offStill, 'No offsets here', sig);
      disabledBoth.push(sig);
    } else {
      enabled.push(sig);
    }
  }
  for (const rigid of ['237', '532', '1', '.']) assert.ok(disabledBoth.includes(rigid), `${rigid} must disable #print-tc`);
  assert.ok(ownColor.includes('*238c'), '*238c reports its own coloring');
  assert.ok(enabled.length > 140 && enabled.includes('*632') && enabled.includes('4*2') && enabled.includes('3333'));

  // Custom surface with time-only offset ((11).): enabled on timed prints (part=11), disabled on still Scrolls (turn=0)
  const m11 = makeModel('(11).');
  const b11 = baseFluidDomain(m11) || scrollLayoutDomain(m11);
  assert.equal(tcKeyOff(m11, b11, { still: false }), '', '(11). has 11th-period time offsets');
  assert.equal(tcKeyOff(m11, b11, { still: true }), 'No offsets here', '(11). has no 2..8 color offsets on still Scrolls');

  // Custom rigid surface (13). has neither time nor color offsets
  const m13 = makeModel('(13).');
  const b13 = baseFluidDomain(m13) || scrollLayoutDomain(m13);
  assert.equal(tcKeyOff(m13, b13, { still: false }), 'No offsets here');
  assert.equal(tcKeyOff(m13, b13, { still: true }), 'No offsets here');

  // An active non-plain URL assignment on 532 stays enabled so the user can open and Clear it
  const m532 = makeModel('532');
  const b532 = baseFluidDomain(m532);
  const urlColoring = { sig: tcSigOf(m532), set: 0, n: 5, generic: true, col: [], perms: [[1, 2, 3, 4, 0], [3, 0, 2, 1, 4]], m: 1, time: [] };
  assert.equal(tcKeyOff(m532, b532, { still: false, a: urlColoring }), '', 'active URL coloring keeps #print-tc enabled');
  assert.equal(tcKeyOff(m532, b532, { still: true, a: urlColoring }), '', 'active URL coloring keeps #print-tc enabled on Scrolls');

  // CSS dims and desaturates #print-tc when data-none="1"
  const css = read('src/page.css');
  assert.match(css, /\.win-bar \.print-tc\[data-none="1"\]\[aria-expanded="false"\] \{ opacity: 0\.4; cursor: default; \}/);
  assert.match(css, /\.win-bar \.print-tc\[data-none="1"\]\[aria-expanded="false"\] \.tc-arc1[\s\S]*stroke: currentColor;/);
});

test('n-1214-205507: #sig-pad opens only while #custom-in has focus and dismisses on outside pointerdown or wheel', () => {
  const ui = uiSrc();
  assert.match(ui, /const showPad = \(on\) => \{ if \(!pad \|\| \(on && document\.activeElement !== field\) \|\| pad\.hidden === !on\) return;/);
  assert.match(ui, /document\.addEventListener\('pointerdown', \(ev\) => \{[\s\S]{0,900}clearTimeout\(padWaits\); padWaits = 0; padOwed = false;\s*leaveField\(\);\s*\}, true\);/);
  assert.match(ui, /document\.addEventListener\('wheel', \(ev\) => \{[\s\S]{0,260}leaveField\(\);[\s\S]{0,80}\}, \{ capture: true, passive: true \}\);/);
  assert.doesNotMatch(ui, /let padTap = null/, 'no longer waits for <8px tap on pointerup before dismissing');
});

test('n-1214-210106 / n-1214-210127: orbifold keypad top row is 1..9 0 with signs below and no duplicate keys', () => {
  assert.deepEqual(PAD_ROWS[0].map((k) => k.id), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0']);
  assert.deepEqual(PAD_ROWS[1].map((k) => k.id), ['o', 'f', '∗', '•', '×', '∞', 'back']);
  assert.deepEqual(PAD_ROWS[2].map((k) => k.id), ['(', ')', '|', 'kbd', 'done']);
  const all = PAD_ROWS.flat();
  assert.equal(all.length, 22);
  assert.equal(new Set(all.map((k) => k.id)).size, 22);
});

test('n-1214-215905 / n-1216-103428 / n-1216-135102: Play pace slider snaps at ×⅓, ×½, ×1, ×4, ×8 and renders clickable ticks aligned with slider positions', () => {
  assert.deepEqual([...RATE_DETENTS], [0.33, 0.5, 1, 4, 8]);
  for (const r of RATE_DETENTS) {
    const u = sliderOfRate(r);
    assert.equal(rateOfSlider(u), r);
    assert.equal(rateOfSlider(u - PATH.detent * 0.8), r, `snaps below ×${r}`);
    assert.equal(rateOfSlider(u + PATH.detent * 0.8), r, `snaps above ×${r}`);
    assert.notEqual(rateOfSlider(u - PATH.detent * 1.4), r, `releases below ×${r}`);
    assert.notEqual(rateOfSlider(u + PATH.detent * 1.4), r, `releases above ×${r}`);
  }
  const html = read('src/page.template.html');
  const pp = read('src/path-pop.js');
  const css = read('src/page.css');
  for (const r of RATE_DETENTS) {
    const frac = (sliderOfRate(r) - RATE_SLIDER.min) / (RATE_SLIDER.max - RATE_SLIDER.min);
    assert.match(html, new RegExp(`data-rate="${r}"[^>]*style="--at:${frac.toFixed(6)}"`), `tick ×${r} positioned at ${frac.toFixed(6)}`);
  }
  assert.match(pp, /tickRow\.addEventListener\('click'/);
  assert.match(css, /\.path-detent\[aria-pressed="true"\]/);
});
