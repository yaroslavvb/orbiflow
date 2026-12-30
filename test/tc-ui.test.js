// "Time + Color": the card's own words and readings (tc-ui.js), what a generator does as shapes over the picture
// (tc-over.js), the outline of a surface's piece (tc-group.js), and how the page is wired for the card.
//
// His words (Thu 10 Dec 2026): "replace multiscale checkbox (shoudl be fixed to off by default) by new control which
// allows me to specify coloring of the group ... When I click Time + Color, I have a dialog with two tabs ... Time,
// and another one called Color ... for each generator, I specify an offset ... a checkbox which unlocks generic color
// permutations ... a selector which lets me select the minimal generator set ... Hovering over the generator should
// help me visualize what the generator is doing geometrically."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { fracText, genLabel, setLabel, genDiagramSvg, setDiagramHtml, parseCycles, tcSummary, inkCss, tcKeyOff } from '../src/tc-ui.js';
import { createGenNamer, namesOf, KIND_WORDS } from '../src/gen-names.js';
import { genIconHtml, genChipHtml } from '../src/gen-chip.js';
import { tcGenShapes, motionSteps } from '../src/tc-over.js';
import { tcGroup, tcGenSets } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet, tcSetInfo, tcText, tcUid } from '../src/tc-store.js';
import { baseFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { apply3, describeIso, dirichletCell, cellOutline, cellPoint, moveOf } from '../src/tc-group.js';
import { fullAddress, lookOf } from '../src/page-address.js';
import { decode, makeModel, parseSignature, piecesOf, cutsOf } from '../src/model.js';
import { build } from '../src/figure-layout.js';
import { pageSrc, uiSrc, tcSrc } from './support/page-src.js';
import { cardPage } from './support/card-page.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const fixOf = (kind) => (kind === 'H' ? (x) => [x[0], x[1], Math.hypot(1, x[0], x[1])]
  : kind === 'S' ? (x) => { const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l]; } : (x) => [x[0], x[1], 1]);
const gapOf = (kind, a, b) => (kind === 'H' ? Math.acosh(Math.max(1, a[2] * b[2] - a[0] * b[0] - a[1] * b[1]))
  : kind === 'S' ? Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) : Math.hypot(a[0] - b[0], a[1] - b[1]));

/** The group of the surface `sig` as the card has it: { kind, grp, sets }. */
function groupOf(sig) {
  tcClear();
  const base = baseFluidDomain(makeModel(sig)), grp = tcGroup(base);
  return { kind: grp.kind, grp, sets: tcGenSets(base) };
}

test('an offset in time is said as a part of the period', () => {
  assert.equal(fracText(0, 3), '0');
  assert.equal(fracText(1, 2), '½');
  assert.equal(fracText(2, 4), '½', 'in lowest terms');
  assert.equal(fracText(2, 3), '⅔');
  assert.equal(fracText(5, 12), '5/12', 'no single sign for it: written out');
  assert.equal(fracText(9, 12), '¾');
});

test('a generator and a set of generators in a few words', () => {
  const s632 = groupOf('*632').sets;
  assert.deepEqual(s632.map(setLabel), ['3 mirrors', 'mirror + 6-fold rotation'], '∗632: its three mirrors, or a mirror and a sixth of a turn');
  assert.deepEqual(s632[0].map((g) => g.name), ['a', 'b', 'c']);
  const s2223 = groupOf('2223').sets;
  assert.equal(setLabel(s2223[0]), '3-fold rotation + two 2-fold rotations', 'a count before a number is said in a word');
  assert.equal(setLabel(groupOf('o').sets[0]), '2 translations');
  assert.equal(setLabel(groupOf('xx').sets[0]), '2 glide reflections');
  // (one word is a phrase: the key of a set on o∞∞∞ said "3 rotation about a cusps + 2 translations")
  assert.deepEqual(groupOf('oiii').sets.map(setLabel), ['3 rotations about cusps + 2 translations', '2 rotations about cusps + 2 translations']);
  const many = { mirror: 'mirrors', turn: 'rotations', roto: 'rotoreflections', slide: 'translations', glide: 'glide reflections', limit: 'rotations about cusps' };
  assert.deepEqual(Object.keys(many), Object.keys(KIND_WORDS), 'each kind has its plural here');
  for (const type of Object.keys(many)) {
    const g = { what: { type } };
    assert.deepEqual([setLabel([g]), setLabel([g, g, g])], [KIND_WORDS[type], `3 ${many[type]}`]);
  }
  assert.equal(genLabel({ type: 'roto', antipodal: true }), 'point reflection');
  assert.equal(genLabel({ type: 'roto', order: 4 }), '4-fold rotoreflection');
  assert.equal(genLabel({ type: 'turn' }), 'rotation');
});

