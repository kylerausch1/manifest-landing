/* Schaal 2027 Workout Cockpit PWA - Per-Rep Swim & Multi-Exercise Drawer UI Controller */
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

function markDirty() {
  if (STATE.activeLogger) STATE.activeLogger.isDirty = true;
}

function saveDraft() {
  var lg = STATE.activeLogger;
  if (!lg || !lg.isDirty) return;
  var ni = byId("input-logger-notes"); if (ni) lg.notes = ni.value;
  var hit = Core.findEl(lg.sessionId);
  if (hit) {
    hit.element.draftText = Core.summarizeLoggerState(lg);
    hit.element.draftState = JSON.parse(JSON.stringify(lg));
  }
  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.saveExerciseDraft === "function") { try { cfg.saveExerciseDraft(lg.sessionId, Object.assign({}, lg)); } catch (_e) {} }
}

function serializeLoggerBundle(lg) {
  var ni = byId("input-logger-notes");
  var noteVal = ni ? ni.value.trim() : (lg.notes || "");
  lg.notes = noteVal;
  return Core.serializeStateBundle(lg, noteVal);
}

function serializeLoggerNotes(lg) {
  return serializeLoggerBundle(lg).actualNotes;
}

function syncLoggerDom(revealActiveRow) {
  var lg = STATE.activeLogger; if (!lg) return;
  var dr = byId("set-logger-drawer");
  var prevDrawerScroll = dr ? dr.scrollTop : null;
  var oldList = dr && dr.querySelector ? dr.querySelector(".swp-set-list") : null;
  var prevListScroll = oldList ? oldList.scrollTop : 0;

  if (dr && !byId("swp-multiset-panel")) {
    var sum = byId("drawer-target-summary"), p0 = document.createElement("div");
    p0.id = "swp-multiset-panel"; p0.className = "swp-multiset-panel";
    if (sum && sum.parentNode) sum.parentNode.insertBefore(p0, sum.nextSibling); else dr.appendChild(p0);
  }
  hideLegacySteppers();
  var ni = byId("input-logger-notes"); if (ni && document.activeElement !== ni) ni.value = lg.notes || "";
  var svBtn = byId("btn-logger-save");
  if (svBtn) {
    var detCount = Core.getDetailedItems ? Core.getDetailedItems(lg).length : 1;
    svBtn.textContent = lg.mode === "swim" ? "\u2713 Save to Sheet & Complete" : (lg.mode === "aerobic" ? "\u2713 Save to Sheet & Complete" : (detCount > 1 ? ("\u2713 Save All " + detCount + " to Sheet") : "\u2713 Save Sets to Sheet"));
  }

  var pnl = byId("swp-multiset-panel"); if (!pnl) return;
  var rxToggle = lg.longRx ? '<button type="button" class="swp-rx-toggle" data-logger-action="toggle-rx">' + (lg.rxExpanded ? 'Hide full row prescription \u25b4' : 'Show full row prescription \u25be') + '</button>' : '';
  var sumEl = byId("drawer-target-summary");
  if (sumEl) sumEl.classList.toggle("swp-rx-clamped", Boolean(lg.longRx && !lg.rxExpanded));

  if (lg.mode === "swim") {
    lg.reps = Core.normalizeSwimReps(lg.reps, lg.hr, lg.countUnit);
    lg.activeIdx = Math.max(0, Math.min(Number(lg.activeIdx) || 0, lg.reps.length - 1));
    var cur = lg.reps[lg.activeIdx] || lg.reps[0];
    var sUnit = lg.strokeUnit || "str/25y", sTitle = lg.strokeTitle || ("STROKES / LEN (" + sUnit + ")");
    var sChips = [[1,"0.1s"],[5,"0.5s"],[10,"1.0s"],[50,"5.0s"]].map(function (c) {
      return '<button type="button" class="swp-step-chip' + (lg.stepTenths === c[0] ? ' active' : '') + '" data-logger-action="set-swim-step" data-step="' + c[0] + '">&plusmn;' + c[1] + '</button>';
    }).join("");
    var swimSub = [lg.plannedReps + " \u00d7 " + lg.distLabel, lg.cycleBadge, lg.splitBadge ? ("Target " + lg.splitBadge) : ""].filter(Boolean).join(" \u2022 ");
    var doneRxBtn = '<button type="button" class="swp-quick-rx-btn" data-logger-action="complete-as-rx">\u2713 Done As Rx</button>';

    var rRows = lg.reps.map(function (r, idx) {
      var lbl = (lg.reps.length === 1 && lg.plannedReps > 1) ? ("Rep 1 (or " + lg.plannedReps + "\u00d7" + lg.distLabel + " Avg)") : ("Rep #" + (idx + 1) + " (" + lg.distLabel + ")");
      var badges = [];
      if (r.strokes) badges.push(esc(r.strokes + " " + sUnit));
      if (r.hr > 0) badges.push(esc(r.hr + " bpm"));
      if (r.udk > 0) badges.push(esc(r.udk + " UDK"));
      var sumHtml = '<strong>' + fmtTenths(r.splitTenths) + '</strong>' + (badges.length ? (' <span class="swp-rep-sub">&bull; ' + badges.join(' &bull; ') + '</span>') : '');
      return '<div class="swp-set-row' + (idx === lg.activeIdx ? ' active' : '') + '" data-rep-row="' + idx + '" data-logger-action="select-set" data-idx="' + idx + '">' +
        '<span class="swp-set-num">' + esc(lbl) + '</span>' +
        '<span class="swp-set-vals">' + sumHtml + '</span>' +
        (lg.reps.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '" aria-label="Remove rep">&times;</button>' : '') +
      '</div>';
    }).join("");

    var fillBtn = (lg.plannedReps > 1 && lg.reps.length < lg.plannedReps) ? '<button type="button" class="btn btn-nav swp-fill-reps-btn" data-logger-action="fill-planned-reps">Fill All ' + lg.plannedReps + '</button>' : '';
    pnl.innerHTML = rxToggle +
      Core.renderFocusBanner("NOW LOGGING \u2022 SWIM SET", lg.blockTitle || "Swim Block", swimSub, doneRxBtn) +
      '<div class="swp-rep-list-hdr"><span>LOGGED REPS (' + lg.reps.length + ' OF ' + lg.plannedReps + ' PLANNED)</span><span>TAP ANY REP TO EDIT</span></div>' +
      '<div class="swp-set-list swp-set-list-expanded">' + rRows + '</div>' +
      '<div class="swp-copy-row"><button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Next Rep (Clone #' + lg.reps.length + ' \u2192 #' + (lg.reps.length + 1) + ')</button>' + fillBtn + '</div>' +
      '<div class="swp-rep-editor-card">' +
        '<div class="swp-rep-editor-hdr">EDITING REP #' + (lg.activeIdx + 1) + ' (' + esc(lg.distLabel) + ') \u2014 SAVED PER REP</div>' +
        '<div class="swp-step-bar"><span class="swp-step-label">Split Step:</span>' + sChips + '</div>' +
        '<div class="swp-ctrl-grid">' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">SPLIT TIME (Rep #' + (lg.activeIdx + 1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-split" data-dir="-1">&minus;</button><input id="swp-direct-split" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + esc(fmtTenths(cur.splitTenths).replace(/s$/,"")) + '" aria-label="Rep split time"><button type="button" class="swp-step-btn" data-logger-action="step-split" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc(sTitle) + '</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-strokes" data-dir="-1">&minus;</button><input id="swp-direct-strokes" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + esc(cur.strokes) + '" placeholder="\u2014" aria-label="Strokes per length"><button type="button" class="swp-step-btn" data-logger-action="step-strokes" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">REP #' + (lg.activeIdx + 1) + ' HR (BPM)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rep-hr" data-dir="-1">&minus;</button><input id="swp-direct-hr" class="swp-ctrl-input" type="text" inputmode="numeric" value="' + (cur.hr > 0 ? cur.hr : "") + '" placeholder="\u2014" aria-label="Rep heart rate bpm"><button type="button" class="swp-step-btn" data-logger-action="step-rep-hr" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">UDK / WALL (Rep #' + (lg.activeIdx + 1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-udk" data-dir="-1">&minus;</button><input id="swp-direct-udk" class="swp-ctrl-input" type="text" inputmode="numeric" value="' + (cur.udk > 0 ? cur.udk : "") + '" placeholder="\u2014" aria-label="UDK kicks per wall"><button type="button" class="swp-step-btn" data-logger-action="step-udk" data-dir="1">+</button></div></div>' +
        '</div>' +
      '</div>' +
      '<div class="swp-set-rpe-bar"><span class="swp-ctrl-lbl" style="margin:0">SET OVERALL RPE (ALL REPS, 1\u201310)</span><div class="swp-ctrl-row" style="width:150px"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>';
  } else if (lg.mode === "aerobic") {
    pnl.innerHTML = rxToggle +
      Core.renderFocusBanner("NOW LOGGING \u2022 AEROBIC CONDITIONING", lg.blockTitle || "Aerobic Session", "Prescribed: " + lg.durationMin + " min" + (lg.watts > 0 ? (" @ ~" + lg.watts + " W") : ""), "") +
      '<div class="swp-ctrl-grid">' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">DURATION (MIN)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-dur" data-dir="-5">&minus;</button><span class="swp-ctrl-val">' + lg.durationMin + 'm</span><button type="button" class="swp-step-btn" data-logger-action="step-dur" data-dir="5">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">AVG POWER (WATTS)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-watts" data-dir="-5">&minus;</button><input id="swp-direct-watts" class="swp-ctrl-input" type="text" inputmode="numeric" value="' + (lg.watts > 0 ? lg.watts : "") + '" placeholder="\u2014"><button type="button" class="swp-step-btn" data-logger-action="step-watts" data-dir="5">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">AVG HR (BPM)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="-1">&minus;</button><button type="button" class="swp-ctrl-val swp-ctrl-clearable" data-logger-action="clear-hr">' + (lg.hr > 0 ? (lg.hr + " bpm") : "\u2014") + '</button><button type="button" class="swp-step-btn" data-logger-action="step-hr" data-dir="1">+</button></div></div>' +
        '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">EFFORT (RPE 1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
      '</div>';
  } else {
    pnl.innerHTML = Core.renderMultiExercisePanel(lg, rxToggle);
  }

  var newList = dr && dr.querySelector ? dr.querySelector(".swp-set-list") : null;
  if (newList && prevListScroll > 0) newList.scrollTop = prevListScroll;
  if (dr && prevDrawerScroll != null) dr.scrollTop = prevDrawerScroll;
  if (revealActiveRow && dr && dr.querySelector) {
    var activeRow = dr.querySelector(".swp-set-row.active");
    if (activeRow && typeof activeRow.scrollIntoView === "function") {
      try { activeRow.scrollIntoView({ block: "nearest" }); } catch (_e) {}
    }
  }
}

