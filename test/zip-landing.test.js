// Zip it up goes from one shape to the next without a leap: what a zip leaves open is drawn off into a loop of its own and goes over
// the sheet to where the next picture has it (src/vendor/zipper/zipper/lie.js, moves.js).
// His note of Wed 23 Dec 2026, 17:40, on oo (n-1223-174055): "the third step when the handles get merged. The other parts just jump to the
// other side, so I want the animation to be done so there are no fast jumps ... the other lines should just gradually migrate to make
// the hole on the other side ... I want to get rid of the strong jumps I see when I go between shapes."
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createProxyMockGl } from './_gl-mock.js';
import { swapGlobals } from './_dom.js';
import { createZipView, stepsOf, stepCountOf, phasesOf } from '../src/zipview.js';
import { partAt } from '../src/ziprail.js';
import { patchOf } from '../src/zipword.js';
import { parseSignature, makeModel, featuresOf } from '../src/model.js';
import { FAMOUS } from '../src/famous-data.js';
import { zips } from '../src/vendor/zipper/zipper/engine.js';
import { THEME } from '../src/vendor/zipper/theme.js';
import { buildScene, ballOf, rimKeys, slots } from '../src/vendor/zipper/zipper/view.js';
import { createRenderer } from '../src/vendor/zipper/render3d.js';
import { SURF_VS, SURF_FS, DEPTH_VS, DEPTH_FS, MOST_CUTS, withCuts } from '../src/vendor/zipper/render3d-shaders.js';

/** Beside the catalogue, whose list this is: what it has not, and larger ones. */
const TYPED = ['o33', '33*23', '2*2*2', 'o*23', 'oo2*', 'o2222', '*23*', '*23*45', 'of*2', 'xff', 'o2x', '2x*', '333*', '(12).', 'oxx', 'ooo**', 'xxxx', 'oo2222', 'f**2*', 'off*23**23', 'xxxxxxxxxxxx', '************', '22fx', '22*x', '333xx', '2**xx', '2xxxx'];
/** One surface or two of each kind, to be followed from picture to picture: handles, cone points beside them, cusps, funnels, mirrors with and without corners, crosscaps. */
const SOME = ['oo', 'oooo', 'o33', 'oiii', '2222', '23i', 'fff', 'off', '*22*', '2*32', '333*i', '*23*45', 'xx', 'xxx', 'o2x'];
const patchFor = (sig) => { const s = parseSignature(sig); return s.orders ? patchOf(featuresOf(makeModel(s))) : null; };
/** Every surface that is zipped, with its steps. (× is one film, the unfolding's own: zip-unfold.test.js) */
const ZIPPED = [...new Set([...FAMOUS.entries.map((e) => e.ascii), ...TYPED])].map((sig) => ({ sig, patch: patchFor(sig) })).filter(({ sig, patch }) => patch && sig !== 'x' && stepCountOf(patch)).map((z) => ({ ...z, steps: stepsOf(z.patch) }));

