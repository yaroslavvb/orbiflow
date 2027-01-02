// A budget for every view (tools/perf/budget.mjs, tools/lib/budget.mjs, data/budgets.json), as far as Node can tell: which views there are, which of them the gate asks, and what is said of one that asks for more than it did. The class: the
// page's own lists, so that a print or a chart that comes to them is in the table with no other edit; and each way that a run can part from its budgets. What the page asks for is counted in a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { beside, budgetPage, cellOf, cellsOf, dearest, edgesOf, judged, nightOrder, NUMBERS, openedAs, overOf, overWords, packed, PHASES, sampleOf, told, unpacked, viewsOf } from '../tools/lib/budget.mjs';
import { countingPage, mapOf, UNITS } from '../tools/lib/frame-count.mjs';
import { takesTc } from '../src/print-kinds.js';
import { LATER_PRINTS } from '../tools/lib/sharp-layers.mjs';
import { listsOf } from '../tools/lib/sharp-layers-lists.mjs';

const lists = await listsOf(), views = viewsOf(lists), file = JSON.parse(fs.readFileSync(new URL('../data/budgets.json', import.meta.url), 'utf8')), budgets = unpacked(file.cells), named = (re) => views.filter((v) => re.test(v.name));

test('every print that a surface has is in every chart of every kind of surface, and what lies over a picture has views of its own', () => {
  assert.equal(new Set(views.map((v) => v.name)).size, views.length);
  for (const [sig, kind] of [['3333', 'H'], ['632', 'wallpaper'], ['*532', 'centro'], ['22i', 'frieze'], ['5.', 'rosette'], ['ff', 'tube']]) for (const chart of lists.chartsOf(kind)) for (const print of lists.prints) assert.equal(views.some((v) => v.name === `pattern/${sig}/${chart}/${print}`), lists.has(sig, print), `${sig} ${chart} ${print}`);
  for (const stage of ['page', 'scissors', 'lit', 'marks', 'ways', 'cards', 'tc', 'far', 'surface', 'surface-scissors', 'unfold-opens', 'unfold-tile', 'unfold-copies', 'unfold-end', 'zip']) assert.ok(named(new RegExp(`^${stage}(/|$)`)).length, stage);
  for (const sig of ['*642', '23i']) assert.deepEqual(views.filter((v) => v.name.startsWith(`more/${sig}/`)).map((v) => v.name.split('/')[2]), lists.prints.filter((p) => lists.has(sig, p)), `${sig}: what the page opens on, and a cusp`);
  assert.ok(views.every((v) => v.phases.length && (v.phases.length > 1 ? v.phases[0] === 'rest' : ['ways', 'cards'].includes(v.phases[0]))));
  assert.deepEqual(named(/^page$/)[0].phases, PHASES);
});

test('no view is of a print that its surface has not, for the page shows another there: a stage of a rosette has the next print of the list that it has', () => {
  const of = (v) => new URLSearchParams(v.hash), sigs = ['*642', '3333', '632', '*532', '22i', '5.', '23i'];
  assert.ok(!lists.has('5.', 'pebbles') && !lists.has('632', 'pants') && lists.has('5.', 'jets') && lists.has('23i', 'pants'), 'the page has such pairs');
  for (const v of views) if (of(v).get('print')) { assert.ok(lists.has(of(v).get('k'), of(v).get('print')), v.name); assert.ok(v.name.startsWith('tc/') || v.name.endsWith(`/${of(v).get('print')}`), `${v.name}: ${v.hash}`); }
  for (const stage of ['surface', 'surface-scissors', 'zip', 'unfold-opens', 'unfold-tile', 'unfold-copies', 'unfold-end', 'scissors', 'lit', 'marks']) assert.ok(views.some((v) => v.name.startsWith(`${stage}/5./`)), `${stage} of a rosette`);
  assert.ok(sigs.every((sig) => views.some((v) => of(v).get('k') === sig)));
});