function buildInitialState(session, el) {
  var mode = Core.detectLoggerMode(session, el), rx = [el.prescription, el.calibratedTarget].filter(Boolean).join(" | ");
  var base = { sessionId: el.sessionId, blockTitle: el.blockName || "Workout Block", mode: mode, activeIdx: 0, notes: "", isDirty: false, longRx: rx.length > 135, rxExpanded: false };
  if (mode === "swim") {
    var sw = Core.parseSwimSpec(el);
    return Object.assign(base, {
      plannedReps: sw.plannedReps, distLabel: sw.distLabel, isFly: sw.isFly, cycleBadge: sw.cycleBadge, splitBadge: sw.splitBadge,
      stepTenths: sw.stepTenths, strokeUnit: sw.strokeUnit, strokeTitle: sw.strokeTitle, defaultStrokeSeed: sw.defaultStrokeSeed,
      rpe: sw.rpe,
      reps: [{ splitTenths: sw.splitTenths, strokes: sw.strokesVal, hr: sw.hr, udk: sw.udkVal }]
    });
  }
  if (mode === "aerobic") {
    var ae = Core.parseAerobicSpec(el);
    return Object.assign(base, { durationMin: ae.durationMin, watts: ae.watts, hr: ae.hr, rpe: ae.rpe });
  }
  var stSpec = Core.parseStrengthSpec(el);
  var multi = Core.buildMultiExerciseState(session, el, stSpec.rpe);
  if (Core.enrichFromCalibratedTarget) Core.enrichFromCalibratedTarget(multi, el.calibratedTarget);
  return Object.assign(base, { mode: "multi_ex" }, multi);
}