// (each pair has a colour of its own here, so that a line says whose it is)
const colours = new Map(), colorOf = (id) => { if (!colours.has(id)) colours.set(id, [(colours.size + 1) / 997, 0.5, 0.25]); return colours.get(id); };
const inkOf = (id) => colorOf(id).map((x) => x.toFixed(5)).join();
/** And what stands: the rims of mirrors and funnels, and the lines where handles and crosscaps have been zipped, by the two colours that these have. */
const STANDS = ['ink', 'soft'];
for (const name of STANDS) colours.set(name, THEME[name]);
/** An arrowhead: barb, tip, barb, a sharp turn. (A short stretch of a rim has three points as well.) */
const isHead = (p) => p.length === 9 && (p[3] - p[0]) * (p[6] - p[3]) + (p[4] - p[1]) * (p[7] - p[4]) + (p[5] - p[2]) * (p[8] - p[5]) < 0;
/** The lines of a scene as it stands, by their colour: points no more than 0.01 apart. */
function inks(scene) {
  const by = new Map();
  for (const l of scene.lines()) {
    if (isHead(l.points) || !((l.alpha ?? 1) > 0.01)) continue;
    const k = l.color.map((x) => x.toFixed(5)).join(), out = by.get(k) || by.set(k, []).get(k), p = l.points;
    for (let i = 0; i + 5 < p.length; i += 3) { const d = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]), n = Math.max(1, Math.ceil(d / 0.01)); for (let j = 0; j <= n; j++) out.push([0, 1, 2].map((c) => p[i + c] + ((p[i + 3 + c] - p[i + c]) * j) / n)); }
  }
  return by;
}
/** The farthest that a point of A (every third is asked) is from B. Within 0.004 is there: the two lines are listed alike, so most points find their own at once. */
function far(A, B) {
  let most = 0;
  for (let i = 0; i < A.length; i += 3) {
    const a = A[i], from = Math.floor((i * B.length) / A.length);
    let d = Infinity;
    for (let j = 0; j < B.length && d > 1.6e-5; j++) { const b = B[(from + j) % B.length], q = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2; if (q < d) d = q; }
    if (d > most) most = d;
  }
  return Math.sqrt(most);
}
/** How far the farthest point of a pair's line is from that pair's line in the other picture, over the pairs `ids`; -> [ball radii, the pair]. */
const leap = (A, B, ids) => { let most = [0, '']; for (const id of ids) { const a = A.get(inkOf(id)), b = B.get(inkOf(id)); if (!a || !b) continue; const d = Math.max(far(a, b), far(b, a)); if (d > most[0]) most = [d, id]; } return most; };
/** The pairs that a state still has to zip. */
const pairsOf = (state) => new Set(state.comps.flatMap((c) => c.rims.flat()).filter((e) => e.s).map((e) => e.id));
const resting = ({ hist }, k) => { const { scene } = buildScene(hist[k].state, hist[k].looks, { colorOf }); scene.finish(); return inks(scene); };

test('from phase to phase, and from the last of a zip to the picture it lands on, no edge that is still to be zipped leaps, and nothing that stands on the ball: every surface of the catalogue that is zipped, and typed ones', () => {
  const bad = []; let borders = 0, most = 0;
  for (const { sig, patch, steps } of ZIPPED) steps.steps.forEach((s, e) => {
    const before = pairsOf(s.before), left = pairsOf(s.after);
    let last = resting(steps, e);
    const at = (now, where, ids) => { const [d, id] = leap(last, now, [...ids, ...STANDS]); borders++; most = Math.max(most, d); if (d > 0.012) bad.push(`${sig}, zip ${s.id}, ${where}: ${id} ${d.toFixed(3)}`); };
    phasesOf(s, colorOf, patch.zips.get(s.id)).forEach((ph, i) => {
      if (!ph.scene) return;
      ph.step(0); ph.scene.finish(); at(inks(ph.scene), `phase ${i} begins`, ph.over ? left : before);
      ph.step(1); ph.scene.update(); last = inks(ph.scene);
    });
    at(resting(steps, e + 1), 'it lands', left);
  });
  assert.ok(ZIPPED.length > 100 && borders > 1000, `${borders} borders on ${ZIPPED.length} surfaces were looked at`);
  assert.equal(bad.length, 0, `${bad.length} of ${borders} (ball radii; the farthest ${most.toFixed(2)}): ` + bad.slice(0, 12).join('; '));
});

test('within a phase no edge goes farther than an eye can follow from one of 60 pictures a second to the next: 0.045 of the ball\'s radius, and 0.075 while the flat patch is blown up', () => {
  const bad = []; let phases = 0;
  for (const { sig, patch, steps } of ZIPPED.filter((z) => SOME.includes(z.sig))) for (const s of steps.steps) phasesOf(s, colorOf, patch.zips.get(s.id)).forEach((ph, i, row) => {
    if (!ph.scene) return;
    phases++;
    const pictures = Math.round(60 * ph.seconds), ids = pairsOf(s.before), most = s.looks0[0].kind === 'poly' && i === 0 ? 0.075 : 0.045;
    ph.step(0); ph.scene.finish();
    let last = inks(ph.scene);
    // (four pictures at a time: enough to see how fast it goes)
    for (let k = 4; k <= pictures; k += 4) { ph.step(k / pictures); ph.scene.update(); const now = inks(ph.scene), [d, id] = leap(last, now, ids); if (d / 4 > most) bad.push(`${sig}, zip ${s.id}, phase ${i} of ${row.length} at ${(k / pictures).toFixed(2)}: ${id} ${(d / 4).toFixed(3)}`); last = now; }
  });
  assert.ok(phases > 120, `${phases} phases`);
  assert.equal(bad.length, 0, `${bad.length} (ball radii a picture): ` + bad.slice(0, 12).join('; '));
});

