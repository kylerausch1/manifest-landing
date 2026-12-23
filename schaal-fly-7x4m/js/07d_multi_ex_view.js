/* Schaal 2027 Workout Cockpit PWA - Mobility Checklist, +Load Promotion & Multi-Exercise View (v10) */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var esc = Core.esc;

function useChecklistForUnweighted(lg) {
  if (!lg || !Array.isArray(lg.subItems)) return false;
  return Boolean(lg.isMobility || lg.weightedCount > 0 || lg.subItems.length > 1);
}

function getActiveSubItem(lg) {
  if (!lg || !Array.isArray(lg.subItems) || !lg.subItems.length) return null;
  var idx = Math.max(0, Math.min(Number(lg.activeExIdx) || 0, lg.subItems.length - 1));
  lg.activeExIdx = idx;
  return lg.subItems[idx];
}

function getDetailedItems(lg) {
  var items = (lg && lg.subItems) || [], useCl = useChecklistForUnweighted(lg), out = [];
  for (var i = 0; i < items.length; i++) {
    if (!useCl || items[i].isWeighted || items[i].expandedLog) out.push(items[i]);
  }
  return out;
}

function getPrepItems(lg) {
  var items = (lg && lg.subItems) || [], out = [];
  if (!useChecklistForUnweighted(lg)) return out;
  for (var i = 0; i < items.length; i++) {
    if (!items[i].isWeighted && !items[i].expandedLog) out.push(items[i]);
  }
  return out;
}

function computeSaveButtonLabel(lg) {
  if (lg.mode === "swim" || lg.mode === "aerobic") return "\u2713 Save to Sheet & Complete";
  var detCount = getDetailedItems(lg).length, prepCount = getPrepItems(lg).length;
  if (detCount === 0 && prepCount > 0) return prepCount > 1 ? ("\u2713 Save All " + prepCount + " Drills to Sheet") : "\u2713 Save Block to Sheet";
  if (detCount > 0 && prepCount > 0) return "\u2713 Save All " + (detCount + prepCount) + " Items to Sheet";
  return detCount > 1 ? ("\u2713 Save All " + detCount + " to Sheet") : "\u2713 Save Sets to Sheet";
}

function syncWeightedCounts(lg) {
  if (!lg || !Array.isArray(lg.subItems)) return;
  var wc = 0, uc = 0;
  for (var i = 0; i < lg.subItems.length; i++) {
    var it = lg.subItems[i], anyPos = false, sets = it.sets || [];
    for (var k = 0; k < sets.length; k++) {
      if (Number(sets[k].weightLb || 0) > 0) { anyPos = true; break; }
    }
    if (anyPos) {
      if (!it.isWeighted) { it.isWeighted = true; it.userWeighted = true; }
    } else if (it.userWeighted && !it.allowBwZero) {
      it.isWeighted = false;
    }
    if (it.isWeighted) wc++; else uc++;
  }
  lg.weightedCount = wc; lg.unweightedCount = uc;
}

function applySubItemLoad(lg, ex, nextWt) {
  if (!ex || !Array.isArray(ex.sets) || !ex.sets.length) return;
  var nw = Math.max(0, Math.round(Number(nextWt || 0) * 100) / 100);
  var allZero = ex.sets.every(function (s) { return Number(s.weightLb || 0) === 0; });
  if (allZero && nw > 0 && (!ex.isWeighted || ex.userWeighted)) {
    for (var i = 0; i < ex.sets.length; i++) ex.sets[i].weightLb = nw;
    ex.isWeighted = true; ex.userWeighted = true;
  } else {
    var aIdx = Math.max(0, Math.min(Number(ex.activeSetIdx) || 0, ex.sets.length - 1));
    ex.sets[aIdx].weightLb = nw;
  }
  syncWeightedCounts(lg);
}

function resetSubItemToBw(lg, ex) {
  if (!ex || !Array.isArray(ex.sets)) return;
  for (var i = 0; i < ex.sets.length; i++) ex.sets[i].weightLb = 0;
  if (ex.userWeighted && !ex.allowBwZero) ex.isWeighted = false;
  syncWeightedCounts(lg);
}

function matchSavedSubItem(dst, savedItems, idx, sameLen) {
  if (sameLen && savedItems[idx]) return savedItems[idx];
  var dCode = (dst.code || "").toUpperCase(), dLbl = (dst.label || "").toLowerCase();
  for (var i = 0; i < savedItems.length; i++) {
    var cand = savedItems[i];
    if (!cand) continue;
    if (dCode && String(cand.code || "").toUpperCase() === dCode) return cand;
    if (dLbl && String(cand.label || "").toLowerCase() === dLbl) return cand;
  }
  return null;
}