function restoreSavedSubItems(targetState, saved) {
  if (!saved || typeof saved !== "object") return false;
  if (Array.isArray(saved.subItems) && saved.subItems.length === targetState.subItems.length) {
    for (var i = 0; i < targetState.subItems.length; i++) {
      var src = saved.subItems[i];
      if (src && Array.isArray(src.sets) && src.sets.length) targetState.subItems[i].sets = src.sets;
      if (src && src.status) targetState.subItems[i].status = src.status;
      if (src && src.weightStepLb) targetState.subItems[i].weightStepLb = Number(src.weightStepLb) || targetState.subItems[i].weightStepLb;
      if (src && src.expandedLog) targetState.subItems[i].expandedLog = true;
      if (src && src.activeSetIdx != null) targetState.subItems[i].activeSetIdx = Number(src.activeSetIdx) || 0;
    }
    if (saved.activeExIdx != null) targetState.activeExIdx = Math.min(Number(saved.activeExIdx) || 0, targetState.subItems.length - 1);
    if (saved.rpe) targetState.rpe = Number(saved.rpe);
    return true;
  }
  if (Array.isArray(saved.sets) && saved.sets.length && targetState.subItems.length === 1) {
    targetState.subItems[0].sets = saved.sets.map(function (s) {
      return { reps: Number(s.reps || s.amount) || targetState.subItems[0].repsDefault, weightLb: Number(s.weightLb || 0) };
    });
    targetState.subItems[0].activeSetIdx = targetState.subItems[0].sets.length - 1;
    if (saved.rpe) targetState.rpe = Number(saved.rpe);
    return true;
  }
  return false;
}

