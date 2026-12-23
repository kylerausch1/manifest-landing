/* Schaal 2027 Workout Cockpit PWA - Resilient Google Sheets Sync & 2-Arg IDB Outbox Engine */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var STATE = Core.STATE, byId = Core.byId, setHidden = Core.setHidden, navG = root.navigator, ls = root.localStorage;

STATE.lastSyncError = "";
STATE.lastSavedUtc = "";
STATE.pendingBySessionId = {};

function setTxt(id, v) { var e = byId(id); if (e) e.textContent = v; }
function setVal(id, v) { var e = byId(id); if (e) e.value = v; }
function showPair(a, b) { setHidden(byId(b), false); setHidden(byId(a), false); }
function hidePair(a, b) { setHidden(byId(a), true); setHidden(byId(b), true); }
function cleanVal(v) { return String(v == null ? "" : v).replace(/^[\s"']+|[\s"']+$/g, ""); }
function closeAllOverlays() {
  ["pairing-modal","clarify-modal","form-modal"].forEach(function (m) { hidePair(m, m + "-backdrop"); });
  hidePair("set-logger-drawer", "set-logger-backdrop");
}

function readCreds() {
  var cfg = root.SchaalConfigAndIDB, raw = {};
  var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
  if (cfg && typeof cfg.getCredentials === "function") { try { raw = cfg.getCredentials() || {}; } catch (_e) {} }
  var u = raw.apiUrl || raw.url || raw.api_url || "", s = raw.apiSecret || raw.secret || raw.api_secret || "";
  try { if (!u && ls) u = ls.getItem(uk) || ""; if (!s && ls) s = ls.getItem(sk) || ""; } catch (_e2) {}
  return { apiUrl: cleanVal(u), apiSecret: cleanVal(s) };
}
function writeCreds(u, s) {
  var cfg = root.SchaalConfigAndIDB; u = cleanVal(u); s = cleanVal(s);
  var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
  if (cfg && typeof cfg.saveCredentials === "function") {
    try { if (cfg.saveCredentials.length >= 2) cfg.saveCredentials(u, s); else cfg.saveCredentials({ apiUrl: u, apiSecret: s, url: u, secret: s }); }
    catch (_e) { try { cfg.saveCredentials(u, s); } catch (_e2) {} }
  }
  try { if (ls) { ls.setItem(uk, u); ls.setItem(sk, s); } } catch (_e3) {}
}
function clearCreds() {
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.clearCredentials === "function") { try { cfg.clearCredentials(); } catch (_e) {} }
  try { if (ls) { ls.removeItem("SCHAAL_API_URL"); ls.removeItem("SCHAAL_API_SECRET"); } } catch (_e2) {}
}
function isPaired() { var c = readCreds(); return Boolean(c.apiUrl && c.apiSecret); }

var LS_OUTBOX_KEY = "SCHAAL_OUTBOX_BACKUP_V1";
function readBackupOutbox() {
  try {
    var raw = ls && ls.getItem(LS_OUTBOX_KEY);
    var arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_e) { return []; }
}
function writeBackupOutbox(arr) {
  try { if (ls) ls.setItem(LS_OUTBOX_KEY, JSON.stringify(arr || [])); } catch (_e) {}
}
function upsertBackupMutation(mid, act, payloadObj) {
  var arr = readBackupOutbox().filter(function (x) { return x.mutation_id !== mid; });
  arr.push({ mutation_id: mid, action: act, payload: payloadObj, created_at: new Date().toISOString() });
  writeBackupOutbox(arr);
}
function removeBackupMutation(mid) {
  if (!mid) return;
  var arr = readBackupOutbox().filter(function (x) {
    var pl = x.payload || {};
    return x.mutation_id !== mid && pl.mutation_id !== mid && pl.client_id !== mid;
  });
  writeBackupOutbox(arr);
}

function getUnifiedOutbox() {
  var cfg = root.SchaalConfigAndIDB;
  var pIdb = (cfg && typeof cfg.getOutboxItems === "function")
    ? Promise.resolve(cfg.getOutboxItems()).catch(function () { return []; })
    : Promise.resolve([]);
  return pIdb.then(function (idbItems) {
    var list = Array.isArray(idbItems) ? idbItems.slice() : [], seen = {};
    for (var i = 0; i < list.length; i++) {
      var pl = list[i].payload || list[i];
      if (list[i].mutation_id) seen[list[i].mutation_id] = true;
      if (pl.client_id) seen[pl.client_id] = true;
      if (pl.mutation_id) seen[pl.mutation_id] = true;
    }
    var bak = readBackupOutbox();
    for (var j = 0; j < bak.length; j++) {
      var bpl = bak[j].payload || {};
      var bKey = bak[j].mutation_id;
      if (bKey && !seen[bKey] && (!bpl.client_id || !seen[bpl.client_id])) {
        list.push(bak[j]);
        seen[bKey] = true;
      }
    }
    return list;
  });
}

function renderSyncNoticeBanner(msg, isErr) {
  var existing = byId("swp-sync-alert");
  if (!msg) {
    if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
    return;
  }
  if (!existing) {
    existing = document.createElement("div");
    existing.id = "swp-sync-alert";
    var parent = byId("main-content");
    if (parent) parent.insertBefore(existing, parent.firstChild);
  }
  existing.className = "swp-notice-bar " + (isErr ? "swp-sync-err-bar" : "swp-sync-ok-bar");
  existing.innerHTML = '<div><strong>' + (isErr ? 'Google Sheet Push Alert: ' : 'Google Sheet Sync: ') + '</strong>' + Core.esc(msg) + '</div>' +
    (isErr ? '<button type="button" class="btn btn-primary swp-btn-sm" data-action="retry-push">Retry Push Now</button>' : '');
}

function refreshOutbox() {
  var b = byId("outbox-badge");
  return getUnifiedOutbox().then(function (it) {
    var n = it.length, map = {};
    for (var i = 0; i < n; i++) {
      var pl = it[i].payload || it[i];
      var sid = pl.sessionId || pl.session_id || pl.Session_ID;
      if (sid) map[sid] = "pending";
      var sids = pl.sessionIds || pl.session_ids || [];
      for (var j = 0; j < sids.length; j++) map[sids[j]] = "pending";
    }
    STATE.pendingBySessionId = map;
    if (b) {
      b.textContent = n + " Queued";
      setHidden(b, n === 0);
    }
    return n;
  }).catch(function () { return 0; });
}

function updateHeader(txt, tone) {
  var p = byId("sync-status-pill");
  if (p) {
    var on = navG ? navG.onLine !== false : true;
    p.textContent = txt || (!on ? "Offline (Queued)" : ((STATE.isDemo || !isPaired()) ? "Demo (Tap Gear)" : "Synced to Sheet"));
    p.className = "status-pill " + (tone === "complete" ? "status-complete" : (tone === "skipped" ? "status-skipped" : ((!STATE.isDemo && isPaired()) ? "status-complete" : "status-upcoming")));
  }
  refreshOutbox();
}

function sanitizeNote(raw) {
  var de = root.SchaalDosageEngine;
  if (de && typeof de.sanitizeSheetFormulaText === "function") { try { return de.sanitizeSheetFormulaText(String(raw || "")); } catch (_e) {} }
  var s = String(raw || ""); return /^[+=@-]/.test(s) ? ("'" + s) : s;
}
function saveWbCache() {
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.saveWorkbookCache === "function" && STATE.workbook) { try { cfg.saveWorkbookCache(STATE.workbook); } catch (_e) {} }
}

function buildGasEnvelope(secret, act, fields) {
  var k = cleanVal(secret), pl = Object.assign({}, fields || {});
  var mid = pl.mutation_id || pl.mutationId || "";
  return Object.assign({
    action: act,
    auth_token: k, authToken: k, api_secret: k, apiSecret: k,
    passkey: k, secret: k, token: k, API_SECRET: k, SCHAAL_API_SECRET: k,
    mutation_id: mid, mutationId: mid,
    payload: pl
  }, pl);
}

function gasPost(u, s, act, extra) {
  var url = cleanVal(u), body = buildGasEnvelope(s, act, extra);
  return fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" }).then(function (r) {
    return r.text().then(function (t) {
      var j = null; try { j = JSON.parse(t); } catch (_e) { throw new Error("Non-JSON reply from Apps Script (confirm Web App access: Anyone)."); }
      if (!r.ok || (j && j.ok === false)) {
        var code = String((j && (j.error || j.code || j.message)) || ("HTTP " + r.status));
        if (/unauth/i.test(code)) throw new Error("UNAUTHORIZED: confirm Script Property API_SECRET matches your passkey.");
        throw new Error(code);
      }
      return j;
    });
  });
}

