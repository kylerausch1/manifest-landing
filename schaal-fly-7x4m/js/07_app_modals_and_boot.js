/* Schaal 2027 Workout Cockpit PWA - Credentials, GAS Sync, Modals, Set Logger & Boot */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var STATE = Core.STATE, byId = Core.byId, esc = Core.esc, setHidden = Core.setHidden, navG = root.navigator, ls = root.localStorage;
function setTxt(id, v) { var e = byId(id); if (e) e.textContent = v; }
function showPair(a, b) { setHidden(byId(b), false); setHidden(byId(a), false); }
function hidePair(a, b) { setHidden(byId(a), true); setHidden(byId(b), true); }
function readCreds() {
var cfg = root.SchaalConfigAndIDB, raw = {};
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.getCredentials === "function") { try { raw = cfg.getCredentials() || {}; } catch (_e) {} }
var u = raw.apiUrl || raw.url || raw.api_url || "", s = raw.apiSecret || raw.secret || raw.api_secret || "";
try { if (!u && ls) u = ls.getItem(uk) || ""; if (!s && ls) s = ls.getItem(sk) || ""; } catch (_e2) {}
return { apiUrl: String(u || "").trim(), apiSecret: String(s || "").trim() };
}
function writeCreds(u, s) {
var cfg = root.SchaalConfigAndIDB; u = String(u || "").trim(); s = String(s || "").trim();
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.saveCredentials === "function") {
try { if (cfg.saveCredentials.length >= 2) cfg.saveCredentials(u, s); else cfg.saveCredentials({ apiUrl: u, apiSecret: s, url: u, secret: s }); }
catch (_e) { try { cfg.saveCredentials(u, s); } catch (_e2) {} }
}
try { if (ls) { ls.setItem(uk, u); ls.setItem(sk, s); } } catch (_e3) {}
}
function clearCreds() {
var cfg = root.SchaalConfigAndIDB;
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.clearCredentials === "function") { try { cfg.clearCredentials(); } catch (_e) {} }
try { if (ls) { ls.removeItem(uk); ls.removeItem(sk); } } catch (_e2) {}
}
function isPaired() { var c = readCreds(); return Boolean(c.apiUrl && c.apiSecret); }
Core.isPaired = isPaired;
function refreshOutbox() {
var b = byId("outbox-badge"), cfg = root.SchaalConfigAndIDB;
if (!b || !cfg || typeof cfg.getOutboxItems !== "function") return;
Promise.resolve(cfg.getOutboxItems()).then(function (it) { var n = Array.isArray(it) ? it.length : 0; b.textContent = n + " Queued"; setHidden(b, n === 0); }).catch(function () {});
}
function updateHeader(txt, tone) {
var p = byId("sync-status-pill");
if (p) {
var online = navG ? navG.onLine !== false : true;
p.textContent = txt || (!online ? "Offline Mode" : ((STATE.isDemo || !isPaired()) ? "Demo (Tap Gear)" : "Synced"));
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
var body = Object.assign({ action: act, auth_token: s, api_secret: s, apiSecret: s, secret: s, token: s }, extra || {});
return fetch(u, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), redirect: "follow" }).then(function (r) {
return r.text().then(function (t) {
var j = null; try { j = JSON.parse(t); } catch (_e) { throw new Error("Non-JSON reply from Apps Script (confirm Web App access: Anyone)."); }
if (!r.ok || (j && j.ok === false)) throw new Error((j && (j.error || j.message)) || ("HTTP " + r.status));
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
hit.session.status = Core.rollupStatus(hit.session.elements);
saveWbCache();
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
var c = readCreds(), msg = byId("pairing-status-msg");
if (!c.apiUrl || !c.apiSecret) { openPairingSheet(); return Promise.resolve(false); }
if (STATE.syncInFlight) return Promise.resolve(false);
STATE.syncInFlight = true; updateHeader("Syncing...", "upcoming");
if (showModal && msg) msg.textContent = "Connecting to Google Sheets...";
return flushOutbox()
.then(function () { return gasPost(c.apiUrl, c.apiSecret, "GET_WORKBOOK_SNAPSHOT", {}); })
.then(function (snap) {
var ex = Core.extractWorkbook(snap, false);
if (!ex.sessions.length) throw new Error("Connected, but 0 workout rows returned from W0..W4 tabs.");
STATE.workbook = ex.workbook; STATE.sessions = ex.sessions; STATE.calibration = ex.calibration || {}; STATE.isDemo = false;
saveWbCache();
if (!Core.weekSessions(STATE.weekMondayIso).length) STATE.weekMondayIso = Core.nearestWeek(Core.todayIso());
STATE.syncInFlight = false; updateHeader("Synced (" + STATE.sessions.length + ")", "complete");
if (showModal && msg) msg.textContent = "Synced " + STATE.sessions.length + " sessions from Google Sheets!";
if (STATE.activeSessionKey) Core.renderSessionDetail(); else Core.renderWeekCalendar();
return true;
})
.catch(function (err) {
STATE.syncInFlight = false; updateHeader("Sync Error", "skipped");
if (msg) msg.textContent = "Sync failed: " + (err && err.message ? err.message : String(err));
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
setTxt("val-sets-count", String(lg.sets.length));
setTxt("val-reps-count", String(cur.reps));
setTxt("val-load-value", cur.weightLb + " lb");
setTxt("val-rpe-value", String(lg.rpe));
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
var el = hit.element, d = parseDosage(el);
setTxt("drawer-block-label", el.sessionId + (el.timeWindow ? " \u2022 " + el.timeWindow : ""));
setTxt("drawer-exercise-title", el.blockName);
setTxt("drawer-target-summary", [el.prescription, el.calibratedTarget].filter(Boolean).join(" | "));
var st = { sessionId: el.sessionId, repStep: d.repStep, weightStepLb: d.weightStepLb, rpe: d.rpeDefault, activeIdx: 0, notes: "", sets: [{ reps: d.repsDefault, weightLb: d.weightDefaultLb }] };
var m = String(el.actualNotes || "").match(/\[pwa:(\{[\s\S]*\})\]\s*$/);
if (m) {
try { var emb = JSON.parse(m[1]); if (emb && Array.isArray(emb.sets) && emb.sets.length) { st.sets = emb.sets.map(function (s) { return { reps: Number(s.reps)||d.repsDefault, weightLb: Number(s.weightLb||0) }; }); st.activeIdx = st.sets.length - 1; st.notes = emb.userNote || ""; } } catch (_e) {}
} else if (el.actualNotes) st.notes = String(el.actualNotes).trim();
STATE.activeLogger = st; syncLoggerDom();
showPair("set-logger-drawer", "set-logger-backdrop");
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
function openClarify(sid) {
var hit = Core.findEl(sid); if (!hit) return;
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
setTxt("form-copy-feedback", "");
showPair("form-modal", "form-modal-backdrop");
}
function closeFormModal() { hidePair("form-modal", "form-modal-backdrop"); }
function openPairingSheet() {
var c = readCreds();
if (byId("input-api-url")) byId("input-api-url").value = c.apiUrl;
if (byId("input-api-secret")) byId("input-api-secret").value = c.apiSecret;
setTxt("pairing-status-msg", c.apiUrl ? "Paired on this device. Tap Save & Sync to refresh." : "Paste your deployed Apps Script /exec URL and 48-char API_SECRET.");
showPair("pairing-modal", "pairing-modal-backdrop");
}
function closePairingSheet() { hidePair("pairing-modal", "pairing-modal-backdrop"); }
function bindEvents() {
var on = function (id, ev, fn) { var el = byId(id); if (el) el.addEventListener(ev, fn); };
on("btn-open-pairing", "click", openPairingSheet);
on("btn-empty-pair", "click", openPairingSheet);
on("btn-pairing-close", "click", closePairingSheet);
on("pairing-modal-backdrop", "click", closePairingSheet);
on("btn-pairing-clear", "click", function () {
clearCreds();
if (byId("input-api-url")) byId("input-api-url").value = "";
if (byId("input-api-secret")) byId("input-api-secret").value = "";
setTxt("pairing-status-msg", "Cleared saved credentials.");
STATE.isDemo = true; updateHeader(); Core.renderWeekCalendar();
});
on("pairing-form", "submit", function (ev) {
ev.preventDefault();
var u = (byId("input-api-url") && byId("input-api-url").value || "").trim(), s = (byId("input-api-secret") && byId("input-api-secret").value || "").trim();
if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec(?:\?.*)?$/i.test(u)) { setTxt("pairing-status-msg", "Paste a valid https://script.google.com/macros/s/.../exec URL."); return; }
if (s.length < 12) { setTxt("pairing-status-msg", "Enter your API_SECRET passkey."); return; }
writeCreds(u, s); syncFromBackend(true).then(function (ok) { if (ok) setTimeout(closePairingSheet, 600); });
});
on("btn-sync-now", "click", function () { if (!isPaired()) openPairingSheet(); else syncFromBackend(false); });
on("btn-prev-week", "click", function () { STATE.weekMondayIso = Core.addDays(STATE.weekMondayIso, -7); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
on("btn-today-week", "click", function () { STATE.weekMondayIso = Core.getMondayIso(Core.todayIso()); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
on("btn-next-week", "click", function () { STATE.weekMondayIso = Core.addDays(STATE.weekMondayIso, 7); if (STATE.activeSessionKey) Core.closeSessionDetail(); else Core.renderWeekCalendar(); });
on("btn-detail-back", "click", Core.closeSessionDetail);
on("btn-detail-close", "click", Core.closeSessionDetail);
on("btn-session-complete", "click", function () { applyBatchStatus("complete"); });
on("btn-session-skip", "click", function () { applyBatchStatus("skipped"); });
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
on("btn-drawer-close", "click", closeLogger);
on("set-logger-backdrop", "click", closeLogger);
on("btn-sets-plus", "click", cloneNextSet);
on("btn-sets-minus", "click", function () { var lg = STATE.activeLogger; if (!lg || lg.sets.length <= 1) return; lg.sets.pop(); lg.activeIdx = Math.min(lg.activeIdx, lg.sets.length - 1); saveDraft(); syncLoggerDom(); });
on("btn-reps-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].reps = Math.max(1, lg.sets[lg.activeIdx].reps + lg.repStep); saveDraft(); syncLoggerDom(); });
on("btn-reps-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].reps = Math.max(1, lg.sets[lg.activeIdx].reps - lg.repStep); saveDraft(); syncLoggerDom(); });
on("btn-load-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].weightLb = Math.round((lg.sets[lg.activeIdx].weightLb + lg.weightStepLb) * 100) / 100; saveDraft(); syncLoggerDom(); });
on("btn-load-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.sets[lg.activeIdx].weightLb = Math.max(0, Math.round((lg.sets[lg.activeIdx].weightLb - lg.weightStepLb) * 100) / 100); saveDraft(); syncLoggerDom(); });
on("btn-rpe-plus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.rpe = Math.min(10, Math.round((lg.rpe + 0.5) * 10) / 10); saveDraft(); syncLoggerDom(); });
on("btn-rpe-minus", "click", function () { var lg = STATE.activeLogger; if (!lg) return; lg.rpe = Math.max(1, Math.round((lg.rpe - 0.5) * 10) / 10); saveDraft(); syncLoggerDom(); });
on("input-logger-notes", "input", saveDraft);
on("btn-logger-save", "click", function () {
var lg = STATE.activeLogger; if (!lg) return;
var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value.trim();
var hm = lg.sets.map(function (s, i) { return "Set " + (i+1) + ": " + s.reps + " reps" + (s.weightLb > 0 ? " @ " + s.weightLb + " lb" : ""); }).join("; ");
var sm = hm + (lg.rpe ? " (RPE " + lg.rpe + ")" : "") + (lg.notes ? " | " + lg.notes : "");
var tg = JSON.stringify({ v: 1, sets: lg.sets, rpe: lg.rpe, userNote: lg.notes || "" }), sid = lg.sessionId;
STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
applyStatus(sid, "complete", sanitizeNote(sm + " [pwa:" + tg + "]"), true);
});
on("btn-logger-skip", "click", function () {
var lg = STATE.activeLogger; if (!lg) return;
var ni = byId("input-logger-notes"), nv = ni ? ni.value.trim() : "", sid = lg.sessionId;
STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
applyStatus(sid, "skipped", nv ? "Skipped: " + nv : "Skipped", true);
});
document.addEventListener("click", function (ev) {
var t = ev.target; if (t && t.nodeType !== 1 && t.parentElement) t = t.parentElement;
if (!t || typeof t.closest !== "function") return;
var lb = t.closest("[data-logger-action]");
if (lb && STATE.activeLogger) {
var la = lb.getAttribute("data-logger-action");
if (la === "same-next-set") cloneNextSet();
else if (la === "set-wt-step") { STATE.activeLogger.weightStepLb = Number(lb.getAttribute("data-step")) || 0.5; saveDraft(); syncLoggerDom(); }
else if (la === "remove-set") { ev.stopPropagation(); if (STATE.activeLogger.sets.length > 1) { STATE.activeLogger.sets.splice(Number(lb.getAttribute("data-idx")), 1); STATE.activeLogger.activeIdx = Math.min(STATE.activeLogger.activeIdx, STATE.activeLogger.sets.length - 1); saveDraft(); syncLoggerDom(); } }
else if (la === "select-set") { STATE.activeLogger.activeIdx = Number(lb.getAttribute("data-idx")) || 0; syncLoggerDom(); }
return;
}
var ae = t.closest("[data-action]"); if (!ae) return;
var act = ae.getAttribute("data-action");
if (act === "open-pairing") openPairingSheet();
else if (act === "jump-week") { STATE.weekMondayIso = ae.getAttribute("data-monday") || STATE.weekMondayIso; Core.renderWeekCalendar(); }
else if (act === "open-session") Core.openSessionDetail(ae.getAttribute("data-session-key"));
else if (act === "set-filter") { STATE.detailFilter = ae.getAttribute("data-filter") || "all"; Core.renderSessionDetail(); }
else if (act === "undo-last" && STATE.undoEntry) { var u = STATE.undoEntry; STATE.undoEntry = null; applyStatus(u.sessionId, u.prevStatus, u.prevNotes, false); }
else if (act === "open-logger") openLogger(ae.getAttribute("data-session-id"));
else if (act === "open-clarify") openClarify(ae.getAttribute("data-session-id"));
else if (act === "quick-status") applyStatus(ae.getAttribute("data-session-id"), ae.getAttribute("data-status"), undefined, true);
});
root.addEventListener("online", function () { updateHeader(); if (isPaired()) flushOutbox(); });
root.addEventListener("offline", function () { updateHeader("Offline Mode", "upcoming"); });
}
function bootCockpit() {
if (root.__SCHAAL_COCKPIT_BOOTED__) return;
root.__SCHAAL_COCKPIT_BOOTED__ = true;
if (navG && (navG.standalone === true || (root.matchMedia && root.matchMedia("(display-mode: standalone)").matches))) {
document.documentElement.classList.add("ios-standalone");
}
STATE.selectedDateIso = Core.todayIso(); STATE.weekMondayIso = Core.getMondayIso(STATE.selectedDateIso);
bindEvents();
var cfg = root.SchaalConfigAndIDB, paired = isPaired();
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
updateHeader(); Core.renderWeekCalendar();
if (paired && (!navG || navG.onLine !== false)) syncFromBackend(false);
});
}
root.SchaalCockpitApp = {
boot: bootCockpit, getState: function () { return STATE; },
openPairingSheet: openPairingSheet, closePairingSheet: closePairingSheet,
openSessionDetail: Core.openSessionDetail, closeSessionDetail: Core.closeSessionDetail,
syncFromBackend: syncFromBackend, openLogger: openLogger, openClarify: openClarify, openFormModal: openFormModal
};
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootCockpit); else bootCockpit();
})(typeof window !== "undefined" ? window : globalThis);