test('a permutation typed in cycles', () => {
  assert.deepEqual(parseCycles('(1 2)(3 4 5)', 5), [1, 0, 3, 4, 2]);
  assert.deepEqual(parseCycles('(12)(345)', 5), [1, 0, 3, 4, 2], 'digits run together, where there are at most nine colours');
  assert.deepEqual(parseCycles('(1,3)', 3), [2, 1, 0]);
  assert.deepEqual(parseCycles('e', 3), [0, 1, 2]);
  assert.deepEqual(parseCycles('', 2), [0, 1]);
  assert.deepEqual(parseCycles(' ( 2 3 ) ', 3), [0, 2, 1]);
  assert.equal(parseCycles('(1 6)', 5), null, 'a colour that is not there');
  assert.equal(parseCycles('(1 2', 3), null);
  assert.equal(parseCycles('(1 2)(2 3)', 3), null, 'a colour in two cycles');
  assert.equal(parseCycles('1 2', 3), null);
});

test('what the key in the list of prints says of the assignment that is on', () => {
  const a = { sig: 'E|*632', set: 0, n: 2, generic: false, col: [1, 0, 1], perms: [], m: 1, time: [] };
  assert.equal(tcSummary(a), '2 colors');
  assert.equal(tcSummary({ ...a, m: 2, time: [0, 1, 0] }), '2 colors · period ÷ 2');
  assert.equal(tcSummary({ ...a, col: [0, 0, 0], m: 3, time: [1, 0, 2] }), 'period ÷ 3');
  assert.equal(tcSummary({ ...a, col: [0, 0, 0] }), '', 'colours that no generator moves are no colouring');
  assert.equal(tcSummary({ ...a, sig: '' }), '');
  assert.match(inkCss(2, 0), /^rgb\(\d+,\d+,\d+\)$/);
  assert.notEqual(inkCss(2, 0), inkCss(2, 1));
});

test('the outline of a surface\'s piece: every point of it as near to a copy of the piece\'s own point as to that point', () => {
  for (const sig of ['*632', '2222', 'o', '*532', '532', '*237', '2223']) {
    const { kind, grp } = groupOf(sig), fix = fixOf(kind);
    const cell = cellOutline(kind, grp.p0, grp.faces, 6);
    assert.ok(cell && cell.pts.length >= 3 * 6, `${sig}: an outline (${cell && cell.pts.length} points)`);
    const copies = grp.faces.map((M) => fix(apply3(M, grp.p0)));
    let worst = 0;
    for (const x of cell.pts) {
      const own = gapOf(kind, x, grp.p0), next = Math.min(...copies.map((c) => gapOf(kind, x, c)));
      worst = Math.max(worst, Math.abs(own - next));
      assert.ok(next > own - 1e-6, `${sig}: no copy is nearer than the piece's own point`);
    }
    assert.ok(worst < 1e-6, `${sig}: the outline runs where a copy is as near (${worst.toExponential(1)})`);
    assert.equal(cell.flag.length, 3, 'a mark of three points, not its own mirror image');
    for (const x of cell.flag) assert.ok(Math.min(...copies.map((c) => gapOf(kind, x, c))) > gapOf(kind, x, grp.p0), `${sig}: the mark lies inside the piece`);
    const c = dirichletCell(kind, grp.p0, grp.faces);
    assert.ok(c.poly.length >= 3);
    assert.ok(gapOf(kind, fix(cellPoint(kind, grp.p0, c, [0, 0])), grp.p0) < 1e-9, 'the chart is centred on the piece\'s own point');
  }
});