function removeFromAllOutboxes(it, pl) {
  var cfg = root.SchaalConfigAndIDB;
  var keys = [it.mutation_id, it.id, pl.mutation_id, pl.mutationId, pl.client_id].filter(Boolean);
  for (var i = 0; i < keys.length; i++) removeBackupMutation(keys[i]);
  if (!cfg || typeof cfg.removeOutboxItem !== "function") return Promise.resolve();
  return Promise.all(keys.map(function (k) {
    return Promise.resolve(cfg.removeOutboxItem(k)).catch(function () {});
  }));
}

function flushOutbox() {
  var c = readCreds();
  if (!c.apiUrl || !c.apiSecret) return Promise.resolve({ pushed: 0, remaining: 0, errors: [] });
  return getUnifiedOutbox().then(function (items) {
    if (!items.length) {
      STATE.lastSyncError = "";
      return { pushed: 0, remaining: 0, errors: [] };
    }
    var pushed = 0, errors = [], ch = Promise.resolve();
    items.forEach(function (it) {
      ch = ch.then(function () {
        var pl = Object.assign({}, it, (it.payload && typeof it.payload === "object") ? it.payload : {});
        delete pl.payload;
        if (it.mutation_id) { pl.mutation_id = it.mutation_id; pl.mutationId = it.mutation_id; }
        var act = it.action || pl.action || "LOG_BLOCK_ACTUAL";
        return gasPost(c.apiUrl, c.apiSecret, act, pl).then(function () {
          pushed++;
          return removeFromAllOutboxes(it, pl);
        }).catch(function (err) {
          errors.push(err && err.message ? err.message : String(err));
        });
      });
    });
    return ch.then(function () {
      return refreshOutbox().then(function (rem) {
        if (errors.length) {
          STATE.lastSyncError = errors[0];
          updateHeader("Push Error (" + rem + ")", "skipped");
          renderSyncNoticeBanner(errors[0] + " \u2014 Your logged data is preserved locally.", true);
        } else if (pushed > 0) {
          STATE.lastSyncError = "";
          STATE.lastSavedUtc = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
          updateHeader("Saved to Sheet \u2713", "complete");
          renderSyncNoticeBanner("", false);
        }
        if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
        return { pushed: pushed, remaining: rem, errors: errors };
      });
    });
  });
}

