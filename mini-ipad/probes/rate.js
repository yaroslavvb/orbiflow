// How often the page draws, and what its meter says, over some seconds of a view. It
// drags the picture round for the last part, as a finger would.
addEventListener('load', async () => {
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const middle = (list, part = 0.5) => list.toSorted((a, b) => a - b)[Math.floor(part * (list.length - 1))];
  async function watch(name, seconds, move = () => {}) {
    const gaps = [], script = [], ids = new Set(), pictures = [];
    let last, start;
    await new Promise((done) => {
      requestAnimationFrame(function beat(now) {
        start ??= now;
        if (last) gaps.push(now - last);
        last = now;
        const picture = mini.frame();
        if (!ids.has(picture.id)) script.push(picture.cpuMs);
        if (!ids.has(picture.id)) pictures.push(picture);
        ids.add(picture.id);
        move((now - start) / 1000);
        if (now - start < 1000 * seconds) requestAnimationFrame(beat);
        else done();
      });
    });
    const picture = mini.frame();
    const judged = pictures.filter((p) => p.skips != null); // the meter answers some pictures later
    const causes = {};
    for (const p of judged) if (p.lost) causes[p.cause] = (causes[p.cause] ?? 0) + 1;
    probe.say({
      name,
      framesPerSecond: +(gaps.length / ((last - start) / 1000)).toFixed(1),
      picturesPerSecond: +((ids.size - 1) / ((last - start) / 1000)).toFixed(1),
      gapMs: [0.5, 0.95, 0.99, 1].map((part) => +middle(gaps, part).toFixed(1)),
      scriptMs: [0.5, 0.95, 1].map((part) => +middle(script, part).toFixed(1)),
      late: gaps.filter((ms) => ms > 12.5).length,
      skips: judged.at(-1)?.skips - judged[0]?.skips,
      causes,
      handedMs: [0.5, 0.95, 1].map((part) => +middle(judged.map((p) => p.taken.ms), part).toFixed(1)),
      status: document.querySelector('[class*=status]')?.textContent,
      beat: picture.beat,
      gpu: picture.gpu,
      instants: picture.exposure.instants,
    });
  }
  const canvas = document.querySelector('canvas');
  const touch = (type, x, y) =>
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  const at = (t) => [innerWidth / 2 + 260 * Math.sin(3 * t), innerHeight / 2 + 180 * Math.sin(4.3 * t)];
  probe.say({ size: [innerWidth, innerHeight, devicePixelRatio], agent: navigator.userAgent, at: location.href });
  await wait(4000);
  await watch('at rest', 6);
  touch('pointerdown', ...at(0));
  await watch('under a finger', 35, (t) => touch('pointermove', ...at(t)));
  touch('pointerup', ...at(35));
  probe.say('done');
});
