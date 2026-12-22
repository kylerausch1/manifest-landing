/* Schaal 2027 Workout Cockpit PWA — Modals, Set Logger, Clarify, Swim/FORM & API Pairing UI */
(function (root, factory) {
  'use strict';
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(root);
  } else {
    root.SchaalModals = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  var WEIGHT_STEP_CHIPS = [0.5, 1, 2.5, 5];
  var REP_STEP_CHIPS = [1, 2, 5];

  var _activeSetLogger = null, _activeClarify = null, _activeSwimModal = null, _activeFormModal = null, _activePairingModal = null;
  var _memoryDrafts = {};

  function onClick(el, sel, fn) {
    var node = el && el.querySelector(sel);
    if (node) node.onclick = fn;
  }

  function sanitizeSheetNote(text) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return '';
    var c = raw.charAt(0);
    return (c === '=' || c === '+') ? "'" + raw : raw;
  }

  function escapeHtml(text) {
    return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getConfigModule() {
    if (root && root.SchaalConfig) return root.SchaalConfig;
    if (typeof require === 'function') {
      try { return require('./01_config_and_idb.js'); } catch (e) { return null; }
    }
    return null;
  }

  function getDosageParser() {
    if (root && typeof root.parseExerciseDosage === 'function') {
      return root.parseExerciseDosage;
    }
    if (root && root.SchaalDosage && typeof root.SchaalDosage.parseExerciseDosage === 'function') {
      return root.SchaalDosage.parseExerciseDosage;
    }
    return fallbackParseExerciseDosage;
  }

  function fallbackParseExerciseDosage(prescription, targetText) {
    var combined = String(prescription || '') + ' ' + String(targetText || '');
    var setsMax = 3, repsMax = 8, weightMax = 0, weightStep = 2.5;
    var setsMatch = combined.match(/(\d+)\s*(?:-\s*(\d+))?\s*sets?/i);
    if (setsMatch) setsMax = parseInt(setsMatch[2] || setsMatch[1], 10) || 3;
    var repsMatch = combined.match(/(\d+)\s*(?:-\s*(\d+))?\s*reps?/i);
    if (repsMatch) repsMax = parseInt(repsMatch[2] || repsMatch[1], 10) || 8;
    var wtMatch = combined.match(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(?:lb|lbs|kg)\b/i);
    if (wtMatch) {
      var highW = parseFloat(wtMatch[2] || wtMatch[1]);
      weightMax = isNaN(highW) ? 0 : highW;
      var hasHalf = String(wtMatch[1]).indexOf('.5') !== -1 || Boolean(wtMatch[2] && String(wtMatch[2]).indexOf('.5') !== -1);
      weightStep = hasHalf ? 0.5 : (weightMax > 0 && weightMax <= 20 ? 1 : 2.5);
    }
    return { targetSets: setsMax, defaultReps: repsMax, defaultWeight: weightMax, repStep: 1, weightStep: weightStep };
  }

  function buildInitialSetLoggerState(sessionId, exercise, existingDraft) {
    var parseFn = getDosageParser();
    var parsed = parseFn(
      exercise && (exercise.prescription || exercise.colF || ''),
      exercise && (exercise.calibratedTarget || exercise.colG || '')
    );
    var ex = exercise || {};
    var repStep = Number(parsed.repStep || 1);
    var weightStep = Number(parsed.weightStep || (parsed.defaultWeight > 0 ? 0.5 : 2.5));
    var defReps = Number(parsed.defaultReps != null ? parsed.defaultReps : (parsed.repsMax || 8));
    var defWt = Number(parsed.defaultWeight != null ? parsed.defaultWeight : (parsed.weightMax || 0));
    var hasDraft = Boolean(existingDraft && Array.isArray(existingDraft.sets) && existingDraft.sets.length > 0);
    return {
      sessionId: sessionId,
      exerciseId: ex.id || ex.exerciseId || ex.name || 'ex',
      exerciseName: ex.name || ex.block || ex.colE || 'Exercise',
      repStep: hasDraft ? Number(existingDraft.repStep || repStep) : repStep,
      weightStep: hasDraft ? Number(existingDraft.weightStep || weightStep) : weightStep,
      targetSets: Number(parsed.targetSets || parsed.setsMax || (hasDraft ? existingDraft.sets.length : 3)),
      note: String((hasDraft && existingDraft.note) || ex.loggedNotes || ex.colJ || ''),
      sets: hasDraft ? existingDraft.sets.map(function (s, idx) {
        return { setNumber: idx + 1, reps: Number(s.reps != null ? s.reps : defReps), weight: Number(s.weight != null ? s.weight : defWt), completed: Boolean(s.completed) };
      }) : [{ setNumber: 1, reps: defReps, weight: defWt, completed: false }]
    };
  }

  function cloneNextSet(st) {
    if (!st || !Array.isArray(st.sets) || !st.sets.length) return null;
    var prev = st.sets[st.sets.length - 1];
    var nextRow = { setNumber: st.sets.length + 1, reps: Number(prev.reps), weight: Number(prev.weight), completed: false };
    st.sets.push(nextRow);
    return nextRow;
  }

  function adjustSetValue(st, setIndex, field, delta) {
    var row = st && st.sets && st.sets[setIndex];
    if (!row) return null;
    row[field] = Math.max(0, Math.round((Number(row[field] || 0) + delta) * 100) / 100);
    return row;
  }

  function setStepperIncrement(st, field, stepValue) {
    var val = Number(stepValue);
    if (!st || isNaN(val) || val <= 0) return;
    if (field === 'weight') st.weightStep = val;
    else if (field === 'reps') st.repStep = val;
  }

  function persistDraft(sessionId, exerciseId, draftPayload) {
    var key = String(sessionId || '') + '::' + String(exerciseId || '');
    _memoryDrafts[key] = JSON.parse(JSON.stringify(draftPayload));
    var cfg = getConfigModule();
    if (cfg && typeof cfg.saveExerciseDraft === 'function') {
      return Promise.resolve(cfg.saveExerciseDraft(sessionId, exerciseId, draftPayload));
    }
    return Promise.resolve(_memoryDrafts[key]);
  }

  function loadDraft(sessionId, exerciseId) {
    var key = String(sessionId || '') + '::' + String(exerciseId || '');
    var cfg = getConfigModule();
    if (cfg && typeof cfg.loadExerciseDraft === 'function') {
      return Promise.resolve(cfg.loadExerciseDraft(sessionId, exerciseId)).then(function (res) {
        return res || _memoryDrafts[key] || null;
      });
    }
    return Promise.resolve(_memoryDrafts[key] || null);
  }

  function buildClarifyContent(exercise, calibrationRules) {
    var ex = exercise || {};
    var rules = Array.isArray(calibrationRules) ? calibrationRules : [];
    var exText = (String(ex.name || ex.colE || '') + ' ' + String(ex.calibratedTarget || ex.colG || '')).toLowerCase();
    var matchedRules = rules.filter(function (rule) {
      var rk = String((rule && (rule.key || rule.zone || rule.name)) || '').toLowerCase();
      return rk && exText.indexOf(rk) !== -1;
    });
    if (matchedRules.length === 0 && rules.length > 0) {
      matchedRules = rules.slice(0, 3);
    }
    return {
      title: String(ex.name || ex.block || ex.colE || 'Exercise Details'),
      timeWindow: String(ex.timeWindow || ex.colC || ''),
      prescriptionColF: String(ex.prescription || ex.colF || 'No detailed prescription recorded.'),
      calibratedTargetColG: String(ex.calibratedTarget || ex.colG || 'No calibrated target recorded.'),
      phaseRationaleColH: String(ex.rationale || ex.colH || 'No phase rationale recorded.'),
      calibrationRules: matchedRules
    };
  }

  function buildFormGoggleText(session) {
    if (root && root.SchaalSwimForm && typeof root.SchaalSwimForm.formatFormWorkoutText === 'function') {
      return root.SchaalSwimForm.formatFormWorkoutText(session);
    }
    if (root && typeof root.exportFormGoggleText === 'function') {
      return root.exportFormGoggleText(session);
    }
    var s = session || {};
    var lines = [];
    lines.push('SWIM WORKOUT - ' + String(s.date || s.isoDate || 'Today'));
    if (s.title || s.sessionTitle) {
      lines.push(String(s.title || s.sessionTitle));
    }
    var exercises = Array.isArray(s.exercises) ? s.exercises : [];
    for (var i = 0; i < exercises.length; i++) {
      var ex = exercises[i];
      var label = String(ex.name || ex.colE || ('Block ' + (i + 1)));
      var presc = String(ex.prescription || ex.colF || '');
      lines.push((i + 1) + '. ' + label + (presc ? ' - ' + presc : ''));
    }
    return lines.join('\n');
  }

  function isValidPairingUrl(url) {
    var trimmed = String(url || '').trim();
    if (!trimmed) {
      return false;
    }
    var httpsPrefix = 'http' + 's' + '://';
    var localPrefix = 'http' + '://127.0.0.1';
    var localhostPrefix = 'http' + '://localhost';
    return trimmed.indexOf(httpsPrefix) === 0 ||
      trimmed.indexOf(localPrefix) === 0 ||
      trimmed.indexOf(localhostPrefix) === 0;
  }

  function ensureModalElement(id, className) {
    if (typeof document === 'undefined') return null;
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = className || 'swp-modal-backdrop hidden';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  function closeModalElement(el) {
    if (el) { el.classList.add('hidden'); el.setAttribute('aria-hidden', 'true'); }
  }

  function showModalElement(el) {
    if (el) { el.classList.remove('hidden'); el.setAttribute('aria-hidden', 'false'); }
  }

  function formatSetsSummaryNote(st) {
    var base = st.sets.map(function (s) {
      return 'S' + s.setNumber + ': ' + s.reps + 'r' + (s.weight > 0 ? ' @ ' + s.weight + 'lb' : '');
    }).join(', ');
    var extra = String(st.note || '').trim();
    return sanitizeSheetNote(extra ? base + ' | ' + extra : base);
  }

  function renderSetLoggerModal() {
    if (typeof document === 'undefined' || !_activeSetLogger) {
      return;
    }
    var modal = ensureModalElement('swp-set-logger-modal', 'swp-modal-backdrop');
    var st = _activeSetLogger.state;
    var rowsHtml = '';
    for (var i = 0; i < st.sets.length; i++) {
      var row = st.sets[i];
      rowsHtml += '<div class="swp-set-row" data-set-idx="' + i + '">' +
        '<span class="swp-set-num">Set ' + row.setNumber + '</span>' +
        '<div class="swp-stepper-group">' +
          '<button type="button" class="swp-step-btn" data-action="rep-dec" data-idx="' + i + '">-</button>' +
          '<span class="swp-step-val">' + row.reps + ' reps</span>' +
          '<button type="button" class="swp-step-btn" data-action="rep-inc" data-idx="' + i + '">+</button>' +
        '</div>' +
        '<div class="swp-stepper-group">' +
          '<button type="button" class="swp-step-btn" data-action="wt-dec" data-idx="' + i + '">-</button>' +
          '<span class="swp-step-val">' + row.weight + ' lb</span>' +
          '<button type="button" class="swp-step-btn" data-action="wt-inc" data-idx="' + i + '">+</button>' +
        '</div>' +
      '</div>';
    }

    var wtChipsHtml = WEIGHT_STEP_CHIPS.map(function (c) {
      var active = st.weightStep === c ? ' is-active' : '';
      return '<button type="button" class="swp-chip' + active + '" data-action="set-wt-step" data-step="' + c + '">' + c + ' lb</button>';
    }).join('');

    var repChipsHtml = REP_STEP_CHIPS.map(function (c) {
      var active = st.repStep === c ? ' is-active' : '';
      return '<button type="button" class="swp-chip' + active + '" data-action="set-rep-step" data-step="' + c + '">' + c + ' rep</button>';
    }).join('');

    modal.innerHTML = '<div class="swp-modal-card swp-drawer"><div class="swp-modal-header"><h3>' + escapeHtml(st.exerciseName) + '</h3><button type="button" id="swp-set-close-top" class="swp-close-btn">Close</button></div><div class="swp-modal-body">' +
      '<div class="swp-step-chips-row"><span>Weight step:</span> ' + wtChipsHtml + '</div>' +
      '<div class="swp-step-chips-row"><span>Rep step:</span> ' + repChipsHtml + '</div>' +
      '<div class="swp-sets-list">' + rowsHtml + '</div>' +
      '<div class="swp-set-actions"><button type="button" id="swp-btn-same-next-set" class="swp-btn-secondary">+ Same next set</button></div>' +
      '<label class="swp-field-label">Notes (Col J)</label><textarea id="swp-set-note-input" rows="2">' + escapeHtml(st.note) + '</textarea>' +
      '</div><div class="swp-modal-footer"><button type="button" id="swp-set-skip-btn" class="swp-btn-muted">Mark Skipped</button><button type="button" id="swp-set-save-btn" class="swp-btn-primary">Complete Exercise</button></div></div>';
    showModalElement(modal);
    bindSetLoggerEvents(modal);
  }

  function bindSetLoggerEvents(modal) {
    var st = _activeSetLogger.state;
    var cbs = _activeSetLogger.callbacks || {};
    var noteInput = modal.querySelector('#swp-set-note-input');

    function syncDraft() {
      if (noteInput) {
        st.note = noteInput.value;
      }
      persistDraft(st.sessionId, st.exerciseId, st);
    }

    var closeBtn = modal.querySelector('#swp-set-close-top');
    if (closeBtn) {
      closeBtn.onclick = function () {
        syncDraft();
        closeModalElement(modal);
      };
    }

    var sameBtn = modal.querySelector('#swp-btn-same-next-set');
    if (sameBtn) {
      sameBtn.onclick = function () {
        if (noteInput) {
          st.note = noteInput.value;
        }
        cloneNextSet(st);
        persistDraft(st.sessionId, st.exerciseId, st);
        renderSetLoggerModal();
      };
    }

    var buttons = modal.querySelectorAll('[data-action]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].onclick = function (evt) {
        var btn = evt.currentTarget;
        var action = btn.getAttribute('data-action');
        var idx = parseInt(btn.getAttribute('data-idx'), 10);
        if (noteInput) {
          st.note = noteInput.value;
        }
        if (action === 'rep-inc') {
          adjustSetValue(st, idx, 'reps', st.repStep);
        } else if (action === 'rep-dec') {
          adjustSetValue(st, idx, 'reps', -st.repStep);
        } else if (action === 'wt-inc') {
          adjustSetValue(st, idx, 'weight', st.weightStep);
        } else if (action === 'wt-dec') {
          adjustSetValue(st, idx, 'weight', -st.weightStep);
        } else if (action === 'set-wt-step') {
          setStepperIncrement(st, 'weight', parseFloat(btn.getAttribute('data-step')));
        } else if (action === 'set-rep-step') {
          setStepperIncrement(st, 'reps', parseInt(btn.getAttribute('data-step'), 10));
        }
        persistDraft(st.sessionId, st.exerciseId, st);
        renderSetLoggerModal();
      };
    }

    if (noteInput) noteInput.oninput = syncDraft;
    onClick(modal, '#swp-set-save-btn', function () {
      if (noteInput) st.note = noteInput.value;
      var summaryNote = formatSetsSummaryNote(st);
      persistDraft(st.sessionId, st.exerciseId, st);
      if (typeof cbs.onComplete === 'function') {
        cbs.onComplete({ sessionId: st.sessionId, exerciseId: st.exerciseId, status: 'Complete', sets: st.sets, noteColJ: summaryNote });
      }
      closeModalElement(modal);
    });
    onClick(modal, '#swp-set-skip-btn', function () {
      if (noteInput) st.note = noteInput.value;
      if (typeof cbs.onSkip === 'function') {
        cbs.onSkip({ sessionId: st.sessionId, exerciseId: st.exerciseId, status: 'Skipped', noteColJ: sanitizeSheetNote(st.note) });
      }
      closeModalElement(modal);
    });
  }

  function openSetLogger(sessionId, exercise, callbacks) {
    var exId = (exercise && (exercise.id || exercise.exerciseId || exercise.name)) || 'ex';
    return loadDraft(sessionId, exId).then(function (draft) {
      var state = buildInitialSetLoggerState(sessionId, exercise || {}, draft);
      _activeSetLogger = { state: state, callbacks: callbacks || {} };
      renderSetLoggerModal();
      return state;
    });
  }

  function openClarifyModal(exercise, calibrationRules, callbacks) {
    var content = buildClarifyContent(exercise, calibrationRules);
    _activeClarify = { content: content, callbacks: callbacks || {} };
    if (typeof document === 'undefined') {
      return content;
    }
    var modal = ensureModalElement('swp-clarify-modal', 'swp-modal-backdrop');
    var rulesHtml = content.calibrationRules.map(function (r) {
      var title = (r && (r.name || r.zone || r.key)) || 'Rule';
      var detail = (r && (r.detail || r.target || r.description || JSON.stringify(r))) || '';
      return '<li><strong>' + escapeHtml(title) + ':</strong> ' + escapeHtml(detail) + '</li>';
    }).join('');
    modal.innerHTML = '<div class="swp-modal-card swp-clarify-card"><div class="swp-modal-header"><h3>? Clarify: ' + escapeHtml(content.title) + '</h3><button type="button" id="swp-clarify-close-top" class="swp-close-btn">Close</button></div><div class="swp-modal-body swp-scrollable-body">' +
      (content.timeWindow ? '<p class="swp-meta-line"><strong>Time Window (Col C):</strong> ' + escapeHtml(content.timeWindow) + '</p>' : '') +
      '<section><h4>Prescription &amp; Tempo (Col F)</h4><p>' + escapeHtml(content.prescriptionColF) + '</p></section>' +
      '<section><h4>Calibrated Target &amp; Gates (Col G)</h4><p>' + escapeHtml(content.calibratedTargetColG) + '</p></section>' +
      '<section><h4>Purpose &amp; Phase Rationale (Col H)</h4><p>' + escapeHtml(content.phaseRationaleColH) + '</p></section>' +
      (rulesHtml ? '<section><h4>00_Calibration_&amp;_Zones Rules</h4><ul>' + rulesHtml + '</ul></section>' : '') +
      '</div><div class="swp-modal-footer"><button type="button" id="swp-clarify-close-bottom" class="swp-btn-primary">Close</button></div></div>';
    showModalElement(modal);
    var closeHandler = function () {
      closeModalElement(modal);
      if (_activeClarify && _activeClarify.callbacks && typeof _activeClarify.callbacks.onClose === 'function') _activeClarify.callbacks.onClose();
    };
    onClick(modal, '#swp-clarify-close-top', closeHandler);
    onClick(modal, '#swp-clarify-close-bottom', closeHandler);
    return content;
  }

  function openSwimSessionModal(session, callbacks) {
    _activeSwimModal = { session: session || {}, callbacks: callbacks || {} };
    if (typeof document === 'undefined') {
      return _activeSwimModal;
    }
    var modal = ensureModalElement('swp-swim-modal', 'swp-modal-backdrop');
    var s = _activeSwimModal.session;
    modal.innerHTML =
      '<div class="swp-modal-card">' +
        '<div class="swp-modal-header">' +
          '<h3>Swim Session Logger</h3>' +
          '<button type="button" id="swp-swim-close-top" class="swp-close-btn">Close</button>' +
        '</div>' +
        '<div class="swp-modal-body">' +
          '<p>' + escapeHtml(s.title || s.sessionTitle || 'Swim Session') + '</p>' +
          '<button type="button" id="swp-swim-quick-complete" class="swp-btn-primary">Mark Swim Session Complete</button>' +
          '<hr />' +
          '<label class="swp-field-label">Optional Split / Pace / RPE</label>' +
          '<input id="swp-swim-split-input" type="text" placeholder="e.g. 10x100m @ 1:28, RPE 7" />' +
          '<label class="swp-field-label">Notes (Col J)</label>' +
          '<textarea id="swp-swim-note-input" rows="2">' + escapeHtml(s.loggedNotes || s.colJ || '') + '</textarea>' +
        '</div>' +
        '<div class="swp-modal-footer">' +
          '<button type="button" id="swp-swim-save-splits" class="swp-btn-secondary">Save Splits &amp; Complete</button>' +
        '</div>' +
      '</div>';

    showModalElement(modal);
    var finishSwim = function (splits, rawNote) {
      if (typeof _activeSwimModal.callbacks.onComplete === 'function') {
        _activeSwimModal.callbacks.onComplete({ sessionId: s.sessionId || s.id, status: 'Complete', splits: splits, noteColJ: sanitizeSheetNote(rawNote) });
      }
      closeModalElement(modal);
    };
    onClick(modal, '#swp-swim-close-top', function () { closeModalElement(modal); });
    onClick(modal, '#swp-swim-quick-complete', function () { finishSwim('', s.loggedNotes || s.colJ || 'Swim complete'); });
    onClick(modal, '#swp-swim-save-splits', function () {
      var splitEl = modal.querySelector('#swp-swim-split-input'), noteEl = modal.querySelector('#swp-swim-note-input');
      var splitVal = splitEl ? splitEl.value.trim() : '', noteVal = noteEl ? noteEl.value.trim() : '';
      finishSwim(splitVal, splitVal && noteVal ? (splitVal + ' | ' + noteVal) : (splitVal || noteVal));
    });
    return _activeSwimModal;
  }

  function openFormGoggleModal(session, callbacks) {
    var text = buildFormGoggleText(session);
    _activeFormModal = { text: text, session: session || {}, callbacks: callbacks || {} };
    if (typeof document === 'undefined') {
      return text;
    }
    var modal = ensureModalElement('swp-form-modal', 'swp-modal-backdrop');
    modal.innerHTML =
      '<div class="swp-modal-card">' +
        '<div class="swp-modal-header">' +
          '<h3>FORM Goggle Text</h3>' +
          '<button type="button" id="swp-form-close-top" class="swp-close-btn">Close</button>' +
        '</div>' +
        '<div class="swp-modal-body">' +
          '<textarea id="swp-form-text-area" class="swp-mono-textarea" rows="10" readonly>' + escapeHtml(text) + '</textarea>' +
          '<div id="swp-form-copy-status" class="swp-status-msg"></div>' +
        '</div>' +
        '<div class="swp-modal-footer"><button type="button" id="swp-form-copy-btn" class="swp-btn-primary">Copy Text</button><button type="button" id="swp-form-share-btn" class="swp-btn-secondary">Share</button></div></div>';
    showModalElement(modal);
    var statusEl = modal.querySelector('#swp-form-copy-status');
    onClick(modal, '#swp-form-close-top', function () { closeModalElement(modal); });
    onClick(modal, '#swp-form-copy-btn', function () {
      copyTextSafely(text).then(function (ok) {
        if (statusEl) statusEl.textContent = ok ? 'Copied to clipboard.' : 'Copy manually from box above.';
      });
    });
    onClick(modal, '#swp-form-share-btn', function () {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        navigator.share({ title: 'FORM Swim Workout', text: text }).catch(function () {});
      } else {
        copyTextSafely(text).then(function (ok) {
          if (statusEl) statusEl.textContent = ok ? 'Share unavailable; copied to clipboard.' : 'Share unavailable.';
        });
      }
    });
    return text;
  }

  function copyTextSafely(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return false; });
    }
    if (typeof document !== 'undefined') {
      try {
        var area = document.createElement('textarea');
        area.value = text;
        document.body.appendChild(area);
        area.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(area);
        return Promise.resolve(Boolean(ok));
      } catch (e) {
        return Promise.resolve(false);
      }
    }
    return Promise.resolve(false);
  }

  function openApiPairingModal(callbacks) {
    var cfg = getConfigModule();
    var creds = (cfg && typeof cfg.getCredentials === 'function') ? cfg.getCredentials() : { apiUrl: '', apiSecret: '' };
    _activePairingModal = { callbacks: callbacks || {} };
    if (typeof document === 'undefined') {
      return creds;
    }
    var modal = ensureModalElement('swp-pairing-modal', 'swp-modal-backdrop');
    modal.innerHTML = '<div class="swp-modal-card"><div class="swp-modal-header"><h3>API Pairing &amp; Sync</h3><button type="button" id="swp-pair-close-top" class="swp-close-btn">Close</button></div><div class="swp-modal-body">' +
      '<p class="swp-hint">Credentials are stored locally on this device only.</p>' +
      '<label class="swp-field-label">Apps Script Web App URL (SCHAAL_API_URL)</label>' +
      '<input id="swp-pair-url-input" type="url" value="' + escapeHtml(creds.apiUrl || '') + '" placeholder="Paste /exec URL" />' +
      '<label class="swp-field-label">Passkey (SCHAAL_API_SECRET)</label>' +
      '<input id="swp-pair-secret-input" type="password" value="' + escapeHtml(creds.apiSecret || '') + '" placeholder="Enter passkey" />' +
      '<div id="swp-pair-status" class="swp-status-msg"></div></div><div class="swp-modal-footer">' +
      '<button type="button" id="swp-pair-clear-btn" class="swp-btn-muted">Clear</button>' +
      '<button type="button" id="swp-pair-sync-btn" class="swp-btn-secondary">Sync Now</button>' +
      '<button type="button" id="swp-pair-save-btn" class="swp-btn-primary">Save Pairing</button></div></div>';
    showModalElement(modal);
    var statusEl = modal.querySelector('#swp-pair-status'), urlEl = modal.querySelector('#swp-pair-url-input'), secEl = modal.querySelector('#swp-pair-secret-input');
    onClick(modal, '#swp-pair-close-top', function () { closeModalElement(modal); });
    onClick(modal, '#swp-pair-save-btn', function () {
      var u = urlEl ? urlEl.value.trim() : '', s = secEl ? secEl.value.trim() : '';
      if (!isValidPairingUrl(u) || !s) {
        if (statusEl) statusEl.textContent = 'Enter a valid HTTPS /exec URL and passkey.';
        return;
      }
      if (cfg && typeof cfg.saveCredentials === 'function') cfg.saveCredentials({ apiUrl: u, apiSecret: s });
      if (statusEl) statusEl.textContent = 'Paired locally.';
      if (typeof _activePairingModal.callbacks.onPaired === 'function') _activePairingModal.callbacks.onPaired({ apiUrl: u, apiSecret: s });
    });
    onClick(modal, '#swp-pair-clear-btn', function () {
      if (cfg && typeof cfg.clearCredentials === 'function') cfg.clearCredentials();
      if (urlEl) urlEl.value = '';
      if (secEl) secEl.value = '';
      if (statusEl) statusEl.textContent = 'Credentials cleared.';
    });
    onClick(modal, '#swp-pair-sync-btn', function () {
      if (typeof _activePairingModal.callbacks.onSyncNow === 'function') {
        _activePairingModal.callbacks.onSyncNow();
      } else if (cfg && typeof cfg.flushOutbox === 'function') {
        cfg.flushOutbox().then(function () { if (statusEl) statusEl.textContent = 'Outbox flushed.'; });
      }
    });
    return creds;
  }

  return {
    WEIGHT_STEP_CHIPS: WEIGHT_STEP_CHIPS,
    REP_STEP_CHIPS: REP_STEP_CHIPS,
    sanitizeSheetNote: sanitizeSheetNote,
    buildInitialSetLoggerState: buildInitialSetLoggerState,
    cloneNextSet: cloneNextSet,
    adjustSetValue: adjustSetValue,
    setStepperIncrement: setStepperIncrement,
    formatSetsSummaryNote: formatSetsSummaryNote,
    persistDraft: persistDraft,
    loadDraft: loadDraft,
    buildClarifyContent: buildClarifyContent,
    buildFormGoggleText: buildFormGoggleText,
    isValidPairingUrl: isValidPairingUrl,
    openSetLogger: openSetLogger,
    openClarifyModal: openClarifyModal,
    openSwimSessionModal: openSwimSessionModal,
    openFormGoggleModal: openFormGoggleModal,
    openApiPairingModal: openApiPairingModal
  };
}));
