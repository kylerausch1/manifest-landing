(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SchaalDosageEngine = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var WEIGHT_STEP_CHIPS_LB = [0.5, 1, 2.5, 5];

  function roundToTwoDecimals(value) {
    return Math.round(value * 100) / 100;
  }

  function hasFractionalHalf(value) {
    if (typeof value !== 'number' || !isFinite(value)) {
      return false;
    }
    var rem = Math.abs(value - Math.round(value));
    return rem > 0.001;
  }

  function determineWeightStepLb(minWeight, maxWeight) {
    if (hasFractionalHalf(minWeight) || hasFractionalHalf(maxWeight)) {
      var minQuarter = minWeight !== null ? Math.abs((minWeight * 2) - Math.round(minWeight * 2)) : 0;
      var maxQuarter = maxWeight !== null ? Math.abs((maxWeight * 2) - Math.round(maxWeight * 2)) : 0;
      if (minQuarter > 0.001 || maxQuarter > 0.001) {
        return 0.25;
      }
      return 0.5;
    }
    if (minWeight !== null && maxWeight !== null) {
      var diff = Math.abs(maxWeight - minWeight);
      if (diff > 0 && diff <= 2) {
        return 0.5;
      }
      if (diff > 2 && diff <= 5) {
        return maxWeight <= 20 ? 1 : 2.5;
      }
      if (diff > 5) {
        return 2.5;
      }
    }
    var refWeight = maxWeight !== null ? maxWeight : minWeight;
    if (refWeight === null) {
      return 0.5;
    }
    if (refWeight <= 15) {
      return 0.5;
    }
    if (refWeight <= 40) {
      return 1;
    }
    return 2.5;
  }

  function parseNumericRange(minStr, maxStr) {
    var minVal = minStr !== undefined && minStr !== null && minStr !== '' ? Number(minStr) : null;
    var maxVal = maxStr !== undefined && maxStr !== null && maxStr !== '' ? Number(maxStr) : minVal;
    if (minVal !== null && !isFinite(minVal)) {
      minVal = null;
    }
    if (maxVal !== null && !isFinite(maxVal)) {
      maxVal = null;
    }
    if (minVal !== null && maxVal !== null && minVal > maxVal) {
      var tmp = minVal;
      minVal = maxVal;
      maxVal = tmp;
    }
    return { min: minVal, max: maxVal };
  }

  function extractFieldsFromText(text) {
    var src = typeof text === 'string' ? text.trim() : '';
    var result = {
      setsMin: null,
      setsMax: null,
      repsMin: null,
      repsMax: null,
      weightMinLb: null,
      weightMaxLb: null,
      durationMinSec: null,
      durationMaxSec: null,
      isBodyweight: /\b(bw|bodyweight|body\s+weight)\b/i.test(src)
    };

    if (!src) {
      return result;
    }

    var setsRangeMatch = src.match(/(\d+)\s*(?:-|to|–|—)\s*(\d+)\s*sets?\b/i);
    if (setsRangeMatch) {
      var sr = parseNumericRange(setsRangeMatch[1], setsRangeMatch[2]);
      result.setsMin = sr.min;
      result.setsMax = sr.max;
    } else {
      var setsSingleMatch = src.match(/(\d+)\s*sets?\b/i);
      if (setsSingleMatch) {
        var ss = parseNumericRange(setsSingleMatch[1], setsSingleMatch[1]);
        result.setsMin = ss.min;
        result.setsMax = ss.max;
      }
    }

    var repsRangeMatch = src.match(/(\d+)\s*(?:-|to|–|—)\s*(\d+)\s*(?:reps?|repetitions?)\b/i);
    if (repsRangeMatch) {
      var rr = parseNumericRange(repsRangeMatch[1], repsRangeMatch[2]);
      result.repsMin = rr.min;
      result.repsMax = rr.max;
    } else {
      var repsSingleMatch = src.match(/(\d+)\s*(?:reps?|repetitions?)\b/i);
      if (repsSingleMatch) {
        var rs = parseNumericRange(repsSingleMatch[1], repsSingleMatch[1]);
        result.repsMin = rs.min;
        result.repsMax = rs.max;
      }
    }

    var crossMatch = src.match(/(\d+)(?:\s*(?:-|to|–|—)\s*(\d+))?\s*[x×]\s*(\d+)(?:\s*(?:-|to|–|—)\s*(\d+))?/i);
    if (crossMatch) {
      if (result.setsMin === null) {
        var cs = parseNumericRange(crossMatch[1], crossMatch[2]);
        result.setsMin = cs.min;
        result.setsMax = cs.max;
      }
      if (result.repsMin === null) {
        var cr = parseNumericRange(crossMatch[3], crossMatch[4]);
        result.repsMin = cr.min;
        result.repsMax = cr.max;
      }
    }

    var weightRangeUnitMatch = src.match(/(\d+(?:\.\d+)?)\s*(?:-|to|–|—)\s*(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?|#)\b/i);
    if (weightRangeUnitMatch) {
      var wr = parseNumericRange(weightRangeUnitMatch[1], weightRangeUnitMatch[2]);
      result.weightMinLb = wr.min;
      result.weightMaxLb = wr.max;
    } else {
      var weightRangeAtMatch = src.match(/(?:with\s+a\s+weight\s+of|at|@|weight\s*:?)\s*(\d+(?:\.\d+)?)\s*(?:-|to|–|—)\s*(\d+(?:\.\d+)?)\b/i);
      if (weightRangeAtMatch) {
        var wa = parseNumericRange(weightRangeAtMatch[1], weightRangeAtMatch[2]);
        result.weightMinLb = wa.min;
        result.weightMaxLb = wa.max;
      } else {
        var weightSingleUnitMatch = src.match(/(\d+(?:\.\d+)?)\s*(?:lbs?|pounds?|#)\b/i);
        if (weightSingleUnitMatch) {
          var ws = parseNumericRange(weightSingleUnitMatch[1], weightSingleUnitMatch[1]);
          result.weightMinLb = ws.min;
          result.weightMaxLb = ws.max;
        } else {
          var weightSingleAtMatch = src.match(/(?:with\s+a\s+weight\s+of|at|@|weight\s*:)\s*(\d+(?:\.\d+)?)\b/i);
          if (weightSingleAtMatch) {
            var wsa = parseNumericRange(weightSingleAtMatch[1], weightSingleAtMatch[1]);
            result.weightMinLb = wsa.min;
            result.weightMaxLb = wsa.max;
          }
        }
      }
    }

    var durRangeMatch = src.match(/(\d+)\s*(?:-|to|–|—)\s*(\d+)\s*(?:s|sec|secs|seconds)\b/i);
    if (durRangeMatch) {
      var dr = parseNumericRange(durRangeMatch[1], durRangeMatch[2]);
      result.durationMinSec = dr.min;
      result.durationMaxSec = dr.max;
    } else {
      var durSingleMatch = src.match(/(\d+)\s*(?:s|sec|secs|seconds)\b/i);
      if (durSingleMatch) {
        var ds = parseNumericRange(durSingleMatch[1], durSingleMatch[1]);
        result.durationMinSec = ds.min;
        result.durationMaxSec = ds.max;
      }
    }

    return result;
  }

  function parseExerciseDosage(prescriptionText, targetText) {
    var primary = extractFieldsFromText(prescriptionText);
    var secondary = extractFieldsFromText(targetText);

    var setsMin = primary.setsMin !== null ? primary.setsMin : secondary.setsMin;
    var setsMax = primary.setsMax !== null ? primary.setsMax : secondary.setsMax;
    var repsMin = primary.repsMin !== null ? primary.repsMin : secondary.repsMin;
    var repsMax = primary.repsMax !== null ? primary.repsMax : secondary.repsMax;
    var weightMinLb = primary.weightMinLb !== null ? primary.weightMinLb : secondary.weightMinLb;
    var weightMaxLb = primary.weightMaxLb !== null ? primary.weightMaxLb : secondary.weightMaxLb;
    var durationMinSec = primary.durationMinSec !== null ? primary.durationMinSec : secondary.durationMinSec;
    var durationMaxSec = primary.durationMaxSec !== null ? primary.durationMaxSec : secondary.durationMaxSec;
    var isBodyweight = primary.isBodyweight || secondary.isBodyweight;

    var targetSets = setsMax !== null ? setsMax : setsMin;
    var targetReps = repsMax !== null ? repsMax : repsMin;
    var targetWeightLb = weightMaxLb !== null ? weightMaxLb : weightMinLb;
    var targetDurationSec = durationMaxSec !== null ? durationMaxSec : durationMinSec;

    if (targetWeightLb === null && isBodyweight) {
      targetWeightLb = 0;
    }

    var weightStepLb = determineWeightStepLb(weightMinLb, weightMaxLb);

    return {
      setsMin: setsMin,
      setsMax: setsMax,
      targetSets: targetSets,
      repsMin: repsMin,
      repsMax: repsMax,
      targetReps: targetReps,
      weightMinLb: weightMinLb,
      weightMaxLb: weightMaxLb,
      targetWeightLb: targetWeightLb,
      durationMinSec: durationMinSec,
      durationMaxSec: durationMaxSec,
      targetDurationSec: targetDurationSec,
      repStep: 1,
      weightStepLb: weightStepLb,
      weightStepChipsLb: WEIGHT_STEP_CHIPS_LB.slice(),
      weightUnit: 'lb',
      isBodyweight: isBodyweight,
      rawPrescription: typeof prescriptionText === 'string' ? prescriptionText : '',
      rawTarget: typeof targetText === 'string' ? targetText : ''
    };
  }

  function getDefaultSetEntry(dosage) {
    var parsed = typeof dosage === 'string' ? parseExerciseDosage(dosage) : (dosage || {});
    var reps = parsed.targetReps !== undefined && parsed.targetReps !== null ? Number(parsed.targetReps) : 0;
    var weightLb = parsed.targetWeightLb !== undefined && parsed.targetWeightLb !== null ? Number(parsed.targetWeightLb) : 0;
    var durationSec = parsed.targetDurationSec !== undefined && parsed.targetDurationSec !== null ? Number(parsed.targetDurationSec) : null;
    var repStep = parsed.repStep !== undefined && parsed.repStep !== null ? Number(parsed.repStep) : 1;
    var weightStepLb = parsed.weightStepLb !== undefined && parsed.weightStepLb !== null ? Number(parsed.weightStepLb) : 0.5;

    return {
      setNumber: 1,
      reps: isFinite(reps) ? reps : 0,
      weightLb: isFinite(weightLb) ? roundToTwoDecimals(weightLb) : 0,
      durationSec: durationSec !== null && isFinite(durationSec) ? durationSec : null,
      repStep: isFinite(repStep) && repStep > 0 ? repStep : 1,
      weightStepLb: isFinite(weightStepLb) && weightStepLb > 0 ? weightStepLb : 0.5,
      completed: false,
      copiedFromSet: null
    };
  }

  function copyForwardNextSet(loggedSets, dosage) {
    if (!Array.isArray(loggedSets) || loggedSets.length === 0) {
      return getDefaultSetEntry(dosage);
    }

    var fallback = dosage && typeof dosage === 'object' ? dosage : parseExerciseDosage(dosage);
    var prev = loggedSets[loggedSets.length - 1] || {};
    var prevSetNum = Number(prev.setNumber);
    var baseSetNum = isFinite(prevSetNum) && prevSetNum > 0 ? prevSetNum : loggedSets.length;

    var prevReps = prev.reps !== undefined && prev.reps !== null ? Number(prev.reps) : (fallback.targetReps || 0);
    var prevWeight = prev.weightLb !== undefined && prev.weightLb !== null ? Number(prev.weightLb) : (fallback.targetWeightLb || 0);
    var prevDuration = prev.durationSec !== undefined && prev.durationSec !== null ? Number(prev.durationSec) : null;
    var repStep = prev.repStep !== undefined && prev.repStep !== null ? Number(prev.repStep) : (fallback.repStep || 1);
    var weightStepLb = prev.weightStepLb !== undefined && prev.weightStepLb !== null ? Number(prev.weightStepLb) : (fallback.weightStepLb || 0.5);

    return {
      setNumber: baseSetNum + 1,
      reps: isFinite(prevReps) ? prevReps : 0,
      weightLb: isFinite(prevWeight) ? roundToTwoDecimals(prevWeight) : 0,
      durationSec: prevDuration !== null && isFinite(prevDuration) ? prevDuration : null,
      repStep: isFinite(repStep) && repStep > 0 ? repStep : 1,
      weightStepLb: isFinite(weightStepLb) && weightStepLb > 0 ? weightStepLb : 0.5,
      completed: false,
      copiedFromSet: baseSetNum
    };
  }

  function sanitizeSheetFormulaText(value) {
    if (value === undefined || value === null) {
      return '';
    }
    var text = String(value);
    if (/^\s*[+=]/.test(text)) {
      return "'" + text.replace(/^\s+/, '');
    }
    return text;
  }

  function formatSingleSetActual(setObj, index) {
    var s = setObj || {};
    var setNum = Number(s.setNumber);
    var labelNum = isFinite(setNum) && setNum > 0 ? setNum : (index + 1);
    var reps = s.reps !== undefined && s.reps !== null ? Number(s.reps) : 0;
    var weightLb = s.weightLb !== undefined && s.weightLb !== null ? Number(s.weightLb) : 0;
    var durationSec = s.durationSec !== undefined && s.durationSec !== null ? Number(s.durationSec) : null;

    var core = '';
    if (durationSec !== null && isFinite(durationSec) && durationSec > 0 && reps === 0) {
      core = String(durationSec) + 's';
    } else if (isFinite(weightLb) && weightLb > 0) {
      core = String(reps) + 'x' + String(roundToTwoDecimals(weightLb)) + 'lb';
    } else {
      core = String(reps) + ' reps';
    }

    return 'S' + String(labelNum) + ': ' + core;
  }

  function serializeLoggedSetsToSheetActuals(sets, notes) {
    var list = Array.isArray(sets) ? sets : [];
    var parts = [];
    for (var i = 0; i < list.length; i += 1) {
      parts.push(formatSingleSetActual(list[i], i));
    }

    var setsText = parts.join(' | ');
    var cleanNotes = typeof notes === 'string' ? notes.trim() : '';
    if (cleanNotes) {
      cleanNotes = sanitizeSheetFormulaText(cleanNotes);
    }

    var combined = '';
    if (setsText && cleanNotes) {
      combined = setsText + ' | Notes: ' + cleanNotes;
    } else if (setsText) {
      combined = setsText;
    } else if (cleanNotes) {
      combined = cleanNotes;
    }

    return sanitizeSheetFormulaText(combined);
  }

  return {
    WEIGHT_STEP_CHIPS_LB: WEIGHT_STEP_CHIPS_LB,
    parseExerciseDosage: parseExerciseDosage,
    getDefaultSetEntry: getDefaultSetEntry,
    copyForwardNextSet: copyForwardNextSet,
    sanitizeSheetFormulaText: sanitizeSheetFormulaText,
    serializeLoggedSetsToSheetActuals: serializeLoggedSetsToSheetActuals
  };
}));