/** An element of the page, or its canvas, as far as Zip it up's view asks for one. */
const el = (own) => ({ style: { setProperty() {} }, dataset: {}, clientWidth: 1000, clientHeight: 800, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 800 }), addEventListener() {}, setAttribute() {}, hasAttribute: () => true, focus() {}, ...own });
/** A page for the view, or for its renderer, in which no frame comes by itself. */
const noFrames = (t) => { const page = swapGlobals({ window: { addEventListener() {} }, requestAnimationFrame: () => 0, cancelAnimationFrame() {} }); t.after(() => { page.restore(); }); };

test('the points on the ball go along, as the view itself has them, and the stretches of the mirrors: where a phase or a picture begins the tip of no cone point and of no corner leaps, none goes farther from one picture to the next than 0.055 of the ball\'s radius, and no zip makes the ball smaller', (t) => {
  // (a cone point that stood at its place from the first moment of the way over leapt by half a radius and more, and no line of a pair says so)
  noFrames(t);
  const gl = createProxyMockGl(), view = createZipView({ root: el(), stageEl: el(), canvas: el({ getContext: () => gl, parentElement: el() }), cap: el(), next: el(), count: el() }), leaps = [], dashes = [], eyes = []; let borders = 0, pictures = 0, R = 1;
  // (the middle of a stretch stands for it: a mirror's and a funnel's edge is there once. What is not in the picture is as far as can be)
  const tipsAt = (x) => { view.to(x); const { cones, corners, edges } = view.state(), free = edges.filter(({ id }) => /^[me]/.test(id)).map(({ id, at }) => ({ id, tip: at })); return new Map([...cones, ...corners, ...free].map((c) => [c.id, (c.tip || [Infinity, 0]).map((q) => q / R)])); };
  const goes = (A, B) => { let most = [0, '']; for (const [id, p] of A) { const q = B.get(id), d = q ? Math.hypot(p[0] - q[0], p[1] - q[1]) : 0; if (d > most[0]) most = [d, id]; } return most; };
  for (const { sig, patch, steps } of ZIPPED) {
    if (![...patch.zips.values()].some((z) => z.kind === 'cone' || z.kind === 'cusp' || z.tips?.length)) continue;
    view.open(patch, { at: 0 });
    const { pre, steps: end } = view.state(), rounds = steps.steps.map((_, e) => { view.to(pre + e + 1); return view.state().ball.r; });
    R = rounds[0];
    if (Math.max(...rounds) - Math.min(...rounds) > 0.2) eyes.push(`${sig}: ${rounds.join(', ')} px`);
    steps.steps.forEach((s, e) => {
      const row = phasesOf(s, colorOf, patch.zips.get(s.id)).filter((ph) => ph.scene), count = Math.round(60 * row.reduce((sum, ph) => sum + ph.seconds, 0));
      row.forEach((ph, i) => { const x = pre + e + partAt(row, i, 1), [d, id] = goes(tipsAt(x - 1e-4), tipsAt(x)); borders++; if (d > 0.01) leaps.push(`${sig}, zip ${s.id}, as phase ${i} of ${row.length} ends: ${id} ${d.toFixed(2)}`); });
      if (!SOME.includes(sig)) return;
      let last = tipsAt(pre + e);
      for (let k = 4; k <= count; k += 4) { const now = tipsAt(pre + e + k / count), [d, id] = goes(last, now); pictures++; if (d / 4 > 0.055) dashes.push(`${sig}, zip ${s.id} at ${(k / count).toFixed(2)}: ${id} ${(d / 4).toFixed(3)}`); last = now; }
    });
    assert.equal(pre + steps.steps.length, end, sig);
  }
  view.close({ now: true });
  assert.ok(borders > 900 && pictures > 900, `${borders} borders and ${pictures} pictures were looked at`);
  for (const [bad, what] of [[leaps, 'leaps'], [dashes, 'dashes'], [eyes, 'balls that change their size']]) assert.equal(bad.length, 0, `${bad.length} ${what} (ball radii): ${bad.slice(0, 12).join('; ')}`);
});

