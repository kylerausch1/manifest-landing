/* Schaal 2027 Workout Cockpit PWA - Credentials, GAS Sync & Smart Multi-Set Logger */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var STATE = Core.STATE, byId = Core.byId, setHidden = Core.setHidden, navG = root.navigator, ls = root.localStorage;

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

function refreshOutbox() {
  var b = byId("outbox-badge"), cfg = root.SchaalConfigAndIDB;
  if (!b || !cfg || typeof cfg.getOutboxItems !== "function") return;
  Promise.resolve(cfg.getOutboxItems()).then(function (it) { var n = Array.isArray(it) ? it.length : 0; b.textContent = n + " Queued"; setHidden(b, n === 0); }).catch(function () {});
}
function updateHeader(txt, tone) {
  var p = byId("sync-status-pill");
  if (p) {
    var on = navG ? navG.onLine !== false : true;
    p.textContent = txt || (!on ? "Offline Mode" : ((STATE.isDemo || !isPaired()) ? "Demo (Tap Gear)" : "Synced"));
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
function gasPost(u, s, act, extra) {
  var k = cleanVal(s), url = cleanVal(u);
  var body = Object.assign({
    action: act, auth_token: k, authToken: k, api_secret: k, apiSecret: k,
    passkey: k, secret: k, token: k, API_SECRET: k, SCHAAL_API_SECRET: k
  }, extra || {});
  return fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" }).then(function (r) {
    return r.text().then(function (t) {
      var j = null; try { j = JSON.parse(t); } catch (_e) { throw new Error("Non-JSON reply from Apps Script (confirm Web App 'Who has access' is set to 'Anyone')."); }
      if (!r.ok || (j && j.ok === false)) {
        var code = String((j && (j.error || j.code || j.message)) || ("HTTP " + r.status));
        if (/unauth/i.test(code)) {
          throw new Error("UNAUTHORIZED from Google Apps Script: your URL works, but API_SECRET did not match. In Apps Script -> Project Settings (gear) -> Script Properties, confirm Property name is API_SECRET and its Value matches the passkey above (click Show to check).");
        }
        throw new Error(code);
      }
      return j;
    });
  });
}
function flushOutbox() {
  var cfg = root.SchaalConfigAndIDB, c = readCreds();
  if (!c.apiUrl || !c.apiSecret || !cfg || typeof cfg.getOutboxItems !== "function") return Promise.resolve();
  return Promise.resolve(cfg.getOutboxItems()).then(function (items) {
    if (!Array.isArray(items) || !items.length) return;
    var ch = Promise.resolve();
    items.forEach(function (it) {
      ch = ch.then(function () {
        var pl = it.payload || it;
        return gasPost(c.apiUrl, c.apiSecret, pl.action || it.action || "LOG_BLOCK_ACTUAL", pl).then(function () {
          var k = it.id || it.mutation_id || it.uuid || (pl && pl.mutation_id);
          if (k && typeof cfg.removeOutboxItem === "function") return cfg.removeOutboxItem(k);
        });
      });
    });
    return ch.then(refreshOutbox);
  }).catch(function () { refreshOutbox(); });
}
function queueMut(act, pl) {
  var cfg = root.SchaalConfigAndIDB;
  var mid = (cfg && typeof cfg.generateUuid === "function") ? cfg.generateUuid() : ("mut-" + Date.now() + "-" + Math.random().toString(16).slice(2, 8));
  var rec = Object.assign({ action: act, mutation_id: mid, mutationId: mid, timestamp_utc: new Date().toISOString() }, pl);
  if (cfg && typeof cfg.enqueueMutation === "function") {
    Promise.resolve(cfg.enqueueMutation(rec)).then(function () { refreshOutbox(); if (isPaired()) flushOutbox(); }).catch(function () {});
  }
}
function applyStatus(sid, uiSt, notes, saveUndo) {
  var hit = Core.findEl(sid); if (!hit) return;
  var el = hit.element;
  if (saveUndo !== false) STATE.undoEntry = { sessionId: el.sessionId, prevStatus: el.status, prevNotes: el.actualNotes };
  el.status = Core.normStatus(uiSt); el.rawStatus = Core.toSheetStatus(el.status);
  if (notes !== undefined) el.actualNotes = sanitizeNote(notes);
  el.draftText = "";
  if (el.raw && typeof el.raw === "object") { el.raw.status = el.rawStatus; el.raw.actual_notes = el.actualNotes; }
  hit.session.status = Core.rollupStatus(hit.session.elements); saveWbCache();
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.deleteExerciseDraft === "function") { try { cfg.deleteExerciseDraft(sid); } catch (_e) {} }
  queueMut("LOG_BLOCK_ACTUAL", { session_id: el.sessionId, Session_ID: el.sessionId, sessionId: el.sessionId, tab_name: hit.session.tabName, status: el.rawStatus, actual_notes: el.actualNotes, actualNotes: el.actualNotes, notes: el.actualNotes });
  if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
}
function applyBatchStatus(uiSt) {
  var sess = Core.activeSession(); if (!sess) return;
  var sh = Core.toSheetStatus(uiSt), ids = [], blocks = [];
  for (var i = 0; i < sess.elements.length; i++) {
    var e = sess.elements[i]; e.status = Core.normStatus(uiSt); e.rawStatus = sh;
    if (e.raw && typeof e.raw === "object") e.raw.status = sh;
    ids.push(e.sessionId); blocks.push({ session_id: e.sessionId, Session_ID: e.sessionId, status: sh, preserve_notes: true });
  }
  sess.status = Core.rollupStatus(sess.elements); saveWbCache();
  queueMut("LOG_SESSION_BATCH", { session_key: sess.sessionKey, sessionKey: sess.sessionKey, tab_name: sess.tabName, session_ids: ids, sessionIds: ids, updates: blocks, blocks: blocks, status: sh, preserve_existing_notes: true, preserveNotes: true });
  Core.renderSessionDetail();
}
function syncFromBackend(showModal) {
  var c = readCreds();
  if (!c.apiUrl || !c.apiSecret) { if (showModal && Core.openPairingSheet) Core.openPairingSheet(); return Promise.resolve(false); }
  if (STATE.syncInFlight) return Promise.resolve(false);
  STATE.syncInFlight = true; updateHeader("Syncing...", "upcoming");
  if (showModal) setTxt("pairing-status-msg", "Connecting to Google Sheets...");
  return flushOutbox()
    .then(function () { return gasPost(c.apiUrl, c.apiSecret, "GET_WORKBOOK_SNAPSHOT", {}); })
    .then(function (snap) {
      var ex = Core.extractWorkbook(snap, false);
      if (!ex.sessions.length) throw new Error("Connected, but 0 workout rows returned from W0..W4 tabs.");
      STATE.workbook = ex.workbook; STATE.sessions = ex.sessions; STATE.calibration = ex.calibration || {}; STATE.isDemo = false;
      saveWbCache();
      if (!Core.weekSessions(STATE.weekMondayIso).length) STATE.weekMondayIso = Core.nearestWeek(Core.todayIso());
      STATE.syncInFlight = false; updateHeader("Synced (" + STATE.sessions.length + ")", "complete");
      if (showModal) setTxt("pairing-status-msg", "Synced " + STATE.sessions.length + " sessions from Google Sheets!");
      if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
      return true;
    })
    .catch(function (err) {
      STATE.syncInFlight = false; updateHeader(STATE.isDemo ? "Demo (Tap Gear)" : "Sync Error", STATE.isDemo ? "upcoming" : "skipped");
      setTxt("pairing-status-msg", "Sync failed: " + (err && err.message ? err.message : String(err)));
      return false;
    });
}

