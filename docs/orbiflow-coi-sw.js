self.__ORBIFLOW_BUILD__="81296b3";self.__ORBIFLOW_BUILD_TS__="2026-12-20T12:58:22.934Z";self.__ORBIFLOW_BUILD_MARK__="unpushed";
// orbiflow-coi-sw.js — Scoped Service Worker that toggles COOP/COEP headers
// ONLY for index.html and the /orbiflow/ root when ?coi=1 is requested.
// Crossing CrossOriginMode::Shared <-> Isolated forces WebKit on iPadOS Chrome (CriOS)
// to swap BrowsingContextGroup and create a fresh 120 Hz WKDisplayLinkHandler.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.mode !== 'navigate') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  const p = url.pathname;
  const isTargetDoc = p.endsWith('/')
    || p.endsWith('/index.html')
    || p.endsWith('/orbiflow');
  if (!isTargetDoc) return;
  if (url.searchParams.get('coi') !== '1') return;

  event.respondWith((async () => {
    const cleanUrl = new URL(url.toString());
    cleanUrl.searchParams.delete('n');
    cleanUrl.searchParams.delete('coi');
    const upstream = cleanUrl.toString();
    const res = upstream === req.url
      ? await fetch(req)
      : await fetch(upstream, { credentials: req.credentials, redirect: req.redirect });
    if (!res || res.status === 0) return res;
    const headers = new Headers(res.headers);
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers,
    });
  })());
});