test('what a zip leaves over has a round hole of its own on the way, with the whole word of the hole it becomes on its rim, that touches the pair\'s line in one point; and the pair\'s hole has nothing else on it', () => {
  let loops = 0;
  for (const { sig, patch, steps } of ZIPPED) for (const s of steps.steps) {
    const row = phasesOf(s, colorOf, patch.zips.get(s.id)).filter((ph) => ph.scene), over = row.findIndex((ph) => ph.over), shut = row[over - 1], fresh = s.info.newRims.map((r) => s.after.comps[0].rims[r]);
    for (const ph of [shut, row[over]]) for (const u of [0, 0.5, 1]) {
      ph.step(u); if (ph.scene.positions) ph.scene.update(); else ph.scene.finish();
      const cuts = ph.scene.cuts();
      assert.equal(cuts.length, fresh.length, `${sig}, zip ${s.id}: a hole for each rim that is left`);
      for (const c of cuts) for (const p of c.rim) assert.ok(Math.abs(Math.hypot(p[0] - c.p[0], p[1] - c.p[1], p[2] - c.p[2]) - c.size) < 2e-3, `${sig}, zip ${s.id}: its line runs where the sheet is cut`);
      // (an edge is on a hole's rim if all of its line is where the sheet is cut)
      const onRim = (c, q) => { for (let k = 0; k < q.length; k += 3) if (Math.abs(Math.hypot(q[k] - c.p[0], q[k + 1] - c.p[1], q[k + 2] - c.p[2]) - c.size) > 4e-3) return false; return true; };
      const on = (c) => ph.scene.lines().filter((l) => l.edge && onRim(c, l.points)).map((l) => l.edge).sort();
      const words = fresh.map((rim) => rim.map((e) => e.id).sort().join()).sort();
      assert.deepEqual(cuts.map((c) => on(c).join()).sort(), words, `${sig}, zip ${s.id}, ${ph.over ? 'over' : 'shut'} at ${u}`);
      loops += cuts.length;
      if (ph === shut && u === 1) for (const c of cuts) {
        const pair = inks(ph.scene).get(inkOf(s.id)), near = Math.min(...pair.map((q) => Math.hypot(q[0] - c.p[0], q[1] - c.p[1], q[2] - c.p[2])));
        assert.ok(Math.abs(near - c.size) < 0.01, `${sig}, zip ${s.id}: the loop touches the pair's line (${(near - c.size).toFixed(3)} apart)`);
      }
    }
  }
  assert.ok(loops > 1000, `${loops} loops`);
});

test('the two holes that the first pair of a handle leaves are neighbours, for the tube that joins them next', () => {
  let handles = 0;
  for (const { sig, steps } of ZIPPED) for (const s of steps.steps) {
    if (s.info.kind !== 'handle') continue;
    handles++;
    const { tubes } = s.looksAfter[0], { a, b } = tubes[tubes.length - 1], sites = new Set(s.looks0[0].rims.values());
    assert.ok(sites.has(a) && sites.has(b), `${sig}, zip ${s.id}: the handle stands where its two holes were`);
  }
  assert.ok(handles > 20, `${handles} handles`);
});

