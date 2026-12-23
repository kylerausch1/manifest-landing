/* Schaal 2027 Workout Cockpit PWA - Offline-First App-Shell Service Worker v10 */
'use strict';

var CACHE_VERSION = 'schaal-2027-pwa-v10';
var APP_SHELL_CACHE = CACHE_VERSION;

var PRECACHE_ASSETS = [
  './',
  './index.html',
  './css/app.css',
  './css/02_cockpit_v6.css',
  './css/03_multi_ex_v7.css',
  './js/01_config_and_idb.js',
  './js/02_dosage_and_set_engine.js',
  './js/03_swim_and_form_exporter.js',
  './js/04_calendar_and_session_nav.js',
  './js/05_modals_and_sync_ui.js',
  './js/06_app_data_and_views.js',
  './js/07a_sync_engine.js',
  './js/07_app_modals_and_boot.js',
  './js/07c_subexercise_engine.js',
  './js/07d_multi_ex_view.js',
  './js/07b_modality_logger.js',
  './js/08_app_ui_and_boot.js',
  './manifest.json',
  './assets/icon-512.svg'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then(function (cache) {
      return Promise.all(PRECACHE_ASSETS.map(function (url) {
        return fetch(new Request(url, { cache: 'reload' })).then(function (resp) {
          if (!resp.ok) throw new Error('Precache failed: ' + url);
          return cache.put(url, resp);
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k !== APP_SHELL_CACHE ? caches.delete(k) : Promise.resolve();
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(function (netResp) {
        var copy = netResp.clone();
        caches.open(APP_SHELL_CACHE).then(function (c) { c.put('./index.html', copy); });
        return netResp;
      }).catch(function () {
        return caches.match('./index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (cached) {
      return cached || fetch(req).then(function (netResp) {
        if (netResp && netResp.status === 200) {
          var copy = netResp.clone();
          caches.open(APP_SHELL_CACHE).then(function (c) { c.put(req, copy); });
        }
        return netResp;
      });
    })
  );
});
