/* Schaal 2027 Workout Cockpit PWA - Sub-Exercise & Mobility Parser Engine (v10 / parserRev 2) */
(function (root) {
"use strict";
var Core = root.SchaalAppCore;
if (!Core) return;

function firstTopColonIdx(str, maxScan) {
  var lim = Math.min(str.length, maxScan || 240), depth = 0;
  for (var i = 0; i < lim; i++) {
    var ch = str[i];
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (ch === ":" && depth === 0) return i;
  }
  return -1;
}

function extractRestCue(txt) {
  var s = String(txt || "");
  var mA = s.match(/(\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?))\s*rest\b/i);
  if (mA) return mA[1].replace(/\s+/g, "") + " rest";
  var mB = s.match(/\brest\s*[:=~]?\s*(\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?))\b/i);
  return mB ? (mB[1].replace(/\s+/g, "") + " rest") : "";
}

function isCircuitWrapperHead(head) {
  return /^(?:complete\s+|perform\s+)?(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(?:sets?|rounds?|cycles?)(?:\s*(?:\(([^)]*)\)|[,@\-\u2013\u2014]\s*([\s\S]+)))?$/i.exec(String(head || "").trim());
}

function stripPreambleAndHoist(rawText) {
  var s = String(rawText || "").trim(), shSets = 0, shRest = "";
  if (!s) return { body: "", sharedSets: 0, sharedRest: "" };
  var c1 = firstTopColonIdx(s, 240);
  if (c1 > 3) {
    var h1 = s.slice(0, c1).trim(), t1 = s.slice(c1 + 1).trim();
    var isSt = /^(?:PEAK\s+)?[A-E][1-4]\b/i.test(h1) || /^\(\d{1,2}\)/.test(h1);
    if (!isSt && !isCircuitWrapperHead(h1) && t1) {
      var tBlk = /^(?:PEAK\s+|Add-On\s*:\s*|FULL\s+[^:]{2,42}:\s*)?(?:[A-E][1-4]\b|\(\d{1,2}\)|\d{1,2}\)\s|\d+\s*(?:sets?|rounds?)\b[^:]{0,36}:)/i.test(t1);
      var tMul = /(?:->|=>|\u2192|;|\||\bpaired\s+w(?:ith|\/)|,\s*\(\d{1,2}\))/i.test(t1) && !/\b\d+\s*(?:sets?|[x\u00d7]\s*\d+|reps?|lbs?)\b/i.test(h1);
      var hBan = /\b(?:session\s*#|moderation|protocol|guardrail|note\b|post-swim|pre-deadlift|handbook|reminder|at\s+pbac)\b/i.test(h1);
      if (tBlk || tMul || hBan) s = t1;
    }
  }
  var c2 = firstTopColonIdx(s, 120);
  if (c2 > 2) {
    var h2 = s.slice(0, c2).trim(), t2 = s.slice(c2 + 1).trim(), mW = isCircuitWrapperHead(h2);
    if (mW && t2) {
      shSets = Number(mW[2] || mW[1]) || 0;
      shRest = extractRestCue(mW[3] || mW[4] || "");
      s = t2;
    }
  }
  return { body: s, sharedSets: shSets, sharedRest: shRest };
}

