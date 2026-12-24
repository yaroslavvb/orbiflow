import { section, ok, openBare, openPrints, rest, state, waitFrames } from '../harness.mjs';
import { menuIdsOn } from '../helpers/print-menu.mjs';
import { contextOf, pick } from '../../lib/devices.mjs';

// Read the presented colour on the visible donut, independently of the menu and state.
// The supplied o uses a single lattice repeat. Plane has the figure's mint material.
async function material(page) {
  const png = await page.locator('#c3').screenshot({ scale: 'css' });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 120;
    const g = canvas.getContext('2d');
    g.drawImage(image, 0, 0, 120, 120);
    const pixels = g.getImageData(0, 0, 120, 120).data;
    let mint = 0, coloured = 0;
    for (let y = 24; y < 96; y++) for (let x = 15; x < 105; x++) {
      const i = 4 * (y*120+x), r = pixels[i], green = pixels[i+1], b = pixels[i+2];
      if (green > 100 && green-r > 30 && Math.abs(green-b) < 30) mint++;
      if (b - green > 38 || r - green > 38) coloured++;
    }
    return { mint, coloured };
  }, png.toString('base64'));
}

section('o inherits Layers on its torus and Plane leaves the flat print intact', async () => {
  const { ctx, page } = await openBare(contextOf(pick('pixel-10')[0]), 'k=o&print=weave&e=1.6_0.32&z=2.5&chart=riemann');
  try {
    const tap = async (sel) => { await page.tap(sel); await waitFrames(page, 5); };
    // (the long list: the prints beyond the four and Plain are in it)
    const menu = async () => {
      await openPrints(page, true); await waitFrames(page, 5);
      return page.evaluate(() => [...document.querySelectorAll('.print-opt')].filter(b => b.offsetWidth)
        .map(b => b.dataset.print + (b.getAttribute('aria-checked') === 'true' ? '*' : '')));
    };
    const choose = async k => tap('.print-opt[data-print="' + k + '"]');
    const menuLabels = async () => page.evaluate(() => [...document.querySelectorAll('.print-opt')]
      .filter(b => b.offsetWidth)
      .map(b => ({ id: b.dataset.print, name: (b.querySelector('.print-name')?.textContent || '').trim(), checked: b.getAttribute('aria-checked') === 'true' })));
    await rest(page);
    const flat = await menu();
    await tap('#print-pick'); await tap('#tab-surface'); await rest(page);
    const initial = await state(page), printed = await material(page), inherited = await menu(), labels = await menuLabels();
    const plainEntry = labels.find(x => x.id === 'plane');
    ok(initial.surfacePrint === 'weave' && printed.coloured > 60 && inherited.join() === [...flat,'plane'].join()
      && plainEntry?.name === 'Plain' && !labels.some(x => x.name === 'Plane'),
      'a sheared o inherits Weave, visibly paints the donut and adds only Plain', JSON.stringify({flat, inherited, labels, printed}));
    await choose('plane'); await rest(page);
    const plain = await state(page), unprinted = await material(page);
    ok(plain.surfacePrint === 'plane' && /coat=plane/.test(plain.address) && unprinted.mint > 700 && unprinted.coloured < 10,
      'Plane restores the unpainted donut and has a shareable address', JSON.stringify(unprinted));
    await page.reload(); await rest(page);
    const replay = await state(page);
    await tap('#tab-pattern');
    const back = await state(page), again = await menu();
    ok(replay.surfacePrint === 'plane' && !back.surfacePrint && back.print === initial.print && back.zoom === 2.5 &&
      back.chart === 'riemann' && again.join() === flat.join(), 'Plane reopens and returning to Pattern keeps the original print, chart and zoom');
    await tap('#print-pick'); await tap('#tab-surface');
    const bad = [];
    for (const k of menuIdsOn(false)) {                      // (a flat torus has no pairs of pants: every line but the Pants)
      await menu(); await choose(k);
      const s = await state(page);
      if (s.surfacePrint !== s.print || ![k, ...(k === 'weave' ? ['kagome'] : [])].includes(s.print)) bad.push(k);
    }
    ok(!bad.length, 'every layer the torus lists updates the donut', bad.join());
    await page.evaluate(() => window.orbiflow.surfaceViews.set('figure'));
    const figure = await state(page);
    ok(!figure.surfacePrint && /sv=figure/.test(figure.address) && !(await page.locator('#print-pick').isVisible()),
      'an explicit figure remains available without the torus menu');
  } finally { await ctx.close(); }
});

