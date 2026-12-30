// deep-link.test.js — a link to a place past 16 times on a hyperbolic surface, made on the page and opened in another: the whole built page in Node (tools/lib/page-twin/). DESIGN_PRINCIPLES.md, 5: a link reopens
// what he saw.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { playApart } from '../tools/lib/page-twin/thread.mjs';
import { PLAIN } from '../src/weaving.js';
import { unproject } from '../src/chart.js';
import { apply, dist, inv, mul } from '../src/hyp.js';
import { makeModel, parseSignature } from '../src/model.js';
import { locate } from '../src/tile-locate.js';
import { tilesWithin } from '../src/tile-walk.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir = '';
/** The page of this tree, built for this file. */
function builtPage() {
  if (dir) return path.join(dir, 'index.html');
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deep-link-'));
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;                              // (the runner would take the build for a test)
  const build = spawnSync(process.execPath, [path.join(REPO, 'tools', 'build.mjs'), '--out-dir', dir, '--no-minify', '--skip-gen', '--quiet'], { cwd: REPO, encoding: 'utf8', env });
  assert.equal(build.status, 0, build.stderr);
  return path.join(dir, 'index.html');
}
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

/** What the page says of itself: its address, the zoom and the camera, and each band by its length and its colour, with how much of its width the Kagome draws. (A band's name may
 * be another one in another page.) */
const SAYS = `const s = o.state(), d = o.disc.deep(), w = o.weave(); return JSON.stringify({ address: String(s.address).replace(/^#/, ''), zoom: s.zoom, mode: d ? d.mode : 0,
  bands: (w ? w.classes : []).filter((c) => c.half > 0).map((c) => c.len.toFixed(2) + ' ' + c.kind).sort(), kagome: (o.kagome() || []).flatMap((g) => g.classes.map((c) => c.len.toFixed(2) + ' ' + g.color + ' ' + c.drawn.toFixed(2))).sort() });`;
const says = { act: 'run', js: SAYS }, rest = (n) => Array.from({ length: n }, () => ({ act: 'rest' })), wheel = (n, x, y) => Array.from({ length: n }, () => ({ act: 'wheel', x, y, dx: 0, dy: -100, pinch: true }));
async function walk(address, ...steps) {
  const { lines, fell } = await playApart({ file: builtPage(), walk: { id: 'a deep link', device: 'laptop', address: `#${address}`, theme: 'dark', steps: [...rest(20), ...steps.flat(Infinity)] } });
  assert.equal(fell, undefined);
  assert.deepEqual(lines.filter((l) => /^(ERROR|REJECTED|console\.(error|warn)|  threw )/.test(l)), [], `${address}: the page runs without an error`);
  return lines.filter((l) => l.startsWith('  gives "{')).map((l) => JSON.parse(JSON.parse(l.slice(8))));
}

// (The view stands in such a link in six digits, by which a cone point that lies on a band's line is a little beside it, one copy to the left and another to the right: every band was gray, and stayed so. Until Fri 25
// Dec 2026)
test('a link to a place deep in the Weave or the Kagome opens it in the colours that it was left in, with the same bands, and says the same words again', async () => {
  // (from the camera by the rim, 1, and from the one far inside, 2)
  await Promise.all([['k=3333&p=01a.a23&c=2.63392_0_0&print=weave&marks=0', 34, 2, 0.42, 0.55], ['k=22222&print=kagome&marks=0', 12, 1, 0.56, 0.44], ['k=o22&print=weave&marks=0&chart=klein', 34, 2, 0.6, 0.6]].map(async ([address, notches, camera, x, y]) => {
    const [whole, left] = await walk(address, says, wheel(notches, x, y), rest(8), says), at = `${address} at ${left.zoom.toFixed(0)} times`;
    assert.ok(left.mode === camera && whole.bands.length > 3, `${at}: by the camera ${left.mode}`);
    const [opened] = await walk(left.address, says);
    assert.deepEqual([left.bands, left.kagome], [whole.bands, whole.kagome], `${at}: zoomed in to`);
    assert.deepEqual([opened.bands, opened.kagome], [whole.bands, whole.kagome], `${at}: opened`);
    assert.equal(opened.address, left.address, `${at}: the page writes the same words again`);
  }));
  // (the reader's own link, 1,808 times in)
  const [its] = await walk('k=3333&p=01a.a23&c=2.63392_0_0&print=weave&v=0_-2.3962954365_0.6063665979_2.2672262063&lz=7.5&dr=1399.815448&da=1.052161&ls=6.753514&dm=1.081036_0.235567_-0.473424_-0.046251_1.090294_-0.4369_-0.413252_-0.4942_1.189543', says);
  assert.ok(its.zoom > 1800 && its.bands.length === 4 && !its.bands.some((b) => b.endsWith(PLAIN)), `${its.bands}`);
});