function extractSavedElementStateJson(el) {
  var colK = el.pwaStateJson || (el.raw && (el.raw.pwaStateJson || el.raw.pwa_state_json)) || "";
  if (colK && String(colK).trim()) return String(colK).trim();
  var m = String(el.actualNotes || "").match(/\[pwa:(\{[\s\S]*\})\]\s*$/);
  return m ? m[1] : "";
}

function openLogger(sid) {
  var hit = Core.findEl(sid); if (!hit) return;
  Core.closeAllOverlays();
  var el = hit.element, rx = [el.prescription, el.calibratedTarget].filter(Boolean).join(" | ");
  setTxt("drawer-block-label", el.sessionId + (el.timeWindow ? " \u2022 " + el.timeWindow : ""));
  setTxt("drawer-exercise-title", el.blockName);
  setTxt("drawer-target-summary", rx);
  var st = buildInitialState(hit.session, el);
  var rawStateJson = extractSavedElementStateJson(el);
  if (rawStateJson) {
    try {
      var emb = JSON.parse(rawStateJson);
      if (emb && typeof emb === "object") {
        if (st.mode === "swim" && Array.isArray(emb.reps) && emb.reps.length) {
          st.reps = Core.normalizeSwimReps(emb.reps, emb.hr, emb.countUnit);
          st.activeIdx = st.reps.length - 1;
          if (emb.rpe) st.rpe = Number(emb.rpe);
        } else if (st.mode === "aerobic" && (emb.mode === "aerobic" || emb.durationMin != null || emb.hr != null)) {
          if (emb.durationMin != null) st.durationMin = Number(emb.durationMin) || st.durationMin;
          if (emb.watts != null) st.watts = Number(emb.watts) || 0;
          if (emb.hr != null) st.hr = Number(emb.hr) || 0;
          if (emb.rpe) st.rpe = Number(emb.rpe);
        } else if (st.mode === "multi_ex") {
          restoreSavedSubItems(st, emb);
        }
        st.notes = emb.userNote != null ? String(emb.userNote) : "";
      }
    } catch (_e) {}
  } else if (el.actualNotes) {
    var mNote = String(el.actualNotes).match(/(?:^|\|\s*|\.\s*)Note:\s*([\s\S]+)$/i);
    if (mNote) st.notes = mNote[1].trim();
  }

  var ni = byId("input-logger-notes");
  if (ni) ni.placeholder = st.mode === "swim" ? "Pool feel, breakout cues, pacing, or turn notes..." : "Optional row notes, feel, or adjustments...";
  var dr = byId("set-logger-drawer"); if (dr) dr.scrollTop = 0;
  STATE.activeLogger = st; syncLoggerDom(false); showPair("set-logger-drawer", "set-logger-backdrop");

  var cfg = root.SchaalConfigAndIDB;
  if (cfg && typeof cfg.getExerciseDraft === "function") {
    Promise.resolve(cfg.getExerciseDraft(el.sessionId)).then(function (r) {
      var d = r && (r.draft || r);
      if (!d) return;
      if (d.isDirty !== true) {
        if (typeof cfg.deleteExerciseDraft === "function") { try { cfg.deleteExerciseDraft(el.sessionId); } catch (_e2) {} }
        return;
      }
      if (STATE.activeLogger && STATE.activeLogger.sessionId === el.sessionId) {
        var ok = false;
        if (st.mode === "swim" && d.mode === "swim" && Array.isArray(d.reps) && d.reps.length) {
          st.reps = Core.normalizeSwimReps(d.reps, d.hr, d.countUnit);
          st.activeIdx = Math.min(Number(d.activeIdx != null ? d.activeIdx : (st.reps.length - 1)), st.reps.length - 1);
          st.stepTenths = d.stepTenths || st.stepTenths;
          ok = true;
        } else if (st.mode === "aerobic" && d.mode === "aerobic") {
          st.durationMin = d.durationMin || st.durationMin; st.watts = d.watts || 0; st.hr = d.hr || 0; ok = true;
        } else if (st.mode === "multi_ex") ok = restoreSavedSubItems(st, d);
        if (ok) {
          st.isDirty = true;
          if (d.rpe) st.rpe = Number(d.rpe);
          if (d.notes != null) st.notes = d.notes;
          syncLoggerDom(true);
        }
      }
    }).catch(function () {});
  }
}

