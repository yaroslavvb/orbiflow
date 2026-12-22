// serve.mjs: the page served to a driven browser on this machine, at 127.0.0.1 on a port the system gives. A tool hands
// it one page (servePage), a folder (serveFolder) or an answer of its own (serve), and names its own headers and
// addresses: what a page is given decides what it does, so each tool asks for what its own server gave before these
// were one (the take-outs' sw-36, Mon 14 Dec 2026).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HTML = 'text/html; charset=utf-8';
const MIME = {
  '.html': HTML,
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'src');
/** A file of the page's own source, for a page that a tool drives: `/__src/perf.js` is src/perf.js, and what it imports is found the same way. Its bytes, or null for any other address. */
export function sourceAt(pathname) {
  const name = pathname.startsWith('/__src/') ? pathname.slice('/__src/'.length) : '', file = path.join(SRC, name);
  return name.endsWith('.js') && file.startsWith(SRC + path.sep) && fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/** A server on 127.0.0.1, at a port the system gives, that `answer(req, res)` answers. Resolves once it listens:
 *  { server, port, origin: 'http://127.0.0.1:<port>' }. */
export function serve(answer) {
  const server = http.createServer(answer);
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    resolve({ server, port, origin: `http://127.0.0.1:${port}` });
  }));
}

/** One page, `body`, as HTML with `headers` after its type: at every address, or, when `at` lists addresses, at those
 *  alone (the query is not part of one), and 404 'not found' at any other. */
export function servePage(body, { headers = {}, at = null } = {}) {
  return serve((req, res) => {
    if (at && !at.includes((req.url || '/').split('?')[0])) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': HTML, ...headers });
    res.end(body);
  });
}

/** The files of the folder `root`, each with its type and `headers` after it: `index` at /, 403 'Forbidden' for an
 *  address out of the folder, 404 'Not found' for a file that is not there; with `favicons`, any address that begins
 *  /favicon is answered 204, with nothing. The query is not part of an address. */
export function serveFolder(root, { index = 'index.html', headers = {}, favicons = false } = {}) {
  const top = path.resolve(root);
  return serve((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (favicons && reqPath.startsWith('/favicon')) { res.writeHead(204); res.end(); return; }
    const full = path.resolve(top, reqPath === '/' ? index : reqPath.replace(/^\/+/, ''));
    if (!full.startsWith(top)) { res.writeHead(403); res.end('Forbidden'); return; }
    fs.readFile(full, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream', ...headers });
      res.end(data);
    });
  });
}