function isProseTimeRamp(rawText) {
  var s = String(rawText || "").trim();
  if (!/^(?:complete\s+|perform\s+)?\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*-?\s*(?:min|minutes?)\b/i.test(s)) return false;
  return !/(?:->|=>|\u2192|;|\||\b[A-E][1-4]\b|\(\d{1,2}\)|\b\d+\s*(?:sets?|rounds?)\b|\b\d+\s*[x\u00d7]\s*\d+|\b\d+(?:\.\d+)?\s*(?:lbs?|#)\b)/i.test(s);
}

function isMobilityContext(session, el) {
  var bName = String((el && el.blockName) || "");
  if (/\b(?:cmj|countermovement\s+jump|vertical\s+jump|1rm\b|deadlift|weighted\s+pull-?up|split\s+squat|chest-?supported\s+row|lat\s+pulldown|bench\s+press)\b/i.test(bName)) return false;
  if (((session && session.modalityKey) || "") === "mobility") return true;
  var hdr = [el && el.modalityFocus || "", bName].join(" ");
  return /\b(?:mobility|pancake|pike|bridge|stretch|stiffness|glides?|warm-?up|ramp|activation|prep|foam\s*roll|ankle\s+sit|ankle\s+stack|toolkit|couch\s+stretch|sciatic|sliders?|cars\b)\b/i.test(hdr);
}

function splitOutsideParens(text) {
  var s = stripPreambleAndHoist(text).body;
  if (!s) return [];
  if (isProseTimeRamp(s)) return [s];
  var parts = [], buf = "", depth = 0, n = s.length, i = 0;
  function flush() {
    var t = buf.trim().replace(/^[,;|+\-\u2013\u2014>\s]+/, "").replace(/[,;|+\s]+$/, "").trim();
    if (t) parts.push(t);
    buf = "";
  }
  while (i < n) {
    if (!buf.trim() && depth === 0) {
      var mL = s.slice(i).match(/^(?:\(\d{1,2}\)|\d{1,2}\))\s+/);
      if (mL) { i += mL[0].length; continue; }
    }
    var ch = s[i];
    if (ch === "(" || ch === "[") { depth++; buf += ch; i++; continue; }
    if (ch === ")" || ch === "]") { depth = Math.max(0, depth - 1); buf += ch; i++; continue; }
    if (depth === 0) {
      var rest = s.slice(i);
      var mArr = rest.match(/^(?:\s*(?:->|=>|\u2192)\s*)/);
      if (mArr) { flush(); i += mArr[0].length; continue; }
      if (ch === ";" || ch === "|") { flush(); i++; continue; }
      if (/\s/.test(ch) && buf.trim()) {
        var mPair = rest.match(/^\s+(?:paired\s+w(?:ith|\/)|superset(?:ted)?\s+w(?:ith|\/)|alternating\s+w(?:ith|\/))\s+/i);
        if (mPair) { flush(); i += mPair[0].length; continue; }
        var mInNum = rest.match(/^\s+\([2-9]\)\s+/);
        if (mInNum) { flush(); i += mInNum[0].length; continue; }
      }
      if (ch === "+" && i > 0 && /\s/.test(s[i - 1])) {
        var pTail = buf.trim().slice(-14), aPlus = rest.slice(1).trim();
        var isAdd = /^@|(?:@|w\/|with|to|[-\u2013])\s*$/i.test(pTail) ||
          /^\d+(?:\.\d+)?\s*(?:(?:[-\u2013]|to)\s*\+?\d+(?:\.\d+)?\s*)?(?:lbs?\b|#)/i.test(aPlus);
        var isPnf = /^\d+\s*[x\u00d7]\s*\d+\s*s\s+(?:press|contraction|push|sink|passive|iso)\b/i.test(aPlus);
        if (!isAdd && !isPnf && /\s/.test(rest[1] || "")) { flush(); i += 2; continue; }
      }
      if (ch === ",") {
        var rawA = rest.slice(1), ac = rawA.trim(), wsL = rawA.length - ac.length;
        var mNum = ac.match(/^(?:\(\d{1,2}\)|\d{1,2}\))\s+/);
        if (mNum) { flush(); i += 1 + wsL + mNum[0].length; continue; }
        var stCode = /^(?:PEAK\s+|Add-On\s*:\s*)?[A-E][1-4]\b(?:\s*[:.\-\u2013\u2014]|\s+[A-Za-z~@\d(])/i.test(ac);
        var stAdd = /^Add-On\s*:\s*/i.test(ac);
        var stDose = /^(?:\d+\s*(?:sets?\s*[x\u00d7]|[x\u00d7])\s*\d+|\d+\s*(?:s|sec)\s+[A-Z][a-z]{2,})/i.test(ac) &&
          !/^\d+\s*(?:s|sec|m|min)\s*(?:rest|pause|hold|bottom|top|eccentric|iso\b|each\b|per\b)\b/i.test(ac);
        var stNam = /^[A-Za-z][A-Za-z0-9\s\-\/']{3,36}?\b\d+\s*(?:sets?\s*[x\u00d7]?|[x\u00d7])\s*\d+/i.test(ac) &&
          !/^(?:tempo|rest|pause|hold|each|per|cap|goal|rpe|rir|or\b)\b/i.test(ac);
        if (stCode || stAdd || stDose || stNam) { flush(); i++; continue; }
      }
    }
    buf += ch; i++;
  }
  flush();
  return parts;
}

function stripDosageFragments(str) {
  var np = String(str || "").replace(/\([^)]*\)/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  np = np.replace(/^(?:\(\d{1,2}\)|\d{1,2}\))\s+/, "");
  np = np.replace(/^\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:sets?|rounds?)(?:\s*(?:\/\s*|\bper\s+)(?:side|leg|arm|angle))?\s*(?:[x\u00d7]\s*\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?|reps?)?(?:\s*(?:\/\s*|\bper\s+)(?:side|leg|arm|angle))?)?\s*(?:of\s+|:\s*)?/i, "");
  np = np.replace(/^\d+\s*[x\u00d7]\s*\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?|reps?)?(?:\s*(?:\/\s*|\bper\s+)(?:side|leg|arm|angle))?\s+/i, "");
  if (!/^\d{2,3}\/\d{2,3}\b/.test(np) && !/^\d+\s*-\s*way\b/i.test(np)) {
    np = np.replace(/^\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?(?:\s*-\s*|\s+)?(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?|reps?)?(?:\s*(?:\/\s*|\bper\s+)(?:side|leg|arm|angle))?\s+/i, "");
  }
  np = np.replace(/^@\s*(?:\+?\d|\bBW\b|\bbodyweight\b)[\s\S]*$/i, "");
  np = np
    .replace(/\s+(?:\d+\s*(?:[-\u2013]|to)\s*\d+|\d+)\s*(?:sets?\b|rounds?\b|[x\u00d7]\s*\d+)[\s\S]*$/i, "")
    .replace(/\s*(?:@|~)\s*(?:\+?\d|\bBW\b|\bbodyweight\b)[\s\S]*$/i, "")
    .replace(/\s+\d+(?:\.\d+)?\s*(?:lbs?|#)[\s\S]*$/i, "")
    .replace(/\s*[-\u2013\u2014]+\s*(?:forward|inward|outward)\b[\s\S]*$/i, "")
    .replace(/\b(?:full\s+BW|[1-6][0-5][0-5X][0-5]\s*tempo|3011|3410|2410|2310|6240)\b/gi, "")
    .replace(/(?:\s*\/\s*|\s+per\s+)(?:side|leg|arm|angle)\s*$/i, "")
    .trim();
  return np.replace(/^[,;:\-\u2013\u2014\s]+/, "").replace(/[,;:\-\u2013\u2014\s]+$/, "").trim();
}

function cleanExerciseLabel(seg, fallbackName, idx) {
  var s = String(seg || "").trim(), code = "";
  s = s.replace(/^\d+(?:\.\d+)?h\s+[A-Za-z\s\-]{3,28}:\s*/i, "").replace(/^(?:\(\d{1,2}\)|\d{1,2}\))\s+/, "");
  if (/^Add-On\s*:\s*/i.test(s)) s = s.replace(/^Add-On\s*:\s*/i, "").trim();
  var mCode = s.match(/^((?:PEAK\s+)?[A-E][1-4])\b\s*[:.\-\u2013\u2014]?\s*/i);
  if (mCode) { code = mCode[1].toUpperCase().replace(/\s+/g, " "); s = s.slice(mCode[0].length).trim(); }
  var name = "", cIdx = firstTopColonIdx(s, 72);
  if (cIdx > 1) {
    var left = s.slice(0, cIdx).trim(), right = s.slice(cIdx + 1).trim(), rClean = stripDosageFragments(right);
    var isSec = /\b(?:pair|add-on|finisher|prep|block|circuit|stack|part|superset|contrast|toolkit|series)\b/i.test(left);
    if (!/^\d/.test(left) && (!rClean || (!isSec && rClean.length < 3))) name = stripDosageFragments(left) || left;
    else if (rClean && rClean.length >= 3) {
      var mIC = right.match(/^((?:PEAK\s+)?[A-E][1-4])\b\s*[:.\-\u2013\u2014]?\s*/i);
      if (mIC && !code) { code = mIC[1].toUpperCase().replace(/\s+/g, " "); rClean = stripDosageFragments(right.slice(mIC[0].length)); }
      name = rClean;
    } else name = stripDosageFragments(left);
  } else name = stripDosageFragments(s);

  var okDig = /^\d{2,3}\/\d{2,3}\s+[A-Za-z]/.test(name) || /^\d+\s*-\s*way\s+[A-Za-z]/i.test(name);
  if (!name || (/^\d/.test(name) && !okDig) || name.length < 2) name = code ? ("Station " + code) : (fallbackName || ("Exercise " + (idx + 1)));
  else if (code && name.toUpperCase().indexOf(code) !== 0) name = code + " " + name;
  return { code: code, label: name };
}