function overlayPendingLocalWork() {
  return getUnifiedOutbox().then(function (items) {
    for (var i = 0; i < items.length; i++) {
      var pl = Object.assign({}, items[i], (items[i].payload && typeof items[i].payload === "object") ? items[i].payload : {});
      var act = items[i].action || pl.action || "LOG_BLOCK_ACTUAL";
      if (act === "LOG_BLOCK_ACTUAL") {
        var sid = pl.sessionId || pl.session_id || pl.Session_ID;
        var hit = sid ? Core.findEl(sid) : null;
        if (hit) {
          hit.element.rawStatus = pl.status || "Completed";
          hit.element.status = Core.normStatus(hit.element.rawStatus);
          var nt = pl.actuals != null ? pl.actuals : (pl.actualNotes != null ? pl.actualNotes : pl.actual_notes);
          if (nt !== undefined) hit.element.actualNotes = String(nt);
          var stJ = pl.pwaStateJson != null ? pl.pwaStateJson : pl.pwa_state_json;
          if (stJ !== undefined) hit.element.pwaStateJson = String(stJ || "");
          hit.session.status = Core.rollupStatus(hit.session.elements);
        }
      } else if (act === "LOG_SESSION_BATCH") {
        var ids = pl.sessionIds || pl.session_ids || [], bMap = {}, blks = pl.blocks || pl.updates || pl.items || [];
        for (var b = 0; b < blks.length; b++) {
          var bSid = blks[b].sessionId || blks[b].session_id || blks[b].Session_ID;
          if (bSid) bMap[bSid] = blks[b];
        }
        for (var k = 0; k < ids.length; k++) {
          var h2 = Core.findEl(ids[k]);
          if (h2) {
            var ov = bMap[ids[k]];
            h2.element.rawStatus = (ov && ov.status) || pl.status || "Completed";
            h2.element.status = Core.normStatus(h2.element.rawStatus);
            var bNote = ov && (ov.actuals || ov.actualNotes || ov.actual_notes);
            if (bNote) h2.element.actualNotes = String(bNote);
            var bSt = ov && (ov.pwaStateJson || ov.pwa_state_json);
            if (bSt) h2.element.pwaStateJson = String(bSt);
            h2.session.status = Core.rollupStatus(h2.session.elements);
          }
        }
      }
    }
    var cfg = root.SchaalConfigAndIDB;
    if (!cfg || typeof cfg.getAllExerciseDrafts !== "function") return;
    return Promise.resolve(cfg.getAllExerciseDrafts()).then(function (drafts) {
      var list = Array.isArray(drafts) ? drafts : (drafts && typeof drafts === "object" ? Object.keys(drafts).map(function (k) { return Object.assign({ sessionId: k }, drafts[k]); }) : []);
      for (var d = 0; d < list.length; d++) {
        var dr = list[d] && (list[d].draft || list[d]);
        var dSid = (list[d] && (list[d].sessionId || list[d].session_id || list[d].id)) || (dr && dr.sessionId);
        if (!dSid || !dr) continue;
        if (dr.isDirty !== true) {
          if (typeof cfg.deleteExerciseDraft === "function") { try { cfg.deleteExerciseDraft(dSid); } catch (_e) {} }
          continue;
        }
        var dh = Core.findEl(dSid);
        if (dh && !dh.element.draftText && Core.summarizeLoggerState) {
          dh.element.draftText = Core.summarizeLoggerState(dr);
          dh.element.draftState = dr;
        }
      }
    }).catch(function () {});
  });
}