section('Donut Jets keeps the long circle sharp at the reported iPad eye', async () => {
  const view = 'k=o&e=1.41421_0&print=jets&v=-0.5602037_0.455726_-0.0241278&z=2.294&eye=-0.686_1.146_1_-2.392&sv=torus&tab=surface&paused=1&time=5';
  const { ctx, page } = await openBare(contextOf(pick('ipad-chrome')[0]), view);
  try {
    await rest(page);
    const sample = () => page.evaluate(() => {
      const f = window.orbiflow.fidelity.get();
      return { pitch: f.ppt, dye: f.dyeRes, sim: f.simRes };
    });
    const shape = await sample();
    // The square upload measured 3.54 and the old Surface meter always
    // gave 1 with no solver dimensions. Neither should pass.
    ok(shape.pitch > 1 && shape.pitch < 2.5 && shape.sim > 0 && shape.dye > 0,
      'the projection meter sees both the UV density and the live solver', JSON.stringify(shape));
    await page.click('#tab-pattern');
    await rest(page);
    const flat = await sample();
    ok(flat.dye === shape.dye && flat.sim === shape.sim && flat.pitch < shape.pitch,
      'Pattern uses the same solver at the saved camera', JSON.stringify(flat));
  } finally { await ctx.close(); }
});

section('Plain replaces Plane across all printed Shapes, devices, themes, and plain URL aliases', async () => {
  const runs = [
    ['o', 'pixel-10', 'dark'],
    ['oo', 'ipad-chrome', 'light'],
    ['**', 'laptop', 'dark'],
    ['o', 'laptop', 'light'],
  ];
  const bad = [];
  for (const [sig, devId, theme] of runs) {
    const dev = pick(devId)[0];
    const { ctx, page } = await openBare(contextOf(dev, { colorScheme: theme }), `k=${sig}&print=jets&tab=surface&theme=${theme}`);
    try {
      await rest(page);
      const press = async (sel) => {
        if (dev.touch) await page.tap(sel); else await page.click(sel);
        await waitFrames(page, 4);
      };
      const readMenu = async () => {
        await openPrints(page, true); await waitFrames(page, 4);
        return page.evaluate(() => [...document.querySelectorAll('#print-menu .print-opt')]
          .filter((b) => !b.hidden && b.offsetWidth > 0)
          .map((b) => ({ id: b.dataset.print, name: (b.querySelector('.print-name')?.textContent || '').trim(), checked: b.getAttribute('aria-checked') === 'true' })));
      };
      const rows1 = await readMenu();
      const plain1 = rows1.find((r) => r.id === 'plane');
      if (!plain1 || plain1.name !== 'Plain' || rows1.some((r) => r.name === 'Plane')) {
        bad.push(`${sig}/${devId}/${theme} initial: ${JSON.stringify(rows1)}`);
      }
      await press('#print-menu .print-opt[data-print="plane"]');
      await rest(page);
      const stPlain = await state(page);
      if (stPlain.surfacePrint !== 'plane' || !/coat=plane/.test(stPlain.address)) {
        bad.push(`${sig}/${devId}/${theme} select Plain: ${stPlain.surfacePrint} ${stPlain.address}`);
      }
      const rows2 = await readMenu();
      const plain2 = rows2.find((r) => r.id === 'plane');
      if (!plain2?.checked || plain2.name !== 'Plain') {
        bad.push(`${sig}/${devId}/${theme} checked Plain: ${JSON.stringify(rows2)}`);
      }
      // Switch to Weave and verify Plain remains in the Shape menu
      await press('#print-menu .print-opt[data-print="weave"]');
      await rest(page);
      const rows3 = await readMenu();
      const plain3 = rows3.find((r) => r.id === 'plane');
      if (!plain3 || plain3.checked || plain3.name !== 'Plain') {
        bad.push(`${sig}/${devId}/${theme} after Weave: ${JSON.stringify(rows3)}`);
      }
      // Close menu, switch to Pattern and confirm Plain is removed
      await press('#print-pick');
      await press('#tab-pattern');
      await rest(page);
      const rowsPat = await readMenu();
      if (rowsPat.some((r) => r.id === 'plane' || r.name === 'Plane' || r.name === 'Plain')) {
        bad.push(`${sig}/${devId}/${theme} in Pattern: ${JSON.stringify(rowsPat)}`);
      }
    } finally { await ctx.close(); }
  }
  ok(bad.length === 0, 'all printed Shapes (o, oo, **) show Plain across devices and both themes, keep it across prints, and drop it on Pattern', bad.join(' | '));

  // Verify coat=plain and print=plain aliases open unpainted and display Plain
  const aliasBad = [];
  for (const [sig, param] of [['o', 'coat=plain'], ['oo', 'print=plain'], ['**', 'coat=plain']]) {
    const hash = param.startsWith('print=') ? `k=${sig}&tab=surface&${param}` : `k=${sig}&print=jets&tab=surface&${param}`;
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), hash);
    try {
      await rest(page);
      const st = await state(page);
      await page.click('#print-pick');
      await waitFrames(page, 3);
      const row = await page.evaluate(() => {
        const b = document.querySelector('#print-menu .print-opt[data-print="plane"]');
        return b ? { name: (b.querySelector('.print-name')?.textContent || '').trim(), checked: b.getAttribute('aria-checked') === 'true' } : null;
      });
      if (st.surfacePrint !== 'plane' || !/coat=plane/.test(st.address) || row?.name !== 'Plain' || !row?.checked) {
        aliasBad.push(`${sig}&${param}: ${st.surfacePrint} ${st.address} ${JSON.stringify(row)}`);
      }
    } finally { await ctx.close(); }
  }
  ok(aliasBad.length === 0, 'coat=plain and print=plain aliases open unpainted on o, oo, and ** with Plain checked', aliasBad.join(' | '));
});