function seedItemSets(tSets, rDef, hasWt, wDef, slW) {
  var cnt = Math.max(1, Math.min(12, Number(tSets) || 1)), rv = Math.max(1, Number(rDef) || 1), out = [], sw = Array.isArray(slW) ? slW : [];
  for (var k = 0; k < cnt; k++) out.push({ reps: rv, weightLb: hasWt ? (sw.length ? sw[Math.min(k, sw.length - 1)] : Math.max(0, Number(wDef) || 0)) : 0 });
  return out;
}

function parseSegmentSpec(seg, fallbackTitle, idx, opts) {
  opts = opts || {};
  var txt = String(seg || "").trim();
  var work = txt.replace(/\(\s*or\s+([^)]+)\)/gi, " ").replace(/\[\s*or\s+([^\]]+)\]/gi, " ");
  var meta = opts.isTimeBlock ? { code: "", label: String(fallbackTitle || "Mobility Block").trim() } : cleanExerciseLabel(work, fallbackTitle, idx);
  if (opts.isTimeBlock) {
    var mTb = work.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*-?\s*(?:min|minutes?)\b/i);
    var tbM = mTb ? (Number(mTb[2] || mTb[1]) || 8) : 8;
    return {
      key: "ex_" + idx, index: idx, code: "", label: meta.label, rawSegment: txt, rxSummary: tbM + " min block",
      pnfCompact: "", sideUnit: "", isWeighted: false, allowBwZero: false, isHold: true, isTimeBlock: true,
      unitSuffix: "lb", repUnit: "min", repStep: 1, loadHintStep: 2.5, targetSets: 1, repsDefault: tbM,
      weightDefaultLb: 0, weightStepLb: 2.5, status: "complete", activeSetIdx: 0, sets: [{ reps: tbM, weightLb: 0 }]
    };
  }

  var restCue = extractRestCue(work) || opts.sharedRest || "";
  work = work
    .replace(/\b\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?)\s*rest\b/gi, " ")
    .replace(/\brest\s*[:=~]?\s*\d+(?:\s*(?:[-\u2013]|to)\s*\d+)?\s*(?:s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?)\b/gi, " ");

  var mTmp = work.match(/\b([1-6][0-5][0-5X][0-5])\s*tempo\b/i) || work.match(/(?:@|\[)\s*([1-6][0-5][0-5X][0-5])\b\]?/i);
  var tempoCue = mTmp ? (mTmp[1].toUpperCase() + " tempo") : "";
  work = work.replace(/\b[1-6][0-5][0-5X][0-5]\s*tempo\b/gi, " ").replace(/(?:@|\[)\s*[1-6][0-5][0-5X][0-5]\b\]?/gi, " ");

  var wtC = work.replace(/\b\d[\d,]*\s*(?:[-\u2013]\s*\d[\d,]*\s*)?lb-r(?:eps?)?\b/gi, " ");
  var wtTail = "(?:\\s*(?:DB|KB|added|ext|tot|per\\s+(?:leg|arm|hand)|\\/(?:leg|arm)))?";
  var mBwR = wtC.match(new RegExp("(?:@|~|\\bwith)\\s*(?:BW|bodyweight)\\s*(?:[-\\u2013]|to|->)\\s*\\+?(\\d+(?:\\.\\d+)?)\\s*(?:lbs?|#)" + wtTail, "i"));
  var mSlW = !mBwR ? wtC.match(new RegExp("@\\s*\\+?(\\d+(?:\\.\\d+)?(?:\\s*\\/\\s*\\+?\\d+(?:\\.\\d+)?)+)\\s*(?:lbs?|#)" + wtTail, "i")) : null;
  var mRgW = (!mBwR && !mSlW) ? wtC.match(new RegExp("(?:@|~|\\bweight(?:\\s+of)?|\\bwith)?\\s*\\+?(\\d+(?:\\.\\d+)?)\\s*(?:[-\\u2013]|to|->)\\s*\\+?(\\d+(?:\\.\\d+)?)\\s*(?:lbs?|#)" + wtTail, "i")) : null;
  var mSgW = (!mBwR && !mSlW && !mRgW) ? wtC.match(new RegExp("(?:@|~|\\+)?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:lbs?|#)" + wtTail, "i")) : null;
  var bwOnly = !mBwR && /\bfull\s+BW\b|\bunweighted\b|\bbodyweight\s+only\b/i.test(wtC) && !/\+\s*\d+\s*lb|\badded\b|\bDB\b|\bKB\b/i.test(wtC);

  var hasWt = false, bw0 = false, wDef = 0, slW = [], uSuf = "lb", wtPh = "";
  if (!bwOnly && (mBwR || mSlW || mRgW || mSgW)) {
    hasWt = true;
    if (mBwR) { bw0 = true; wDef = Number(mBwR[1]) || 0; wtPh = mBwR[0]; }
    else if (mSlW) { slW = mSlW[1].split("/").map(function (v) { return Number(v.replace(/[^\d.]/g, "")) || 0; }); wDef = slW[slW.length - 1] || 0; wtPh = mSlW[0]; }
    else if (mRgW) { wDef = Number(mRgW[2] || mRgW[1]) || 0; wtPh = mRgW[0]; }
    else if (mSgW) { wDef = Number(mSgW[1]) || 0; wtPh = mSgW[0]; }
    if (/per\s+leg|\/leg/i.test(wtPh) || /@\s*[^,;()]{0,24}(?:per\s+leg|\/leg)/i.test(wtC)) uSuf = "lb/leg";
    else if (/per\s+(?:arm|hand)|\/arm/i.test(wtPh) || /@\s*[^,;()]{0,24}(?:per\s+(?:arm|hand)|\/arm)/i.test(wtC)) uSuf = "lb/arm";
    else if (/\+\s*\d+(?:\.\d+)?\s*lb|\badded\b/i.test(wtC)) uSuf = "lb added";
  } else if (!bwOnly && idx === 0 && opts.targetHint) {
    var thC = String(opts.targetHint).replace(/\b\d[\d,]*\s*(?:[-\u2013]\s*\d[\d,]*\s*)?lb-r(?:eps?)?\b/gi, " ");
    var mTh = thC.match(/@\s*\+?(\d+(?:\.\d+)?)(?:\s*(?:[-\u2013]|to)\s*\+?(\d+(?:\.\d+)?))?\s*(?:lbs?|#)/i);
    if (mTh) { hasWt = true; wDef = Number(mTh[2] || mTh[1]) || 0; }
  }

  var dWork = wtPh ? wtC.replace(wtPh, " ") : wtC;
  var mSide = dWork.match(/(?:\/\s*(side|leg|arm|angle)|\bper\s+(side|leg|arm|angle)|\beach\s+(side|leg|arm))\b/i);
  var sideU = mSide ? String(mSide[1] || mSide[2] || mSide[3]).toLowerCase() : "";
  var parens = [];
  var outer = dWork.replace(/\(([^)]*)\)/g, function (_m, inn) {
    var t = inn.replace(/^[,;\s]+/, "").replace(/[,;\s]+$/, "").trim();
    if (t) parens.push(t);
    return " ";
  }).replace(/\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:PEAK\s+)?[A-E][1-4]\b\s*/i, "");

  var tSets = 0, rDef = 0, rLbl = "", isHold = false, repU = "reps", pauseCue = "", pnfC = "";
  var mSXR = outer.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(?:(?:sets?|rounds?)(?:\s*\/\s*(?:side|leg|arm|angle))?\s*[x\u00d7]\s*|[x\u00d7]\s*)(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*-?\s*(s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?|reps?)?\b/i);
  var mSO = outer.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(?:sets?|rounds?)\b/i);

  if (mSXR) {
    tSets = Number(mSXR[2] || mSXR[1]) || 1;
    var rL = Number(mSXR[3]) || 1, rH = mSXR[4] ? Number(mSXR[4]) : rL;
    rDef = rH; rLbl = rH !== rL ? (rL + "\u2013" + rH) : String(rH);
    var u0 = (mSXR[5] || "").toLowerCase();
    if (u0 === "s" || u0.indexOf("sec") === 0) { isHold = true; repU = "sec"; }
    else if (u0 === "m" || u0.indexOf("min") === 0) { isHold = true; repU = "min"; }
  } else {
    if (mSO) tSets = Number(mSO[2] || mSO[1]) || 1;
    var nsO = mSO ? outer.replace(mSO[0], " ").trim() : outer;
    var mRW = nsO.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(?:reps?|jumps?|throws?|swings?|sliders?|bounces?)\b/i);
    var mHM = nsO.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*-?\s*(?:m|min|minutes?)\b(?!\s*\/)/i);
    var mHS = nsO.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*-?\s*(?:s|sec|seconds?)\b/i);
    var mSR = (!mHS && !mHM) ? nsO.match(/(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*\/\s*(?:side|leg|arm|angle)\b/i) : null;
    var mLead = (!mRW && !mHM && !mHS && !mSR && !/^\d{2,3}\/\d{2,3}\b/.test(nsO) && !/^\d+\s*-\s*way\b/i.test(nsO))
      ? nsO.match(/^(?:\(\d{1,2}\)\s*)?(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s+([A-Za-z][A-Za-z\-]*)/) : null;
    if (mLead && /^(?:s|sec|seconds?|m|min|minutes?|sets?|rounds?|cycles?|lbs?)$/i.test(mLead[3])) mLead = null;
    if (mRW || mSR || mLead) {
      var mr = mRW || mSR || mLead, l1 = Number(mr[1]) || 8, h1 = mr[2] ? Number(mr[2]) : l1;
      rDef = h1; rLbl = h1 !== l1 ? (l1 + "\u2013" + h1) : String(h1);
    } else if (mHM) {
      var ml = Number(mHM[1]) || 5, mh = mHM[2] ? Number(mHM[2]) : ml;
      isHold = true; repU = "min"; rDef = mh; rLbl = mh !== ml ? (ml + "\u2013" + mh) : String(mh);
    } else if (mHS) {
      var sl = Number(mHS[1]) || 30, sh = mHS[2] ? Number(mHS[2]) : sl;
      isHold = true; repU = "sec"; rDef = sh; rLbl = sh !== sl ? (sl + "\u2013" + sh) : String(sh);
    }
  }

  for (var p = 0; p < parens.length; p++) {
    var pc = parens[p];
    if (!rDef) {
      var mPnf = pc.match(/(\d+)\s*s\s*passive\s*\+\s*(\d+\s*[x\u00d7]\s*\d+\s*s)\s*(press|contraction)?/i);
      if (mPnf) {
        isHold = true; repU = "sec"; rDef = Number(mPnf[1]) || 40;
        pnfC = rDef + "s+" + mPnf[2].replace(/\s+/g, "");
        rLbl = rDef + "s + " + mPnf[2].replace(/[xX]/, "\u00d7") + (mPnf[3] ? (" " + mPnf[3]) : "");
        continue;
      }
      var mPS = pc.match(/(\d+)\s*(?:sets?\s*[x\u00d7,]?\s*|[x\u00d7]\s*)(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?|reps?)?/i);
      if (mPS && !tSets) {
        tSets = Number(mPS[1]) || 1;
        var pL = Number(mPS[2]) || 8, pH = mPS[3] ? Number(mPS[3]) : pL;
        rDef = pH; rLbl = pH !== pL ? (pL + "\u2013" + pH) : String(pH);
        var pu = (mPS[4] || "").toLowerCase();
        if (pu === "s" || pu.indexOf("sec") === 0) { isHold = true; repU = "sec"; }
        else if (pu === "m" || pu.indexOf("min") === 0) { isHold = true; repU = "min"; }
        continue;
      }
      var mPH = pc.match(/^(\d+)(?:\s*(?:[-\u2013]|to)\s*(\d+))?\s*(s(?:ec(?:onds?)?)?|m(?:in(?:utes?)?)?)\b/i);
      if (mPH && !/\b(?:pause|bottom|top|between|reset)\b/i.test(pc)) {
        var phL = Number(mPH[1]) || 30, phH = mPH[2] ? Number(mPH[2]) : phL;
        isHold = true; repU = /^m/i.test(mPH[3]) ? "min" : "sec";
        rDef = phH; rLbl = phH !== phL ? (phL + "\u2013" + phH) : String(phH);
        continue;
      }
    }
    if (/\b(?:pause|hold|press|sink|iso|eccentric)\b/i.test(pc) && pc.length <= 48) pauseCue = pauseCue ? (pauseCue + ", " + pc) : pc;
  }

  if (!tSets) tSets = opts.sharedSets || (hasWt ? 3 : 1);
  if (!rDef) rDef = isHold ? (repU === "min" ? 5 : 30) : 8;
  if (!rLbl) rLbl = String(rDef);

  var dec = Math.round((wDef % 1) * 100);
  var wStep = (dec === 25 || dec === 75) ? 0.25 : ((dec === 50 || (wDef > 0 && wDef <= 25) || bw0) ? 0.5 : 2.5);
  var hStep = /\bloaded\b|\btib-?bar\b|\bgoblet\b|\bplate\b/i.test(txt) ? 5 : 2.5;
  var sSuf = sideU ? ("/" + sideU) : "";
  var amtRx = pnfC ? (rLbl + sSuf) : (isHold ? (repU === "min" ? (rLbl + " min" + sSuf) : (rLbl + "s hold" + sSuf)) : (rLbl + " reps" + sSuf));
  var wtRx = hasWt ? (bw0 ? (" @ BW\u2013" + wDef + " " + uSuf) : (" @ " + (slW.length > 1 ? slW.join("/") : wDef) + " " + uSuf)) : "";
  var cues = [tSets + " \u00d7 " + amtRx + wtRx];
  if (tempoCue) cues.push(tempoCue);
  if (pauseCue) cues.push(pauseCue);
  if (restCue) cues.push(restCue);

  var fSets = Math.max(1, Math.min(12, tSets));
  return {
    key: "ex_" + idx, index: idx, code: meta.code, label: meta.label, rawSegment: txt, rxSummary: cues.join(" \u2022 "),
    pnfCompact: pnfC, sideUnit: sideU, isWeighted: hasWt, allowBwZero: bw0, isHold: isHold, isTimeBlock: false,
    unitSuffix: uSuf, repUnit: isHold ? repU : "reps", repStep: isHold ? (repU === "min" ? 1 : 5) : 1,
    loadHintStep: hStep, targetSets: fSets, repsDefault: Math.max(1, rDef), weightDefaultLb: Math.max(0, wDef),
    weightStepLb: wStep, status: "complete", activeSetIdx: 0, sets: seedItemSets(fSets, rDef, hasWt, wDef, slW)
  };
}