function queueMut(act, pl) {
  var cfg = root.SchaalConfigAndIDB;
  var cid = (cfg && typeof cfg.generateUuid === "function") ? cfg.generateUuid() : ("mut-" + Date.now() + "-" + Math.random().toString(16).slice(2, 8));
  var payloadObj = Object.assign({ action: act, client_id: cid, mutation_id: cid, mutationId: cid, timestamp_utc: new Date().toISOString() }, pl);
  upsertBackupMutation(cid, act, payloadObj);
  updateHeader("Saving to Sheet...", "upcoming");
  var pEnq = Promise.resolve();
  if (cfg && typeof cfg.enqueueMutation === "function") {
    pEnq = Promise.resolve().then(function () {
      return cfg.enqueueMutation(act, payloadObj);
    }).then(function (saved) {
      if (saved && saved.mutation_id && saved.mutation_id !== cid) {
        removeBackupMutation(cid);
        upsertBackupMutation(saved.mutation_id, act, payloadObj);
      }
    }).catch(function () {});
  }
  return pEnq.then(function () { return refreshOutbox(); }).then(function () {
    if (isPaired() && (!navG || navG.onLine !== false)) return flushOutbox();
    updateHeader("Queued Offline", "upcoming");
    return { pushed: 0, remaining: 1, errors: [] };
  });
}

