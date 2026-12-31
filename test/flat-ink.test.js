// flat-ink.test.js — how fine the ink of the Jets is on a wallpaper that is long: by "Time + Color", which joins two, three or four of its cells into one piece, or by a Length at its end. In his laptop's three windows, by the page's own count of the pixels to a texel
// (fluid-ppt.js), over the catalogue's wallpapers and every offset of colors or of time in two, three and four parts.
//
// Until Thu 31 Dec 2026 a wallpaper's piece had 1,024 texels a side however long it was: 12, 70 and 80 of the 214 assignments had more than 1.65 px of the screen to one, which is where the page stops calling a picture sharp, and o in four times 3.9.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dyeRes } from '../src/plan-fluid.js';
import { deviceView } from '../src/device-profile.js';
import { cellScaleOf } from '../src/euclid-model.js';
import { EUCLID_WALLPAPERS } from '../src/euclid-rosette.js';
import { computeViewportPptGrid } from '../src/fluid-ppt.js';
import { baseFluidDomain, buildFluidDomain, tcSigOf } from '../src/fluid-domain.js';
import { cutsOf, makeModel, refresh, setLen } from '../src/model.js';
import { offsetsFit } from '../src/tc-group.js';
import { tcGens, tcRows } from '../src/tc-kernel.js';
import { tcClear, tcParse, tcSet } from '../src/tc-store.js';

const DESK = deviceView({}, 'desktop_high'), WALLPAPERS = ['2222', ...EUCLID_WALLPAPERS], WINDOWS = [[1717, 908], [1705, 1082], [1557, 1248]], SHARP = 1.65, MOST = 2560;
const inkOf = (domain, [W, H], { dev = DESK, tier = 0, chart = 'plane', zoom = 1 } = {}) => dyeRes(dev, { domain, chart, zoom, tier, dyeOnlyNow: false, DYE_RES_FLAT: dev.isPhone ? 256 : 512, DYE_RES: 512, domHx: 0.96, domHy: 0.96, displayFilter: 'catmull', stepRate: 1, lastCanvasW: 2 * W, lastCanvasH: 2 * H, powerVrD: false, inkPitch: 0 });
const wideOf = (domain, m, [W, H], ink) => computeViewportPptGrid(domain, 'plane', { W, H, zoom: 1, dpr: 2, dyeRes: ink, cellScale: cellScaleOf(m) }).worstPpt;

/** The pieces that a wallpaper's assignments make, `t` or `c`: every offset in n parts that its relations take and that joins cells. */
function* longOnes(m, parts) {
  tcClear();
  const base = baseFluidDomain(m), k = tcGens(base, 0).length, rel = tcRows(base, 0);
  for (const n of parts) for (let i = 1; i < n ** k; i++) {
    const offs = Array.from({ length: k }, (_, j) => Math.floor(i / n ** j) % n);
    if (!offsetsFit(rel, offs, n)) continue;
    const said = `t${n}.${offs.join('.')}`;
    tcClear(); tcSet({ ...tcParse(said), sig: tcSigOf(m) });
    const domain = buildFluidDomain(m);
    if (domain?.tc) yield [said, domain];
  }
  tcClear();
}

test('whatever "Time + Color" joins, no texel of a wallpaper\'s ink is wider than the page calls sharp in his three windows, and one that was sharp has the ink that it had', () => {
  const before = WINDOWS.map(() => 0); let all = 0, most = 0;
  for (const sig of WALLPAPERS) { const m = makeModel(sig); for (const [said, domain] of longOnes(m, [2, 3, 4])) {
    all++;
    WINDOWS.forEach((window, i) => {
      const ink = inkOf(domain, window), wide = wideOf(domain, m, window, ink), was = wideOf(domain, m, window, 1024), at = `${sig} ${said}, ${window.join(' by ')}`;
      assert.ok(wide <= SHARP || ink === MOST, `${at}: ${wide.toFixed(2)} px to a texel of ${ink} a side`);
      if (was <= SHARP) assert.equal(ink, 1024, `${at}: it was sharp, ${was.toFixed(2)}`); else before[i]++;
      most = Math.max(most, ink);
      // (a lower level, a tablet and a small card have what they had)
      for (const how of [{ tier: 1 }, { dev: deviceView({ isTouch: true }, 'tablet_high') }]) assert.equal(inkOf(domain, window, how), 1024, at);
      assert.equal(inkOf(domain, window, { dev: deviceView({}, 'desktop_igpu') }), 512, at);
    });
  } }
  assert.deepEqual([all, ...before], [214, 12, 70, 80], 'so many assignments, and so many of them were soft in each window');
  assert.equal(most, MOST);
});

test('nor where a Length makes the piece long, at either end of its way; and under a time reversal the fluid\'s own ink stays, for the picture is the film\'s', () => {
  let long = 0;
  for (const sig of WALLPAPERS) {
    const m = makeModel(sig), [cut] = cutsOf(m);
    for (const length of cut ? [0.8, 1, 1.5, 2, 3, 4, 5] : [0]) {
      if (cut) { setLen(m, cut.id, length); refresh(m); }
      tcClear();
      const domain = baseFluidDomain(m);
      for (const window of WINDOWS) { const ink = inkOf(domain, window), wide = wideOf(domain, m, window, ink); assert.ok(wide <= SHARP || ink === MOST, `${sig} at ${length}, ${window.join(' by ')}: ${wide.toFixed(2)}`); if (ink > 1024) long++; }
    }
  }
  assert.ok(long > 40, `${long} views`);
  const m = makeModel('2222'), pieceOf = (said) => { tcClear(); tcSet({ ...tcParse(said), sig: tcSigOf(m) }); return buildFluidDomain(m); }, turned = pieceOf('t2.r0.1.0'), plain = pieceOf('t2.0.1.0');
  tcClear();
  assert.ok(turned.tc.turn && !plain.tc.turn);
  assert.deepEqual([inkOf(turned, WINDOWS[2]), inkOf(plain, WINDOWS[2])], [1024, 1536]);
});