function parseRowSubExercises(session, el) {
  var mode = Core.detectLoggerMode(session, el);
  if (mode === "swim" || mode === "aerobic") return { mode: mode, isMobility: false, items: [], weightedCount: 0, unweightedCount: 0 };
  var rawRx = String(el.prescription || "").trim();
  var isMob = mode === "mobility" || isMobilityContext(session, el);
  if (isProseTimeRamp(rawRx)) {
    var ramp = parseSegmentSpec(rawRx, el.blockName || "Mobility Block", 0, { isTimeBlock: true, isMobility: true });
    return { mode: "mobility", isMobility: true, items: [ramp], weightedCount: 0, unweightedCount: 1 };
  }
  var hoisted = stripPreambleAndHoist(rawRx), segs = splitOutsideParens(rawRx);
  if (segs.length <= 1) {
    var single = parseSegmentSpec(hoisted.body || rawRx || el.blockName || "Exercise", el.blockName || "Exercise", 0, {
      targetHint: el.calibratedTarget, sharedSets: hoisted.sharedSets, sharedRest: hoisted.sharedRest, isMobility: isMob
    });
    if (!single.code && el.blockName) single.label = String(el.blockName).trim();
    return { mode: single.isWeighted ? "strength" : (isMob ? "mobility" : mode), isMobility: isMob, items: [single], weightedCount: single.isWeighted ? 1 : 0, unweightedCount: single.isWeighted ? 0 : 1 };
  }
  var items = [], wCount = 0, uCount = 0;
  for (var i = 0; i < segs.length; i++) {
    var spec = parseSegmentSpec(segs[i], el.blockName, i, { targetHint: "", sharedSets: hoisted.sharedSets, sharedRest: hoisted.sharedRest, isMobility: isMob });
    if (spec.isWeighted) wCount++; else uCount++;
    items.push(spec);
  }
  return { mode: wCount > 0 ? "compound_weighted" : "compound_unweighted", isMobility: isMob, items: items, weightedCount: wCount, unweightedCount: uCount };
}