test('a print and a chart that are added to the page are in the table with no other edit, and the gate asks for one of each', () => {
  const more = viewsOf({ prints: [...lists.prints, 'moss'], chartsOf: (kind) => [...lists.chartsOf(kind), ...(kind === 'H' ? ['gnomon'] : [])], has: (sig, print) => print === 'moss' || lists.has(sig, print) }), sample = sampleOf(more);
  assert.ok(more.filter((v) => v.name.endsWith('/moss')).length > 30); assert.equal(more.filter((v) => /^pattern\/3333\/gnomon\//.test(v.name)).length, lists.prints.filter((p) => lists.has('3333', p)).length + 1);
  assert.ok(sample.some((v) => /print=moss/.test(v.hash)) && sample.some((v) => /chart=gnomon/.test(v.hash)));
});

test('a print that came to the list later, as the Waves did, has views of its own wherever the others have them, Time + Color too where it takes that, and leaves theirs, their order and the ones that the gate asks for as they were', () => {
  const later = Object.keys(LATER_PRINTS), isLater = (v) => later.includes(new URLSearchParams(v.hash).get('print')), before = viewsOf({ ...lists, prints: lists.prints.filter((p) => !later.includes(p)) });
  assert.deepEqual(views.filter((v) => !isLater(v)), before);
  assert.deepEqual(sampleOf(views).filter((v) => !isLater(v)).map((v) => v.name), sampleOf(before).map((v) => v.name)); assert.equal(sampleOf(views).filter(isLater).length, later.length, 'and one of each');
  // (the Checkerboard is on the surfaces of mirrors alone, and has the views of those)
  const stages = (p) => (p === 'checker' ? ['far', 'more', 'pattern', 'unfold-copies', 'unfold-tile'] : ['far', 'more', 'pattern', 'surface', 'surface-scissors', ...(takesTc(p) ? ['tc'] : []), 'unfold-copies', 'unfold-end', 'unfold-opens', 'unfold-tile', 'zip']);
  for (const p of later) assert.deepEqual([...new Set(views.filter((v) => new URLSearchParams(v.hash).get('print') === p).map((v) => v.name.split('/')[0]))].sort(), stages(p), p);
});

test('the gate\'s sample is small, begins with what the page opens and with the generators lit, and has every stage, surface, chart and print', () => {
  const sample = sampleOf(views), of = (v, k) => new URLSearchParams(v.hash).get(k);
  assert.deepEqual(sample.slice(0, 2).map((v) => v.name).sort(), ['page', 'ways/*642/chain']);
  assert.ok(sample.length <= 40, `${sample.length} views: they are to be through within two minutes`);
  for (const k of ['k', 'chart', 'print']) for (const x of new Set(views.map((v) => of(v, k)).filter(Boolean))) assert.ok(sample.some((v) => of(v, k) === x), `${k}=${x}`);
  for (const stage of new Set(views.map((v) => v.name.split('/')[0]))) assert.ok(sample.some((v) => v.name.split('/')[0] === stage), stage);
});

test('a night goes through all of them, others first than the night before', () => {
  const nights = ['2027-01-04', '2027-01-05'].map((d) => nightOrder(views, d));
  for (const n of nights) assert.deepEqual(n.map((v) => v.name).sort(), views.map((v) => v.name).sort());
  const first = nights.map((n) => new Set(n.slice(0, 50).map((v) => v.name)));
  assert.equal([...first[0]].filter((v) => first[1].has(v)).length, 0);
});

// ---- a cell as the page gives it
const map = mapOf('<script>\n  // src/tc-over.js\n  a;\n  // src/smear.js\n  b;\n</script>'), zero = Object.fromEntries(Object.keys(UNITS).map((k) => [k, [0, 0]]));
const raw = (of, who = [], more = {}) => ({ of: { ...zero, ...of }, who, pictures: 24, painters: [['domain-gl', 0]], moments: 8, tier: 0, lines: { lines: 30000, by: { 'src/smear.js putPlace': 20000, 'src/tc-over.js heads': 10000 } }, ...more });
const quiet = cellOf(raw({ passes: [4, 5], px: [22.1e6, 23e6], paint: [1080, 1100] }), map), row = (cells, more = {}) => ({ klass: 'desktop', name: 'ways/*642/chain', hash: '', cells, errors: [], ...more });

test('a cell keeps its numbers, the canvas that most of it is drawn on, and who asked for the most of each', () => {
  const cell = cellOf(raw({ px: [22.14e6, 23e6], paint: [96301.5, 99000], sent: [2048, 2048] }, [{ on: '#tc-over', at: 'closeOutline@5', paint: 51600 }, { on: '#tc-over', at: 'closeOutline@5 heads@3', paint: 400 }, { on: '#c2', at: 'rim@3', paint: 10, px: 5 }, { on: '.chain-gl', at: 'fold@3', px: 22e6 }, { on: '.chain-gl', at: 'numbers', sent: 2048 }], { painters: [['domain-gl', 0], ['chain-gl', 1.4712]] }), map);
  assert.equal(cell.painter, 'domain-gl, chain-gl from 1.4712 on .chain-gl');
  assert.deepEqual([cell.n.px, cell.n.paint, cell.n.lines, cell.n.pictures, cell.most.paint], [22.1e6, 96300, 30000, 24, 99000]);
  assert.deepEqual(cell.by.paint, [['closeOutline (smear.js) on #tc-over', 52000], ['rim (tc-over.js) on #c2', 10]]);
  assert.deepEqual(cell.by.lines[0], ['putPlace (smear.js)', 20000]);
  assert.deepEqual(cell.by.sent, [['the numbers of its programs on .chain-gl', 2050]]);
  const opens = openedAs({ beats: 80, who: [], of: { ...zero, programs: [35, 9], allotted: [214e6, 1e6], sent: [1000, 1] } }, map);
  assert.deepEqual([opens.n.programs, opens.n.allotted, opens.n.sent], [35, 214e6, 80000]);
});

test('a glide that is lit and costs ninety times what the other generators do is over its budget, and it is said by how much and which layer has it', () => {
  const glide = cellOf(raw({ passes: [4, 5], px: [22.1e6, 23e6], paint: [96300, 99000] }, [{ on: '#tc-over', at: 'closeOutline@5', paint: 51600 }]), map), was = new Map([['desktop ways/*642/chain, glide', { painter: 'domain-gl', n: quiet.n }]]);
  const { over, fresh, cells } = judged([row({ glide })], was);
  assert.equal(cells, 1); assert.equal(fresh.length, 0);
  assert.deepEqual(over.map((o) => [o.at, o.over.map((x) => x.unit)]), [['desktop ways/*642/chain, glide', ['paint']]]);
  assert.equal(overWords(over[0].over[0]), 'calls of the 2D canvas: 96300 a frame for 1080 (1194 may be); 51600 of them by closeOutline (smear.js) on #tc-over');
  assert.deepEqual(judged([row({ glide: quiet })], was).over, []);
});

test('a number may be a twentieth over, and a little; fewer pictures are too few, and fewer of anything else is no fault', () => {
  const n = { ...quiet.n, passes: 100, px: 1e7 }, at = (more) => overOf({ n: { ...n, ...more }, by: {} }, n).map((o) => o.unit);
  assert.deepEqual(at({ passes: 106, px: 1.08e7 }), []); assert.deepEqual(at({ passes: 107 }), ['passes']); assert.deepEqual(at({ px: 1.09e7 }), ['px']);
  assert.deepEqual(at({ programs: 1 }), ['programs'], 'a program that is made while the picture moves is one too many');
  assert.deepEqual(at({ pictures: 12 }), ['pictures']); assert.deepEqual(at({ pictures: 23 }), []); assert.deepEqual(at({ passes: 3, px: 10, paint: 0 }), []);
  assert.deepEqual(at({ passes: 110, paint: 9e4 }), ['paint', 'passes'], 'what is the most over comes first');
});

test('a view that has no budget is held to what nine in ten of its kind have, one that the page shows no more is told, and another painter is no fault', () => {
  const many = new Map(Array.from({ length: 20 }, (_, i) => [`desktop pattern/${i}/disc/chain, drag`, { painter: 'domain-gl', n: { ...quiet.n, passes: i } }]));
  const cell = (passes) => cellOf(raw({ passes: [passes, passes] }), map), of = (passes, name = 'pattern/3333/disc/moss') => judged([row({ drag: cell(passes) }, { name })], many);
  assert.deepEqual(of(18).fresh, [{ at: 'desktop pattern/3333/disc/moss, drag', over: [] }]);
  assert.deepEqual(of(30).fresh[0].over.map((o) => o.unit), ['passes']);
  assert.deepEqual(judged([{ klass: 'desktop', name: 'pattern/3/disc/chain', stands: true, note: 'shows the jets in place of the chain', errors: [] }], many).gone, ['desktop pattern/3/disc/chain: shows the jets in place of the chain']);
  assert.deepEqual(judged([{ klass: 'desktop', name: 'pattern/none/disc/chain', stands: true, note: '', errors: [] }], many).gone, []);
  const other = judged([row({ drag: { ...cell(3), painter: 'chain-gl on .chain-gl' } }, { name: 'pattern/3/disc/chain' })], many);
  assert.deepEqual([other.over, other.painters], [[], [{ at: 'desktop pattern/3/disc/chain, drag', was: 'domain-gl', is: 'chain-gl on .chain-gl' }]]);
  assert.deepEqual(judged([row({ drag: { ...cell(3), painter: 'domain-gl on .chain-gl' } }, { name: 'pattern/3/disc/chain' })], many).painters, [], 'the same painter on the canvas that it always had');
});

test('two tables beside each other: what moved, either way, and by whom it is drawn; the dearest; and where one painter takes over from another', () => {
  const rest = cellOf(raw({}, [], { painters: [['domain-gl', 0]] }), map), zoom = cellOf(raw({ passes: [9, 9] }, [], { painters: [['domain-gl', 0], ['chain-gl', 1.47]] }), map), drag = cellOf(raw({ passes: [20, 20] }, [], { painters: [['2d-blur', 0]] }), map);
  const before = [row({ rest, zoom, drag })], after = [row({ rest, zoom: { ...zoom, n: { ...zoom.n, passes: 4 } }, drag: { ...drag, painter: 'domain-gl', n: { ...drag.n, programs: 2 } }, play: drag })], { both, moved } = beside(before, after);
  assert.equal(both, 3); assert.deepEqual(moved.map((m) => [m.at, m.more.map((o) => o.unit), m.less.map((o) => [o.unit, o.is, o.was]), m.painter]), [['desktop ways/*642/chain, zoom', [], [['passes', 4, 9]], undefined], ['desktop ways/*642/chain, drag', ['programs'], [], ['2d-blur', 'domain-gl']]]);
  assert.deepEqual(dearest(cellsOf(before), 'passes', 1).map((c) => c.at), ['desktop ways/*642/chain, drag']);
  assert.deepEqual(edgesOf(cellsOf(before)), [{ at: 'desktop ways/*642/chain, zoom', from: 'domain-gl', to: 'chain-gl', by: 'at 1.47 times' }, { at: 'desktop ways/*642/chain, drag', from: 'domain-gl', to: '2d-blur', by: 'as the drag begins' }]);
  const turns = cellOf(raw({}, [], { painters: [['2d-blur', 0], ['2d', 1]] }), map);
  assert.deepEqual(edgesOf(cellsOf([row({ rest, drag: turns })])).map((e) => `${e.from} -> ${e.to} ${e.by}`), ['domain-gl -> 2d-blur as the drag begins', '2d-blur -> 2d in the middle of the drag'], 'a drag that turns round stands for a moment');
});

test('the budgets are kept a line a view and read back as they were; and what goes to the page as text can be read by it', () => {
  const back = unpacked(packed([row({ glide: quiet, orbit: { ...quiet, painter: '' } }), row(null, { stands: true })]));
  assert.deepEqual([...back].map(([at, b]) => [at, b.painter, b.n]), [['desktop ways/*642/chain, glide', 'domain-gl', quiet.n], ['desktop ways/*642/chain, orbit', '', quiet.n]]);
  assert.deepEqual([told('px', 22.14e6), told('allotted', 214 * 1048576), told('paint', 96300), told('lines', 5580000), told('passes', 3.75), told('sent', 0)], ['22.1 million', '214 MB', '96300', '5580 thousand', '3.75', '0 kB']);
  for (const f of [budgetPage, countingPage]) assert.doesNotThrow(() => new Function(`(${f})`));
});

test('data/budgets.json has the numbers in the order that they are read in, a budget for every view that the gate asks for, and none for a view that is on no list', () => {
  assert.equal(file.schema, 'orbiflow-budgets/v1'); assert.deepEqual(file.numbers, NUMBERS); assert.ok(file.set[0].build && file.set[0].why && file.set[0].at);
  const names = new Set(views.map((v) => v.name)), kept = Object.keys(file.cells);
  assert.deepEqual(kept.filter((k) => !names.has(k.replace(/^(desktop|tablet|phone) /, ''))), []);
  const asked = [...sampleOf(views).map((v) => `desktop ${v.name}`), ...sampleOf(views).slice(0, 5).flatMap((v) => [`tablet ${v.name}`, `phone ${v.name}`])];
  assert.deepEqual(asked.filter((at) => !file.cells[at]), [], 'node tools/perf/budget.mjs --set \'<why>\'');
  for (const [at, b] of budgets) assert.ok(NUMBERS.every((k) => Number.isFinite(b.n[k]) && b.n[k] >= 0), at);
  // (the pixels under a mesh are asked of the card, and now and then it has no answer. Seventeen budgets of the night of 30 Dec 2026 had none for that, and each of those views would have been millions over the next time)
  assert.deepEqual([...budgets].filter(([at, { n }]) => !/, opens$/.test(at) && n.passes >= 1 && !n.px).map(([at]) => at), [], 'a picture that the card draws has pixels: what was set was counted in a run in which nobody could tell them');
});
