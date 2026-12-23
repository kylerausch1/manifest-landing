/* Schaal 2027 Workout Cockpit PWA - Sub-Exercise Parser & Segregated Per-Exercise State Engine */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;

function splitOutsideParens(text) {
  var s = String(text || "").trim();
  if (!s) return [];
  var mHdr = s.match(/^([^:]{6,75}):\s+((?:PEAK\s+|Add-On\s*:\s*)?[A-E][1-4]\b[\s\S]*|\d+\s*(?:sets?\b|[x\u00d7]\s*\d+)[\s\S]*)$/i);
  if (mHdr && !/\b(?:[A-E][1-4]|sets?|reps?|lbs?)\b/i.test(mHdr[1])) s = mHdr[2].trim();

  var parts = [], buf = "", depth = 0, n = s.length, i = 0;
  function flush() {
    var t = buf.trim().replace(/^[,;|+\-\u2013\u2014>\s]+|[,;|+\s]+$/g, "").trim();
    if (t) parts.push(t);
    buf = "";
  }
  while (i < n) {
    var ch = s[i];
    if (ch === "(" || ch === "[") { depth++; buf += ch; i++; continue; }
    if (ch === ")" || ch === "]") { depth = Math.max(0, depth - 1); buf += ch; i++; continue; }
    if (depth === 0) {
      var rest = s.slice(i);
      var mArr = rest.match(/^(?:\s*(?:->|=>|\u2192)\s*)/);
      if (mArr) { flush(); i += mArr[0].length; continue; }
      if (ch === ";" || ch === "|") { flush(); i++; continue; }
      if (ch === "+" && i > 0 && /\s/.test(s[i - 1])) {
        var prevTail = buf.trim().slice(-10), afterPlus = rest.slice(1).trim();
        var isAddedLoad = /^@|(?:@|w\/|with)\s*$/i.test(prevTail) || /^\d+(?:\.\d+)?\s*(?:to\s*\+?\d+(?:\.\d+)?\s*)?(?:lbs?\b|#)/i.test(afterPlus);
        if (!isAddedLoad && /\s/.test(rest[1] || "")) { flush(); i += 2; continue; }
      }
      if (ch === ",") {
        var afterComma = rest.slice(1).trim();
        var startsCode = /^(?:PEAK\s+|Add-On\s*:\s*)?[A-E][1-4]\b(?:\s*[:.\-\u2013\u2014]|\s+[A-Za-z~@\d(])/i.test(afterComma);
        var startsNamedSet = /^[A-Za-z][A-Za-z0-9\s\-\/']{3,36}?\b\d+\s*(?:sets?\s*[x\u00d7]?|[x\u00d7])\s*\d+/i.test(afterComma) &&
          !/^(?:tempo|rest|pause|hold|each|per|cap|goal|rpe|rir)\b/i.test(afterComma);
        if (startsCode || startsNamedSet) { flush(); i++; continue; }
      }
    }
    buf += ch;
    i++;
  }
  flush();
  return parts;
}

function cleanExerciseLabel(seg, fallbackName, idx) {
  var s = String(seg || "").trim(), code = "";
  s = s.replace(/^\d+(?:\.\d+)?h\s+[A-Za-z\s\-]{3,28}:\s*/i, "");
  var mCode = s.match(/^((?:PEAK\s+)?[A-E][1-4])\b\s*[:.\-\u2013\u2014]?\s*/i);
  if (mCode) {
    code = mCode[1].toUpperCase().replace(/\s+/g, " ");
    s = s.slice(mCode[0].length).trim();
  } else if (/^Add-On\s*:\s*/i.test(s)) {
    s = s.replace(/^Add-On\s*:\s*/i, "").trim();
  }

  var mColon = s.match(/^([A-Za-z][A-Za-z0-9\s\-\/'&]{1,44}?)\s*:\s+([\s\S]+)$/);
  var name = "";
  if (mColon && !/^\d/.test(mColon[1])) {
    name = mColon[1].trim();
  } else {
    var np = s.replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
    np = np.replace(/^(?:\d+\s*(?:-|\u2013|to)?\s*\d*\s*(?:sets?\s*[x\u00d7]?|[x\u00d7])\s*)?\d+(?:-\d+)?\s*(?:s|sec|m|min)?(?:\s*\/\s*(?:side|leg|arm|angle))?\s+/i, "");
    np = np.replace(/^@\s*\+?\d+(?:\.\d+)?(?:\s*(?:-|\u2013|to|\/)\s*\+?\d+(?:\.\d+)?)*\s*(?:lbs?|#)(?:\s*(?:\/|per\s+)(?:arm|leg|side|hand)|\s*(?:tot|total|added|DB|KB))?\s+/i, "");
    var cut = np
      .replace(/\s+(?:\d+\s*(?:-|\u2013|to)\s*\d+|\d+)\s*(?:sets?\b|[x\u00d7]\s*\d+)[\s\S]*$/i, "")
      .replace(/\s*(?:@|~)\s*\+?\d[\s\S]*$/i, "")
      .replace(/\s+\d+(?:\.\d+)?\s*(?:lbs?|#)[\s\S]*$/i, "")
      .replace(/\s*[\u2013\u2014\-]+\s*(?:forward|inward|outward|\d)[\s\S]*$/i, "")
      .replace(/\b(?:full\s+BW|3410|2410|2310|6240)\b/gi, "")
      .trim();
    name = cut;
  }
  name = name.replace(/[,;:\-\u2013\u2014\s]+$/, "").trim();
  if (!name || /^\d/.test(name) || name.length < 2) {
    name = code ? ("Station " + code) : (fallbackName || ("Exercise " + (idx + 1)));
  } else if (code && name.toUpperCase().indexOf(code) !== 0) {
    name = code + " " + name;
  }
  return { code: code, label: name };
}

function parseSegmentSpec(seg, fallbackTitle, idx, targetHint) {
  var txt = String(seg || "").trim();
  var meta = cleanExerciseLabel(txt, fallbackTitle, idx);
  var wtClean = txt.replace(/\b\d[\d,]*\s*(?:-|\u2013)\s*\d[\d,]*\s*lb-reps?\b/gi, " ").replace(/\b\d[\d,]*\s*lb-r(?:eps?)?\b/gi, " ");
  var mSlashWt = wtClean.match(/@\s*\+?(\d+(?:\.\d+)?)(?:\/(\d+(?:\.\d+)?))+\s*(?:lbs?|#)/i);
  var mRangeWt = wtClean.match(/(?:@|~|\bweight(?:\s+of)?|\bwith)?\s*\+?(\d+(?:\.\d+)?)\s*(?:-|\u2013|to|->)\s*\+?(\d+(?:\.\d+)?)\s*(?:lbs?|#)(?:\s*(?:DB|KB|added|ext|tot|per\s+(?:leg|arm|hand)|\/(?:leg|arm)))?/i);
  var mSingleWt = wtClean.match(/(?:@|~|\+)?\s*(\d+(?:\.\d+)?)\s*(?:lbs?|#)(?:\s*(?:DB|KB|added|ext|tot|per\s+(?:leg|arm|hand)|\/(?:leg|arm)))?/i);
  var isBwOnly = /\bfull\s+BW\b|\bbodyweight\b|\bunweighted\b/i.test(wtClean) && !/\+\s*\d+\s*lb|\badded\b|\bDB\b|\bKB\b/i.test(wtClean);

  var hasWeight = false, weightDefaultLb = 0, unitSuffix = "lb";
  if (!isBwOnly && (mSlashWt || mRangeWt || mSingleWt)) {
    hasWeight = true;
    if (mSlashWt) {
      var nums = mSlashWt[0].match(/\d+(?:\.\d+)?/g) || ["0"];
      weightDefaultLb = Number(nums[nums.length - 1]) || 0;
    } else if (mRangeWt) {
      weightDefaultLb = Number(mRangeWt[2]) || Number(mRangeWt[1]) || 0;
    } else if (mSingleWt) {
      weightDefaultLb = Number(mSingleWt[1]) || 0;
    }
    if (/per\s+leg|\/leg/i.test(wtClean)) unitSuffix = "lb/leg";
    else if (/per\s+arm|\/arm|per\s+hand/i.test(wtClean)) unitSuffix = "lb/arm";
    else if (/\+\s*\d+\s*lb|\badded\b/i.test(wtClean)) unitSuffix = "lb added";
  } else if (!isBwOnly && idx === 0 && targetHint) {
    var thClean = String(targetHint).replace(/\b\d[\d,]*\s*(?:-|\u2013)?\s*\d[\d,]*\s*lb-r(?:eps?)?\b/gi, " ");
    var mTh = thClean.match(/@\s*\+?(\d+(?:\.\d+)?)(?:\s*(?:-|\u2013|to)\s*\+?(\d+(?:\.\d+)?))?\s*(?:lbs?|#)/i);
    if (mTh) { hasWeight = true; weightDefaultLb = Number(mTh[2] || mTh[1]) || 0; }
  }

  var mSetsXReps = txt.match(/(\d+)\s*(?:-|\u2013|to)?\s*(\d+)?\s*(?:sets?\s*[x\u00d7]\s*|[x\u00d7]\s*)(\d+)\s*(?:-|\u2013|to)?\s*(\d+)?\s*(s|sec|seconds?|m|min|reps?)?/i);
  var mParenSets = txt.match(/\((\d+)\s*(?:sets?\s*[x\u00d7,]\s*|[x\u00d7]\s*)(\d+)\s*(s|sec|reps?)?/i);
  var mSetsOnly = txt.match(/(\d+)\s*(?:-|\u2013|to)?\s*(\d+)?\s*sets?\b/i);
  var mRepsOnly = txt.match(/(\d+)\s*(?:-|\u2013|to)?\s*(\d+)?\s*reps?\b/i);
  var mHoldOnly = txt.match(/(\d+)\s*(?:-|\u2013|to)?\s*(\d+)?\s*(?:s|sec|seconds?)\b(?:\s*(?:\/|per\s+)(?:side|angle|leg|arm)|\s*hold)?/i);

  var targetSets = 3, repsDefault = 8, isHold = false;
  if (mSetsXReps) {
    targetSets = Number(mSetsXReps[2] || mSetsXReps[1]) || 1;
    repsDefault = Number(mSetsXReps[4] || mSetsXReps[3]) || 8;
    var uTok = (mSetsXReps[5] || "").toLowerCase();
    if (uTok === "s" || uTok.indexOf("sec") === 0) isHold = true;
    else if (uTok === "m" || uTok.indexOf("min") === 0) { isHold = true; repsDefault = repsDefault * 60; }
  } else if (mParenSets) {
    targetSets = Number(mParenSets[1]) || 1;
    repsDefault = Number(mParenSets[2]) || 8;
    if (/^s/i.test(mParenSets[3] || "")) isHold = true;
  } else {
    targetSets = mSetsOnly ? (Number(mSetsOnly[2] || mSetsOnly[1]) || 1) : (hasWeight ? 3 : 1);
    if (mRepsOnly) repsDefault = Number(mRepsOnly[2] || mRepsOnly[1]) || 8;
    else if (mHoldOnly && !hasWeight) { isHold = true; repsDefault = Number(mHoldOnly[2] || mHoldOnly[1]) || 45; }
  }

  var dec = Math.round((weightDefaultLb % 1) * 100);
  var weightStepLb = (dec === 25 || dec === 75) ? 0.25 : ((dec === 50 || (weightDefaultLb > 0 && weightDefaultLb <= 25)) ? 0.5 : (weightDefaultLb > 25 ? 2.5 : 1));

  var mTempo = txt.match(/\b([2-6][0-4][1-4][0-4])\s*tempo\b/i) || txt.match(/\[([2-6][0-4][1-4][0-4])\]/);
  var mRest = txt.match(/\b(\d+\s*(?:s|sec|min)\s*rest)\b/i);
  var cueParts = [targetSets + " \u00d7 " + repsDefault + (isHold ? "s hold" : " reps") + (hasWeight ? (" @ " + weightDefaultLb + " " + unitSuffix) : "")];
  if (mTempo) cueParts.push(mTempo[1] + " tempo");
  if (mRest) cueParts.push(mRest[1]);

  return {
    key: "ex_" + idx,
    index: idx,
    code: meta.code,
    label: meta.label,
    rawSegment: txt,
    rxSummary: cueParts.join(" \u2022 "),
    isWeighted: hasWeight,
    isHold: isHold,
    unitSuffix: unitSuffix,
    repUnit: isHold ? "sec" : "reps",
    repStep: isHold ? 5 : 1,
    targetSets: Math.max(1, Math.min(12, targetSets)),
    repsDefault: Math.max(1, repsDefault),
    weightDefaultLb: Math.max(0, weightDefaultLb),
    weightStepLb: weightStepLb,
    status: "complete",
    activeSetIdx: 0,
    sets: [{ reps: Math.max(1, repsDefault), weightLb: Math.max(0, weightDefaultLb) }]
  };
}

function parseRowSubExercises(session, el) {
  var mode = Core.detectLoggerMode(session, el);
  if (mode === "swim" || mode === "aerobic") return { mode: mode, items: [], weightedCount: 0, unweightedCount: 0 };
  var rawRx = String(el.prescription || "").trim();
  var segments = splitOutsideParens(rawRx);
  if (segments.length <= 1) {
    var single = parseSegmentSpec(rawRx || el.blockName || "Exercise", el.blockName || "Exercise", 0, el.calibratedTarget);
    if (!single.code && el.blockName) single.label = String(el.blockName).trim();
    return { mode: single.isWeighted ? "strength" : mode, items: [single], weightedCount: single.isWeighted ? 1 : 0, unweightedCount: single.isWeighted ? 0 : 1 };
  }
  var items = [], wCount = 0, uCount = 0;
  for (var i = 0; i < segments.length; i++) {
    var spec = parseSegmentSpec(segments[i], el.blockName, i, "");
    if (spec.isWeighted) wCount++; else uCount++;
    items.push(spec);
  }
  return { mode: wCount > 0 ? "compound_weighted" : "compound_unweighted", items: items, weightedCount: wCount, unweightedCount: uCount };
}

function buildMultiExerciseState(session, el, baseRpe) {
  var parsed = parseRowSubExercises(session, el), firstLogIdx = 0;
  for (var i = 0; i < parsed.items.length; i++) {
    if (parsed.items[i].isWeighted) { firstLogIdx = i; break; }
  }
  return { v: 3, subItems: parsed.items, weightedCount: parsed.weightedCount, unweightedCount: parsed.unweightedCount, activeExIdx: firstLogIdx, rpe: baseRpe || 7.5 };
}

function formatCompactItemSets(it) {
  var sets = it.sets || [];
  if (!sets.length) return "Completed";
  var n = sets.length, r0 = sets[0].reps, w0 = Number(sets[0].weightLb || 0);
  var sameR = true, sameW = true, anyW = it.isWeighted || w0 > 0;
  for (var i = 0; i < n; i++) {
    var wi = Number(sets[i].weightLb || 0);
    if (wi > 0) anyW = true;
    if (sets[i].reps !== r0) sameR = false;
    if (wi !== w0) sameW = false;
  }
  var u = it.unitSuffix || "lb";
  if (sameR && sameW) {
    var amt = r0 + (it.isHold ? "s" : "");
    if (anyW) return n + "x" + amt + " @ " + w0 + " " + u;
    return n > 1 ? (n + "x" + (it.isHold ? (r0 + "s hold") : (r0 + " reps"))) : (it.isHold ? (r0 + "s hold") : (r0 + " reps"));
  }
  if (sameW) {
    var rList = sets.map(function (s, idx) {
      return (it.isHold && idx === n - 1) ? (s.reps + "s") : String(s.reps);
    }).join(", ");
    if (anyW) return rList + (it.isHold ? "" : " reps") + " @ " + w0 + " " + u;
    return rList + (it.isHold ? " hold" : " reps");
  }
  return sets.map(function (s) {
    return s.reps + (it.isHold ? "s" : "") + "@" + Number(s.weightLb || 0);
  }).join(", ") + " " + u;
}

function serializeSubExercisesNote(lg, userNote) {
  var items = lg.subItems || [], segments = [], prepDone = [], prepSkip = [], hasWeighted = lg.weightedCount > 0;
  var singleNamed = items.length === 1 && !items[0].code;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (hasWeighted && !it.isWeighted && !it.expandedLog) {
      if (it.status === "skipped") prepSkip.push(it.label); else prepDone.push(it.label);
      continue;
    }
    if (it.status === "skipped") { segments.push(it.label + ": Skipped"); continue; }
    var compact = formatCompactItemSets(it);
    segments.push(singleNamed ? ("Completed " + compact) : (it.label + ": " + compact));
  }
  var out = [];
  if (prepDone.length) out.push("Prep Done (" + prepDone.join(", ") + ")");
  if (prepSkip.length) out.push("Prep Skipped (" + prepSkip.join(", ") + ")");
  if (segments.length) out.push(segments.join(" | "));
  if (lg.rpe) out.push("RPE " + lg.rpe);
  if (userNote) out.push(/^note:/i.test(userNote) ? userNote : ("Note: " + userNote));
  return out.join(" | ");
}

function summarizeSubExercisesDraft(lg) {
  var items = lg.subItems || [], parts = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (lg.weightedCount > 0 && !it.isWeighted && !it.expandedLog) continue;
    if (it.status === "skipped") { parts.push(it.label + ": Skip"); continue; }
    parts.push(it.label + " (" + formatCompactItemSets(it) + ")");
  }
  return parts.join(" \u2022 ");
}

Object.assign(Core, {
  splitOutsideParens: splitOutsideParens,
  parseRowSubExercises: parseRowSubExercises,
  buildMultiExerciseState: buildMultiExerciseState,
  formatCompactItemSets: formatCompactItemSets,
  serializeSubExercisesNote: serializeSubExercisesNote,
  summarizeSubExercisesDraft: summarizeSubExercisesDraft
});
})(typeof window !== "undefined" ? window : globalThis);