test('what a generator does, as shapes: the piece\'s copy is its image, and the way of its point ends on the point\'s copy', () => {
  for (const sig of ['*632', 'xx', 'o', '22x', '3*3', '*532', '532', '2*3', '*237', '2223', 'o2']) {
    const { kind, grp, sets } = groupOf(sig), fix = fixOf(kind);
    // (on the hyperboloid a point's distance from itself is the root of the rounding: a far point is told from itself by 1e-6)
    const tol = kind === 'E' ? 1e-7 * grp.scale : kind === 'H' ? 2e-5 : 1e-7;
    for (const set of sets) for (const g of set) {
      const sh = tcGenShapes(kind, grp.p0, grp.faces, g.M), label = `${sig} ${g.what.type}`;
      assert.ok(sh, `${label}: shapes`);
      assert.equal(sh.image.length, sh.home.length);
      sh.home.forEach((x, i) => assert.ok(gapOf(kind, fix(apply3(g.M, x)), sh.image[i]) < tol, `${label}: the copy is the image, point by point`));
      sh.flag.forEach((x, i) => assert.ok(gapOf(kind, fix(apply3(g.M, x)), sh.flagImage[i]) < tol, `${label}: and so is its mark`));
      const to = fix(apply3(g.M, grp.p0)), way = sh.hop ? sh.path.concat(sh.hop) : sh.path;
      assert.ok(gapOf(kind, sh.to, to) < tol);
      assert.ok(gapOf(kind, way[0], grp.p0) < tol, `${label}: the way begins on the piece's own point`);
      assert.ok(gapOf(kind, way[way.length - 1], to) < (kind === 'E' ? 1e-6 * grp.scale : kind === 'H' ? 1e-4 : 1e-6), `${label}: and ends on its copy`);
      const flips = !!describeIso(kind, g.M).flip;
      assert.equal(!!sh.hop, flips, `${label}: a hop across a mirror exactly where the motion turns the surface over`);
      if (g.what.type === 'mirror') {
        assert.equal(sh.path.length, 1, 'a mirror: no turn and no slide before the hop');
        assert.ok(sh.line && sh.line.length > 2 && !sh.dashed, 'its line, drawn whole');
        // (the line is the mirror: its points stay)
        for (const x of sh.line.filter((_, i) => i % 12 === 0)) assert.ok(moveOf(kind, g.M, fix(x)) < 1e-6 * (kind === 'E' ? grp.scale : 1) * (1 + (kind === 'H' ? x[2] : 0)), `${label}: the line stays`);
      }
      if (g.what.type === 'turn') {
        assert.ok(sh.centre && moveOf(kind, g.M, sh.centre) < 1e-6 * (kind === 'E' ? grp.scale : 1), `${label}: the centre stays`);
        assert.ok(!sh.line && !sh.hop);
        // (the way is an arc round the centre: every point of it as far from the centre)
        const r0 = gapOf(kind, sh.path[0], sh.centre);
        for (const x of sh.path) assert.ok(Math.abs(gapOf(kind, x, sh.centre) - r0) < 1e-6 * (kind === 'E' ? grp.scale : 1), `${label}: an arc`);
      }
      if (g.what.type === 'glide') assert.ok(sh.dashed && sh.line && sh.path.length > 1 && sh.hop, `${label}: the slide along the line, then the hop across it`);
      if (g.what.type === 'slide') assert.ok(sh.line && sh.path.length > 1 && !sh.hop);
    }
  }
});

test('a motion in two steps: the part a hand could make, then a mirror', () => {
  const { kind, grp, sets } = groupOf('xx'), g = sets[0][0];
  const st = motionSteps(kind, g.M, grp.p0);
  assert.equal(st.what.type, 'glide');
  assert.ok(st.flips);
  const half = st.part(0.5)(grp.p0), whole = st.part(1)(grp.p0);
  assert.ok(Math.abs(Math.hypot(half[0] - grp.p0[0], half[1] - grp.p0[1]) * 2 - Math.hypot(whole[0] - grp.p0[0], whole[1] - grp.p0[1])) < 1e-9, 'half of the slide is half as far');
});

