/* Schaal 2027 Workout Cockpit PWA - Modality Parsers & Per-Rep Swim Telemetry Helpers */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;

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
  var mhr = txt.match(/\b(\d{2,3})\s*(?:-|\u2013|to)\s*(\d{2,3})\s*bpm\b/i) || txt.match(/(?:<=|<|cap\s*<=?|@|hr\s*[:=~]?)\s*(\d{2,3})\s*bpm\b/i);
  var hr = mhr ? (mhr[2] ? Math.round((Number(mhr[1]) + Number(mhr[2])) / 2) : Number(mhr[1])) : 0;
  return { rpe: Math.min(10, Math.max(1, rpe)), hr: hr };
}

function detectLoggerMode(session, el) {
  var bName = el.blockName || "", rx = el.prescription || "", cal = el.calibratedTarget || "", mf = el.modalityFocus || "";
  var head = [bName, rx].join(" "), txt = [bName, rx, cal, mf].join(" ");
  var sk = (session && session.modalityKey) || "";
  var isMobBlock = (sk === "mobility" || /\b(?:mobility|pancake|pike|bridge\s+toolkit|shoulder\s+toolkit|ankle\s+stiffness|ankle\s+stack|ankle\s+sit|unloaded\s+joint\s+glides?)\b/i.test(mf + " " + bName)) &&
    !/\b(?:peloton|zone\s*2|z2\b|erg\b)\b/i.test(bName);

  if (sk === "swim" || /\b\d+\s*[x\u00d7]\s*\d+\s*(?:y|yd|yds|m)\b/i.test(head) ||
      (!isMobBlock && /\b(?:per\s+\d+\s*(?:y|m)\b|str\/25|udk\b|aquatic|swim-?down|broken-?\d+\s*fly)\b/i.test(txt))) {
    return "swim";
  }
  if (/\b\d+(?:\.\d+)?\s*(?:lbs?|#)\b/i.test(txt) && !/\bstr\/25|per\s+\d+\s*[ym]\b/i.test(txt)) {
    return isMobBlock ? "mobility" : "strength";
  }
  if (sk === "aerobic" || /\b(?:peloton|watt|cadence|zone\s*2|z2\b|erg\b)\b/i.test(txt) ||
      (!isMobBlock && /\b(?:brisk\s+walk|treadmill|jog)\b/i.test(head))) {
    return "aerobic";
  }
  if (isMobBlock || /\b(?:pancake|stretch|mobility|stiffness|glides?|hold\b|per\s+side|\/side\b)\b/i.test(txt)) {
    return "mobility";
  }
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
  var distLabel = distNum + distUnit, lenUnit = "25" + distUnit;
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
    splitBadge = mColonRng[1] + "\u2013" + mColonRng[2] + "/" + distLabel; stepTenths = 1;
  } else if (mSecRng) {
    splitTenths = Math.round((parseTimeTenths(mSecRng[1]) + parseTimeTenths(mSecRng[2])) / 2);
    splitBadge = mSecRng[1] + "\u2013" + mSecRng[2] + "s/" + distLabel; stepTenths = 1;
  } else if (mColonOne) {
    splitTenths = parseTimeTenths(mColonOne[1]); splitBadge = fmtTenths(splitTenths); stepTenths = 1;
  } else if (mSecOne) {
    splitTenths = parseTimeTenths(mSecOne[1]); splitBadge = fmtTenths(splitTenths); stepTenths = 1;
  } else if (mMinRng) {
    splitTenths = Math.round((parseTimeTenths(mMinRng[1]) + parseTimeTenths(mMinRng[2])) / 2);
    splitBadge = mMinRng[1] + "\u2013" + mMinRng[2]; stepTenths = 5;
  }
  if (!splitTenths) splitTenths = distNum <= 25 ? 145 : (distNum <= 50 ? 320 : (distNum <= 75 ? 495 : (distNum <= 100 ? 700 : Math.round(distNum * 7.5))));

  var strokesVal = "";
  var mStr = clean.match(/(\d+)(?:\s*(?:-|\u2013|to)\s*(\d+))?\s*(?:str(?:okes?)?\s*(?:\/\s*(?:25[ym]?|len(?:gth)?)|per\s*(?:25[ym]?|len(?:gth)?))|spl\b|strokes?\b(?!\s*(?:rate|cue|feel|focus|drill|only)))/i);
  if (mStr) {
    var sv = mStr[2] ? Math.round((Number(mStr[1]) + Number(mStr[2])) / 2) : Number(mStr[1]);
    if (sv > 0 && sv <= 35) strokesVal = String(sv);
  }
  var isFly = /\bfly\b|butterfly/i.test(clean);
  var strokeUnit = "str/" + lenUnit;
  var strokeTitle = isFly ? ("FLY STROKES / LEN (" + strokeUnit + ")") : ("STROKES / LEN (" + strokeUnit + ")");
  var defaultStrokeSeed = isFly ? 9 : 13;

  var udkVal = 0;
  var mUdk = clean.match(/(\d+)(?:\s*(?:-|\u2013|to)\s*(\d+))?\s*(?:udk\b|dolphin\s*kicks?)/i);
  if (mUdk) udkVal = mUdk[2] ? Math.round((Number(mUdk[1]) + Number(mUdk[2])) / 2) : Number(mUdk[1]);

  var rh = extractRpeAndHr(clean, 7.5);
  return {
    plannedReps: Math.min(40, plannedReps), distNum: distNum, distUnit: distUnit, distLabel: distLabel,
    isFly: isFly, cycleBadge: cycleBadge, splitBadge: splitBadge, splitTenths: splitTenths, stepTenths: stepTenths,
    strokesVal: strokesVal, strokeUnit: strokeUnit, strokeTitle: strokeTitle, defaultStrokeSeed: defaultStrokeSeed,
    udkVal: udkVal, hr: rh.hr, rpe: rh.rpe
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

function cleanStrokeStr(v) {
  if (v == null) return "";
  var s = String(v).trim();
  return (!s || s === "0") ? "" : s.replace(/[^0-9./\-]/g, "");
}

function stepStrokeValue(curStr, dir, seed) {
  var s = cleanStrokeStr(curStr);
  if (!s) return dir > 0 ? String(seed || 10) : "";
  if (s.indexOf("/") !== -1) {
    var parts = s.split("/"), last = parseFloat(parts[parts.length - 1]);
    if (!isNaN(last)) { parts[parts.length - 1] = String(Math.max(1, Math.round((last + dir) * 10) / 10)); return parts.join("/"); }
    return s;
  }
  var n = parseFloat(s);
  if (isNaN(n)) return dir > 0 ? String(seed || 10) : "";
  var next = Math.round((n + dir) * 10) / 10;
  return next <= 0 ? "" : String(next);
}

function normalizeSwimReps(rawReps, fallbackHr, legacyCountUnit) {
  if (!Array.isArray(rawReps) || !rawReps.length) return [];
  var isLegacyUdk = /udk/i.test(String(legacyCountUnit || ""));
  return rawReps.map(function (r) {
    var st = r.strokes != null ? cleanStrokeStr(r.strokes) : (!isLegacyUdk && r.count > 0 ? String(r.count) : "");
    var udk = r.udk != null ? (Number(r.udk) || 0) : (isLegacyUdk && r.count > 0 ? Number(r.count) : 0);
    var hr = r.hr != null ? (Number(r.hr) || 0) : (Number(fallbackHr) || 0);
    return { splitTenths: Math.max(10, Number(r.splitTenths) || 600), strokes: st, hr: Math.max(0, hr), udk: Math.max(0, udk) };
  });
}

function summarizeLoggerState(lg) {
  if (!lg) return "";
  if (lg.mode === "swim" && Array.isArray(lg.reps)) {
    return normalizeSwimReps(lg.reps, lg.hr, lg.countUnit).map(function (r, i) {
      var t = [fmtTenths(r.splitTenths)];
      if (r.strokes) t.push(r.strokes + " str");
      if (r.hr > 0) t.push(r.hr + " bpm");
      if (r.udk > 0) t.push(r.udk + " UDK");
      return "#" + (i + 1) + " " + t.join(", ");
    }).join("; ");
  }
  if (lg.mode === "aerobic") return lg.durationMin + " min" + (lg.watts > 0 ? " @ " + lg.watts + "W" : "") + (lg.hr > 0 ? " (" + lg.hr + " bpm)" : "");
  return Core.summarizeSubExercisesDraft ? Core.summarizeSubExercisesDraft(lg) : "";
}

function buildTrimmedPwaStateJson(lg, userNote) {
  if (!lg || typeof lg !== "object") return "";
  var clean = { v: 5, parserRev: 2, mode: lg.mode || "swim" };
  if (lg.rpe !== undefined) clean.rpe = lg.rpe;
  if (userNote) clean.userNote = userNote;
  if (clean.mode === "swim") {
    var reps = normalizeSwimReps(lg.reps, lg.hr, lg.countUnit);
    clean.reps = reps.map(function (r) {
      var cr = { splitTenths: r.splitTenths };
      if (r.strokes) cr.strokes = r.strokes;
      if (r.hr > 0) cr.hr = r.hr;
      if (r.udk > 0) cr.udk = r.udk;
      return cr;
    });
  } else if (clean.mode === "aerobic") {
    clean.durationMin = lg.durationMin;
    if (lg.watts > 0) clean.watts = lg.watts;
    if (lg.hr > 0) clean.hr = lg.hr;
  } else if (Array.isArray(lg.subItems)) {
    clean.activeExIdx = lg.activeExIdx || 0;
    clean.subItems = lg.subItems.map(function (it) {
      var ci = { label: it.label || "", status: it.status || "complete", isWeighted: Boolean(it.isWeighted) };
      if (it.code) ci.code = it.code;
      if (it.unitSuffix && it.unitSuffix !== "lb") ci.unitSuffix = it.unitSuffix;
      if (it.weightStepLb) ci.weightStepLb = it.weightStepLb;
      if (it.expandedLog) ci.expandedLog = true;
      if (it.userWeighted) ci.userWeighted = true;
      if (Array.isArray(it.sets)) ci.sets = it.sets;
      return ci;
    });
  }
  return JSON.stringify(clean);
}

function formatCompactSwimText(lg, reps, userNote) {
  var u = lg.strokeUnit || "str/25y", n = reps.length;
  if (!n) return "Completed" + (lg.rpe ? (" | RPE " + lg.rpe) : "") + (userNote ? (" | Note: " + userNote) : "");

  if (n === 1 && (lg.plannedReps || 1) > 1) {
    var r0 = reps[0], ex0 = [];
    if (r0.strokes) ex0.push(r0.strokes + " " + u);
    if (r0.hr > 0) ex0.push("Avg HR " + r0.hr + " bpm");
    if (r0.udk > 0) ex0.push(r0.udk + " UDK");
    var s0 = "Completed " + lg.plannedReps + " x " + lg.distLabel + ": Avg " + fmtTenths(r0.splitTenths) + (ex0.length ? (" (" + ex0.join(", ") + ")") : "");
    if (lg.rpe) s0 += " | RPE " + lg.rpe;
    if (userNote) s0 += (/^note:/i.test(userNote) ? (" | " + userNote) : (" | Note: " + userNote));
    return s0;
  }

  var st0 = reps[0].strokes, udk0 = reps[0].udk, hr0 = reps[0].hr;
  var sameSt = Boolean(st0), sameUdk = udk0 > 0, anySt = false, anyUdk = false, anyHr = false, sameHr = hr0 > 0;
  var sumT = 0, sumHr = 0, nHr = 0;
  for (var i = 0; i < n; i++) {
    var ri = reps[i];
    sumT += ri.splitTenths;
    if (ri.strokes) anySt = true;
    if (ri.strokes !== st0) sameSt = false;
    if (ri.udk > 0) anyUdk = true;
    if (ri.udk !== udk0) sameUdk = false;
    if (ri.hr > 0) { anyHr = true; sumHr += ri.hr; nHr++; }
    if (ri.hr !== hr0) sameHr = false;
  }
  if (n === 1) { sameSt = false; sameUdk = false; sameHr = false; }

  var hdrShared = [];
  if (sameSt) hdrShared.push("all " + st0 + " " + u);
  if (sameUdk) hdrShared.push("all " + udk0 + " UDK");
  if (sameHr) hdrShared.push("all " + hr0 + " bpm");
  var prefix = "Completed " + n + " x " + (lg.distLabel || "rep") + (hdrShared.length ? (" (" + hdrShared.join(", ") + ")") : "") + ": ";

  var hasPerRepParen = (anySt && !sameSt) || (anyUdk && !sameUdk) || (anyHr && !sameHr);
  var repBody = "";
  if (!hasPerRepParen) {
    var allSubMin = reps.every(function (r) { return r.splitTenths < 600; });
    repBody = reps.map(function (r, idx) {
      var fs = fmtTenths(r.splitTenths);
      return (allSubMin && n > 1 && idx < n - 1) ? fs.replace(/s$/, "") : fs;
    }).join(", ");
  } else {
    repBody = reps.map(function (r, idx) {
      var p = [];
      if (r.strokes && !sameSt) p.push(r.strokes + " str");
      if (r.hr > 0 && !sameHr) p.push(r.hr + " bpm");
      if (r.udk > 0 && !sameUdk) p.push(r.udk + " UDK");
      var tag = n > 1 ? ("#" + (idx + 1) + " ") : "";
      return tag + fmtTenths(r.splitTenths) + (p.length ? (" (" + p.join(", ") + ")") : "");
    }).join(", ");
  }

  var rollups = [];
  if (n > 1) rollups.push("Avg " + fmtTenths(Math.round(sumT / n)));
  if (nHr > 1 && !sameHr) rollups.push("Avg HR " + Math.round(sumHr / nHr) + " bpm");
  if (lg.rpe) rollups.push("RPE " + lg.rpe);

  var out = prefix + repBody + (rollups.length ? (" | " + rollups.join(", ")) : "");
  if (userNote) out += (/^note:/i.test(userNote) ? (" | " + userNote) : (" | Note: " + userNote));
  return out;
}

function serializeStateBundle(lg, explicitNote) {
  var userNote = String(explicitNote !== undefined ? explicitNote : (lg && lg.notes || "")).trim();
  var stateJson = buildTrimmedPwaStateJson(lg, userNote);
  var human = "";
  if (lg.mode === "swim") {
    var reps = normalizeSwimReps(lg.reps, lg.hr, lg.countUnit);
    human = formatCompactSwimText(lg, reps, userNote);
  } else if (lg.mode === "aerobic") {
    var ap = ["Completed " + lg.durationMin + " min"];
    if (lg.watts > 0) ap.push("Avg " + lg.watts + " W");
    if (lg.hr > 0) ap.push("Avg HR " + lg.hr + " bpm");
    if (lg.rpe) ap.push("RPE " + lg.rpe);
    human = ap.join(", ") + (userNote ? (" | Note: " + userNote) : "");
  } else {
    human = Core.serializeSubExercisesNote ? Core.serializeSubExercisesNote(lg, userNote) : (userNote || "Completed");
  }
  return { actualNotes: Core.sanitizeNote(human), pwaStateJson: stateJson };
}

function serializeStateCore(lg, explicitNote) {
  return serializeStateBundle(lg, explicitNote).actualNotes;
}

Object.assign(Core, {
  parseTimeTenths: parseTimeTenths, fmtTenths: fmtTenths, detectLoggerMode: detectLoggerMode,
  parseSwimSpec: parseSwimSpec, parseStrengthSpec: parseStrengthSpec, parseAerobicSpec: parseAerobicSpec,
  cleanStrokeStr: cleanStrokeStr, stepStrokeValue: stepStrokeValue, normalizeSwimReps: normalizeSwimReps,
  summarizeLoggerState: summarizeLoggerState, buildTrimmedPwaStateJson: buildTrimmedPwaStateJson,
  formatCompactSwimText: formatCompactSwimText, serializeStateBundle: serializeStateBundle, serializeStateCore: serializeStateCore,
  serializeDraftBundle: function (dr) { return (dr && typeof dr === "object") ? serializeStateBundle(dr, String(dr.notes || "").trim()) : { actualNotes: "", pwaStateJson: "" }; },
  serializeDraftStateToNotes: function (dr) { return (dr && typeof dr === "object") ? serializeStateBundle(dr, String(dr.notes || "").trim()).actualNotes : ""; }
});
})(typeof window !== "undefined" ? window : globalThis);
