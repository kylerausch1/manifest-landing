/* Schaal 2027 Workout Cockpit PWA - Modality-Native Swim/Strength/Aerobic/Mobility Drawer UI */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var STATE = Core.STATE, byId = Core.byId, esc = Core.esc, setHidden = Core.setHidden;
var setTxt = Core.setTxt, showPair = Core.showPair, hidePair = Core.hidePair, fmtTenths = Core.fmtTenths, parseTimeTenths = Core.parseTimeTenths;

function hideLegacySteppers() {
  var dr = byId("set-logger-drawer"); if (!dr) return;
  var kA = byId("drawer-target-summary"), kB = byId("input-logger-notes"), kC = byId("swp-multiset-panel");
  ["btn-sets-minus","btn-reps-minus","btn-load-minus","btn-rpe-minus"].forEach(function (id) {
    var cur = byId(id);
    while (cur && cur.parentElement && cur.parentElement !== dr) {
      var p = cur.parentElement;
      if ((kA && p.contains && p.contains(kA)) || (kB && p.contains && p.contains(kB)) || (kC && p.contains && p.contains(kC))) break;
      cur = p;
    }
    if (cur && cur !== dr) setHidden(cur, true);
  });
}

function summarizeDraft(lg) {
  if (lg.mode === "swim") return lg.reps.map(function (r, i) { return "#" + (i+1) + " " + fmtTenths(r.splitTenths) + (r.count > 0 ? " (" + r.count + " " + lg.countUnit + ")" : ""); }).join(", ");
  if (lg.mode === "aerobic") return lg.durationMin + " min" + (lg.watts > 0 ? " @ " + lg.watts + "W" : "") + (lg.hr > 0 ? " (" + lg.hr + " bpm)" : "");
  if (lg.mode === "mobility") return lg.sets.length + "x" + lg.sets[lg.activeIdx].amount + " " + lg.unit;
  return lg.sets.map(function (s, i) { return "S" + (i+1) + ":" + s.reps + (s.weightLb > 0 ? "@" + s.weightLb + "lb" : " BW"); }).join(", ");
}

function saveDraft() {
  var lg = STATE.activeLogger; if (!lg) return;
  var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value;
  var hit = Core.findEl(lg.sessionId);
  if (hit) hit.element.draftText = summarizeDraft(lg);
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.saveExerciseDraft === "function") { try { cfg.saveExerciseDraft(lg.sessionId, Object.assign({}, lg)); } catch (_e) {} }
}

function serializeLoggerNotes(lg) {
  var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value.trim();
  var parts = [], tagObj = Object.assign({ v: 2, userNote: lg.notes || "" }, lg);
  if (lg.mode === "swim") {
    var rs = lg.reps.map(function (r, i) {
      var lbl = (lg.reps.length === 1 && lg.plannedReps > 1) ? ("Avg (" + lg.plannedReps + "x" + lg.distLabel + "): ") : ("#" + (i+1) + " (" + lg.distLabel + "): ");
      return lbl + fmtTenths(r.splitTenths) + (r.count > 0 ? " (" + r.count + " " + lg.countUnit + ")" : "");
    });
    parts.push(rs.join("; "));
    if (lg.reps.length > 1) {
      var sumT = 0; for (var i = 0; i < lg.reps.length; i++) sumT += lg.reps[i].splitTenths;
      parts.push("Avg " + fmtTenths(Math.round(sumT / lg.reps.length)));
    }
    if (lg.hr > 0) parts.push("HR " + lg.hr + " bpm");
    if (lg.rpe) parts.push("RPE " + lg.rpe);
  } else if (lg.mode === "aerobic") {
    parts.push(lg.durationMin + " min");
    if (lg.watts > 0) parts.push(lg.watts + " W");
    if (lg.hr > 0) parts.push("HR " + lg.hr + " bpm");
    if (lg.rpe) parts.push("RPE " + lg.rpe);
  } else if (lg.mode === "mobility") {
    parts.push(lg.sets.map(function (s, i) { return "Set " + (i+1) + ": " + s.amount + " " + lg.unit; }).join("; "));
    if (lg.rpe) parts.push("RPE " + lg.rpe);
  } else {
    parts.push(lg.sets.map(function (s, i) { return "Set " + (i+1) + ": " + s.reps + " reps" + (s.weightLb > 0 ? " @ " + s.weightLb + " lb" : " (BW)"); }).join("; "));
    if (lg.rpe) parts.push("RPE " + lg.rpe);
  }
  if (lg.notes) parts.push(lg.notes);
  return Core.sanitizeNote(parts.join(" | ") + " [pwa:" + JSON.stringify(tagObj) + "]");
}

