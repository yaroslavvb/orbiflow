// strip-level.test.js — a flat strip that something else comes to in the middle of the half turn of a mark (src/strip-level.js): 22∞, 2∗∞ and ∗22∞. Whatever came, the strip leapt to the height of a level one, by up to 604 px in one picture, and stayed aslant, up to 85 degrees, in the address too. Found in a pass
// over the page, Wed 30 Dec 2026 (Hub #664 and #673).
// The page's own camera, charts, hand and Play, by a clock turned by hand (_pattern-hand.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../src/hyp.js';
import { EUCLID_FRIEZES } from '../src/euclid-rosette.js';
import { applyViewEuclid, defaultEuclid, isStripLevel, viewTokenEuclid } from '../src/euclidean.js';
import { scene } from '../src/pattern.js';
import { halfTurnOf } from '../src/strip-level.js';
import { patternUnder, undoing } from './_pattern-hand.js';

const { PI } = Math, TURNS = ['22i', '2*i', '*22i'], SIZES = { laptop: [1717, 908], phone: [443, 771] };
/** A strip under a hand, its marks to be tapped, and how far the places about the pane's middle go in each picture: `steps`, their median, px. */
function strip(sig, chart, device) {
  const size = SIZES[device], type = device === 'laptop' ? 'mouse' : 'touch', S = patternUnder(sig, { chart, size, plays: true, playable: () => markAt() }), { disc, m } = S, { play } = S.parts, [w, h] = size, steps = []; S.parts.scene.looseWeave = () => null; let tapped = [0, 0];
  const marks = () => scene(m, 30, { cache: false }).cones.filter((c) => !c.port).map(({ p }) => ({ p, at: disc.toScreen([p[0], p[1], 1]) })).filter(({ at }) => at && at[0] > 0.04 * w && at[0] < 0.96 * w && at[1] > 0 && at[1] < h).sort((a, b) => a.at[0] - b.at[0]);
  const markAt = () => { const { z } = disc.toPoint(...tapped), near = marks().map(({ p }) => ({ p, d: Math.hypot(p[0] - z[0], p[1] - z[1]) })).sort((a, b) => a.d - b.d)[0]; return near && near.d * disc.scaleE < 26 ? { kind: 'turn', p: near.p.slice(0, 2), total: PI, swing: PI * Math.hypot(near.p[0], near.p[1]) } : null; };
  const around = [[0, 0], [113, 0], [-113, 0], [0, 113], [0, -113], [136, 136], [-136, -136]].map(([u, v]) => [w / 2 + u, h / 2 + v]).filter((p) => disc.toPoint(...p)), own = (p) => apply(undoing.E(m.st.view), disc.toPoint(...p).p);
  /** One picture, with what comes in it. own: how far the hand itself goes in it, px. */
  const picture = (acts = () => {}) => { const was = around.map(own); acts(); S.frames(); steps.push(was.map((o, i) => { const s = disc.toScreen(apply(m.st.view, o), around[i]); return s ? Math.hypot(s[0] - around[i][0], s[1] - around[i][1]) : 0; }).sort((a, b) => a - b)[around.length >> 1]); };
  const say = (what, at, id = 1, pointerType = type) => S.say(what, id, at, { pointerType });
  const pictures = (n) => { for (let i = 0; i < n; i++) picture(); };
  const tap = (at) => { tapped = at; picture(() => say('pointerdown', at)); pictures(2); tapped = at; picture(() => say('pointerup', at)); };
  S.frames(3); return Object.assign(S, { play, marks, steps, picture, pictures, tell: say, tap, mid: [w / 2, h / 2] });
}
const lean = (S) => { const a = Math.atan2(S.m.st.view[3], S.m.st.view[0]); return (Math.abs(a - PI * Math.round(a / PI)) * 180) / PI; };

