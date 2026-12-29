// The film of a flow as a small file, and back (film-pack.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { packFilm, packSteps, unpackFilm, unpackSteps, filmError, isFilm, LOSS } from '../src/film-pack.js';
import { streams } from './_film.js';

test('a film comes back as it was, but for the loss, from a small part of its bytes', () => {
  for (const [w, h, shots] of [[96, 96, 72], [97, 64, 24], [40, 75, 9], [160, 130, 8]]) {
    const film = streams(w, h, shots), bytes = packFilm(film), back = unpackFilm(bytes), off = filmError(film, back);
    assert.ok(off < 1.1 * LOSS, `${w} × ${h} × ${shots}: off by ${off}`);
    assert.ok(bytes.length < film.data.byteLength / 60, `${bytes.length} bytes`);
    assert.deepEqual([back.period, back.side, back.shots, back.start], [6, [w, h], shots, 1.25]);
  }
});

test('less loss when that is asked for', () => {
  const film = streams(64, 64, 24), [fine, rough] = [0.002, 0.05].map((loss) => packFilm(film, { loss }));
  assert.ok(filmError(film, unpackFilm(fine)) < 0.0025);
  assert.ok(fine.length > 1.5 * rough.length);
});

test('on fewer cells it is the same flow', () => {
  const film = streams(128, 96, 24, 0.12), small = unpackFilm(packFilm(film, { loss: 0.005 }), { most: 64 });
  assert.deepEqual(small.side, [64, 64]);
  assert.ok(filmError(streams(64, 64, 24, 0.12), small) < 0.012, String(filmError(streams(64, 64, 24, 0.12), small)));
});

test('large numbers, and a flow of nothing', () => {
  const lone = streams(16, 16, 8);
  lone.data.fill(0); lone.data[37] = 5000;
  assert.ok(filmError(lone, unpackFilm(packFilm(lone, { loss: 1e-4 }))) < 2e-3);
  const even = streams(16, 16, 9);
  even.data.fill(1000);
  assert.ok(filmError(even, unpackFilm(packFilm(even, { loss: 1e-4 }))) < 2e-4);
  lone.data.fill(0);
  assert.equal(filmError(lone, unpackFilm(packFilm(lone))), 0);
});

test('what is no film is refused, on the way in and on the way out', () => {
  const film = streams(32, 32, 8);
  assert.ok(isFilm(film));
  for (const bad of [null, {}, { ...film, side: [32, 31] }, { ...film, period: 0 }, { ...film, start: NaN }, { ...film, data: film.data.map((x, i) => (i === 77 ? NaN : x)) }]) assert.equal(packFilm(bad), null);
  const bytes = packFilm(film);
  for (const bad of [null, new Uint8Array(0), new TextEncoder().encode('<!doctype html><html><body>a page of the server’s own</body></html>'), bytes.subarray(0, 60), bytes.subarray(0, bytes.length >> 1)]) assert.equal(unpackFilm(bad), null);
  // (one wrong bit anywhere: in the step it made a flow of any strength, and one of the first bytes of the waves another flow)
  for (let at = 0; at < bytes.length; at += at < 40 ? 1 : 97) { const off = bytes.slice(); off[at] ^= 1 << (at % 8); assert.equal(unpackFilm(off), null, `a wrong bit in the byte ${at}`); }
  const newer = bytes.slice(); newer[2]++;
  assert.equal(unpackFilm(newer), null);
});

test('both ways are made in many steps, so that neither keeps the page for long', () => {
  const always = function* () { yield; }, count = (steps) => { for (let n = 1; ; n++) { const { done, value } = steps.next(); if (done) return { n, value }; } };
  const film = streams(128, 128, 72), there = count(packSteps(film, { rest: always })), back = count(unpackSteps(there.value, { rest: always }));
  assert.ok(there.n > 800, `${there.n} steps in`);
  assert.ok(back.n > 600, `${back.n} steps back`);
});
