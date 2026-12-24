// A Length and a Twist change where a figure's print lies and never the figure's sheet, which is cut in rows beside every cut for the pattern to slide along (src/skin-map.js, slidesOf; skin-even.js).
// Asked here: that the print moves as smoothly as the slider does, that it is there as far as the sliders go, and that no part of it that could be seen is turned over there.
// (test/worn-places.test.js has the figures as pictures of their surfaces.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutsOf, doCut, makeModel, parseSignature, setLen, setTw } from '../src/model.js';
import { wornShape } from '../src/skin-sheet.js';
import { ROWS, slidesOf } from '../src/skin-map.js';
import { turnedOver } from './_worn-places.js';

const model = (sig) => makeModel(parseSignature(sig));

test('a Twist or a Length moves the places as smoothly as itself: the way the sheet lies is settled once', () => {
  for (const name of ['o*642', '2*234', '7777777']) {
    const m = model(name);
    if (!cutsOf(m).length) doCut(m, { f: 0 }, { f: 1 });
    const id = cutsOf(m)[0].id, len = m.st.cuts[id].len, tw = m.st.cuts[id].tw || 0, told = () => { const { home, mesh } = wornShape(m), { places } = mesh.at(1); return Float64Array.from({ length: places.length }, (_, i) => { const r = i % 3, p = i - r; return home[3 * r] * places[p] + home[3 * r + 1] * places[p + 1] + home[3 * r + 2] * places[p + 2]; }); };
    // (twice the step, twice the way: were the sheet laid another way at some step, a place would jump)
    for (const go of [(t) => setTw(m, id, tw + 0.3 * t), (t) => setLen(m, id, len * (1 + 0.3 * t))]) {
      go(0);
      let last = told(), most = 0, usual = 0;
      for (let k = 1; k <= 6; k++) {
        go(k / 6);
        const now = told();
        assert.equal(now.length, last.length, name + ': the same points');
        let far = 0;
        for (let i = 0; i < now.length; i += 3) far = Math.max(far, Math.hypot(now[i] - last[i], now[i + 1] - last[i + 1]) / Math.max(now[i + 2], last[i + 2]));
        if (k === 1) usual = far;
        most = Math.max(most, far); last = now;
      }
      assert.ok(most < 1.5 * usual + 1e-9 && most < 1, `${name}: a place moves by ${most.toFixed(3)}, and by ${usual.toFixed(3)} at first`);
      go(0);
    }
  }
});

test('a collar slides by the whole at its cut and not at all at its rim, evenly at the Length that its rows were cut at, and at any other by no more than rows that lean can bear', () => {
  const row = (k) => 1 - ((k / ROWS) * (3 - (k / ROWS) ** 2)) / 2;
  for (const shift of [0.1, 0.6, 1.2, 3.5, 7]) for (const times of [0.3, 0.75, 1, 1.4, 2, 3.5]) for (const extra of [0, 0.2, 1]) {
    const by = slidesOf(shift, 0, times, extra), back = slidesOf(-shift, 0, times, extra), said = `${shift} at ${times} times the Length, ${extra}`;
    assert.ok(Math.abs(by(0) - shift) < 1e-9 && Math.abs(by(1)) < 1e-12, `${said}: ${by(0)} at the cut and ${by(1)} at the rim`);
    let most = 0;
    for (let r = 0.01; r < 1; r += 0.01) {
      assert.ok(by(r) <= by(r - 0.01) + 1e-12, `${said}: less the farther from the cut`);
      assert.ok(Math.abs(back(r) + by(r)) < 1e-12);
      most = Math.max(most, (by(r) - by(r + 1e-6)) / Math.log((r + 1e-6) / r));
    }
    // (how much the rows lean there, and those of a crown the more: skin-map.js, leans)
    if (times > 1) assert.ok(most * (1 - 1 / times ** 2) * (1 + extra * Math.max(0, times ** 2 - 2)) < 0.61, `${said}: ${most.toFixed(2)} to the unit of the logarithm`);
    // (a slider that is drawn a hair moves every place by a hair)
    const next = slidesOf(shift * (1 + 1e-4), 0, times * (1 + 1e-4), extra);
    for (let r = 0; r <= 1; r += 0.03) assert.ok(Math.abs(next(r) - by(r)) < 6e-4 * shift, `${said}, ${r.toFixed(2)} deep`);
    // (by one share of it on each row and in proportion between two, so that no triangle between two rows changes its size)
    if (times === 1 || (shift === 0.1 && !extra)) for (let k = 0; k < ROWS; k++) for (const f of [0, 0.5]) assert.ok(Math.abs(by((k + f) / ROWS) - shift * ((1 - f) * row(k) + f * row(k + 1))) < 1e-9, said);
    // (and on its way to the slider's end every depth goes evenly, or a triangle might go over half-way that is upright at the end, where the sheet is proofed)
    for (const share of [-1, -0.4, 0, 0.2, 0.6]) for (let r = 0; r < 1; r += 0.1) assert.ok(Math.abs(slidesOf(share * shift, shift, times, extra)(r) - share * by(r)) < 1e-12, said);
  }
});

test('at the far end of both sliders the print is drawn out, and no part of it that could be seen is turned over', () => {
  // (a Length of 7 and half a turn. The pattern slides by 1.75 on either side of a cut, and by all of 3.5 where one side is a pair of points of order 2, which has nothing in it: 22*i had 15 % of
  // its figure turned over there, 22*2 16 %, 22*22 12 %. And of a crown whose ends are not alike, with one of its corners at infinity, 4 to 7 %, whatever stands on the other side)
  // (`still`: with no Twist, where only such a crown's own turn is made good)
  for (const [name, most, still = 0.002] of [['22*i', 0.002], ['22*2', 0.002], ['22*22', 0.005], ['32*3', 0.001], ['64*2', 0.001], ['33*23', 0.008], ['o*642', 0.008], ['oo33', 0.001], ['7777777', 0.001], ['22*236', 0.018], ['22*233i', 0.005], ['23*46i', 0.012, 0.006], ['24*23ii', 0.012, 0.006]]) {
    for (const [len, turn, share] of [[7, 0.5, most], [7, -0.5, most], [5.5, 0.5, most / 2], [7, 0, still]]) {
      const m = model(name);
      for (const c of cutsOf(m)) { setLen(m, c.id, len); setTw(m, c.id, turn); }
      const over = turnedOver(wornShape(m));
      assert.ok(over < share, `${name} at Length ${len} and Twist ${turn}: ${(100 * over).toFixed(2)} % is turned over`);
    }
  }
});

test('a figure keeps its print as far as the sliders go', () => {
  // (two lines that meet at infinity may miss each other in the last digits far out, and a crown's sides be lost where they are a turn away round its neck: at some places of a slider these stood bare)
  for (const [name, ...at] of [['***i', [6, 0.5]], ['o*ii', [7, 0.5]], ['*2i*3i', [0.6, 0], [6, 0.5], [7, 0.5]], ['o*2i4i', [6, 0.5], [7, 0.25]], ['24*23ii', [7, -0.5], [7, 0.25]], ['39*239ii*', [6, -0.5], [7, 0], [7, 0.25]]]) {
    for (const [len, turn] of [...at, [0.6, -0.5], [0.6, 0.5], [7, -0.5], [7, 0.5], [6.93, 0.47], [6.51, -0.33]]) {
      const m = model(name);
      for (const c of cutsOf(m)) { setLen(m, c.id, len); setTw(m, c.id, turn); }
      assert.ok(wornShape(m), `${name} at Length ${len} and Twist ${turn}`);
    }
  }
});