test('what is zipped next is in front: the holes that its pair is on face the eye in the picture before it, on every surface', () => {
  // (until the ball turned to them they were farther off in 53 of these 290 pictures, by up to 172 degrees: on oooo behind the ball from its sixth picture on)
  const up = (55 * Math.PI) / 180, eye = [0, -Math.cos(up), Math.sin(up)], bad = []; let pictures = 0;
  for (const { sig, steps } of ZIPPED) steps.steps.forEach((s, e) => {
    const { state, looks: [look] } = steps.hist[e];
    if (look.kind !== 'ball') return;
    const keys = rimKeys(state.comps[0]), L = ballOf(slots(1).list[0], 20, look);
    for (const q of zips(state).get(s.id)) { const { n } = L.sites[look.rims.get(keys[q.r])].site, off = (180 / Math.PI) * Math.acos(n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2]); if (off > 60) bad.push(`${sig}, before zip ${s.id}: ${off.toFixed(0)}`); }
    pictures++;
  });
  assert.ok(pictures > 200, `${pictures} pictures`);
  assert.deepEqual(bad, []);
});

test('the renderer cuts the loops\' holes into the sheet of Zip it up\'s pane alone: its colour and its depth end at the same round line, and Unfold\'s programs are as they were', () => {
  for (const program of [[SURF_VS, SURF_FS], [DEPTH_VS, DEPTH_FS]]) {
    const [vs, frag] = withCuts(program), cut = `in highp vec3 vAt;\nuniform highp vec4 uCut[${MOST_CUTS}];\n`, asks = `\n  for (int i = 0; i < ${MOST_CUTS}; i++) if (distance(vAt, uCut[i].xyz) < uCut[i].w) discard;`;
    assert.equal(vs.replace('out highp vec3 vAt;\n', '').replace('\n  vAt = aPos;', ''), program[0], 'the vertex program, and beside it where the point is');
    assert.ok(vs.includes('out highp vec3 vAt;\nvoid main() {\n  vAt = aPos;') && frag.includes(cut + 'void main() {' + asks), 'both parts are there');
    assert.equal(frag.replace(cut, '').replace(asks, ''), program[1], 'the fragment program, and first of all the cut');
  }
  const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  assert.match(read('vendor/zipper/stage.js'), /createRenderer\(canvas, \{ labelLayer, cuts: true, isUsed \}\)/);
  assert.ok(!/cuts/i.test(/createRenderer\([^;]*;/.exec(read('unfoldview.js'))[0]), 'Unfold asks for no cuts');
  assert.ok(ZIPPED.every(({ steps }) => steps.steps.every((s) => s.info.newRims.length <= MOST_CUTS)), 'no zip leaves more holes than can be cut');
});

test('whenever the sheet is drawn, its depth or its colour, the card has the holes as they are now', (t) => {
  noFrames(t);
  // (with the holes left out of the depth the sheet kept its front face there, and what is behind the hole was not drawn)
  const inner = createProxyMockGl(), told = new Map(), drawn = []; let now = null;
  const own = {
    getActiveUniform: (p, i) => { const { name } = inner.getActiveUniform(p, i); return { name: name === 'uCut' ? 'uCut[0]' : name }; },      // (a card names a list of numbers so)
    useProgram: (p) => { now = p; }, uniform4fv: (at, v) => { if (at?.name === 'uCut[0]') told.set(now, [...v]); }, drawElements: () => { drawn.push([now, told.get(now)?.map((x) => Math.round(100 * x) / 100)]); },
  };
  const gl = new Proxy(inner, { get: (g, k) => own[k] ?? g[k] }), R = createRenderer(el({ getContext: () => gl, parentElement: el() }), { cuts: true });
  R.setSurface({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), indices: new Uint32Array([0, 1, 2]) });
  R.setFrame({ center: [0, 0, 0], radius: 1 }, true);
  for (const holes of [[{ p: [0.25, 0.25, 0], size: 0.1 }], [{ p: [0.5, 0.25, 0], size: 0.2 }, { p: [0, 0.25, 1], size: 0.3 }], []]) {
    drawn.length = 0;
    R.setCuts(holes); R.render();
    const want = [...holes.flatMap((h) => [...h.p, h.size]), ...new Array(8).fill(0)].slice(0, 4 * MOST_CUTS);
    assert.equal(new Set(drawn.map(([p]) => p)).size, 2, 'the depth and the colour of the sheet');
    for (const [, cut] of drawn) assert.deepEqual(cut, want, `${holes.length} holes`);
  }
});