function buildMultiExerciseState(session, el, baseRpe) {
  var parsed = parseRowSubExercises(session, el), firstIdx = 0;
  for (var i = 0; i < parsed.items.length; i++) { if (parsed.items[i].isWeighted) { firstIdx = i; break; } }
  return {
    v: 5, parserRev: 2, isMobility: Boolean(parsed.isMobility), subItems: parsed.items,
    weightedCount: parsed.weightedCount, unweightedCount: parsed.unweightedCount, activeExIdx: firstIdx,
    rpe: baseRpe || (parsed.isMobility && parsed.weightedCount === 0 ? 6.5 : 7.5)
  };
}

function formatCompactItemSets(it) {
  var sets = it.sets || [];
  if (!sets.length) return "Completed";
  var n = sets.length, r0 = sets[0].reps, w0 = Number(sets[0].weightLb || 0), sameR = true, sameW = true, anyPosW = false;
  for (var i = 0; i < n; i++) {
    var wi = Number(sets[i].weightLb || 0);
    if (wi > 0) anyPosW = true;
    if (sets[i].reps !== r0) sameR = false;
    if (wi !== w0) sameW = false;
  }
  var u = it.unitSuffix || "lb", side = it.sideUnit ? ("/" + it.sideUnit) : "", isMin = it.repUnit === "min";
  if (sameR && sameW) {
    if (it.pnfCompact && !anyPosW && r0 === it.repsDefault && n === it.targetSets) return (n > 1 ? (n + "x(" + it.pnfCompact + ")") : it.pnfCompact) + side;
    var amtC = isMin ? (r0 + " min" + side) : (it.isHold ? (r0 + "s" + side) : (side ? (r0 + side) : String(r0)));
    if (anyPosW) return n + "x" + amtC + (it.isHold || side || isMin ? "" : " reps") + " @ " + w0 + " " + u;
    if (it.isWeighted || it.allowBwZero) return n + "x" + amtC + (it.isHold || side || isMin ? "" : " reps") + " @ BW";
    if (n === 1) return isMin ? (r0 + " min" + side) : (it.isHold ? (r0 + "s" + (side || " hold")) : (r0 + " reps" + side));
    return isMin ? (n + "x" + r0 + " min" + side) : (n + "x" + (it.isHold ? (r0 + "s" + (side || " hold")) : (side ? (r0 + side) : (r0 + " reps"))));
  }
  var uTag = isMin ? "m" : (it.isHold ? "s" : "");
  if (sameW) {
    var rList = sets.map(function (s, idx) { return (uTag && idx === n - 1) ? (s.reps + uTag) : String(s.reps); }).join(", ");
    var tailU = it.isHold ? (side || (isMin ? "" : " hold")) : (" reps" + side);
    return anyPosW ? (rList + tailU + " @ " + w0 + " " + u) : ((it.isWeighted || it.allowBwZero) ? (rList + tailU + " @ BW") : (rList + tailU));
  }
  return sets.map(function (s) { var wv = Number(s.weightLb || 0); return s.reps + uTag + "@" + (wv > 0 ? wv : "BW"); }).join(", ") + " " + u;
}

