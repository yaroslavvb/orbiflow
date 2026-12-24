// Whether the pictures keep up with a finger at every speed. It goes round and round for a
// second each at 1, 2, 4 ... pixels a picture, on the view of the link, and then flicks.
addEventListener('load', async () => {
  const canvas = document.querySelector('canvas');
  const touch = (type, [x, y], id = 7) =>
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 7, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  const middle = (list, part = 0.5) => list.toSorted((a, b) => a - b)[Math.floor(part * (list.length - 1))];
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  // All the pictures while `go` moves the fingers, by the count of the frame.
  async function watch(frames, go) {
    const pictures = new Map();
    const gaps = [];
    let last;
    await new Promise((done) => {
      let i = 0;
      requestAnimationFrame(function beat(now) {
        if (last) gaps.push(now - last);
        last = now;
        const p = mini.frame();
        pictures.set(p.id, p);
        go(i);
        if (i++ < frames) requestAnimationFrame(beat);
        else done();
      });
    });
    await wait(250); // for the last ones to be judged
    return { gaps, pictures: [...pictures.values()] };
  }
  function say(name, { gaps, pictures }) {
    const list = pictures.slice(12); // the picture takes a while to come up to the finger
    const of = (read, ...parts) => parts.map((part) => +middle(list.map(read), part).toFixed(1));
    const lost = list.reduce((n, p) => n + (p.lost ?? 0), 0);
    const causes = {};
    for (const p of list) if (p.lost) causes[p.cause] = +((causes[p.cause] ?? 0) + p.lost).toFixed(1);
    probe.say({
      name,
      step: of((p) => p.step, 0.5, 1),
      blur: of((p) => p.exposure.pixels, 0.5)[0],
      instants: of((p) => p.exposure.instants, 0, 0.5, 1),
      wide: of((p) => p.gpu.renderW ?? 0, 0, 1),
      script: of((p) => p.cpuMs, 0.5, 0.95, 1),
      handed: of((p) => p.taken?.ms ?? 0, 0.5, 0.95, 1),
      gap: [0.5, 0.99, 1].map((part) => +middle(gaps, part).toFixed(1)),
      late: gaps.filter((ms) => ms > 12.5).length,
      lost: +lost.toFixed(1),
      causes,
    });
  }
  await wait(3500);
  probe.say({ size: [innerWidth, innerHeight, devicePixelRatio], hz: mini.frame().beat.hz, at: mini.link().slice(0, 80) });
  for (const speed of [1, 2, 4, 6, 8, 10, 13, 16, 20, 24, 28, 34, 42, 55]) {
    const r = Math.max(60, Math.min(260, speed * 12));
    const at = (i) => [0.37 * innerWidth + r * Math.cos((speed * i) / r), 0.5 * innerHeight + r * Math.sin((speed * i) / r)];
    touch('pointerdown', at(0));
    say(speed + ' px', await watch(110, (i) => touch('pointermove', at(i))));
    touch('pointercancel', at(110));
    await wait(150);
  }
  for (const speed of [8, 16, 30]) {
    const at = (i) => [0.2 * innerWidth + speed * i, 0.45 * innerHeight];
    touch('pointerdown', at(0));
    const flick = await watch(80, (i) => (i < 14 ? touch('pointermove', at(i)) : i === 14 && touch('pointerup', at(13))));
    say('flick at ' + speed, flick);
  }
  probe.say('done');
});