/** What may come, and how far a hand goes in a picture of it, px. */
const COMES = {
  'a drag': [8, (S) => { let [x, y] = S.mid; S.picture(() => S.tell('pointerdown', [x, y])); for (let i = 0; i < 16; i++) S.picture(() => { x += 7; y += 3; S.tell('pointermove', [x, y]); }); S.pictures(6); S.picture(() => S.tell('pointerup', [x, y])); }],
  'a press that holds': [0, (S) => { S.picture(() => S.tell('pointerdown', S.mid)); S.pictures(40); S.picture(() => S.tell('pointerup', S.mid)); }],
  'a scroll': [4, (S) => { for (let i = 0; i < 14; i++) S.picture(() => S.say('wheel', 0, S.mid, { deltaX: 4, deltaY: 1, deltaMode: 0, wheelDeltaX: -12, wheelDeltaY: -3 })); }],
  'a pinch on the pad': [8, (S) => { for (let i = 0; i < 14; i++) S.picture(() => S.say('wheel', 0, S.mid, { deltaX: 0, deltaY: -2, deltaMode: 0, ctrlKey: true })); }],
  'two fingers': [12, (S) => { let d = 60; const both = (what) => { const [x, y] = S.mid; S.tell(what, [x - d, y], 1, 'touch'); S.tell(what, [x + d, y], 2, 'touch'); }; S.picture(() => both('pointerdown')); for (let i = 0; i < 14; i++) S.picture(() => { d += 3; both('pointermove'); }); S.picture(() => both('pointerup')); }],
  'the key +': [20, (S) => S.picture(() => S.disc.zoomBy(0.3))],
  'Play': [4, (S) => S.picture(() => S.play.toggleByHand())],
  'Space': [0, (S) => S.picture(() => S.play.pausePattern())],
  'another mark': [0, (S) => { const far = S.marks().find(({ at }) => Math.hypot(at[0] - S.at[0], at[1] - S.at[1]) > 60); if (far) S.tap(far.at); }],
};

test('whatever comes in the middle of a strip\'s half turn takes it from where it is, and it comes to lie level again: three strips, on the plane and as a ring, on a laptop and a phone', () => {
  const bad = [];
  for (const sig of TURNS) for (const chart of ['plane', 'ring']) for (const device of ['laptop', 'phone']) for (const [name, [own, comes]] of Object.entries(COMES)) for (const gap of [8, 20, 35, 50]) {
    const S = strip(sig, chart, device), mark = S.marks()[gap % 3] ?? S.marks()[0]; S.at = mark.at; S.tap(mark.at); if (!S.play.getPlay()) continue; S.pictures(gap);
    const n = S.steps.length, was = lean(S); comes(S); S.pictures(200);
    const most = Math.max(...S.steps.slice(n).map((v, i) => v / Math.max(8, own, S.steps[n + i - 1], S.steps[n + i - 2]))), on = S.play.getPlay()?.kind === 'turn', said = `${sig}, ${chart}, ${device}, ${name} ${gap} pictures into it, ${was.toFixed(0)} degrees aslant`;
    if (!(most <= 1.75)) bad.push(`${said}: a step of ${most.toFixed(1)} times the one before: ${S.steps.slice(n - 2, n + 10).map((v) => v.toFixed(0)).join(' ')} px`);
    if (!on && !isStripLevel(S.m.st.view)) bad.push(`${said}: it is left ${lean(S).toFixed(1)} degrees aslant`);
  }
  assert.ok(!bad.length, `${bad.length}: ${bad.slice(0, 8).join('\n')}`);
});