function applyStatus(sid, uiSt, notes, saveUndo, pwaStateJson) {
  var hit = Core.findEl(sid); if (!hit) return Promise.resolve();
  var el = hit.element;
  if (saveUndo !== false) {
    STATE.undoEntry = { sessionId: el.sessionId, prevStatus: el.status, prevNotes: el.actualNotes, prevStateJson: el.pwaStateJson || "" };
  }
  el.status = Core.normStatus(uiSt); el.rawStatus = Core.toSheetStatus(el.status);
  if (notes !== undefined) el.actualNotes = sanitizeNote(notes);
  if (pwaStateJson !== undefined) el.pwaStateJson = String(pwaStateJson || "");
  else if (el.status !== "complete") el.pwaStateJson = "";
  el.draftText = ""; el.draftState = null;
  if (el.raw && typeof el.raw === "object") {
    el.raw.status = el.rawStatus;
    el.raw.actual_notes = el.actualNotes; el.raw.actualNotes = el.actualNotes; el.raw.actuals = el.actualNotes;
    el.raw.pwa_state_json = el.pwaStateJson || ""; el.raw.pwaStateJson = el.pwaStateJson || "";
  }
  hit.session.status = Core.rollupStatus(hit.session.elements); saveWbCache();
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.deleteExerciseDraft === "function") { try { cfg.deleteExerciseDraft(sid); } catch (_e) {} }
  var rawSessionKey = (hit.session.raw && (hit.session.raw.sessionKey || hit.session.raw.session_key)) || hit.session.sessionKey;
  if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
  var mutFields = {
    session_id: el.sessionId, Session_ID: el.sessionId, sessionId: el.sessionId,
    sheet_name: hit.session.tabName, sheetName: hit.session.tabName, tab_name: hit.session.tabName, tabName: hit.session.tabName,
    session_key: rawSessionKey, sessionKey: rawSessionKey,
    status: el.rawStatus,
    actuals: el.actualNotes, loggedActuals: el.actualNotes,
    actual_notes: el.actualNotes, actualNotes: el.actualNotes, loggedNotes: el.actualNotes, notes: el.actualNotes
  };
  if (pwaStateJson !== undefined || el.status !== "complete") {
    mutFields.pwa_state_json = el.pwaStateJson || "";
    mutFields.pwaStateJson = el.pwaStateJson || "";
  }
  return queueMut("LOG_BLOCK_ACTUAL", mutFields);
}

function applyBatchStatus(uiSt) {
  var sess = Core.activeSession(); if (!sess) return Promise.resolve();
  var sh = Core.toSheetStatus(uiSt), ids = [], blocks = [], promotedBlocks = [];
  var cfg = root.SchaalConfigAndIDB;
  var pDrafts = (uiSt === "complete" && cfg && typeof cfg.getExerciseDraft === "function")
    ? Promise.all(sess.elements.map(function (e) {
        return Promise.resolve(cfg.getExerciseDraft(e.sessionId)).catch(function () { return null; });
      }))
    : Promise.resolve([]);

  return pDrafts.then(function (draftResults) {
    for (var i = 0; i < sess.elements.length; i++) {
      var e = sess.elements[i];
      var dr = e.draftState || (draftResults[i] && (draftResults[i].draft || draftResults[i]));
      e.draftState = null; e.draftText = "";
      if (cfg && typeof cfg.deleteExerciseDraft === "function") { try { cfg.deleteExerciseDraft(e.sessionId); } catch (_e) {} }
      var promoted = false;
      if (uiSt === "complete" && dr && dr.isDirty === true && Core.serializeDraftBundle) {
        var bnd = Core.serializeDraftBundle(dr);
        e.actualNotes = sanitizeNote(bnd.actualNotes);
        e.pwaStateJson = bnd.pwaStateJson || "";
        promoted = true;
      }
      e.status = Core.normStatus(uiSt); e.rawStatus = sh;
      if (e.raw && typeof e.raw === "object") {
        e.raw.status = sh;
        if (e.actualNotes) { e.raw.actual_notes = e.actualNotes; e.raw.actuals = e.actualNotes; }
        if (e.pwaStateJson) { e.raw.pwa_state_json = e.pwaStateJson; e.raw.pwaStateJson = e.pwaStateJson; }
      }
      ids.push(e.sessionId);
      var blkPayload = {
        session_id: e.sessionId, Session_ID: e.sessionId, sessionId: e.sessionId,
        sheetName: sess.tabName, sheet_name: sess.tabName, tab_name: sess.tabName,
        status: sh,
        actuals: e.actualNotes || "", loggedActuals: e.actualNotes || "",
        actual_notes: e.actualNotes || "", actualNotes: e.actualNotes || "",
        preserve_notes: !promoted, preserveNotes: !promoted
      };
      if (promoted) {
        blkPayload.pwa_state_json = e.pwaStateJson || "";
        blkPayload.pwaStateJson = e.pwaStateJson || "";
        promotedBlocks.push(blkPayload);
      }
      blocks.push(blkPayload);
    }
    sess.status = Core.rollupStatus(sess.elements); saveWbCache();
    var rawSk = (sess.raw && (sess.raw.sessionKey || sess.raw.session_key)) || sess.sessionKey;
    Core.renderSessionDetail();
    var pNotes = Promise.resolve();
    promotedBlocks.forEach(function (nb) {
      pNotes = pNotes.then(function () { return queueMut("LOG_BLOCK_ACTUAL", nb); });
    });
    return pNotes.then(function () {
      return queueMut("LOG_SESSION_BATCH", {
        session_key: rawSk, sessionKey: rawSk,
        sheet_name: sess.tabName, sheetName: sess.tabName, tab_name: sess.tabName, tabName: sess.tabName,
        session_ids: ids, sessionIds: ids, element_ids: ids, elementIds: ids,
        updates: blocks, blocks: blocks, items: blocks, rows: blocks,
        status: sh, preserve_existing_notes: true, preserveExistingNotes: true, preserveNotes: true
      });
    });
  });
}

