var CACHE_NAME = 'blossom-mobile-v1';
var ASSETS = [
  './',
  './index.html',
  './style.css',
  './audio-engine.js',
  './ui.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE_NAME).then(function (cache) { return cache.addAll(ASSETS); }));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n !== CACHE_NAME; }).map(function (n) { return caches.delete(n); }));
  }));
  self.clients.claim();
});

self.addEventListener('fetch', function (e) {
  if (e.request.url.startsWith('https://fonts.')) {
    e.respondWith(caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(e.request).then(function (r) {
        return r || fetch(e.request).then(function (resp) { cache.put(e.request, resp.clone()); return resp; });
      });
    }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request); }));
});
