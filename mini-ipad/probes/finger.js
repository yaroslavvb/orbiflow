// Record a real finger: each report as it comes, and how far each picture went. Ends after
// eight seconds of touch.
addEventListener('load', () => {
  const reports = [];
  const pictures = [];
  let touched = 0;
  let last = 0;
  for (const type of ['pointerdown', 'pointermove', 'pointerup'])
    addEventListener(
      type,
      (e) => {
        if (!e.isTrusted) return;
        const now = performance.now();
        if (now - last < 100) touched += now - last;
        last = now;
        reports.push([type[7], +e.timeStamp.toFixed(2), +now.toFixed(2), +e.clientX.toFixed(1), +e.clientY.toFixed(1), e.getCoalescedEvents?.().length ?? 0]);
      },
      true,
    );
  let id;
  requestAnimationFrame(function beat(now) {
    const p = mini.frame();
    if (p && p.id !== id && now - last < 300)
      pictures.push([p.id, p.now, +p.step.toFixed(2), +p.exposure.pixels.toFixed(1), p.exposure.instants, p.beat.hz]);
    id = p?.id;
    if (touched < 8000) return requestAnimationFrame(beat);
    for (let i = 0; i < reports.length; i += 200) probe.say({ reports: reports.slice(i, i + 200) });
    for (let i = 0; i < pictures.length; i += 200) probe.say({ pictures: pictures.slice(i, i + 200) });
    probe.say('done');
  });
});