function syncFromBackend(showModal) {
  var c = readCreds();
  if (!c.apiUrl || !c.apiSecret) { if (showModal && Core.openPairingSheet) Core.openPairingSheet(); return Promise.resolve(false); }
  if (STATE.syncInFlight) return Promise.resolve(false);
  STATE.syncInFlight = true; updateHeader("Syncing...", "upcoming");
  if (showModal) setTxt("pairing-status-msg", "Pushing queued workouts & syncing Google Sheets...");
  return flushOutbox()
    .then(function (flushRes) {
      return gasPost(c.apiUrl, c.apiSecret, "GET_WORKBOOK_SNAPSHOT", {}).then(function (snap) {
        return { snap: snap, flushRes: flushRes };
      });
    })
    .then(function (bundle) {
      var ex = Core.extractWorkbook(bundle.snap, false);
      if (!ex.sessions.length) throw new Error("Connected, but 0 workout rows returned from W0..W4 tabs.");
      STATE.workbook = ex.workbook; STATE.sessions = ex.sessions; STATE.calibration = ex.calibration || {}; STATE.isDemo = false;
      return overlayPendingLocalWork().then(function () {
        saveWbCache();
        if (!Core.weekSessions(STATE.weekMondayIso).length) STATE.weekMondayIso = Core.nearestWeek(Core.todayIso());
        STATE.syncInFlight = false;
        var fr = bundle.flushRes || { remaining: 0, errors: [] };
        if (fr.errors && fr.errors.length) {
          updateHeader("Push Error (" + fr.remaining + ")", "skipped");
          if (showModal) setTxt("pairing-status-msg", "Pulled Sheet, but push had error: " + fr.errors[0]);
        } else {
          updateHeader("Synced to Sheet \u2713", "complete");
          renderSyncNoticeBanner("", false);
          if (showModal) setTxt("pairing-status-msg", "Synced " + STATE.sessions.length + " sessions with Google Sheets!");
        }
        if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
        return !(fr.errors && fr.errors.length);
      });
    })
    .catch(function (err) {
      STATE.syncInFlight = false; updateHeader(STATE.isDemo ? "Demo (Tap Gear)" : "Sync Error", STATE.isDemo ? "upcoming" : "skipped");
      var msg = err && err.message ? err.message : String(err);
      setTxt("pairing-status-msg", "Sync failed: " + msg);
      renderSyncNoticeBanner(msg + " \u2014 Local workout data kept intact.", true);
      return false;
    });
}

Object.assign(Core, {
  setTxt: setTxt, setVal: setVal, showPair: showPair, hidePair: hidePair, cleanVal: cleanVal,
  closeAllOverlays: closeAllOverlays, readCreds: readCreds, writeCreds: writeCreds, clearCreds: clearCreds,
  isPaired: isPaired, refreshOutbox: refreshOutbox, updateHeader: updateHeader, sanitizeNote: sanitizeNote,
  saveWbCache: saveWbCache, buildGasEnvelope: buildGasEnvelope, gasPost: gasPost, flushOutbox: flushOutbox,
  overlayPendingLocalWork: overlayPendingLocalWork, queueMut: queueMut, applyStatus: applyStatus,
  applyBatchStatus: applyBatchStatus, syncFromBackend: syncFromBackend
});
})(typeof window !== "undefined" ? window : globalThis);
