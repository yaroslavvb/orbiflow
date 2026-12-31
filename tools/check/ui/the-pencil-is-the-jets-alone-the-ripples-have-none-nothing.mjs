import { section, ok, waitFrames, settled, openBare, pickPrint, inkTo } from '../harness.mjs';

// His note of Wed 9 Dec 2026, 12:34: "The new, uh, geodesics visualization still has the pen button. The pen button
// should only work for, um, should only activate with jets. Uh, otherwise, uh, remove it". The Geodesics left the page
// on Fri 11 Dec 2026 ("remove geodesics"). The Ripples, and since Wed 30 Dec 2026 the Waves, also have the Jets' place on
// the page and no pencil, and the class is held there: in both, picked from the list and opened by an address.
const BARE = [['waves', 'Ripples'], ['fields', 'Waves']];
section('his note of Wed 9 Dec 2026, 12:34: the pencil is the Jets\' alone: the Ripples have none, nothing there can press it, and a drag slides the picture', async () => {
  const DESK = { viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 };
  const { ctx, page: G } = await openBare(DESK, 'k=3333&print=jets');
  await settled(G);
  const look = () => G.evaluate(() => {
    const b = document.getElementById('draw-btn'), st = document.getElementById('stage2'), c = document.getElementById('c2');
    return { print: window.orbiflow.state().print, hidden: b.hidden, shown: !b.hidden && b.checkVisibility({ visibilityProperty: true }), pressed: b.getAttribute('aria-pressed'), mode: window.orbiflow.state().fluidMode, stage: st.dataset.fluidMode, prog: st.dataset.programme || '', cursor: getComputedStyle(c).cursor, label: c.getAttribute('aria-label') || '' };
  });
  // (a drag across the middle of the picture: how far the pattern has gone under it; a stroke of the pencil moves nothing)
  const drag = async () => {
    const b = await G.evaluate(() => { const r = document.getElementById('stage2').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const t0 = await G.evaluate(() => window.orbiflow.trip());
    await G.mouse.move(b.x - 60, b.y); await G.mouse.down();
    for (let i = 1; i <= 8; i++) { await G.mouse.move(b.x - 60 + 15 * i, b.y + 4 * i); await waitFrames(G, 1); }
    await G.mouse.up(); await settled(G);
    return (await G.evaluate(() => window.orbiflow.trip())) - t0;
  };
  const j0 = await look();
  ok(j0.shown && j0.mode === 'pan' && j0.pressed === 'false', 'the Jets, for the measure: the pencil is on the picture, not pressed', `(shown ${j0.shown}, pressed ${j0.pressed}, mode ${j0.mode})`);
  if (!j0.shown) { await ctx.close(); return; }                            // (nothing to press: the rest would wait for a key that is not there)
  await inkTo(G, 'draw');
  const j1 = await look(), painted = await drag();
  ok(j1.pressed === 'true' && j1.mode === 'draw' && j1.cursor === 'crosshair' && painted < 1e-9, 'pressed there, a drag paints and the picture stays', `(mode ${j1.mode}, pointer ${j1.cursor}; the pattern went ${painted.toExponential(1)} under the drag)`);
  for (const [id, name] of BARE) {
    await pickPrint(G, id); await settled(G); await waitFrames(G, 4);
    const g1 = await look(), slid = await drag();
    // (the page's own way to set the mode, which the key calls: refused where there is no pencil)
    const forced = await G.evaluate(() => { window.orbiflow.setFluidMode('draw'); return { mode: window.orbiflow.state().fluidMode, stage: document.getElementById('stage2').dataset.fluidMode }; });
    const slid2 = await drag();
    ok(g1.print === id && g1.prog === id && g1.hidden && !g1.shown && g1.mode === 'pan' && g1.stage === 'pan' && g1.cursor !== 'crosshair' && /Drag to slide it/.test(g1.label) && !/paint/.test(g1.label) && slid > 0.05,
      `the ${name} picked while the Jets\' pencil is pressed: the pencil is away ("The pen button ... should only activate with jets"), the pointer is no pencil\'s, and a drag slides the picture`,
      `(${g1.print}, programme ${g1.prog}; the key hidden: ${g1.hidden}; mode ${g1.mode}, pointer ${g1.cursor}; the pattern went ${slid.toFixed(3)} under the drag)`);
    ok(forced.mode === 'pan' && forced.stage === 'pan' && slid2 > 0.05, `and nothing presses it there: in the ${name} the mode asked for outright stays as it was, and the next drag slides too`, `(asked for draw: mode ${forced.mode}; the pattern went ${slid2.toFixed(3)} under the next drag)`);
    await pickPrint(G, 'jets'); await settled(G); await waitFrames(G, 4);
    const j2 = await look();
    ok(j2.print === 'jets' && j2.shown && j2.pressed === 'false' && j2.mode === 'pan', `back in the Jets from the ${name} the pencil is on the picture again, not pressed: a pick of a print puts it down, as it always has`, `(${j2.print}; shown ${j2.shown}, pressed ${j2.pressed}; mode ${j2.mode})`);
    if (!j2.shown) { await ctx.close(); return; }
    await inkTo(G, 'draw');
    const j3 = await look(), painted2 = await drag();
    ok(j3.pressed === 'true' && j3.mode === 'draw' && j3.cursor === 'crosshair' && painted2 < 1e-9, `and pressed there after the ${name} it draws as before`, `(pressed ${j3.pressed}, mode ${j3.mode}, pointer ${j3.cursor}; the pattern went ${painted2.toExponential(1)} under the drag)`);
  }
  await ctx.close();
  for (const [id, name] of BARE) {
    const { ctx: c2, page: A } = await openBare(DESK, `k=3333&print=${id}`);
    await settled(A);
    const a = await A.evaluate(() => { const b = document.getElementById('draw-btn'); return { hidden: b.hidden, mode: window.orbiflow.state().fluidMode, print: window.orbiflow.state().print, stage: document.getElementById('stage2').dataset.fluidMode }; });
    ok(a.print === id && a.hidden && a.mode === 'pan' && a.stage === 'pan', `an address that opens the ${name} opens them with no pencil`, `(${a.print}; the key hidden: ${a.hidden}; mode ${a.mode})`);
    await c2.close();
  }
}, 12);