function restoreSavedSubItems(targetState, saved) {
  if (!saved || typeof saved !== "object") return false;
  var isMod = Number(saved.parserRev || 0) >= 2;
  if (Array.isArray(saved.subItems) && saved.subItems.length) {
    var sameLen = saved.subItems.length === targetState.subItems.length;
    if (!sameLen && !isMod && targetState.isMobility && targetState.weightedCount === 0) return false;
    var hitAny = false;
    for (var i = 0; i < targetState.subItems.length; i++) {
      var dst = targetState.subItems[i], src = matchSavedSubItem(dst, saved.subItems, i, sameLen);
      if (!src) continue;
      hitAny = true;
      if (src.status) dst.status = src.status;
      if (src.weightStepLb) dst.weightStepLb = Number(src.weightStepLb) || dst.weightStepLb;
      if (src.unitSuffix) dst.unitSuffix = src.unitSuffix;
      if (src.expandedLog) dst.expandedLog = true;
      if (src.userWeighted) { dst.userWeighted = true; dst.isWeighted = true; }
      else if (src.isWeighted && isMod) dst.isWeighted = true;
      if (Array.isArray(src.sets) && src.sets.length) {
        var fR = Number(src.sets[0].reps || 0);
        var restHijack = !isMod && !dst.isHold && dst.repsDefault <= 25 && fR >= 30 && fR % 15 === 0;
        var truncPrep = !isMod && !dst.isWeighted && !src.isWeighted && !src.expandedLog && src.sets.length === 1 && dst.targetSets > 1;
        if (!restHijack && !truncPrep) {
          dst.sets = src.sets.map(function (s) {
            return { reps: Math.max(1, Number(s.reps) || dst.repsDefault), weightLb: Math.max(0, Number(s.weightLb || 0)) };
          });
          dst.activeSetIdx = Math.min(Number(src.activeSetIdx != null ? src.activeSetIdx : (dst.sets.length - 1)) || 0, dst.sets.length - 1);
        }
      }
    }
    if (!hitAny) return false;
    syncWeightedCounts(targetState);
    if (saved.activeExIdx != null) targetState.activeExIdx = Math.min(Number(saved.activeExIdx) || 0, targetState.subItems.length - 1);
    if (saved.rpe) targetState.rpe = Number(saved.rpe);
    return true;
  }
  if (Array.isArray(saved.sets) && saved.sets.length && targetState.subItems.length === 1) {
    targetState.subItems[0].sets = saved.sets.map(function (s) {
      return { reps: Number(s.reps || s.amount) || targetState.subItems[0].repsDefault, weightLb: Number(s.weightLb || 0) };
    });
    targetState.subItems[0].activeSetIdx = targetState.subItems[0].sets.length - 1;
    syncWeightedCounts(targetState);
    if (saved.rpe) targetState.rpe = Number(saved.rpe);
    return true;
  }
  return false;
}

function enrichFromCalibratedTarget(multi, targetTxt) {
  if (!multi || !Array.isArray(multi.subItems) || !targetTxt) return multi;
  var cleanT = String(targetTxt).replace(/\b\d[\d,]*\s*(?:[-\u2013]\s*\d[\d,]*\s*)?lb-r(?:eps?)?\b/gi, " ");
  var wCount = 0, uCount = 0;
  for (var i = 0; i < multi.subItems.length; i++) {
    var it = multi.subItems[i];
    if (!it.isWeighted && it.code) {
      var re = new RegExp("\\b" + it.code.replace(/\s+/g, "\\s+") + "\\b[^;|\\n]{0,48}?(?:@|~)\\s*\\+?(\\d+(?:\\.\\d+)?)\\s*(?:lbs?|#)([^;|,\\n]{0,20})", "i");
      var m = cleanT.match(re);
      if (m) {
        var w = Number(m[1]) || 0, tail = String(m[2] || "");
        if (w > 0) {
          var uSuf = /per\s+leg|\/leg/i.test(tail) ? "lb/leg" : (/per\s+(?:arm|hand)|\/arm/i.test(tail) ? "lb/arm" : (/added/i.test(tail) ? "lb added" : "lb"));
          it.isWeighted = true; it.weightDefaultLb = w; it.unitSuffix = uSuf;
          it.sets = Core.seedItemSets ? Core.seedItemSets(it.targetSets, it.repsDefault, true, w) : [{ reps: it.repsDefault, weightLb: w }];
          var parts = String(it.rxSummary || "").split(" \u2022 ");
          parts[0] = (parts[0] || (it.targetSets + " \u00d7 " + it.repsDefault + " " + it.repUnit)) + " @ " + w + " " + uSuf;
          it.rxSummary = parts.join(" \u2022 ");
        }
      }
    }
    if (it.isWeighted) wCount++; else uCount++;
  }
  multi.weightedCount = wCount; multi.unweightedCount = uCount;
  for (var j = 0; j < multi.subItems.length; j++) { if (multi.subItems[j].isWeighted) { multi.activeExIdx = j; break; } }
  return multi;
}

