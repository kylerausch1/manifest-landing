/* Schaal 2027 Workout Cockpit PWA - Explicit Target Banner & Segregated Exercise Renderer */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;
var esc = Core.esc;

function getActiveSubItem(lg) {
  if (!lg || !Array.isArray(lg.subItems) || !lg.subItems.length) return null;
  var idx = Math.max(0, Math.min(Number(lg.activeExIdx) || 0, lg.subItems.length - 1));
  lg.activeExIdx = idx;
  return lg.subItems[idx];
}

function getDetailedItems(lg) {
  var items = (lg && lg.subItems) || [], out = [];
  for (var i = 0; i < items.length; i++) {
    if (lg.weightedCount === 0 || items[i].isWeighted || items[i].expandedLog) out.push(items[i]);
  }
  return out;
}

function getPrepItems(lg) {
  var items = (lg && lg.subItems) || [], out = [];
  if (!lg || lg.weightedCount === 0) return out;
  for (var i = 0; i < items.length; i++) {
    if (!items[i].isWeighted && !items[i].expandedLog) out.push(items[i]);
  }
  return out;
}

function enrichFromCalibratedTarget(multi, targetTxt) {
  if (!multi || !Array.isArray(multi.subItems) || !targetTxt) return multi;
  var cleanT = String(targetTxt).replace(/\b\d[\d,]*\s*(?:-|\u2013)?\s*\d[\d,]*\s*lb-r(?:eps?)?\b/gi, " ");
  var wCount = 0, uCount = 0;
  for (var i = 0; i < multi.subItems.length; i++) {
    var it = multi.subItems[i];
    if (!it.isWeighted && it.code) {
      var escCode = it.code.replace(/\s+/g, "\\s+");
      var re = new RegExp("\\b" + escCode + "\\b[^;|\\n]{0,45}?(?:@|~)\\s*\\+?(\\d+(?:\\.\\d+)?)\\s*(?:lbs?|#)", "i");
      var m = cleanT.match(re);
      if (m) {
        var w = Number(m[1]) || 0;
        if (w > 0) {
          it.isWeighted = true; it.weightDefaultLb = w;
          it.sets = [{ reps: it.repsDefault, weightLb: w }];
          it.rxSummary = it.targetSets + " \u00d7 " + it.repsDefault + " " + it.repUnit + " @ " + w + " lb";
        }
      }
    }
    if (it.isWeighted) wCount++; else uCount++;
  }
  multi.weightedCount = wCount; multi.unweightedCount = uCount;
  for (var j = 0; j < multi.subItems.length; j++) {
    if (multi.subItems[j].isWeighted) { multi.activeExIdx = j; break; }
  }
  return multi;
}

function renderFocusBanner(kicker, title, subline, extraHtml) {
  return '<div class="swp-focus-banner">' +
    '<div class="swp-focus-top"><span class="swp-focus-kicker">' + esc(kicker) + '</span>' + (extraHtml || '') + '</div>' +
    '<div class="swp-focus-title">' + esc(title) + '</div>' +
    (subline ? '<div class="swp-focus-sub">' + esc(subline) + '</div>' : '') +
  '</div>';
}

