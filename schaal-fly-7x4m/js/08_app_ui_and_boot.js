/* Schaal 2027 Workout Cockpit PWA - Clarify, FORM, Pairing Sheet & DOM Bootstrapper */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var STATE = Core.STATE, byId = Core.byId, esc = Core.esc, navG = root.navigator;
var setTxt = Core.setTxt, setVal = Core.setVal, showPair = Core.showPair, hidePair = Core.hidePair, cleanVal = Core.cleanVal;

function openClarify(sid) {
  var hit = Core.findEl(sid); if (!hit) return;
  Core.closeAllOverlays();
  var el = hit.element;
  setTxt("clarify-modal-title", el.blockName);
  setTxt("clarify-cues-text", el.prescription || "Execute with clean technical form.");
  setTxt("clarify-target-text", el.calibratedTarget || "Follow prescribed phase intensity target.");
  setTxt("clarify-rationale-text", el.rationale || ("Phase 0-1 100 Fly block (" + hit.session.title + ")."));
  var zl = byId("clarify-zones-list");
  if (zl) {
    var tks = ([el.prescription, el.calibratedTarget, el.rationale].join(" ").match(/\b(?:BM-\d+|Z-[A-Z0-9]+|DL-\d+)\b/gi) || []), seen = {}, items = [];
    for (var i = 0; i < tks.length; i++) {
      var tk = tks[i].toUpperCase(); if (seen[tk]) continue; seen[tk] = true;
      var ds = STATE.calibration && (STATE.calibration[tk] || (STATE.calibration.zones && STATE.calibration.zones[tk]));
      items.push("<li><strong>" + esc(tk) + ":</strong> " + esc(typeof ds === "string" ? ds : (ds && ds.description) || "00_Calibration_&_Zones benchmark") + "</li>");
    }
    if (!items.length) items.push("<li><strong>Block ID:</strong> " + esc(el.sessionId) + "</li>");
    zl.innerHTML = items.join("");
  }
  showPair("clarify-modal", "clarify-modal-backdrop");
}
function closeClarify() { hidePair("clarify-modal", "clarify-modal-backdrop"); }

function openFormModal() {
  var sess = Core.activeSession(); if (!sess) return;
  Core.closeAllOverlays();
  var txt = "", exp = root.SchaalSwimAndFormExporter;
  if (exp && typeof exp.generateFormGoggleScript === "function") {
    try { txt = exp.generateFormGoggleScript(sess.raw || sess) || ""; } catch (_e) {}
    if (!txt || txt.trim().length < 12) { try { txt = exp.generateFormGoggleScript(sess.elements) || ""; } catch (_e2) {} }
  }
  if (!txt || txt.trim().length < 12) {
    var warm = [], main = [], cool = [];
    for (var i = 0; i < sess.elements.length; i++) {
      var b = sess.elements[i], lw = (b.blockName + " " + b.prescription).toLowerCase(), ln = (b.prescription || b.blockName) + (b.calibratedTarget ? " (" + b.calibratedTarget + ")" : "");
      if (lw.indexOf("warm") !== -1) warm.push(ln); else if (lw.indexOf("cool") !== -1 || lw.indexOf("easy") !== -1) cool.push(ln); else main.push(ln);
    }
    var pts = []; if (warm.length) pts.push("Warm-Up:\n" + warm.join("\n")); if (main.length) pts.push("Main Set:\n" + main.join("\n")); if (cool.length) pts.push("Cooldown:\n" + cool.join("\n"));
    txt = pts.join("\n\n") || ("Main Set:\n" + sess.title);
  }
  setTxt("form-modal-title", "FORM Goggles \u2014 " + sess.title);
  var pv = byId("form-output-preview"); if (pv) { if ("value" in pv) pv.value = txt; pv.textContent = txt; }
  setTxt("form-copy-feedback", ""); showPair("form-modal", "form-modal-backdrop");
}
function closeFormModal() { hidePair("form-modal", "form-modal-backdrop"); }

function ensurePasskeyToggle() {
  var secIn = byId("input-api-secret");
  if (!secIn || byId("btn-toggle-secret") || !secIn.parentNode) return;
  var wrap = document.createElement("div"); wrap.className = "swp-passkey-row";
  secIn.parentNode.insertBefore(wrap, secIn); wrap.appendChild(secIn);
  var btn = document.createElement("button");
  btn.type = "button"; btn.id = "btn-toggle-secret"; btn.className = "swp-toggle-secret-btn"; btn.textContent = "Show";
  btn.addEventListener("click", function () {
    var sh = secIn.type === "password";
    secIn.type = sh ? "text" : "password";
    btn.textContent = sh ? "Hide" : "Show";
  });
  wrap.appendChild(btn);
}

