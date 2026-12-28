// clock.js, timing.js and the Jets at 120 pictures a second, as the iPad app asks for them.
// The rate is read once, when the modules load, so this file has a process of its own.
import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location = new URL('orbiflow-mini://app/?hz=120#k=*642');
const { pictureHz } = await import('../clock.js');
const { pacing } = await import('../timing.js');
const { jets, example } = await import('./kit.js');

test('a screen of 120 Hz gets a picture at every refresh, and a slower one no fewer', () => {
  assert.equal(pictureHz, 120);
  for (const [hz, drawHz] of Object.entries({ 60: 60, 75: 75, 90: 90, 120: 120, 144: 144, 240: 120 })) {
    const pacer = pacing();
    let beat;
    for (let k = 0; k < 2 * hz; k++) beat = pacer.step(5000 + (k * 1000) / hz);
    assert.equal(beat.drawHz, drawHz, hz + ' Hz');
    assert.ok(Math.abs(beat.dt - 1 / drawHz) < 1e-12);
  }
});

test('the clock of a print goes on by one picture while the shutter is open', async () => {
  const { pictureOf } = await import('../viewer/picture.js');
  const { PERIOD } = await import('../clock.js');
  const state = { print: {}, scene: {}, chart: {}, shutter: 100 };
  const open = (delta) => pictureOf(state, {}, { delta }).uniforms.open * PERIOD;
  for (const delta of [0, 1 / 60, 1 / 120]) assert.ok(Math.abs(open(delta) - delta) < 1e-12);
});

test('the fluid takes one step to a picture, of the same time', () => {
  for (const sig of Object.values(example)) {
    let steps = 0;
    const seen = (_, { dt }, name) =>
      name?.startsWith('vec3(push') && (steps++, assert.ok(Math.abs(dt - 1 / 120) < 1e-12));
    const { draw } = jets('k=' + sig, { seen });
    draw({ delta: 0 });
    steps = 0;
    for (let i = 1; i <= 240; i++) {
      draw({ delta: 1 / 120 });
      assert.equal(steps, i, sig);
    }
  }
});

test('ink is drawn anew for every picture, and for every other one while the picture moves fast', () => {
  for (const tc of ['', '&tc=t2.0.0.1', '&tc=t2.0.0.r0']) {
    let inks = 0;
    const seen = (_, { show }, name) => (inks += !!show && /laid|meet/.test(name));
    const { draw } = jets('k=*642' + tc, { seen });
    while (draw({ delta: 1 / 120, pixels: 900 }).solved < 1);
    for (const [step, share] of [
      [0, 1],
      [9, 1 / 2],
    ]) {
      inks = 0;
      for (let i = 0; i < 720; i++) draw({ delta: 1 / 120, pixels: 900, step });
      assert.ok(Math.abs(inks / 720 - share) < 0.06, `${tc} at ${step}: ${inks}`);
    }
  }
});

test('without a reversal every shader has drawn within two pictures, and none begins in a motion', () => {
  for (const tc of ['', '&tc=t2.0.0.1', '&tc=c2.0.0.1_t2.0.0.1']) {
    const names = new Set();
    const { draw } = jets('k=*642' + tc, { seen: (_, __, name) => names.add(name) });
    for (let i = 0; i < 2; i++) draw({ delta: 1 / 120 });
    const first = [...names];
    for (let i = 0; i < 480; i++) draw({ delta: 1 / 120 });
    assert.deepEqual([...names], first, tc);
  }
});

test('on a screen of 60 Hz the same page keeps the time from its first pictures on', () => {
  for (const first of [0, 116]) {
    const pacer = pacing();
    const at = [
      5000,
      5000 + first,
      ...Array.from({ length: 60 }, (_, k) => 5000 + first + ((k + 1) * 1000) / 60),
    ];
    const beats = at.slice(first ? 0 : 1).map((now) => pacer.step(Math.floor(now)));
    const time = beats.reduce((sum, { dt }) => sum + dt, 0);
    assert.ok(
      Math.abs(time - 1) < 0.1 + first / 1000,
      `${time} s of one, behind a first picture of ${first} ms`,
    );
    assert.equal(beats.at(-1).hz, 60);
  }
});
