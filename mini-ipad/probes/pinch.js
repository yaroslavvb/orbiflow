// Two fingers part and close, over and over, and turn a little. That is the hardest for the
// graphics chip: every place in the picture goes its own way, and the ink gets a new sheet each
// time that it has grown by a third. Record the screen meanwhile with screen.mjs.
addEventListener('load', async () => {
  const canvas = document.querySelector('canvas');
  const touch = (type, [x, y], id) =>
    canvas.dispatchEvent(
      new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 7, buttons: 1, bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
  const middle = [0.37 * innerWidth - 100, 0.5 * innerHeight];
  function finger(i, side) {
    const phase = (2 * Math.PI * i) / 200;
    const away = side * (175 - 85 * Math.cos(phase));
    const turn = 0.3 * Math.sin(phase);
    return [middle[0] + away * Math.cos(turn), middle[1] + away * Math.sin(turn)];
  }
  const both = (type, i) => [-1, 1].forEach((side, n) => touch(type, finger(i, side), 7 + n));
  await new Promise((done) => setTimeout(done, 3000));
  both('pointerdown', 0);
  const pictures = new Map();
  await new Promise((done) => {
    let i = 0;
    requestAnimationFrame(function beat() {
      const picture = mini.frame();
      pictures.set(picture.id, picture);
      both('pointermove', i);
      if (++i < 1000) requestAnimationFrame(beat);
      else done();
    });
  });
  both('pointercancel', 1000);
  const zooms = [...pictures.values()].map((p) => p.view.zoom);
  const lost = [...pictures.values()].reduce((sum, p) => sum + (p.lost ?? 0), 0);
  const { fineness } = mini.frame();
  probe.say({ pictures: pictures.size, zoom: [Math.min(...zooms), Math.max(...zooms)], lost, fineness });
  probe.say('done');
});