function renderFocusBanner(kicker, title, subline, extraHtml) {
  return '<div class="swp-focus-banner"><div class="swp-focus-top"><span class="swp-focus-kicker">' + esc(kicker) + '</span>' + (extraHtml || '') + '</div><div class="swp-focus-title">' + esc(title) + '</div>' + (subline ? '<div class="swp-focus-sub">' + esc(subline) + '</div>' : '') + '</div>';
}

function isPrepCustomized(p) {
  var sets = p.sets || [];
  if (sets.length !== p.targetSets) return true;
  for (var i = 0; i < sets.length; i++) {
    if (sets[i].reps !== p.repsDefault || Number(sets[i].weightLb || 0) > 0) return true;
  }
  return false;
}

function formatTabSetMeta(it) {
  if (it.status === "skipped") return "Skipped";
  var sets = it.sets || [], lastS = sets[sets.length - 1] || { reps: it.repsDefault, weightLb: it.weightDefaultLb };
  var fullDone = sets.length >= it.targetSets, side = it.sideUnit ? ("/" + it.sideUnit) : "";
  var amt = it.repUnit === "min" ? (lastS.reps + " min" + side) : (it.isHold ? (lastS.reps + "s" + (side || " hold")) : (side ? (lastS.reps + side) : (lastS.reps + " reps")));
  var wt = it.isWeighted ? (Number(lastS.weightLb || 0) > 0 ? (" @ " + Number(lastS.weightLb) + " " + (it.unitSuffix || "lb")) : " @ BW") : "";
  return (fullDone ? "\u2713 " : "") + sets.length + "/" + it.targetSets + " sets \u2022 " + amt + wt;
}

function formatSetRowAmount(ex, s, uLbl) {
  var side = ex.sideUnit ? ("/" + ex.sideUnit) : "";
  var base = ex.repUnit === "min" ? ('<strong>' + s.reps + '</strong> min' + esc(side)) : (ex.isHold ? ('<strong>' + s.reps + 's</strong>' + esc(side) + ' hold') : ('<strong>' + s.reps + '</strong> reps' + esc(side)));
  var wv = Number(s.weightLb || 0);
  return (ex.isWeighted || wv > 0) ? (base + ' &times; ' + (wv > 0 ? ('<strong>' + wv + ' ' + esc(uLbl) + '</strong>') : '<strong>BW (0 lb)</strong>')) : base;
}