// Count mint (front) vs sand (back) pixels in #c3 independently of DOM state.
async function twoSidePixels(page) {
  const png = await page.locator('#c3').screenshot({ scale: 'css' });
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + data;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 120;
    const g = canvas.getContext('2d');
    g.drawImage(imageFit(img), 0, 0, 120, 120);
    function imageFit(i) { return i; }
    const d = g.getImageData(0, 0, 120, 120).data;
    let mint = 0, sand = 0;
    for (let y = 10; y < 110; y++) for (let x = 10; x < 110; x++) {
      const i = 4 * (y * 120 + x), r = d[i], gr = d[i + 1], b = d[i + 2];
      // Teal/mint front: green & blue noticeably above red
      if (gr > 110 && gr - r > 30 && b - r > 25) mint++;
      // Warm sand back: red & green noticeably above blue
      if (r > 130 && gr > 110 && r - b > 35 && gr - b > 20) sand++;
    }
    return { mint, sand };
  }, png.toString('base64'));
}

section('3D view defaults newly opened printed shapes to Quotient while keeping explicit overrides and 2D printWant (n-1220-112153)', async () => {
  const bad = [];
  for (const hash of [
    'k=o&tab=surface',
    'k=**&tab=surface',
    'k=333&tab=surface',
    'k=3333&tab=surface',
    'k=ooo&tab=surface',
    'k=oo&tab=surface&sv=double',
    'k=oo&tab=surface&unf=0',
    'k=oo&p=aAc.cbB&c=2_0_1_o0/2_0_2_o1/3.6_0_0&marks=0&eye=-0.151_-0.239_1_-0.058&sv=double&tab=surface&unf=0',
  ]) {
    const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), hash);
    try {
      await rest(page);
      const st = await state(page);
      const unf = await page.evaluate(() => window.orbiflow.unfold?.state?.() || null);
      if (st.print !== 'quotient' || st.surfacePrint !== 'quotient' || (unf?.open && unf.print !== 'quotient')) {
        bad.push(`${hash}: print=${st.print} surfacePrint=${st.surfacePrint} unf=${unf?.print}`);
      }
    } finally { await ctx.close(); }
  }
  ok(bad.length === 0, '3D surface URLs without print= default to quotient across o, **, 333, 3333, oo, ooo', bad.join(' | '));

  // Explicit URL override, a manual switch in the menu, and what the next surface has
  const { ctx, page } = await openBare(contextOf(pick('laptop')[0]), 'k=oo&tab=surface&sv=double');
  try {
    await rest(page);
    let st = await state(page);
    ok(st.print === 'quotient', 'oo starts on quotient in sv=double', st.print);
    // Manual switch to Jets sticks on the same surface across Pattern/Surface
    await page.click('#print-pick');
    await waitFrames(page, 3);
    await page.click('#print-menu .print-opt[data-print="jets"]');
    await rest(page);
    await page.click('#tab-pattern');
    await rest(page);
    await page.click('#tab-surface');
    await rest(page);
    st = await state(page);
    ok(st.print === 'jets' && st.surfacePrint === 'jets', 'manual print switch overrides quotient default on the same surface', st.address);
    // ... and stays with the next surface: "When I switch to a different surface, I want it to keep the same pattern as the last one"
    // (his note of Tue 22 Dec 2026, 12:55, n-1222-125530. Until then a new surface was in the Quotient again)
    await page.fill('#custom-in', '3333');
    await page.press('#custom-in', 'Enter');
    await page.waitForFunction(() => window.orbiflow?.state?.().sig === '3333' && !window.orbiflow.state().moving);
    await rest(page);
    const next3d = await state(page);
    ok(next3d.print === 'jets' && next3d.surfacePrint === 'jets', 'a new surface opened in the 3D view keeps the print he chose on the one before', next3d.address);
  } finally { await ctx.close(); }

  const { ctx: ctx2, page: page2 } = await openBare(contextOf(pick('laptop')[0]), 'k=oo&tab=surface&sv=double&print=jets');
  try {
    await rest(page2);
    const st = await state(page2);
    ok(st.print === 'jets' && st.surfacePrint === 'jets', 'explicit print=jets URL override is respected', st.address);
  } finally { await ctx2.close(); }

  // Pattern -> Surface tab on oo switches to quotient without polluting sticky 2D printWant
  const { ctx: ctx3, page: page3 } = await openBare(contextOf(pick('laptop')[0]), 'k=oo');
  try {
    await rest(page3);
    await page3.click('#tab-surface');
    await rest(page3);
    const onOO = await state(page3);
    await page3.click('#tab-pattern');
    await rest(page3);
    await page3.fill('#custom-in', '2345');
    await page3.press('#custom-in', 'Enter');
    await page3.waitForFunction(() => window.orbiflow?.state?.().sig === '2345' && !window.orbiflow.state().moving);
    await rest(page3);
    const onOther = await state(page3);
    ok(onOO.print === 'quotient' && onOther.print === 'jets', 'oo tab-surface selects quotient without changing 2D printWant (jets) for 2345', `${onOO.print} -> ${onOther.print}`);
  } finally { await ctx3.close(); }
});