function openPairingSheet() {
  Core.closeAllOverlays(); ensurePasskeyToggle();
  var c = Core.readCreds();
  setVal("input-api-url", c.apiUrl); setVal("input-api-secret", c.apiSecret);
  setTxt("pairing-status-msg", c.apiUrl
    ? "Credentials loaded. Click Show to verify passkey, Save & Sync to connect, or x Close to browse sample workouts."
    : "Paste your Apps Script /exec URL and API_SECRET passkey (or click x Close to view sample workouts).");
  showPair("pairing-modal", "pairing-modal-backdrop");
}
function closePairingSheet() { hidePair("pairing-modal", "pairing-modal-backdrop"); }
Core.openPairingSheet = openPairingSheet;

function checkExecUrl(u) {
  if (!u) return "Paste your deployed Google Apps Script /exec Web App URL.";
  if (/\/edit(?:\b|\?|#)/i.test(u)) return "That is the Apps Script editor (/edit) URL. Open Deploy -> Manage deployments to copy the /exec Web App URL.";
  if (/\/dev(?:\b|\?|#)/i.test(u)) return "Use the /exec production Web App URL rather than /dev.";
  if (!/^https:\/\/script\.google(?:usercontent)?\.com\/(?:a\/[^/]+\/)?macros\/(?:u\/\d+\/)?s\/[A-Za-z0-9_-]+\/exec(?:\?.*)?$/i.test(u)) {
    return "URL must start with https://script.google.com/macros/s/... and end with /exec";
  }
  return "";
}

function bindEvents() {
  var on = function (id, ev, fn) { var el = byId(id); if (el) el.addEventListener(ev, fn); };
  on("btn-open-pairing", "click", openPairingSheet);
  on("btn-empty-pair", "click", openPairingSheet);
  on("btn-pairing-close", "click", closePairingSheet);
  on("pairing-modal-backdrop", "click", closePairingSheet);
  on("btn-pairing-clear", "click", function () {
    Core.clearCreds(); setVal("input-api-url", ""); setVal("input-api-secret", "");
    setTxt("pairing-status-msg", "Cleared saved credentials. Showing offline demo.");
    STATE.isDemo = true; Core.updateHeader(); Core.renderWeekCalendar();
  });
  on("pairing-form", "submit", function (ev) {
    ev.preventDefault();
    var u = cleanVal(byId("input-api-url") && byId("input-api-url").value);
    var s = cleanVal(byId("input-api-secret") && byId("input-api-secret").value);
    setVal("input-api-url", u); setVal("input-api-secret", s);
    var err = checkExecUrl(u); if (err) { setTxt("pairing-status-msg", err); return; }
    if (!s) { setTxt("pairing-status-msg", "Enter your API_SECRET passkey."); return; }
    Core.writeCreds(u, s);
    Core.syncFromBackend(true).then(function (ok) { if (ok) setTimeout(closePairingSheet, 450); });
  });
  on("btn-sync-now", "click", function () { if (!Core.isPaired()) openPairingSheet(); else Core.syncFromBackend(false); });
  on("btn-prev-week", "click", function () { STATE.weekMondayIso = Core.addDays(STATE.weekMondayIso, -7); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
  on("btn-today-week", "click", function () { STATE.weekMondayIso = Core.getMondayIso(Core.todayIso()); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
  on("btn-next-week", "click", function () { STATE.weekMondayIso = Core.addDays(STATE.weekMondayIso, 7); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
  on("btn-detail-back", "click", Core.closeSessionDetail);
  on("btn-detail-close", "click", Core.closeSessionDetail);
  on("btn-session-complete", "click", function () { Core.applyBatchStatus("complete"); });
  on("btn-session-skip", "click", function () { Core.applyBatchStatus("skipped"); });
  on("btn-generate-form", "click", openFormModal);
  on("btn-clarify-close-top", "click", closeClarify);
  on("btn-clarify-close-bottom", "click", closeClarify);
  on("clarify-modal-backdrop", "click", closeClarify);
  on("btn-form-close-top", "click", closeFormModal);
  on("btn-form-close-bottom", "click", closeFormModal);
  on("form-modal-backdrop", "click", closeFormModal);
  on("btn-form-copy", "click", function () {
    var pv = byId("form-output-preview"), tx = pv ? (pv.value || pv.textContent || "") : "";
    if (navG && navG.clipboard && navG.clipboard.writeText) navG.clipboard.writeText(tx).then(function () { setTxt("form-copy-feedback", "Copied FORM script to clipboard!"); });
  });
  on("btn-form-share", "click", function () {
    var pv = byId("form-output-preview"), tx = pv ? (pv.value || pv.textContent || "") : "";
    if (navG && navG.share) navG.share({ title: "Schaal 2027 FORM Swim Script", text: tx }).catch(function () {});
    else if (navG && navG.clipboard && navG.clipboard.writeText) navG.clipboard.writeText(tx);
  });
  on("btn-drawer-close", "click", Core.closeLogger);
  on("set-logger-backdrop", "click", Core.closeLogger);
  on("btn-sets-plus", "click", Core.cloneNextSet);
  on("btn-sets-minus", "click", function () { var lg = STATE.activeLogger; if (!lg || lg.sets.length <= 1) return; lg.sets.pop(); lg.activeIdx = Math.min(lg.activeIdx, lg.sets.length - 1); Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-reps-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].reps = Math.max(1, lg.sets[lg.activeIdx].reps + lg.repStep); Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-reps-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].reps = Math.max(1, lg.sets[lg.activeIdx].reps - lg.repStep); Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-load-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].weightLb = Math.round((lg.sets[lg.activeIdx].weightLb + lg.weightStepLb) * 100) / 100; Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-load-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].weightLb = Math.max(0, Math.round((lg.sets[lg.activeIdx].weightLb - lg.weightStepLb) * 100) / 100); Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-rpe-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.rpe = Math.min(10, Math.round((lg.rpe + 0.5) * 10) / 10); Core.saveDraft(); Core.syncLoggerDom(); });
  on("btn-rpe-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.rpe = Math.max(1, Math.round((lg.rpe - 0.5) * 10) / 10); Core.saveDraft(); Core.syncLoggerDom(); });
  on("input-logger-notes", "input", Core.saveDraft);
  on("btn-logger-save", "click", function () {
    var lg = STATE.activeLogger; if (!lg) return;
    var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value.trim();
    var hm = lg.sets.map(function (s, i) { return "Set " + (i+1) + ": " + s.reps + " reps" + (s.weightLb > 0 ? " @ " + s.weightLb + " lb" : ""); }).join("; ");
    var sm = hm + (lg.rpe ? " (RPE " + lg.rpe + ")" : "") + (lg.notes ? " | " + lg.notes : "");
    var tg = JSON.stringify({ v: 1, sets: lg.sets, rpe: lg.rpe, userNote: lg.notes || "" }), sid = lg.sessionId;
    STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
    Core.applyStatus(sid, "complete", Core.sanitizeNote(sm + " [pwa:" + tg + "]"), true);
  });
  on("btn-logger-skip", "click", function () {
    var lg = STATE.activeLogger; if (!lg) return;
    var ni = byId("input-logger-notes"), nv = ni ? ni.value.trim() : "", sid = lg.sessionId;
    STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
    Core.applyStatus(sid, "skipped", nv ? "Skipped: " + nv : "Skipped", true);
  });
  document.addEventListener("keydown", function (ev) { if (ev && ev.key === "Escape") { if (STATE.activeLogger) Core.closeLogger(); else Core.closeAllOverlays(); } });
  document.addEventListener("click", function (ev) {
    var t = ev.target; if (t && t.nodeType !== 1 && t.parentElement) t = t.parentElement;
    if (!t || typeof t.closest !== "function") return;
    var lb = t.closest("[data-logger-action]");
    if (lb && STATE.activeLogger) {
      var la = lb.getAttribute("data-logger-action");
      if (la === "same-next-set") Core.cloneNextSet();
      else if (la === "set-wt-step") { STATE.activeLogger.weightStepLb = Number(lb.getAttribute("data-step")) || 0.5; Core.saveDraft(); Core.syncLoggerDom(); }
      else if (la === "remove-set") { ev.stopPropagation(); if (STATE.activeLogger.sets.length > 1) { STATE.activeLogger.sets.splice(Number(lb.getAttribute("data-idx")), 1); STATE.activeLogger.activeIdx = Math.min(STATE.activeLogger.activeIdx, STATE.activeLogger.sets.length - 1); Core.saveDraft(); Core.syncLoggerDom(); } }
      else if (la === "select-set") { STATE.activeLogger.activeIdx = Number(lb.getAttribute("data-idx")) || 0; Core.syncLoggerDom(); }
      return;
    }
    var ae = t.closest("[data-action]"); if (!ae) return;
    var act = ae.getAttribute("data-action");
    if (act === "open-pairing") openPairingSheet();
    else if (act === "jump-week") { STATE.weekMondayIso = ae.getAttribute("data-monday") || STATE.weekMondayIso; Core.renderWeekCalendar(); }
    else if (act === "open-session") Core.openSessionDetail(ae.getAttribute("data-session-key"));
    else if (act === "set-filter") { STATE.detailFilter = ae.getAttribute("data-filter") || "all"; Core.renderSessionDetail(); }
    else if (act === "undo-last" && STATE.undoEntry) { var u = STATE.undoEntry; STATE.undoEntry = null; Core.applyStatus(u.sessionId, u.prevStatus, u.prevNotes, false); }
    else if (act === "open-logger") Core.openLogger(ae.getAttribute("data-session-id"));
    else if (act === "open-clarify") openClarify(ae.getAttribute("data-session-id"));
    else if (act === "quick-status") Core.applyStatus(ae.getAttribute("data-session-id"), ae.getAttribute("data-status"), undefined, true);
  });
  root.addEventListener("online", function () { Core.updateHeader(); if (Core.isPaired()) Core.flushOutbox(); });
  root.addEventListener("offline", function () { Core.updateHeader("Offline Mode", "upcoming"); });
}

function bootCockpit() {
  if (root.__SCHAAL_COCKPIT_BOOTED__) return;
  root.__SCHAAL_COCKPIT_BOOTED__ = true;
  if (navG && (navG.standalone === true || (root.matchMedia && root.matchMedia("(display-mode: standalone)").matches))) {
    document.documentElement.classList.add("ios-standalone");
  }
  Core.closeAllOverlays(); ensurePasskeyToggle();
  STATE.selectedDateIso = Core.todayIso(); STATE.weekMondayIso = Core.getMondayIso(STATE.selectedDateIso);
  bindEvents();
  var cfg = root.SchaalConfigAndIDB, paired = Core.isPaired();
  var pCache = (paired && cfg && typeof cfg.loadWorkbookCache === "function") ? Promise.resolve(cfg.loadWorkbookCache()).catch(function () { return null; }) : Promise.resolve(null);
  pCache.then(function (cached) {
    var ex = cached ? Core.extractWorkbook(cached, false) : { sessions: [] };
    if (ex.sessions && ex.sessions.length) {
      STATE.workbook = ex.workbook; STATE.sessions = ex.sessions; STATE.calibration = ex.calibration || {}; STATE.isDemo = false;
    } else if (cfg && typeof cfg.getDemoWorkbookSnapshot === "function") {
      var dm = Core.extractWorkbook(cfg.getDemoWorkbookSnapshot(), true);
      STATE.workbook = dm.workbook; STATE.sessions = dm.sessions; STATE.calibration = dm.calibration || {}; STATE.isDemo = true;
    }
    if (!Core.weekSessions(STATE.weekMondayIso).length && STATE.sessions.length) STATE.weekMondayIso = Core.nearestWeek(STATE.selectedDateIso);
    Core.updateHeader(); Core.renderWeekCalendar();
    if (paired && (!navG || navG.onLine !== false)) Core.syncFromBackend(false);
  });
}

root.SchaalCockpitApp = {
  boot: bootCockpit, getState: function () { return STATE; },
  openPairingSheet: openPairingSheet, closePairingSheet: closePairingSheet, closeAllOverlays: Core.closeAllOverlays,
  openSessionDetail: Core.openSessionDetail, closeSessionDetail: Core.closeSessionDetail,
  syncFromBackend: Core.syncFromBackend, openLogger: Core.openLogger, openClarify: openClarify, openFormModal: openFormModal
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootCockpit); else bootCockpit();
})(typeof window !== "undefined" ? window : globalThis);