function serializeSubExercisesNote(lg, userNote) {
  var items = lg.subItems || [], segs = [], pDone = [], pSkip = [], anyDet = false;
  for (var k = 0; k < items.length; k++) { if (items[k].isWeighted || items[k].expandedLog) { anyDet = true; break; } }
  var singleNamed = items.length === 1 && !items[0].code, inOrder = Boolean(lg.isMobility) || !anyDet;
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!inOrder && anyDet && !it.isWeighted && !it.expandedLog) {
      if (it.status === "skipped") pSkip.push(it.label); else pDone.push(it.label);
      continue;
    }
    if (it.status === "skipped") { segs.push(singleNamed ? "Skipped" : (it.label + ": Skipped")); continue; }
    var cmp = formatCompactItemSets(it);
    segs.push(singleNamed ? ("Completed " + cmp) : (it.label + ": " + cmp));
  }
  var out = [];
  if (pDone.length) out.push("Prep Done (" + pDone.join(", ") + ")");
  if (pSkip.length) out.push("Prep Skipped (" + pSkip.join(", ") + ")");
  if (segs.length) out.push(segs.join(" | "));
  if (lg.rpe) out.push("RPE " + lg.rpe);
  if (userNote) out.push(/^note:/i.test(userNote) ? userNote : ("Note: " + userNote));
  return out.join(" | ");
}

function summarizeSubExercisesDraft(lg) {
  var items = lg.subItems || [], parts = [], anyDet = false;
  for (var k = 0; k < items.length; k++) { if (items[k].isWeighted || items[k].expandedLog) { anyDet = true; break; } }
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (anyDet && !lg.isMobility && !it.isWeighted && !it.expandedLog) continue;
    parts.push(it.status === "skipped" ? (it.label + ": Skip") : (it.label + " (" + formatCompactItemSets(it) + ")"));
  }
  return parts.join(" \u2022 ");
}

Object.assign(Core, {
  isMobilityContext: isMobilityContext, isProseTimeRamp: isProseTimeRamp, stripPreambleAndHoist: stripPreambleAndHoist,
  splitOutsideParens: splitOutsideParens, seedItemSets: seedItemSets, parseRowSubExercises: parseRowSubExercises,
  buildMultiExerciseState: buildMultiExerciseState, formatCompactItemSets: formatCompactItemSets,
  serializeSubExercisesNote: serializeSubExercisesNote, summarizeSubExercisesDraft: summarizeSubExercisesDraft
});
})(typeof window !== "undefined" ? window : globalThis);
