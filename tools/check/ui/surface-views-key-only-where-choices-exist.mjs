import { section, errors, ok, openBare, rest } from '../harness.mjs';
import { pick, contextOf } from '../../lib/devices.mjs';

// His note of Mon 14 Dec 2026, 22:02 (n-1214-220252):
// "don't need the upper left corner … only bring it up when things are clickable".
// After visiting o∗∗ or × (which have alternate drawings in drawingsOf), switching to surfaces with no alternate
// drawings left #sv-key visible because load() reset keyFor = '' and syncKey() returned early at want === keyFor
// before updating key.hidden.
section('his note of Mon 14 Dec 2026, 22:02 (n-1214-220252): the Surface\'s upper-left key shows only where drawingsOf offers a choice, never staying visible after o∗∗ or ×', async () => {
  const err0 = errors.length;
  const WITH_CHOICES = [
    ['o**', 'o**', 'strange'],
    ['x', '×', 'boy'],
    ['o', 'o', 'torus'],
    ['oo', 'oo', 'double'],
    ['**', '**', 'cylinder'],
    ['xx', '××', 'bottle'],
    ['**x', '**×', 'eight'],
    ['ooo', 'ooo', 'triple'],
    ['oooo', 'oooo', 'great_dodecahedron'],
    ['oiii', 'o∞∞∞', 'costa'],
    ['*532', '*532', 'icosahedron'],
  ];
  // (since Mon 28 Dec 2026 nearly all of the catalogue has a drawing: these are some of the few that have none, a bad orbifold among them)
  const WITHOUT_CHOICES = [
    ['22*i', '22*∞'],
    ['*2225', '*2225'],
    ['o*i', 'o*∞'],
    ['333*i', '333*∞'],
    ['55', '55'],
    ['*44', '*44'],
    ['4x', '4×'],
    ['3*', '3*'],
    ['o4', 'o4'],
    ['45', '45'],
  ];

  const readSv = (pg) => pg.evaluate(() => {
    const k = document.getElementById('sv-key'), b = document.getElementById('sv-board');
    const sv = window.orbiflow.surfaceViews.state(), st = window.orbiflow.state();
    const cs = k ? getComputedStyle(k) : null;
    return {
      sig: st.sig,
      main: st.main,
      dec: st.dec,
      keyHidden: k ? k.hidden : null,
      keyDisplay: cs ? cs.display : null,
      keyVisible: !!k && !k.hidden && cs.display !== 'none' && k.getClientRects().length > 0,
      boardHidden: b ? b.hidden : null,
      sv,
    };
  });

  const goSig = async (pg, input, wantSig) => {
    await pg.fill('#custom-in', input);
    await pg.keyboard.press('Enter');
    await pg.waitForFunction((w) => window.orbiflow.state().sig === w && !window.orbiflow.state().moving, wantSig, { timeout: 15000 });
    await rest(pg);
  };

  // 1. Initial loads without choices (including 4× and a bad orbifold) keep #sv-key hidden.
  for (const [hash, label] of [['k=22*i&tab=surface', '22*∞'], ['k=4x&tab=surface', '4×'], ['k=45', 'bad orbifold 45']]) {
    const { ctx, page: P } = await openBare(contextOf(pick('laptop')[0], { colorScheme: 'dark' }), hash);
    await rest(P);
    const s = await readSv(P);
    ok(s.main === 'surface' && s.keyHidden === true && s.keyDisplay === 'none' && !s.keyVisible && !s.sv.key && !s.sv.offered && s.boardHidden === true,
      `initial load on ${label} in Surface mode keeps #sv-key hidden`,
      `(hidden=${s.keyHidden}, display=${s.keyDisplay}, sv.key=${s.sv.key}, offered=${s.sv.offered})`);
    await ctx.close();
  }

  // 2. Sweep switching from o∗∗ and × (and other choiceful surfaces) to surfaces without choices and back,
  // across laptop, iPad Chrome, and Pixel 10 in both themes.
  const runs = [
    [pick('laptop')[0], 'dark'],
    [pick('ipad-chrome')[0], 'light'],
    [pick('pixel-10')[0], 'dark'],
  ];
  for (const [device, scheme] of runs) {
    const { ctx, page: P } = await openBare(contextOf(device, { colorScheme: scheme }), `k=o**&tab=surface&theme=${scheme}`);
    await rest(P);
    const init = await readSv(P);
    ok(init.keyVisible && init.sv.key && init.sv.offered && init.sv.list.length >= 1,
      `${device.id} (${scheme}): opening o** in Surface mode shows #sv-key`,
      `(keyVisible=${init.keyVisible}, offered=${init.sv.offered}, list=${init.sv.list.map((d) => d.id).join(',')})`);

    // Click #sv-key to open the board and select 'strange', then switch to all surfaces without choices.
    if (device.touch) await P.tap('#sv-key'); else await P.click('#sv-key');
    await P.waitForFunction(() => window.orbiflow.surfaceViews.state().open, null, { timeout: 5000 });
    const tileSel = '#sv-board .sv-tile[data-sv="strange"]';
    if (device.touch) await P.tap(tileSel); else await P.click(tileSel);
    await rest(P);

    const bad = [];
    for (const [fromIn, fromSig, pickId] of WITH_CHOICES) {
      await goSig(P, fromIn, fromSig);
      const onFrom = await readSv(P);
      if (!onFrom.keyVisible || !onFrom.sv.key || !onFrom.sv.offered) {
        bad.push(`${fromIn}: expected visible key, got hidden=${onFrom.keyHidden}`);
        continue;
      }
      // On ×, open the board and leave it open before switching to 22*i to verify board closes too.
      if (fromIn === 'x') {
        if (device.touch) await P.tap('#sv-key'); else await P.click('#sv-key');
        await P.waitForFunction(() => window.orbiflow.surfaceViews.state().open, null, { timeout: 5000 });
        const boyTile = '#sv-board .sv-tile[data-sv="boy"]';
        if (device.touch) await P.tap(boyTile); else await P.click(boyTile);
        await rest(P);
      }
      const targets = (fromIn === 'o**' || fromIn === 'x') ? WITHOUT_CHOICES : WITHOUT_CHOICES.slice(0, 4);
      for (const [toIn, toSig] of targets) {
        if (fromIn === 'x' && toIn === '22*i') {
          // Leave the board open right before switching away.
          const isOpen = await P.evaluate(() => window.orbiflow.surfaceViews.state().open);
          if (!isOpen) {
            if (device.touch) await P.tap('#sv-key'); else await P.click('#sv-key');
            await P.waitForFunction(() => window.orbiflow.surfaceViews.state().open, null, { timeout: 5000 });
          }
        }
        await goSig(P, toIn, toSig);
        const s = await readSv(P);
        if (!s.keyHidden || s.keyDisplay !== 'none' || s.keyVisible || s.sv.key || s.sv.offered || s.sv.open || !s.boardHidden) {
          bad.push(`${fromIn}->${toIn}: hidden=${s.keyHidden}, display=${s.keyDisplay}, sv.key=${s.sv.key}, open=${s.sv.open}`);
        }
        // Return to the choiceful surface and verify key returns (with chosen drawing preserved where selected).
        if (toIn === '22*i' || toIn === '4x') {
          await goSig(P, fromIn, fromSig);
          const back = await readSv(P);
          const wantNow = (fromIn === 'o**' || fromIn === 'x') ? pickId : back.sv.now;
          if (!back.keyVisible || !back.sv.key || !back.sv.offered || back.sv.now !== wantNow) {
            bad.push(`${fromIn}->${toIn}->${fromIn}: keyVisible=${back.keyVisible}, now=${back.sv.now} (want ${wantNow})`);
          }
        }
      }
    }
    ok(bad.length === 0,
      `${device.id} (${scheme}): switching from o**/×/o/xx/**× to surfaces without choices hides #sv-key and #sv-board, and switching back restores them`,
      bad.length ? `(${bad.slice(0, 6).join('; ')})` : `(${WITH_CHOICES.length} sources × ${WITHOUT_CHOICES.length} targets)`);

    // 3. Mode transitions: leaving Surface mode -> Pattern mode, switching surface, returning to Surface mode;
    // and entering Cut mode on o** -> switching to 22*i -> leaving Cut mode.
    await goSig(P, 'o**', 'o**');
    if (device.touch) await P.tap('#tab-pattern'); else await P.click('#tab-pattern');
    await P.waitForFunction(() => window.orbiflow.state().main === 'pattern', null, { timeout: 5000 });
    await goSig(P, '22*i', '22*∞');
    if (device.touch) await P.tap('#tab-surface'); else await P.click('#tab-surface');
    await P.waitForFunction(() => window.orbiflow.state().main === 'surface', null, { timeout: 5000 });
    await rest(P);
    const afterPattern = await readSv(P);

    await goSig(P, 'o**', 'o**');
    if (device.touch) await P.tap('#dec'); else await P.click('#dec');
    await P.waitForFunction(() => window.orbiflow.state().dec, null, { timeout: 5000 });
    await goSig(P, '22*i', '22*∞');
    if (device.touch) await P.tap('#dec'); else await P.click('#dec');
    await P.waitForFunction(() => !window.orbiflow.state().dec, null, { timeout: 5000 });
    await rest(P);
    const afterCut = await readSv(P);

    ok(afterPattern.keyHidden === true && !afterPattern.keyVisible && afterCut.keyHidden === true && !afterCut.keyVisible,
      `${device.id} (${scheme}): switching to 22*i while in Pattern mode or Cut mode keeps #sv-key hidden on return`,
      `(afterPattern=${afterPattern.keyHidden}, afterCut=${afterCut.keyHidden})`);

    await ctx.close();
  }

  ok(errors.length === err0, 'no page errors through all surface-key visibility sweeps', errors.slice(err0, err0 + 4).join(' | '));
}, 14);