// (the radial views, the geodesic strip since Mon 28 Dec 2026 and a tube's ring since the day after end at eight times. The page writes no such link of them, and one that is put together by hand had the far camera on the strip, which knows nothing of that view)
test('a link that names a view with an end to its zoom, and has the far camera\'s words beside it, opens that view as near as it goes', async () => {
  const [log, strip, ring, band] = await Promise.all(['k=3333&p=01a.a23&c=2.63392_0_0&chart=log', 'k=ff&c=2.4_0_1&chart=geodesic', 'k=ff&c=2.4_0_1&chart=ring', 'k=ff&c=2.4_0_1&chart=band'].map(async (a) => (await walk(`${a}&print=chain&marks=0&lz=4&dr=0.9&da=0`, says))[0]));
  assert.ok(band.mode > 0 && band.zoom > 50, `the band goes on: ${band.zoom} times, by the camera ${band.mode}`);
  for (const [r, chart] of [[log, 'log'], [strip, 'geodesic'], [ring, 'ring']]) assert.ok(r.mode === 0 && r.zoom <= 8 && r.address.includes(`chart=${chart}`) && !/(^|&)lz=/.test(r.address), `${chart}: ${r.zoom} times, by the camera ${r.mode}, ${r.address}`);
});

// (Found on Sat 26 Dec 2026, by the ground's shade on either side of 16 times: on the band such a link opened on bare ground, for the camera had taken the picture before the band was put on its line. And the page
// had forgotten the turn that this camera had made: a phone's band left for the disc came to stand on its side.)
test('a link that says a zoom past 16 times and no place opens where one with a little less does, in every chart', async () => {
  const there = { act: 'run', js: 'const d = o.disc, r = d.rect(), { M } = o.model().geo; return JSON.stringify({ M: Object.entries(M).map(([y, T]) => [y, Array.from(T)]), gone: o.gone(), G: d.hypGeom(), W: r.width, H: r.height, deep: !!d.deep() });' };
  await Promise.all([['3333', 'disc'], ['3333', 'klein'], ['3333', 'uhp'], ['3333', 'band'], ['2223', 'band'], ['23f', 'band']].map(async ([sig, chart]) => {
    const home = makeModel(parseSignature(sig)), tiles = tilesWithin(home.geo, 40), of = `${sig}, ${chart}`;
    /** A place of the opening picture on its tile. (A page far in a zoom may stand on a copy that lies far out of its picture.) */
    const onTile = (x) => { const t = locate(home.geo, x); return [t.y, apply(inv(t.M), x)]; };
    const apart = ([y, a], [z, b]) => { const x = apply(home.geo.M[y], a); return Math.min(...tiles.filter((t) => t.y === z).map((t) => dist(x, apply(t.M, b)))); };
    /** What a point of the pane shows: by the tile that the page stands on, and by the way that the page says it has come from its opening. */
    const shown = ({ M: [[y, T]], gone, G, W, H }, dx, dy) => { const p = unproject(G, W / 2 + dx, H / 2 + dy).p; return [mul(home.geo.M[y], inv(T)), inv(gone)].map((back) => onTile(apply(back, p))); };
    const [[near], [far]] = await Promise.all([15.8, 16.2].map((z) => walk(`k=${sig}&print=chain&marks=0&chart=${chart}&z=${z}`, there)));
    assert.ok(!near.deep && far.deep, `${of}: by the two cameras`);
    for (const [dx, dy] of [[0, 0], [300, 0]]) {
      const [a, wayA] = shown(near, dx, dy), [b, wayB] = shown(far, dx, dy);
      assert.ok(apart(a, b) < 0.02, `${of}: ${apart(a, b).toFixed(2)} away from what is there a little farther out`);
      assert.ok(apart(a, wayA) < 1e-6 && apart(b, wayB) < 1e-6, `${of}: the page knows the way that it has come (${apart(a, wayA).toFixed(3)} and ${apart(b, wayB).toFixed(3)} off)`);
    }
  }));
});

