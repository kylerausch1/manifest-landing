(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.SchaalSwimAndFormExporter = api;
    if (root.SchaalPWA && typeof root.SchaalPWA === 'object') {
      root.SchaalPWA.swimAndForm = api;
    }
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  var SECTION_ORDER = ['Warm-Up', 'Pre-Set', 'Main Set', 'Cooldown'];

  var STROKE_TOKEN_MAP = {
    freestyle: 'FR',
    free: 'FR',
    fr: 'FR',
    backstroke: 'BK',
    back: 'BK',
    bk: 'BK',
    breaststroke: 'BR',
    breast: 'BR',
    br: 'BR',
    butterfly: 'FL',
    fly: 'FL',
    fl: 'FL',
    im: 'IM',
    'individual medley': 'IM',
    medley: 'IM',
    choice: 'CH',
    ch: 'CH',
    kick: 'K',
    k: 'K',
    pull: 'PL',
    pl: 'PL',
    drill: 'DR',
    dr: 'DR'
  };

  var DRILL_PATTERNS = [
    { re: /\bcatch[\s-]?up\b/i, label: 'Catch-Up' },
    { re: /\bfingertip\s*drag\b/i, label: 'Fingertip Drag' },
    { re: /\bsingle[\s-]?arm\b/i, label: 'Single-Arm' },
    { re: /\b6[\s-]?kick\s*switch\b/i, label: '6-Kick Switch' },
    { re: /\bscull(?:ing)?\b/i, label: 'Scull' },
    { re: /\bfist\b/i, label: 'Fist' },
    { re: /\btarzan\b/i, label: 'Tarzan' },
    { re: /\bzipper\b/i, label: 'Zipper' }
  ];

  function sanitizeSheetActualsText(value) {
    if (value === null || value === undefined) {
      return '';
    }
    var text = String(value);
    if (!text.length) {
      return '';
    }
    var first = text.charAt(0);
    if (first === '+' || first === '=') {
      return "'" + text;
    }
    return text;
  }

  function toPositiveNumber(val, fallback) {
    var num = Number(val);
    if (isFinite(num) && num > 0) {
      return num;
    }
    return fallback;
  }

  function toNonNegativeNumber(val, fallback) {
    if (val === null || val === undefined || val === '') {
      return fallback;
    }
    var num = Number(val);
    if (isFinite(num) && num >= 0) {
      return num;
    }
    return fallback;
  }

  function normalizeSectionName(rawSection, rawText) {
    var combined = ((rawSection || '') + ' ' + (rawText || '')).toLowerCase();
    if (/\bwarm[\s-]?up\b/.test(combined)) {
      return 'Warm-Up';
    }
    if (/\bpre[\s-]?set\b/.test(combined)) {
      return 'Pre-Set';
    }
    if (/\bcool[\s-]?down\b|\bwarm[\s-]?down\b/.test(combined)) {
      return 'Cooldown';
    }
    if (/\bmain[\s-]?set\b/.test(combined)) {
      return 'Main Set';
    }
    return 'Main Set';
  }

  function resolveFormStrokeToken(rawStroke, rawText) {
    if (rawStroke) {
      var key = String(rawStroke).trim().toLowerCase();
      if (STROKE_TOKEN_MAP[key]) {
        return STROKE_TOKEN_MAP[key];
      }
    }
    var text = String(rawText || '').toLowerCase();
    if (/\bdrill\b/.test(text)) {
      return 'DR';
    }
    if (/\bkick\b/.test(text)) {
      return 'K';
    }
    if (/\bpull\b/.test(text)) {
      return 'PL';
    }
    if (/\bbutterfly\b|\bfly\b/.test(text)) {
      return 'FL';
    }
    if (/\bbackstroke\b|\bback\b/.test(text)) {
      return 'BK';
    }
    if (/\bbreaststroke\b|\bbreast\b/.test(text)) {
      return 'BR';
    }
    if (/\bindividual\s+medley\b|\bim\b/.test(text)) {
      return 'IM';
    }
    if (/\bchoice\b/.test(text)) {
      return 'CH';
    }
    return 'FR';
  }

  function extractDrillName(rawDrill, rawText) {
    if (rawDrill && String(rawDrill).trim()) {
      return String(rawDrill).trim();
    }
    var text = String(rawText || '');
    for (var i = 0; i < DRILL_PATTERNS.length; i++) {
      if (DRILL_PATTERNS[i].re.test(text)) {
        return DRILL_PATTERNS[i].label;
      }
    }
    return '';
  }

  function parseRestSeconds(rawRest, rawText) {
    if (rawRest !== undefined && rawRest !== null && rawRest !== '') {
      var num = Number(rawRest);
      if (isFinite(num) && num >= 0) {
        return num;
      }
    }
    var text = String(rawText || '');
    var secRestMatch = text.match(/(?:rest|@)\s*:?(\d+)\s*(?:s|sec|secs|seconds)?\s*(?:rest)?/i);
    if (secRestMatch) {
      return Number(secRestMatch[1]);
    }
    var explicitRest = text.match(/(\d+)\s*(?:s|sec)\s*rest/i);
    if (explicitRest) {
      return Number(explicitRest[1]);
    }
    return 15;
  }

  function parseUdkCount(rawUdk, rawText) {
    if (rawUdk !== undefined && rawUdk !== null && rawUdk !== '') {
      var num = Number(rawUdk);
      if (isFinite(num) && num >= 0) {
        return num;
      }
    }
    var text = String(rawText || '');
    var m1 = text.match(/udk\s*(?:x|:)?\s*(\d+)/i);
    if (m1) {
      return Number(m1[1]);
    }
    var m2 = text.match(/(\d+)\s*udk\b/i);
    if (m2) {
      return Number(m2[1]);
    }
    return 0;
  }

  function parseSwimBlockSets(blockOrText, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var isObj = blockOrText && typeof blockOrText === 'object' && !Array.isArray(blockOrText);
    var obj = isObj ? blockOrText : {};
    var rawText = isObj
      ? [obj.blockType, obj.title, obj.name, obj.prescription, obj.target, obj.notes]
          .filter(Boolean)
          .join(' ')
      : String(blockOrText || '');

    var section = normalizeSectionName(obj.blockType || obj.section, rawText);
    var reps = toPositiveNumber(obj.reps, 0);
    var distanceYards = toPositiveNumber(obj.distanceYards || obj.distance, 0);
    var rounds = toPositiveNumber(obj.rounds, 0);

    if (!reps || !distanceYards) {
      var rxMatch = rawText.match(/(\d+)\s*[xX*]\s*(\d+)\s*(y|yd|yds|yards|m)?/i);
      if (rxMatch) {
        if (!reps) {
          reps = Number(rxMatch[1]);
        }
        if (!distanceYards) {
          distanceYards = Number(rxMatch[2]);
        }
      } else if (!distanceYards) {
        var distMatch = rawText.match(/\b(\d{2,4})\s*(?:y|yd|yds|yards)\b/i);
        if (distMatch) {
          distanceYards = Number(distMatch[1]);
        }
      }
    }

    if (!rounds) {
      var roundMatch = rawText.match(/(\d+)\s*rounds?\b/i);
      if (roundMatch) {
        rounds = Number(roundMatch[1]);
      }
    }

    reps = reps > 0 ? reps : 1;
    distanceYards = distanceYards > 0 ? distanceYards : 25;
    rounds = rounds > 0 ? rounds : 1;

    var strokeToken = resolveFormStrokeToken(obj.stroke || obj.strokeToken, rawText);
    var drillName = extractDrillName(obj.drill, rawText);
    var restSeconds = parseRestSeconds(obj.restSeconds, rawText);
    var defaultUdk = parseUdkCount(obj.udk, rawText);
    var defaultTargetSplit = toNonNegativeNumber(obj.targetSplitSec || opts.targetSplitSec, null);
    var defaultStrokeCount = toNonNegativeNumber(obj.strokeCount || opts.strokeCount, null);
    var defaultGauge = toNonNegativeNumber(obj.gauge || obj.rpe || opts.gauge, null);

    var totalItems = rounds * reps;
    var sets = [];
    var idx = 0;
    for (var r = 1; r <= rounds; r++) {
      for (var p = 1; p <= reps; p++) {
        idx += 1;
        sets.push({
          setIndex: idx,
          roundIndex: r,
          repIndex: p,
          distanceYards: distanceYards,
          stroke: strokeToken,
          drill: drillName,
          splitSec: defaultTargetSplit,
          strokeCount: defaultStrokeCount,
          udk: defaultUdk,
          gauge: defaultGauge,
          restSeconds: restSeconds,
          completed: false,
          steppers: {
            splitSecStep: 0.5,
            strokeCountStep: 1,
            udkStep: 1,
            gaugeStep: 1
          }
        });
      }
    }

    return {
      blockType: section,
      title: obj.title || obj.name || (reps + ' x ' + distanceYards + 'y ' + strokeToken),
      course: obj.course || opts.course || '25y',
      rounds: rounds,
      reps: reps,
      distanceYards: distanceYards,
      totalYards: rounds * reps * distanceYards,
      stroke: strokeToken,
      drill: drillName,
      restSeconds: restSeconds,
      defaultUdk: defaultUdk,
      sets: sets
    };
  }

  function copyForwardSwimSet(loggedSets, blockSpec) {
    var list = Array.isArray(loggedSets) ? loggedSets : [];
    var spec = blockSpec && typeof blockSpec === 'object' ? blockSpec : {};
    var nextIndex = list.length + 1;
    if (list.length > 0) {
      var prev = list[list.length - 1] || {};
      var prevSteppers = prev.steppers && typeof prev.steppers === 'object' ? prev.steppers : {};
      return {
        setIndex: nextIndex,
        roundIndex: prev.roundIndex || 1,
        repIndex: (prev.repIndex || list.length) + 1,
        distanceYards: prev.distanceYards || spec.distanceYards || 25,
        stroke: prev.stroke || spec.stroke || 'FR',
        drill: prev.drill !== undefined ? prev.drill : (spec.drill || ''),
        splitSec: prev.splitSec !== undefined ? prev.splitSec : null,
        strokeCount: prev.strokeCount !== undefined ? prev.strokeCount : null,
        udk: prev.udk !== undefined ? prev.udk : (spec.defaultUdk || 0),
        gauge: prev.gauge !== undefined ? prev.gauge : null,
        restSeconds: prev.restSeconds !== undefined ? prev.restSeconds : (spec.restSeconds || 15),
        completed: false,
        steppers: {
          splitSecStep: prevSteppers.splitSecStep || 0.5,
          strokeCountStep: prevSteppers.strokeCountStep || 1,
          udkStep: prevSteppers.udkStep || 1,
          gaugeStep: prevSteppers.gaugeStep || 1
        }
      };
    }
    return {
      setIndex: 1,
      roundIndex: 1,
      repIndex: 1,
      distanceYards: spec.distanceYards || 25,
      stroke: spec.stroke || 'FR',
      drill: spec.drill || '',
      splitSec: null,
      strokeCount: null,
      udk: spec.defaultUdk || 0,
      gauge: null,
      restSeconds: spec.restSeconds || 15,
      completed: false,
      steppers: {
        splitSecStep: 0.5,
        strokeCountStep: 1,
        udkStep: 1,
        gaugeStep: 1
      }
    };
  }

  function hasTelemetryValue(entry) {
    if (!entry || typeof entry !== 'object') {
      return false;
    }
    return (
      (entry.splitSec !== null && entry.splitSec !== undefined && entry.splitSec !== '') ||
      (entry.strokeCount !== null && entry.strokeCount !== undefined && entry.strokeCount !== '') ||
      (entry.udk !== null && entry.udk !== undefined && Number(entry.udk) > 0) ||
      (entry.gauge !== null && entry.gauge !== undefined && entry.gauge !== '')
    );
  }

  function serializeSwimBlockActuals(blockOrSets, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var sets = Array.isArray(blockOrSets)
      ? blockOrSets
      : (blockOrSets && Array.isArray(blockOrSets.sets) ? blockOrSets.sets : []);

    var detailedParts = [];
    for (var i = 0; i < sets.length; i++) {
      var s = sets[i];
      if (!s || typeof s !== 'object') {
        continue;
      }
      if (!hasTelemetryValue(s) && !s.completed) {
        continue;
      }
      var metrics = [];
      var label = 'Set ' + (s.setIndex || (i + 1)) + ' (' + (s.distanceYards || 25) + 'y ' + (s.stroke || 'FR') + ')';
      if (s.splitSec !== null && s.splitSec !== undefined && s.splitSec !== '') {
        metrics.push(Number(s.splitSec).toFixed(1).replace(/\.0$/, '') + 's');
      }
      if (s.strokeCount !== null && s.strokeCount !== undefined && s.strokeCount !== '') {
        metrics.push(s.strokeCount + ' strk');
      }
      if (s.udk !== null && s.udk !== undefined && Number(s.udk) > 0) {
        metrics.push(s.udk + ' UDK');
      }
      if (s.gauge !== null && s.gauge !== undefined && s.gauge !== '') {
        metrics.push('Gauge ' + s.gauge);
      }
      if (metrics.length > 0) {
        detailedParts.push(label + ': ' + metrics.join(' | '));
      } else if (s.completed) {
        detailedParts.push(label + ': Done');
      }
    }

    var notes = opts.notes ? String(opts.notes).trim() : '';
    var rawOut = '';
    if (detailedParts.length > 0) {
      rawOut = detailedParts.join('; ');
      if (notes) {
        rawOut += ' -- ' + notes;
      }
    } else if (opts.summary && String(opts.summary).trim()) {
      rawOut = String(opts.summary).trim();
    } else if (notes) {
      rawOut = 'Completed as prescribed -- ' + notes;
    } else {
      rawOut = 'Completed as prescribed';
    }
    return sanitizeSheetActualsText(rawOut);
  }

  function buildSwimSessionCompleteBatchPayload(session, options) {
    var sess = session && typeof session === 'object' ? session : {};
    var opts = options && typeof options === 'object' ? options : {};
    var blocks = Array.isArray(sess.blocks)
      ? sess.blocks
      : (Array.isArray(sess.exercises) ? sess.exercises : []);

    var hasAnyDetailedSplits = false;
    var entries = [];
    for (var i = 0; i < blocks.length; i++) {
      var blk = blocks[i] || {};
      var sets = Array.isArray(blk.sets) ? blk.sets : [];
      var blockHasSplits = false;
      for (var j = 0; j < sets.length; j++) {
        if (hasTelemetryValue(sets[j])) {
          blockHasSplits = true;
          hasAnyDetailedSplits = true;
          break;
        }
      }
      var actualsText = blockHasSplits
        ? serializeSwimBlockActuals(sets, { notes: blk.notes || opts.notes })
        : sanitizeSheetActualsText(blk.actualsText || opts.defaultActualsText || 'Completed as prescribed');

      entries.push({
        rowIndex: blk.rowIndex !== undefined ? blk.rowIndex : null,
        blockIndex: i,
        blockType: normalizeSectionName(blk.blockType || blk.section, blk.title || blk.prescription),
        exerciseName: blk.title || blk.name || blk.exerciseName || ('Swim Block ' + (i + 1)),
        status: 'COMPLETED',
        completed: true,
        actualsText: actualsText
      });
    }

    var completedAt = opts.completedAt || new Date().toISOString();
    var summary = opts.summary || (hasAnyDetailedSplits ? 'Swim session completed with split telemetry' : 'Swim session marked complete');

    return {
      action: 'LOG_SESSION_BATCH',
      discipline: 'SWIM',
      sessionId: sess.sessionId || sess.id || null,
      date: sess.date || null,
      dayKey: sess.dayKey || null,
      sessionTitle: sess.title || sess.sessionTitle || 'Swim Session',
      course: sess.course || '25y',
      mode: hasAnyDetailedSplits ? 'DETAILED_SPLITS' : 'QUICK_COMPLETE',
      completedAt: completedAt,
      summaryText: sanitizeSheetActualsText(summary),
      entries: entries
    };
  }

  function formatFormBlockLine(parsed) {
    var token = parsed.stroke || 'FR';
    var base = parsed.reps + ' x ' + parsed.distanceYards + 'y ' + token;
    if (parsed.drill) {
      if (token !== 'DR') {
        base += ' DR ' + parsed.drill;
      } else {
        base += ' ' + parsed.drill;
      }
    }
    var rest = toNonNegativeNumber(parsed.restSeconds, 15);
    base += ' @ ' + rest + 's rest';
    if (parsed.defaultUdk > 0) {
      base += ' (UDK ' + parsed.defaultUdk + ')';
    }
    return base;
  }

  function generateFormGoggleScript(session, options) {
    var sess = session && typeof session === 'object' ? session : {};
    var opts = options && typeof options === 'object' ? options : {};
    var course = sess.course || opts.course || '25y';
    var rawBlocks = Array.isArray(session)
      ? session
      : (Array.isArray(sess.blocks)
          ? sess.blocks
          : (Array.isArray(sess.exercises) ? sess.exercises : []));

    var grouped = {
      'Warm-Up': [],
      'Pre-Set': [],
      'Main Set': [],
      'Cooldown': []
    };

    for (var i = 0; i < rawBlocks.length; i++) {
      var parsed = parseSwimBlockSets(rawBlocks[i], { course: course });
      var sec = grouped[parsed.blockType] ? parsed.blockType : 'Main Set';
      grouped[sec].push(parsed);
    }

    var lines = [];
    if (sess.title || sess.sessionTitle) {
      lines.push((sess.title || sess.sessionTitle) + ' (' + course + ' course)');
    } else {
      lines.push('Course: ' + course);
    }

    for (var s = 0; s < SECTION_ORDER.length; s++) {
      var sectionName = SECTION_ORDER[s];
      var items = grouped[sectionName];
      if (!items || items.length === 0) {
        continue;
      }
      lines.push('');
      lines.push(sectionName + ':');
      for (var k = 0; k < items.length; k++) {
        var item = items[k];
        var line = formatFormBlockLine(item);
        if (item.rounds > 1) {
          lines.push(item.rounds + ' rounds:');
          lines.push('  ' + line);
        } else {
          lines.push(line);
        }
      }
    }

    return lines.join('\n').trim() + '\n';
  }

  return {
    SECTION_ORDER: SECTION_ORDER,
    STROKE_TOKEN_MAP: STROKE_TOKEN_MAP,
    sanitizeSheetActualsText: sanitizeSheetActualsText,
    parseSwimBlockSets: parseSwimBlockSets,
    copyForwardSwimSet: copyForwardSwimSet,
    serializeSwimBlockActuals: serializeSwimBlockActuals,
    buildSwimSessionCompleteBatchPayload: buildSwimSessionCompleteBatchPayload,
    generateFormGoggleScript: generateFormGoggleScript
  };
}));