test('the page: the key in the bar, before the ⓘ, with no mark on it, the card, the canvas over the picture, and no Multiscale box', () => {
  const html = read('src/page.template.html'), css = read('src/page.css'), page = pageSrc(), ui = uiSrc();
  assert.doesNotMatch(html, /print-multi|multi-check|Multiscale/, 'the Multiscale box is gone from the page');
  // (a key of its own: Sat 12 Dec 2026, 21:31, "another button ... and use a single icon"; its place & no green dot:
  //  Sun 13 Dec, 08:20 / 12:54 & Mon 14 Dec, 14:24, "layers, views, colors, and then information", "get rid of the green dot".
  //  The scissors stand before those four since Thu 24 Dec, 11:03, "I need a better location for the cut button")
  assert.match(html, /<button class="btn-icon print-tc" type="button" id="print-tc" aria-haspopup="dialog" aria-expanded="false" aria-controls="tc-pop" aria-label="Time \+ Color" title="Time \+ Color" hidden><svg [^>]*>(?:(?!<svg).)*<\/svg><\/button>/, 'one drawing');
  const bar = html.slice(html.indexOf('<div class="win-bar">'), html.indexOf('id="print-menu"')), keys = [...bar.matchAll(/<button class="btn-icon[^"]*" type="button" id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(keys, ['dec', 'print-pick', 'views-key', 'print-tc', 'info-btn'], 'the scissors, the layers, the views, the colors and the information');
  assert.doesNotMatch(css, /\.print-tc[^{]*::(before|after)/, 'no green dot on it');
  assert.match(css, /^\.win-bar \.print-tc\[hidden\] \{ display: inline-grid !important; visibility: hidden; \}/m, 'its place is kept under a print that takes no assignment, on both tabs');
  assert.doesNotMatch(ui, /printTcEl\.dataset\.on/, 'syncTimeColorKey sets no green-dot marker');
  assert.match(html, /<label class="print-visc-lab" for="visc-range" title="Viscosity"><svg class="print-visc-ico"[^>]*>.*?<\/svg><span class="jsr">Viscosity<\/span><\/label>/);
  const at = (s) => html.indexOf(s);
  assert.ok(at('id="print-tc"') > at('class="head-gap"') && at('id="print-tc"') < at('id="print-menu"'), 'in the bar, and not in the list');
  assert.match(html, /<canvas id="tc-over" class="tc-over" aria-hidden="true" hidden><\/canvas>/, 'the canvas a generator is drawn on');
  assert.ok(at('id="tc-over"') > at('id="c2"'), 'over the pattern');
  assert.match(html, /<div class="tc-pop" id="tc-pop" role="dialog" aria-label="Time \+ Color" hidden><\/div>/, 'the card, empty until it is opened');
  assert.match(css, /^\[hidden\] \{ display: none !important; \}/m, 'hidden is hidden, whatever the key is laid out as');
  assert.match(css, /\.print-menu\.tuning \.print-opt \{ visibility: hidden; \}/, 'the prints are out of the way while the slider is held');
  assert.match(css, /\.tc-over \{[^}]*pointer-events: none;/, 'the drawing takes no touch from the picture under it');
  assert.match(css, /@media \(max-width: 700px\) \{ \.tc-pop \{[^}]*bottom:/, 'a sheet at the foot of a phone');
  // the key is there for a print that takes an assignment, and opens the card and shuts it
  assert.ok(ui.includes("printTcEl.hidden = (!!m && m.kind === 'B') || !takesTc(kind);"));
  assert.match(ui, /if \(printTcEl\) printTcEl\.addEventListener\('click',[\s\S]{0,400}showKeyNote\(printTcEl[\s\S]{0,200}deps\.toggleTimeColor\(\)/);
  assert.ok(ui.includes('stops = whole ? [...opts, ...rows.flatMap((r) => r.stops())] : opts'), 'the keyboard in the list: the prints, and in the long one the settings under them (his note of Tue 22 Dec 2026, 11:56)');
  assert.ok(page.includes("key: $('print-tc'), back: $('print-tc'),"), 'and the card gives the keyboard back to it');
  assert.ok(ui.includes('tcDialog.isOpen()) { tcDialog.close(true);'), 'Escape closes the card from outside it');
  // the page: the store's listener, the card, the overlay
  assert.ok(page.includes('tcSetLiveTest(() => takesTc(print.kind));'), 'an assignment is looked at under the prints that take one');
  assert.ok(page.includes('const tcOverlay = createTcOverlay({'));
  assert.ok(page.includes('tcDialog = createTcDialog({'));
  assert.ok(page.includes('toggleTimeColor: () => tcDialog.toggle(),'));
  assert.ok(page.includes('if (!takesTc(print.kind)) tcDialog.close(false);'), 'another print: the card closes');
  // (a stopped print has no clock to draw it by, and has to be drawn for the change: his note of Sat 12 Dec 2026, 21:53,
  //  "If my animation is stopped right now, if I change the generator offsets ... it doesn't actually update them")
  assert.ok(page.includes('if (!(how && how.rewrite)) { page.pane.dirty2 = true; if (fluid && fluidy()) fluid.markDirty(); }'), 'a change is drawn whatever the print, and the same assignment said anew is no change of the picture');
});

test('an address says tc= while an assignment is on under the Jets, and reads it back', () => {
  const m = makeModel(parseSignature('3333'));
  const viewOf = () => ({ orders: m.st.orders, pieces: piecesOf(m), cuts: cutsOf(m) });
  const base = {
    m, viewOf, fresh: { key: '', v: '', g: '' }, L: build(viewOf()), chartKind: 'disc', sphereChart: 'globe', activeEuclidChart: 'plane',
    opensIn: () => 'plane', print: { kind: 'jets', theta: [0, 0, 0, 0] }, marksOn: false, marksDefault: false,
    jetsLook: 'glow', jetsViscosity: 0.5, tc: 'g1_c3.1.0_t2.1.1', patZoom: 1, stageView: { az: 0, el: 0, zoom: 1, roll: 0 }, eye0: { az: 0, el: 0, zoom: 1, roll: 0 },
    sel: [], mainTab: 'pattern', defaultTabOf: () => 'pattern', decomposing: false, aboutToken: '', toyAsked: false, toy: false,
    zipPos: null, unfPos: null, playPath: null, isPlayingGo: false,
  };
  const has = (a) => /(^|&)tc=/.test(a);
  const on = fullAddress(base);
  assert.match(on, /(^|&)tc=g1_c3\.1\.0_t2\.1\.1(&|$)/, `said: ${on}`);
  assert.equal(has(fullAddress({ ...base, tc: '' })), false, 'nothing on: not said');
  assert.equal(has(fullAddress({ ...base, tc: undefined })), false);
  assert.equal(has(fullAddress({ ...base, print: { kind: 'chain', theta: [0, 0, 0, 0] } })), false, 'another print says nothing of it');
  assert.match(fullAddress({ ...base, jetsViscosity: 0.25 }), /print=jets&visc=0\.25&tc=g1_c3\.1\.0_t2\.1\.1/, 'after the viscosity');
  // (only letters, digits, the dot and the underline: what an address inside a frame may carry)
  assert.match(base.tc, /^[a-z0-9._]+$/);

  const opts = { prints: ['jets', 'chain'], eye0: { az: 0, el: 0, zoom: 1, roll: 0 }, flatChartOf: () => 'plane', defaultTabOf: () => 'pattern' };
  assert.equal(lookOf('#k=3333&print=jets', m, opts).tc, '', 'an address that says nothing');
  assert.equal(lookOf('#' + on, m, opts).tc, 'g1_c3.1.0_t2.1.1', 'what the page writes, it reads');
  assert.equal(lookOf('#k=3333&print=jets&tc=p3.102.012', m, opts).tc, 'p3.102.012');
  assert.equal(lookOf('#k=3333&print=jets&tc=<script>', m, opts).tc, '', 'anything else is not read');
  // (Multiscale has no place in an address since the box went: it is neither written nor read)
  assert.equal(/(^|&)multi=/.test(fullAddress({ ...base, jetsMultiscale: true })), false);
  assert.equal(lookOf('#k=3333&print=jets&multi=1', m, opts).multi, undefined);
});

// His note of Fri 11 Dec 2026, 11:36 ("if a period has no possible settings, gray it out"), with rule 6 of
// DESIGN_PRINCIPLES.md, "No dead press": a gray count sets nothing, hears a press and says why in a few words.
test('a gray count of the card hears a press: aria-disabled and never disabled, with its reason in a few words', () => {
  const src = tcSrc(), css = read('src/page.css');
  assert.match(src, /\$\{why \? ' aria-disabled="true" data-none="1"' : ''\}/, 'gray by aria-disabled, and marked');
  assert.match(src, /\$\{disabled \? ' disabled' : ''\}/, 'disabled only where the whole row is');
  assert.match(src, /No offsets in \$\{partWord\(x\)\} of the period on this surface/, 'the reason, in the words of the chips that can be pressed');
  assert.match(src, /t\.dataset\.none === '1' && t\.getAttribute\('aria-disabled'\) === 'true'[\s\S]{0,400}tellNoop\('tc-' \+ t\.dataset\.act, 'none'\)/, 'the press is told why, and recorded as one that changed nothing');
  assert.match(src, /else if \(whyNot\) note = whyNot \+ '\.'/, 'in the card\'s own line');
  assert.match(src, /filter\(\(b\) => !b\.disabled && b\.getAttribute\('aria-disabled'\) !== 'true'\)/, 'the arrow keys step over it');
  assert.match(css, /\.tc-chip:disabled, \.tc-chip\[aria-disabled="true"\] \{ opacity: 0\.45; cursor: default; \}/, 'and it looks as a chip that cannot be pressed looks');
});

// His answers of Fri 11 Dec 2026, typed in the session, to what was his to judge: "1. I like the icons 2. yes" (the
// second: what a gray count of the card says at a press, and for how long). Approved is pinned (DESIGN_PRINCIPLES.md,
// rule 11): these are the drawings and the words as he saw them, and a change to either fails here first.
// (The three drawings that stood for Time + Color in the list, approved with them, left the page with his note of Sat 12
// Dec 2026, 21:31: "another button ... and use a single icon".)
test('approved on Fri 11 Dec 2026: the drawing for Viscosity, and what a gray count says, as he saw them', () => {
  const html = read('src/page.template.html'), src = tcSrc();
  assert.ok(html.includes('<svg class="print-visc-ico" viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2c3.4 4.3 6.2 7.5 6.2 11.3a6.2 6.2 0 0 1-12.4 0c0-3.8 2.8-7 6.2-11.3z"/><path d="M9.3 15.2a2.9 2.9 0 0 0 2.3 2.6"/></svg>'), 'a drop for Viscosity, exactly');
  assert.match(src, /const PART_WORDS = \{ 2: 'halves', 3: 'thirds', 4: 'quarters', 5: 'fifths', 6: 'sixths', 8: 'eighths', 12: 'twelfths' \};/);
  assert.match(src, /`No offsets in \$\{partWord\(x\)\} of the period on this surface`/, '"No offsets in thirds of the period on this surface."');
  assert.match(src, /else if \(whyNot\) note = whyNot \+ '\.';/, 'in the card\'s own line, with a full stop');
  assert.match(src, /const WHY_MS = 2600;/, 'for 2.6 s');
});

test('n-1213-100718: generator-set selector renders compact SVG diagrams on one non-wrapping line across all generator types', () => {
  const src = tcSrc(), css = read('src/page.css');
  // Unit coverage for every generator type that describeIso can produce
  assert.match(genDiagramSvg({ type: 'mirror' }), /class="tc-gdiag" viewBox="0 0 20 20"/);
  assert.match(genDiagramSvg({ type: 'turn', order: 6 }), />6<\/text>/);
  assert.match(genDiagramSvg({ type: 'turn', order: 12 }), /font-size="7\.6"[^>]*>12<\/text>/);
  assert.doesNotMatch(genDiagramSvg({ type: 'turn' }), /<text/);
  assert.match(genDiagramSvg({ type: 'limit' }), />∞<\/text>/);
  assert.match(genDiagramSvg({ type: 'slide' }), /<path d="M3 10h13\.8/);
  assert.match(genDiagramSvg({ type: 'glide' }), /stroke-dasharray=/);
  assert.match(genDiagramSvg({ type: 'roto', antipodal: true }), /<circle cx="10" cy="10"/);
  assert.match(genDiagramSvg({ type: 'roto', order: 4 }), />4<\/text>/);

  // Sweep representative orbifolds with multiple generator sets across mirror, turn, limit, slide, and glide
  for (const sig of ['*23i', '*632', '2223', '*2223', '23*', '2*32', '*532']) {
    const sets = groupOf(sig).sets;
    assert.ok(sets.length > 1, `${sig} has multiple generator sets`);
    for (const s of sets) {
      const diag = setDiagramHtml(s);
      const svgs = diag.match(/<svg class="tc-gdiag"/g) || [];
      assert.equal(svgs.length, s.length, `${sig} set (${setLabel(s)}) has one diagram glyph per generator`);
      assert.doesNotMatch(diag, /mirrors|rotation|translation|glide|cusp/i, 'compact diagram has no descriptive prose');
    }
  }

  // Selector markup keeps full description in aria-label/title while CSS enforces one non-wrapping line
  // (each glyph is the mark of the generator's own row since Thu 17 Dec 2026: the set's names go with it)
  assert.match(src, /aria-label="\$\{esc\(text\)\}"[\s\S]*?\$\{setDiagramHtml\(s, v\.setNames && v\.setNames\[i\]\)\}/);
  assert.match(css, /\.tc-sets \.tc-chips \{ flex-wrap: nowrap; align-items: center; \}/);
  assert.match(css, /\.tc-setchip \{ flex: 0 1 auto; padding: 0 8px; white-space: nowrap; \}/);
});

// His note of Wed 16 Dec 2026, 13:59, of the icons that list a set's generators: "the mirror icon is kind of ugly ...
// Can you get rid of the angular marks? ... Vertical mirror icon is fine. Just like the vertical bar. And the
// translation generator is good as well." (n-1216-135900)
test('n-1216-135900: the mirror\'s icon is the upright bar alone, and the translation\'s is as it was', () => {
  const mirror = genDiagramSvg({ type: 'mirror' });
  assert.deepEqual(mirror.match(/<path[^>]*>/g), ['<path d="M10 2.5v15" stroke-width="2"/>'], 'one stroke: the bar, top to bottom, with no angle beside it');
  assert.doesNotMatch(mirror, /<circle|<text|<polyline|<line/);
  assert.match(genDiagramSvg({ type: 'slide' }), /<path d="M3 10h13\.8M12\.2 5\.8 16\.8 10l-4\.6 4\.2" stroke-width="1\.75"\/>/, 'the translation\'s arrow is untouched');
  // the chip's mirror (gen-chip.js) is a bar too: one stroke, or two halves in the colours of a side's two corners
  const bar = genIconHtml({ shape: 'mirror', colors: [] });
  assert.deepEqual(bar.match(/<path[^>]*>/g).map((x) => (x.match(/ d="([^"]*)"/) || [])[1]), ['M0 -6.2V6.2']);
  const side = genIconHtml({ shape: 'mirror', colors: ['#e6194b', '#3cb44b'] });
  assert.deepEqual(side.match(/<path[^>]*>/g).map((x) => (x.match(/ d="([^"]*)"/) || [])[1]), ['M0 -6.2V0', 'M0 0V6.2'], 'a side between two corners: the same bar, in two halves');
  assert.ok(side.includes('stroke="#e6194b"') && side.includes('stroke="#3cb44b"'));
});

// p-1921d119-1217-1148: a row of the card says its generator as Play's list and Reload's do, by the chip of its
// Fenchel–Nielsen name; the set selector's glyphs are the rows' own marks; n-1216-142339: Clear unticks "Any permutation".
test('p-1921d119-1217-1148 / n-1216-142339: the card names a generator by its chip, the selector draws the rows\' marks, and Clear puts the box of permutations down', () => {
  const src = tcSrc(), css = read('src/page.css');
  // a set's glyphs with the generators' names: one for each generator, each the mark of that generator's chip
  for (const sig of ['*642', '*2223', '23*', '3333', '2223', '*632', '4*2', 'o', 'xx', '*532', '332', '3*2']) {
    tcClear();
    const m = makeModel(sig), base = baseFluidDomain(m), grp = tcGroup(base), sets = tcGenSets(base);
    const namer = createGenNamer(m, base, grp.p0);
    for (const set of sets) {
      const names = namesOf(namer, set), diag = setDiagramHtml(set, names);
      assert.equal((diag.match(/<svg class="tc-gdiag"/g) || []).length, set.length, `${sig} (${setLabel(set)}): one glyph for each generator`);
      names.forEach((n) => assert.ok(diag.includes(genIconHtml(n.icon, 'tc-gdiag')), `${sig}: the glyph of ${n.label} is the mark of its row's chip`));
      // and the row's chip itself: the mark, then the name, each part in its feature's colour
      for (const n of names) {
        const chip = genChipHtml(n);
        assert.ok(chip.startsWith('<span class="gen-chip">') && chip.includes(genIconHtml(n.icon)) && chip.includes('<span class="gen-name">'), `${sig} ${n.label}: a chip`);
        assert.equal(chip.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&'), n.label, `${sig}: the chip reads "${n.label}"`);
      }
    }
  }
  // what the checks read of a generator is as it was, with the name added (the row itself is read in test/gen-names.test.js)
  assert.match(src, /gens: view\.gens\.map\(\(g, i\) => \(\{ name: nameOf\(g, view\.set\), label: shown\(view, i\)\.label, what: genLabel\(g\.what\),/);
  assert.doesNotMatch(css, /\.tc-name \{[^}]*background/, 'no badge behind the name: the chip is the mark and the name');
  assert.match(css, /\.gen-name \{[^}]*font-weight: 700;/, 'the name is bold, as the cut cards write a feature\'s');
  // Clear: with "Any permutation" on, the colouring is put down and the box with it, where the surface takes offsets
  assert.match(src, /else if \(v\.a\.generic && v\.turn\) put\(\{ n: countOpen\(v\.rows, v\.k, v\.n\) \? v\.n : v\.turn, col: new Array\(v\.k\)\.fill\(0\), generic: false, perms: \[\] \}\);/);
});

test('tcKeyOff says the same across rebuilt base domains of the same surface', () => {
  tcClear();
  const sig = '*642';
  const m1 = makeModel(sig), b1 = baseFluidDomain(m1);
  const m2 = makeModel(sig), b2 = baseFluidDomain(m2);
  assert.equal(tcKeyOff(m1, b1, { still: false }), '');
  assert.equal(tcKeyOff(m2, b2, { still: false }), '');
  const mRigid = makeModel('532'), bRigid = baseFluidDomain(mRigid);
  assert.equal(tcKeyOff(mRigid, bRigid, { still: false }), 'No offsets here');
  const mStillOnly = makeModel('(11).'), bStillOnly = baseFluidDomain(mStillOnly);
  assert.equal(tcKeyOff(mStillOnly, bStillOnly, { still: false }), '');
  assert.equal(tcKeyOff(mStillOnly, bStillOnly, { still: true }), 'No offsets here');
});

test('the card names a generator by the feature it belongs to now: a slider that puts another mirror in its place writes the card again', async (t) => {
  // (it went by the generators' kinds alone. On ∗3232 four mirrors stay four mirrors all along the slider, and from a length of some 2.3
  //  on the second row is another one of them; and a card written while the piece was a step behind said Mirror 1, Mirror 2 …)
  const { createTcDialog } = await import('../src/tc-ui.js'), { setLen, cutsOf } = await import('../src/model.js'), { createGenNamer, namesOf } = await import('../src/gen-names.js');
  const { pop } = cardPage(t);
  tcClear();
  const m = makeModel('*3232');
  let base = baseFluidDomain(m);
  const named = (b) => namesOf(createGenNamer(m, b, tcGroup(b).p0), tcGenSets(b)[0]).map((n) => n.label);
  const card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false });
  try {
    card.open('color');
    const first = named(base), wrote = pop.innerHTML;
    assert.deepEqual(card.state().gens.map((g) => g.label), first);
    card.sync();
    assert.equal(pop.innerHTML, wrote, 'nothing has changed: the card is left as it is');
    setLen(m, cutsOf(m)[0].id, 2.6);
    // (the piece of a step before, as while the slider runs, and then its own)
    for (const own of [false, true]) {
      if (own) base = baseFluidDomain(m); else base = { ...base };
      card.sync();
      const now = card.state().gens.map((g) => g.label);
      if (own) assert.deepEqual(now, named(base));
      for (const name of now) assert.ok(pop.innerHTML.includes(name), `${name} stands in the card`);
    }
    assert.notDeepEqual(card.state().gens.map((g) => g.label), first, 'the four are not in the order they were in');
    assert.ok(!pop.innerHTML.includes('Mirror 1'), 'and none is without its name');
  } finally { card.close(); }
});

test('where not all generators of a surface could be found the card says so, in the way it says what the fluid cannot do; and on no other surface', async (t) => {
  // (two mirrors of four corners each, slid so that a wall is 32 units off: a double has no digits left for it. On no name and after no Cut of the tests is any of them missing: gens-after-cuts.test.js, tc-walls.test.js)
  const { createTcDialog } = await import('../src/tc-ui.js'), { pop } = cardPage(t);
  tcClear();
  for (const [words, lacks] of [['k=*4243*8348&p=k0-k1-c2.c2-k2-c3.c3-k3-c4.c1-c1t-c4.k4-k5-c5.c5-k6-c6.c6-k7-c7.c1-c1t-c7&c=2.4_0_1_c0/2.4_0_2_a0/0.6116_0_3_a0/3.31457_0.25_4_a0/6.12583_0_5_a1/0.60039_0_6_a1/1.21538_0.25_7_a1', true], ['k=oooo', false], ['k=*345*345', false], ['k=*632', false], ['k=x', false], ['k=532', false], ['k=ff', false]]) {
    const m = decode(words), base = baseFluidDomain(m), card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false });
    try {
      card.open('color');
      const line = /<p class="tc-note([^"]*)"[^>]*>([^<]*)<\/p>/.exec(pop.innerHTML);
      assert.equal(line[2] === 'Not all generators were found.', lacks, `${words}: "${line[2]}"`);
      if (lacks) assert.equal(line[1], ' warn');
    } finally { card.close(); }
  }
  tcClear();
});

test('a press on a chip writes the card once, whatever it changes, and what the fluid then says of its copies does not write it again', async (t) => {
  // (the assignment that a press puts on had the card written for it, and the press wrote it once more: two layouts of the card
  //  in one task, and a third a moment later as the fluid told how many copies it runs on, which the card does not say. His ask
  //  of Wed 23 Dec 2026, "drops in frames, hitches")
  const { createTcDialog } = await import('../src/tc-ui.js');
  const { pop, writes, press } = cardPage(t);
  tcClear();
  const m = makeModel('*2223'), base = baseFluidDomain(m), sig = tcSigOf(m);
  const card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false });
  try {
    card.open('color');
    assert.equal(writes(), 1, 'the card opens with one writing');
    const n = card.state().gens.length;
    for (const [what, data, now] of [
      ['a count of colours', { act: 'n', val: '4' }, (s) => s.n === 4],
      ['a colour of one generator', { act: 'col', gen: '0', val: '2' }, (s) => s.gens[0].col === 2],
      ['a count of delays', { act: 'm', val: '4' }, (s) => s.m === 4],
      ['a delay of one generator', { act: 'time', gen: '1', val: '2' }, (s) => s.gens[1].time === 2],
      ['time turned round in one generator', { act: 'dir', gen: '0', val: '1' }, (s) => s.gens[0].back],
      ['the colours cleared', { act: 'none' }, (s) => s.gens.every((g) => !g.col)],
      ['the other set of generators', { act: 'set', val: '1' }, (s) => s.set === 1 && s.gens.length !== n],
    ]) {
      press(data);
      assert.ok(now(card.state()), `${what}: on the card now, ${JSON.stringify(card.state())}`);
      assert.equal(writes(), 1, `${what}: one writing`);
      // (the fluid takes the assignment up a frame or two later, and the card looks again)
      tcSetInfo({ sig, index: 4 });
      card.sync();
      assert.equal(writes(), 0, `${what}: the number of the fluid's copies is nothing that the card says`);
    }
    tcSetInfo({ sig, problem: 'It did not close.' });
    card.sync();
    assert.ok(writes() === 1 && pop.innerHTML.includes('It did not close.'), 'what the fluid cannot do is, and is written once');
  } finally { card.close(); tcClear(); tcSetInfo({ sig: '', problem: '', index: 1 }); }
});

test('a press on what is on already puts nothing on, neither an offset, nor a count, nor a set of generators, and is told as one that changed nothing', async (t) => {
  // (an assignment put on is another one to the fluid, by its number. Until Sat 26 Dec 2026 a press on the lit ½ of ∞∞ under a
  //  time reversal had the Jets solved again, 1,764 steps and 4 s behind their bar, and one on the lit count of colours took
  //  the permutations off)
  const { createTcDialog } = await import('../src/tc-ui.js');
  for (const [sig, text] of [['ii', ''], ['ii', 'c2.1_t2.r1'], ['*642', 't4.r1.0.r2'], ['*333', 'c2.1.1.1_t3.r1.r2.r0'], ['*2223', 'g1_t2.1.1.r0'], ['3333', 'p3.012.120.201']]) {
    tcClear();
    const { pop, writes, press } = cardPage(t), m = makeModel(sig), base = baseFluidDomain(m);
    if (text) tcSet({ ...tcParse(text), sig: tcSigOf(m) });
    const card = createTcDialog({ pop, page: { view: { m } }, getBase: () => base, overlay: null, still: () => false });
    try {
      card.open('color'); writes();
      assert.equal(tcText(), text, 'an assignment that the group takes');
      const uid = tcUid(), { n, m: parts, set, gens, generic } = card.state(), told = [];
      window.dispatchEvent = (ev) => told.push(`${ev.detail.control} ${ev.detail.reason}`);
      for (const key of [{ act: 'n', val: n }, { act: 'm', val: parts }, { act: 'set', val: set }, ...gens.flatMap((g, gen) => [{ act: 'time', gen, val: g.time }, ...(generic ? [] : [{ act: 'col', gen, val: g.col }])])]) {
        press(Object.fromEntries(Object.entries(key).map(([k, v]) => [k, String(v)])), true);
        assert.deepEqual([tcText(), tcUid(), writes(), told.splice(0)], [text, uid, 1, [`tc-${key.act} on`]], `${sig} ${text}: ${JSON.stringify(key)}`);
      }
      // (another value is no such press)
      press({ act: 'n', val: String(n === 4 ? 2 : 4) });
      assert.deepEqual(told, []);
    } finally { card.close(); tcClear(); }
  }
});