function closeLogger() {
  if (STATE.activeLogger && STATE.activeLogger.isDirty) saveDraft();
  STATE.activeLogger = null;
  hidePair("set-logger-drawer", "set-logger-backdrop");
  if (STATE.activeSessionKey) Core.renderSessionDetail();
}

function cloneNextSet() {
  var lg = STATE.activeLogger; if (!lg) return;
  markDirty();
  if (lg.mode === "swim") {
    var pr = lg.reps[lg.reps.length - 1];
    lg.reps.push({ splitTenths: pr.splitTenths, strokes: pr.strokes, hr: pr.hr, udk: pr.udk });
    lg.activeIdx = lg.reps.length - 1;
  } else {
    var ex = Core.getActiveSubItem(lg);
    if (ex && ex.sets && ex.sets.length) {
      ex.sets.push(Object.assign({}, ex.sets[ex.sets.length - 1]));
      ex.activeSetIdx = ex.sets.length - 1;
    }
  }
  saveDraft(); syncLoggerDom(true);
}

function handleLoggerAction(la, btn, ev) {
  var lg = STATE.activeLogger; if (!lg) return;
  var dir = Number(btn.getAttribute("data-dir") || 1), getAct = Core.getActiveSubItem;
  if (la === "toggle-rx") { lg.rxExpanded = !lg.rxExpanded; syncLoggerDom(false); return; }
  if (la === "complete-as-rx") {
    var ni = byId("input-logger-notes"), nv = ni ? ni.value.trim() : "", sid = lg.sessionId;
    STATE.activeLogger = null; hidePair("set-logger-drawer", "set-logger-backdrop");
    Core.applyStatus(sid, "complete", Core.sanitizeNote("Completed as prescribed" + (lg.rpe ? " | RPE " + lg.rpe : "") + (nv ? " | Note: " + nv : "")), true, "");
    return;
  }
  if (la === "select-ex") { lg.activeExIdx = Number(btn.getAttribute("data-ex-idx")) || 0; syncLoggerDom(false); return; }
  if (la === "select-set") {
    var sIdx = Number(btn.getAttribute("data-idx")) || 0;
    if (lg.mode === "swim") lg.activeIdx = sIdx;
    else { var sx = getAct(lg); if (sx) sx.activeSetIdx = sIdx; }
    syncLoggerDom(false); return;
  }

  markDirty();
  if (la === "toggle-prep") {
    var pIt = lg.subItems && lg.subItems[Number(btn.getAttribute("data-ex-idx")) || 0];
    if (pIt) { pIt.status = pIt.status === "skipped" ? "complete" : "skipped"; saveDraft(); syncLoggerDom(false); }
    return;
  }
  if (la === "expand-prep") {
    var eIdx = Number(btn.getAttribute("data-ex-idx")) || 0;
    if (lg.subItems && lg.subItems[eIdx]) { lg.subItems[eIdx].expandedLog = true; lg.activeExIdx = eIdx; saveDraft(); syncLoggerDom(false); }
    return;
  }
  if (la === "toggle-ex-skip") {
    var cEx = getAct(lg);
    if (cEx) { cEx.status = cEx.status === "skipped" ? "complete" : "skipped"; saveDraft(); syncLoggerDom(false); }
    return;
  }
  if (la === "same-next-set") { cloneNextSet(); return; }
  if (la === "fill-target-sets") {
    var fEx = getAct(lg);
    if (fEx && fEx.sets && fEx.sets.length) {
      var tpl = fEx.sets[fEx.activeSetIdx] || fEx.sets[fEx.sets.length - 1];
      while (fEx.sets.length < fEx.targetSets) fEx.sets.push({ reps: tpl.reps, weightLb: tpl.weightLb });
      fEx.activeSetIdx = fEx.sets.length - 1; saveDraft(); syncLoggerDom(true);
    }
    return;
  }
  if (la === "remove-last-set") {
    if (lg.mode === "swim") { if (lg.reps.length > 1) { lg.reps.pop(); lg.activeIdx = Math.min(lg.activeIdx, lg.reps.length - 1); } }
    else { var rEx = getAct(lg); if (rEx && rEx.sets.length > 1) { rEx.sets.pop(); rEx.activeSetIdx = Math.min(rEx.activeSetIdx, rEx.sets.length - 1); } }
    saveDraft(); syncLoggerDom(false); return;
  }
  if (la === "fill-planned-reps" && lg.mode === "swim") {
    var br = lg.reps[lg.activeIdx] || lg.reps[0];
    while (lg.reps.length < lg.plannedReps) lg.reps.push({ splitTenths: br.splitTenths, strokes: br.strokes, hr: br.hr, udk: br.udk });
    lg.activeIdx = lg.reps.length - 1; saveDraft(); syncLoggerDom(true); return;
  }
  if (la === "remove-set") {
    if (ev) ev.stopPropagation();
    var dIdx = Number(btn.getAttribute("data-idx")) || 0;
    if (lg.mode === "swim" && lg.reps.length > 1) { lg.reps.splice(dIdx, 1); lg.activeIdx = Math.min(lg.activeIdx, lg.reps.length - 1); }
    else { var dx = getAct(lg); if (dx && dx.sets.length > 1) { dx.sets.splice(dIdx, 1); dx.activeSetIdx = Math.min(dx.activeSetIdx, dx.sets.length - 1); } }
    saveDraft(); syncLoggerDom(false); return;
  }
  if (la === "set-swim-step") { lg.stepTenths = Number(btn.getAttribute("data-step")) || 1; saveDraft(); syncLoggerDom(false); return; }
  if (la === "set-wt-step") { var wx = getAct(lg); if (wx) wx.weightStepLb = Number(btn.getAttribute("data-step")) || 0.5; saveDraft(); syncLoggerDom(false); return; }
  if (la === "step-split" && lg.mode === "swim") {
    lg.reps[lg.activeIdx].splitTenths = Math.max(10, lg.reps[lg.activeIdx].splitTenths + dir * lg.stepTenths);
  } else if (la === "step-strokes" && lg.mode === "swim") {
    var rs = lg.reps[lg.activeIdx];
    rs.strokes = Core.stepStrokeValue(rs.strokes, dir, lg.defaultStrokeSeed || 10);
  } else if (la === "step-rep-hr" && lg.mode === "swim") {
    var rh = lg.reps[lg.activeIdx];
    rh.hr = rh.hr <= 0 ? (dir > 0 ? 145 : 0) : Math.max(0, Math.min(220, rh.hr + dir));
  } else if (la === "step-udk" && lg.mode === "swim") {
    var ru = lg.reps[lg.activeIdx];
    ru.udk = ru.udk <= 0 ? (dir > 0 ? 6 : 0) : Math.max(0, Math.min(30, ru.udk + dir));
  } else if (la === "step-hr") {
    lg.hr = lg.hr <= 0 ? (dir > 0 ? 145 : 0) : Math.max(0, Math.min(220, lg.hr + dir));
  } else if (la === "clear-hr") {
    lg.hr = 0;
  } else if (la === "step-rpe") {
    lg.rpe = Math.min(10, Math.max(1, Math.round((lg.rpe + dir * 0.5) * 10) / 10));
  } else if (la === "step-reps") {
    var rxEx = getAct(lg);
    if (rxEx) rxEx.sets[rxEx.activeSetIdx].reps = Math.max(1, rxEx.sets[rxEx.activeSetIdx].reps + dir * (rxEx.repStep || 1));
  } else if (la === "step-load") {
    var lxEx = getAct(lg);
    if (lxEx) lxEx.sets[lxEx.activeSetIdx].weightLb = Math.max(0, Math.round((lxEx.sets[lxEx.activeSetIdx].weightLb + dir * lxEx.weightStepLb) * 100) / 100);
  } else if (la === "step-dur") {
    lg.durationMin = Math.max(5, lg.durationMin + dir);
  } else if (la === "step-watts") {
    lg.watts = Math.max(0, (lg.watts || 150) + dir);
  }
  saveDraft(); syncLoggerDom(false);
}

