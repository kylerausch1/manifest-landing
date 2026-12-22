/* Schaal 2027 Workout Cockpit PWA - Schema-Adaptive Workbook Normalizer & Views */
(function (root) {
"use strict";
var STATE = {
workbook: null, isDemo: true, sessions: [], calibration: {},
weekMondayIso: "", selectedDateIso: "", activeSessionKey: "",
detailFilter: "all", activeLogger: null, undoEntry: null, syncInFlight: false
};
var MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var DOWS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
var DAYS = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
function byId(id) { return document.getElementById(id); }
function esc(v) {
return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
}
function setHidden(el, hide) {
if (!el) return;
if (hide) { el.classList.add("hidden"); el.setAttribute("hidden","hidden"); el.hidden = true; }
else { el.classList.remove("hidden"); el.removeAttribute("hidden"); el.hidden = false; }
}
function pad2(n) { return String(n).padStart(2, "0"); }
function todayIso() { var d = new Date(); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
function addDays(iso, delta) {
var p = String(iso || todayIso()).split("-");
var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) || 1, 12, 0, 0);
dt.setDate(dt.getDate() + Number(delta || 0));
return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate());
}
function getMondayIso(iso) {
var p = String(iso || todayIso()).split("-");
var dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) || 1, 12, 0, 0);
var w = dt.getDay();
dt.setDate(dt.getDate() + (w === 0 ? -6 : 1 - w));
return dt.getFullYear() + "-" + pad2(dt.getMonth() + 1) + "-" + pad2(dt.getDate());
}
function fmtShort(iso) {
if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return String(iso || "");
var p = iso.split("-"), dt = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0);
return DOWS[dt.getDay()] + ", " + MONTHS[dt.getMonth()] + " " + dt.getDate();
}
function fmtRange(mon) {
var sun = addDays(mon, 6), p1 = mon.split("-"), p2 = sun.split("-");
var m1 = MONTHS[Number(p1[1]) - 1] || "", m2 = MONTHS[Number(p2[1]) - 1] || "";
return (m1 === m2 ? (m1 + " " + Number(p1[2]) + " \u2013 " + Number(p2[2])) : (m1 + " " + Number(p1[2]) + " \u2013 " + m2 + " " + Number(p2[2]))) + ", " + p2[0];
}
function normStatus(raw) {
var s = String(raw || "").trim().toLowerCase();
return (s === "complete" || s === "completed" || s === "modified" || s === "done") ? "complete" : ((s === "skipped" || s === "skip") ? "skipped" : "upcoming");
}
function toSheetStatus(st) { var s = normStatus(st); return s === "complete" ? "Completed" : (s === "skipped" ? "Skipped" : "Scheduled"); }
function normModality(raw) {
var m = String(raw || "").toLowerCase();
if (/swim|pool|fly/.test(m)) return "swim";
if (/strength|lift|gym|weight|dryland/.test(m)) return "strength";
if (/aerobic|z2|zone 2|bike|erg|run|peloton/.test(m)) return "aerobic";
if (/mobil|prehab|stretch|shoulder|pancake/.test(m)) return "mobility";
return /rest|off|recovery/.test(m) ? "rest" : "other";
}
function modLabel(k) { return ({ swim:"SWIM", strength:"STRENGTH", aerobic:"AEROBIC Z2", mobility:"MOBILITY", rest:"REST" })[k] || "SESSION"; }
function rollupStatus(els) {
if (!els || !els.length) return "upcoming";
var up = false, comp = false, allSk = true;
for (var i = 0; i < els.length; i++) {
var st = normStatus(els[i].status || els[i].rawStatus);
if (st !== "skipped") allSk = false;
if (st === "upcoming") up = true;
if (st === "complete") comp = true;
}
return up ? "upcoming" : (allSk ? "skipped" : (comp ? "complete" : "upcoming"));
}
function parseIso(raw, fbYr) {
var str = String(raw || "").trim(), m1 = str.match(/(\d{4}-\d{2}-\d{2})/);
if (m1) return m1[1];
var m2 = str.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
if (m2) return (m2[3] ? (m2[3].length === 2 ? "20" + m2[3] : m2[3]) : String(fbYr || 2026)) + "-" + pad2(m2[1]) + "-" + pad2(m2[2]);
var mm = { jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12 };
var m3 = str.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:,?\s*(\d{4}))?/i);
if (m3) { var mn = mm[m3[1].slice(0,3).toLowerCase()]; return (m3[3] || String(fbYr || (mn >= 9 ? 2026 : 2027))) + "-" + pad2(mn) + "-" + pad2(m3[2]); }
return "";
}
function pickStr(o, keys) {
if (!o || typeof o !== "object") return "";
for (var i = 0; i < keys.length; i++) {
var v = o[keys[i]];
if (v != null && typeof v !== "object" && String(v).trim() !== "") return String(v).trim();
}
return "";
}
var SID_K = ["sessionId","session_id","Session_ID","elementId","element_id","blockId","block_id","rowId","colA","A","id"];
var BLK_K = ["blockName","block_name","blockExercise","block_exercise","block","exercise","exerciseName","Block / Exercise","colE","E","title","name"];
var PRC_K = ["prescription","detailed_prescription","detailedPrescription","dosage","details","Detailed Prescription","colF","F"];
var TRG_K = ["calibratedTarget","calibrated_target","target","targetZone","Calibrated Target","colG","G"];
var RAT_K = ["rationale","purpose_rationale","purposeRationale","purpose","phaseRationale","Purpose & Phase Rationale","colH","H"];
var TMW_K = ["timeWindow","time_window","slot","slotPrefix","slot_prefix","Time Window","colC","C"];
var MOD_K = ["modalityFocus","modality_focus","sessionFocus","focus","modality","Modality & Session Focus","colD","D"];
var STS_K = ["rawStatus","status_raw","sheetStatus","sheet_status","status","Status","colI","I"];
var NTE_K = ["actualNotes","actual_notes","loggedNotes","logged_notes","actual","notes","Actual / Logged Notes","colJ","J"];
var DAT_K = ["dateIso","date_iso","isoDate","iso_date","date","dayDate","day_date","dayAndDate","Day & Date","colB","B"];
var SKY_K = ["sessionKey","session_key","groupKey","group_key","parentSessionKey","sessionGroupKey"];
var TAB_K = ["tabName","tab_name","sheetName","sheet_name","weekTab","tab"];
function normEl(r, idx, h) {
if (!r) return null;
h = h || {};
if (Array.isArray(r)) {
var c0 = String(r[0] == null ? "" : r[0]).trim();
if (r.length < 5 || !c0 || c0 === "Session_ID" || typeof r[0] === "object") return null;
r = { session_id: c0, day_date: r[1], time_window: r[2], modality_focus: r[3], block_exercise: r[4], detailed_prescription: r[5]||"", calibrated_target: r[6]||"", purpose_rationale: r[7]||"", status: r[8]||"Scheduled", actual_notes: r[9]||"" };
}
if (typeof r !== "object") return null;
var sid = pickStr(r, SID_K) || ("EL-" + (idx + 1));
if (sid === "Session_ID") return null;
var rs = pickStr(r, STS_K) || "Scheduled";
return {
sessionId: sid, sessionKeyRef: pickStr(r, SKY_K) || h.sk || "", tabName: pickStr(r, TAB_K) || h.tab || "",
dateIso: parseIso(pickStr(r, DAT_K) || h.dt || ""), timeWindow: pickStr(r, TMW_K) || h.tw || "",
modalityFocus: pickStr(r, MOD_K) || h.mod || "", blockName: pickStr(r, BLK_K) || ("Block " + (idx + 1)),
prescription: pickStr(r, PRC_K), calibratedTarget: pickStr(r, TRG_K), rationale: pickStr(r, RAT_K),
rawStatus: rs, status: normStatus(rs), actualNotes: pickStr(r, NTE_K), raw: r
};
}
function asList(val) {
if (!val) return [];
if (Array.isArray(val)) return val;
if (typeof val === "object") {
var ks = Object.keys(val), out = [];
for (var i = 0; i < ks.length; i++) {
var v = val[ks[i]];
if (v && typeof v === "object") {
if (!Array.isArray(v) && /^W\d+/i.test(ks[i]) && !v.tabName && !v.tab_name) v = Object.assign({ tab_name: ks[i] }, v);
out.push(v);
}
}
return out;
}
return [];
}
function isContainer(o) {
if (!o || typeof o !== "object" || Array.isArray(o)) return false;
var ks = ["elements","atomic_elements","atomicElements","blocks","exercises","items","rows","entries","children","sessionElements","element_ids","elementIds","session_ids","sessionIds","block_ids","blockIds","sessions","grouped_sessions","days","weeks","tabs"];
for (var i = 0; i < ks.length; i++) if (o[ks[i]] && typeof o[ks[i]] === "object") return true;
return false;
}
function isAtomic(o) {
if (!o || typeof o !== "object" || Array.isArray(o) || isContainer(o)) return false;
return Boolean(o.session_id || o.Session_ID || o.element_id || o.block_id || /^W\d+[-_]/i.test(pickStr(o, SID_K)) || pickStr(o, PRC_K) || pickStr(o, TRG_K) || o.block_exercise || o.blockExercise || o.blockName || o["Block / Exercise"] || o.exercise);
}
function collectAtomicPool(wb) {
var pool = [], byIdMap = {}, bySk = {};
function addNorm(ne) {
if (!ne) return;
if (!byIdMap[ne.sessionId]) { pool.push(ne); byIdMap[ne.sessionId] = ne; }
if (ne.sessionKeyRef) {
var arr = bySk[ne.sessionKeyRef] = bySk[ne.sessionKeyRef] || [];
if (arr.indexOf(byIdMap[ne.sessionId]) === -1) arr.push(byIdMap[ne.sessionId]);
}
}
function walk(node, h, depth) {
if (!node || depth > 6) return;
if (Array.isArray(node)) {
for (var i = 0; i < node.length; i++) {
var it = node[i];
if (Array.isArray(it) && it.length >= 5 && typeof it[0] !== "object" && String(it[0] || "").trim() && String(it[0]).trim() !== "Session_ID") addNorm(normEl(it, pool.length, h));
else if (it && typeof it === "object") walk(it, h, depth + 1);
}
return;
}
if (typeof node !== "object") return;
if (isAtomic(node)) { addNorm(normEl(node, pool.length, h)); return; }
var nh = {
tab: pickStr(node, TAB_K) || h.tab || "", dt: pickStr(node, DAT_K) || h.dt || "",
sk: pickStr(node, SKY_K) || h.sk || "", tw: pickStr(node, TMW_K) || h.tw || "", mod: pickStr(node, MOD_K) || h.mod || ""
};
var ks = Object.keys(node);
for (var k = 0; k < ks.length; k++) {
var key = ks[k];
if (/^(calibration|calibration_zones|calibrationZones|zones|lookup|meta)$/i.test(key)) continue;
var ch = node[key];
if (ch && typeof ch === "object") walk(ch, /^W\d+/i.test(key) ? Object.assign({}, nh, { tab: key }) : nh, depth + 1);
}
}
walk(wb, {}, 0);
return { pool: pool, byIdMap: byIdMap, bySk: bySk };
}
function extractSessionEls(s, h, atomic) {
var ks = Object.keys(s);
for (var i = 0; i < ks.length; i++) {
var v = s[ks[i]];
if (Array.isArray(v) && v.length) {
if (typeof v[0] === "string") {
var r1 = [];
for (var a = 0; a < v.length; a++) if (atomic.byIdMap[v[a]]) r1.push(atomic.byIdMap[v[a]]);
if (r1.length) return r1;
} else if (v[0] && typeof v[0] === "object") {
var r2 = [];
for (var b = 0; b < v.length; b++) if (isAtomic(v[b]) || Array.isArray(v[b])) { var ne = normEl(v[b], b, h); if (ne) r2.push(ne); }
if (r2.length) return r2;
}
} else if (v && typeof v === "object" && !Array.isArray(v)) {
var vals = asList(v), r3 = [];
for (var c = 0; c < vals.length; c++) if (isAtomic(vals[c])) { var ne2 = normEl(vals[c], c, h); if (ne2) r3.push(ne2); }
if (r3.length) return r3;
}
}
if (h.sk && atomic.bySk[h.sk] && atomic.bySk[h.sk].length) return atomic.bySk[h.sk].slice();
if (h.dt && atomic.pool.length) {
var hit = atomic.pool.filter(function (e) { return e.dateIso === h.dt && (!h.mod || !e.modalityFocus || e.modalityFocus === h.mod); });
if (hit.length) return hit;
}
return [];
}
function normSessions(list, atomic) {
var out = [];
for (var i = 0; i < list.length; i++) {
var s = list[i]; if (!s || typeof s !== "object") continue;
var dt = parseIso(pickStr(s, DAT_K)), tab = pickStr(s, TAB_K), slot = pickStr(s, TMW_K);
var modTxt = pickStr(s, ["modalityFocus","modality_focus","sessionFocus","focus","title","sessionTitle","modality","name"]);
var skey = pickStr(s, ["sessionKey","session_key","groupKey","group_key","key","id"]);
var els = extractSessionEls(s, { tab: tab, dt: dt, sk: skey, tw: slot, mod: modTxt }, atomic);
if (!dt && els[0] && els[0].dateIso) dt = els[0].dateIso;
if (!modTxt) modTxt = (els[0] && (els[0].modalityFocus || els[0].blockName)) || "Session";
var modKey = normModality(pickStr(s, ["modalityNorm","modality_norm","modalityKey","modality_key"]) || modTxt);
var title = pickStr(s, ["title","sessionTitle","session_title","focus","modalityFocus","modality_focus","name"]) || modTxt;
if (!slot && els[0]) slot = els[0].timeWindow || "";
if (!tab && els[0]) tab = els[0].tabName || "";
if (!skey) skey = [tab, dt, slot, title, i].join("::");
out.push({ sessionKey: skey, tabName: tab, dateIso: dt || todayIso(), slot: slot, modalityKey: modKey, modalityBadge: modLabel(modKey), title: title, elements: els, status: rollupStatus(els), raw: s });
}
return out.sort(function (a, b) { return a.dateIso !== b.dateIso ? (a.dateIso < b.dateIso ? -1 : 1) : (a.sessionKey < b.sessionKey ? -1 : 1); });
}
function groupPool(pool) {
var map = {}, order = [];
for (var i = 0; i < pool.length; i++) {
var e = pool[i], sp = (e.timeWindow.match(/^(AM|PM|MID|EVE)/i) || [""])[0].toUpperCase();
var gk = e.sessionKeyRef || [e.tabName, e.dateIso, sp, e.modalityFocus || "Session"].join("|");
if (!map[gk]) {
var mk = normModality(e.modalityFocus || e.blockName);
map[gk] = { sessionKey: gk, tabName: e.tabName, dateIso: e.dateIso || todayIso(), slot: e.timeWindow, modalityKey: mk, modalityBadge: modLabel(mk), title: e.modalityFocus || e.blockName, elements: [], status: "upcoming", raw: {} };
order.push(map[gk]);
}
map[gk].elements.push(e);
}
for (var j = 0; j < order.length; j++) order[j].status = rollupStatus(order[j].elements);
return order.sort(function (a, b) { return a.dateIso !== b.dateIso ? (a.dateIso < b.dateIso ? -1 : 1) : (a.sessionKey < b.sessionKey ? -1 : 1); });
}
function hasEls(arr) { for (var i = 0; i < arr.length; i++) if (arr[i].elements && arr[i].elements.length > 0) return true; return false; }
function extractWorkbook(raw) {
var wb = raw || {};
for (var stp = 0; stp < 3; stp++) {
var inn = wb.snapshot || wb.workbook || wb.data || wb.result || wb.payload;
if (inn && typeof inn === "object" && !Array.isArray(inn)) wb = inn; else break;
}
var cal = wb.calibration || wb.calibration_zones || wb.calibrationZones || wb.zones || wb.lookup || {};
var atomic = collectAtomicPool(wb), nav = root.SchaalCalendarNav;
if (nav && typeof nav.buildSessionsFromWorkbook === "function") {
var cands = [wb, raw];
for (var ci = 0; ci < cands.length; ci++) {
try {
var b = nav.buildSessionsFromWorkbook(cands[ci]);
var bl = Array.isArray(b) ? b : (b && Array.isArray(b.sessions) ? b.sessions : []);
if (bl.length) { var ns = normSessions(bl, atomic); if (hasEls(ns)) return { workbook: wb, sessions: ns, calibration: cal }; }
} catch (_e) {}
}
}
var ds = asList(wb.sessions || wb.grouped_sessions || wb.groupedSessions || wb.plan_sessions);
if (ds.length) { var ns2 = normSessions(ds, atomic); if (hasEls(ns2)) return { workbook: wb, sessions: ns2, calibration: cal }; }
var wks = asList(wb.weeks || wb.week_blocks || wb.weekBlocks || wb.sheets || wb.tabs), wkS = [];
for (var w = 0; w < wks.length; w++) {
var wk = wks[w] || {}, tn = pickStr(wk, TAB_K), ws = asList(wk.sessions || wk.grouped_sessions || wk.groupedSessions);
for (var k = 0; k < ws.length; k++) wkS.push(Object.assign({ tabName: tn }, ws[k]));
var days = asList(wk.days || wk.day_blocks || wk.dayBlocks);
for (var d = 0; d < days.length; d++) {
var dy = days[d] || {}, dIso = pickStr(dy, DAT_K), dss = asList(dy.sessions);
for (var s = 0; s < dss.length; s++) wkS.push(Object.assign({ tabName: tn, dateIso: dIso }, dss[s]));
}
}
if (wkS.length) { var ns3 = normSessions(wkS, atomic); if (hasEls(ns3)) return { workbook: wb, sessions: ns3, calibration: cal }; }
if (atomic.pool.length) return { workbook: wb, sessions: groupPool(atomic.pool), calibration: cal };
return { workbook: wb, sessions: ds.length ? normSessions(ds, atomic) : [], calibration: cal };
}
function nearestWeek(refIso) {
if (!STATE.sessions.length) return getMondayIso(refIso);
var pool = STATE.sessions.filter(function (s) { return s.elements && s.elements.length > 0; });
if (!pool.length) pool = STATE.sessions;
var best = pool[0].dateIso, bestD = Infinity, refMs = Date.parse(refIso + "T12:00:00");
for (var i = 0; i < pool.length; i++) {
var ms = Date.parse(pool[i].dateIso + "T12:00:00"), d = (isNaN(ms) || isNaN(refMs)) ? i : Math.abs(ms - refMs);
if (d < bestD) { bestD = d; best = pool[i].dateIso; }
}
return getMondayIso(best);
}
function weekSessions(mon) { var end = addDays(mon, 6); return STATE.sessions.filter(function (s) { return s.dateIso >= mon && s.dateIso <= end; }); }
function readCreds() {
var cfg = root.SchaalConfigAndIDB, raw = {};
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.getCredentials === "function") { try { raw = cfg.getCredentials() || {}; } catch (_e) {} }
var u = raw.apiUrl || raw.url || raw.api_url || "", s = raw.apiSecret || raw.secret || raw.api_secret || "";
try { if (!u && root.localStorage) u = root.localStorage.getItem(uk) || ""; if (!s && root.localStorage) s = root.localStorage.getItem(sk) || ""; } catch (_e2) {}
return { apiUrl: String(u || "").trim(), apiSecret: String(s || "").trim() };
}
function writeCreds(u, s) {
var cfg = root.SchaalConfigAndIDB; u = String(u || "").trim(); s = String(s || "").trim();
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.saveCredentials === "function") {
try { if (cfg.saveCredentials.length >= 2) cfg.saveCredentials(u, s); else cfg.saveCredentials({ apiUrl: u, apiSecret: s, url: u, secret: s }); }
catch (_e) { try { cfg.saveCredentials(u, s); } catch (_e2) {} }
}
try { if (root.localStorage) { root.localStorage.setItem(uk, u); root.localStorage.setItem(sk, s); } } catch (_e3) {}
}
function clearCreds() {
var cfg = root.SchaalConfigAndIDB;
var uk = (cfg && cfg.STORAGE_KEY_API_URL) || "SCHAAL_API_URL", sk = (cfg && cfg.STORAGE_KEY_API_SECRET) || "SCHAAL_API_SECRET";
if (cfg && typeof cfg.clearCredentials === "function") { try { cfg.clearCredentials(); } catch (_e) {} }
try { if (root.localStorage) { root.localStorage.removeItem(uk); root.localStorage.removeItem(sk); } } catch (_e2) {}
}
function isPaired() { var c = readCreds(); return Boolean(c.apiUrl && c.apiSecret); }
var Core = {
STATE: STATE, byId: byId, esc: esc, setHidden: setHidden, pad2: pad2, todayIso: todayIso,
getMondayIso: getMondayIso, addDays: addDays, fmtShort: fmtShort, fmtRange: fmtRange,
normStatus: normStatus, toSheetStatus: toSheetStatus, rollupStatus: rollupStatus,
extractWorkbook: extractWorkbook, nearestWeek: nearestWeek, weekSessions: weekSessions,
readCreds: readCreds, writeCreds: writeCreds, clearCreds: clearCreds, isPaired: isPaired
};
function renderWeekCalendar() {
if (byId("week-range-label")) byId("week-range-label").textContent = fmtRange(STATE.weekMondayIso);
var grid = byId("week-grid"); if (!grid) return;
var tIso = todayIso(), wSess = weekSessions(STATE.weekMondayIso), h = [];
if (STATE.isDemo || !Core.isPaired()) {
h.push('<div class="swp-notice-bar"><div><strong>Offline Demo Mode</strong> &mdash; Tap the gear icon or button to connect your live Schaal 2027 Google Sheet.</div><button type="button" class="btn btn-primary swp-btn-sm" data-action="open-pairing">Pair Google Sheet</button></div>');
}
if (!wSess.length && STATE.sessions.length) {
var f0 = STATE.sessions[0].dateIso, f1 = STATE.sessions[STATE.sessions.length - 1].dateIso;
h.push('<div class="swp-notice-bar swp-notice-jump"><div>No workouts on <strong>' + esc(fmtRange(STATE.weekMondayIso)) + '</strong> (schedule: ' + esc(fmtShort(f0)) + ' &ndash; ' + esc(fmtShort(f1)) + ').</div><button type="button" class="btn btn-primary swp-btn-sm" data-action="jump-week" data-monday="' + esc(nearestWeek(STATE.weekMondayIso)) + '">Jump to Workouts &rarr;</button></div>');
}
for (var d = 0; d < 7; d++) {
var dIso = addDays(STATE.weekMondayIso, d), isT = dIso === tIso;
var dayS = wSess.filter(function (s) { return s.dateIso === dIso; });
var pills = dayS.map(function (s) { return '<span class="swp-mod-pill swp-mod-' + esc(s.modalityKey) + '">' + esc(s.modalityBadge) + '</span>'; }).join("");
h.push('<article class="swp-day-card' + (isT ? ' swp-day-today' : '') + '" data-date="' + esc(dIso) + '"><div class="swp-day-header"><div class="swp-day-title-wrap"><span class="swp-day-name">' + DAYS[d] + '</span><span class="swp-day-date">' + esc(fmtShort(dIso).split(", ")[1] || dIso) + '</span>' + (isT ? '<span class="swp-today-chip">TODAY</span>' : '') + '</div><div class="swp-day-mods">' + (pills || '<span class="swp-no-session-tag">Open / Rest</span>') + '</div></div>');
if (!dayS.length) h.push('<div class="swp-day-empty">No planned session</div>');
else {
h.push('<div class="swp-day-sessions">');
for (var i = 0; i < dayS.length; i++) {
var s = dayS[i]; s.status = rollupStatus(s.elements);
var dn = s.elements.filter(function (e) { return e.status === "complete"; }).length;
var sl = s.status === "complete" ? "COMPLETE" : (s.status === "skipped" ? "SKIPPED" : "UPCOMING");
h.push('<button type="button" class="swp-session-card swp-st-' + esc(s.status) + '" data-action="open-session" data-session-key="' + esc(s.sessionKey) + '"><div class="swp-session-top"><span class="swp-mod-pill swp-mod-' + esc(s.modalityKey) + '">' + esc(s.modalityBadge) + '</span><span class="swp-status-badge swp-badge-' + esc(s.status) + '">' + sl + '</span></div><div class="swp-session-title">' + esc(s.title) + '</div><div class="swp-session-meta">' + (s.slot ? esc(s.slot) + ' &bull; ' : '') + dn + '/' + s.elements.length + ' blocks complete</div></button>');
}
h.push('</div>');
}
h.push('</article>');
}
grid.innerHTML = h.join("");
setHidden(byId("week-empty-state"), STATE.sessions.length > 0);
}
function activeSession() {
for (var i = 0; i < STATE.sessions.length; i++) if (STATE.sessions[i].sessionKey === STATE.activeSessionKey) return STATE.sessions[i];
return null;
}
function findEl(sid) {
for (var i = 0; i < STATE.sessions.length; i++) {
var els = STATE.sessions[i].elements;
for (var j = 0; j < els.length; j++) if (els[j].sessionId === sid) return { session: STATE.sessions[i], element: els[j] };
}
return null;
}
function openSessionDetail(skey) {
STATE.activeSessionKey = skey; STATE.detailFilter = "all";
if (!activeSession()) return;
setHidden(byId("week-view"), true); setHidden(byId("session-detail-view"), false);
renderSessionDetail();
try { root.scrollTo(0, 0); } catch (_e) {}
}
function closeSessionDetail() {
STATE.activeSessionKey = "";
setHidden(byId("session-detail-view"), true); setHidden(byId("week-view"), false);
renderWeekCalendar();
}
function renderSessionDetail() {
var sess = activeSession(); if (!sess) return;
sess.status = rollupStatus(sess.elements);
var sb = byId("detail-status-badge");
if (sb) {
sb.textContent = sess.status === "complete" ? "Complete" : (sess.status === "skipped" ? "Skipped" : "Upcoming");
sb.className = "status-pill status-" + sess.status + " swp-badge-" + sess.status;
}
if (byId("detail-date-label")) byId("detail-date-label").textContent = fmtShort(sess.dateIso) + (sess.slot ? " \u2022 " + sess.slot : "");
if (byId("detail-modality-tag")) {
byId("detail-modality-tag").textContent = sess.modalityBadge;
byId("detail-modality-tag").className = "modality-tag swp-mod-pill swp-mod-" + sess.modalityKey;
}
if (byId("detail-session-title")) byId("detail-session-title").textContent = sess.title;
if (byId("detail-session-subtitle")) {
var dn = sess.elements.filter(function (e) { return e.status === "complete"; }).length;
byId("detail-session-subtitle").textContent = dn + " of " + sess.elements.length + " blocks complete \u2014 tap any exercise out of order.";
}
var isSwim = sess.modalityKey === "swim";
setHidden(byId("btn-generate-form"), !isSwim);
if (byId("btn-session-complete")) byId("btn-session-complete").textContent = isSwim ? "\u2713 Mark Swim Session Complete" : "\u2713 Mark All Complete";
var listEl = byId("detail-exercises-list"); if (!listEl) return;
var flt = [
["all", "All (" + sess.elements.length + ")"],
["upcoming", "Upcoming (" + sess.elements.filter(function (e) { return e.status === "upcoming"; }).length + ")"],
["complete", "Complete (" + sess.elements.filter(function (e) { return e.status === "complete"; }).length + ")"],
["skipped", "Skipped (" + sess.elements.filter(function (e) { return e.status === "skipped"; }).length + ")"]
];
var out = ['<div class="swp-filter-bar">'];
for (var f = 0; f < flt.length; f++) out.push('<button type="button" class="swp-filter-chip' + (STATE.detailFilter === flt[f][0] ? ' active' : '') + '" data-action="set-filter" data-filter="' + flt[f][0] + '">' + esc(flt[f][1]) + '</button>');
if (STATE.undoEntry) out.push('<button type="button" class="swp-filter-chip swp-undo-chip" data-action="undo-last">&#8630; Undo</button>');
out.push('</div>');
var vis = sess.elements.filter(function (e) { return STATE.detailFilter === "all" || e.status === STATE.detailFilter; });
if (!vis.length) out.push('<div class="swp-day-empty">No blocks match filter "' + esc(STATE.detailFilter) + '".</div>');
for (var i = 0; i < vis.length; i++) {
var el = vis[i], bl = el.status === "complete" ? "COMPLETE" : (el.status === "skipped" ? "SKIPPED" : "UPCOMING");
var cn = String(el.actualNotes || "").replace(/\s*\[pwa:\{[\s\S]*\}\]\s*$/, "").trim();
out.push('<article class="swp-exercise-card swp-st-' + esc(el.status) + '" data-session-id="' + esc(el.sessionId) + '"><div class="swp-ex-header"><span class="swp-ex-id">' + esc(el.sessionId) + (el.timeWindow ? ' &bull; ' + esc(el.timeWindow) : '') + '</span><span class="swp-status-badge swp-badge-' + esc(el.status) + '">' + bl + '</span></div><h4 class="swp-ex-title" data-action="open-logger" data-session-id="' + esc(el.sessionId) + '">' + esc(el.blockName) + '</h4>' + (el.prescription ? '<p class="swp-ex-presc">' + esc(el.prescription) + '</p>' : '') + (el.calibratedTarget ? '<p class="swp-ex-target"><strong>Target:</strong> ' + esc(el.calibratedTarget) + '</p>' : '') + (cn ? '<p class="swp-ex-logged"><strong>Logged:</strong> ' + esc(cn) + '</p>' : '') + (el.draftText ? '<p class="swp-ex-draft"><strong>Draft:</strong> ' + esc(el.draftText) + '</p>' : '') + '<div class="swp-ex-actions"><button type="button" class="btn btn-primary swp-btn-sm" data-action="open-logger" data-session-id="' + esc(el.sessionId) + '">' + (isSwim ? 'Log Splits' : 'Log Sets') + '</button><button type="button" class="btn btn-nav swp-btn-sm" data-action="open-clarify" data-session-id="' + esc(el.sessionId) + '">? Clarify</button><button type="button" class="btn btn-complete swp-btn-sm" data-action="quick-status" data-status="complete" data-session-id="' + esc(el.sessionId) + '">&#10003; Done</button><button type="button" class="btn btn-skip swp-btn-sm" data-action="quick-status" data-status="skipped" data-session-id="' + esc(el.sessionId) + '">Skip</button>' + (el.status !== "upcoming" ? '<button type="button" class="btn btn-nav swp-btn-sm" data-action="quick-status" data-status="upcoming" data-session-id="' + esc(el.sessionId) + '">Reset</button>' : '') + '</div></article>');
}
listEl.innerHTML = out.join("");
}
Object.assign(Core, {
renderWeekCalendar: renderWeekCalendar, activeSession: activeSession, findEl: findEl,
openSessionDetail: openSessionDetail, closeSessionDetail: closeSessionDetail, renderSessionDetail: renderSessionDetail
});
root.SchaalAppCore = Core;
})(typeof window !== "undefined" ? window : globalThis);