section('Plain uses two-sided front/back colouring across o, oo, **, dark/light themes, closed and unfolding (n-1216-110837)', async () => {
  // (Since Thu 24 Dec 2026 they open as every other surface does. oo and o lie before the eye sooner, and turned to it with their inside: by the places that were asked till then, .35 and .15 of the way,
  // there is no more of the outside to see. And a copy of the strip that came over a mirror shows its other side, as a card does that is turned over, and so in every kaleidoscope: until then the strip's
  // copies all had the one colour)
  const cases = [
    ['** closed', 'k=**&tab=surface&coat=plane', true, true],
    ['** unfolding', 'k=**&tab=surface&coat=plane&unf=0.15', true, true],
    ['** open', 'k=**&tab=surface&coat=plane&unf=0.5', true, false],
    ['** tiling', 'k=**&tab=surface&coat=plane&unf=0.7', true, true],
    ['oo closed', 'k=oo&tab=surface&coat=plane', true, false],
    ['oo unfolding', 'k=oo&tab=surface&coat=plane&unf=0.15&eye=1.0_0.4_1', true, true],
    ['oo tiling', 'k=oo&tab=surface&coat=plane&unf=0.7', false, true],
    ['o closed', 'k=o&tab=surface&coat=plane', true, false],
    ['o unfolding', 'k=o&tab=surface&coat=plane&unf=0.1&eye=1.3_0.3_1', true, true],
  ];
  const bad = [];
  for (const theme of ['dark', 'light']) {
    for (const [label, hash, wantMint, wantSand] of cases) {
      const { ctx, page } = await openBare(contextOf(pick('laptop')[0], { colorScheme: theme }), `${hash}&theme=${theme}`);
      try {
        await rest(page);
        const px = await twoSidePixels(page);
        if ((wantMint && px.mint < 120) || (!wantMint && px.mint > 30) || (wantSand && px.sand < 40) || (!wantSand && px.sand > 30)) {
          bad.push(`${label} (${theme}): mint=${px.mint} sand=${px.sand}`);
        }
      } finally { await ctx.close(); }
    }
  }
  ok(bad.length === 0, 'Plain shows front teal and back sand consistently across o, oo, ** in dark and light themes', bad.join(' | '));
});