test('by a hand that does this and that, at any moment, near and far out along the strip: no leap, and level once it is quiet', () => {
  const draws = (seed) => { let q = (seed * 2654435761) >>> 0; return () => { q = (q + 0x6d2b79f5) >>> 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }, names = Object.keys(COMES);
  for (let seed = 1; seed <= 24; seed++) {
    const r = draws(seed), S = strip(TURNS[seed % 3], seed % 4 ? 'plane' : 'ring', seed % 2 ? 'laptop' : 'phone'), did = []; let own = 0;
    if (seed % 5 === 0) { S.m.st.view[2] += 34; S.pictures(2); }
    const from = S.steps.length;
    for (let k = 0; k < 9; k++) {
      const x0 = S.m.st.view[2], n = S.steps.length;
      if (r() < 0.5) { const l = S.marks(), at = l[Math.floor(r() * l.length)]?.at; if (at) { S.at = at; did.push('a tap'); S.tap(at); } } else { const name = names[Math.floor(r() * names.length)]; S.at ??= S.mid; own = Math.max(own, COMES[name][0]); did.push(name); COMES[name][1](S); }
      S.pictures(Math.floor(r() * r() * 90));
      // (under Play a strip far out hops by whole laps, which is no motion of the picture)
      if (Math.abs(S.m.st.view[2] - x0) > 6) S.steps.splice(n, S.steps.length - n, ...S.steps.slice(n).map((v) => (v > 700 ? 0 : v)));
    }
    if (S.play.getPlay()?.kind === 'go') S.play.stopPlay(); S.pictures(260);
    const leaps = S.steps.slice(from + 2).map((v, i) => v / Math.max(12, own, S.steps[from + i], S.steps[from + i + 1])), most = Math.max(...leaps);
    assert.ok(most <= 1.9, `walk ${seed}, ${did.join(', ')}: a step of ${most.toFixed(1)} times the one before, ${S.steps[from + 2 + leaps.indexOf(most)].toFixed(0)} px`);
    assert.ok(isStripLevel(S.m.st.view), `walk ${seed}, ${did.join(', ')}: ${lean(S).toFixed(1)} degrees aslant once all is quiet`);
  }
});

test('the mark that was tapped stays where it is while the strip goes level, and what a hand has hold of stays under it along the strip', () => {
  for (const sig of TURNS) for (const gap of [15, 30, 45]) {
    const S = strip(sig, 'plane', 'laptop'), { at, p } = S.marks()[1]; S.tap(at); S.pictures(gap); const own = apply(undoing.E(S.m.st.view), [p[0], p[1], 1]); S.play.stopPlay();
    for (let i = 0; i < 100; i++) { S.picture(); const s = S.disc.toScreen(apply(S.m.st.view, own)); assert.ok(Math.hypot(s[0] - at[0], s[1] - at[1]) < 0.01, `${sig}: ${Math.hypot(s[0] - at[0], s[1] - at[1]).toFixed(2)} px off, ${i} pictures on`); }
    // (a hand that stands lets the turn go on under it, and so does one that has gone no farther than a tap may: it has what is where it came down as the turn ends for it)
    const R = strip(sig, 'plane', 'laptop'); let [x, y] = [700, 380], held = null, most = 0; R.tap(at); R.pictures(gap); R.picture(() => R.tell('pointerdown', [x, y]));
    for (let i = 0; i < 240; i++) {
      const under = apply(undoing.E(R.m.st.view), R.disc.toPoint(700, 380).p); R.picture(() => { if (i < 30) { x += 5; R.tell('pointermove', [x, y]); } });
      if (!R.play.getPlay()) held ??= under;
      if (held) most = Math.max(most, Math.abs(R.disc.toScreen(apply(R.m.st.view, held))[0] - R.disc.hand().x));
    }
    assert.ok(held && isStripLevel(R.m.st.view) && Math.abs(R.disc.hand().x - x) < 1e-6, `${sig}: the hand has it, and it is level`);
    assert.ok(most < 0.05, `${sig}, held ${gap} pictures into the turn: ${most.toFixed(2)} px beside the hand along the strip`);
  }
});

test('a turn that is cut short early goes back, and one that is cut late, or had the pace to come over the middle, goes on, as fast as it went; the page is told as the strip is level; and what the page itself takes home is left to that', () => {
  for (const sig of TURNS) for (const [part, way] of [[0.3, 1], [0.46, -1], [0.7, -1]]) {
    const S = strip(sig, 'plane', 'laptop'), { url } = S.parts, said = `${sig}, cut at ${part} of its turn`; let told = 0; S.parts.url = new Proxy(url, { get: (o, k) => (k === 'touch' ? () => { told = S.steps.length; } : o[k]) });
    S.tap(S.marks()[1].at); S.pictures(Math.round((part * S.play.getPlay().dur * 60) / 1000)); const n = S.steps.length; S.play.stopPlay(); S.pictures(1);
    // (the pace of the turn's last picture goes on in the next one: it does not stand and set off again)
    assert.ok(S.steps[n] > 0.6 * S.steps[n - 1] && S.steps[n] < 1.4 * S.steps[n - 1], `${said}: ${S.steps.slice(n - 3).map((v) => v.toFixed(1)).join(' ')} px`);
    // (while the page has the picture on its own way home nothing else moves it)
    if (part === 0.3) { const { carried } = S.disc, V = S.m.st.view.join(); S.disc.carried = () => true; S.pictures(12); assert.equal(S.m.st.view.join(), V, `${said}: left alone`); S.disc.carried = carried; }
    S.pictures(200); assert.ok(isStripLevel(S.m.st.view) && Math.sign(S.m.st.view[0]) === way, `${said}: ${S.m.st.view.slice(0, 6).map((v) => v.toFixed(2))}`);
    const last = S.steps.findLastIndex((v) => v > 1e-6); assert.ok(told >= last, `${said}: it moved in picture ${last} for the last time, and the page was told in ${told}`);
  }
});

test('two hands one after the other while it goes level: each has what is under it as it comes down, along the strip; and far out Play hops by whole laps on a level strip alone', () => {
  for (const sig of TURNS) {
    const S = strip(sig, 'plane', 'laptop'); S.tap(S.marks()[1].at); S.pictures(28); S.play.stopPlay();
    for (const [x0, y0, by] of [[620, 300, 6], [1010, 520, -9]]) {
      const held = apply(undoing.E(S.m.st.view), S.disc.toPoint(x0, y0).p); let x = x0, most = 0; S.picture(() => S.tell('pointerdown', [x, y0]));
      for (let i = 0; i < 6; i++) { S.picture(() => { x += by; S.tell('pointermove', [x, y0]); }); most = Math.max(most, Math.abs(S.disc.toScreen(apply(S.m.st.view, held))[0] - S.disc.hand().x)); }
      assert.ok(!isStripLevel(S.m.st.view) && most < 0.05, `${sig}, a hand from ${x0}: ${most.toFixed(2)} px beside it along the strip`); S.picture(() => S.tell('pointercancel', [x, y0]));
    }
    // (a hop of whole laps is no motion of the picture where the strip lies level, and a leap where it does not)
    const F = strip(sig, 'plane', 'laptop'); F.m.st.view[2] += 34; F.pictures(2); F.tap(F.marks()[1].at); F.pictures(28); F.play.toggleByHand(); let hops = 0;
    for (let i = 0; i < 300; i++) { const x = F.m.st.view[2]; F.picture(); if (Math.abs(F.m.st.view[2] - x) > 6) { hops++; assert.ok(isStripLevel(F.m.st.view), `${sig}: Play hops ${i} pictures on, and the strip is ${lean(F).toFixed(0)} degrees aslant`); } }
    assert.ok(hops > 0, `${sig}: far out it does hop`);
  }
});

test('Play that is pressed in the middle of a half turn goes along the strip at its own pace, by every way that it has there', () => {
  // (by the mirror of ∗22∞ and the glide of 2∗∞ it went at a third of its pace for good, and by the slides of 2∗∞ at twice that)
  for (const sig of TURNS) for (const chart of ['plane', 'ring']) for (const { id } of strip(sig, chart, 'laptop').play.pathWays()) {
    const pace = (gap) => { const S = strip(sig, chart, 'laptop'); S.play.setPath({ dir: id, rate: 2 }); if (gap) { S.tap(S.marks()[1].at); S.pictures(gap); } S.play.toggleByHand(); S.pictures(240); const x = S.m.st.view[2]; S.pictures(20); return Math.abs(S.m.st.view[2] - x); }, plain = pace(0);
    for (const gap of [20, 45, 70]) assert.ok(Math.abs(pace(gap) / plain - 1) < 0.02, `${sig} as a ${chart}, by ${id}, ${gap} pictures into the turn: ${(pace(gap) / plain).toFixed(2)} of its pace`);
  }
});

test('an address has the strip level, about the mark, whatever it is about just then; and one of before that has it aslant opens level', () => {
  for (const sig of EUCLID_FRIEZES) for (const flips of [1, -1]) for (const [x, y, a] of [[1.3, 0, 0.4], [-2.1, 0, 2.9], [0.4, 0, -1.2], [5, 0.7, 0.2], [0, -0.3, PI]]) {
    const st = defaultEuclid(sig), c = Math.cos(a), s = Math.sin(a), at = [x + 2 * c, y + 2 * s]; st.view = [c, -s * flips, at[0], s, c * flips, at[1], 0, 0, 1];
    const [along, up, round] = viewTokenEuclid(st).split('_').map(Number); assert.ok(up === 0 && (Math.abs(round) < 1e-6 || Math.abs(Math.abs(round) - PI) < 1e-6), `${sig}: ${viewTokenEuclid(st)}`);
    // (where its line crossed the middle one it crosses it still, for a strip that is about a mark there)
    if (!y) assert.ok(Math.abs(Math.abs(along - x) - 2) < 1e-6, `${sig}, aslant by ${a} about ${x}: ${along} along`);
    const old = defaultEuclid(sig); assert.ok(applyViewEuclid(old, `${at[0]}_${at[1]}_${a}${flips < 0 ? '_f' : ''}`)); assert.ok(isStripLevel(old.view) && Math.abs(old.view[2] - along) < 1e-5 && old.view[0] * old.view[4] * flips > 0, `${sig}: ${old.view}`);
  }
});

test('a mark that is tapped while the strip lies aslant is turned about a place that brings the strip to lie level with it', () => {
  for (const a of [-1.2, -0.3, 0, 0.5, 1.4, 3]) for (const [x, y] of [[0.4, 0], [1.5, 0.8], [-2, -1.1]]) {
    const c = Math.cos(a), s = Math.sin(a), V = [c, -s, x - 1.7 * c, s, c, y - 1.7 * s, 0, 0, 1], { p, total } = halfTurnOf(V, [x, y]), C = Math.cos(total), Z = Math.sin(total);
    const goes = ([u, v]) => [p[0] + C * (u - p[0]) - Z * (v - p[1]), p[1] + Z * (u - p[0]) + C * (v - p[1])], end = Math.atan2(s, c) + total;
    assert.ok(Math.abs(Math.sin(end)) < 1e-12 && Math.abs(goes([x, y])[1]) < 1e-12, `${a}, ${x}, ${y}: ${goes([x, y])}`);
  }
});
