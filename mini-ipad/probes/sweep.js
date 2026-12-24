// Drag view after view, at three speeds, and tell the pictures a second and the longest
// wait of each. Give a part of the list in the link, as #part=2. The third speed is
// faster than a hand.
const part = +(/part=(\d)/.exec(location.hash)?.[1] ?? 1); // the page tidies its address
addEventListener('load', async () => {
  const parts = [
    [
      ['landing'],
      ['3333', { sig: '3333', tc: '' }],
      ['time that turns round', { sig: '*642', tc: 't2.0.0.r0' }, 4500],
      ['six colors', { sig: '**', tc: 'c3.0.0.1_t6.0.0.1' }],
      ['slides', { sig: 'o', tc: '' }],
      ['sphere', { sig: '*532', tc: '' }],
    ],
    [
      ['half plane', { sig: '*642', tc: '', chart: 'uhp' }],
      ['klein', { chart: 'klein' }],
      ['many walls', { sig: '*22222', tc: '', chart: 'disc' }],
      ['handles', { sig: 'oo', tc: '' }],
      ['pebbles', { sig: '*642', print: 'pebbles' }],
      ['clocks', { print: 'clocks' }],
      ['quotient', { print: 'quotient' }],
      ['marks', { print: 'jets', marks: true }],
    ],
  ];
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const canvas = document.querySelector('canvas');
  const touch = (type, [x, y]) =>
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  const skips = () => +(/(\d+) skip/.exec(document.body.innerText)?.[1] ?? 0);
  async function drag(speed) {
    const at = (s) => [innerWidth / 2 + 260 * Math.sin(3 * speed * s), innerHeight / 2 + 180 * Math.sin(4.3 * speed * s)];
    const before = skips();
    const gaps = [];
    let start, last;
    touch('pointerdown', at(0));
    await new Promise((done) =>
      requestAnimationFrame(function beat(now) {
        start ??= now;
        if (last) gaps.push(now - last);
        last = now;
        touch('pointermove', at((now - start) / 1000));
        if (now - start < 1400) requestAnimationFrame(beat);
        else done();
      }),
    );
    touch('pointerup', at((last - start) / 1000));
    await wait(200);
    return [Math.round((1000 * gaps.length) / (last - start)), Math.max(...gaps), skips() - before];
  }
  await wait(2500);
  for (const [name, patch, rest = 900] of parts[part - 1]) {
    try {
      if (patch) mini.change(patch);
    } catch (e) {
      probe.say({ name, error: String(e) });
      continue;
    }
    await wait(rest);
    probe.say({ name, 'fps, longest wait, skips': [await drag(0.3), await drag(1), await drag(5)] });
  }
  probe.say('done');
});