// (By the rim an address tells the view from the pane's radius over it, and until Sun 27 Dec 2026 from a tile that lies there, as much as four units below the picture. The page stands on one under the picture now, and with it goes the
// copy that the colours and the times stand on. The two pages of each pair showed one picture when the second address was made: measured beside the page that made the first, 0.001 of 255)
test('an address by the rim from before Sun 27 Dec 2026, told from a tile that lies far below its picture, opens on the tile under that, and on the same copy of its colours', async () => {
  const same = { act: 'run', js: `const s = o.state(), { st, geo } = o.model(), at = geo.M[st.root], c = geo.hex[st.root].centre; return JSON.stringify({ address: String(s.address).replace(/^#/, ''), far: Math.acosh(at[6] * c[0] + at[7] * c[1] + at[8] * c[2]) });` };
  const AT = 'k=*642&p=k0-k1-k2&c=&chart=band&print=scrolls&tc=t4.r1.0.r2&', PAIRS = [
    ['v=0_1.0391516439_0.318409377_1.9032744051&lz=2.833213&dr=18.027698&da=0&dm=-0.98869_-0.22235_0.164159_0.18347_-1.021884_0.279121_-0.105689_-0.306083_1.051122',
      'v=0_1.5362615134_3.2604044545_-1.1391167813&copy=0_1r&lz=2.833213&dr=18.027698&da=0&dx=0&dm=1.096237_-0.00892_0.449238_5.42517_11.859509_13.003093_5.443731_11.817277_13.049224'],
    ['v=0_-2.7133462333_0.156607256_2.6186147772&copy=0_2r&lz=3.401197&dr=31.111183&da=0&dm=1.0052_0.100173_-0.143047_-0.090169_0.998065_-0.065301_-0.136229_-0.078539_1.012288',
      'v=0_1.5508754132_3.8319089953_-1.1318231728&copy=0_1r&lz=3.401197&dr=31.111183&da=0&dx=0&dm=1.1004567_-0.0086608_0.4594344_9.7918615_20.9016011_23.0598673_9.8026301_20.8776675_23.0861118']];
  const told = (address) => Object.fromEntries(new URLSearchParams(address)), close = (a, b) => a.split('_').every((v, i) => Math.abs(v - b.split('_')[i]) < 2e-4);
  for (const pair of PAIRS) {
    const [old, own] = (await Promise.all(pair.map((words) => walk(AT + words, same)))).map(([says]) => says), a = told(old.address), b = told(own.address);
    assert.ok(old.far < 2.3 && own.far < 2.3, `${pair[0]}: it stands on a tile ${old.far.toFixed(1)} away from its picture`);
    assert.equal(own.address, AT + pair[1], 'an address of now stays as it is');
    assert.ok(close(a.dm, b.dm) && a.copy === b.copy, `${pair[0]}: ${old.address}`);
  }
});

// (While the Surface is in front the disc stands on that stage, which is of another size, and the camera is still of the Pattern's pane: the next chart opened 1.4 times too near. Found by a reader of the links, Sun 27 Dec 2026, Hub #570)
test('past 16 times another chart opens as near with the Surface in front as it does with the Pattern', async () => {
  const run = (js) => ({ act: 'run', js: `${js}; return ''` });
  await Promise.all([['disc', 'klein', 24], ['disc', 'klein', 17], ['band', 'klein', 18], ['disc', 'uhp', 18]].map(async ([from, to, z]) => {
    const [own, other] = await Promise.all([[], [run("o.setMain('surface')"), rest(12)]].map((first) => walk(`k=3333&print=quotient&chart=${from}&z=${z}`, first, run(`o.setChart('${to}')`), rest(12), run("o.setMain('pattern')"), rest(12), says))), at = `${from}, ${z} times, then ${to}`;
    // (the half-plane's unit is another part of a small stage than of a large one, by a twentieth)
    assert.ok(own[0].zoom < 15.9 && Math.abs(Math.log(other[0].zoom / own[0].zoom)) < (to === 'uhp' ? 0.07 : 0.002), `${at}: ${other[0].zoom.toFixed(2)} times, and ${own[0].zoom.toFixed(2)} with the Pattern in front`);
  }));
});
