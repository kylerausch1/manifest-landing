/* Schaal 2027 Workout Cockpit PWA - Offline-First App-Shell Service Worker */
'use strict';

var CACHE_VERSION = 'schaal-2027-pwa-v1';
var APP_SHELL_CACHE = CACHE_VERSION;

var PRECACHE_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './js/01_config_and_idb.js',
  './js/02_dosage_and_set_engine.js',
  './js/03_swim_and_form_exporter.js',
  './js/04_calendar_and_session_nav.js',
  './js/05_modals_and_sync_ui.js',
  './manifest.json',
  './assets/icon-512.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(function (cache) {
      return cache.addAll(PRECACHE_ASSETS);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (cacheNames) {
      return Promise.all(
        cacheNames.map(function (cacheName) {
          if (cacheName !== APP_SHELL_CACHE) {
            return caches.delete(cacheName);
          }
          return Promise.resolve(false);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (!request) {
    return;
  }

  // Pass all non-GET requests (including Apps Script POST sync calls) straight to network.
  if (request.method !== 'GET') {
    return;
  }

  var url;
  try {
    url = new URL(request.url);
  } catch (err) {
    return;
  }

  // Pass cross-origin requests and Apps Script execution endpoints straight to network.
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname.indexOf('/exec') !== -1) {
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cachedResponse) {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(request).then(function (networkResponse) {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          var responseToCache = networkResponse.clone();
          caches.open(APP_SHELL_CACHE).then(function (cache) {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(function () {
        if (request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return new Response('Offline', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      });
    })
  );
});

self.addEventListener('message', function (event) {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