function renderMultiExercisePanel(lg, rxToggle) {
  var preps = getPrepItems(lg), detailed = getDetailedItems(lg);
  var curEx = getActiveSubItem(lg);
  if (curEx && lg.weightedCount > 0 && !curEx.isWeighted && !curEx.expandedLog && detailed.length) {
    lg.activeExIdx = detailed[0].index;
    curEx = detailed[0];
  }
  var h = [rxToggle];

  if (preps.length > 0) {
    var pRows = preps.map(function (p) {
      var done = p.status !== "skipped";
      return '<div class="swp-prep-item' + (done ? ' done' : ' skipped') + '">' +
        '<button type="button" class="swp-prep-toggle" data-logger-action="toggle-prep" data-ex-idx="' + p.index + '">' +
          '<span class="swp-prep-check">' + (done ? "\u2713" : "\u2013") + '</span>' +
          '<span class="swp-prep-name">' + esc(p.label) + '</span>' +
          '<span class="swp-prep-rx">' + esc(p.rxSummary) + '</span>' +
        '</button>' +
        '<button type="button" class="swp-prep-expand" data-logger-action="expand-prep" data-ex-idx="' + p.index + '" title="Log individual sets">Sets</button>' +
      '</div>';
    }).join("");
    h.push('<div class="swp-prep-box"><div class="swp-prep-hdr">UNWEIGHTED PREP / MOBILITY IN THIS ROW (TAP TO TOGGLE)</div>' + pRows + '</div>');
  }

  if (detailed.length > 1) {
    var tabHdr = lg.weightedCount > 1
      ? ("WEIGHTED EXERCISES IN THIS ROW (" + detailed.length + " \u2014 TAP EACH TO LOG)")
      : ("EXERCISES IN THIS ROW (" + detailed.length + " \u2014 TAP EACH TO LOG)");
    var tabs = detailed.map(function (it, pos) {
      var isAct = curEx && it.index === curEx.index, isSk = it.status === "skipped";
      var lastS = (it.sets && it.sets[it.sets.length - 1]) || { reps: it.repsDefault, weightLb: it.weightDefaultLb };
      var fullDone = !isSk && it.sets.length >= it.targetSets;
      var meta = isSk ? "Skipped" : ((fullDone ? "\u2713 " : "") + it.sets.length + "/" + it.targetSets + " sets \u2022 " + lastS.reps + (it.isHold ? "s" : "") + (it.isWeighted ? (" @ " + lastS.weightLb + " lb") : (" " + it.repUnit)));
      return '<button type="button" class="swp-ex-tab' + (isAct ? ' active' : '') + (isSk ? ' skipped' : '') + (fullDone ? ' filled' : '') + '" data-logger-action="select-ex" data-ex-idx="' + it.index + '">' +
        '<span class="swp-ex-tab-top"><span class="swp-ex-tab-num">#' + (pos + 1) + '</span>' +
        '<span class="swp-ex-tab-badge">' + (isSk ? 'SKIP' : (it.isWeighted ? 'WEIGHTED' : 'BODYWEIGHT')) + '</span></span>' +
        '<span class="swp-ex-tab-title">' + esc(it.label) + '</span>' +
        '<span class="swp-ex-tab-meta">' + esc(meta) + '</span>' +
      '</button>';
    }).join("");
    h.push('<div class="swp-ex-tabs-wrap"><div class="swp-prep-hdr">' + esc(tabHdr) + '</div><div class="swp-ex-tabs">' + tabs + '</div></div>');
  }

  if (!curEx) return h.join("");

  var posInDetailed = 0;
  for (var dIdx = 0; dIdx < detailed.length; dIdx++) {
    if (detailed[dIdx].index === curEx.index) { posInDetailed = dIdx + 1; break; }
  }
  var kicker = detailed.length > 1
    ? ("NOW LOGGING (" + posInDetailed + " OF " + detailed.length + ") \u2022 " + (curEx.isWeighted ? "WEIGHTED EXERCISE" : "UNWEIGHTED"))
    : (curEx.isWeighted ? "NOW LOGGING \u2022 WEIGHTED EXERCISE" : "NOW LOGGING \u2022 BODYWEIGHT / MOBILITY");
  var skipBtn = (detailed.length > 1 || preps.length > 0)
    ? ('<button type="button" class="swp-ex-skip-pill' + (curEx.status === "skipped" ? ' active' : '') + '" data-logger-action="toggle-ex-skip">' + (curEx.status === "skipped" ? "\u21ba Undo Skip" : "Skip Exercise") + '</button>')
    : '';
  h.push(renderFocusBanner(kicker, curEx.label, "Prescribed: " + curEx.rxSummary, skipBtn));

  if (curEx.status === "skipped") {
    h.push('<div class="swp-skipped-note">Marked <strong>' + esc(curEx.label) + '</strong> as Skipped. Tap <em>Undo Skip</em> above to log sets.</div>');
  } else {
    var aIdx = Math.max(0, Math.min(Number(curEx.activeSetIdx) || 0, curEx.sets.length - 1));
    curEx.activeSetIdx = aIdx;
    var curS = curEx.sets[aIdx] || curEx.sets[0], uLbl = curEx.unitSuffix || "lb";

    if (curEx.isWeighted) {
      var wChips = [0.5, 1, 2.5, 5].map(function (c) {
        return '<button type="button" class="swp-step-chip' + (curEx.weightStepLb === c ? ' active' : '') + '" data-logger-action="set-wt-step" data-step="' + c + '">&plusmn;' + c + ' lb</button>';
      }).join("");
      h.push('<div class="swp-step-bar"><span class="swp-step-label">Load Step:</span>' + wChips + '</div>');
    }

    var sRows = curEx.sets.map(function (s, idx) {
      var valTxt = curEx.isWeighted
        ? ('<strong>' + s.reps + '</strong> ' + esc(curEx.repUnit) + ' &times; <strong>' + s.weightLb + ' ' + esc(uLbl) + '</strong>')
        : ('<strong>' + s.reps + '</strong> ' + esc(curEx.repUnit) + (curEx.isHold ? ' hold' : ''));
      var rowLbl = curEx.code ? (curEx.code + " \u2022 Set " + (idx + 1)) : ("Set " + (idx + 1));
      return '<div class="swp-set-row' + (idx === aIdx ? ' active' : '') + '" data-logger-action="select-set" data-idx="' + idx + '">' +
        '<span class="swp-set-num">' + esc(rowLbl) + '</span>' +
        '<span class="swp-set-vals">' + valTxt + '</span>' +
        (curEx.sets.length > 1 ? '<button type="button" class="swp-set-del" data-logger-action="remove-set" data-idx="' + idx + '">&times;</button>' : '') +
      '</div>';
    }).join("");
    h.push('<div class="swp-set-list">' + sRows + '</div>');

    var fillBtn = (curEx.targetSets > 1 && curEx.sets.length < curEx.targetSets)
      ? ('<button type="button" class="btn btn-nav swp-fill-reps-btn" data-logger-action="fill-target-sets">Fill ' + curEx.targetSets + ' Sets</button>')
      : '';
    h.push('<div class="swp-copy-row"><button type="button" id="swp-btn-same-next-set" class="btn btn-swim swp-same-next-btn" data-logger-action="same-next-set">+ Add Set ' + (curEx.sets.length + 1) + ' (' + esc(curEx.label) + ')</button>' + fillBtn + '</div>');

    if (curEx.isWeighted) {
      h.push(
        '<div class="swp-ctrl-grid">' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc(curEx.repUnit.toUpperCase()) + ' (Set #' + (aIdx + 1) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + curS.reps + '</span><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">LOAD (' + esc(uLbl.toUpperCase()) + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="-1">&minus;</button><input id="swp-direct-load" class="swp-ctrl-input" type="text" inputmode="decimal" value="' + curS.weightLb + '" aria-label="Load"><button type="button" class="swp-step-btn" data-logger-action="step-load" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">SETS (' + esc(curEx.code || "LOGGED") + ')</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="remove-last-set">&minus;</button><span class="swp-ctrl-val">' + curEx.sets.length + ' / ' + curEx.targetSets + '</span><button type="button" class="swp-step-btn" data-logger-action="same-next-set">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">ROW RPE (1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
        '</div>'
      );
    } else {
      h.push(
        '<div class="swp-ctrl-grid">' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">' + esc((curEx.isHold ? "HOLD SEC" : "REPS") + " (Set #" + (aIdx + 1) + ")") + '</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + curS.reps + (curEx.isHold ? "s" : "") + '</span><button type="button" class="swp-step-btn" data-logger-action="step-reps" data-dir="1">+</button></div></div>' +
          '<div class="swp-ctrl-box"><span class="swp-ctrl-lbl">ROW RPE (1\u201310)</span><div class="swp-ctrl-row"><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="-1">&minus;</button><span class="swp-ctrl-val">' + lg.rpe.toFixed(1) + '</span><button type="button" class="swp-step-btn" data-logger-action="step-rpe" data-dir="1">+</button></div></div>' +
        '</div>'
      );
    }
  }

  if (detailed.length > 1 && posInDetailed < detailed.length) {
    var nxt = detailed[posInDetailed];
    h.push('<button type="button" class="btn btn-nav swp-next-ex-btn" data-logger-action="select-ex" data-ex-idx="' + nxt.index + '">Next Exercise: ' + esc(nxt.label) + ' &rarr;</button>');
  }
  return h.join("");
}

Object.assign(Core, {
  getActiveSubItem: getActiveSubItem,
  getDetailedItems: getDetailedItems,
  getPrepItems: getPrepItems,
  enrichFromCalibratedTarget: enrichFromCalibratedTarget,
  renderFocusBanner: renderFocusBanner,
  renderMultiExercisePanel: renderMultiExercisePanel
});
})(typeof window !== "undefined" ? window : globalThis);