function renderMultiExercisePanel(lg, rxToggle) {
  var preps = getPrepItems(lg), detailed = getDetailedItems(lg), curEx = getActiveSubItem(lg);
  if (detailed.length > 0 && curEx && !curEx.isWeighted && !curEx.expandedLog && useChecklistForUnweighted(lg)) {
    lg.activeExIdx = detailed[0].index; curEx = detailed[0];
  }
  var h = [rxToggle];
  if (detailed.length === 0 && preps.length > 0) {
    var sKick = preps.length > 1 ? ("NOW LOGGING \u2022 MOBILITY STACK (" + preps.length + " DRILLS)") : "NOW LOGGING \u2022 MOBILITY BLOCK";
    var sSub = preps.length > 1 ? "Pre-checked as prescribed \u2014 tap Save below, toggle \u2713/Skip, or tap Edit / +Load." : ("Prescribed: " + preps[0].rxSummary);
    h.push(renderFocusBanner(sKick, lg.blockTitle || preps[0].label, sSub, ""));
  }
  if (preps.length > 0) {
    var pRows = preps.map(function (p) {
      var done = p.status !== "skipped";
      var cust = done && isPrepCustomized(p) && Core.formatCompactItemSets ? ('<span class="swp-prep-custom">Logged: ' + esc(Core.formatCompactItemSets(p)) + '</span> \u2022 ') : '';
      return '<div class="swp-prep-item' + (done ? ' done' : ' skipped') + '">' +
        '<button type="button" class="swp-prep-toggle" data-logger-action="toggle-prep" data-ex-idx="' + p.index + '">' +
          '<span class="swp-prep-check">' + (done ? "\u2713" : "\u2013") + '</span>' +
          '<span class="swp-prep-body"><span class="swp-prep-name">' + esc(p.label) + '</span><span class="swp-prep-rx">' + cust + esc(p.rxSummary) + '</span></span>' +
        '</button>' +
        '<button type="button" class="swp-prep-expand" data-logger-action="expand-prep" data-ex-idx="' + p.index + '">Edit / +Load</button>' +
      '</div>';
    }).join("");
    var pHdr = detailed.length === 0 ? (preps.length > 1 ? "DRILLS IN THIS STACK (TAP TO TOGGLE \u2713 / SKIP)" : "PRESCRIBED BLOCK (TAP TO TOGGLE \u2713 / SKIP)") : "UNWEIGHTED PREP / MOBILITY IN THIS ROW (TAP TO TOGGLE \u2713 / SKIP)";
    h.push('<div class="swp-prep-box"><div class="swp-prep-hdr">' + esc(pHdr) + '</div>' + pRows + '</div>');
  }
  if (detailed.length === 0) {
    h.push('<div class="swp-set-rpe-bar"><span class="swp-ctrl-lbl" style="margin:0">ROW RPE (1\u201310)</span><div class="swp-ctrl-row" style="width:150px"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + Number(lg.rpe || 7).toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>');
    return h.join("");
  }
  if (detailed.length > 1) {
    var allW = detailed.every(function (d) { return d.isWeighted; });
    var tHdr = (allW ? "WEIGHTED EXERCISES IN THIS ROW (" : "EXERCISES IN THIS ROW (") + detailed.length + " \u2014 TAP EACH TO LOG)";
    var tabs = detailed.map(function (it, pos) {
      var isAct = curEx && it.index === curEx.index, isSk = it.status === "skipped", fullD = !isSk && (it.sets || []).length >= it.targetSets;
      var bCls = isSk ? "swp-ex-tab-badge skip" : (it.isWeighted ? "swp-ex-tab-badge" : "swp-ex-tab-badge bw");
      return '<button type="button" class="swp-ex-tab' + (isAct ? ' active' : '') + (isSk ? ' skipped' : '') + (fullD ? ' filled' : '') + '" data-logger-action="select-ex" data-ex-idx="' + it.index + '">' +
        '<span class="swp-ex-tab-top"><span class="swp-ex-tab-num">#' + (pos + 1) + '</span><span class="' + bCls + '">' + (isSk ? 'SKIP' : (it.isWeighted ? 'WEIGHTED' : 'BODYWEIGHT')) + '</span></span>' +
        '<span class="swp-ex-tab-title">' + esc(it.label) + '</span><span class="swp-ex-tab-meta">' + esc(formatTabSetMeta(it)) + '</span></button>';
    }).join("");
    h.push('<div class="swp-ex-tabs-wrap"><div class="swp-prep-hdr">' + esc(tHdr) + '</div><div class="swp-ex-tabs">' + tabs + '</div></div>');
  }
  if (!curEx) return h.join("");

  var posDet = 0;
  for (var dIdx = 0; dIdx < detailed.length; dIdx++) { if (detailed[dIdx].index === curEx.index) { posDet = dIdx + 1; break; } }
  var kicker = detailed.length > 1 ? ("NOW LOGGING (" + posDet + " OF " + detailed.length + ") \u2022 " + (curEx.isWeighted ? "WEIGHTED EXERCISE" : "EXPANDED DRILL")) : (curEx.isWeighted ? "NOW LOGGING \u2022 WEIGHTED EXERCISE" : "NOW LOGGING \u2022 BODYWEIGHT / MOBILITY");
  var pills = [];
  if (!curEx.isWeighted && curEx.expandedLog && useChecklistForUnweighted(lg)) pills.push('<button type="button" class="swp-ex-skip-pill" data-logger-action="collapse-prep" data-ex-idx="' + curEx.index + '">\u25b4 Checklist</button>');
  if (detailed.length > 1 || preps.length > 0) pills.push('<button type="button" class="swp-ex-skip-pill' + (curEx.status === "skipped" ? ' active' : '') + '" data-logger-action="toggle-ex-skip">' + (curEx.status === "skipped" ? "\u21ba Undo Skip" : "Skip") + '</button>');
  h.push('<div id="swp-detailed-focus-anchor">' + renderFocusBanner(kicker, curEx.label, "Prescribed: " + curEx.rxSummary, pills.length ? ('<span class="swp-focus-actions">' + pills.join("") + '</span>') : '') + '</div>');

  if (curEx.status === "skipped") {
    h.push('<div class="swp-skipped-note">Marked <strong>' + esc(curEx.label) + '</strong> as Skipped. Tap <em>Undo Skip</em> above to log sets.</div>');
  } else {
    var aIdx = Math.max(0, Math.min(Number(curEx.activeSetIdx) || 0, curEx.sets.length - 1));
    curEx.activeSetIdx = aIdx;
    var curS = curEx.sets[aIdx] || curEx.sets[0], uLbl = curEx.unitSuffix || "lb";
    var anyPosWt = curEx.sets.some(function (s) { return Number(s.weightLb || 0) > 0; });
    var wChips = [0.5, 1, 2.5, 5].map(function (c) { return '<button type="button" class="swp-step-chip' + (curEx.weightStepLb === c ? ' active' : '') + '" data-logger-action="set-wt-step" data-step="' + c + '">&plusmn;' + c + ' lb</button>'; }).join("");
    var bwChip = (anyPosWt && (curEx.userWeighted || curEx.allowBwZero)) ? '<button type="button" class="swp-step-chip swp-reset-bw-chip" data-logger-action="clear-ex-load">Reset BW</button>' : '';
    h.push('<div class="swp-step-bar"><span class="swp-step-label">Load Step:</span>' + wChips + bwChip + '</div>');

    var sRows = curEx.sets.map(function (s, idx) {
      var rowLbl = curEx.code ? (curEx.code + " \u2022 Set " + (idx + 1)) : ("Set " + (idx + 1));
      return '<div class="swp-set-row' + (idx === aIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '"><span class="swp-set-num">' + esc(rowLbl) + '</span><span class="swp-set-vals">' + formatSetRowAmount(curEx, s, uLbl) + '</span>' + (curEx.sets.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') + '</div>';
    }).join("");
    h.push('<div class="swp-set-list">' + sRows + '</div>');

    var fillBtn = (curEx.targetSets > 1 && curEx.sets.length < curEx.targetSets) ? ('<button type="button" class="btn btn-nav swp-fill-reps-btn" data-logger-action="fill-target-sets">Fill ' + curEx.targetSets + ' Sets</button>') : '';
    var addLbl = "+ Add Set #" + (curEx.sets.length + 1) + (curEx.code ? (" (" + esc(curEx.code) + ")") : "");
    h.push('<div class="swp-copy-row"><button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">' + addLbl + '</button>' + fillBtn + '</div>');

    var amtTitle = curEx.repUnit === "min" ? "HOLD MIN" : (curEx.isHold ? "HOLD SEC" : "REPS");
    var loadVal = Number(curS.weightLb || 0) > 0 ? String(curS.weightLb) : "";
    h.push('<div class="swp-ctrl-grid">' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc(amtTitle + " (Set #" + (aIdx + 1) + ")") + '</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="-1">&minus;</button><input id="swp-direct-reps" class="swp-ctrl-input" type="text" inputmode="numeric" value="' + curS.reps + '" aria-label="' + esc(amtTitle) + '"><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="1">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">LOAD (' + esc(uLbl.toUpperCase()) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="-1">&minus;</button><input id="swp-direct-load" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + esc(loadVal) + '" placeholder="BW" aria-label="Load"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="1">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">SETS (' + esc(curEx.code || "LOGGED") + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="remove-last-set">&minus;</button><span class="swp-ctrl-val">' + curEx.sets.length + ' / ' + curEx.targetSets + '</span><button type="button" class="swp-step-btn" data-logger-action="same-next-set">+</button></div></div>' +
      '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">ROW RPE (1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
    '</div>');
  }
  if (detailed.length > 1 && posDet < detailed.length) {
    var nxt = detailed[posDet];
    h.push('<button type="button" class="btn btn-nav swp-next-ex-btn" data-logger-action="select-ex" data-ex-idx="' + nxt.index + '">Next Exercise: ' + esc(nxt.label) + ' &rarr;</button>');
  }
  return h.join("");
}

Object.assign(Core, {
  useChecklistForUnweighted: useChecklistForUnweighted, getActiveSubItem: getActiveSubItem,
  getDetailedItems: getDetailedItems, getPrepItems: getPrepItems, computeSaveButtonLabel: computeSaveButtonLabel,
  syncWeightedCounts: syncWeightedCounts, applySubItemLoad: applySubItemLoad, resetSubItemToBw: resetSubItemToBw,
  restoreSavedSubItems: restoreSavedSubItems, enrichFromCalibratedTarget: enrichFromCalibratedTarget,
  renderFocusBanner: renderFocusBanner, renderMultiExercisePanel: renderMultiExercisePanel
});
})(typeof window !== "undefined" ? window : globalThis);