function parseDosage(el) {
  var txt = [el.prescription || "", el.calibratedTarget || ""].join(" "), de = root.SchaalDosageEngine, p = null;
  if (de && typeof de.parseExerciseDosage === "function") { try { p = de.parseExerciseDosage(el.prescription || "", el.calibratedTarget || ""); } catch (_e) {} }
  var sMax = (p && (p.setsMax || p.targetSets || p.setsDefault || p.sets)) || 0, rDef = (p && (p.repsDefault || p.repsMax || p.reps)) || 0, rSt = (p && (p.repStep || p.repsStep)) || 1;
  var wDef = p && (p.weightDefaultLb != null ? p.weightDefaultLb : (p.weightMaxLb != null ? p.weightMaxLb : p.weightLb)), wSt = (p && (p.weightStepLb || p.weightStep)) || 0;
  if (!sMax) { var ms = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*sets?/i) || txt.match(/(\d+)\s*sets?/i); sMax = ms ? Number(ms[2] || ms[1]) : 3; }
  if (!rDef) { var mr = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*(?:reps?|yds?|m\b)/i) || txt.match(/(\d+)\s*(?:reps?|yds?|m\b)/i); rDef = mr ? Number(mr[2] || mr[1]) : 8; }
  if (wDef == null || isNaN(Number(wDef))) { var mw = txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\u2013|to)\s*(\d+(?:\.\d+)?)\s*(?:lbs?|#)/i) || txt.match(/(\d+(?:\.\d+)?)\s*(?:lbs?|#)/i); wDef = mw ? Number(mw[2] || mw[1]) : 0; } else wDef = Number(wDef);
  if (!wSt) { var dc = Math.round((wDef % 1) * 100); wSt = (dc === 25 || dc === 75) ? 0.25 : ((dc === 50 || (wDef > 0 && wDef <= 25)) ? 0.5 : (wDef > 25 ? 2.5 : 1)); }
  return { targetSets: Math.max(1, Number(sMax)||3), repsDefault: Math.max(1, Number(rDef)||8), repStep: Math.max(1, Number(rSt)||1), weightDefaultLb: Math.max(0, Number(wDef)||0), weightStepLb: Number(wSt)||0.5, rpeDefault: 7.5 };
}
function saveDraft() {
  var lg = STATE.activeLogger; if (!lg) return;
  var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value;
  var hit = Core.findEl(lg.sessionId);
  if (hit) hit.element.draftText = lg.sets.map(function (s, i) { return "S" + (i+1) + ":" + s.reps + (s.weightLb > 0 ? "@" + s.weightLb + "lb" : ""); }).join(", ");
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.saveExerciseDraft === "function") { try { cfg.saveExerciseDraft(lg.sessionId, Object.assign({}, lg)); } catch (_e) {} }
}
function syncLoggerDom() {
  var lg = STATE.activeLogger; if (!lg) return;
  var dr = byId("set-logger-drawer");
  if (dr && !byId("swp-multiset-panel")) {
    var sum = byId("drawer-target-summary"), p0 = document.createElement("div");
    p0.id = "swp-multiset-panel"; p0.className = "swp-multiset-panel";
    if (sum && sum.parentNode) sum.parentNode.insertBefore(p0, sum.nextSibling); else dr.appendChild(p0);
  }
  var cur = lg.sets[lg.activeIdx] || lg.sets[0];
  setTxt("val-sets-count", String(lg.sets.length)); setTxt("val-reps-count", String(cur.reps));
  setTxt("val-load-value", cur.weightLb + " lb"); setTxt("val-rpe-value", String(lg.rpe));
  var ni = byId("input-logger-notes"); if (ni && document.activeElement !== ni) ni.value = lg.notes || "";
  var pnl = byId("swp-multiset-panel");
  if (pnl) {
    var chips = [0.5, 1, 2.5, 5].map(function (c) { return '<button type="button" class="swp-step-chip' + (lg.weightStepLb === c ? ' active' : '') + '" data-logger-action="set-wt-step" data-step="' + c + '">&plusmn;' + c + ' lb</button>'; }).join("");
    var rows = lg.sets.map(function (s, idx) {
      return '<div class="swp-set-row' + (idx === lg.activeIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '"><span class="swp-set-num">Set ' + (idx+1) + '</span><span class="swp-set-vals"><strong>' + s.reps + '</strong> reps &times; <strong>' + s.weightLb + '</strong> lb</span>' + (lg.sets.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') + '</div>';
    }).join("");
    pnl.innerHTML = '<div class="swp-step-bar"><span class="swp-step-label">Step:</span>' + chips + '</div><div class="swp-set-list">' + rows + '</div><button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Same next set (Clone Set ' + lg.sets.length + ')</button>';
  }
}
function openLogger(sid) {
  var hit = Core.findEl(sid); if (!hit) return;
  closeAllOverlays();
  var el = hit.element, d = parseDosage(el);
  setTxt("drawer-block-label", el.sessionId + (el.timeWindow ? " \u2022 " + el.timeWindow : ""));
  setTxt("drawer-exercise-title", el.blockName);
  setTxt("drawer-target-summary", [el.prescription, el.calibratedTarget].filter(Boolean).join(" | "));
  var st = { sessionId: el.sessionId, repStep: d.repStep, weightStepLb: d.weightStepLb, rpe: d.rpeDefault, activeIdx: 0, notes: "", sets: [{ reps: d.repsDefault, weightLb: d.weightDefaultLb }] };
  var m = String(el.actualNotes || "").match(/\[pwa:(\{[\s\S]*\})\]\s*$/);
  if (m) {
    try { var emb = JSON.parse(m[1]); if (emb && Array.isArray(emb.sets) && emb.sets.length) { st.sets = emb.sets.map(function (s) { return { reps: Number(s.reps)||d.repsDefault, weightLb: Number(s.weightLb||0) }; }); st.activeIdx = st.sets.length - 1; st.notes = emb.userNote || ""; } } catch (_e) {}
  } else if (el.actualNotes) st.notes = String(el.actualNotes).trim();
  STATE.activeLogger = st; syncLoggerDom(); showPair("set-logger-drawer", "set-logger-backdrop");
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.getExerciseDraft === "function") {
    Promise.resolve(cfg.getExerciseDraft(el.sessionId)).then(function (r) {
      var dr = r && (r.draft || r);
      if (dr && Array.isArray(dr.sets) && dr.sets.length && STATE.activeLogger && STATE.activeLogger.sessionId === el.sessionId) {
        st.sets = dr.sets; st.activeIdx = Math.min(Number(dr.activeIdx)||0, dr.sets.length - 1);
        st.weightStepLb = Number(dr.weightStepLb)||st.weightStepLb; st.rpe = Number(dr.rpe)||st.rpe;
        st.notes = dr.notes != null ? dr.notes : st.notes; syncLoggerDom();
      }
    }).catch(function () {});
  }
}
function closeLogger() { saveDraft(); STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop"); if (STATE.activeSessionKey) Core.renderSessionDetail(); }
function cloneNextSet() {
  var lg = STATE.activeLogger; if (!lg || !lg.sets.length) return;
  var prev = lg.sets[lg.sets.length - 1]; lg.sets.push({ reps: prev.reps, weightLb: prev.weightLb });
  lg.activeIdx = lg.sets.length - 1; saveDraft(); syncLoggerDom();
}

Object.assign(Core, {
  setTxt: setTxt, setVal: setVal, showPair: showPair, hidePair: hidePair, cleanVal: cleanVal,
  closeAllOverlays: closeAllOverlays, readCreds: readCreds, writeCreds: writeCreds, clearCreds: clearCreds,
  isPaired: isPaired, updateHeader: updateHeader, sanitizeNote: sanitizeNote, flushOutbox: flushOutbox,
  applyStatus: applyStatus, applyBatchStatus: applyBatchStatus, syncFromBackend: syncFromBackend,
  saveDraft: saveDraft, syncLoggerDom: syncLoggerDom, openLogger: openLogger, closeLogger: closeLogger, cloneNextSet: cloneNextSet
});
})(typeof window !== "undefined" ? window : globalThis);
