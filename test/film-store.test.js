// Where the films of the flow are kept and looked for (film-store.js): the browser's store, a file beside the page, or nowhere; and nothing that goes wrong there comes out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFilmStore } from '../src/film-store.js';
import { SHIPPED } from '../src/film-list.js';
import { isFilmKey } from '../src/film-key.js';
import { packFilm, unpackFilm, filmError } from '../src/film-pack.js';
import { streams } from './_film.js';

const FILMS = new URL('../docs/films/', import.meta.url), word = (i) => `e1${String(i).padStart(11, '0')}`;
const film = streams(24, 24, 8), bytes = packFilm(film);

/** As much of the browser's database as the store asks for. */
function database() {
  const rows = new Map(), soon = (f) => queueMicrotask(f);
  function transaction() {
    const turn = {};
    let open = 0;
    const answer = (result) => { const asked = { result }; open++; soon(() => { asked.onsuccess?.({ target: asked }); if (!--open) soon(() => { if (!open) turn.oncomplete?.(); }); }); return asked; };
    turn.objectStore = () => ({
      get: (k) => answer(rows.get(k)), count: (k) => answer(k === undefined ? rows.size : +rows.has(k)),
      put: (row) => { rows.set(row.key, row); return answer(row.key); }, delete: (k) => { rows.delete(k); return answer(); },
      index: () => ({ openCursor() {
        const list = [...rows.values()].sort((a, b) => a.at - b.at), asked = {};
        const step = (i) => { open++; soon(() => { asked.result = i < list.length ? { primaryKey: list[i].key, delete: () => rows.delete(list[i].key), continue: () => step(i + 1) } : null; asked.onsuccess({ target: asked }); if (!--open) soon(() => { if (!open) turn.oncomplete?.(); }); }); };
        step(0);
        return asked;
      } }),
    });
    return turn;
  }
  return { rows, open() { const asked = { result: { transaction, createObjectStore: () => ({ createIndex() {} }) } }; soon(() => { asked.onupgradeneeded(); asked.onsuccess(); }); return asked; } };
}
const server = (files) => { const asked = []; return { asked, ask: async (url) => { asked.push(url); const f = files[url]; return { ok: !!f, arrayBuffer: async () => f.buffer.slice(f.byteOffset, f.byteOffset + f.length) }; } }; };
const BASE = 'https://spacesheep.example/v/abc/index.html?theme=dark';

test('a film that was kept is found again, and no server is asked', async () => {
  const db = database(), { asked, ask } = server({}), store = createFilmStore({ idb: () => db, ask, base: () => BASE, shipped: new Set() });
  assert.equal(await store.findFilm(word(1)), null);
  assert.equal(await store.keepFilm(word(1), film), true);
  const again = await createFilmStore({ idb: () => db, ask, base: () => BASE, shipped: new Set() }).findFilm(word(1));
  assert.ok(filmError(film, again) < 0.03);
  assert.equal(await store.keepFilm(word(1), film), true);
  assert.deepEqual(asked, []);
  assert.equal((await store.findFilm(word(1), { most: 12 })).side[0], 12);
});

test('the last ones asked for stay', async (t) => {
  let now = 1000;
  t.mock.method(Date, 'now', () => now++);
  const db = database(), store = createFilmStore({ idb: () => db, shipped: new Set(), kept: 3 });
  for (const i of [1, 2, 3]) await store.keepFilm(word(i), film);
  await store.findFilm(word(1));
  await store.keepFilm(word(4), film);
  assert.deepEqual([...db.rows.keys()].sort(), [word(1), word(3), word(4)]);
});

test('one that stands beside the page is fetched once, from the folder that the page is in', async () => {
  const at = `https://spacesheep.example/v/abc/films/${word(5)}.bin`, db = database(), { asked, ask } = server({ [at]: bytes }), store = createFilmStore({ idb: () => db, ask, base: () => BASE, shipped: new Set([word(5)]) });
  assert.ok(filmError(film, await store.findFilm(word(5))) < 0.03);
  await new Promise((go) => setTimeout(go, 20));
  assert.ok(await store.findFilm(word(5)));
  assert.deepEqual(asked, [at]);
});

test('with no word nothing is opened and nothing asked', async () => {
  const never = () => assert.fail('asked'), store = createFilmStore({ idb: never, ask: never, base: never, shipped: new Set(['']) });
  for (const key of ['', undefined, '../../x', 'e1']) { assert.equal(await store.findFilm(key), null); assert.equal(await store.keepFilm(key, film), false); }
});

test('a browser with no store, one that never answers, no network, a file, a page of the server’s own: there is no film, or the shipped one, and nothing is thrown', async () => {
  const at = `https://spacesheep.example/v/abc/films/${word(6)}.bin`, refused = () => { throw new DOMException('denied', 'SecurityError'); }, dumb = () => ({ open: () => ({}) }), shipped = new Set([word(6)]);
  for (const idb of [refused, dumb, () => undefined]) {
    const there = createFilmStore({ idb, ask: server({ [at]: bytes }).ask, base: () => BASE, shipped, patience: 20 });
    assert.ok(await there.findFilm(word(6)));
    assert.equal(await there.keepFilm(word(7), film), false);
    assert.equal(await there.findFilm(word(7)), null);
  }
  const html = new TextEncoder().encode('<!doctype html><html><body>Not here, but this is what there is instead.</body></html>');
  for (const ask of [async () => { throw new TypeError('Failed to fetch'); }, server({}).ask, server({ [at]: html }).ask, server({ [at]: bytes.subarray(0, 40) }).ask]) assert.equal(await createFilmStore({ idb: () => database(), ask, base: () => BASE, shipped }).findFilm(word(6)), null);
  const file = server({});
  assert.equal(await createFilmStore({ idb: () => database(), ask: file.ask, base: () => 'file:///tmp/orbiflow.html', shipped }).findFilm(word(6)), null);
  assert.deepEqual(file.asked, []);
});

test('a broken film in the store is thrown out, and fetched', async () => {
  const at = `https://spacesheep.example/v/abc/films/${word(8)}.bin`, db = database(), store = createFilmStore({ idb: () => db, ask: server({ [at]: bytes }).ask, base: () => BASE, shipped: new Set([word(8)]) });
  db.rows.set(word(8), { key: word(8), bytes: bytes.subarray(0, 50), at: 1 });
  assert.ok(await store.findFilm(word(8)));
});

test('the page’s list and the folder have the same films, each of this version of the fluid, whole, and under 200 kB', () => {
  const there = fs.existsSync(FILMS) ? fs.readdirSync(FILMS).sort() : [];
  assert.deepEqual(there, [...SHIPPED].map((k) => `${k}.bin`).sort());
  for (const f of there) {
    assert.ok(isFilmKey(f.slice(0, -4)), `${f}: of another version of the fluid (node tools/films.mjs)`);
    const data = fs.readFileSync(new URL(f, FILMS));
    assert.ok(data.length < 200e3, `${f}: ${data.length} bytes`);
    assert.ok(unpackFilm(new Uint8Array(data), { most: 16 }), f);
  }
});