function handleLoggerInputChange(target) {
  var lg = STATE.activeLogger; if (!lg || !target) return;
  if (lg.mode === "swim") {
    var cur = lg.reps[lg.activeIdx]; if (!cur) return;
    if (target.id === "swp-direct-split") {
      var t = parseTimeTenths(target.value);
      if (t >= 10 && t !== cur.splitTenths) { markDirty(); cur.splitTenths = t; saveDraft(); syncLoggerDom(false); }
    } else if (target.id === "swp-direct-strokes") {
      var ns = Core.cleanStrokeStr(target.value);
      if (ns !== cur.strokes) { markDirty(); cur.strokes = ns; saveDraft(); syncLoggerDom(false); }
    } else if (target.id === "swp-direct-hr") {
      var hv = parseInt(target.value, 10), nh = (!isNaN(hv) && hv > 0) ? Math.min(220, hv) : 0;
      if (nh !== cur.hr) { markDirty(); cur.hr = nh; saveDraft(); syncLoggerDom(false); }
    } else if (target.id === "swp-direct-udk") {
      var uv = parseInt(target.value, 10), nu = (!isNaN(uv) && uv > 0) ? Math.min(35, uv) : 0;
      if (nu !== cur.udk) { markDirty(); cur.udk = nu; saveDraft(); syncLoggerDom(false); }
    }
    return;
  }
  if (target.id === "swp-direct-load") {
    var lx = Core.getActiveSubItem(lg), w = parseFloat(target.value);
    if (lx && !isNaN(w) && w >= 0) {
      var nw = Math.round(w * 100) / 100;
      if (nw !== lx.sets[lx.activeSetIdx].weightLb) { markDirty(); lx.sets[lx.activeSetIdx].weightLb = nw; saveDraft(); syncLoggerDom(false); }
    }
  } else if (target.id === "swp-direct-watts" && lg.mode === "aerobic") {
    var wt = parseInt(target.value, 10), nwt = (!isNaN(wt) && wt > 0) ? wt : 0;
    if (nwt !== lg.watts) { markDirty(); lg.watts = nwt; saveDraft(); syncLoggerDom(false); }
  }
}

Object.assign(Core, {
  markDirty: markDirty, saveDraft: saveDraft,
  serializeLoggerBundle: serializeLoggerBundle, serializeLoggerNotes: serializeLoggerNotes,
  syncLoggerDom: syncLoggerDom, openLogger: openLogger, closeLogger: closeLogger,
  cloneNextSet: cloneNextSet, handleLoggerAction: handleLoggerAction, handleLoggerInputChange: handleLoggerInputChange
});
})(typeof window !== "undefined" ? window : globalThis);
