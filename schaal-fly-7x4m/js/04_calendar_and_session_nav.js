/* Schaal 2027 Workout Cockpit PWA — 1-Week Calendrical Navigator & Non-Linear Session Detail */
(function (root) {
  "use strict";

  var MODALITY_META = {
    swim: { key: "swim", label: "Swim", badgeClass: "mod-swim", accent: "#0284c7" },
    strength: { key: "strength", label: "Strength", badgeClass: "mod-strength", accent: "#d97706" },
    aerobic: { key: "aerobic", label: "Aerobic Z2", badgeClass: "mod-aerobic", accent: "#0d9488" },
    mobility: { key: "mobility", label: "Mobility", badgeClass: "mod-mobility", accent: "#7c3aed" },
    rest: { key: "rest", label: "Rest", badgeClass: "mod-rest", accent: "#64748b" }
  };

  var STATUS_META = {
    Complete: { status: "Complete", color: "green", cssClass: "status-complete", hex: "#16a34a", label: "Complete" },
    Upcoming: { status: "Upcoming", color: "blue", cssClass: "status-upcoming", hex: "#2563eb", label: "Upcoming" },
    Skipped: { status: "Skipped", color: "grey", cssClass: "status-skipped", hex: "#6b7280", label: "Skipped" }
  };

  var VALID_FILTERS = ["All", "Upcoming", "Complete", "Skipped"];
  var WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  function pad2(n) {
    return n < 10 ? "0" + String(n) : String(n);
  }

  function toIsoDate(dateObj) {
    var d = dateObj instanceof Date ? dateObj : new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function parseIsoDate(isoStr) {
    if (typeof isoStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return new Date();
    var p = isoStr.split("-");
    return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10), 12, 0, 0, 0);
  }

  function addDaysIso(isoStr, deltaDays) {
    var d = parseIsoDate(isoStr);
    d.setDate(d.getDate() + (Number(deltaDays) || 0));
    return toIsoDate(d);
  }

  function getMondayOfWeek(isoStr) {
    var d = parseIsoDate(isoStr), day = d.getDay();
    d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
    return toIsoDate(d);
  }

  function getWeekDays(weekStartIso) {
    var monday = getMondayOfWeek(weekStartIso), out = [];
    for (var i = 0; i < 7; i += 1) {
      var iso = addDaysIso(monday, i);
      out.push({ isoDate: iso, dayName: WEEKDAY_NAMES[i], dayNumber: iso.slice(8, 10) });
    }
    return out;
  }

  function normalizeModality(raw) {
    var t = String(raw || "").toLowerCase();
    if (t.indexOf("swim") !== -1) return MODALITY_META.swim;
    if (/strength|lift|gym/.test(t)) return MODALITY_META.strength;
    if (/aerobic|z2|zone 2|run|bike/.test(t)) return MODALITY_META.aerobic;
    if (/mobility|stretch|recovery/.test(t)) return MODALITY_META.mobility;
    if (/rest|off/.test(t)) return MODALITY_META.rest;
    return MODALITY_META.strength;
  }

  function normalizeStatus(raw) {
    var t = String(raw || "").trim().toLowerCase();
    if (t === "complete" || t === "completed" || t === "done" || t === "green") return "Complete";
    if (t === "skipped" || t === "skip" || t === "grey" || t === "gray") return "Skipped";
    return "Upcoming";
  }

  function getStatusMeta(statusStr) {
    return STATUS_META[normalizeStatus(statusStr)];
  }

  function getConfigBridge() {
    return (root && (root.SchaalConfigAndIDB || root.SchaalConfigAndIdb || (root.SchaalPWA && root.SchaalPWA.configAndIdb) || root.SchaalIdb)) || null;
  }

  function getModalBridge() {
    return (root && (root.SchaalModals || (root.SchaalPWA && root.SchaalPWA.modals))) || null;
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function extractSessionId(r, idx) {
    var id = r && (r.Session_ID || r.sessionId || r.session_id);
    if (id) return String(id);
    return String((r && (r.Date || r.date || r.isoDate)) || "undated") + "::" + String((r && (r.Modality || r.modality)) || "session") + "::" + String(idx || 0);
  }

  function extractElementId(r, sessionId, idx) {
    var id = r && (r.Element_ID || r.elementId || r.rowId || r.id);
    if (id) return String(id);
    return sessionId + "::el::" + String(idx) + "::" + String((r && (r.E || r.blockExercise || r.exercise || r.Block)) || "item").slice(0, 24);
  }

  function normalizeExerciseElement(raw, sessionId, idx) {
    var colC = raw.C != null ? raw.C : (raw.timeWindow || raw.Time_Window || "");
    var colE = raw.E != null ? raw.E : (raw.exercise || raw.blockExercise || raw.Block_Exercise || "Exercise " + String(idx + 1));
    var colF = raw.F != null ? raw.F : (raw.prescription || raw.Detailed_Prescription || "");
    var colG = raw.G != null ? raw.G : (raw.calibratedTarget || raw.Calibrated_Target || "");
    var colH = raw.H != null ? raw.H : (raw.rationale || raw.Purpose_Phase_Rationale || "");
    var colJ = raw.J != null ? raw.J : (raw.loggedNotes || raw.Actual_Notes || raw.notes || "");
    var status = normalizeStatus(raw.status || raw.Status || raw.state);
    return {
      elementId: extractElementId(raw, sessionId, idx),
      sessionId: sessionId,
      rowIndex: raw.rowIndex != null ? raw.rowIndex : idx,
      timeWindow: String(colC),
      title: String(colE),
      prescription: String(colF),
      calibratedTarget: String(colG),
      rationale: String(colH),
      loggedNotes: String(colJ),
      status: status,
      statusMeta: getStatusMeta(status),
      raw: raw
    };
  }

  function computeSessionRollupStatus(session) {
    if (!session) return "Upcoming";
    if (session.explicitStatus) return normalizeStatus(session.explicitStatus);
    var els = Array.isArray(session.elements) ? session.elements : [];
    if (!els.length) return normalizeStatus(session.status);
    var allC = true, allS = true, anyC = false;
    for (var i = 0; i < els.length; i += 1) {
      var st = normalizeStatus(els[i].status);
      if (st !== "Complete") allC = false; else anyC = true;
      if (st !== "Skipped") allS = false;
    }
    if (allC || (anyC && session.status === "Complete")) return "Complete";
    return allS ? "Skipped" : "Upcoming";
  }

  function buildSessionsFromWorkbook(workbook) {
    if (!workbook) {
      return [];
    }
    if (Array.isArray(workbook.sessions)) {
      return workbook.sessions.map(function (s, idx) {
        var sid = extractSessionId(s, idx);
        var els = Array.isArray(s.elements) ? s.elements.map(function (el, eIdx) {
          return normalizeExerciseElement(el, sid, eIdx);
        }) : [];
        var mod = normalizeModality(s.modality || s.Modality || s.type || "");
        var out = {
          sessionId: sid,
          isoDate: String(s.isoDate || s.Date || s.date || ""),
          title: String(s.title || s.Session_Title || s.name || mod.label + " Session"),
          modality: mod,
          timeWindow: String(s.timeWindow || s.C || ""),
          elements: els,
          status: normalizeStatus(s.status || s.Status),
          explicitStatus: s.explicitStatus ? normalizeStatus(s.explicitStatus) : null,
          formText: s.formText || s.FORM_Text || ""
        };
        out.status = computeSessionRollupStatus(out);
        out.statusMeta = getStatusMeta(out.status);
        return out;
      });
    }

    var rows = Array.isArray(workbook.rows) ? workbook.rows : (Array.isArray(workbook) ? workbook : []);
    var map = {};
    var order = [];
    for (var i = 0; i < rows.length; i += 1) {
      var r = rows[i];
      var sid = extractSessionId(r, i);
      if (!map[sid]) {
        var mod = normalizeModality(r.Modality || r.modality || r.D || r.E || "");
        map[sid] = {
          sessionId: sid,
          isoDate: String(r.Date || r.date || r.isoDate || ""),
          title: String(r.Session_Title || r.sessionTitle || mod.label + " Session"),
          modality: mod,
          timeWindow: String(r.C || r.timeWindow || ""),
          elements: [],
          status: normalizeStatus(r.Session_Status || r.sessionStatus || r.Status || "Upcoming"),
          explicitStatus: null,
          formText: r.FORM_Text || r.formText || ""
        };
        order.push(sid);
      }
      map[sid].elements.push(normalizeExerciseElement(r, sid, map[sid].elements.length));
    }
    return order.map(function (sid) {
      var sess = map[sid];
      sess.status = computeSessionRollupStatus(sess);
      sess.statusMeta = getStatusMeta(sess.status);
      return sess;
    });
  }

  function createNavigatorController(options) {
    var opts = options || {};
    var todayIso = opts.todayIso || toIsoDate(new Date());
    var state = {
      todayIso: todayIso,
      focusedDateIso: opts.focusedDateIso || todayIso,
      weekStartIso: getMondayOfWeek(opts.focusedDateIso || todayIso),
      sessions: [],
      activeView: "calendar",
      activeSessionId: null,
      activeExerciseId: null,
      activeFilter: "All",
      draftsBySession: {},
      undoStack: [],
      containers: opts.containers || {},
      onStateChange: typeof opts.onStateChange === "function" ? opts.onStateChange : null
    };

    function notify() {
      if (state.onStateChange) {
        state.onStateChange(getPublicState());
      }
      render();
    }

    function getPublicState() {
      return {
        todayIso: state.todayIso, focusedDateIso: state.focusedDateIso, weekStartIso: state.weekStartIso,
        activeView: state.activeView, activeSessionId: state.activeSessionId, activeExerciseId: state.activeExerciseId,
        activeFilter: state.activeFilter, sessionsCount: state.sessions.length, undoDepth: state.undoStack.length
      };
    }

    function findSession(sessionId) {
      for (var i = 0; i < state.sessions.length; i += 1) {
        if (state.sessions[i].sessionId === sessionId) return state.sessions[i];
      }
      return null;
    }

    function findElement(session, elementId) {
      var els = session && Array.isArray(session.elements) ? session.elements : [];
      for (var i = 0; i < els.length; i += 1) {
        if (els[i].elementId === elementId) return els[i];
      }
      return null;
    }

    function loadWorkbook(workbook) {
      state.sessions = buildSessionsFromWorkbook(workbook);
      notify();
      return state.sessions;
    }

    function stepWeek(deltaWeeks) {
      var days = (Number(deltaWeeks) || 0) * 7;
      state.weekStartIso = addDaysIso(state.weekStartIso, days);
      notify();
      return state.weekStartIso;
    }

    function goToToday() {
      state.focusedDateIso = state.todayIso;
      state.weekStartIso = getMondayOfWeek(state.todayIso);
      notify();
      return state.weekStartIso;
    }

    function selectDay(isoDate) {
      state.focusedDateIso = isoDate;
      state.weekStartIso = getMondayOfWeek(isoDate);
      notify();
    }

    function getSessionsForWeek(weekStartIso) {
      var days = getWeekDays(weekStartIso || state.weekStartIso), byDate = {};
      for (var i = 0; i < days.length; i += 1) {
        var d = days[i];
        byDate[d.isoDate] = { isoDate: d.isoDate, dayName: d.dayName, dayNumber: d.dayNumber, isToday: d.isoDate === state.todayIso, isFocused: d.isoDate === state.focusedDateIso, sessions: [] };
      }
      for (var j = 0; j < state.sessions.length; j += 1) {
        var s = state.sessions[j];
        if (byDate[s.isoDate]) byDate[s.isoDate].sessions.push(s);
      }
      return days.map(function (x) { return byDate[x.isoDate]; });
    }

    function persistDraft(sessionId, exerciseId, draftPayload) {
      if (!sessionId || !exerciseId) return null;
      var map = state.draftsBySession[sessionId] || (state.draftsBySession[sessionId] = {});
      map[exerciseId] = draftPayload;
      var b = getConfigBridge();
      if (b && typeof b.saveExerciseDraft === "function") Promise.resolve(b.saveExerciseDraft(sessionId, map)).catch(function () {});
      return map[exerciseId];
    }

    function getDraft(sessionId, exerciseId) {
      var sessionDrafts = state.draftsBySession[sessionId];
      if (!sessionDrafts) {
        return null;
      }
      return sessionDrafts[exerciseId] || null;
    }

    function hydrateSessionDrafts(sessionId) {
      var bridge = getConfigBridge();
      if (bridge && typeof bridge.getExerciseDraft === "function") {
        return Promise.resolve(bridge.getExerciseDraft(sessionId)).then(function (stored) {
          if (stored && typeof stored === "object") {
            state.draftsBySession[sessionId] = Object.assign({}, stored, state.draftsBySession[sessionId] || {});
          }
          return state.draftsBySession[sessionId] || {};
        }).catch(function () {
          return state.draftsBySession[sessionId] || {};
        });
      }
      return Promise.resolve(state.draftsBySession[sessionId] || {});
    }

    function openSessionDetail(sessionId) {
      var session = findSession(sessionId);
      if (!session) return false;
      state.activeSessionId = sessionId;
      state.activeView = "session_detail";
      state.activeFilter = "All";
      if (!state.activeExerciseId || !findElement(session, state.activeExerciseId)) {
        state.activeExerciseId = session.elements.length ? session.elements[0].elementId : null;
      }
      hydrateSessionDrafts(sessionId).then(render);
      notify();
      return true;
    }

    function closeSessionDetail() {
      state.activeView = "calendar";
      state.activeSessionId = state.activeExerciseId = null;
      notify();
      return true;
    }

    function selectExercise(elementId, currentDraftPayload) {
      var session = findSession(state.activeSessionId);
      if (!session) return false;
      if (state.activeExerciseId && currentDraftPayload !== undefined) {
        persistDraft(session.sessionId, state.activeExerciseId, currentDraftPayload);
      }
      if (!findElement(session, elementId)) return false;
      state.activeExerciseId = elementId;
      notify();
      return true;
    }

    function setFilter(filterName) {
      if (VALID_FILTERS.indexOf(filterName) === -1) {
        return false;
      }
      state.activeFilter = filterName;
      notify();
      return true;
    }

    function getFilteredElements(session) {
      var target = session || findSession(state.activeSessionId);
      if (!target) {
        return [];
      }
      if (state.activeFilter === "All") {
        return target.elements.slice();
      }
      return target.elements.filter(function (el) {
        return normalizeStatus(el.status) === state.activeFilter;
      });
    }

    function enqueueOutboxMutation(mutation) {
      var bridge = getConfigBridge();
      if (bridge && typeof bridge.enqueueMutation === "function") {
        Promise.resolve(bridge.enqueueMutation(mutation)).catch(function () {});
      }
    }

    function markElementStatus(sessionId, elementId, nextStatus, loggedNotes) {
      var session = findSession(sessionId), el = findElement(session, elementId);
      if (!session || !el) return false;
      var norm = normalizeStatus(nextStatus);
      state.undoStack.push({ kind: "element", sessionId: sessionId, elementId: elementId, prevStatus: el.status, prevNotes: el.loggedNotes, prevSessionStatus: session.status, prevExplicitStatus: session.explicitStatus });
      el.status = norm;
      el.statusMeta = getStatusMeta(norm);
      if (loggedNotes !== undefined) el.loggedNotes = String(loggedNotes);
      session.explicitStatus = null;
      session.status = computeSessionRollupStatus(session);
      session.statusMeta = getStatusMeta(session.status);
      enqueueOutboxMutation({ type: "ELEMENT_STATUS", sessionId: sessionId, elementId: elementId, status: norm, loggedNotes: el.loggedNotes });
      notify();
      return true;
    }

    function markSessionStatus(sessionId, nextStatus) {
      var session = findSession(sessionId);
      if (!session) {
        return false;
      }
      var norm = normalizeStatus(nextStatus);
      state.undoStack.push({
        kind: "session",
        sessionId: sessionId,
        prevStatus: session.status,
        prevExplicitStatus: session.explicitStatus
      });
      session.explicitStatus = norm;
      session.status = norm;
      session.statusMeta = getStatusMeta(norm);
      enqueueOutboxMutation({
        type: "SESSION_STATUS",
        sessionId: sessionId,
        status: norm
      });
      notify();
      return true;
    }

    function undoLastAction() {
      if (!state.undoStack.length) return false;
      var e = state.undoStack.pop(), session = findSession(e.sessionId);
      if (!session) return false;
      if (e.kind === "element") {
        var el = findElement(session, e.elementId);
        if (el) { el.status = e.prevStatus; el.statusMeta = getStatusMeta(e.prevStatus); el.loggedNotes = e.prevNotes; }
        session.explicitStatus = e.prevExplicitStatus;
        session.status = computeSessionRollupStatus(session);
      } else if (e.kind === "session") {
        session.explicitStatus = e.prevExplicitStatus;
        session.status = e.prevStatus;
      }
      session.statusMeta = getStatusMeta(session.status);
      enqueueOutboxMutation({ type: "UNDO_ACTION", sessionId: e.sessionId, entryKind: e.kind });
      notify();
      return true;
    }

    function renderCalendarHtml() {
      var weekDays = getSessionsForWeek(state.weekStartIso), weekEndIso = addDaysIso(state.weekStartIso, 6);
      var h = '<div class="cal-toolbar"><button type="button" class="btn-nav" data-action="prev-week">&larr; Prev Week</button>' +
        '<button type="button" class="btn-nav btn-today" data-action="today">Today</button><span class="cal-week-range">' +
        escapeHtml(state.weekStartIso) + " to " + escapeHtml(weekEndIso) + '</span><button type="button" class="btn-nav" data-action="next-week">Next Week &rarr;</button></div><div class="cal-week-grid">';
      for (var i = 0; i < weekDays.length; i += 1) {
        var d = weekDays[i], cls = "cal-day-card" + (d.isToday ? " is-today" : "") + (d.isFocused ? " is-focused" : "");
        h += '<div class="' + cls + '" data-iso-date="' + escapeHtml(d.isoDate) + '"><div class="cal-day-header"><span class="cal-day-name">' +
          escapeHtml(d.dayName) + '</span><span class="cal-day-num">' + escapeHtml(d.dayNumber) + '</span></div><div class="cal-day-sessions">';
        if (!d.sessions.length) {
          h += '<div class="cal-empty-day">Rest / Unscheduled</div>';
        } else {
          for (var j = 0; j < d.sessions.length; j += 1) {
            var s = d.sessions[j], m = getStatusMeta(s.status);
            h += '<button type="button" class="cal-session-card ' + escapeHtml(m.cssClass) + '" data-action="open-session" data-session-id="' + escapeHtml(s.sessionId) + '">' +
              '<span class="mod-badge ' + escapeHtml(s.modality.badgeClass) + '">' + escapeHtml(s.modality.label) + '</span><span class="sess-title">' + escapeHtml(s.title) +
              '</span><span class="status-pill ' + escapeHtml(m.cssClass) + '">' + escapeHtml(m.label) + "</span></button>";
          }
        }
        h += "</div></div>";
      }
      return h + "</div>";
    }

    function renderSessionDetailHtml() {
      var session = findSession(state.activeSessionId);
      if (!session) return '<div class="session-empty">No session selected.</div>';
      var stMeta = getStatusMeta(session.status), filtered = getFilteredElements(session), sid = escapeHtml(session.sessionId);
      var html = [
        '<div class="session-detail-header"><button type="button" class="btn-back" data-action="close-session">&larr; Week Plan</button><div class="session-heading">',
        '<span class="mod-badge ' + escapeHtml(session.modality.badgeClass) + '">' + escapeHtml(session.modality.label) + "</span><h2>" + escapeHtml(session.title) + " (" + escapeHtml(session.isoDate) + ')</h2><span class="status-pill ' + escapeHtml(stMeta.cssClass) + '">' + escapeHtml(stMeta.label) + "</span></div>",
        '<button type="button" class="btn-close-x" data-action="close-session" aria-label="Close">&times; Close</button></div><div class="session-actions-bar">',
        '<button type="button" class="btn-complete" data-action="session-complete" data-session-id="' + sid + '">Mark Complete</button><button type="button" class="btn-skip" data-action="session-skip" data-session-id="' + sid + '">Mark Skipped</button>'
      ];
      if (state.undoStack.length > 0) html.push('<button type="button" class="btn-undo" data-action="undo-last">Undo</button>');
      if (session.modality.key === "swim") {
        html.push('<button type="button" class="btn-swim" data-action="open-swim" data-session-id="' + sid + '">Swim Splits</button><button type="button" class="btn-form" data-action="open-form" data-session-id="' + sid + '">FORM Goggle Text</button>');
      }
      html.push('</div><div class="filter-chips">');
      for (var f = 0; f < VALID_FILTERS.length; f += 1) {
        var fn = VALID_FILTERS[f];
        html.push('<button type="button" class="chip-btn' + (state.activeFilter === fn ? " is-active" : "") + '" data-action="set-filter" data-filter="' + escapeHtml(fn) + '">' + escapeHtml(fn) + "</button>");
      }
      html.push("</div>");

      html.push('<div class="exercise-list">');
      for (var i = 0; i < filtered.length; i += 1) {
        var el = filtered[i], em = getStatusMeta(el.status), eid = escapeHtml(el.elementId);
        html.push(
          '<div class="exercise-card ' + escapeHtml(em.cssClass) + (el.elementId === state.activeExerciseId ? " is-selected" : "") + '" data-element-id="' + eid + '">' +
          '<div class="exercise-card-top" data-action="select-exercise" data-element-id="' + eid + '"><span class="ex-time">' + escapeHtml(el.timeWindow) +
          '</span><strong class="ex-title">' + escapeHtml(el.title) + '</strong><span class="status-pill ' + escapeHtml(em.cssClass) + '">' + escapeHtml(em.label) + "</span>" +
          (getDraft(session.sessionId, el.elementId) ? '<span class="draft-badge">Draft Saved</span>' : "") + "</div>" +
          '<div class="ex-prescription">Col F: ' + escapeHtml(el.prescription) + '</div><div class="ex-target">Col G: ' + escapeHtml(el.calibratedTarget) + "</div>" +
          (el.loggedNotes ? '<div class="ex-notes">Col J: ' + escapeHtml(el.loggedNotes) + "</div>" : "") +
          '<div class="ex-controls"><button type="button" class="btn-log" data-action="open-set-logger" data-element-id="' + eid + '">Log Sets</button>' +
          '<button type="button" class="btn-clarify" data-action="open-clarify" data-element-id="' + eid + '">? Clarify</button>' +
          '<button type="button" class="btn-complete" data-action="element-complete" data-element-id="' + eid + '">Complete</button>' +
          '<button type="button" class="btn-skip" data-action="element-skip" data-element-id="' + eid + '">Skip</button></div></div>'
        );
      }
      html.push("</div>");
      return html.join("");
    }

    function bindContainerEvents(container) {
      if (!container || container.__schaalBound) {
        return;
      }
      container.__schaalBound = true;
      container.addEventListener("click", function (ev) {
        var target = ev.target && ev.target.closest ? ev.target.closest("[data-action]") : null;
        if (!target) {
          return;
        }
        var a = target.getAttribute("data-action"), sid = target.getAttribute("data-session-id"), eid = target.getAttribute("data-element-id");
        if (a === "prev-week") stepWeek(-1);
        else if (a === "next-week") stepWeek(1);
        else if (a === "today") goToToday();
        else if (a === "open-session") openSessionDetail(sid);
        else if (a === "close-session") closeSessionDetail();
        else if (a === "set-filter") setFilter(target.getAttribute("data-filter"));
        else if (a === "select-exercise") selectExercise(eid);
        else if (a === "element-complete") markElementStatus(state.activeSessionId, eid, "Complete");
        else if (a === "element-skip") markElementStatus(state.activeSessionId, eid, "Skipped");
        else if (a === "session-complete") markSessionStatus(sid, "Complete");
        else if (a === "session-skip") markSessionStatus(sid, "Skipped");
        else if (a === "undo-last") undoLastAction();
        else if (a === "open-set-logger" || a === "open-clarify" || a === "open-swim" || a === "open-form") {
          var m = getModalBridge(), sess = findSession(state.activeSessionId), el = findElement(sess, eid);
          if (!m) return;
          if (a === "open-set-logger" && typeof m.openSetLogger === "function") m.openSetLogger(sess, el);
          else if (a === "open-clarify" && typeof m.openClarifyModal === "function") m.openClarifyModal(el);
          else if (a === "open-swim" && typeof m.openSwimLogger === "function") m.openSwimLogger(sess);
          else if (a === "open-form" && typeof m.openFormModal === "function") m.openFormModal(sess);
        }
      });
    }

    function render() {
      if (typeof document === "undefined") {
        return;
      }
      var calEl = state.containers.calendar || document.getElementById("calendarView") || document.getElementById("calendarContainer");
      var detEl = state.containers.sessionDetail || document.getElementById("sessionDetailView") || document.getElementById("sessionDetailContainer");
      if (calEl) {
        bindContainerEvents(calEl);
        calEl.innerHTML = renderCalendarHtml();
        calEl.style.display = state.activeView === "calendar" ? "" : "none";
      }
      if (detEl) {
        bindContainerEvents(detEl);
        detEl.innerHTML = state.activeView === "session_detail" ? renderSessionDetailHtml() : "";
        detEl.style.display = state.activeView === "session_detail" ? "" : "none";
      }
    }

    return {
      getState: getPublicState, loadWorkbook: loadWorkbook, stepWeek: stepWeek, goToToday: goToToday, selectDay: selectDay,
      getSessionsForWeek: getSessionsForWeek, openSessionDetail: openSessionDetail, closeSessionDetail: closeSessionDetail,
      selectExercise: selectExercise, setFilter: setFilter, getFilteredElements: getFilteredElements,
      persistDraft: persistDraft, getDraft: getDraft, hydrateSessionDrafts: hydrateSessionDrafts,
      markElementStatus: markElementStatus, markSessionStatus: markSessionStatus, undoLastAction: undoLastAction,
      renderCalendarHtml: renderCalendarHtml, renderSessionDetailHtml: renderSessionDetailHtml, render: render, findSession: findSession
    };
  }

  var exported = {
    MODALITY_META: MODALITY_META, STATUS_META: STATUS_META, VALID_FILTERS: VALID_FILTERS,
    toIsoDate: toIsoDate, parseIsoDate: parseIsoDate, addDaysIso: addDaysIso, getMondayOfWeek: getMondayOfWeek, getWeekDays: getWeekDays,
    normalizeModality: normalizeModality, normalizeStatus: normalizeStatus, getStatusMeta: getStatusMeta,
    computeSessionRollupStatus: computeSessionRollupStatus, buildSessionsFromWorkbook: buildSessionsFromWorkbook,
    createNavigatorController: createNavigatorController
  };

  if (root) {
    root.SchaalCalendarNav = exported;
    root.SchaalPWA = root.SchaalPWA || {};
    root.SchaalPWA.calendarNav = exported;
  }
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
}(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this)));