function syncLoggerDom() {
  var lg = STATE.activeLogger; if (!lg) return;
  var dr = byId("set-logger-drawer");
  if (dr && !byId("swp-multiset-panel")) {
    var sum = byId("drawer-target-summary"), p0 = document.createElement("div");
    p0.id = "swp-multiset-panel"; p0.className = "swp-multiset-panel";
    if (sum && sum.parentNode) sum.parentNode.insertBefore(p0, sum.nextSibling); else dr.appendChild(p0);
  }
  hideLegacySteppers();
  var ni = byId("input-logger-notes"); if (ni && document.activeElement !== ni) ni.value = lg.notes || "";
  var svBtn = byId("btn-logger-save");
  if (svBtn) svBtn.textContent = lg.mode === "swim" ? "\u2713 Save Splits & Complete" : (lg.mode === "aerobic" ? "\u2713 Save Session & Complete" : "\u2713 Save Sets & Complete");

  var pnl = byId("swp-multiset-panel"); if (!pnl) return;
  var rxToggle = lg.longRx ? '<button type="button" class="swp-rx-toggle" data-logger-action="toggle-rx">' + (lg.rxExpanded ? 'Hide full prescription \u25b4' : 'Show full prescription \u25be') + '</button>' : '';
  var sumEl = byId("drawer-target-summary");
  if (sumEl) sumEl.classList.toggle("swp-rx-clamped", Boolean(lg.longRx && !lg.rxExpanded));

  if (lg.mode === "swim") {
    var cur = lg.reps[lg.activeIdx] || lg.reps[0];
    setTxt("val-sets-count", String(lg.reps.length)); setTxt("val-reps-count", lg.distLabel); setTxt("val-load-value", fmtTenths(cur.splitTenths)); setTxt("val-rpe-value", String(lg.rpe));
    var sChips = [[1,"0.1s"],[5,"0.5s"],[10,"1.0s"],[50,"5.0s"]].map(function (c) {
      return '<button type="button" class="swp-step-chip' + (lg.stepTenths === c[0] ? ' active' : '') + '" data-logger-action="set-swim-step" data-step="' + c[0] + '">&plusmn;' + c[1] + '</button>';
    }).join("");
    var badges = '<span class="swp-mod-pill swp-mod-swim">' + esc(lg.plannedReps + " \u00d7 " + lg.distLabel) + '</span>' +
      (lg.cycleBadge ? '<span class="swp-rx-pill">' + esc(lg.cycleBadge) + '</span>' : '') +
      (lg.splitBadge ? '<span class="swp-rx-pill">Target ' + esc(lg.splitBadge) + '</span>' : '');
    var rRows = lg.reps.map(function (r, idx) {
      var lbl = (lg.reps.length === 1 && lg.plannedReps > 1) ? ("Rep 1 (or " + lg.plannedReps + "\u00d7" + lg.distLabel + " Avg)") : ("Rep " + (idx+1) + " (" + lg.distLabel + ")");
      return '<div class="swp-set-row' + (idx === lg.activeIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '"><span class="swp-set-num">' + esc(lbl) + '</span><span class="swp-set-vals"><strong>' + fmtTenths(r.splitTenths) + '</strong>' + (r.count > 0 ? ' &bull; ' + r.count + ' ' + esc(lg.countUnit) : '') + '</span>' + (lg.reps.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') + '</div>';
    }).join("");
    var fillBtn = (lg.plannedReps > 1 && lg.reps.length < lg.plannedReps) ? '<button type="button" class="btn btn-nav swp-fill-reps-btn" data-logger-action="fill-planned-reps">Fill All ' + lg.plannedReps + '</button>' : '';
    pnl.innerHTML = rxToggle +
      '<div class="swp-rx-pills">' + badges + '<button type="button" class="swp-quick-rx-btn" data-logger-action="complete-as-rx">\u2713 Done As Rx (No Splits)</button></div>' +
      '<div class="swp-step-bar"><span class="swp-step-label">Split Step:</span>' + sChips + '</div>' +
      '<div class="swp-set-list">' + rRows + '</div>' +
      '<div class="swp-copy-row"><button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Next Rep (Clone #' + lg.reps.length + ' \u2192 #' + (lg.reps.length + 1) + ')</button>' + fillBtn + '</div>' +
      '<div class="swp-ctrl-grid">' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">SPLIT TIME (Rep #' + (lg.activeIdx+1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-split" data-dir="-1">&minus;</button><input id="swp-direct-split" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + esc(fmtTenths(cur.splitTenths).replace(/s$/,"")) + '" aria-label="Split time"><button type="button" class="swp-step-btn" data-logger-action="step-split" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc(lg.countTitle) + '</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-count" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + (cur.count > 0 ? cur.count : "\u2014") + '</span><button type="button" class="swp-step-btn" data-logger-action="step-count" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">AVG / PEAK HR (BPM)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="-1">&minus;</button><button type="button" class="swp-ctrl-val swp-ctrl-clearable" data-logger-action="clear-hr" title="Tap to clear HR">' + (lg.hr > 0 ? (lg.hr + " bpm") : "\u2014") + '</button><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">EFFORT (RPE 1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
      '</div>';
    return;
  }

  if (lg.mode === "aerobic") {
    pnl.innerHTML = rxToggle +
      '<div class="swp-ctrl-grid">' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">DURATION (MIN)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-dur" data-dir="-5">&minus;</button><span class="swp-ctrl-val">' + lg.durationMin + 'm</span><button type="button" class="swp-step-btn" data-logger-action="step-dur" data-dir="5">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">AVG POWER (WATTS)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-watts" data-dir="-5">&minus;</button><input id="swp-direct-watts" class="swp-ctrl-input" type="text" inputmode="numeric" value="' + (lg.watts > 0 ? lg.watts : "") + '" placeholder="\u2014"><button type="button" class="swp-step-btn" data-logger-action="step-watts" data-dir="5">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">AVG HR (BPM)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="-1">&minus;</button><button type="button" class="swp-ctrl-val swp-ctrl-clearable" data-logger-action="clear-hr">' + (lg.hr > 0 ? (lg.hr + " bpm") : "\u2014") + '</button><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">EFFORT (RPE 1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
      '</div>';
    return;
  }

  if (lg.mode === "mobility") {
    var curM = lg.sets[lg.activeIdx] || lg.sets[0];
    var mRows = lg.sets.map(function (s, idx) {
      return '<div class="swp-set-row' + (idx === lg.activeIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '"><span class="swp-set-num">Set ' + (idx+1) + '</span><span class="swp-set-vals"><strong>' + s.amount + '</strong> ' + esc(lg.unit) + '</span>' + (lg.sets.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') + '</div>';
    }).join("");
    pnl.innerHTML = rxToggle + '<div class="swp-set-list">' + mRows + '</div>' +
      '<button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Same next set (Clone Set ' + lg.sets.length + ')</button>' +
      '<div class="swp-ctrl-grid">' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc(lg.unit.toUpperCase()) + ' (Set #' + (lg.activeIdx+1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-mob" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + curM.amount + '</span><button type="button" class="swp-step-btn" data-logger-action="step-mob" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">FEEL / RPE (1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
      '</div>';
    return;
  }

  var curS = lg.sets[lg.activeIdx] || lg.sets[0];
  setTxt("val-sets-count", String(lg.sets.length)); setTxt("val-reps-count", String(curS.reps)); setTxt("val-load-value", curS.weightLb + " lb"); setTxt("val-rpe-value", String(lg.rpe));
  var wChips = [0.5, 1, 2.5, 5].map(function (c) { return '<button type="button" class="swp-step-chip' + (lg.weightStepLb === c ? ' active' : '') + '" data-logger-action="set-wt-step" data-step="' + c + '">&plusmn;' + c + ' lb</button>'; }).join("");
  var sRows = lg.sets.map(function (s, idx) {
    return '<div class="swp-set-row' + (idx === lg.activeIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '"><span class="swp-set-num">Set ' + (idx+1) + '</span><span class="swp-set-vals"><strong>' + s.reps + '</strong> reps &times; <strong>' + (s.weightLb > 0 ? (s.weightLb + " lb") : "BW") + '</strong></span>' + (lg.sets.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') + '</div>';
  }).join("");
  pnl.innerHTML = rxToggle +
    '<div class="swp-step-bar"><span class="swp-step-label">Load Step:</span>' + wChips + '</div>' +
    '<div class="swp-set-list">' + sRows + '</div>' +
    '<button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Same next set (Clone Set ' + lg.sets.length + ')</button>' +
    '<div class="swp-ctrl-grid">' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">REPS (Set #' + (lg.activeIdx+1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + curS.reps + '</span><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="1">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">LOAD (LB)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="-1">&minus;</button><input id="swp-direct-load" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + curS.weightLb + '" aria-label="Load lb"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="1">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">COMPLETED SETS</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="remove-last-set">&minus;</button><span class="swp-ctrl-val">' + lg.sets.length + '</span><button type="button" class="swp-step-btn" data-logger-action="same-next-set">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">EFFORT (RPE 1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
    '</div>';
}

function buildInitialState(session, el) {
  var mode = Core.detectLoggerMode(session, el), rx = [el.prescription, el.calibratedTarget].filter(Boolean).join(" | ");
  var base = { sessionId: el.sessionId, mode: mode, activeIdx: 0, notes: "", longRx: rx.length > 135, rxExpanded: false };
  if (mode === "swim") {
    var sw = Core.parseSwimSpec(el);
    return Object.assign(base, { plannedReps: sw.plannedReps, distLabel: sw.distLabel, cycleBadge: sw.cycleBadge, splitBadge: sw.splitBadge, stepTenths: sw.stepTenths, countUnit: sw.countUnit, countTitle: sw.countTitle, hr: sw.hr, rpe: sw.rpe, reps: [{ splitTenths: sw.splitTenths, count: sw.countVal }] });
  }
  if (mode === "aerobic") { var ae = Core.parseAerobicSpec(el); return Object.assign(base, { durationMin: ae.durationMin, watts: ae.watts, hr: ae.hr, rpe: ae.rpe }); }
  if (mode === "mobility") { var mb = Core.parseMobilitySpec(el); return Object.assign(base, { unit: mb.unit, mobStep: mb.step, rpe: mb.rpe, sets: [{ amount: mb.amount }] }); }
  var st = Core.parseStrengthSpec(el);
  return Object.assign(base, { repStep: st.repStep, weightStepLb: st.weightStepLb, rpe: st.rpe, sets: [{ reps: st.repsDefault, weightLb: st.weightDefaultLb }] });
}

function openLogger(sid) {
  var hit = Core.findEl(sid); if (!hit) return;
  Core.closeAllOverlays();
  var el = hit.element, rx = [el.prescription, el.calibratedTarget].filter(Boolean).join(" | ");
  setTxt("drawer-block-label", el.sessionId + (el.timeWindow ? " \u2022 " + el.timeWindow : ""));
  setTxt("drawer-exercise-title", el.blockName);
  setTxt("drawer-target-summary", rx);
  var st = buildInitialState(hit.session, el);
  var m = String(el.actualNotes || "").match(/\[pwa:(\{[\s\S]*\})\]\s*$/);
  if (m) {
    try {
      var emb = JSON.parse(m[1]);
      if (emb && emb.mode === st.mode) {
        if (st.mode === "swim" && Array.isArray(emb.reps) && emb.reps.length) { st.reps = emb.reps; st.activeIdx = st.reps.length - 1; st.hr = emb.hr || st.hr; }
        else if (Array.isArray(emb.sets) && emb.sets.length) { st.sets = emb.sets; st.activeIdx = st.sets.length - 1; }
        else if (st.mode === "aerobic") { st.durationMin = emb.durationMin || st.durationMin; st.watts = emb.watts || 0; st.hr = emb.hr || st.hr; }
        if (emb.rpe) st.rpe = Number(emb.rpe);
        st.notes = emb.userNote || "";
      }
    } catch (_e) {}
  } else if (el.actualNotes) st.notes = String(el.actualNotes).replace(/\s*\[pwa:\{[\s\S]*\}\]\s*$/, "").trim();

  var ni = byId("input-logger-notes");
  if (ni) ni.placeholder = st.mode === "swim" ? "Pool feel, breakout cues, pacing, or turn notes..." : "Feel, tempo cues, or adjustments...";
  STATE.activeLogger = st; syncLoggerDom(); showPair("set-logger-drawer", "set-logger-backdrop");
  var dr = byId("set-logger-drawer"); if (dr) dr.scrollTop = 0;

  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.getExerciseDraft === "function") {
    Promise.resolve(cfg.getExerciseDraft(el.sessionId)).then(function (r) {
      var d = r && (r.draft || r);
      if (d && d.mode === st.mode && STATE.activeLogger && STATE.activeLogger.sessionId === el.sessionId) {
        if (st.mode === "swim" && Array.isArray(d.reps) && d.reps.length) { st.reps = d.reps; st.activeIdx = Math.min(Number(d.activeIdx)||0, d.reps.length - 1); st.stepTenths = d.stepTenths || st.stepTenths; st.hr = d.hr != null ? d.hr : st.hr; }
        else if (Array.isArray(d.sets) && d.sets.length) { st.sets = d.sets; st.activeIdx = Math.min(Number(d.activeIdx)||0, d.sets.length - 1); if (d.weightStepLb) st.weightStepLb = d.weightStepLb; }
        else if (st.mode === "aerobic") { st.durationMin = d.durationMin || st.durationMin; st.watts = d.watts || 0; st.hr = d.hr || 0; }
        if (d.rpe) st.rpe = Number(d.rpe);
        if (d.notes != null) st.notes = d.notes;
        syncLoggerDom();
      }
    }).catch(function () {});
  }
}

function closeLogger() { saveDraft(); STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop"); if (STATE.activeSessionKey) Core.renderSessionDetail(); }

function cloneNextSet() {
  var lg = STATE.activeLogger; if (!lg) return;
  if (lg.mode === "swim") {
    var pr = lg.reps[lg.reps.length - 1]; lg.reps.push({ splitTenths: pr.splitTenths, count: pr.count }); lg.activeIdx = lg.reps.length - 1;
  } else if (lg.sets && lg.sets.length) {
    lg.sets.push(Object.assign({}, lg.sets[lg.sets.length - 1])); lg.activeIdx = lg.sets.length - 1;
  }
  saveDraft(); syncLoggerDom();
}

function handleLoggerAction(la, btn, ev) {
  var lg = STATE.activeLogger; if (!lg) return;
  var dir = Number(btn.getAttribute("data-dir") || 1);
  if (la === "toggle-rx") { lg.rxExpanded = !lg.rxExpanded; syncLoggerDom(); return; }
  if (la === "complete-as-rx") {
    var ni = byId("input-logger-notes"), nv = ni ? ni.value.trim() : "", sid = lg.sessionId;
    STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
    Core.applyStatus(sid, "complete", Core.sanitizeNote("Completed as prescribed" + (lg.rpe ? " | RPE " + lg.rpe : "") + (nv ? " | " + nv : "")), true);
    return;
  }
  if (la === "same-next-set") { cloneNextSet(); return; }
  if (la === "remove-last-set") {
    var a0 = lg.mode === "swim" ? lg.reps : lg.sets;
    if (a0 && a0.length > 1) { a0.pop(); lg.activeIdx = Math.min(lg.activeIdx, a0.length - 1); saveDraft(); syncLoggerDom(); }
    return;
  }
  if (la === "fill-planned-reps" && lg.mode === "swim") {
    var br = lg.reps[lg.activeIdx] || lg.reps[0];
    while (lg.reps.length < lg.plannedReps) lg.reps.push({ splitTenths: br.splitTenths, count: br.count });
    lg.activeIdx = lg.reps.length - 1; saveDraft(); syncLoggerDom(); return;
  }
  if (la === "select-set") { lg.activeIdx = Number(btn.getAttribute("data-idx")) || 0; syncLoggerDom(); return; }
  if (la === "remove-set") {
    if (ev) ev.stopPropagation();
    var ar = lg.mode === "swim" ? lg.reps : lg.sets;
    if (ar && ar.length > 1) { ar.splice(Number(btn.getAttribute("data-idx")), 1); lg.activeIdx = Math.min(lg.activeIdx, ar.length - 1); saveDraft(); syncLoggerDom(); }
    return;
  }
  if (la === "set-swim-step") { lg.stepTenths = Number(btn.getAttribute("data-step")) || 1; saveDraft(); syncLoggerDom(); return; }
  if (la === "set-wt-step") { lg.weightStepLb = Number(btn.getAttribute("data-step")) || 0.5; saveDraft(); syncLoggerDom(); return; }
  if (la === "step-split" && lg.mode === "swim") lg.reps[lg.activeIdx].splitTenths = Math.max(10, lg.reps[lg.activeIdx].splitTenths + dir * lg.stepTenths);
  else if (la === "step-count" && lg.mode === "swim") {
    var rc = lg.reps[lg.activeIdx]; rc.count = rc.count <= 0 ? (dir > 0 ? (lg.countUnit === "UDK" ? 6 : 12) : 0) : Math.max(0, rc.count + dir);
  } else if (la === "step-hr") lg.hr = lg.hr <= 0 ? (dir > 0 ? 145 : 0) : Math.max(0, Math.min(220, lg.hr + dir));
  else if (la === "clear-hr") lg.hr = 0;
  else if (la === "step-rpe") lg.rpe = Math.min(10, Math.max(1, Math.round((lg.rpe + dir * 0.5) * 10) / 10));
  else if (la === "step-reps" && lg.sets) lg.sets[lg.activeIdx].reps = Math.max(1, lg.sets[lg.activeIdx].reps + dir * (lg.repStep || 1));
  else if (la === "step-load" && lg.sets) lg.sets[lg.activeIdx].weightLb = Math.max(0, Math.round((lg.sets[lg.activeIdx].weightLb + dir * lg.weightStepLb) * 100) / 100);
  else if (la === "step-dur") lg.durationMin = Math.max(5, lg.durationMin + dir);
  else if (la === "step-watts") lg.watts = Math.max(0, (lg.watts || 150) + dir);
  else if (la === "step-mob" && lg.sets) lg.sets[lg.activeIdx].amount = Math.max(1, lg.sets[lg.activeIdx].amount + dir * (lg.mobStep || 5));
  saveDraft(); syncLoggerDom();
}

function handleLoggerInputChange(target) {
  var lg = STATE.activeLogger; if (!lg || !target) return;
  if (target.id === "swp-direct-split" && lg.mode === "swim") {
    var t = parseTimeTenths(target.value);
    if (t >= 10) { lg.reps[lg.activeIdx].splitTenths = t; saveDraft(); syncLoggerDom(); }
  } else if (target.id === "swp-direct-load" && lg.sets) {
    var w = parseFloat(target.value);
    if (!isNaN(w) && w >= 0) { lg.sets[lg.activeIdx].weightLb = Math.round(w * 100) / 100; saveDraft(); syncLoggerDom(); }
  } else if (target.id === "swp-direct-watts" && lg.mode === "aerobic") {
    var wt = parseInt(target.value, 10);
    lg.watts = (!isNaN(wt) && wt > 0) ? wt : 0; saveDraft(); syncLoggerDom();
  }
}

Object.assign(Core, {
  saveDraft: saveDraft, serializeLoggerNotes: serializeLoggerNotes, syncLoggerDom: syncLoggerDom,
  openLogger: openLogger, closeLogger: closeLogger, cloneNextSet: cloneNextSet,
  handleLoggerAction: handleLoggerAction, handleLoggerInputChange: handleLoggerInputChange
});
})(typeof window !== "undefined" ? window : globalThis);
