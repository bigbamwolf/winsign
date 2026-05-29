// Minimal, surgical service worker.
// It caches the app shell for offline use, but NEVER intercepts the pdf.js
// worker script or any cross-origin request. A blanket fetch interceptor
// breaks the pdf.js render pipeline, so anything outside the shell allowlist
// passes straight through to the browser with no respondWith.

var CACHE = 'pixelens-sign-v2';
var SHELL = [
  './', './index.html', './styles.css', './app.js', './manifest.webmanifest',
  './icon.svg', './icon-192.png', './icon-512.png',
  './assets/logo-light.png', './assets/logo-dark.png',
  './vendor/pdf.min.js', './vendor/pdf-lib.min.js', './vendor/signature_pad.umd.min.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(SHELL.map(function (url) { return c.add(url).catch(function () {}); }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (x) { return; }
  if (url.origin !== self.location.origin) return;        // never touch cross-origin
  if (url.pathname.indexOf('pdf.worker') !== -1) return;  // never intercept the pdf.js worker
  if (req.headers.get('range')) return;                   // never intercept range requests
  e.respondWith(
    caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        return res;
      }).catch(function () { return hit; });
    })
  );
});
