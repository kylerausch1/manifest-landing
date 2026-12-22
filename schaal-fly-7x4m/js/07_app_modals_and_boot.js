/* Schaal 2027 Workout Cockpit PWA - Credentials, GAS Sync & Modality Prescription Parsers */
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
        if (/unauth/i.test(code)) throw new Error("UNAUTHORIZED from Google Apps Script: confirm Script Property API_SECRET matches your passkey.");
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

/* === Modality Detection & Prescription Parsers === */
function parseTimeTenths(str) {
  var s = String(str || "").trim().replace(/s(?:ec)?$/i, "");
  var m = s.match(/^(\d+):(\d{1,2}(?:\.\d+)?)$/);
  if (m) return Math.round((Number(m[1]) * 60 + Number(m[2])) * 10);
  var n = Number(s);
  return (!isNaN(n) && n > 0) ? Math.round(n * 10) : 0;
}
function fmtTenths(t) {
  t = Math.max(0, Math.round(Number(t) || 0));
  var mins = Math.floor(t / 600), rem = t - mins * 600;
  var secs = Math.floor(rem / 10), d = rem % 10;
  return mins > 0 ? (mins + ":" + (secs < 10 ? "0" : "") + secs + "." + d) : (secs + "." + d + "s");
}
function extractRpeAndHr(txt, defRpe) {
  var mr = txt.match(/\bRPE\s*[:=~]?\s*(\d+(?:\.\d+)?)(?:\s*(?:-|\u2013|to)\s*(\d+(?:\.\d+)?))?/i);
  var rpe = defRpe;
  if (mr) {
    var r1 = Number(mr[1]), r2 = mr[2] ? Number(mr[2]) : r1;
    rpe = Math.round(((r1 + r2) / 2) * 2) / 2;
  }
  var mhr = txt.match(/\b(\d{2,3})\s*(?:-|\u2013|to)\s*(\d{2,3})\s*bpm\b/i) || txt.match(/(?:<=|<|cap\s*<=?|@)\s*(\d{2,3})\s*bpm\b/i);
  var hr = mhr ? (mhr[2] ? Math.round((Number(mhr[1]) + Number(mhr[2])) / 2) : Number(mhr[1])) : 0;
  return { rpe: Math.min(10, Math.max(1, rpe)), hr: hr };
}
function detectLoggerMode(session, el) {
  var txt = [el.blockName, el.prescription, el.calibratedTarget, el.modalityFocus].join(" ");
  var sk = (session && session.modalityKey) || "";
  if (/\b\d+(?:\.\d+)?\s*(?:lbs?|#)\b/i.test(txt) && !/\bstr\/25|per\s+\d+\s*[ym]\b/i.test(txt)) return "strength";
  if (sk === "swim" || /\b(?:\d+\s*[x\u00d7]\s*\d+\s*(?:y|yd|yds|m)\b|per\s+\d+\s*(?:y|m)\b|str\/25|udk\b|aquatic|swim-?down|broken-?\d+\s*fly)\b/i.test(txt)) return "swim";
  if (sk === "aerobic" || /\b(?:peloton|watt|cadence|zone\s*2|z2\b|erg\b)\b/i.test(txt)) return "aerobic";
  if (sk === "mobility" || /\b(?:pancake|stretch|mobility|hold\b|per\s+side)\b/i.test(txt)) return "mobility";
  return "strength";
}
function parseSwimSpec(el) {
  var bName = el.blockName || "", head = [bName, el.prescription || ""].join(" ");
  var full = [bName, el.prescription || "", el.calibratedTarget || ""].join(" ");
  var clean = full.replace(/\b\d{1,2}:\d{2}\s*(?:AM|PM)\b/gi, " ");
  var rxRe = /(\d+)\s*[x\u00d7]\s*(\d+(?:\.\d+)?)\s*(y|yd|yds|m)\b/i;
  var mx = bName.match(rxRe) || head.match(rxRe) || full.match(rxRe);
  var plannedReps = 1, distNum = 100, distUnit = "y";
  if (mx) {
    plannedReps = Math.max(1, Number(mx[1]) || 1);
    distNum = Number(mx[2]) || 100;
    distUnit = /^m/i.test(mx[3]) ? "m" : "y";
  } else {
    var mReps = clean.match(/(?:all\s+)?(\d+)\s*reps?\b/i);
    if (mReps) plannedReps = Math.max(1, Number(mReps[1]) || 1);
    var mPer = clean.match(/\bper\s+(\d+)\s*(y|yd|yds|m)\b/i);
    var mTot = clean.match(/=\s*(\d+)\s*(y|yd|yds|m)\b/i) || head.match(/\b(\d{2,4})\s*(y|yd|yds|m)\b/i);
    if (mPer) { distNum = Number(mPer[1]) || 100; distUnit = /^m/i.test(mPer[2]) ? "m" : "y"; }
    else if (mTot) {
      var tot = Number(mTot[1]) || 100;
      distUnit = /^m/i.test(mTot[2]) ? "m" : "y";
      distNum = (plannedReps > 1 && tot > 25 && tot % plannedReps === 0) ? (tot / plannedReps) : tot;
    }
  }
  var distLabel = distNum + distUnit;
  var mCyc = clean.match(/~?\s*(\d+:\d{2})\s*(?:cycle|send[- ]?off|base|int(?:erval)?)/i) || clean.match(/@\s*(\d+:\d{2})\b/);
  var cycleBadge = mCyc ? (mCyc[1] + " cycle") : "";

  var paceTxt = clean
    .replace(/~?\s*\d+:\d{2}\s*(?:cycle|send[- ]?off|base|rest|squeeze)/gi, " ")
    .replace(/\b\d+:\d{2}\s*rest\b/gi, " ")
    .replace(/\bRPE\s*[:=~]?\s*\d+(?:\.\d+)?(?:\s*(?:-|\u2013|to)\s*\d+(?:\.\d+)?)?/gi, " ");

  var splitTenths = 0, splitBadge = "", stepTenths = 5;
  var mColonRng = paceTxt.match(/(\d+:\d{2}\.\d)\s*(?:-|\u2013|to)\s*(\d+:\d{2}\.\d)/);
  var mSecRng = paceTxt.match(/\b(\d{2}\.\d)\s*s?\s*(?:-|\u2013|to)\s*(\d{2}\.\d)\s*(?:s(?:ec)?\b|\s*per\b|\s*\/)/i);
  var mColonOne = paceTxt.match(/(\d+:\d{2}\.\d)\b/);
  var mSecOne = paceTxt.match(/\b(\d{2}\.\d)\s*s(?:ec)?\b/i);
  var mMinRng = paceTxt.match(/(\d+:\d{2})\s*(?:-|\u2013|to)\s*(\d+:\d{2})\s*(?:per\b|\/|\bpace|\bsplit)/i);

  if (mColonRng) {
    splitTenths = Math.round((parseTimeTenths(mColonRng[1]) + parseTimeTenths(mColonRng[2])) / 2);
    splitBadge = mColonRng[1] + "\u2013" + mColonRng[2] + "/" + distLabel;
    stepTenths = 1;
  } else if (mSecRng) {
    splitTenths = Math.round((parseTimeTenths(mSecRng[1]) + parseTimeTenths(mSecRng[2])) / 2);
    splitBadge = mSecRng[1] + "\u2013" + mSecRng[2] + "s/" + distLabel;
    stepTenths = 1;
  } else if (mColonOne) {
    splitTenths = parseTimeTenths(mColonOne[1]); splitBadge = fmtTenths(splitTenths); stepTenths = 1;
  } else if (mSecOne) {
    splitTenths = parseTimeTenths(mSecOne[1]); splitBadge = fmtTenths(splitTenths); stepTenths = 1;
  } else if (mMinRng) {
    splitTenths = Math.round((parseTimeTenths(mMinRng[1]) + parseTimeTenths(mMinRng[2])) / 2);
    splitBadge = mMinRng[1] + "\u2013" + mMinRng[2]; stepTenths = 5;
  }
  if (!splitTenths) splitTenths = distNum <= 25 ? 150 : (distNum <= 50 ? 330 : (distNum <= 75 ? 510 : (distNum <= 100 ? 700 : Math.round(distNum * 7.5))));

  var countVal = 0, countUnit = "str/25" + distUnit, countTitle = "STROKES (str/25" + distUnit + ")";
  var mStr = clean.match(/(\d+)(?:\s*(?:-|\u2013|to)\s*(\d+))?\s*(?:str(?:okes?)?\s*\/\s*25[ym]?|spl\b)/i);
  var mUdk = clean.match(/(\d+)(?:\s*(?:-|\u2013|to)\s*(\d+))?\s*(?:udk\b|dolphin\s*kicks?)/i);
  if (mStr) {
    countVal = mStr[2] ? Math.round((Number(mStr[1]) + Number(mStr[2])) / 2) : Number(mStr[1]);
  } else if (mUdk || /\budk\b|dolphin\s*kick/i.test(clean)) {
    countUnit = "UDK"; countTitle = "UDK KICKS";
    if (mUdk) countVal = mUdk[2] ? Math.round((Number(mUdk[1]) + Number(mUdk[2])) / 2) : Number(mUdk[1]);
  }
  var rh = extractRpeAndHr(clean, 7.5);
  return {
    plannedReps: Math.min(40, plannedReps), distLabel: distLabel, cycleBadge: cycleBadge, splitBadge: splitBadge,
    splitTenths: splitTenths, stepTenths: stepTenths, countVal: countVal, countUnit: countUnit, countTitle: countTitle,
    hr: rh.hr, rpe: rh.rpe
  };
}
function parseStrengthSpec(el) {
  var txt = [el.prescription || "", el.calibratedTarget || ""].join(" "), de = root.SchaalDosageEngine, p = null;
  if (de && typeof de.parseExerciseDosage === "function") { try { p = de.parseExerciseDosage(el.prescription || "", el.calibratedTarget || ""); } catch (_e) {} }
  var sMax = (p && (p.setsMax || p.targetSets || p.setsDefault || p.sets)) || 0, rDef = (p && (p.repsDefault || p.repsMax || p.reps)) || 0, rSt = (p && (p.repStep || p.repsStep)) || 1;
  var wDef = p && (p.weightDefaultLb != null ? p.weightDefaultLb : (p.weightMaxLb != null ? p.weightMaxLb : p.weightLb)), wSt = (p && (p.weightStepLb || p.weightStep)) || 0;
  if (!sMax) { var ms = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*sets?/i) || txt.match(/(\d+)\s*sets?/i); sMax = ms ? Number(ms[2] || ms[1]) : 3; }
  if (!rDef) { var mr = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*reps?/i) || txt.match(/(\d+)\s*reps?/i); rDef = mr ? Number(mr[2] || mr[1]) : 8; }
  if (wDef == null || isNaN(Number(wDef))) { var mw = txt.match(/(\d+(?:\.\d+)?)\s*(?:-|\u2013|to)\s*(\d+(?:\.\d+)?)\s*(?:lbs?|#)/i) || txt.match(/(\d+(?:\.\d+)?)\s*(?:lbs?|#)/i); wDef = mw ? Number(mw[2] || mw[1]) : 0; } else wDef = Number(wDef);
  if (!wSt) { var dc = Math.round((wDef % 1) * 100); wSt = (dc === 25 || dc === 75) ? 0.25 : ((dc === 50 || (wDef > 0 && wDef <= 25)) ? 0.5 : (wDef > 25 ? 2.5 : 1)); }
  var rh = extractRpeAndHr(txt, 7.5);
  return { targetSets: Math.max(1, Number(sMax)||3), repsDefault: Math.max(1, Number(rDef)||8), repStep: Math.max(1, Number(rSt)||1), weightDefaultLb: Math.max(0, Number(wDef)||0), weightStepLb: Number(wSt)||0.5, rpe: rh.rpe };
}
function parseAerobicSpec(el) {
  var txt = [el.blockName || "", el.prescription || "", el.calibratedTarget || ""].join(" ");
  var md = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*min/i) || txt.match(/(\d+)\s*min/i);
  var mw = txt.match(/(\d{2,3})\s*(?:-|\u2013|to)\s*(\d{2,3})\s*(?:W\b|watts?)/i) || txt.match(/(\d{2,3})\s*(?:W\b|watts?)/i);
  var rh = extractRpeAndHr(txt, 6.0);
  return { durationMin: md ? Number(md[2] || md[1]) : 45, watts: mw ? (mw[2] ? Math.round((Number(mw[1]) + Number(mw[2])) / 2) : Number(mw[1])) : 0, hr: rh.hr, rpe: rh.rpe };
}
function parseMobilitySpec(el) {
  var txt = [el.blockName || "", el.prescription || "", el.calibratedTarget || ""].join(" ");
  var ms = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*(?:sets?|rounds?)/i) || txt.match(/(\d+)\s*(?:sets?|rounds?)/i);
  var mh = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*(?:s|sec|seconds?)\b/i) || txt.match(/(\d+)\s*(?:s|sec|seconds?)\s*hold/i);
  var mr = txt.match(/(\d+)\s*(?:-|\u2013|to)\s*(\d+)\s*reps?/i) || txt.match(/(\d+)\s*reps?/i);
  var isHold = Boolean(mh || /hold/i.test(txt));
  var rh = extractRpeAndHr(txt, 6.0);
  return { targetSets: ms ? Number(ms[2] || ms[1]) : 2, amount: mh ? Number(mh[2] || mh[1]) : (mr ? Number(mr[2] || mr[1]) : (isHold ? 45 : 10)), unit: isHold ? "sec hold" : "reps", step: isHold ? 5 : 1, rpe: rh.rpe };
}

Object.assign(Core, {
  setTxt: setTxt, setVal: setVal, showPair: showPair, hidePair: hidePair, cleanVal: cleanVal,
  closeAllOverlays: closeAllOverlays, readCreds: readCreds, writeCreds: writeCreds, clearCreds: clearCreds,
  isPaired: isPaired, updateHeader: updateHeader, sanitizeNote: sanitizeNote, flushOutbox: flushOutbox,
  applyStatus: applyStatus, applyBatchStatus: applyBatchStatus, syncFromBackend: syncFromBackend,
  parseTimeTenths: parseTimeTenths, fmtTenths: fmtTenths, detectLoggerMode: detectLoggerMode,
  parseSwimSpec: parseSwimSpec, parseStrengthSpec: parseStrengthSpec, parseAerobicSpec: parseAerobicSpec, parseMobilitySpec: parseMobilitySpec
});
})(typeof window !== "undefined" ? window : globalThis);
