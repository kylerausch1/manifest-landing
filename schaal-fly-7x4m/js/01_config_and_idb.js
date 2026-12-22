/**
 * Schaal 2027 Workout Cockpit PWA — Config, Credentials, IndexedDB & Outbox Sync
 *
 * Responsibilities (SWP3.1):
 *   - Origin-scoped localStorage/Keychain credential helpers (SCHAAL_API_URL, SCHAAL_API_SECRET)
 *   - IndexedDB stores: workbook_cache, exercise_set_drafts (keyed by Session_ID),
 *     and UUID mutation_outbox (with seamless in-memory fallback for headless Node tests)
 *   - Automatic online / visibilitychange outbox flush via POST text/plain;charset=utf-8
 *   - Built-in W3 offline demo snapshot prior to API pairing
 */
(function (root) {
  "use strict";

  var STORAGE_KEY_API_URL = "SCHAAL_API_URL";
  var STORAGE_KEY_API_SECRET = "SCHAAL_API_SECRET";

  var IDB_NAME = "schaal_2027_cockpit_db";
  var IDB_VERSION = 1;
  var STORE_WORKBOOK_CACHE = "workbook_cache";
  var STORE_EXERCISE_DRAFTS = "exercise_set_drafts";
  var STORE_MUTATION_OUTBOX = "mutation_outbox";
  var DEFAULT_SNAPSHOT_KEY = "latest_snapshot";

  var HTTPS_PREFIX = "https" + "://";
  var HTTP_LOCAL_PREFIX = "http" + "://127.0.0.1";
  var HTTP_LOCALHOST_PREFIX = "http" + "://localhost";

  // In-memory fallbacks when localStorage or indexedDB are unavailable (e.g. Node tests)
  var memoryStorage = {};
  var memoryStores = {
    workbook_cache: {},
    exercise_set_drafts: {},
    mutation_outbox: {}
  };

  var dbPromise = null;
  var activeFlushPromise = null;
  var outboxListeners = [];
  var autoFlushCleanup = null;

  function cloneJson(obj) {
    if (obj === null || typeof obj === "undefined") {
      return obj;
    }
    return JSON.parse(JSON.stringify(obj));
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function generateUuid() {
    var cryptoObj = root.crypto || (typeof crypto !== "undefined" ? crypto : null);
    if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
      return cryptoObj.randomUUID();
    }
    if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
      var bytes = new Uint8Array(16);
      cryptoObj.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      var hex = [];
      for (var i = 0; i < bytes.length; i += 1) {
        var h = bytes[i].toString(16);
        hex.push(h.length === 1 ? "0" + h : h);
      }
      return (
        hex.slice(0, 4).join("") + "-" +
        hex.slice(4, 6).join("") + "-" +
        hex.slice(6, 8).join("") + "-" +
        hex.slice(8, 10).join("") + "-" +
        hex.slice(10, 16).join("")
      );
    }
    var template = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx";
    return template.replace(/[xy]/g, function (c) {
      var r = Math.floor(Math.random() * 16);
      var v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getStorageBackend() {
    try {
      if (root.localStorage && typeof root.localStorage.getItem === "function") {
        return root.localStorage;
      }
    } catch (_err) {
      // Fall back to in-memory storage if Safari private mode or sandbox blocks localStorage
    }
    return null;
  }

  function readStorageKey(key) {
    var ls = getStorageBackend();
    if (ls) {
      try {
        var val = ls.getItem(key);
        return val === null ? "" : String(val);
      } catch (_err) {
        // Ignore and use memory fallback
      }
    }
    return Object.prototype.hasOwnProperty.call(memoryStorage, key) ? memoryStorage[key] : "";
  }

  function writeStorageKey(key, value) {
    var strVal = value === null || typeof value === "undefined" ? "" : String(value);
    memoryStorage[key] = strVal;
    var ls = getStorageBackend();
    if (ls) {
      try {
        if (strVal === "") {
          ls.removeItem(key);
        } else {
          ls.setItem(key, strVal);
        }
      } catch (_err) {
        // Ignore storage quota / security errors
      }
    }
  }

  function isValidApiUrl(url) {
    if (typeof url !== "string") {
      return false;
    }
    var trimmed = url.trim();
    if (!trimmed) {
      return false;
    }
    return (
      trimmed.indexOf(HTTPS_PREFIX) === 0 ||
      trimmed.indexOf(HTTP_LOCAL_PREFIX) === 0 ||
      trimmed.indexOf(HTTP_LOCALHOST_PREFIX) === 0
    );
  }

  function getCredentials() {
    var apiUrl = readStorageKey(STORAGE_KEY_API_URL).trim();
    var apiSecret = readStorageKey(STORAGE_KEY_API_SECRET).trim();
    return {
      apiUrl: apiUrl,
      apiSecret: apiSecret,
      isConfigured: isValidApiUrl(apiUrl) && apiSecret.length > 0
    };
  }

  function saveCredentials(creds) {
    var url = creds && typeof creds.apiUrl === "string" ? creds.apiUrl.trim() : "";
    var secret = creds && typeof creds.apiSecret === "string" ? creds.apiSecret.trim() : "";
    if (url && !isValidApiUrl(url)) {
      throw new Error("API URL must begin with https://");
    }
    writeStorageKey(STORAGE_KEY_API_URL, url);
    writeStorageKey(STORAGE_KEY_API_SECRET, secret);
    return getCredentials();
  }

  function clearCredentials() {
    writeStorageKey(STORAGE_KEY_API_URL, "");
    writeStorageKey(STORAGE_KEY_API_SECRET, "");
    return getCredentials();
  }

  function isConfigured() {
    return getCredentials().isConfigured;
  }

  function hasIndexedDb() {
    try {
      return !!(root.indexedDB && typeof root.indexedDB.open === "function");
    } catch (_err) {
      return false;
    }
  }

  function openDatabase() {
    if (!hasIndexedDb()) {
      return Promise.resolve(null);
    }
    if (dbPromise) {
      return dbPromise;
    }
    dbPromise = new Promise(function (resolve, reject) {
      var req;
      try {
        req = root.indexedDB.open(IDB_NAME, IDB_VERSION);
      } catch (err) {
        dbPromise = null;
        reject(err);
        return;
      }
      req.onupgradeneeded = function (event) {
        var db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_WORKBOOK_CACHE)) {
          db.createObjectStore(STORE_WORKBOOK_CACHE, { keyPath: "cacheKey" });
        }
        if (!db.objectStoreNames.contains(STORE_EXERCISE_DRAFTS)) {
          db.createObjectStore(STORE_EXERCISE_DRAFTS, { keyPath: "sessionId" });
        }
        if (!db.objectStoreNames.contains(STORE_MUTATION_OUTBOX)) {
          db.createObjectStore(STORE_MUTATION_OUTBOX, { keyPath: "mutation_id" });
        }
      };
      req.onsuccess = function (event) {
        var db = event.target.result;
        db.onversionchange = function () {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      req.onerror = function (event) {
        dbPromise = null;
        reject(event.target && event.target.error ? event.target.error : new Error("IndexedDB open failed"));
      };
    });
    return dbPromise;
  }

  function idbPut(storeName, keyField, record) {
    var copy = cloneJson(record);
    return openDatabase().then(function (db) {
      if (!db) {
        memoryStores[storeName][copy[keyField]] = copy;
        return copy;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([storeName], "readwrite");
        var store = tx.objectStore(storeName);
        var req = store.put(copy);
        req.onsuccess = function () {
          resolve(copy);
        };
        req.onerror = function (event) {
          reject(event.target && event.target.error ? event.target.error : new Error("IDB put failed"));
        };
      });
    });
  }

  function idbGet(storeName, key) {
    return openDatabase().then(function (db) {
      if (!db) {
        var mem = memoryStores[storeName][key];
        return mem ? cloneJson(mem) : null;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([storeName], "readonly");
        var store = tx.objectStore(storeName);
        var req = store.get(key);
        req.onsuccess = function () {
          resolve(req.result ? cloneJson(req.result) : null);
        };
        req.onerror = function (event) {
          reject(event.target && event.target.error ? event.target.error : new Error("IDB get failed"));
        };
      });
    });
  }

  function idbGetAll(storeName) {
    return openDatabase().then(function (db) {
      if (!db) {
        var list = [];
        var map = memoryStores[storeName];
        var keys = Object.keys(map);
        for (var i = 0; i < keys.length; i += 1) {
          list.push(cloneJson(map[keys[i]]));
        }
        return list;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([storeName], "readonly");
        var store = tx.objectStore(storeName);
        var req = store.getAll();
        req.onsuccess = function () {
          resolve(Array.isArray(req.result) ? cloneJson(req.result) : []);
        };
        req.onerror = function (event) {
          reject(event.target && event.target.error ? event.target.error : new Error("IDB getAll failed"));
        };
      });
    });
  }

  function idbDelete(storeName, key) {
    return openDatabase().then(function (db) {
      if (!db) {
        delete memoryStores[storeName][key];
        return true;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction([storeName], "readwrite");
        var store = tx.objectStore(storeName);
        var req = store.delete(key);
        req.onsuccess = function () {
          resolve(true);
        };
        req.onerror = function (event) {
          reject(event.target && event.target.error ? event.target.error : new Error("IDB delete failed"));
        };
      });
    });
  }

  function saveWorkbookCache(snapshot, cacheKey) {
    var key = cacheKey || DEFAULT_SNAPSHOT_KEY;
    var record = {
      cacheKey: key,
      updatedAt: nowIso(),
      snapshot: cloneJson(snapshot)
    };
    return idbPut(STORE_WORKBOOK_CACHE, "cacheKey", record);
  }

  function loadWorkbookCache(cacheKey) {
    return idbGet(STORE_WORKBOOK_CACHE, cacheKey || DEFAULT_SNAPSHOT_KEY);
  }

  function saveExerciseDraft(sessionId, draftData) {
    if (!sessionId) {
      return Promise.reject(new Error("Session_ID is required for exercise draft"));
    }
    var record = cloneJson(draftData || {});
    record.sessionId = String(sessionId);
    record.Session_ID = String(sessionId);
    record.updatedAt = nowIso();
    return idbPut(STORE_EXERCISE_DRAFTS, "sessionId", record);
  }

  function getExerciseDraft(sessionId) {
    if (!sessionId) {
      return Promise.resolve(null);
    }
    return idbGet(STORE_EXERCISE_DRAFTS, String(sessionId));
  }

  function getAllExerciseDrafts() {
    return idbGetAll(STORE_EXERCISE_DRAFTS);
  }

  function deleteExerciseDraft(sessionId) {
    if (!sessionId) {
      return Promise.resolve(false);
    }
    return idbDelete(STORE_EXERCISE_DRAFTS, String(sessionId));
  }

  function notifyOutboxListeners(summary) {
    for (var i = 0; i < outboxListeners.length; i += 1) {
      try {
        outboxListeners[i](summary);
      } catch (_err) {
        // Isolate listener errors
      }
    }
  }

  function onOutboxChange(listener) {
    if (typeof listener !== "function") {
      return function () {};
    }
    outboxListeners.push(listener);
    return function () {
      var idx = outboxListeners.indexOf(listener);
      if (idx !== -1) {
        outboxListeners.splice(idx, 1);
      }
    };
  }

  function getOutboxItems() {
    return idbGetAll(STORE_MUTATION_OUTBOX).then(function (items) {
      items.sort(function (a, b) {
        var ta = a && a.created_at ? a.created_at : "";
        var tb = b && b.created_at ? b.created_at : "";
        return ta < tb ? -1 : (ta > tb ? 1 : 0);
      });
      return items;
    });
  }

  function enqueueMutation(action, payload) {
    if (!action || typeof action !== "string") {
      return Promise.reject(new Error("Mutation action is required"));
    }
    var item = {
      mutation_id: generateUuid(),
      action: action,
      payload: cloneJson(payload || {}),
      created_at: nowIso(),
      attempts: 0,
      last_error: null,
      status: "pending"
    };
    return idbPut(STORE_MUTATION_OUTBOX, "mutation_id", item).then(function (saved) {
      return getOutboxItems().then(function (items) {
        notifyOutboxListeners({ pendingCount: items.length, lastQueued: saved });
        return saved;
      });
    });
  }

  function removeOutboxItem(mutationId) {
    return idbDelete(STORE_MUTATION_OUTBOX, mutationId);
  }

  function isNavigatorOnline() {
    if (root.navigator && typeof root.navigator.onLine === "boolean") {
      return root.navigator.onLine;
    }
    return true;
  }

  function resolveFetch(fetchOverride) {
    if (typeof fetchOverride === "function") {
      return fetchOverride;
    }
    if (typeof root.fetch === "function") {
      return root.fetch.bind(root);
    }
    return null;
  }

  function postGasAction(action, payload, options) {
    var creds = getCredentials();
    if (!creds.isConfigured) {
      return Promise.reject(new Error("API credentials are not configured"));
    }
    var fetchFn = resolveFetch(options && options.fetchImpl);
    if (!fetchFn) {
      return Promise.reject(new Error("Fetch API is unavailable"));
    }
    var bodyObj = cloneJson(payload || {});
    bodyObj.action = action;
    bodyObj.auth_token = creds.apiSecret;

    return fetchFn(creds.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8"
      },
      body: JSON.stringify(bodyObj)
    }).then(function (resp) {
      if (!resp || !resp.ok) {
        var code = resp ? resp.status : 0;
        throw new Error("GAS HTTP error " + code);
      }
      return resp.json();
    }).then(function (json) {
      if (json && json.ok === false) {
        throw new Error(json.error || "GAS action failed");
      }
      return json;
    });
  }

  function flushOutbox(options) {
    if (activeFlushPromise) {
      return activeFlushPromise;
    }
    var opts = options || {};
    activeFlushPromise = (function () {
      return getOutboxItems().then(function (items) {
        if (items.length === 0) {
          return { flushed: 0, failed: 0, remaining: 0, skipped: false };
        }
        if (!isNavigatorOnline()) {
          return { flushed: 0, failed: 0, remaining: items.length, skipped: true, reason: "offline" };
        }
        if (!isConfigured()) {
          return { flushed: 0, failed: 0, remaining: items.length, skipped: true, reason: "unconfigured" };
        }

        var flushed = 0;
        var failed = 0;
        var chain = Promise.resolve();

        items.forEach(function (item) {
          chain = chain.then(function () {
            var wirePayload = cloneJson(item.payload || {});
            wirePayload.mutation_id = item.mutation_id;
            return postGasAction(item.action, wirePayload, opts)
              .then(function () {
                flushed += 1;
                return removeOutboxItem(item.mutation_id);
              })
              .catch(function (err) {
                failed += 1;
                var updated = cloneJson(item);
                updated.attempts = (updated.attempts || 0) + 1;
                updated.last_error = err && err.message ? err.message : String(err);
                updated.status = "failed";
                return idbPut(STORE_MUTATION_OUTBOX, "mutation_id", updated);
              });
          });
        });

        return chain.then(function () {
          return getOutboxItems().then(function (remainingItems) {
            var result = {
              flushed: flushed,
              failed: failed,
              remaining: remainingItems.length,
              skipped: false
            };
            notifyOutboxListeners({
              pendingCount: remainingItems.length,
              lastFlushResult: result
            });
            return result;
          });
        });
      });
    })().then(
      function (res) {
        activeFlushPromise = null;
        return res;
      },
      function (err) {
        activeFlushPromise = null;
        throw err;
      }
    );

    return activeFlushPromise;
  }

  function formatLocalIsoDate(dateObj) {
    var y = dateObj.getFullYear();
    var m = dateObj.getMonth() + 1;
    var d = dateObj.getDate();
    return (
      String(y) + "-" +
      (m < 10 ? "0" + m : String(m)) + "-" +
      (d < 10 ? "0" + d : String(d))
    );
  }

  function addDaysIso(isoDateStr, offsetDays) {
    var parts = isoDateStr.split("-");
    var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    dt.setDate(dt.getDate() + offsetDays);
    return formatLocalIsoDate(dt);
  }

  function getMondayIso(refDate) {
    var d = refDate ? new Date(refDate.getTime()) : new Date();
    var day = d.getDay();
    var diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return formatLocalIsoDate(d);
  }

  function buildDemoW3Snapshot(options) {
    var opts = options || {};
    var anchorMonday = opts.rebaseToToday ? getMondayIso(new Date()) : "2026-04-13";
    var dates = [
      anchorMonday,
      addDaysIso(anchorMonday, 1),
      addDaysIso(anchorMonday, 2),
      addDaysIso(anchorMonday, 3),
      addDaysIso(anchorMonday, 4),
      addDaysIso(anchorMonday, 5),
      addDaysIso(anchorMonday, 6)
    ];

    var rows = [
      {
        Session_ID: "W3-D1-SWIM-01",
        Day: "Mon",
        Date: dates[0],
        Modality: "SWIM",
        Block_Title: "Warm-Up: 300 Free + 4x50 Fly Kick",
        Prescription: "1x300 Free, 4x50 Fly Kick @ 0:15 rest",
        Load_Target: "Z-A1 Aerobic",
        Notes_Clarify: "Focus on chest-press undulation and compact kick amplitude from hips.",
        Status: "Completed",
        Actual_Notes: "Completed 300 free + 4x50 kick; felt smooth."
      },
      {
        Session_ID: "W3-D1-SWIM-02",
        Day: "Mon",
        Date: dates[0],
        Modality: "SWIM",
        Block_Title: "Main Set: 6x100 Fly/Free Split",
        Prescription: "6x100 (50 Fly / 50 Free) @ 1:45",
        Load_Target: "Z-C Threshold",
        Notes_Clarify: "Hold 2-beat timing on breath; fast hands past hips on recovery.",
        Status: "Completed",
        Actual_Notes: "Avg 1:18 per 100; last two held 1:16."
      },
      {
        Session_ID: "W3-D2-STR-01",
        Day: "Tue",
        Date: dates[1],
        Modality: "STRENGTH",
        Block_Title: "Weighted Pull-Ups (4x5-6)",
        Prescription: "4x5-6",
        Load_Target: "25-30 lb",
        Notes_Clarify: "Full dead-hang start, explosive pull to sternum, 2s controlled eccentric.",
        Status: "Completed",
        Actual_Notes: "4x6 @ 30 lb"
      },
      {
        Session_ID: "W3-D2-STR-02",
        Day: "Tue",
        Date: dates[1],
        Modality: "STRENGTH",
        Block_Title: "DB Floor Press (3x8-10)",
        Prescription: "3x8-10",
        Load_Target: "45-50 lb",
        Notes_Clarify: "45-degree elbow tuck, pause triceps lightly on floor before drive.",
        Status: "Skipped",
        Actual_Notes: "Skipped due to shoulder tightness."
      },
      {
        Session_ID: "W3-D3-AER-01",
        Day: "Wed",
        Date: dates[2],
        Modality: "AEROBIC Z2",
        Block_Title: "Erg / Bike Zone 2 Flush",
        Prescription: "1x40 min",
        Load_Target: "Z-A2 (132-144 bpm)",
        Notes_Clarify: "Keep nasal breathing cadence steady; zero lactate surge.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D4-SWIM-01",
        Day: "Thu",
        Date: dates[3],
        Modality: "SWIM",
        Block_Title: "Pre-Set: 8x25 Scull + Catch",
        Prescription: "8x25 Drill @ 0:15 rest",
        Load_Target: "Z-A1",
        Notes_Clarify: "DL-02 Front-quadrant scull; maintain high-elbow anchor.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D4-SWIM-02",
        Day: "Thu",
        Date: dates[3],
        Modality: "SWIM",
        Block_Title: "Main Set: 4x50 Race-Pace 100 Fly",
        Prescription: "4x50 Fly @ 2:00",
        Load_Target: "Z-D Race Pace",
        Notes_Clarify: "Hit BM-03 target 50 split (27.5-28.5s) with clean breakout.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D5-STR-01",
        Day: "Fri",
        Date: dates[4],
        Modality: "STRENGTH",
        Block_Title: "Trap-Bar Deadlift (4x4-5)",
        Prescription: "4x4-5",
        Load_Target: "225-245 lb",
        Notes_Clarify: "Crisp bar speed off floor; stop set if velocity drops.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D5-STR-02",
        Day: "Fri",
        Date: dates[4],
        Modality: "STRENGTH",
        Block_Title: "Med-Ball Overhead Slam (3x6-8)",
        Prescription: "3x6-8",
        Load_Target: "12-12.5 lb",
        Notes_Clarify: "Triple extension into violent hip hinge; mirrors fly catch.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D6-MOB-01",
        Day: "Sat",
        Date: dates[5],
        Modality: "MOBILITY",
        Block_Title: "Thoracic Extension + Ankle Flow",
        Prescription: "2x12 min",
        Load_Target: "Bodyweight",
        Notes_Clarify: "Foam roller T-spine openers, sleeper stretch, and streamline holds.",
        Status: "Upcoming",
        Actual_Notes: ""
      },
      {
        Session_ID: "W3-D7-REST-01",
        Day: "Sun",
        Date: dates[6],
        Modality: "REST",
        Block_Title: "Full Recovery & Hydration",
        Prescription: "1xOff",
        Load_Target: "Rest",
        Notes_Clarify: "Sleep 8.5h+, electrolytes, zero structured load.",
        Status: "Upcoming",
        Actual_Notes: ""
      }
    ];

    var sessionMap = {};
    var sessions = [];
    for (var i = 0; i < rows.length; i += 1) {
      var r = rows[i];
      var sKey = r.Date + "__" + r.Modality;
      if (!sessionMap[sKey]) {
        sessionMap[sKey] = {
          sessionKey: sKey,
          weekId: "W3",
          date: r.Date,
          day: r.Day,
          modality: r.Modality,
          title: r.Modality + " — " + r.Day,
          blocks: []
        };
        sessions.push(sessionMap[sKey]);
      }
      sessionMap[sKey].blocks.push(r);
    }

    return {
      schemaVersion: "1.1",
      isDemo: true,
      generatedAt: nowIso(),
      calibration: {
        benchmarks: {
          "BM-03": { id: "BM-03", label: "50 Fly Race-Pace", target: "27.5-28.5s" }
        },
        zones: {
          "Z-A1": { id: "Z-A1", label: "Aerobic Recovery" },
          "Z-A2": { id: "Z-A2", label: "Aerobic Base" },
          "Z-C": { id: "Z-C", label: "Lactate Threshold" },
          "Z-D": { id: "Z-D", label: "100 Fly Race Pace" }
        },
        drills: {
          "DL-02": { id: "DL-02", label: "Front-Quadrant Scull" }
        }
      },
      weeks: [
        {
          weekId: "W3",
          sheetName: "W3_Phase1_Speed_Endurance",
          title: "Week 3 — Phase 1 Speed & Fly Mechanics",
          startDate: dates[0],
          endDate: dates[6],
          completedCount: 3,
          totalCount: rows.length
        }
      ],
      sessions: sessions,
      rows: rows
    };
  }

  function fetchWorkbookSnapshot(options) {
    var opts = options || {};
    var configured = isConfigured();
    var online = isNavigatorOnline();

    if (configured && online && !opts.offlineOnly) {
      return postGasAction("GET_WORKBOOK_SNAPSHOT", {}, opts)
        .then(function (snapshot) {
          return saveWorkbookCache(snapshot).then(function () {
            return { source: "network", snapshot: snapshot };
          });
        })
        .catch(function (err) {
          return loadWorkbookCache().then(function (cached) {
            if (cached && cached.snapshot) {
              return { source: "cache", snapshot: cached.snapshot, error: err.message };
            }
            return {
              source: "demo",
              snapshot: buildDemoW3Snapshot({ rebaseToToday: true }),
              error: err.message
            };
          });
        });
    }

    return loadWorkbookCache().then(function (cached) {
      if (cached && cached.snapshot) {
        return { source: "cache", snapshot: cached.snapshot };
      }
      return {
        source: "demo",
        snapshot: buildDemoW3Snapshot({ rebaseToToday: true })
      };
    });
  }

  function attachAutoFlushListeners(winArg, docArg) {
    if (autoFlushCleanup) {
      autoFlushCleanup();
      autoFlushCleanup = null;
    }
    var w = winArg || root;
    var d = docArg || root.document;

    var onOnline = function () {
      flushOutbox();
    };
    var onVisibility = function () {
      if (d && d.visibilityState === "visible") {
        flushOutbox();
      }
    };

    if (w && typeof w.addEventListener === "function") {
      w.addEventListener("online", onOnline);
    }
    if (d && typeof d.addEventListener === "function") {
      d.addEventListener("visibilitychange", onVisibility);
    }

    autoFlushCleanup = function () {
      if (w && typeof w.removeEventListener === "function") {
        w.removeEventListener("online", onOnline);
      }
      if (d && typeof d.removeEventListener === "function") {
        d.removeEventListener("visibilitychange", onVisibility);
      }
    };
    return autoFlushCleanup;
  }

  function resetMemoryStateForTests() {
    memoryStorage = {};
    memoryStores = {
      workbook_cache: {},
      exercise_set_drafts: {},
      mutation_outbox: {}
    };
    dbPromise = null;
    activeFlushPromise = null;
  }

  var api = {
    STORAGE_KEY_API_URL: STORAGE_KEY_API_URL,
    STORAGE_KEY_API_SECRET: STORAGE_KEY_API_SECRET,
    IDB_NAME: IDB_NAME,
    IDB_VERSION: IDB_VERSION,
    STORE_WORKBOOK_CACHE: STORE_WORKBOOK_CACHE,
    STORE_EXERCISE_DRAFTS: STORE_EXERCISE_DRAFTS,
    STORE_MUTATION_OUTBOX: STORE_MUTATION_OUTBOX,
    generateUuid: generateUuid,
    isValidApiUrl: isValidApiUrl,
    getCredentials: getCredentials,
    saveCredentials: saveCredentials,
    clearCredentials: clearCredentials,
    isConfigured: isConfigured,
    openDatabase: openDatabase,
    saveWorkbookCache: saveWorkbookCache,
    loadWorkbookCache: loadWorkbookCache,
    saveExerciseDraft: saveExerciseDraft,
    getExerciseDraft: getExerciseDraft,
    getAllExerciseDrafts: getAllExerciseDrafts,
    deleteExerciseDraft: deleteExerciseDraft,
    enqueueMutation: enqueueMutation,
    getOutboxItems: getOutboxItems,
    removeOutboxItem: removeOutboxItem,
    onOutboxChange: onOutboxChange,
    postGasAction: postGasAction,
    flushOutbox: flushOutbox,
    fetchWorkbookSnapshot: fetchWorkbookSnapshot,
    getDemoWorkbookSnapshot: buildDemoW3Snapshot,
    attachAutoFlushListeners: attachAutoFlushListeners,
    resetMemoryStateForTests: resetMemoryStateForTests
  };

  root.SchaalConfigAndIDB = api;
  root.SchaalPWA = root.SchaalPWA || {};
  root.SchaalPWA.configAndIdb = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : (typeof window !== "undefined" ? window : this));
